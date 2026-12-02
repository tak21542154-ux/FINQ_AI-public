"""라이센스 서비스 — 키 생성 / 만료 체크 / 계정 잠금 / 구독 업그레이드

D24 (2026-07-08): 라이센스 수명주기 전체 —
  발급 → 만료임박 알림 → 만료잠금(+예약매매/인스턴스 정지) → 갱신.
  ★만료 시 실행 중 예약매매(ScheduledStrategy)와 트레이딩 인스턴스를 강제 정지해
   만료된 사용자의 실주문을 차단한다(법적/안전 요건 §6).★
"""
import logging
import random
import string
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.models import License, ScheduledStrategy, TradingInstance, User

logger = logging.getLogger(__name__)

# ★만료일은 고객의 달력(KST)으로 말한다★ end_date 는 `now + timedelta(days=N)` 이라
#   **결제 시각이 그대로 남는다.** 새벽(KST 00:00~09:00)에 결제·연장한 라이센스는
#   UTC 날짜가 KST 날짜보다 하루 이르다. 그대로 `strftime` 하면 고객에게 만료일을
#   **하루 짧게** 알려 준다 — 예: 실제 KST 2026-09-25 01:00 만료인데 "2026-09-24".
#   (2026-08-26: 같은 어긋남을 만료 알림 D-day 에서도 고쳤다 — license_reminder 참조)
KST = timezone(timedelta(hours=9))


def to_kst(dt: Optional[datetime]) -> Optional[datetime]:
    """tz-naive 는 UTC 로 간주해 KST 로 환산. None 은 그대로."""
    if dt is None:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(KST)


def kst_date_str(dt: Optional[datetime],
                 fallback: Optional[str] = "—") -> Optional[str]:
    """고객에게 보여 줄 날짜 — KST 달력 기준 `YYYY-MM-DD`.

    값이 없을 때 무엇을 쓸지는 부르는 쪽이 정한다(`None`·`"-"`·`"—"` 가 섞여 있다).
    """
    kst = to_kst(dt)
    return kst.strftime("%Y-%m-%d") if kst else fallback


def kst_datetime_str(dt: Optional[datetime], fallback: str = "—") -> str:
    """고객/운영자에게 보여 줄 일시 — `YYYY-MM-DD HH:MM KST`.

    시간대 표기를 지운 채 숫자만 남기지 않는다. 어느 시계인지 안 적으면
    받는 쪽이 자기 시계로 읽고, 그게 이 결함이 생긴 경로다.
    """
    kst = to_kst(dt)
    return kst.strftime("%Y-%m-%d %H:%M KST") if kst else fallback


def days_left_kst(end_date: Optional[datetime],
                  now: Optional[datetime] = None) -> Optional[int]:
    """**남은 일수의 단일 규칙** — 고객의 달력(KST)에서 만료일 - 오늘.

    ★왜 하나로 모았나 (2026-08-26)★ 같은 "남은 일수"를 **세 가지 규칙**으로 세고
    있었다. 같은 고객이 화면·SMS·텔레그램에서 서로 다른 숫자를 봤다.

      1) 경과시간 floor  `(end - now).days`
         — `check_expiry_status` · `account.py` · `lifecycle_engine` · `automation_dispatcher`
      2) 올림  `ceil((end - now)/1일)`
         — `onboarding._trial_days_left`
      3) KST 달력 날짜차
         — `license_reminder._calendar_days_left` (2026-08-26 에 UTC→KST 로 고친 쪽)

    실측 — 만료 = KST 2026-09-25 03:00, 지금 = KST 2026-09-24 09:00:

        GET /api/v1/trial/status  → trial_end "2026-09-25" · days_left **0**
                                    (한 응답 안에서 만료일은 KST 달력, 남은 일수는 floor)
        만료임박 SMS              → "라이센스가 **0일 후** 만료됩니다"
        텔레그램 리마인더         → "🔴 **내일** 라이선스가 만료됩니다"

    셋 다 같은 라이선스를 말하는데 숫자가 달랐다. 어긋남은 **만료 시각이
    KST 00:00~09:00 인 라이선스**에서 커진다 — `end_date = now + timedelta(days=N)`
    이라 결제 시각이 그대로 남기 때문이다(새벽 결제·연장).

    ★고른 규칙은 KST 달력★ 문구가 "오늘/내일 만료됩니다" 라고 **고객의 달력 날짜를
    단언**하고, 만료일 표기(`kst_date_str`)도 이미 KST 달력이다. 남은 일수만 다른
    자로 재면 같은 화면 안에서 어긋난다.

    - 만료가 오늘(KST) → 0 (D-day) · 정확히 7일 후 → 7 · 3일 전 → -3
    - `end_date` 가 없으면 `None`. 없을 때 무엇을 쓸지는 부르는 쪽이 정한다
      (9999·`None`·0 이 섞여 있다).

    ※ **만료 여부(is_expired)는 이 값으로 판정하지 않는다.** 주문 차단
      (`is_license_valid`)은 달력이 아니라 **정확한 시각**을 봐야 한다 —
      D-day(0) 인 라이선스는 아직 유효하다.
    """
    end_kst = to_kst(end_date)
    if end_kst is None:
        return None
    now_kst = to_kst(now if now is not None else datetime.now(timezone.utc))
    return (end_kst.date() - now_kst.date()).days


# 실행 중(실주문 발생 가능)으로 간주되는 상태 — 만료 잠금 시 강제 정지 대상.
ACTIVE_STRATEGY_STATUSES = ("pending_entry", "entered")   # ScheduledStrategy 실행 상태
ACTIVE_INSTANCE_STATUSES = ("running", "paused")          # TradingInstance 실행 상태


# ──────────────────────────────────────────────────────────
# 라이센스 키 생성
# ──────────────────────────────────────────────────────────

def generate_license_key() -> str:
    """ALPHA-XXXX-XXXX-XXXX 형식의 라이센스 키 생성"""
    parts = [
        "".join(random.choices(string.ascii_uppercase + string.digits, k=4))
        for _ in range(3)
    ]
    return "ALPHA-" + "-".join(parts)


def create_license(
    db: Session,
    user_id: int,
    license_type: str = "trial",
    days: int = 7,
) -> License:
    """라이센스 생성 및 저장"""
    # 중복 키 방지 루프
    for _ in range(10):
        key = generate_license_key()
        if not db.query(License).filter(License.license_key == key).first():
            break
    else:
        raise HTTPException(status_code=500, detail="라이센스 키 생성 실패")

    now = datetime.now(timezone.utc)
    license_obj = License(
        user_id=user_id,
        license_key=key,
        type=license_type,
        start_date=now,
        end_date=now + timedelta(days=days),
        status="active",
    )
    db.add(license_obj)
    db.commit()
    db.refresh(license_obj)
    return license_obj


# ──────────────────────────────────────────────────────────
# 만료 체크 및 알림 트리거
# ──────────────────────────────────────────────────────────

EXPIRY_CHECK_PLAN = {
    "d3": 3,  # D-3: 3일 전
    "d1": 1,  # D-1: 1일 전
}


def check_expiry_status(license_obj: License,
                        now: Optional[datetime] = None) -> dict:
    """
    라이센스 만료 상태 반환

    `now` 를 주면 그 시각 기준으로 계산한다(테스트가 자정 경계에 흔들리지 않도록).

    Returns:
        {
            "is_expired": bool,
            "days_left": int,       # 음수 = 이미 만료. KST 달력 기준(days_left_kst)
            "should_notify_d3": bool,
            "should_notify_d1": bool,
        }
    """
    if not license_obj.end_date:
        return {"is_expired": False, "days_left": 9999, "should_notify_d3": False, "should_notify_d1": False}

    now = now if now is not None else datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    end = license_obj.end_date
    if end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)

    delta = end - now
    # ★남은 일수는 `days_left_kst` 하나로만 센다★ 예전엔 여기만 `delta.days`(경과시간
    #   floor)였다. `/api/v1/trial/status` 는 만료일을 `kst_date_str`(KST 달력)로 적으면서
    #   남은 일수는 이 floor 를 그대로 내보내, **한 응답 안에서 두 자로 재고 있었다**
    #   (만료 KST 09-25 03:00 · 지금 KST 09-24 09:00 → "만료일 09-25, 남은 일수 0일").
    days_left = days_left_kst(end, now)

    return {
        # 만료 여부는 **정확한 시각**으로 본다 — 주문 차단(is_license_valid)이 이걸 쓴다.
        # D-day(days_left == 0) 인 라이센스는 아직 유효하다.
        "is_expired": delta.total_seconds() <= 0,
        "days_left": days_left,
        # 이 두 플래그는 아직 알림에 연결돼 있지 않지만, 이제 `license_reminder` 와
        # **같은 자**를 쓴다 — 연결해도 같은 고객이 다른 날 D-1 을 받지 않는다.
        "should_notify_d3": days_left == 3,
        "should_notify_d1": days_left == 1,
    }


def stop_user_trading(db: Session, user_id: int) -> dict:
    """만료/잠금된 사용자의 실행 중 예약매매·트레이딩 인스턴스를 강제 정지한다.

    ★법적/안전 요건(§6, §1)★: 라이센스가 만료된 사용자는 더 이상 실주문을 낼 수
    없어야 한다. 실행 중인 ScheduledStrategy(사전동의 예약매매)를 'cancelled' 로,
    TradingInstance 를 'stopped' 로 전환해 주문 발생 경로를 차단한다.

    ★DB 상태만 바꾸는 것으로는 부족하다(2026-09-06 실측)★ 인스턴스 매매 엔진은
    `instance_manager._runtime[id]` 의 asyncio task 로 따로 돌며 `TradingInstance
    .status` 를 읽지 않는다. 그래서 예전에는 만료로 잠긴 계정의 화면이 '중지' 인
    동안에도 실계좌에서 주문이 계속 나갔다. 이제 상태 전환과 함께 그 엔진을
    실제로 끊는다(`halt_runtime_sync`). 끊지 못하면 성공으로 세지 않고
    `runtimes_failed` 로 남긴다.

    실제 발송/신규 실주문을 트리거하지 않는다. commit 은 호출자가 수행한다
    (만료 잠금과 원자적으로 처리).

    ★인스턴스 엔진을 끊어도 코인 봇은 따로 돈다(2026-09-06 조각 ⓞ-2)★
    스나이퍼 봇(`sniper_registry`)은 메모리에 있는 별개의 asyncio 루프라
    `TradingInstance.status` 도 `User.is_active` 도 읽지 않는다. 그래서 만료·정지된
    계정의 봇이 실자금 주문을 계속 냈다. 이제 `halt_sniper_sync` 로 함께 멈춘다
    (★청산은 하지 않는다★ — 되돌릴 수 없는 실자금 처분을 임의로 하지 않는다).

    ★«멈춰 있는» 계좌에서도 코인 봇은 돈다(2026-09-10 조각 ⓑ)★ 봇을 켜는 결로는
    인스턴스가 돌고 있을 것을 **요구하지 않는다** — 그래서 status='stopped' 인
    인스턴스 위에서 봇만 도는 상태가 생기고, 실행 상태만 훑던 예전 코드는 그 봇을
    한 번도 못 봤다. 이제 그 계정의 **모든** 인스턴스에서 도는 봇을 끊는다.
    ★상태는 안 건드린다★ 이미 멈춰 있는 인스턴스라 `instances_stopped` 는 그대로다.

    Returns:
        {"strategies_stopped": int, "instances_stopped": int,
         "runtimes_halted": int, "runtimes_failed": int,
         "snipers_halted": int, "snipers_failed": int,
         "snipers_halt_requested": int}
    """
    result = {
        "strategies_stopped": 0,
        "instances_stopped": 0,
        # ★DB 상태와 별개로 "실제로 돌던 엔진을 끊었는가"★ (2026-09-06)
        "runtimes_halted": 0,
        "runtimes_failed": 0,
        # ★코인 스나이퍼 봇은 인스턴스 엔진과 별개로 돈다★ (조각 ⓞ-2)
        "snipers_halted": 0,
        "snipers_failed": 0,
        # 아직 «시작하는 중» 이라 정지를 걸어만 둔 봇 — 멈춘 것도, 못 멈춘 것도 아니다.
        "snipers_halt_requested": 0,
    }

    # 1) 실행 중 예약매매 강제 취소 (진입 전 / 진입 후 모두 — 추가 체결 차단)
    # ★'0건' 과 '세지 못했다' 는 다르다★ (조각 ⓞ-3) 아래 조회가 통째로 실패하면
    #   건수는 0 으로 남는데, 그걸 화면에서 「예약매매는 없었습니다」라고 말하면
    #   세어 보지도 않은 것을 확인한 것처럼 꾸미는 것이다(§178).
    strategies_counted = False
    # ★같은 봇을 두 번 세지 않는다★ 아래 4) 가 «멈춰 있던» 인스턴스를 한 번 더
    #   훑는데, 여기서 본 것을 또 보면 멈춘 봇 하나가 둘로 세어진다(§178 — 세는
    #   값이 사실이 아니게 된다). 본 것을 적어 두고 4) 에서 건너뛴다.
    handled_instance_ids: set = set()
    try:
        strategies = (
            db.query(ScheduledStrategy)
            .filter(
                ScheduledStrategy.user_id == user_id,
                ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES),
            )
            .all()
        )
        for s in strategies:
            # 방어적 재확인 — 실제 실행 상태만 정지 (모킹/경합 대비)
            if getattr(s, "status", None) in ACTIVE_STRATEGY_STATUSES:
                s.status = "cancelled"
                if hasattr(s, "exit_reason"):
                    s.exit_reason = "expired"
                result["strategies_stopped"] += 1
        strategies_counted = True
    except Exception as exc:  # noqa: BLE001
        logger.warning("[license] 예약매매 정지 실패 user_id=%s: %s", user_id, exc)

    # 2) 실행 중 트레이딩 인스턴스 정지
    try:
        instances = (
            db.query(TradingInstance)
            .filter(
                TradingInstance.user_id == user_id,
                TradingInstance.status.in_(ACTIVE_INSTANCE_STATUSES),
            )
            .all()
        )
        for inst in instances:
            if getattr(inst, "status", None) in ACTIVE_INSTANCE_STATUSES:
                # ★고객이 누른 정지와 구별한다★ (2026-09-06 조각 ⓞ-3)
                #   여기서 표시를 안 남기면 화면에는 '중지' 만 남는다 — 고객은
                #   자기가 껐다고 믿거나, 왜 매매가 멈췄는지 모른 채 둔다. 재시작
                #   갈래(`reconcile_dead_runtimes`)는 이미 표시를 남기는데 이쪽만
                #   말이 없었다. **사유가 다르므로 사유까지 적는다** — 재시작 문구를
                #   그대로 붙이면 거짓이 된다(§178). 함께 취소한 예약매매 건수는
                #   위 1) 에서 이미 센 값이다(계정 단위 — 문구도 그렇게 말한다).
                handled_instance_ids.add(getattr(inst, "id", None))
                from app.services.instance_manager import mark_system_stop_account_locked
                mark_system_stop_account_locked(
                    inst, inst.status,
                    result["strategies_stopped"] if strategies_counted else None,
                )
                inst.status = "stopped"
                # ★sync 캐시도 함께 지운다★ (2026-09-05 조각 ㋿¹⁸¹) 여기서 멈춘
                #   인스턴스는 sync 루프에서 빠지는데, 캐시를 남기면 폰이 **만료
                #   시점의 잔고와 '오늘 수익'** 을 지금 값처럼 계속 합산한다(§178).
                from app.services.instance_sync_engine import forget_instance
                forget_instance(inst.id)
                result["instances_stopped"] += 1
                # ★상태만 바꾸면 매매 엔진은 계속 돈다★ (2026-09-06 실측)
                #   실행 중인 것은 `instance_manager._runtime[id]` 의 asyncio
                #   task 이고, 그 엔진은 `TradingInstance.status` 를 **한 번도
                #   읽지 않는다**. 여기서 끊지 않으면 만료로 잠긴 계정의 화면은
                #   '중지' 인데 실계좌에서는 주문이 계속 나간다(§178).
                #   이 함수는 이벤트 루프 밖(`run_in_executor`)에서 도는 자리라
                #   async `stop_instance` 를 부를 수 없다 — 루프로 넘겨 끊는다.
                try:
                    from app.services.instance_manager import instance_manager
                    halt = instance_manager.halt_runtime_sync(inst.id)
                except Exception as exc:  # noqa: BLE001
                    halt = {"halted": False, "reason": f"error: {exc}"}
                if halt.get("halted"):
                    result["runtimes_halted"] += 1
                elif halt.get("reason") not in ("no_runtime", "not_alive"):
                    # 조용히 넘기면 만료 계정이 계속 주문하는 것을 아무도 모른다.
                    result["runtimes_failed"] += 1
                    logger.error(
                        "[license] 인스턴스 #%s 매매 엔진을 끊지 못했다 "
                        "★만료 계정인데 주문이 계속 나갈 수 있다★ 사유=%s",
                        inst.id, halt.get("reason"),
                    )

                # ★인스턴스 엔진을 끊어도 코인 봇은 따로 돈다★ (2026-09-06 조각 ⓞ-2)
                #   스나이퍼 봇은 `sniper_registry`(메모리)의 별개 asyncio 루프이고
                #   `TradingInstance.status` 도 `User.is_active` 도 보지 않는다.
                #   여기서 안 멈추면 만료·정지된 계정의 봇이 실자금 주문을 계속 낸다.
                try:
                    from app.services.instance_manager import (
                        instance_manager as _mgr, SNIPER_HALT_ACCOUNT_LOCKED,
                    )
                    sniper = _mgr.halt_sniper_sync(
                        db, inst.id, reason=SNIPER_HALT_ACCOUNT_LOCKED,
                    )
                except Exception as exc:  # noqa: BLE001
                    sniper = {"was_running": False, "stopped": False,
                              "still_running": False, "outcome": f"error: {exc}"}
                if sniper.get("stopped"):
                    result["snipers_halted"] += 1
                elif sniper.get("halt_requested"):
                    # ★없는 경보를 울리지 않는다★ 아직 «시작하는 중» 이라 멈추지는
                    #   못했지만, 데몬이 뜨기 전에 접히므로 주문은 나가지 않는다.
                    #   이것을 「못 멈췄다」에 넣으면 어드민이 실자금 경보로 읽는다.
                    result["snipers_halt_requested"] += 1
                    logger.warning(
                        "[license] 인스턴스 #%s 코인 봇은 시작하는 중이라 정지를 "
                        "걸어 뒀다 — 데몬이 뜨기 전에 접힌다", inst.id,
                    )
                elif sniper.get("was_running"):
                    # 돌던 봇을 못 멈춘 것만 실패다 — 없는 경보를 울리지 않는다.
                    result["snipers_failed"] += 1
                    logger.error(
                        "[license] 인스턴스 #%s 코인 봇을 멈추지 못했다 "
                        "★만료 계정인데 주문이 계속 나갈 수 있다★ 사유=%s",
                        inst.id, sniper.get("outcome"),
                    )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[license] 인스턴스 정지 실패 user_id=%s: %s", user_id, exc)

    # 4) ★멈춰 있는 계좌에서도 코인 봇은 돌 수 있다★ (2026-09-10 조각 ⓑ)
    #   위 3) 은 `status in ("running","paused")` 인 인스턴스만 돌았다.
    #   그런데 코인 봇을 켜는 결로(`POST /api/sniper/{id}/start`)는
    #   **인스턴스가 돌고 있을 것을 요구하지 않고**(routes/sniper.py `_check_ownership`
    #   은 소유자·자산군만 본다) 인스턴스 status 를 바꾸지도 않는다.
    #   즉 [정지] 로 내려둔 인스턴스 위에서 봇만 도는 상태가 생기고,
    #   그 봇은 위 루프에 한 번도 안 잡혔다 — **만료로 잠긴 계정의 봇이
    #   거래소에서 실자금 주문을 계속 냈다.**
    #   ★상태는 건드리지 않는다★ 이미 'stopped' 인 인스턴스다 — 세는 값
    #   (`instances_stopped`)도 그대로다. 여기서 하는 일은 도는 봇을 끕는 것뿐이다.
    #   ★청산은 하지 않는다★ 위 갈래와 같은 규칙(`liquidate=False`).
    try:
        leftovers = (
            db.query(TradingInstance)
            .filter(
                TradingInstance.user_id == user_id,
                ~TradingInstance.status.in_(ACTIVE_INSTANCE_STATUSES),
            )
            .all()
        )
        for inst in leftovers:
            if getattr(inst, "id", None) in handled_instance_ids:
                continue  # 위 3) 에서 이미 봤다
            try:
                from app.services.instance_manager import (
                    instance_manager as _mgr, SNIPER_HALT_ACCOUNT_LOCKED,
                )
                sniper = _mgr.halt_sniper_sync(
                    db, inst.id, reason=SNIPER_HALT_ACCOUNT_LOCKED,
                )
            except Exception as exc:  # noqa: BLE001
                sniper = {"was_running": False, "stopped": False,
                          "still_running": False, "outcome": f"error: {exc}"}
            if sniper.get("stopped"):
                result["snipers_halted"] += 1
                logger.warning(
                    "[license] 인스턴스 #%s 는 이미 멈춰 있었는데 코인 봇은 "
                    "도는 중이었다 — 함께 멈췄다(status=%s)", inst.id, inst.status,
                )
            elif sniper.get("halt_requested"):
                result["snipers_halt_requested"] += 1
            elif sniper.get("was_running"):
                result["snipers_failed"] += 1
                logger.error(
                    "[license] 인스턴스 #%s 코인 봇을 멈추지 못했다 "
                    "★만료 계정인데 주문이 계속 나갈 수 있다★ 사유=%s",
                    inst.id, sniper.get("outcome"),
                )
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[license] 멈췄던 인스턴스의 코인 봇 점검 실패 user_id=%s: %s",
            user_id, exc,
        )

    return result


def lock_expired_accounts(db: Session) -> int:
    """
    만료된 라이센스를 가진 계정을 잠금 처리.

    - status active + end_date 경과 라이센스를 status='expired' 로 전환.
    - auto_renew=True 인 라이센스는 잠그지 않고 기간을 연장(자동 갱신).
    - 잠금 대상 사용자는 is_active=False + 실행 중 예약매매/인스턴스 정지(실주문 차단).
    - locked_at 에 잠금 시각 기록(감사 추적).

    반환값: 잠금 처리된 계정 수 (자동 갱신된 건은 제외)
    """
    now = datetime.now(timezone.utc)
    expired_licenses = (
        db.query(License)
        .filter(License.status == "active", License.end_date <= now)
        .all()
    )

    locked_count = 0
    for lic in expired_licenses:
        # ── 자동 갱신 라이센스: 잠그지 않고 기간 연장 ──────────────────────────
        if getattr(lic, "auto_renew", False) is True:
            try:
                days = PLAN_DAYS.get(getattr(lic, "type", "") or "", 30)
                base = lic.end_date or now
                if getattr(base, "tzinfo", None) is None:
                    base = base.replace(tzinfo=timezone.utc)
                lic.end_date = base + timedelta(days=days)
                logger.info("[license] 자동 갱신 user_id=%s +%s일", lic.user_id, days)
            except Exception as exc:  # noqa: BLE001
                logger.warning("[license] 자동 갱신 실패 user_id=%s: %s", lic.user_id, exc)
            continue

        # ── 만료 잠금 ──────────────────────────────────────────────────────────
        lic.status = "expired"
        if hasattr(lic, "locked_at"):
            lic.locked_at = now
        user = db.query(User).filter(User.id == lic.user_id).first()
        if user:
            user.is_active = False
        # ★실주문 차단: 실행 중 예약매매/인스턴스 정지★
        stop_user_trading(db, lic.user_id)
        locked_count += 1

    db.commit()
    return locked_count


def get_active_license(db: Session, user_id: int) -> Optional[License]:
    """사용자의 활성 라이센스를 조회한다.

    Args:
        db: SQLAlchemy 데이터베이스 세션
        user_id: 사용자 ID

    Returns:
        활성 라이센스 객체 또는 None
    """
    try:
        return (
            db.query(License)
            .filter(License.user_id == user_id, License.status == "active")
            .order_by(License.created_at.desc())
            .first()
        )
    except Exception:
        return None


# ──────────────────────────────────────────────────────────
# 구독 업그레이드
# ──────────────────────────────────────────────────────────

PLAN_DAYS = {
    "trial": 7,
    "starter": 30,
    "pro": 90,
    "vip": 365,
    # 알파시스템 투자금 등급 체계 (2026-03-27 추가)
    # 🥇 골드: 총 투자금 500만원 기준 — 연간 구독
    "gold": 365,
    # 🏆 플래티넘: 총 투자금 800만원 기준 — 연간 구독
    "platinum": 365,
    # 💎 다이아: 총 투자금 1,100만원 기준 — 연간 구독
    "diamond": 365,
}


def remaining_days(license_obj: Optional[License]) -> int:
    """라이센스의 잔여 유효일수(음수 없이 0 이상)를 반환한다.

    프로레이션(잔여기간 환산)에 사용. end_date 가 없거나 이미 만료면 0.
    """
    if not license_obj or not getattr(license_obj, "end_date", None):
        return 0
    end = license_obj.end_date
    if getattr(end, "tzinfo", None) is None:
        end = end.replace(tzinfo=timezone.utc)
    delta = end - datetime.now(timezone.utc)
    return max(0, delta.days)


def upgrade_subscription(
    db: Session,
    user_id: int,
    new_type: str,
    prorate: bool = False,
) -> License:
    """
    현재 라이센스를 만료시키고 새 플랜으로 업그레이드.

    Args:
        prorate: True 이면 기존 활성 라이센스의 잔여기간을 새 플랜에 이월(프로레이션).
                 기본 False (기존 동작 유지: 새 플랜 기본 기간만 부여).
    """
    if new_type not in PLAN_DAYS:
        raise HTTPException(status_code=400, detail=f"지원하지 않는 플랜: {new_type}")

    # 기존 활성 라이센스 만료 처리 (프로레이션 시 잔여기간 이월)
    old = get_active_license(db, user_id)
    carry_days = remaining_days(old) if prorate else 0
    if old:
        old.status = "cancelled"
        db.commit()

    # 유저 활성화 보장
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="사용자를 찾을 수 없습니다.")
    user.is_active = True
    db.commit()

    days = PLAN_DAYS[new_type] + carry_days
    return create_license(db, user_id, license_type=new_type, days=days)


def is_license_valid(db: Session, user_id: int) -> bool:
    """사용자가 유효한(활성 + 미만료) 라이센스를 보유했는지 여부.

    실주문 경로에서 만료 사용자 차단(fail-closed) 판정에 사용. 조회 실패 시 False.
    """
    lic = get_active_license(db, user_id)
    if not lic:
        return False
    try:
        return not check_expiry_status(lic)["is_expired"]
    except Exception as exc:  # noqa: BLE001
        # fail-closed 는 옳다 — 판정 못 하면 주문을 막는 쪽이 안전하다.
        # 다만 조용히 False 를 돌려주면 **그 고객의 모든 실주문이 차단되는데
        # 아무도 이유를 모른다.** 차단 자체는 유지하고 사유만 남긴다(§178).
        logger.warning(
            "[License] 만료 판정 실패 — 안전하게 차단(fail-closed) user=%s lic=%s: %s",
            user_id, getattr(lic, "id", None), exc,
        )
        return False


# ──────────────────────────────────────────────────────────
# 라이센스 갱신 (만료된 라이센스 재활성화)
# ──────────────────────────────────────────────────────────

def renew_license(
    db: Session,
    user_id: int,
    extra_days: Optional[int] = None,
) -> License:
    """
    만료(expired) 또는 취소(cancelled) 상태의 라이센스를 갱신.
    - extra_days가 주어지면 해당 기간만큼 연장.
    - 없으면 기존 라이센스 타입의 기본 기간(PLAN_DAYS)으로 갱신.
    - 갱신 시 사용자 is_active=True로 복구.
    - 기존 라이센스 상태를 'renewed'로 변경 후 새 라이센스 발급.

    Returns:
        새로 발급된 License 객체

    Raises:
        HTTPException(404): 갱신 대상 라이센스 없음
        HTTPException(400): 이미 활성 상태인 라이센스
    """
    # 가장 최근 라이센스 조회 (active/expired/cancelled 포함)
    last_lic = (
        db.query(License)
        .filter(License.user_id == user_id)
        .order_by(License.created_at.desc() if hasattr(License, "created_at") else License.id.desc())
        .first()
    )
    if not last_lic:
        raise HTTPException(status_code=404, detail="갱신할 라이센스가 없습니다.")
    if last_lic.status == "active":
        raise HTTPException(status_code=400, detail="이미 활성 상태인 라이센스입니다. 업그레이드를 이용하세요.")

    # 기존 라이센스 상태를 renewed로 변경
    lic_type = last_lic.type or "starter"
    last_lic.status = "renewed"
    db.commit()

    # 사용자 is_active 복구
    user = db.query(User).filter(User.id == user_id).first()
    if user:
        user.is_active = True
        db.commit()

    # 새 라이센스 발급
    days = extra_days if extra_days is not None else PLAN_DAYS.get(lic_type, 30)
    return create_license(db, user_id, license_type=lic_type, days=days)
