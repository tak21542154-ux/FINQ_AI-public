"""사용자 본인 설정 — 텔레그램 알림 등록·수정 API."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import User
from app.services.trade_telegram_notifier import notify_market_alert
from app.services.telegram_test_text import telegram_test_failure_message
from app.services.app_inbox import save_user_inbox_message

router = APIRouter(prefix="/api/user", tags=["사용자-설정"])


class TelegramSettings(BaseModel):
    telegram_chat_id: Optional[str] = Field(None, description="@BotFather 로 받은 채팅 ID")
    telegram_alerts_enabled: bool = True


@router.get("/telegram", summary="내 텔레그램 알림 설정 조회")
def get_telegram_settings(current_user: User = Depends(get_current_user)) -> TelegramSettings:
    return TelegramSettings(
        telegram_chat_id=getattr(current_user, "telegram_chat_id", None),
        telegram_alerts_enabled=bool(getattr(current_user, "telegram_alerts_enabled", True)),
    )


@router.put("/telegram", summary="내 텔레그램 알림 설정 변경")
def update_telegram_settings(
    payload: TelegramSettings,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TelegramSettings:
    chat_id = (payload.telegram_chat_id or "").strip() or None
    if chat_id and not chat_id.lstrip("-").isdigit():
        raise HTTPException(status_code=400, detail="telegram_chat_id 는 숫자여야 합니다.")

    # ⚠️ 보안: chat_id 직접 설정 금지. 검증 없이 남의/마스터 chat_id 를 자기 계정에 붙이면
    #   인증 링크(link-code)가 무력화되고 남의 텔레그램 승인을 가로챌 수 있다. 특정 chat_id
    #   연결은 반드시 봇 인증 코드 경로(POST /telegram/link-code → 봇에 코드 전송)로만.
    #   여기서는 (a)연결 해제(None)와 (b)알림 on/off 만 허용한다.
    if chat_id and chat_id != (current_user.telegram_chat_id or None):
        raise HTTPException(
            status_code=400,
            # ★이 문장은 고객이 그대로 읽는다★ PC 앱은 서버 `detail` 을 화면에
            #   옮겨 적는다(`TelegramModal.handleSave` → `apiErrorText`). 종전 문구는
            #   「POST /api/user/telegram/link-code 로 …」였는데, 고객은 HTTP 요청을
            #   보낼 수 없으므로 **할 수 없는 일을 시키는 막다른 길**이었다.
            #   대신 앱에서 누를 수 있는 것을 적는다(§178 — 화면 위치는 단정하지 않는다).
            detail=(
                "chat_id 는 직접 입력해 저장할 수 없습니다 — 다른 사람의 텔레그램이 "
                "연결되는 것을 막기 위한 확인 절차입니다. 앱의 [연동 코드 받기] 로 "
                "6자리 코드를 받아 텔레그램 봇에 보내면 연결됩니다."
            ),
        )

    current_user.telegram_chat_id = chat_id  # None 이면 연결 해제, 동일하면 유지
    current_user.telegram_alerts_enabled = bool(payload.telegram_alerts_enabled)
    db.commit()
    db.refresh(current_user)
    return TelegramSettings(
        telegram_chat_id=current_user.telegram_chat_id,
        telegram_alerts_enabled=current_user.telegram_alerts_enabled,
    )


class LinkCodeResponse(BaseModel):
    code: str = Field(..., description="봇에게 보낼 6자리 링크 코드")
    ttl_sec: int = Field(..., description="코드 유효시간(초)")
    bot_username: Optional[str] = Field(None, description="코드를 보낼 봇 사용자명(@...)")
    instructions: str = Field(..., description="사용자 안내 문구")


@router.post("/telegram/link-code", summary="텔레그램 계정 연결용 1회성 코드 발급")
def create_telegram_link_code(
    current_user: User = Depends(get_current_user),
) -> LinkCodeResponse:
    """인증된 본인만 자기 chat_id 를 연결할 수 있도록 하는 단기 코드를 발급한다.

    흐름:
      1. (여기) 로그인 상태에서 코드 발급 → 사용자에게 표시.
      2. 사용자가 텔레그램 봇에게 이 코드(또는 `/link 코드`)를 전송.
      3. 봇이 코드 검증 후 그 chat_id 를 본인 계정에 연결.

    코드는 5분 TTL·1회용. 코드를 아는 자 = 이 세션 소유자이므로, 코드를 보낸
    chat_id 를 본인 계정에 연결하는 것으로 본인 확인이 성립한다(계정 하이재킹 방지).
    """
    import os
    from app.services.telegram_link import issue_link_code

    code, ttl = issue_link_code(current_user.id)
    bot_username = os.getenv("TELEGRAM_BOT_USERNAME", "") or None
    where = f"@{bot_username}" if bot_username else "핀큐AI 텔레그램 봇"
    instr = (
        f"텔레그램에서 {where} 에게 아래 코드를 그대로 보내세요 (또는 '/link {code}').\n"
        f"코드: {code}  (유효 {ttl // 60}분, 1회용)"
    )
    return LinkCodeResponse(code=code, ttl_sec=ttl, bot_username=bot_username, instructions=instr)


class LinkStatusResponse(BaseModel):
    linked: bool = Field(..., description="현재 계정에 텔레그램 chat_id 가 연결되어 있는지")
    telegram_chat_id: Optional[str] = Field(None, description="연결된 chat_id (연결 시)")


@router.get("/telegram/link-status", summary="내 텔레그램 연결 상태 조회")
def get_telegram_link_status(
    current_user: User = Depends(get_current_user),
) -> LinkStatusResponse:
    """본인 계정의 텔레그램 chat_id 연결 여부를 반환."""
    cid = getattr(current_user, "telegram_chat_id", None)
    return LinkStatusResponse(linked=bool(cid), telegram_chat_id=cid or None)


@router.post("/telegram/test", summary="내 텔레그램으로 테스트 메시지 발송")
def send_test_message(
    current_user: User = Depends(get_current_user),
) -> dict:
    """[연동 테스트] — 실패한 회에 **왜 실패했는지**를 `message` 로 같이 보낸다.

    ★종전에는 `{"ok": ok}` 뿐이었다★ 그 칸을 읽는 화면은 이미 있었는데
    (PC 「Telegram 연동 · 알림」 창이 `r.message` 를 빨간 줄에 적는다) 백엔드가
    한 번도 채우지 않아 고객은 「전송 실패」 넉 자만 봤다. 문구·판정 근거는
    `app/services/telegram_test_text.py` 머리말에 적어 뒀다.

    ★성공 갈래는 한 글자도 안 바뀐다★ `{"ok": True}` 그대로다(화면이 종전 문구
    「테스트 메시지 전송됨」을 그대로 적는다).
    """
    chat_id = getattr(current_user, "telegram_chat_id", None)
    if not chat_id:
        raise HTTPException(status_code=400, detail="telegram_chat_id 가 등록되어 있지 않습니다.")
    # ★꺼 둔 알림은 «실패» 가 아니라 «안 한 것» 이다(§178)★
    #   `trade_telegram_notifier._resolve_chat_id` 가 이 칸을 보고 `None` 을 돌려주므로
    #   발송은 어차피 한 통도 안 나간다. 그 사실을 **여기서 먼저** 갈라야 화면이
    #   「전송 실패」로 뭉개지 않는다 — 막은 것은 고객 자신의 토글이고, 그것은
    #   고객이 바로 되돌릴 수 있는 일이다.
    alerts_enabled = bool(getattr(current_user, "telegram_alerts_enabled", True))
    if not alerts_enabled:
        return {"ok": False, "message": telegram_test_failure_message(False)}
    ok = notify_market_alert(
        user_id=current_user.id,
        title="핀큐AI 텔레그램 연동 테스트",
        body="이 메시지를 받으셨다면 시스템 트레이딩 체결 알림이 정상 동작합니다.",
    )
    if ok:
        return {"ok": True}
    return {"ok": False, "message": telegram_test_failure_message(True)}


class TradeNotifyPayload(BaseModel):
    side: str = Field(..., description="매수 또는 매도")
    stock_code: str = Field(..., description="종목코드 6자리")
    stock_name: Optional[str] = None
    qty: int
    price: float
    profit: Optional[float] = None
    profit_rate: Optional[float] = None
    # 실제 체결이 확인된 경우에만 True. 미지정(기본)은 '주문 접수'로 통지한다 —
    # 이 훅은 클라이언트가 **주문을 발사한 직후** 호출하므로 그 시점은 접수다(§178).
    filled: Optional[bool] = None


@router.post("/telegram/notify-trade", summary="현재 사용자에게 매매 체결 알림 발송 (EXE 시스템 트레이딩 hook)")
def notify_trade(
    payload: TradeNotifyPayload,
    current_user: User = Depends(get_current_user),
) -> dict:
    """프론트엔드 시스템 트레이딩이 주문을 발사한 직후 호출 — 본인 텔레그램 통지.

    ★§178★ 호출 시점은 **주문 접수**이지 체결이 아니다. 과거에는 무조건
    "🟢 매수 체결" 을 보내, 데스크톱 화면이 "주문 전송됨"이라고 정직하게 표시하는
    것과 텔레그램 통지가 서로 모순됐다(끝내 체결되지 않는 지정가 주문도 체결로 통지).
    실제 체결이 확인된 호출만 `filled=true`(또는 손익 동반) 로 '체결' 통지를 받는다.

    chat_id 미등록이면 silent skip (False 반환).
    """
    from app.services.trade_telegram_notifier import (
        notify_trade_accepted,
        notify_trade_execution,
    )

    # 손익이 실려 오면 청산이 끝난 실체결로 본다(기존 호출 호환).
    _is_filled = bool(payload.filled) or payload.profit is not None

    if _is_filled:
        ok = notify_trade_execution(
            user_id=current_user.id,
            side=payload.side,
            stock_name=payload.stock_name or payload.stock_code,
            stock_code=payload.stock_code,
            qty=payload.qty,
            price=payload.price,
            profit=payload.profit,
            profit_rate=payload.profit_rate,
        )
    else:
        ok = notify_trade_accepted(
            user_id=current_user.id,
            side=payload.side,
            stock_name=payload.stock_name or payload.stock_code,
            stock_code=payload.stock_code,
            qty=payload.qty,
            price=payload.price,
        )
    return {"ok": ok}


class MarketAlertPayload(BaseModel):
    title: str
    body: str


#: 같은 도달 알림을 알림함에 두 줄로 세우지 않는 창(초).
#: PC 재시도는 1분 간격 셋(`priceAlertSendGate.PRICE_ALERT_MAX_ATTEMPTS`)이라
#: 넉넉히 덮고, 제대로 된 재도달은 1시간 쿨다운 뒤라 이 창 밖이다.
_MARKET_ALERT_DEDUPE_SEC = 600


@router.post("/daily-report/trigger", summary="일일 리포트 즉시 발송 (관리자용)")
async def trigger_daily_report(
    current_user: User = Depends(get_current_user),
) -> dict:
    """16:00 KST 자동 발송 외에 사용자가 수동으로 일일 리포트 받기."""
    from app.services.daily_report import generate_and_send_daily_report
    try:
        result = await generate_and_send_daily_report()
        return {"ok": True, "report": result}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}


@router.post("/telegram/market-alert", summary="보유종목 가격변동/시장상황 알림")
def send_market_alert_endpoint(
    payload: MarketAlertPayload,
    current_user: User = Depends(get_current_user),
) -> dict:
    """보유종목 가격이 평균가 대비 ±2/5/10% 도달 시 등 시장 상황 알림.

    ★2026-09-23 — 먼저 **앱 알림함**에 남기고 그다음 텔레그램을 시도한다★
    종전에는 통로가 텔레그램 **하나뿐**이었다. 그 통로는 `telegram_chat_id` 가
    비어 있거나 알림을 꺼 둔 고객에게 `notify_market_alert` 가 조용히 ``False``
    를 돌려주고 끝난다(`trade_telegram_notifier:392` → `_resolve_chat_id`) —
    즉 텔레그램을 연결하지 않은 고객은 보유종목이 평단 대비 ±10% 에 닿아도
    **폰·PC 어디에서도 그 사실을 볼 수 없었다.** 이제 `Message(user_id=그 고객)`
    으로 남아 앱 「알림」 화면에서 다시 볼 수 있다(`/api/notifications` 가
    `user_id == 나` 인 행을 읽는다).

    ★`notify_market_alert` 자체는 안 건드린다★ 그 함수를 부르는 코인 봇은
    **제가 이미** 알림함에 적는다(`wild_sniper.py`) — 거기에 더하면 같은 사건이
    두 줄로 선다. 여기(고객 PC 가 부르는 이 경로)만 더한다.

    ★같은 도달이 세 줄로 서지 않는다★ PC 는 못 보낸 회를 1분 간격으로 셋까지
    다시 본다(`priceAlertSendGate`). 그 셋이 알림함에 세 줄이 되면 안 되므로
    같은 제목·본문은 `_MARKET_ALERT_DEDUPE_SEC` 안에서 한 줄만 남긴다.
    제대로 된 재도달은 1시간 쿨다운 뒤라 이 창에 걸리지 않는다.

    돌려주는 `ok` 는 **종전 그대로 텔레그램 발송 성공 여부**다 — PC 가 그 값으로
    재시도·쿨다운을 판정한다(`priceAlertOutcomeFromResponse`). 알림함 결과는
    `saved` 로 따로 싣는다. 알림함에 적혔다고 「보냈다」로 바꾸지 않는다(§178).

    chat_id 미등록 또는 알림 비활성화 시 텔레그램은 silent skip.
    """
    saved = save_user_inbox_message(
        current_user.id,
        payload.title,
        payload.body,
        dedupe_sec=_MARKET_ALERT_DEDUPE_SEC,
    )
    ok = notify_market_alert(
        user_id=current_user.id,
        title=payload.title,
        body=payload.body,
    )
    return {"ok": ok, "saved": saved}


@router.get("/telegram/discover-chat-id", summary="최근 봇과 대화한 사용자의 chat_id 자동 검색")
async def discover_chat_id(
    _admin: User = Depends(get_current_admin),
) -> dict:
    """Telegram bot 의 getUpdates API 를 호출해 최근 메시지의 chat_id 들을 반환.

    사용 흐름:
    1. 사용자가 봇한테 /start 또는 아무 메시지 전송
    2. 이 엔드포인트 호출 → 최근 chat_id 들 반환
    3. 사용자가 본인 chat_id 선택해서 등록

    관리자 전용 — 제3자의 chat_id/신원(username, 이름) 노출을 차단한다.
    """
    import os
    import httpx

    token = os.getenv("TELEGRAM_BOT_TOKEN", "")
    if not token:
        return {"ok": False, "error": "TELEGRAM_BOT_TOKEN 미설정"}

    try:
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(f"https://api.telegram.org/bot{token}/getUpdates")
            r.raise_for_status()
            data = r.json()
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}

    if not data.get("ok"):
        return {"ok": False, "error": "Telegram API 응답 오류"}

    seen: dict[str, dict] = {}
    for upd in data.get("result", []):
        msg = upd.get("message") or upd.get("edited_message") or {}
        chat = msg.get("chat") or {}
        cid = str(chat.get("id") or "")
        if not cid or cid in seen:
            continue
        seen[cid] = {
            "chat_id": cid,
            "type": chat.get("type"),
            "username": chat.get("username"),
            "first_name": chat.get("first_name"),
            "last_name": chat.get("last_name"),
        }
    return {"ok": True, "chats": list(seen.values())}
