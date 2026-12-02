"""고객별 매매 체결 텔레그램 알림 서비스.

기존 telegram_alert.py 가 운영자(토니) 한 명에게만 보내는 데 비해,
이 모듈은 각 고객의 `User.telegram_chat_id` 로 본인 매매 체결을 알린다.

사용처:
    from app.services.trade_telegram_notifier import notify_trade_execution
    notify_trade_execution(user_id=task.user_id, ...)

비동기 호출 시 이벤트 루프 차단을 피하려면:
    asyncio.create_task(notify_trade_execution_async(...))
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional

import httpx

from app.core.background_tasks import spawn as _spawn_bg
from app.db.database import SessionLocal
from app.engine.paper_fill import format_money, format_qty, qty_unit
from app.models.models import User

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    """tz-aware(UTC) ISO8601 타임스탬프."""
    return datetime.now(timezone.utc).isoformat()

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
_DIVIDER = "─" * 28

#: 인스턴스 자산군 → (계좌 통화, 정수 수량 여부).
#: ★없을 때 무슨 일이 있었나★ 체결 알림이 '원'·'주' 를 하드코딩하고 호출부가
#: 수량을 `int()` 로 잘라, **실제로 체결된 주문**이 고객 텔레그램에 이렇게 나갔다.
#:   업비트 0.003 BTC 매수        → "수량 0주 / 금액 0원"   (체결됐는데 0)
#:   미국주식 AAPL @ $189.42      → "가격 189원"            (통화가 틀리다)
#:   글로벌선물 0.5 ETH @ $3,214.55 → "수량 0주 / 금액 0원"
#: 자산군 이름은 `instances` 라우터의 `asset_class` 를 그대로 쓴다. 통화 구분은
#: 모의투자(`paper_trading_service.MARKET_CONFIG`)와 같은 규약이다 —
#: CCXT 현물·선물의 견적통화(USDT)는 달러로 적는다.
_ASSET_UNITS = {
    "stock": ("KRW", True),
    "kr_stock": ("KRW", True),
    "kr_futures": ("KRW", True),
    "kr_options": ("KRW", True),
    "us_stock": ("USD", True),
    "crypto": ("KRW", False),      # 업비트 원화마켓
    "spot": ("USD", False),
    "futures": ("USD", False),
}


def units_for(asset_class):
    """자산군의 (통화, 정수수량).

    ★모르는 자산군은 예전 그대로★ 원화·정수로 본다. 통화를 지어내거나 알림을
    통째로 거르는 것보다, 지금까지와 같은 표기를 유지하는 편이 덜 나쁘다.
    """
    return _ASSET_UNITS.get((asset_class or "").strip().lower(), ("KRW", True))


def _total_amount(price: Optional[float], qty: float) -> Optional[float]:
    """단가 × 수량. **단가를 모르면 금액도 모른다**(``None``) — 0 이 아니다."""
    if isinstance(price, bool) or not isinstance(price, (int, float)):
        return None
    if price <= 0:
        return None
    return float(price) * float(qty or 0)


def _format_execution_msg(
    side: str,
    stock_name: str,
    stock_code: str,
    qty: float,
    price: Optional[float],
    total_amount: Optional[float],
    profit: Optional[float] = None,
    profit_rate: Optional[float] = None,
    asset_class: Optional[str] = None,
) -> str:
    """체결 알림 메시지 포맷. 금액·수량은 **그 자산군의 통화·수량 단위**로 적는다.

    표기 규칙을 여기서 새로 만들지 않는다 — 모의투자 체결 엔진과 같은 한 벌
    (`paper_fill.format_money` · `format_qty` · `qty_unit`)을 쓴다.

    ★단가를 못 받은 회는 «0원» 이라고 적지 않는다(2026-09-18 · §178)★
      여태 이 자리는 `float(price or 0)` 이라, 단가를 재지 못한 호출부가
      「💰 가격: $0.00 · 💵 금액: $0.00」 을 **체결 통지로** 내보냈다. 체결은
      사실인데 숫자가 거짓이라, 고객은 그 값을 체결가로 읽는다. 모르면 모른다고
      적고, 종목·수량은 그대로 알린다.
    """
    side_emoji = "🟢" if side in ("매수", "buy", "BUY") else "🔴"
    side_label = "매수" if side in ("매수", "buy", "BUY") else "매도"
    currency, integer_qty = units_for(asset_class)
    known_px = (
        isinstance(price, (int, float)) and not isinstance(price, bool) and price > 0
    )
    price_text = format_money(price, currency) if known_px else "체결단가 미확인"
    amount_text = (
        format_money(total_amount, currency)
        if known_px and isinstance(total_amount, (int, float))
        else "체결단가 미확인"
    )

    msg = (
        f"{side_emoji} <b>{side_label} 체결</b>\n"
        f"{_DIVIDER}\n"
        f"📈 종목: <b>{stock_name}</b> <code>({stock_code})</code>\n"
        f"💰 가격: <b>{price_text}</b>\n"
        f"📊 수량: <b>{format_qty(qty, integer_qty)}</b>{qty_unit(integer_qty)}\n"
        f"💵 금액: <code>{amount_text}</code>\n"
    )

    if profit is not None and profit_rate is not None:
        sign = "+" if profit >= 0 else ""
        emoji = "📈" if profit >= 0 else "📉"
        msg += (f"{emoji} 수익: <b>{sign}{format_money(profit, currency)}</b> "
                f"({sign}{profit_rate:.2f}%)\n")

    msg += f"{_DIVIDER}\n"
    msg += "ℹ️ 핀큐AI 시스템 트레이딩"
    return msg


def _resolve_chat_id(user_id: int) -> Optional[str]:
    """User.id → telegram_chat_id 조회. 비활성/미등록 사용자면 None."""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return None
        if not getattr(user, "telegram_alerts_enabled", True):
            return None
        chat_id = getattr(user, "telegram_chat_id", None)
        if not chat_id:
            return None
        return str(chat_id).strip() or None
    finally:
        db.close()


def _send_sync(chat_id: str, text: str) -> bool:
    """동기 발송 (백그라운드 스레드 안전)."""
    if not TELEGRAM_BOT_TOKEN:
        logger.warning("[TradeTelegram] TELEGRAM_BOT_TOKEN 미설정 — 알림 스킵")
        return False
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    try:
        with httpx.Client(timeout=8) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.error("[TradeTelegram] 발송 실패 chat=%s: %s", chat_id, exc)
        return False


async def _send_async(chat_id: str, text: str) -> bool:
    """비동기 발송 (FastAPI 라우터 내부에서 안전)."""
    if not TELEGRAM_BOT_TOKEN:
        logger.warning("[TradeTelegram] TELEGRAM_BOT_TOKEN 미설정 — 알림 스킵")
        return False
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.error("[TradeTelegram] 발송 실패 chat=%s: %s", chat_id, exc)
        return False


# ─── 앱 알림함(고객 본인) ────────────────────────────────────────────────────
# ★왜 여기 있나(2026-09-19 · BACKLOG ˢⁿᵖ-b′³ᵇ)★ 아래 세 함수는 여태 **텔레그램
#   한 통로**뿐이었다 — `_resolve_chat_id` 가 비면 조용히 ``False`` 를 돌려주고
#   끝난다. 즉 텔레그램을 연결하지 않은 고객은 자기 주문이 체결됐는지 접수됐는지
#   앱 어디에서도 다시 볼 수 없었다(코인 봇·예약매매 엔진이 겪던 그 병이다 —
#   `wild_sniper._notify` · `scheduled_strategy_engine._notify`).
#   그래서 **먼저 앱 알림함에 적고** 그다음 종전 통로로 보낸다. 두 통로는 서로를
#   막지 않는다 — 텔레그램이 터져도 알림함 행은 이미 적혀 있고, 그 반대도 같다.
#
# ★푸시(FCM)는 여기서 보내지 않는다★ 발송 횟수가 늘어나는 일은 따로 재기로 한
#   자리다(BACKLOG ˢⁿᵖ-c·ᶜᵖⁿ-c). 여기서 느는 것은 DB 한 줄뿐이다.
#
# ★`notify_market_alert` 는 일부러 안 건드린다★ 그 함수를 부르는 코인 봇은
#   **제가 이미** `save_user_inbox_message` 를 부른다(`wild_sniper.py`) — 여기서
#   또 적으면 같은 사건이 알림함에 두 줄로 선다.

#: 체결 알림이 알림함에서 갖는 타입 → 앱 아이콘 `execution`.
TRADE_EXECUTION_TYPE = "EXECUTION"
#: 접수 알림 → `signal`. ★접수는 체결이 아니다(§178)★ 같은 아이콘을 주면
#: 목록에서 둘이 구별되지 않는다.
TRADE_ACCEPTED_TYPE = "ALERT"

#: 텔레그램 HTML 태그. 앱 알림함은 평문이라 걷어내고 적는다.
_TAG_RE = re.compile(r"</?(?:b|i|u|s|code|pre|a)(?:\s[^>]*)?>")


def _plain_text(html: str) -> str:
    """텔레그램 HTML → 평문. ★문구를 여기서 새로 짓지 않는다★ 발송되는 글
    **그대로** 적는다 — 두 통로가 다른 말을 하면 고객이 한 사건을 두 가지로 읽는다.
    """
    text = _TAG_RE.sub("", html or "")
    return (text.replace("&lt;", "<").replace("&gt;", ">")
                .replace("&amp;", "&")).strip()


def _inbox_title(msg: str, stock_name: str, stock_code: str) -> str:
    """알림함 제목 = 발송 글의 첫 줄 + 종목. 목록에서 한 줄만 보이는 자리다."""
    head = _plain_text(msg).split("\n")[0].strip()
    label = (stock_name or stock_code or "").strip()
    return f"{head} — {label}" if label else head


def _inbox_body(msg: str) -> str:
    """알림함 본문 = 첫 줄(제목으로 갔다)과 구분선을 걷어낸 나머지."""
    lines = _plain_text(msg).split("\n")[1:]
    kept = [ln for ln in lines if set(ln.strip()) - {"─"}]
    return "\n".join(kept).strip()


def _save_trade_inbox(
    user_id: int,
    msg: str,
    stock_name: str,
    stock_code: str,
    message_type: str,
) -> bool:
    """이 알림을 **그 고객의** 앱 알림함에 남긴다. 실패해도 매매·발송을 막지 않는다.

    ★주인을 모르면 한 줄도 안 적는다(§178)★ 판정은 `app_inbox` 한 벌이다 —
    `user_id` 가 없으면 전체 공지(``NULL``)로 떨어져 **남의 체결이 모든 고객에게**
    보인다.
    """
    try:
        from app.services.app_inbox import save_user_inbox_message
        return save_user_inbox_message(
            user_id,
            _inbox_title(msg, stock_name, stock_code),
            _inbox_body(msg),
            message_type,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[TradeTelegram] 앱 알림함 저장 실패 — 앱에서 다시 볼 수 없습니다: %s", exc)
        return False


# ─── 공개 API ────────────────────────────────────────────────────────────────

def notify_trade_execution(
    user_id: int,
    side: str,
    stock_name: str,
    stock_code: str,
    qty: float,
    price: Optional[float],
    profit: Optional[float] = None,
    profit_rate: Optional[float] = None,
    asset_class: Optional[str] = None,
) -> bool:
    """체결 1건을 사용자 텔레그램에 알림 (동기). 미설정 사용자는 자동 스킵.

    엔진의 동기 콜백에서 호출하기 위한 fire-and-forget 인터페이스.

    ★2026-09-19★ 먼저 **앱 알림함**에 남기고 그다음 텔레그램을 시도한다 —
    텔레그램을 연결하지 않은 고객도 앱 「알림」 화면에서 다시 볼 수 있다.
    돌려주는 값은 종전 그대로 **텔레그램 발송** 성공 여부다(호출부가 그 뜻으로 쓴다).
    """
    total = _total_amount(price, qty)
    msg = _format_execution_msg(
        side=side,
        stock_name=stock_name or stock_code,
        stock_code=stock_code,
        qty=qty,
        price=price,
        total_amount=total,
        profit=profit,
        profit_rate=profit_rate,
        asset_class=asset_class,
    )
    _save_trade_inbox(user_id, msg, stock_name, stock_code, TRADE_EXECUTION_TYPE)
    chat_id = _resolve_chat_id(user_id)
    if not chat_id:
        return False
    return _send_sync(chat_id, msg)


async def notify_trade_execution_async(
    user_id: int,
    side: str,
    stock_name: str,
    stock_code: str,
    qty: float,
    price: Optional[float],
    profit: Optional[float] = None,
    profit_rate: Optional[float] = None,
    asset_class: Optional[str] = None,
) -> bool:
    """체결 1건을 사용자 텔레그램에 알림 (비동기).

    ★동기판과 같은 순서다★ 앱 알림함 먼저, 그다음 텔레그램. DB 는 동기 세션이라
    이벤트 루프를 막지 않게 스레드로 넘긴다.
    """
    total = _total_amount(price, qty)
    msg = _format_execution_msg(
        side=side,
        stock_name=stock_name or stock_code,
        stock_code=stock_code,
        qty=qty,
        price=price,
        total_amount=total,
        profit=profit,
        profit_rate=profit_rate,
        asset_class=asset_class,
    )
    await asyncio.to_thread(
        _save_trade_inbox, user_id, msg, stock_name, stock_code, TRADE_EXECUTION_TYPE,
    )
    chat_id = _resolve_chat_id(user_id)
    if not chat_id:
        return False
    return await _send_async(chat_id, msg)


def notify_trade_accepted(
    user_id: int,
    side: str,
    stock_name: str,
    stock_code: str,
    qty: float,
    price: float,
    asset_class: Optional[str] = None,
) -> bool:
    """주문 **접수** 1건 알림 — 체결이 아니다(§178).

    브로커가 주문을 접수했을 뿐 체결은 확정되지 않은 시점에 쓴다.
    KIS 해외주식처럼 접수만 보고(`filled_qty=0`)하는 어댑터는 지정가 주문이
    끝내 체결되지 않을 수 있으므로, '체결'로 알리면 사실과 다른 통지가 된다.

    ★금액·수량 표기는 자산군을 따른다★ 통화·단위 없이 숫자만 적으면 달러 주문의
    189.42 가 "189" 로, 0.003 BTC 주문이 "0" 으로 나간다.

    ★2026-09-19★ 체결 알림과 같이 **앱 알림함 먼저**, 그다음 텔레그램이다.
    """
    side_emoji = "🟢" if side in ("매수", "buy", "BUY") else "🔴"
    side_label = "매수" if side in ("매수", "buy", "BUY") else "매도"
    currency, integer_qty = units_for(asset_class)
    # 시장가는 요청 가격이 0 으로 들어온다 — '0원'으로 표기하면 오정보.
    px = float(price or 0)
    price_line = (f"💰 주문가: <b>{format_money(px, currency)}</b>\n" if px > 0
                  else "💰 주문가: <b>시장가</b>\n")

    msg = (
        f"📨 {side_emoji} <b>{side_label} 주문 접수</b>\n"
        f"{_DIVIDER}\n"
        f"📈 종목: <b>{stock_name or stock_code}</b> <code>({stock_code})</code>\n"
        f"{price_line}"
        f"📊 수량: <b>{format_qty(qty, integer_qty)}</b>{qty_unit(integer_qty)}\n"
        f"{_DIVIDER}\n"
        f"ℹ️ 접수 단계이며 <b>체결이 아닙니다</b>. 체결 여부는 증권사 주문내역에서 확인하세요.\n"
        f"ℹ️ 핀큐AI 시스템 트레이딩"
    )
    _save_trade_inbox(user_id, msg, stock_name, stock_code, TRADE_ACCEPTED_TYPE)
    chat_id = _resolve_chat_id(user_id)
    if not chat_id:
        return False
    return _send_sync(chat_id, msg)


def notify_market_alert(user_id: int, title: str, body: str) -> bool:
    """시장 상황 알림 (장 개시/마감, 급변 알림 등 일반 메시지)."""
    chat_id = _resolve_chat_id(user_id)
    if not chat_id:
        return False
    text = f"📡 <b>{title}</b>\n{_DIVIDER}\n{body}"
    return _send_sync(chat_id, text)


# ─── 긴급정지(/stop) — 안전 기능 ──────────────────────────────────────────────
# 법적 모델: 봇 임의 자동매매는 금지지만, 사용자가 트리거하는 긴급정지(/stop)는
#   "실행중 전략/인스턴스를 안전하게 멈추는" 안전 기능이므로 사전동의 없이 허용된다.
#   실주문을 새로 내지 않고, 오직 러닝 태스크를 취소·정지만 한다.

def group_failed_by_reason(failed, reasons=None) -> list:
    """정지에 **실패** 한 계좌를 «무엇이 아직 도는가» 로 묶는다.

    (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ¹) 고객이 지금 해야 할 행동이 사유마다
    다르다 — 코인 봇이 안 멈췄으면 스나이퍼 화면에서 직접 [정지], 매매 엔진이 안
    끊겼으면 증권사 앱에서 미체결을 봐야 한다. 「정지 실패 2건」만으로는 둘 다 못 한다.

    ★사유를 «모르는» 계좌는 빈 사유로 묶어 그대로 둔다★ 예외로 죽은 갈래는 백엔드도
    무엇이 도는지 모른다 — 지어내지 않는다(§178). 호출부가 그 묶음을 안 적는다.

    Returns: `[(사유, [인스턴스 id...]), ...]` — 사유가 있는 묶음이 앞이다.
    """
    groups: dict = {}
    for iid in (failed or []):
        why = str((reasons or {}).get(iid) or "").strip()
        groups.setdefault(why, []).append(iid)
    return sorted(groups.items(), key=lambda kv: (kv[0] == "", kv[0]))


def _format_emergency_stop_msg(
    stopped: list[int],
    failed: list[int],
    reason: str,
    open_orders_note: str = "",
    failed_reasons: dict | None = None,
    strategy_stop_error: str = "",
) -> str:
    """긴급정지 결과 알림 메시지 포맷 (tz-aware 타임스탬프 포함).

    `open_orders_note` 는 ★멈춘 전략들이 증권사에 남긴 미체결 주문★ 한 문장이다
    (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹). 빈 문자열이면 종전과 **글자 하나
    다르지 않은** 메시지가 나간다 — 할 말이 없을 때 문장을 지어내지 않는다(§178).

    `failed_reasons` 는 그 계좌에서 **무엇이 아직 도는지**다(같은 날 ᵃ¹). 안 주면
    종전과 같은 한 줄만 나간다 — 옛 호출부는 글자 하나 달라지지 않는다.

    `strategy_stop_error` 는 ★예약매매 일시정지가 통째로 터졌다★ 는 사실이다
    (같은 날 ᵃ²ᵃ). 그 갈래에서는 전략이 **계속 주문할 수 있는데** 종전 메시지는
    「안전하게 정지했습니다」로 끝났다 — 긴급정지에서 가장 나쁜 거짓이다(§178).
    빈 문자열이면 종전과 글자 하나 다르지 않다.

    ★오류 원문은 싣지 않는다★ 텔레그램 답장(`format_emergency_stop_reply`)과
    같은 규칙이다 — DB 예외 문자열에는 경로·연결 문자열이 섞여 나갈 수 있다.
    고객이 해야 할 행동은 원문과 무관하게 하나다(앱에서 직접 확인·정지).
    """
    ts = _utc_now_iso()
    # ★첫 줄이 가장 많이 읽히는 줄이다★ 텔레그램 잠금화면·대화목록 미리보기는
    #   본문을 안 열어도 이 한 줄만 보여 준다 — 못 멈춘 갈래에서 「완료」는
    #   고객이 보는 **첫 거짓말**이 된다(§178). 그래서 갈래마다 가른다.
    if failed:
        # 계좌 자체가 안 멈췄다 — 그 계좌의 매매 엔진은 지금도 주문을 낸다.
        title = "🛑 <b>긴급정지 — 일부가 안 멈췄습니다</b>"
    elif strategy_stop_error:
        # 계좌는 멈췄지만 예약 매매 일시정지가 통째로 터졌다(롤백됐을 수 있다).
        title = "🛑 <b>긴급정지 — 예약 매매는 못 멈췄을 수 있습니다</b>"
    else:
        title = "🛑 <b>긴급정지 완료</b>"
    lines = [
        title,
        _DIVIDER,
        f"⏹️ 정지된 전략: <b>{len(stopped)}</b>건",
    ]
    if stopped:
        lines.append(f"   • 인스턴스: <code>{', '.join(map(str, stopped))}</code>")
    if failed:
        lines.append(f"⚠️ 정지 실패: <b>{len(failed)}</b>건 <code>{', '.join(map(str, failed))}</code>")
        for why, ids in group_failed_by_reason(failed, failed_reasons):
            if not why:
                continue  # 무엇이 도는지 모른다 — 지어내지 않는다(§178)
            lines.append(f"   • <code>{', '.join(map(str, ids))}</code>: {why}")
    if strategy_stop_error:
        # ★계좌는 멈췄어도 예약매매는 «안 멈췄을 수 있다»★ 일시정지 커밋이 통째로
        #   터진 갈래다 — 롤백됐으면 그 전략들은 아직 돌고 주문을 낸다.
        lines.append("⚠️ 예약 매매 일시정지 중 오류가 났습니다 — "
                     "★이 전략들은 계속 주문이 나갈 수 있습니다★")
    if open_orders_note:
        # ★「안전하게 정지했습니다」로 끝내면 거짓이 된다★ 전략은 멈췄지만 증권사에
        #   이미 나간 지정가 주문은 살아 있다 — 긴급정지는 그것을 취소하지 않는다.
        lines.append(f"⚠️ {open_orders_note}")
    if strategy_stop_error:
        # 가장 나쁜 갈래다 — 「정지했습니다」로 끝내지 않는다(§178).
        tail = "ℹ️ 예약 매매를 멈추지 못했을 수 있습니다 — 앱에서 직접 확인하고 정지하세요."
    elif open_orders_note:
        tail = "ℹ️ 실행중 전략을 정지했습니다 — 증권사에 이미 낸 주문은 그대로입니다."
    else:
        tail = "ℹ️ 실행중 전략을 안전하게 정지했습니다."
    lines += [
        f"📄 사유: {reason}",
        _DIVIDER,
        f"🕒 <code>{ts}</code> (UTC)",
        tail,
    ]
    return "\n".join(lines)


def _active_strategy_ids_by_instance(session, user_id: int) -> dict:
    """정지를 걸기 **전** 에 계좌별로 돌고 있던 예약매매 전략 id — 질의 **한 번**.

    (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ) 계좌마다 질의하지 않는다 —
    긴급정지는 계좌 수만큼 왕복하면 안 되는 자리다.

    못 읽으면 **빈 표**를 돌려준다 — 긴급정지가 이것 때문에 실패하면 안 된다.
    빈 표는 「멈춘 전략이 없다」가 아니라 「이 갈래에서 더 셀 것이 없다」는 뜻이고,
    실제로 멈춘 전략은 아래 sweep 이 제 몫을 따로 센다.
    """
    out: dict = {}
    try:
        from app.engine.scheduled_strategy_engine import ACTIVE_STATUSES
        from app.models.models import ScheduledStrategy

        rows = (session.query(ScheduledStrategy.id, ScheduledStrategy.instance_id)
                .filter(ScheduledStrategy.user_id == user_id,
                        ScheduledStrategy.status.in_(list(ACTIVE_STATUSES)))
                .all())
        for row in rows:
            inst_id = row[1]
            if inst_id is None:
                # 인스턴스에 안 걸린 전략은 아래 sweep 몫이다 — 두 번 세지 않는다.
                continue
            out.setdefault(int(inst_id), []).append(int(row[0]))
    except Exception as exc:  # noqa: BLE001
        logger.warning("[EmergencyStop] 정지 전 전략 스냅샷 실패 user=%s: %s", user_id, exc)
    return out


def _halted_despite_stop_failure(session, strategy_ids) -> tuple:
    """정지가 **예외로 죽은** 계좌에서 그래도 이미 멈춰진 전략 id, 그리고 확인 못 한 건수.

    (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ) `stop_instance` 는 예외를 던지기
    **전에** `pause_strategies_for_instance` 로 전략을 'paused' 로 **커밋했을 수
    있다**. 그렇게 멈춰진 전략은 뒤 sweep(`ACTIVE_STATUSES`)도 못 본다 — 둘 다
    놓치면 그 계좌의 미체결은 아무 데서도 세이지 않는다. 정지에 실패한 계좌일수록
    미체결이 남을 확률이 높은데, 바로 그 계좌가 합계에서 빠지고 있었다.

    아직 'paused' 가 아닌 전략은 **여기서 세지 않는다** — 뒤 sweep 이 잡아 같은
    합계에 넣으므로, 여기서 세면 두 번 세인다.

    Returns:
        `(멈춰 있는 전략 id 목록, 확인하지 못한 전략 수)`. 질의가 터지면 0 으로
        만들지 않고 **못 센 건수 그대로** 돌려준다(§178).
    """
    ids = [int(s) for s in (strategy_ids or [])]
    if not ids:
        return [], 0
    try:
        from app.models.models import ScheduledStrategy

        rows = (session.query(ScheduledStrategy.id)
                .filter(ScheduledStrategy.id.in_(ids),
                        ScheduledStrategy.status == "paused")
                .all())
        return [int(r[0]) for r in rows], 0
    except Exception as exc:  # noqa: BLE001
        logger.error("[EmergencyStop] 정지 실패 계좌의 전략 확인 실패: %s", exc)
        return [], len(ids)


def _recover_session_after_failure(session) -> bool:
    """예외로 죽은 계좌 뒤로 세션을 되살린다 — 되살렸거나 멀쩡하면 True.

    (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ²) `stop_instance` 는 세 갈래에서
    `db.commit()` 을 부르고, 그 커밋이 터지면 SQLAlchemy 세션은 **롤백 전까지 어떤
    질의도 받지 않는다**(`PendingRollbackError`). 예전에는 루프의 `except` 가 로그만
    남기고 그 세션을 그대로 들고 다음 계좌로 갔다 — 그래서

      ① 남은 계좌의 `stop_instance` 가 **전부** 같은 이유로 터지고(첫 질의에서),
      ② 뒤 sweep 도 같은 이유로 터져 «인스턴스에 안 걸린 전략» 이 **하나도 안 멈췄다.**

    즉 계좌 하나의 커밋 실패가 **긴급정지 전체를 못 멈추게** 만들었다. 긴급정지에서
    가장 나쁜 갈래다 — 고객은 「긴급정지 완료」를 받는데 전략은 계속 주문을 낸다.

    ★멀쩡한 세션은 건드리지 않는다★ `is_active` 가 True 면(=롤백 대기 아님) 롤백하지
    않는다 — 롤백은 아직 커밋되지 않은 **다른 계좌의 정지 실패 표시**까지 되돌린다.
    알 수 없으면(구버전·주입된 가짜 세션) 롤백을 시도한다 — 못 멈추는 것이 더 나쁘다.

    ★이미 커밋된 정지는 되돌아가지 않는다★ 전략 일시정지는
    `pause_strategies_for_instance` 가 **스스로 커밋한다**
    (`scheduled_strategy_engine.py:1727`) — 롤백이 무르는 것은 터진 그 커밋의 몫뿐이고,
    그것은 애초에 DB 에 반영되지 않았다.
    """
    if getattr(session, "is_active", None) is True:
        return True
    try:
        session.rollback()
        return True
    except Exception as exc:  # noqa: BLE001
        # ★조용히 넘기지 않는다★ 이 뒤의 정지·집계는 믿을 수 없다.
        logger.error(
            "[EmergencyStop] 세션 롤백 실패 — 이 뒤의 정지·집계를 믿을 수 없다: %s", exc)
        return False


async def emergency_stop_all(
    user_id: int,
    reason: str = "사용자 긴급정지(/stop)",
    *,
    manager=None,
    db=None,
    notify: bool = True,
) -> dict:
    """사용자의 실행중(running) 전략/인스턴스를 전부 안전 정지한다(/stop).

    실주문을 내지 않고 러닝 태스크만 정지. 정직 규칙(§178): 실제 정지된 건수만
    보고하며, 실패는 숨기지 않는다. 텔레그램 알림은 best-effort(발송성공 위조 금지).

    Args:
        user_id: 대상 사용자.
        reason: 정지 사유(감사 로그/알림용).
        manager: InstanceManager 주입(테스트). 미지정 시 싱글톤 사용.
        db: SQLAlchemy 세션 주입(테스트). 미지정 시 SessionLocal.
        notify: True 면 결과를 사용자 텔레그램으로 통지.

    Returns:
        {status, user_id, stopped:[id...], failed:[id...], count, reason, ts,
         notified: bool}
    """
    from app.models.models import TradingInstance as TradingInstanceModel

    if manager is None:
        from app.services.instance_manager import instance_manager as manager

    session = db if db is not None else SessionLocal()
    own_session = db is None
    stopped: list[int] = []
    failed: list[int] = []
    # 정지에 실패한 계좌에서 «무엇이 아직 도는가» — 고객이 할 행동이 사유마다 다르다.
    stop_failed_reasons: dict = {}
    paused_strategies: list[int] = []
    # 계좌를 건너 «멈춘 전략» 전부 — 미체결 합계를 한 번에 세기 위한 것(중복 없음).
    halted_strategy_ids: list[int] = []
    # 정지가 «예외로» 죽은 계좌에서 멈췄는지 아직 모르는 전략 id — 루프가 끝난 뒤 확인한다.
    unverified_ids: list[int] = []
    # 그 확인마저 못 한 전략 수 — 「없다」로 바꾸지 않고 그대로 말한다(§178).
    unverified_halted: int = 0
    strategy_stop_error: str = ""
    open_orders_note: str = ""
    try:
        running = (
            session.query(TradingInstanceModel)
            .filter(
                TradingInstanceModel.user_id == user_id,
                TradingInstanceModel.status == "running",
            )
            .all()
        )
        # ★정지에 «실패» 한 계좌일수록 미체결이 남는다★ (2026-09-14 · BACKLOG
        #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ) 예외로 죽은 계좌는 `paused_strategies` 를 못 받고,
        #   그 안에서 이미 'paused' 로 커밋된 전략은 뒤 sweep 도 못 본다. 그래서
        #   멈추기 **전** 의 계좌별 전략 id 를 한 번에 찍어 둔다(질의 한 번).
        active_by_instance = (
            _active_strategy_ids_by_instance(session, user_id) if running else {}
        )
        for inst in running:
            try:
                one = await manager.stop_instance(session, inst.id, user_id)
                # ★멈추지 못한 계좌를 «정지됨» 으로 세지 않는다★ (2026-09-14 · BACKLOG
                #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ¹) `stop_instance` 는 못 멈춰도 **예외를 던지지
                #   않는다** — 엔진 task 가 5초 안에 안 끊겼거나(STOP_TIMEOUT_REASON)
                #   코인 봇이 아직 도는 갈래(SNIPER_STOP_FAILED_REASON)에서
                #   `status:'stop_failed'` 를 **값으로** 낸다. 예전에는 그 값을 보지
                #   않고 무조건 `stopped` 에 담았다 — 실계좌에서는 계속 주문이 나가는데
                #   알림은 「⏹️ 정지된 전략 N건」에 그 계좌를 세고 「정지 실패」에는
                #   적지 않았다(§178 가짜 성공). 삭제 라우트는 이미 이 값을 본다
                #   (`instances.py:697`) — 긴급정지만 안 보고 있었다.
                if isinstance(one, dict) and one.get("status") == "stop_failed":
                    failed.append(inst.id)
                    stop_failed_reasons[inst.id] = str(one.get("reason") or "").strip()
                else:
                    stopped.append(inst.id)
                # ★[중지] 가 이미 센 것을 버리지 않는다★ (2026-09-14 · BACKLOG
                #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹) 예전에는 응답 dict 를 통째로 버리고 id 만
                #   담았다 — 그래서 계좌마다 이미 계산된 미체결 사실이 사라졌다.
                #   여기서는 «문장» 이 아니라 «멈춘 전략 id» 만 모은다. 문장은 계좌
                #   수만큼 늘어나면 안 되므로 맨 끝에서 한 번만 짓는다.
                if isinstance(one, dict):
                    for sid in (one.get("paused_strategies") or []):
                        if isinstance(sid, int) and sid not in halted_strategy_ids:
                            halted_strategy_ids.append(sid)
            except Exception as exc:  # noqa: BLE001
                logger.error("[EmergencyStop] 인스턴스 #%s 정지 실패: %s", inst.id, exc)
                failed.append(inst.id)
                # 멈췄는지 «모르는» 전략이다 — 루프가 끝난 뒤 한 번에 확인한다.
                for sid in active_by_instance.get(inst.id, []):
                    if sid not in unverified_ids:
                        unverified_ids.append(sid)
                # ★깨진 세션을 그대로 들고 다음 계좌로 가지 않는다★ (2026-09-14 ·
                #   BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹ᵃ²) 커밋에서 터졌으면 이 세션은
                #   롤백 전까지 질의를 못 받는다 — 남은 계좌와 sweep 이 **전부**
                #   덩달아 못 멈춘다. 여기서 한 번 되살린다(자세한 근거는 helper).
                _recover_session_after_failure(session)

        # ★정지 실패 계좌의 몫은 sweep «전» 에 센다★ 지금 'paused' 인 전략은
        #   `pause_strategies_for_instance` 가 이미 커밋한 것뿐이다(sweep 은 아직
        #   돌지 않았다) — 두 갈래가 섞이지 않고, 아직 도는 전략은 sweep 이 잡는다.
        if unverified_ids:
            already, unverified_halted = _halted_despite_stop_failure(
                session, unverified_ids
            )
            for sid in already:
                if sid not in halted_strategy_ids:
                    halted_strategy_ids.append(sid)

        # ★예약매매 전략을 전부 멈춘다★ (2026-08-18)
        #   예전에는 running 인스턴스만 정지시켰다. 그런데 예약매매 엔진은
        #   `TradingInstance.status` 를 **어디서도 확인하지 않는다** — 즉
        #   **긴급정지를 눌러도 전략은 계속 실주문을 냈다.**
        #   인스턴스 정지가 실패했거나(위 failed), 인스턴스가 애초에 running 이
        #   아니었던 전략까지 확실히 잡기 위해 사용자 단위로 한 번 더 훑는다.
        # 이 sweep 이 더한 몫의 시작점 — 커밋에 실패해 롤백되면 여기까지 되돌린다.
        sweep_mark = len(halted_strategy_ids)
        try:
            from app.engine.scheduled_strategy_engine import ACTIVE_STATUSES
            from app.models.models import ScheduledStrategy

            rows = (session.query(ScheduledStrategy)
                    .filter(ScheduledStrategy.user_id == user_id,
                            ScheduledStrategy.status.in_(list(ACTIVE_STATUSES)))
                    .all())
            for s_row in rows:
                prev = s_row.status
                s_row.status = "paused"
                s_row.note = ((s_row.note or "")
                              + "\n[paused_from=" + prev + "] [emergency_stop] "
                              + str(reason)
                              + " — 긴급정지로 자동 일시정지됨. 재개는 수동.")
                paused_strategies.append(s_row.id)
                # ★인스턴스에 안 걸린 전략도 같은 합계에 넣는다★ 이 sweep 이 잡는
                #   전략은 running 인스턴스에 속하지 않아, 위 루프에서는 세지 않았다.
                if s_row.id not in halted_strategy_ids:
                    halted_strategy_ids.append(s_row.id)
            if paused_strategies:
                session.commit()
        except Exception as exc:  # noqa: BLE001
            # ★긴급정지는 어떤 경우에도 중단되면 안 된다★
            #   전략 일시정지에서 터졌다고 예외를 올리면, 이미 성공한 인스턴스
            #   정지 결과마저 호출부에 전달되지 않는다. 롤백 자체가 또 실패할 수도
            #   있으므로(세션 구현에 따라) 그것도 따로 감싼다 —
            #   **예외 처리 안에서 나는 예외가 원래 오류를 덮는 것**이 가장 나쁘다.
            try:
                session.rollback()
            except Exception as rb_exc:  # noqa: BLE001
                logger.warning("[EmergencyStop] 롤백 실패(무시): %s", rb_exc)
            # 여기서 실패하면 ★전략이 계속 주문할 수 있다★ — 절대 조용히 넘기지 않는다.
            logger.error("[EmergencyStop] 전략 일시정지 실패 user=%s: %s", user_id, exc)
            strategy_stop_error = str(exc)[:300]
            # ★롤백된 전략을 «멈췄다» 고 세지 않는다★ (§178) 커밋이 안 됐으면 그
            #   전략들은 아직 돌고 있다 — 미체결 합계의 모수에서 뺀다.
            del halted_strategy_ids[sweep_mark:]

        # ★한 문장이다 — 계좌마다 한 문단이 아니다★ (2026-09-14 · BACKLOG
        #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ¹) 고객이 할 행동은 어느 계좌·어느 전략이든 같다
        #   (증권사 앱에서 미체결 확인·취소). 그래서 멈춘 전략 전부를 한 번에 세어
        #   합계 한 문장으로 만든다. 세션이 닫히기 전에 세야 한다.
        if halted_strategy_ids or unverified_halted:
            try:
                from app.engine.scheduled_strategy_engine import (
                    _unsettled_count as _report_int,  # 표를 읽는 규칙은 한 벌이다
                    instance_emergency_stop_unsettled_note,
                    instance_pause_unsettled_report,
                )
                report = (instance_pause_unsettled_report(session, halted_strategy_ids)
                          if halted_strategy_ids else
                          {"strategies": 0, "uncounted": 0, "acked": 0, "submitting": 0})
                # ★확인조차 못 한 전략을 «0건» 으로 합치지 않는다★ (§178) 고객이
                #   /stop 을 누른 순간 돌고 있었고, 그 계좌는 정지에 실패했다 —
                #   주문이 남았는지 «모른다» 가 사실이므로 그대로 uncounted 로 말한다.
                if unverified_halted and isinstance(report, dict):
                    report["strategies"] = (
                        _report_int(report.get("strategies")) + unverified_halted)
                    report["uncounted"] = (
                        _report_int(report.get("uncounted")) + unverified_halted)
                open_orders_note = instance_emergency_stop_unsettled_note(report) or ""
            except Exception as exc:  # noqa: BLE001
                # ★못 센 것을 «없다» 로 바꾸지 않는다★ (§178) 여기서 터졌다는 것은
                #   전부 못 셌다는 뜻이므로, 그 사실 그대로 uncounted 로 말한다.
                #   긴급정지 자체는 어떤 경우에도 이 때문에 실패하지 않는다.
                logger.error("[EmergencyStop] 미체결 합계 실패 user=%s: %s", user_id, exc)
                try:
                    from app.engine.scheduled_strategy_engine import (
                        instance_emergency_stop_unsettled_note,
                    )
                    open_orders_note = instance_emergency_stop_unsettled_note({
                        "strategies": len(halted_strategy_ids) + unverified_halted,
                        "uncounted": len(halted_strategy_ids) + unverified_halted,
                        "acked": 0,
                        "submitting": 0,
                    }) or ""
                except Exception:  # noqa: BLE001
                    open_orders_note = ""
    finally:
        if own_session:
            session.close()

    result = {
        "status": "stopped",
        "user_id": user_id,
        "stopped": stopped,
        "failed": failed,
        # ★더하는 칸이다★ 실패한 계좌에서 무엇이 아직 도는지 — 모르는 계좌는 빈 문자열.
        "stop_failed_reasons": stop_failed_reasons,
        "count": len(stopped),
        # 예약매매 전략까지 실제로 멈췄는지 — 인스턴스만 세면 "다 멈췄다" 가 거짓이 된다.
        "paused_strategies": paused_strategies,
        "strategy_stop_error": strategy_stop_error,
        # ★더하는 칸이다★ 할 말이 없으면 빈 문자열 — 옛 호출부는 종전과 같다.
        "open_orders_note": open_orders_note,
        "reason": reason,
        "ts": _utc_now_iso(),
        "notified": False,
    }

    if notify:
        chat_id = _resolve_chat_id(user_id)
        if chat_id:
            msg = _format_emergency_stop_msg(
                stopped, failed, reason, open_orders_note, stop_failed_reasons,
                strategy_stop_error)
            result["notified"] = await _send_async(chat_id, msg)

    logger.warning(
        "[EmergencyStop] user=%s stopped=%s failed=%s reason=%s",
        user_id, stopped, failed, reason,
    )
    return result


def emergency_stop_all_sync(
    user_id: int,
    reason: str = "사용자 긴급정지(/stop)",
    *,
    manager=None,
    db=None,
    notify: bool = True,
) -> dict:
    """emergency_stop_all 의 동기 래퍼(러닝 이벤트 루프 밖에서 호출)."""
    return asyncio.run(
        emergency_stop_all(user_id, reason, manager=manager, db=db, notify=notify)
    )


def schedule_async_notify(
    user_id: int,
    side: str,
    stock_name: str,
    stock_code: str,
    qty: int,
    price: float,
    profit: Optional[float] = None,
    profit_rate: Optional[float] = None,
) -> None:
    """현재 이벤트 루프가 살아 있으면 백그라운드 태스크로 던지고,
    아니면 동기 호출. 엔진 hook 어디에서나 호출 가능.
    """
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None

    if loop and loop.is_running():
        # ★참조를 붙든다★ 이벤트 루프는 태스크를 약한 참조로만 들고 있다 —
        # 반환값을 아무도 안 잡으면 GC 가 **보내는 중인** 알림을 가져갈 수 있고,
        # 그 안에서 터진 예외도 Task 에 갇혀 아무 데도 안 찍힌다(호출부의
        # `except` 는 «예약» 실패만 잡는다). 체결 알림은 재시도가 없으므로
        # 사라지면 고객은 체결된 줄을 영영 모른다.
        _spawn_bg(
            notify_trade_execution_async(
                user_id, side, stock_name, stock_code, qty, price, profit, profit_rate,
            ),
            f"trade-notify:{user_id}:{stock_code}",
            loop=loop,
        )
        return

    notify_trade_execution(
        user_id, side, stock_name, stock_code, qty, price, profit, profit_rate,
    )
