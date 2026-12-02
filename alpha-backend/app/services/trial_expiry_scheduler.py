"""
무료체험 만료 자동 처리 스케줄러

기능:
  - 매 시간 정각에 실행 (1시간 간격)
  - D-3 알림: 만료 3일 전 경고 이메일 + FCM 푸시
  - D-1 알림: 만료 1일 전 경고 이메일 + FCM 푸시
  - 만료 처리: 계정 잠금 + 만료 알림 발송
  - 텔레그램 어드민 알림 (잠금된 계정 수)

실행:
  main.py lifespan에서 asyncio.create_task(run_trial_expiry_loop()) 호출
"""

import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import List

# 모듈 레벨 임포트 — unittest.mock.patch가 정상 동작하려면 여기서 import 해야 함
try:
    from app.db.database import SessionLocal
    from app.models.models import License, User, TrialRegistration
    from app.services.license_service import check_expiry_status, stop_user_trading
    from app.services.notification_service import (
        send_expiry_warning,
        send_expiry_notification,
    )
except ImportError:
    # 테스트 환경에서는 mock으로 대체됨
    SessionLocal = None  # type: ignore
    License = None  # type: ignore
    User = None  # type: ignore
    TrialRegistration = None  # type: ignore
    check_expiry_status = None  # type: ignore
    stop_user_trading = None  # type: ignore
    send_expiry_warning = None  # type: ignore
    send_expiry_notification = None  # type: ignore

logger = logging.getLogger(__name__)

# 체크 주기 (초) — 1시간
CHECK_INTERVAL_SEC = 3600


# ─────────────────────────────────────────────────────────
# 중복 발송 방지 표식
# ─────────────────────────────────────────────────────────
# ★표식은 «라이센스 행»에 둔다★ (2026-09-16)
#   예전 표식은 TrialRegistration.d3_notified / d1_notified 였다. 그런데 그 행은
#   체험 신청 경로를 거친 고객에게만 있다 — POST /api/auth/register 로 만든 계정,
#   전화번호 없이 어드민이 이관한 회원에게는 없다. 그런 고객은 표식을 남길 곳이
#   없어 `already_sent` 가 영원히 False 였고, 이 루프가 1시간마다 도는 동안
#   «같은 경고 메일이 하루 24통» 나갈 수 있었다.
#   반대로 만료 알림은 `if trial_reg and ...` 게이트에 막혀 아예 안 나갔다.
#   같은 결손이 한쪽은 폭주, 한쪽은 침묵이었다.

def _as_utc(dt):
    """naive datetime 은 UTC 로 간주해서 비교 가능하게 만든다(SQLite 는 naive 저장).

    datetime 이 아닌 값(아직 컬럼이 없는 구 DB 등)은 «표식 없음» 으로 본다 —
    안내를 한 번 더 보내는 쪽이, 만료를 못 알리는 쪽보다 낫다.
    """
    if not isinstance(dt, datetime):
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _notice_already_sent(marked_for, end_date) -> bool:
    """이 만료일에 대한 안내를 이미 보냈는가.

    ★불리언이 아니라 «어느 만료일에 대한 안내였는지»를 견준다★
    갱신으로 end_date 가 뒤로 밀리면 값이 어긋나므로, 다음 주기의 D-3/D-1 안내는
    정상적으로 다시 나간다. 단순 플래그였다면 갱신 고객은 두 번 다시 못 받는다.
    """
    m = _as_utc(marked_for)
    e = _as_utc(end_date)
    if m is None or e is None:
        return False
    return abs((m - e).total_seconds()) < 1


# ─────────────────────────────────────────────────────────
# 핵심 처리 함수
# ─────────────────────────────────────────────────────────

def _run_expiry_check() -> dict:
    """
    DB를 스캔하여:
    1. D-3 / D-1 만료 경고 발송 (미발송 건만)
    2. 만료된 라이센스 계정 잠금 처리
    3. 잠금된 계정에 만료 알림 발송

    Returns:
        {
            "d3_sent": int,
            "d1_sent": int,
            "expired_locked": int,
            "expired_notified": int,
            "errors": int,
        }
    """
    db = SessionLocal()
    stats = {
        "d3_sent": 0,
        "d1_sent": 0,
        "expired_locked": 0,
        "expired_notified": 0,
        "strategies_stopped": 0,
        "instances_stopped": 0,
        # ★DB 상태가 아니라 "실제로 돌던 엔진을 끊었는가"★ (2026-09-06)
        "runtimes_halted": 0,
        "runtimes_failed": 0,
        "snipers_halted": 0,
        "snipers_failed": 0,
        "errors": 0,
    }

    try:
        now = datetime.now(timezone.utc)

        # ── 활성 라이센스 전수 조회 ──────────────────────────────
        active_licenses: List[License] = (
            db.query(License)
            .filter(License.status == "active")
            .all()
        )

        for lic in active_licenses:
            try:
                if not lic.end_date:
                    continue

                end = lic.end_date
                if end.tzinfo is None:
                    end = end.replace(tzinfo=timezone.utc)

                expiry = check_expiry_status(lic)
                days_left = expiry["days_left"]

                user = db.query(User).filter(User.id == lic.user_id).first()
                if not user:
                    continue

                trial_reg = (
                    db.query(TrialRegistration)
                    .filter(TrialRegistration.user_id == lic.user_id)
                    .first()
                )

                # ── 이메일 추출 (User 모델에 email 없으면 investment_amount 필드 확인) ──
                # NOTE: 현재 User 모델은 investment_amount 컬럼에 이메일이 저장됨
                email = getattr(user, "email", None) or getattr(user, "investment_amount", None)
                full_name = getattr(user, "full_name", None) or user.username

                # ── 만료 처리 ────────────────────────────────────────────
                if expiry["is_expired"]:
                    # 계정 잠금
                    lic.status = "expired"
                    if hasattr(lic, "locked_at"):
                        lic.locked_at = now
                    user.is_active = False
                    # ★실주문 차단: 실행 중 예약매매/인스턴스 정지 (법적/안전)★
                    if stop_user_trading:
                        try:
                            stopped = stop_user_trading(db, lic.user_id)
                            stats["strategies_stopped"] += stopped.get("strategies_stopped", 0)
                            stats["instances_stopped"] += stopped.get("instances_stopped", 0)
                            stats["runtimes_halted"] += stopped.get("runtimes_halted", 0)
                            stats["runtimes_failed"] += stopped.get("runtimes_failed", 0)
                            # 코인 스나이퍼 봇은 인스턴스 엔진과 별개로 돈다(조각 ⓞ-2).
                            stats["snipers_halted"] += stopped.get("snipers_halted", 0)
                            stats["snipers_failed"] += stopped.get("snipers_failed", 0)
                        except Exception as e:
                            logger.warning(f"[TrialExpiry] 매매 정지 실패 user_id={lic.user_id}: {e}")
                    db.commit()
                    stats["expired_locked"] += 1

                    # 만료 알림 (아직 안 보낸 경우만)
                    # ★`trial_reg` 가 없어도 보낸다★ 예전엔 `if trial_reg and ...` 라
                    #   체험 경로를 안 거친 고객은 계정이 잠겼는데 «아무 말도 없이»
                    #   잠겼다 — 왜 앱이 안 열리는지 알 길이 없었다.
                    already_notified = _notice_already_sent(
                        getattr(lic, "expired_notified_for", None), end
                    ) or bool(trial_reg and trial_reg.expired_notified)
                    if not already_notified and email:
                        try:
                            ok = send_expiry_notification(
                                db=db,
                                user_id=user.id,
                                full_name=full_name,
                                email=email,
                                license_type=getattr(lic, "type", None) or "trial",
                                # ★알림함 중복방지★ 만료 예고를 적는 길이 둘이라
                                #   주기(`License` + 만료일)를 줘야 `license_reminder`
                                #   가 「이 주기에 이미 적었는가」 를 가릴 수 있다.
                                #   안 주면 종전과 같이 알림함에 0줄이다(BACKLOG ᵖᵃʸ-b¹).
                                license_obj=lic,
                                days_left=days_left,
                            )
                            if ok is not False:
                                lic.expired_notified_for = end
                                db.commit()
                            stats["expired_notified"] += 1
                        except Exception as e:
                            logger.warning(f"[TrialExpiry] 만료 알림 실패 user_id={user.id}: {e}")
                    continue

                # ── D-3 경고 ─────────────────────────────────────────────
                if days_left == 3:
                    already_sent = _notice_already_sent(
                        getattr(lic, "d3_notified_for", None), end
                    ) or bool(trial_reg and trial_reg.d3_notified)
                    if not already_sent and email:
                        try:
                            ok = send_expiry_warning(
                                db=db,
                                user_id=user.id,
                                full_name=full_name,
                                email=email,
                                license_key=lic.license_key,
                                days_left=3,
                                license_type=getattr(lic, "type", None) or "trial",
                                license_obj=lic,
                            )
                            if ok is not False:
                                lic.d3_notified_for = end
                                db.commit()
                            stats["d3_sent"] += 1
                        except Exception as e:
                            logger.warning(f"[TrialExpiry] D-3 알림 실패 user_id={user.id}: {e}")

                # ── D-1 경고 ─────────────────────────────────────────────
                elif days_left == 1:
                    already_sent = _notice_already_sent(
                        getattr(lic, "d1_notified_for", None), end
                    ) or bool(trial_reg and trial_reg.d1_notified)
                    if not already_sent and email:
                        try:
                            ok = send_expiry_warning(
                                db=db,
                                user_id=user.id,
                                full_name=full_name,
                                email=email,
                                license_key=lic.license_key,
                                days_left=1,
                                license_type=getattr(lic, "type", None) or "trial",
                                license_obj=lic,
                            )
                            if ok is not False:
                                lic.d1_notified_for = end
                                db.commit()
                            stats["d1_sent"] += 1
                        except Exception as e:
                            logger.warning(f"[TrialExpiry] D-1 알림 실패 user_id={user.id}: {e}")

            except Exception as e:
                logger.error(f"[TrialExpiry] 라이센스 {lic.id} 처리 오류: {e}", exc_info=True)
                stats["errors"] += 1

    except Exception as e:
        logger.error(f"[TrialExpiry] DB 조회 실패: {e}", exc_info=True)
        stats["errors"] += 1
    finally:
        db.close()

    return stats


def _send_admin_telegram(stats: dict) -> None:
    """처리 결과를 어드민 텔레그램으로 전송 (변동 있을 때만)"""
    has_activity = any([
        stats["d3_sent"],
        stats["d1_sent"],
        stats["expired_locked"],
        stats["expired_notified"],
    ])
    if not has_activity:
        return

    try:
        import os
        import httpx

        token = os.getenv("TELEGRAM_BOT_TOKEN", "")
        chat_id = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
        if not token or not chat_id:
            return

        now_kst = datetime.now(timezone.utc) + timedelta(hours=9)
        text = (
            f"🔔 *알파시스템 체험 만료 체크* [{now_kst.strftime('%m/%d %H:%M')} KST]\n\n"
            f"• D-3 경고 발송: {stats['d3_sent']}건\n"
            f"• D-1 경고 발송: {stats['d1_sent']}건\n"
            f"• 만료→잠금 처리: {stats['expired_locked']}건\n"
            f"• 만료 알림 발송: {stats['expired_notified']}건\n"
            f"• 예약매매 정지: {stats.get('strategies_stopped', 0)}건\n"
            f"• 인스턴스 정지: {stats.get('instances_stopped', 0)}건\n"
            f"• 매매 엔진 실제 중단: {stats.get('runtimes_halted', 0)}건\n"
        )
        if stats.get("snipers_halted"):
            text += f"• 코인 봇 정지: {stats['snipers_halted']}건\n"
        # ★못 끊은 것은 반드시 눈에 띄게★ 만료 계정인데 주문이 계속 나갈 수 있다.
        if stats.get("runtimes_failed"):
            text += (
                f"🚨 매매 엔진을 끊지 못함: {stats['runtimes_failed']}건 — "
                "만료 계정인데 주문이 계속 나갈 수 있습니다\n"
            )
        # ★코인 봇도 실자금이다★ 인스턴스 엔진과 따로 세어 따로 알린다(조각 ⓞ-2).
        if stats.get("snipers_failed"):
            text += (
                f"🚨 코인 봇을 멈추지 못함: {stats['snipers_failed']}건 — "
                "만료 계정인데 실계좌 주문이 계속 나갈 수 있습니다\n"
            )
        if stats["errors"]:
            text += f"⚠️ 오류: {stats['errors']}건\n"

        httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text, "parse_mode": "Markdown"},
            timeout=5,
        )
    except Exception as e:
        logger.warning(f"[TrialExpiry] 텔레그램 전송 실패: {e}")


# ─────────────────────────────────────────────────────────
# 비동기 루프
# ─────────────────────────────────────────────────────────

async def run_trial_expiry_loop() -> None:
    """
    1시간마다 trial 만료 체크를 실행하는 메인 루프.
    main.py lifespan에서 asyncio.create_task()로 호출.
    """
    logger.info("[TrialExpiry] 스케줄러 시작 — 1시간마다 체크")

    while True:
        try:
            logger.info("[TrialExpiry] 만료 체크 시작")
            # 블로킹 DB 작업을 별도 스레드에서 실행
            stats = await asyncio.get_event_loop().run_in_executor(None, _run_expiry_check)
            logger.info(
                f"[TrialExpiry] 완료 — "
                f"D3={stats['d3_sent']} D1={stats['d1_sent']} "
                f"locked={stats['expired_locked']} notified={stats['expired_notified']} "
                f"errors={stats['errors']}"
            )
            # 어드민 알림
            await asyncio.get_event_loop().run_in_executor(
                None, _send_admin_telegram, stats
            )
        except Exception as e:
            logger.error(f"[TrialExpiry] 루프 오류: {e}", exc_info=True)

        await asyncio.sleep(CHECK_INTERVAL_SEC)
