"""사용자별 알림 멀티 채널 fanout (v12 — 2026-05-19).

User 의 활성화된 모든 알림 채널(텔레그램/디스코드/슬랙)로 동일 메시지를 발송.

설계 원칙:
- 한 채널 실패해도 다른 채널은 계속 시도 (best-effort)
- 채널별 enable flag 체크 — 비활성 채널은 skip
- 결과 dict 반환 (어드민 진단용)

사용 패턴:
    from app.services.alert_fanout import notify_user
    notify_user(db, user.id, title="라이선스 만료 안내", message="내일부터 이용이 중단됩니다")

★운영 호출자는 `license_reminder.send_one_reminder` **하나**다★ 체결용
`notify_trade_fill` 은 운영 코드에서 부르는 곳이 0곳이다 —
`CHANNEL_DELIVERS_NOTICE` 머리말이 그 셈을 적어 둔다. 사용례를 체결로 적어 두면
이 통로가 체결을 보내는 것처럼 읽힌다(§178).
"""
from __future__ import annotations

import logging
from typing import Optional

from sqlalchemy.orm import Session

from app.models.models import User
from app.services.telegram_alert import send_telegram_alert
from app.services.discord_alert import send_discord, send_discord_detailed
from app.services.slack_alert import send_slack, send_slack_detailed
from app.services.channel_fail_reason import (
    REASON_NO_BOT_TOKEN,
    channel_fail_text,
    classify_http_failure,
    status_code_of,
)

logger = logging.getLogger(__name__)


def notify_user(
    db: Session,
    user_id: int,
    *,
    title: str,
    message: str,
    embed_fields: Optional[list[dict]] = None,
) -> dict:
    """사용자가 활성화한 모든 채널로 동시 발송.

    Args:
        db: SQLAlchemy 세션
        user_id: 대상 사용자 ID
        title: 알림 제목 (디스코드 embed / 슬랙 attachment 제목)
        message: 본문 텍스트
        embed_fields: 디스코드 [{"name", "value", "inline"}] 또는
                      슬랙 [{"title", "value", "short"}] 호환 필드

    Returns:
        {
            "telegram": True/False/None,  # None = 비활성/미설정
            "discord": ...,
            "slack": ...,
            "channels_tried": ["telegram", ...],
            "channels_ok": ["telegram", ...],
            # 실패한 채널 → **고객이 읽을 한국어 한 줄**. 사유를 모르는 회는
            # 그 채널 키가 **아예 없다**(모르는 것을 말하지 않는다 · §178).
            "channel_reasons": {"discord": "받는 쪽이 「그런 주소가 없다」 고 …"},
        }

    ★`channel_reasons` 는 더해진 칸이다(2026-10-02 · BACKLOG `ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵`)★
    종전 칸은 한 개도 안 바뀌었다 — 이 응답을 읽는 자리를 **소스로 셋 다 세었고**
    모두 **키 이름으로만** 꺼내 쓴다(dict 를 훑는 자리가 0곳이다) ::
      · `license_reminder.send_one_reminder:610` — `channels_tried`·`channels_ok`
        **둘만** 꺼낸다.
      · `notify_trade_fill:213` — 통째로 `{"channels": …}` 안에 싼다.
      · `send_test_to_user:269` — 라우트가 그대로 고객에게 돌려준다. ★이 칸을
        실제로 읽는 화면은 여기 하나다★ — 폰 「알림 채널 관리」의
        `alertChannelTestNote`.
    """
    result: dict = {"telegram": None, "discord": None, "slack": None}
    tried: list[str] = []
    ok: list[str] = []
    #: 실패한 채널 → 고객이 읽을 한 줄. ★사유를 모르는 채널은 안 담는다(§178)★
    reasons: dict[str, str] = {}

    def _note(channel: str, label: str, reason) -> None:
        """사유를 아는 회만 `reasons` 에 담는다. 모르는 회는 **아무 말도 안 한다**."""
        text = channel_fail_text(label, reason)
        if text:
            reasons[channel] = text

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        logger.debug("[fanout] user %s 없음", user_id)
        result["channels_tried"] = tried
        result["channels_ok"] = ok
        result["channel_reasons"] = reasons
        return result

    full_text = f"{title}\n\n{message}" if title else message

    # 텔레그램 (chat_id + enabled)
    if user.telegram_alerts_enabled and user.telegram_chat_id:
        tried.append("telegram")
        # send_telegram_alert 는 모듈 DEFAULT_CHAT_ID 사용 — per-user 발송은 별도 함수가 필요할 수 있음.
        # 여기서는 본인 chat_id 직접 호출.
        try:
            from app.services.telegram_alert import _get_token  # noqa: WPS437
            import httpx

            token = _get_token()
            if token:
                resp = httpx.post(
                    f"https://api.telegram.org/bot{token}/sendMessage",
                    json={
                        "chat_id": user.telegram_chat_id,
                        "text": full_text[:4000],
                        "parse_mode": "HTML",
                        "disable_web_page_preview": True,
                    },
                    timeout=8,
                )
                resp.raise_for_status()
                result["telegram"] = True
                ok.append("telegram")
            else:
                # ★서버에 봇이 없는 회는 «고객이 할 수 있는 일이 0개» 다★ 종전에는
                #   보내려다 실패한 아래 갈래와 **같은 ``False``** 여서, 그 고객은
                #   「잠시 후 다시 시도」를 영영 되풀이했다(BACKLOG `ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵ ⓐ`).
                result["telegram"] = False
                _note("telegram", "텔레그램", REASON_NO_BOT_TOKEN)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[fanout] telegram 실패 (user=%s): %s", user_id, exc)
            result["telegram"] = False
            # ★상태 코드가 있는 회만 사유가 선다★ 텔레그램이 403 을 주면 「권한이
            #   없다」, 404 면 「그런 주소가 없다」 다 — 아예 닿지 못한 회는
            #   `classify_http_failure(None)` 이 「닿지 못했다」로 읽는다.
            _note("telegram", "텔레그램", classify_http_failure(status_code_of(exc)))

    # 디스코드
    if user.discord_alerts_enabled and user.discord_webhook_url:
        tried.append("discord")
        d_ok, d_reason = send_discord_detailed(
            user.discord_webhook_url,
            content=message[:1900],
            embed_title=title,
            embed_fields=embed_fields,
        )
        result["discord"] = d_ok
        if d_ok:
            ok.append("discord")
        else:
            _note("discord", "디스코드", d_reason)

    # 슬랙
    if user.slack_alerts_enabled and user.slack_webhook_url:
        tried.append("slack")
        # 슬랙 필드 변환 (디스코드 inline → slack short)
        slack_fields = None
        if embed_fields:
            slack_fields = [
                {
                    "title": f.get("name", ""),
                    "value": f.get("value", ""),
                    "short": bool(f.get("inline", False)),
                }
                for f in embed_fields
            ]
        s_ok, s_reason = send_slack_detailed(
            user.slack_webhook_url,
            text=message[:2900],
            title=title,
            fields=slack_fields,
        )
        result["slack"] = s_ok
        if s_ok:
            ok.append("slack")
        else:
            _note("slack", "슬랙", s_reason)

    result["channels_tried"] = tried
    result["channels_ok"] = ok
    result["channel_reasons"] = reasons
    return result


def _lookup_recipient(db: Session, user: User) -> tuple[str, str]:
    """User 의 이메일(User.email)과 전화번호(TrialRegistration.phone)를 조회.

    User 모델엔 phone 컬럼이 없어 최신 TrialRegistration 에서 가져온다.
    """
    email = getattr(user, "email", "") or ""
    phone = ""
    try:
        from app.models.models import TrialRegistration
        tr = (
            db.query(TrialRegistration)
            .filter(TrialRegistration.user_id == user.id)
            .order_by(TrialRegistration.id.desc())
            .first()
        )
        phone = getattr(tr, "phone", "") or "" if tr else ""
    except Exception as exc:  # noqa: BLE001
        logger.debug("[fanout] phone 조회 실패 (user=%s): %s", user.id, exc)
    return email, phone


def notify_trade_fill(
    db: Session,
    user_id: int,
    *,
    symbol: str,
    side: str,
    qty: int,
    price: float,
    dry_run=None,
) -> dict:
    """체결(trade fill) 트리거 — 이메일/SMS(템플릿) + 활성 챗 채널로 통지.

    - 이메일/SMS 는 multi_notification 의 dry-run 지원 발송부로 전송.
    - 텔레그램/디스코드/슬랙 은 기존 notify_user 로 fanout.
    법적모델(규칙1): 체결 '사실' 통지만 — 임의 주문/자동매매 실행 아님.

    Returns:
        {"email": {...}, "sms": {...}, "channels": {notify_user 결과}}
    """
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        logger.debug("[fanout] trade_fill user %s 없음", user_id)
        return {"email": None, "sms": None, "channels": {}}

    from app.services.multi_notification import dispatch_notification_event

    email, phone = _lookup_recipient(db, user)
    full_name = getattr(user, "full_name", None) or getattr(user, "username", "") or ""

    event = dispatch_notification_event(
        "trade_fill",
        email=email,
        phone=phone,
        context={
            "full_name": full_name,
            "symbol": symbol,
            "side": side,
            "qty": qty,
            "price": price,
        },
        dry_run=dry_run,
    )
    results = {r["channel"]: r for r in event["results"]}

    # 챗 채널(텔레그램/디스코드/슬랙) fanout — 사용자가 활성화한 채널만.
    side_kr = "매수" if str(side).upper() in ("BUY", "매수", "B") else "매도"
    channels = notify_user(
        db,
        user_id,
        title="📈 체결 알림",
        message=f"{symbol} {side_kr} {qty}주 @ {price:,}원" if isinstance(price, (int, float)) else f"{symbol} {side_kr} {qty}주",
        embed_fields=[
            {"name": "종목", "value": str(symbol), "inline": True},
            {"name": "구분", "value": side_kr, "inline": True},
            {"name": "수량", "value": f"{qty}주", "inline": True},
        ],
    )

    return {
        "email": results.get("email"),
        "sms": results.get("sms"),
        "channels": channels,
    }


#: 이 채널로 **실제로** 가는 알림 — 소스로 센 것만 적는다(§178 · 2026-10-02).
#:
#: ★종전에는 테스트 메시지가 「체결/일일리포트/만료알림이 이 채널로 전송됩니다」 라고
#:   적었다 — 셋 중 **둘이 0건**이었다. 그 메시지는 고객이 방금 등록한 그 채널(텔레그램·
#:   디스코드·슬랙)로 **직접 날아가는** 글귀라, 고객은 그걸 「이제 체결이 여기로 온다」 는
#:   확인으로 읽고 앱 「알림」·푸시를 안 봤다. 시스템 트레이딩 고객에게 그것은 읽기
#:   불편이 아니라 **주문이 나간 사실을 모르는 일**이다.
#: ⑴ ★체결 — 0건★ 체결을 이 채널로 보내는 함수(`notify_trade_fill`)는 **있는데**
#:    운영 코드에서 부르는 곳이 **0곳**이다(호출자는
#:    `tests/test_d18_notification_dispatch.py` 둘뿐). 실제 체결 경로는 다른 통로를 쓴다 ::
#:      · `engine/scheduled_strategy_engine._notify` → 앱 알림함 + **운영자** 텔레그램
#:        (`TELEGRAM_CHAT_ID`) + `user_push.send_user_push`
#:      · `engine/wild_sniper._notify` → 앱 알림함 + `trade_telegram_notifier` + 푸시
#:    ⇒ ★디스코드·슬랙에는 체결이 한 통도 안 간다★
#: ⑵ ★일일리포트 — 0건★ `services/daily_report` 의 두 통로는 `TELEGRAM_CHAT_ID`
#:    (운영자)와 `FCM_ADMIN_TOKENS`(관리자 단말)다. 내용도 **전체 회원 집계**
#:    (총 회원 수·평균 수익률·시스템 CPU)로 고객용이 아니다.
#: ⑶ ★만료 안내 — 참★ 셋 중 **이것 하나만** 이 통로로 온다
#:    (`license_reminder.send_one_reminder` → `notify_user`).
#:
#: ★발송 경로는 0줄 안 바꿨다★ 체결을 이 채널로 **보내기로** 하는 것은 통 수와 비용이
#:   늘어나는 결정이라 사람이 정할 자리다(BACKLOG `ᵈʳᵛ-ʷᶠᵗᵒᵍ ㉡` 과 같은 꼴). 이 조각은
#:   «고객에게 무엇이라고 말하는가» 만 바로잡는다.
CHANNEL_DELIVERS_NOTICE = "라이선스 만료 안내"
#: 체결 알림이 **실제로** 닿는 곳 — 폰이 이미 쓰는 글자다(`(tabs)/system.tsx` 의 「알림」
#: FeatureCard 와 그 subtitle 「실시간 푸시」). 새 어휘 0글자.
FILL_NOTICE_PLACE = "앱 「알림」·푸시"


def send_test_to_user(db: Session, user_id: int) -> dict:
    """사용자가 등록한 모든 채널로 테스트 메시지 발송 — 설정 직후 검증용.

    ★이 글귀는 «고객이 방금 등록한 그 채널» 로 날아간다 — 위 `CHANNEL_DELIVERS_NOTICE`
    머리말이 셋 중 둘이 0건이었던 셈을 적어 둔다. 글자는 두 상수만 든다(사본 0곳).

    (pytest 가 함수명 `test_` 로 시작하면 자동 수집해서 충돌 → `send_test_to_user` 로 명명.)
    """
    return notify_user(
        db,
        user_id,
        title="🔔 핀큐AI 알림 테스트",
        message=(
            "이 메시지가 보이면 채널 설정이 정상입니다.\n"
            f"이 채널로는 {CHANNEL_DELIVERS_NOTICE}가 전송됩니다.\n"
            f"체결 알림은 {FILL_NOTICE_PLACE}로 받습니다."
        ),
        embed_fields=[
            {"name": "사용자 ID", "value": str(user_id), "inline": True},
            {"name": "버전", "value": "v12 (멀티 채널)", "inline": True},
        ],
    )
