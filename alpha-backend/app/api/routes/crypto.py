"""
crypto.py — 코인 시스템 트레이딩 API 라우터 v2
=========================================
- DB 기반 전략 CRUD (Strategy 모델 asset_type="coin")
- ExchangeCredential 암호화 API KEY 관리
- 실제 거래소 어댑터 연동 (업비트/빗썸/코인원)
- 코인 전략 엔진 start/stop
"""
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
import asyncio
import httpx
import logging

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User, Strategy
from app.models.exchange_credential import ExchangeCredential
from app.services.coin_strategy_engine import (
    coin_pnl_measured,
    coin_stop_cancel_note,
    coin_stop_exit_note,
    coin_stop_numbers,
    coin_strategy_manager,
)
from app.services.credential_error_text import (
    CREDENTIAL_UNREADABLE_STATUS,
    credential_unreadable_message,
    safe_decrypt,
)
from app.services.order_error_text import order_error_message
from app.services.upstream_error_text import upstream_error_message
from app.services import quote_cache

#: 이 **워커 프로세스**가 뜬 시각(모듈 임포트 시점). 아래 `_engine_lost()` 가 쓴다.
_PROCESS_STARTED_AT = datetime.now(timezone.utc)


def _engine_lost(runtime, settings: dict) -> bool:
    """★고객이 켜 둔 코인 전략의 러너가 **확실히** 사라졌는가★

    왜 `runtime is None` 만으로는 안 되나 — 러너는
    `CoinStrategyManager._runners` 라는 **프로세스별 메모리**에 살고, 운영은
    워커를 **둘** 띄운다(`alpha-backend/Dockerfile:35` `--workers 2`). 그래서
    [시작] 을 받은 워커와 목록을 주는 워커가 다를 수 있고, 그때 `runtime` 은
    멀쩡히 도는 전략에도 `None` 이다. 그것만 보고 「멈췄다」고 하면 이번엔
    **반대쪽으로** 거짓말한다(§178 은 양쪽 다 금지다).

    확실한 것 하나만 쓴다 — **이 프로세스가 뜬 시각이 [시작] 을 누른 시각보다
    뒤면**, 그 [시작] 은 지금 살아 있는 어떤 워커에도 남아 있을 수 없다(워커는
    한 배포에서 함께 뜬다). 그때만 True.

    · `started_at` 이 없거나 못 읽으면 → 증명이 안 되므로 False.
    · 러너가 이 프로세스에 있으면 → 도는 것이 확실하므로 False.
    """
    if runtime is not None:
        return False
    raw = settings.get("started_at")
    if not isinstance(raw, str) or not raw:
        return False
    try:
        started = datetime.fromisoformat(raw)
    except ValueError:
        return False
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return _PROCESS_STARTED_AT > started

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/crypto", tags=["Crypto"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class CoinTicker(BaseModel):
    symbol: str
    name: str
    price: float
    change24h: float
    volume24h: float


class OrderbookEntry(BaseModel):
    price: float
    quantity: float


class Orderbook(BaseModel):
    symbol: str
    bids: List[OrderbookEntry]
    asks: List[OrderbookEntry]
    timestamp: str


class OrderRequest(BaseModel):
    symbol: str
    side: str          # "buy" | "sell"
    quantity: float
    price: Optional[float] = None
    order_type: str = "limit"
    exchange: str = "upbit"


class OrderResponse(BaseModel):
    order_id: str
    symbol: str
    side: str
    quantity: float
    price: Optional[float]
    status: str
    message: str


class CoinBalance(BaseModel):
    symbol: str
    amount: float
    valuation: float
    #: 이 평가금액이 **현재가가 아니라 매수가**로 계산됐는가(조각 ㋔¹³).
    #:
    #: 아래 `get_balance` 는 코인마다 `KRW-{심볼}` public 시세를 부르고, 실패하면
    #: 매수가로 폴백한다 — 값을 지어내지 않으려는 선택이라 그대로 둔다. 다만 그렇게
    #: 계산된 금액이 `total_krw` 에 섞여 들어가고, 폰은 그 합계를 **「총 평가자산」**
    #: 으로 찍는다. 어느 쪽으로 잰 값인지 화면이 알 수 없으면 평가가 아닌 것을
    #: 평가라고 말하게 된다(§178) — 그래서 계약에 싣는다.
    #:
    #: ★`reason` 을 재사용하지 않는 이유★ `Balance.reason` 은 **빈 상태의 사유**
    #: 계약이고 `linked=True` 면 `None` 이어야 한다(`test_crypto_balance_unlinked.py`
    #: 가 고정하고 있다). 정상 조회에 문구를 실으면 그 계약이 깨진다.
    valued_at_cost: bool = False


class Balance(BaseModel):
    total_krw: float
    available_krw: float
    coins: List[CoinBalance]
    #: 거래소 API 키가 연결돼 있는가. False 면 위 숫자는 **실잔고가 아니라 빈 상태**다.
    linked: bool = True
    #: 빈 상태의 사유(§178). 연결돼 있으면 None — 화면은 아무 문구도 붙이지 않는다.
    reason: Optional[str] = None
    #: **이 숫자를 어느 거래소 계좌에서 읽었나.** 호출자가 거래소를 말하지 않으면
    #: 서버가 «실제로 연결된» 것을 골라 읽으므로(`_resolve_balance_exchange`),
    #: 화면은 그 결과를 알아야 어느 계좌의 잔고인지 말할 수 있다(§178).
    exchange: Optional[str] = None
    #: **이 고객이 지금 연결해 둔 거래소 코드 전부**(등록 순서). 화면이 «고를 칸»을
    #: 세울 수 있게 하는 유일한 근거다.
    #:
    #: ★왜 있나(실측 2026-09-11)★ 업비트 없이 빗썸·코인원을 «둘 다» 연결한 고객은
    #: `_resolve_balance_exchange` 가 (옳게) 고르지 않아 `upbit` 로 남고, 폰 코인 홈은
    #: 거래소를 말하지 않고 부르므로 **영영 「업비트 API 키가 없다」만 본다.** 사유
    #: 문구는 이미 「지금 연결된 거래소는 빗썸 · 코인원 입니다」라고 말하지만, 그건
    #: 글자일 뿐 눌러서 옮겨 갈 수단이 아니었다. 라우트는 `?exchange=` 를 이미
    #: 받으므로 **화면에 없던 것은 «목록» 하나뿐**이다.
    #:
    #: 사유 문구에서 거래소 이름을 되파싱하게 하지 않는다 — 문구는 사람 말이고
    #: 바뀔 수 있다. 코드는 코드로 준다.
    linked_exchanges: List[str] = Field(default_factory=list)


class CryptoStrategyOut(BaseModel):
    id: int
    name: str
    type: str
    symbol: str
    exchange: str
    enabled: bool
    pnl: float
    #: ★§178★ **위의 `pnl` 이 «잰 값» 인가.**
    #  러너가 없고 DB `settings["pnl"]` 도 없으면 위 칸은 `0.0` 이 되는데, 그것은
    #  「손익이 0원이었다」가 아니라 **「아무도 안 쟀다」** 다. DB 에 `pnl` 이 적히는
    #  자리는 [중지] 한 곳뿐이고(`coin_stop_numbers`), 러너는 메모리에만 살아
    #  배포·재시작마다 사라진다 — 그래서 한 번도 중지된 적 없는 전략은 재시작 뒤에
    #  「0원」이라는 거짓 측정값을 받아 왔다. 화면은 이 칸이 `False` 면 그 숫자를
    #  그리지 말아야 한다.
    #  ★`pnl` 을 `Optional` 로 열지 않고 칸을 더한 이유★ 이 라우트를 읽는 어드민
    #  화면이 `s.pnl.toLocaleString()` 을 그대로 부른다(`CoinStrategyManage.tsx`).
    #  이 칸을 모르는 옛 화면은 종전과 한 픽셀도 달라지지 않는다.
    pnl_measured: bool = True
    trade_count: int
    config: dict
    status: str
    #: ★§178★ **지금 이 서버 프로세스 안에 실제로 도는 러너가 있는가.**
    #  `enabled`(=DB `is_active`)·`status`(러너가 없으면 DB `settings["status"]`)
    #  는 둘 다 **고객이 마지막으로 [시작] 을 누른 사실**을 적어 둔 것이지, 지금
    #  돌고 있다는 사실이 아니다. 코인 엔진의 러너는 `CoinStrategyManager._runners`
    #  라는 **메모리 딕셔너리**에만 살고(`coin_strategy_engine.py`), 그것을 부팅 때
    #  되살리는 자리는 **없다**(`start_strategy` 의 호출자는 시작 라우트 하나뿐 —
    #  2026-09-10 grep 으로 셈). 그래서 배포·재시작 뒤에는 DB 가 「running」이라고
    #  적혀 있어도 러너는 0개다. 화면이 이 칸을 봐야 그 차이를 말할 수 있다.
    engine_running: bool = False
    #: ★화면이 판정에 쓸 칸은 이쪽이다★ 러너가 **확실히** 사라졌는가.
    #  `engine_running` 은 «이 워커에 러너가 있는가» 라는 프로세스별 사실이라,
    #  워커가 둘인 운영에서는 도는 전략에도 False 가 될 수 있다. 이 칸은
    #  그런 경우를 빼고 **증명되는 것만** True 다(`_engine_lost()`).
    engine_lost: bool = False
    #: ★§178★ **가장 최근 회차가 실패했는가 — 그 사유 원문.**
    #  코인 러너의 틱 루프는 시세 조회·전략 본문이 터져도 **멈추지 않는다**
    #  (`coin_strategy_engine._tick_loop` — 5초마다 다시 시도한다). 그래서 거래소
    #  키가 끊기거나 호출이 막힌 전략은 «초록 실행중» 인 채로 한 건도 주문을 내지
    #  못하는 상태가 될 수 있는데, 그 사유가 여태 **서버 로그와 매매일지**에만
    #  있었다 — 목록을 그리는 카드는 한 글자도 말하지 않았다.
    #  · `None`  = 이 워커에 러너가 없어 **모른다**(운영은 워커가 둘이다).
    #  · `""`    = 가장 최근 회차는 성공했다(루프가 성공하면 지운다).
    #  · 그 밖  = 그 회차가 이 사유로 건너뛰어졌다. 원문 그대로 싣는다 —
    #            원인을 단정하지 않는다(`_record_cycle_error` 와 같은 규칙).
    last_error: Optional[str] = None


class CoinStrategyCreate(BaseModel):
    name: str
    strategy_type: str      # "grid" | "dca" | "volatility_breakout" | "momentum_coin"
    exchange: str = "upbit"
    market: str = "KRW-BTC"
    settings: dict = {}


class CoinStrategyUpdate(BaseModel):
    name: Optional[str] = None
    settings: Optional[dict] = None
    is_active: Optional[bool] = None


class ExchangeKeyRequest(BaseModel):
    exchange: str           # "upbit" | "bithumb"
    access_key: str
    secret_key: str


class CandleItem(BaseModel):
    timestamp: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class TradeItem(BaseModel):
    """최근 체결(틱) 1건 — 코인 틱차트용 (READ-ONLY)."""
    time: int          # epoch ms (체결 시각)
    price: float       # 체결 가격
    volume: float      # 체결 수량
    side: str          # "bid"(매수 체결) | "ask"(매도 체결)


# ──────────────────────────────────────────────────────────────────────────────
# Coin Metadata
# ──────────────────────────────────────────────────────────────────────────────

# ★이 표는 «고를 수 있는 줄»이다★ `/api/crypto/markets` 가 그대로 내보내고
# 데스크톱 코인 목록(`coinmarket.ts`)이 그것을 그린다. 그러므로 여기 있는 심볼은
# 업비트·빗썸·코인원 원화 마켓에 **실제로 상장돼 있어야 한다** — 없는 줄은 눌러도
# 아무것도 안 나온다(§178: 고를 수 없는 것을 고를 수 있는 것처럼 보이지 않는다).
# 2026-09-11 세 거래소 공개 상장 목록 전수 대조(업비트 288 · 빗썸 482 · 코인원 364):
#   MATIC → POL 로 개명(세 곳 모두 POL 로 상장) · LTC → 세 곳 모두 원화 마켓 상장폐지.
#   `market_dashboard._MOVERS_COIN_UNIVERSE` 는 이미 POL 로 고쳐져 있었다(같은 사고).
COIN_META = {
    "BTC": "비트코인", "ETH": "이더리움", "XRP": "리플", "SOL": "솔라나",
    "DOGE": "도지코인", "ADA": "에이다", "AVAX": "아발란체", "DOT": "폴카닷",
    "POL": "폴리곤", "LINK": "체인링크", "TRX": "트론", "ATOM": "코스모스",
    "BCH": "비트코인캐시", "ETC": "이더리움클래식",
}

SUPPORTED_COINS = list(COIN_META.keys())


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

async def _fetch_upbit_tickers(symbols: List[str]) -> List[dict]:
    markets = ",".join(f"KRW-{s}" for s in symbols)
    url = f"https://api.upbit.com/v1/ticker?markets={markets}"
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.get(url)
            if res.status_code == 200:
                return res.json()
    except Exception:
        pass
    return []


def _decrypt_exchange_keys(cred: "ExchangeCredential", exchange: str):
    """저장된 (access_key, secret_key) — **풀리지 않으면 409 + 할 일**을 낸다.

    ★왜 함수로 묶는가★ 이 둘을 푸는 자리가 네 곳(주문·잔고·전략 시작·보유)인데
    전부 try 밖이었다. 풀리지 않으면 예외가 라우트를 빠져나가 고객은 전역
    핸들러의 「서버에서 오류가 발생했습니다」만 읽었다 — 무엇을 해야 하는지가
    0글자였다. 사유는 한 벌로 `credential_error_text` 가 말한다.
    """
    access_key = safe_decrypt(ExchangeCredential, cred.access_key_enc)
    secret_key = safe_decrypt(ExchangeCredential, cred.secret_key_enc)
    if access_key is None or secret_key is None:
        # ★원문은 서버 로그의 것★ 고객 화면에는 종류도 싣지 않는다(키가 섞일 자리다).
        logger.error(
            "[Crypto] 저장된 거래소 자격증명 복호화 실패 — exchange=%s cred_id=%s "
            "(ENCRYPTION_KEY 또는 레거시 저장 형식 확인 필요)",
            exchange,
            getattr(cred, "id", None),
        )
        raise HTTPException(
            CREDENTIAL_UNREADABLE_STATUS,
            credential_unreadable_message(_exchange_label(exchange)),
        )
    return access_key, secret_key


def _get_user_exchange_cred(
    db: Session, user_id: int, exchange: str
) -> Optional[ExchangeCredential]:
    """DB에서 사용자의 거래소 API KEY 조회"""
    return db.query(ExchangeCredential).filter(
        ExchangeCredential.user_id == user_id,
        ExchangeCredential.exchange == exchange,
        ExchangeCredential.is_active == True,
    ).first()


def _linked_exchanges(db: Session, user_id: int) -> List[str]:
    """이 고객이 **실제로 연결해 둔** 거래소 코드들. 등록 순서 그대로."""
    rows = db.query(ExchangeCredential.exchange).filter(
        ExchangeCredential.user_id == user_id,
        ExchangeCredential.is_active == True,
    ).order_by(ExchangeCredential.id.asc()).all()
    return [r[0] for r in rows if r[0]]


def _resolve_balance_exchange(requested: Optional[str], linked: List[str]) -> str:
    """잔고를 **어느 거래소 계좌에서** 읽을지 정한다. ★추측하지 않는다★

    ★왜 있나(실측 2026-09-10)★ 폰 코인 홈은 `GET /api/crypto/balance` 를
    **거래소를 말하지 않고** 부른다(`crypto-home.tsx:124` — 쿼리 0개). 그런데
    라우트 기본값이 `"upbit"` 로 박혀 있어, 빗썸·코인원 키만 연결한 고객은
    언제나 업비트 자격증명을 찾다 실패해 「업비트 API 키가 연결되어 있지 않아
    잔고를 불러올 수 없습니다」만 봤다 — 키는 이미 연결돼 있는데도.
    (키 저장은 세 곳 전부를 받는다 — `save_exchange_key` 의 upbit·bithumb·coinone.)

    규칙:
      · 호출자가 거래소를 **말했으면** 그대로 읽는다(종전 동작 그대로).
      · 안 말했는데 업비트가 연결돼 있으면 업비트 — 종전 동작을 그대로 보존한다.
      · 안 말했고 연결된 것이 **하나뿐**이면 그것을 읽는다. 고를 여지가 없다.
      · 연결이 0건이거나, 업비트 없이 **여럿**이면 고르지 않고 `upbit` 로 둔다 —
        어느 계좌를 뜻하는지 서버가 알 수 없으므로 지어내지 않는다(§178).
        그 회차의 사유 문구가 「지금 연결된 거래소」를 대신 말해 준다.
    """
    if requested:
        return requested
    if "upbit" in linked:
        return "upbit"
    if len(linked) == 1:
        return linked[0]
    return "upbit"


# 시세/호가/캔들을 어댑터 공개 API 로 조회하는 거래소 (업비트 외).
# 업비트는 기존 httpx 직결 경로(하위호환) 유지.
_ADAPTER_PUBLIC_EXCHANGES = {"coinone", "bithumb"}


def _norm_exchange(exchange: Optional[str]) -> str:
    return (exchange or "upbit").lower().strip()


# ★짧은 TTL 캐시(2026-11-02 · 코인 호가 HTTP 429 대응)★ 아래 시세/호가 세 라우트는
# 캐싱 없이 요청마다 그대로 거래소를 두드렸다. 프론트 여러 컴포넌트(메인 호가창·
# 멀티호가·모의투자 패널·코인 차트)가 같은 심볼을 각자 4~5초 간격으로 폴링하며
# 같은 (거래소, 심볼) 조합에 중복 호출이 쌓였고, 유저가 겹치면 코인원이 429 로
# 끊었다. `quote_cache.get_or_fetch` 가 (거래소, 심볼) 키로 TTL 안의 응답을
# 재사용하고, 캐시미스 동시요청은 락으로 하나만 실제 호출하게 합친다.
#   · 호가(orderbook) 는 매매 판단에 쓰이므로 더 촉박하게 — 1.5초.
#   · 시세(ticker/tickers) 는 화면 표시용이라 조금 더 느슨하게 — 2.5초.
# 둘 다 "체감 실시간" 범위 안에서 거래소 호출 횟수를 줄이는 균형점이다.
ORDERBOOK_CACHE_TTL_SEC = 1.5
TICKER_CACHE_TTL_SEC = 2.5


# ──────────────────────────────────────────────────────────────────────────────
# 거래소 API KEY 관리
# ──────────────────────────────────────────────────────────────────────────────

#: 키를 걸 수 있는 거래소 코드. ★이름표(`_EXCHANGE_LABEL`)와 같은 세 칸이다★
#  — 여기에 한 칸을 더하면 그 이름도 거기에 함께 적는다(안 적으면 아래 사유문이
#  다시 영문 코드를 적게 된다).
SAVABLE_EXCHANGES = ("upbit", "bithumb", "coinone")


@router.post("/exchange-key", summary="거래소 API KEY 저장 (암호화)")
async def save_exchange_key(
    req: ExchangeKeyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AES-256 암호화 후 DB 저장"""
    if req.exchange not in SAVABLE_EXCHANGES:
        names = " · ".join(_exchange_label(e) for e in SAVABLE_EXCHANGES)
        raise HTTPException(400, f"지원 거래소: {names}")

    existing = _get_user_exchange_cred(db, current_user.id, req.exchange)
    if existing:
        existing.access_key_enc = ExchangeCredential.encrypt(req.access_key)
        existing.secret_key_enc = ExchangeCredential.encrypt(req.secret_key)
        existing.updated_at = datetime.now(timezone.utc)
    else:
        cred = ExchangeCredential(
            user_id=current_user.id,
            exchange=req.exchange,
            access_key_enc=ExchangeCredential.encrypt(req.access_key),
            secret_key_enc=ExchangeCredential.encrypt(req.secret_key),
        )
        db.add(cred)

    db.commit()
    return {"ok": True, "message": f"{_exchange_label(req.exchange)} API KEY 저장 완료 (AES-256 암호화)"}


@router.get("/exchange-key", summary="등록된 거래소 API KEY 목록")
async def list_exchange_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    creds = db.query(ExchangeCredential).filter(
        ExchangeCredential.user_id == current_user.id,
        ExchangeCredential.is_active == True,
    ).all()
    # ★이 목록은 ⟪무슨 일이 있어도⟫ 떠야 한다★ 여기서 복호화 예외가 빠져나가면
    #   고객은 거래소 연결 화면 자체에 못 들어가고 — 그러면 못 읽히는 그 키를
    #   지우고 다시 넣을 방법이 사라진다. 그래서 한 건이 안 풀려도 목록은 내고,
    #   그 한 줄에 사유와 할 일을 적는다(§178 — 안 풀린 것을 풀린 척하지 않는다).
    keys = []
    for c in creds:
        hint = safe_decrypt(ExchangeCredential, c.access_key_enc)
        row = {
            "exchange": c.exchange,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        if hint is None:
            logger.error(
                "[Crypto] 거래소 키 목록 — 저장된 자격증명 복호화 실패 "
                "exchange=%s cred_id=%s", c.exchange, c.id,
            )
            row["access_key_hint"] = None
            row["unreadable"] = True
            row["reason"] = credential_unreadable_message(_exchange_label(c.exchange))
        else:
            row["access_key_hint"] = hint[:6] + "***"
            row["unreadable"] = False
        keys.append(row)
    return {"ok": True, "keys": keys}


@router.delete("/exchange-key/{exchange}", summary="거래소 API KEY 삭제")
async def delete_exchange_key(
    exchange: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cred = _get_user_exchange_cred(db, current_user.id, exchange)
    if not cred:
        raise HTTPException(404, f"{_exchange_label(exchange)} API KEY 없음")
    cred.is_active = False
    db.commit()
    return {"ok": True, "message": f"{_exchange_label(exchange)} API KEY 비활성화 완료"}


# ──────────────────────────────────────────────────────────────────────────────
# 시세 조회 (무인증 — 업비트 public API)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/markets", summary="지원 코인 목록")
async def get_markets():
    return {
        "exchanges": ["upbit", "bithumb", "coinone"],
        "coins": [
            {"symbol": sym, "name": name, "market": f"KRW-{sym}"}
            for sym, name in COIN_META.items()
        ],
    }


@router.get("/ticker/{market}", response_model=CoinTicker, summary="단일 코인 시세")
async def get_ticker(market: str, exchange: str = "upbit"):
    ex = _norm_exchange(exchange)
    symbol = market.upper().replace("KRW-", "")

    # 코인원/빗썸 — 어댑터 공개 API 로 조회 (인스턴스 거래소에 맞춤)
    if ex in _ADAPTER_PUBLIC_EXCHANGES:
        label = _exchange_label(ex)
        reason: Optional[str] = None  # 알아낸 사유. 못 알아내면 None 그대로 둔다.
        try:
            async def _fetch_ticker() -> Any:
                from app.adapters.crypto_factory import get_crypto_exchange
                adapter = get_crypto_exchange(ex)
                t = await adapter.get_ticker(f"KRW-{symbol}")
                await adapter.disconnect()
                return t

            t = await quote_cache.get_or_fetch(
                ("ticker", ex, symbol), TICKER_CACHE_TTL_SEC, _fetch_ticker
            )
            price = float(t.trade_price or 0)
            if price > 0:
                return CoinTicker(
                    symbol=symbol,
                    name=COIN_META.get(symbol, symbol),
                    price=price,
                    change24h=float(t.change_rate or 0) * 100,
                    volume24h=float(t.acc_trade_price_24h or 0),
                )
            # ★예전에는 여기서 ₩0 을 200 으로 돌려줬다★ 어댑터는 그 거래소에 없는
            # 종목에도 예외 대신 빈 티커를 준다. 그래서 상장 폐지된 종목이 화면에
            # '0원' 이라는 **없는 가격**으로 그려졌다 — 바로 아래 호가창은 같은
            # 종목을 이미 사유와 함께 빈 상태로 내놓고 있었는데도(§178).
            # 호가 갈래가 이미 세운 판단과 같게 맞춘다.
            reason = f"{label}가 KRW-{symbol} 시세를 빈 채로(0원) 보냈습니다."
        except Exception as e:
            logger.warning(f"[crypto] {ex} 시세 조회 실패 {symbol}: {e}")
            reason = _exception_fail_reason(label, e, what="시세")
        raise _quote_unavailable("시세", ex, reason)

    # 업비트 (기본, 하위호환)
    raw = await quote_cache.get_or_fetch(
        ("ticker", "upbit", symbol), TICKER_CACHE_TTL_SEC,
        lambda: _fetch_upbit_tickers([symbol]),
    )
    if raw:
        item = raw[0]
        return CoinTicker(
            symbol=symbol,
            name=COIN_META.get(symbol, symbol),
            price=float(item.get("trade_price", 0)),
            change24h=float(item.get("signed_change_rate", 0)) * 100,
            volume24h=float(item.get("acc_trade_price_24h", 0)),
        )
    # 업비트 공개 API 실패 시 가짜 가격 반환 금지 — 정직하게 503
    raise HTTPException(status_code=503, detail="코인 시세 연결 안 됨 (업비트)")


async def _fetch_adapter_tickers(ex: str, symbols: List[str]) -> List[CoinTicker]:
    """빗썸·코인원의 목록 시세. ★단일 시세(`/ticker/{market}`)와 같은 갈래를 쓴다★

    파싱을 새로 만들지 않는다 — 어댑터 한 벌을 그대로 쓴다.
    ★2026-09-11 — 종목마다 한 번씩 두드리던 것을 한 번으로 줄였다★ 예전에는
    `get_ticker` 를 종목 수만큼 동시에 불렀다. 빗썸 공개 API 실측: 8종을 따로
    부르면 **8요청·1.25초**, 전체 조회 한 번이면 **1요청·0.21초**였다. 이 바는
    5초마다 도므로 고객 한 명이 1분에 빗썸을 96번 두드리고 있었고, 그중 하나만
    느리면 바 전체가 그만큼 늦게 찼으며 하나만 실패하면 그 종목만 조용히 빠졌다.
    이제 `adapter.get_tickers` 한 번을 부른다 — 묶어 받는 공개 API 가 없는
    거래소는 그 기본 구현이 예전처럼 종목별로 부르므로 동작은 그대로다.
    ★₩0 은 시세가 아니다★ 어댑터는 그 거래소에 없는 종목에도 예외 대신 빈
    티커를 줄 수 있다. `/ticker/{market}` 이 이미 그것을 503 으로 가른 것과 같게,
    여기서는 그 줄을 **빼고** 내보낸다 — 없는 가격을 그리지 않는다(§178).
    """
    from app.adapters.crypto_factory import get_crypto_exchange
    try:
        adapter = get_crypto_exchange(ex)
    except Exception as e:
        logger.warning(f"[crypto] {ex} 어댑터 생성 실패: {e}")
        return []
    try:
        got = await adapter.get_tickers([f"KRW-{s}" for s in symbols])
    except Exception as e:
        logger.warning(f"[crypto] {ex} 목록 시세 실패: {e}")
        got = {}
    finally:
        try:
            await adapter.disconnect()
        except Exception:
            pass

    result: List[CoinTicker] = []
    for symbol in symbols:
        t = got.get(f"KRW-{symbol}")
        if t is None:
            continue
        price = float(getattr(t, "trade_price", 0) or 0)
        if price <= 0:
            continue
        result.append(CoinTicker(
            symbol=symbol,
            name=COIN_META.get(symbol, symbol),
            price=price,
            change24h=float(getattr(t, "change_rate", 0) or 0) * 100,
            volume24h=float(getattr(t, "acc_trade_price_24h", 0) or 0),
        ))
    return result


@router.get("/tickers", response_model=List[CoinTicker], summary="주요 코인 시세")
async def get_tickers(exchange: str = "upbit"):
    """목록 시세. ★고객이 고른 거래소의 값을 준다★

    ★왜 `exchange` 가 붙었나(2026-09-11)★ 예전에는 업비트 직결 한 갈래뿐이라
    빗썸·코인원 계좌로 접속한 고객도 **업비트 가격**을 자기 거래소 시세라고
    믿고 봤다. 단일 시세(`/ticker/{market}`)·호가는 이미 거래소를 갈라 읽고
    있었으므로, 같은 화면 안에서 위쪽 바와 아래쪽 호가가 **서로 다른 거래소**를
    말하고 있었다. 기본값은 종전대로 `upbit` 라 안 말하는 호출부는 안 바뀐다.

    ★왜 여덟이 아니라 열넷인가(2026-09-11 실측)★ 이 자리에는 8종
    (BTC·ETH·XRP·SOL·DOGE·ADA·AVAX·DOT)이 **코드에 박혀** 있었는데, 바로 위
    `COIN_META` 는 **14종**이고 `/api/crypto/markets` 가 그 14종을 그대로
    내보낸다. 즉 고객은 코인 목록에서는 폴리곤·체인링크·트론·코스모스·
    비트코인캐시·이더리움클래식을 **고를 수 있으면서** 시세 목록에서는 그 여섯을
    한 번도 볼 수 없었다. 표 하나(`COIN_META`)를 두 곳이 다르게 읽던 자리다.
    ★여덟으로 묶어 둔 값이 이제 0 이다★ 예전에는 종목 수만큼 요청이 나갔으므로
    (`get_ticker` × N) 늘리는 것이 곧 거래소를 더 두드리는 것이었다. 조각
    ᵃ²ᵃ²¹ᵃ(`38e53bd29`)가 묶음 조회로 바꾼 뒤로는 **종목 수와 요청 수가 끊겼다.**
    2026-09-11 세 거래소 공개 API 실측 — 14종을 물어도 업비트 1요청·80ms ·
    빗썸 1요청·55ms · 코인원 1요청·47ms 로 8종일 때와 **요청 수가 같다.**
    ★14종이 세 거래소에 다 있다★ 같은 실측에서 업비트 14/14 · 빗썸 14/14 ·
    코인원 14/14 였다. 없는 종목이 생기면 어댑터가 그 줄을 **빼고** 주므로
    ₩0 을 시세라고 말하지 않는다(§178).
    """
    symbols = SUPPORTED_COINS
    ex = _norm_exchange(exchange)
    if ex in _ADAPTER_PUBLIC_EXCHANGES:
        return await quote_cache.get_or_fetch(
            ("tickers", ex, tuple(symbols)), TICKER_CACHE_TTL_SEC,
            lambda: _fetch_adapter_tickers(ex, symbols),
        )

    raw = await quote_cache.get_or_fetch(
        ("tickers", "upbit", tuple(symbols)), TICKER_CACHE_TTL_SEC,
        lambda: _fetch_upbit_tickers(symbols),
    )

    result = []
    for item in raw:
        symbol = item.get("market", "").replace("KRW-", "")
        result.append(CoinTicker(
            symbol=symbol,
            name=COIN_META.get(symbol, symbol),
            price=float(item.get("trade_price", 0)),
            change24h=float(item.get("signed_change_rate", 0)) * 100,
            volume24h=float(item.get("acc_trade_price_24h", 0)),
        ))

    # 조회 실패 시 가짜 코인 시세 목록 반환 금지 — 빈 리스트(프론트가 '데이터 없음' 처리)
    return result


# 호가 503 의 `detail` 은 **고객 화면의 둘째 줄**이다.
# 데스크톱은 503 본문의 `detail` 을 그대로 받아(`coinmarket.ts fetchCryptoOrderbookResult`)
# 빈상태 문구의 사유 줄로 찍는다(`orderbookFailText.ts` `no_source`).
# 예전 문구 "코인 호가 연결 안 됨 (업비트)" 는 바로 위 제목("호가를 업비트 에서 받지
# 못했습니다")과 **같은 말**이라, 두 줄을 다 읽어도 무엇을 해야 하는지 알 수 없었다.
# 여기서는 실제로 확인한 것만 적는다 — 알아내지 못하면 사유를 붙이지 않는다(§178).

_EXCHANGE_LABEL = {"upbit": "업비트", "bithumb": "빗썸", "coinone": "코인원"}


# 이 파일의 유일한 이름표다 — 두 벌 만들지 말 것
def _exchange_label(ex: str) -> str:
    return _EXCHANGE_LABEL.get(ex, ex)


def _http_fail_reason(label: str, status: int) -> str:
    """거래소가 응답은 했지만 200 이 아닌 경우 — 상태 코드가 곧 사유다."""
    if status == 429:
        return f"{label}가 요청 수를 제한했습니다 (HTTP 429)."
    if status in (400, 404):
        return f"{label}에 이 종목의 호가가 없습니다 (HTTP {status})."
    if 500 <= status < 600:
        return f"{label} 서버가 오류를 냈습니다 (HTTP {status})."
    return f"{label}가 HTTP {status} 로 답했습니다."


def _exception_fail_reason(label: str, e: Exception, what: str = "호가") -> str:
    """요청 자체가 실패한 경우. ★예외 메시지 본문은 싣지 않는다★ — URL·헤더 같은
    내부 정보가 고객 화면에 그대로 나갈 수 있다. 갈래와 클래스 이름까지만 말한다.

    `what` 은 고객이 보던 화면의 이름이다('호가' / '시세'). 시세 갈래가 이 함수를
    함께 쓰게 되면서, 마지막 줄이 '호가' 라고 못 박혀 있으면 시세 실패에 남의
    화면 이름을 적게 된다.
    """
    if isinstance(e, (httpx.TimeoutException, asyncio.TimeoutError)):
        return f"{label}가 제한 시간 안에 응답하지 않았습니다."
    if isinstance(e, httpx.HTTPError):
        return f"{label}에 연결하지 못했습니다."
    return f"{label} {what}를 읽는 중 오류가 났습니다 ({type(e).__name__})."


def _quote_unavailable(what: str, ex: str, reason: Optional[str]) -> HTTPException:
    """합성 값 생성 금지 — 정직하게 503. 사유를 알면 붙이고, 모르면 안 붙인다."""
    label = _exchange_label(ex)
    detail = f"코인 {what} 연결 안 됨 ({label})"
    if reason:
        detail = f"{detail} — {reason}"
    return HTTPException(status_code=503, detail=detail)


def _orderbook_unavailable(ex: str, reason: Optional[str]) -> HTTPException:
    return _quote_unavailable("호가", ex, reason)


@router.get("/orderbook/{symbol}", response_model=Orderbook, summary="호가창 조회")
async def get_orderbook(symbol: str, exchange: str = "upbit"):
    ex = _norm_exchange(exchange)
    sym = symbol.upper().replace("KRW-", "")
    label = _exchange_label(ex)
    reason: Optional[str] = None  # 알아낸 사유. 못 알아내면 None 그대로 둔다.

    # 코인원/빗썸 — 어댑터 공개 호가 API (인스턴스 거래소에 맞춤)
    if ex in _ADAPTER_PUBLIC_EXCHANGES:
        try:
            async def _fetch_orderbook() -> Any:
                from app.adapters.crypto_factory import get_crypto_exchange
                adapter = get_crypto_exchange(ex)
                ob = await adapter.get_orderbook(f"KRW-{sym}")
                await adapter.disconnect()
                return ob

            ob = await quote_cache.get_or_fetch(
                ("orderbook", ex, sym), ORDERBOOK_CACHE_TTL_SEC, _fetch_orderbook
            )
            # 코인은 가격 폭이 커 최소 15단계 필요 (코인원/빗썸 어댑터는 이미 15+ 반환)
            units = ob.orderbook_units[:15]
            # 어댑터 units 는 asks/bids 를 인덱스별로 병렬 저장 — 0 이 아닌 것만 취함
            asks = [OrderbookEntry(price=u.ask_price, quantity=u.ask_size)
                    for u in units if u.ask_price > 0]
            bids = [OrderbookEntry(price=u.bid_price, quantity=u.bid_size)
                    for u in units if u.bid_price > 0]
            if asks or bids:
                return Orderbook(symbol=sym, bids=bids, asks=asks, timestamp=str(ob.timestamp or ""))
            reason = f"{label}가 KRW-{sym} 호가를 빈 채로 보냈습니다."
        except Exception as e:
            logger.warning(f"[crypto] {ex} 호가 조회 실패 {sym}: {e}")
            reason = _exception_fail_reason(label, e)
        raise _orderbook_unavailable(ex, reason)

    # 업비트 (기본, 하위호환)
    market = f"KRW-{sym}"
    url = f"https://api.upbit.com/v1/orderbook?markets={market}"
    try:
        async def _fetch_upbit_orderbook() -> Any:
            async with httpx.AsyncClient(timeout=5) as client:
                return await client.get(url)

        res = await quote_cache.get_or_fetch(
            ("orderbook", "upbit", sym), ORDERBOOK_CACHE_TTL_SEC, _fetch_upbit_orderbook
        )
        if res.status_code != 200:
            reason = _http_fail_reason(label, res.status_code)
        else:
            data = res.json()
            if not isinstance(data, list) or not data:
                # 업비트는 없는 마켓에 보통 에러 상태로 답하지만, 200 + 빈 배열도 온다.
                reason = f"{label}에 {market} 종목이 없습니다 (상장 폐지·거래 지원 종료)."
            else:
                units = data[0].get("orderbook_units") or []
                if units:
                    # 코인은 가격 폭이 커 최소 15단계 필요 (업비트 기본 응답이 15단계)
                    bids = [OrderbookEntry(price=u["bid_price"], quantity=u["bid_size"]) for u in units[:15]]
                    asks = [OrderbookEntry(price=u["ask_price"], quantity=u["ask_size"]) for u in units[:15]]
                    return Orderbook(symbol=sym, bids=bids, asks=asks, timestamp=str(data[0].get("timestamp", "")))
                # ★예전에는 여기서 빈 호가창을 200 으로 돌려줬다★ 화면은 사유 없이
                # 텅 빈 호가창을 그렸고, 고객은 시세가 아직 안 붙은 줄 알았다.
                # 코인원/빗썸 갈래는 이미 503 이었다 — 같은 판단으로 맞춘다.
                reason = f"{label}가 {market} 호가를 빈 채로 보냈습니다."
    except Exception as e:
        logger.warning(f"[crypto] 호가 조회 실패 {sym}: {e}")
        reason = _exception_fail_reason(label, e)

    raise _orderbook_unavailable(ex, reason)


# ──────────────────────────────────────────────────────────────────────────────
# 키가 없어 «거절할» 때 — 고객이 갈 수 있는 자리를 말한다
# ──────────────────────────────────────────────────────────────────────────────

#: 키를 등록하는 **고객의 자리**. PC 마이페이지의 「🔗 코인 거래소 연결」 버튼이고
#: (`alpha-desktop/src/components/modals/MyPageModal.tsx`), 폰에는 이 화면이 없다
#: (`alpha-mobile` 에 exchange-key 화면 0건 — 그래서 「PC 프로그램」이라고 적는다).
#: 잔고·보유코인 경로가 이미 같은 말을 하고 있었다(`:778` · `coin_portfolio.py:224`) —
#: 문장을 베껴 두면 다음번에 한쪽만 낡는다.
_EXCHANGE_KEY_PLACE = "PC 프로그램 마이페이지의 「코인 거래소 연결」"


def _no_exchange_key_detail(db: Session, user_id: int, exchange: str) -> str:
    """거래소 키가 없어 주문/전략을 거절할 때의 사유 한 줄.

    ★고친 것(2026-09-17 · 소스로 셌다 · 추측 0건)★ 종전 문구는 둘이었다 —
      · `POST /order`                    「upbit API KEY 미등록. **/api/crypto/exchange-key**
                                          에서 먼저 등록하세요.」
      · `POST /strategy/{id}/start`      「upbit API KEY 미등록」(할 일이 **한 글자도 없다**)
    `/api/crypto/exchange-key` 는 **고객이 열 수 없는 주소**다. 고객이 실제로 갈 자리는
    PC 마이페이지의 「코인 거래소 연결」이고, 같은 저장소의 **읽기** 경로는 이미 그렇게
    말하고 있었다(`crypto.py:778` · `coin_portfolio.py:224`, 둘 다 주석에 「주문 API 는
    이미 API KEY 미등록 을 말한다」고 적어 두었다). 정작 **돈이 걸린 쓰기** 경로만
    옛말이었다.

    ★거래소 이름을 코드로 말하지 않는다★ `upbit` 가 아니라 「업비트」다.
    읽기 경로가 쓰는 `_exchange_label` 한 벌을 그대로 쓴다(표기를 새로 만들지 않는다).

    ★이미 다른 거래소를 연결해 둔 고객에게 «하지 않아도 될 일»을 시키지 않는다★
    잔고 경로가 세운 규칙 그대로다(`:772`) — 다만 여기서는 고객이 **그 거래소로
    주문하려던 중**이므로, 연결된 곳을 알려 주고 **등록하는 자리도 함께** 적는다.
    잔고 조회와 달리 다른 거래소를 안다고 이 주문이 나가지는 않기 때문이다.

    ★단정하지 «않는» 것(§178)★ 키가 «만료됐다»·«권한이 없다»고 하지 않는다 —
    여기서 확인한 것은 활성 자격증명이 **한 건도 없다**는 것뿐이다.
    """
    label = _exchange_label(exchange)
    others = [e for e in _linked_exchanges(db, user_id) if e != exchange]
    head = f"{label} API 키가 연결되어 있지 않습니다."
    if others:
        names = " · ".join(_exchange_label(e) for e in others)
        return (
            f"{head} 지금 연결된 거래소는 {names} 입니다 — "
            f"{label}로 주문하려면 {_EXCHANGE_KEY_PLACE}에서 {label} API 키를 등록해 주세요."
        )
    return f"{head} {_EXCHANGE_KEY_PLACE}에서 API 키를 등록한 뒤 다시 시도해 주세요."


def _connect_failed_detail(exchange: str) -> str:
    """키는 걸려 있는데 거래소 **접속**이 안 돼 주문을 못 낸 회에 할 말.

    ★고친 것(2026-10-01 · 소스로 셌다 · 추측 0건)★ 종전 문구는
    `f"{req.exchange} 연결 실패"` 한 토막이었다 — `POST /api/crypto/order` 하나뿐이고
    (`:774`), **고객이 [매수]·[매도] 를 방금 누른** 자리다. 거기에 두 결함이 있었다 ::
      · 거래소를 **영문 코드**로 불렀다 — 같은 핸들러 스무 줄 위의 키 미등록 갈래
        (`_no_exchange_key_detail`)는 이미 「업비트」라고 적는다. ★한 화면 안에서
        같은 거래소를 두 글자로 불렀다.★
      · ★「내 주문이 나갔는가」에 한 글자도 답하지 않았다.★ 돈이 걸린 자리에서
        고객이 가장 먼저 알아야 하는 것인데, 「upbit 연결 실패」만 읽고는 체결을
        기다릴지 다시 누를지 알 수 없었다(두 번 누르면 이중주문을 걱정한다).

    ★주문이 안 나갔다고 «단정할 수 있다»(§178 — 추측이 아니라 제어흐름이다)★
    `adapter.connect()` 가 하는 일은 **잔고 조회 한 번**이고(세 어댑터 전부 —
    `upbit_adapter`·`bithumb_adapter`·`coinone_adapter` 의 `connect()`), 매수·매도
    호출(`buy_market` 등)은 이 `if not connected` **뒤에** 선다. 즉 이 갈래에서
    거래소로 나간 주문은 **0건**이다.

    ★사유는 붙이지 않는다(§178)★ 세 어댑터의 `connect()` 는 예외를 `logger.error`
    로 삼키고 `False` 만 돌려준다 — 키가 틀렸는지·IP 허용 목록인지·거래소가
    죽었는지 **이 자리에서는 알 수 없다**. 그래서 「키가 만료됐다」고 하지 않고,
    `AUTH_HINT`(「거래소에서 API 키·시크릿과 … 확인해 주세요」)도 쓰지 않는다 —
    그 말은 `auth` 로 판정된 갈래의 것이다(`upstream_error_text.py:78`).
    대신 **우리가 아는 자리**(키를 건 화면)만 가리킨다.

    ★이름표를 새로 만들지 않았다★ 같은 파일의 `_exchange_label` 한 벌을 그대로
    쓴다. 표에 없는 코드는 받은 그대로 적는다(지어내지 않는다).

    ★데스크톱이 읽는 토큰을 피했다(소스로 셌다)★ `backendOrderFailText.ts:689
    isOrderNotSentMessage` 는 「주문 미전송」·「_LIVE_ORDER_ENABLED」·「실주문 경로
    비활성」 **세 토막**으로 국내 선물옵션 게이트를 가른다. 여기서 그 글자를 쓰면
    코인 주문 실패가 남의 갈래로 분류된다 — 그래서 「전송되지 않았습니다」로 적는다.
    """
    label = _exchange_label(exchange)
    return (
        f"{label}에 연결하지 못해 주문을 내지 못했습니다. "
        f"주문은 거래소로 전송되지 않았습니다 — 같은 주문이 두 번 나가지 않습니다. "
        f"{_EXCHANGE_KEY_PLACE}에서 {label} API 키 상태를 확인한 뒤 다시 시도해 주세요."
    )


# ──────────────────────────────────────────────────────────────────────────────
# 주문 (인증 필요 — 어댑터 연동)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/order", response_model=OrderResponse, summary="코인 매수/매도")
async def place_order(
    req: OrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.side not in ("buy", "sell"):
        raise HTTPException(400, "side: buy | sell")
    if req.quantity <= 0:
        raise HTTPException(400, "quantity > 0")
    # ★지정가는 가격이 필요하다(2026-10-18 · 토니 승인 "연다")★ 종전에는
    #   `req.price or 0` 으로 비어 있으면 **가격 0** 으로 거래소에 그대로 나갔다.
    #   PC 는 이미 이 검증을 갖고 있다(`OrderPanel.tsx:275`) — 백엔드가 최후
    #   방어선이어야 하므로 여기서도 막는다. 시장가(market)는 그대로 통과.
    if req.order_type != "market" and not (req.price and req.price > 0):
        raise HTTPException(400, "지정가는 가격이 필요합니다")

    # ★플랫폼 전역 킬스위치(2026-10-18 · 토니 승인 "진행해")★ 세 주문 진입점 중
    #   하나 — 수동 주문 라우트. 막혀 있으면 주문을 만들지 않는다(§178).
    from app.services.platform_halt import is_halted_for

    halted, halt_note = is_halted_for(db, "crypto", req.side)
    if halted:
        raise HTTPException(503, halt_note)


    # DB에서 API KEY 복호화
    cred = _get_user_exchange_cred(db, current_user.id, req.exchange)
    if not cred:
        raise HTTPException(400, _no_exchange_key_detail(db, current_user.id, req.exchange))

    access_key, secret_key = _decrypt_exchange_keys(cred, req.exchange)

    # ★실자금 문지기(WO-L1, 2026-10-28)★ 이 경로는 고객 거래소 키로 **실제** 주문을 만든다.
    #   지정가는 수량×가격을 원화 금액으로 본다(KRW 마켓). 시장가는 금액을 모르므로 한도는
    #   건너뛰고 라이선스·중복만 본다.
    from app.services.real_order_gate import RealOrderBlocked, check_real_order
    try:
        _amount = (float(req.quantity) * float(req.price)) if (req.order_type != "market" and req.price) else None
        check_real_order(
            db, user_id=current_user.id, is_mock=False, side=req.side, amount_krw=_amount,
            dup_key=("crypto", current_user.id, req.exchange, req.symbol.upper(), req.side,
                     req.order_type, req.quantity, req.price),
            label="코인 주문",
        )
    except RealOrderBlocked as blocked:
        raise HTTPException(blocked.status_code, blocked.detail)

    from app.adapters.crypto_factory import get_crypto_exchange
    adapter = get_crypto_exchange(req.exchange)

    try:
        connected = await adapter.connect(access_key, secret_key)
        if not connected:
            raise HTTPException(500, _connect_failed_detail(req.exchange))

        market = f"KRW-{req.symbol.upper()}"
        if req.side == "buy":
            if req.order_type == "market":
                result = await adapter.buy_market(market, req.quantity)
            else:
                result = await adapter.buy_limit(market, req.price or 0, req.quantity)
        else:
            if req.order_type == "market":
                result = await adapter.sell_market(market, req.quantity)
            else:
                result = await adapter.sell_limit(market, req.price or 0, req.quantity)

        await adapter.disconnect()

        cred.last_used_at = datetime.now(timezone.utc)
        db.commit()

        return OrderResponse(
            order_id=result.order_id or "N/A",
            symbol=req.symbol.upper(),
            side=req.side,
            quantity=req.quantity,
            price=req.price,
            status="done" if result.success else "failed",
            message=result.message or ("주문 성공" if result.success else "주문 실패"),
        )
    except HTTPException:
        raise
    except Exception as e:
        # ★예외 원문은 로그의 것이지 고객 화면의 것이 아니다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ)★
        # 아래 `exc_info=True` 로 원문은 그대로 남는다. 화면에는 갈래와 「나갔는지
        # 모른다」만 나간다 — 인스턴스 주문 라우트와 **같은 말 한 벌**을 쓴다.
        logger.error(f"[Crypto] 주문 실패: {e}", exc_info=True)
        raise HTTPException(500, order_error_message(e))


# ──────────────────────────────────────────────────────────────────────────────
# 잔고 조회 (인증 필요)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/balance", response_model=Balance, summary="코인 잔고 조회")
async def get_balance(
    exchange: Optional[str] = Query(
        None, description="거래소. 비우면 실제로 연결된 거래소를 서버가 읽는다."
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        from app.adapters.crypto_factory import get_crypto_exchange
        from app.adapters.crypto_base import total_holding
        # ★어느 계좌를 읽을지 먼저 정한다★ 폰은 거래소를 말하지 않고 부른다 —
        #   기본값 "upbit" 를 박아 두면 빗썸·코인원 고객의 잔고를 영영 못 읽는다.
        linked = _linked_exchanges(db, current_user.id)
        exchange = _resolve_balance_exchange(exchange, linked)
        cred = _get_user_exchange_cred(db, current_user.id, exchange)
        if not cred:
            # ★§178★ 키가 없을 때 **0원만** 내보내면 안 된다.
            #   예전에는 mock 거짓 잔고를 냈고 그것은 제거됐지만, 그 다음 상태인
            #   `total_krw=0` 도 화면에서는 "총 평가자산 0원 · 가용 0원 · 보유코인 0"
            #   으로 **정상 조회된 빈 계좌처럼** 보인다(모바일 코인 홈).
            #   같은 상황에서 주문 API 는 이미 "API KEY 미등록" 을 말한다.
            #   빈 상태에는 **사유**를 함께 낸다.
            #   ★연결된 것이 «따로» 있으면 그 사실을 말한다★ 종전 문구는
            #   "등록하면 표시됩니다" 로 끝나, 이미 다른 거래소를 연결해 둔 고객에게
            #   **하지 않아도 될 일**을 시켰다. 아는 것만 덧붙인다(§178).
            others = [e for e in linked if e != exchange]
            reason = (
                f"{_exchange_label(exchange)} API 키가 연결되어 있지 않아 "
                "잔고를 불러올 수 없습니다. PC 프로그램의 거래소 연결에서 "
                "API 키를 등록하면 표시됩니다."
            )
            if others:
                names = " · ".join(_exchange_label(e) for e in others)
                reason = (
                    f"{_exchange_label(exchange)} API 키가 연결되어 있지 않아 "
                    f"잔고를 불러올 수 없습니다. 지금 연결된 거래소는 {names} 입니다."
                )
            return Balance(
                total_krw=0,
                available_krw=0,
                coins=[],
                linked=False,
                reason=reason,
                exchange=exchange,
                # ★사유를 «누를 수 있게» 만드는 근거★ 화면은 이 목록으로만
                #   「빗썸 잔고 보기」 같은 칸을 세울 수 있다. 잰 그대로 낸다.
                linked_exchanges=linked,
            )

        access_key, secret_key = _decrypt_exchange_keys(cred, exchange)

        adapter = get_crypto_exchange(exchange)
        if adapter is None:
            raise HTTPException(400, f"지원하지 않는 거래소: {exchange}")
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        logger.error(f"[Crypto] 잔고 조회 사전단계 실패: {type(e).__name__}: {e}\n{traceback.format_exc()}")
        # ★예외 원문을 고객에게 싣지 않는다★ 바로 위에서 access_key/secret_key 를
        #   복호화한 자리다 — 예외 message 에 요청/응답이 통째로 실리면 그것까지
        #   화면에 나간다. 원문은 위 logger.error 로 서버에만 남는다.
        raise HTTPException(500, upstream_error_message("잔고를 불러오지 못했습니다.", e))

    try:
        await adapter.connect(access_key, secret_key)
        balances = await adapter.get_balance()

        krw_bal = next((b for b in balances if b.currency == "KRW"), None)
        # ★§178★ `balance` 의 뜻은 거래소마다 다르다(업비트만 '주문가능').
        #   그대로 읽으면 업비트 고객의 묶인 예수금이 총액에서 빠지고, 바로 아랫줄에서
        #   `locked` 를 또 빼 **두 번** 사라진다. 총 보유는 어댑터가 채운 `total` 로 읽는다.
        total_krw = total_holding(krw_bal) if krw_bal else 0
        available_krw = total_krw - (krw_bal.locked if krw_bal else 0)

        # ★§178★ 이 값은 모바일 코인 홈에서 **「총 평가자산」**으로 찍힌다
        #   (`crypto-home.tsx` 의 balanceLabel). 그런데 예전에는 코인을
        #   `balance * avg_buy_price` — 즉 **매수원가**로 더했다. 그건 평가가 아니다.
        #   같은 제품의 PC 경로(`instances.py` 의 crypto-balance)는 public 현재가로
        #   평가하고 **실패할 때만** 매수가로 폴백한다. 폰만 원가를 평가라고 말하면
        #   두 화면이 같은 계좌를 다르게 말한다 — 현재가 기준으로 맞춘다.
        async def _coin_price(coin: str) -> float:
            """public 시세로 KRW 현재가. 실패 시 0(평가는 매수가로 폴백).

            READ-ONLY — 주문 없음. PC 경로와 같은 폴백 규칙을 쓴다.
            """
            try:
                tk = await adapter.get_ticker(f"KRW-{coin}")
                return float(getattr(tk, "trade_price", 0) or 0)
            except Exception:
                return 0.0

        coins = []
        try:
            for b in balances:
                # 매도 주문을 걸어 둔 수량도 고객이 들고 있는 코인이다(위 KRW 와 같은 이유).
                qty = total_holding(b)
                if b.currency == "KRW" or qty <= 0:
                    continue
                price = await _coin_price(b.currency)
                # 현재가 조회 실패(0)면 매수가로 폴백 — 지어내지 않고 최선 근사를 쓴다.
                eval_price = price if price > 0 else b.avg_buy_price
                coins.append(CoinBalance(
                    symbol=b.currency,
                    amount=qty,
                    valuation=qty * eval_price,
                    # ★§178★ 폴백을 탄 건은 그 사실을 계약에 싣는다(조각 ㋔¹³).
                    #   화면이 이걸 모르면 매수원가가 「총 평가자산」에 섞인 채
                    #   전부 시세로 잰 것처럼 보인다.
                    valued_at_cost=price <= 0,
                ))
        finally:
            # 시세 조회가 어떻게 끝나든 연결은 반드시 닫는다(예전에는 get_balance
            # 직후에 닫혔다 — 그 자리를 옮겼으므로 여기서 책임진다).
            await adapter.disconnect()

        return Balance(
            total_krw=total_krw + sum(c.valuation for c in coins),
            available_krw=available_krw,
            coins=coins,
            linked=True,
            # 어느 계좌에서 읽은 숫자인지 화면이 알 수 있게 함께 낸다(§178).
            exchange=exchange,
            # 연결된 것이 여럿이면 이 숫자가 «그중 한 곳» 이라는 뜻이다 — 화면이
            # 다른 곳으로 옮겨 갈 수 있게 성공 회차에도 같은 목록을 낸다.
            linked_exchanges=linked,
        )
    except Exception as e:
        logger.error(f"[Crypto] 잔고 조회 실패: {e}")
        raise HTTPException(500, upstream_error_message("잔고를 불러오지 못했습니다.", e))


@router.get("/fee/{market}", summary="코인 실제(계정별) 수수료율 조회")
async def get_trading_fee(
    market: str,
    exchange: str = Query("upbit"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """로그인한 고객이 **연결해 둔 API 키**로 그 계정의 실제 매수 수수료율을 묻는다.

    ★화면의 「0.05% 가정」을 대신한다★ 종전에는 국내 거래소 수수료가
    `lib/coinTradeFee.ts` 의 상수뿐이라 등급·이벤트로 더 높은 계정은 [100%] 매수가
    잔액 부족으로 되돌아왔다 — 이 값이 오면 그 가정을 실제 요율로 바꾼다.

    ★업비트·코인원·빗썸을 지원한다(BACKLOG ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵇ · ⓨ-1 — 빗썸은 Open API 2.0
    신버전(JWT) 으로 묻는다, `bithumb_adapter.py:get_trading_fee`)★ 그 밖 거래소는
    아직 어댑터에 이 메서드가 없어 `known=False` 로 낸다.
    """
    ex = _norm_exchange(exchange)
    symbol = market.upper().replace("KRW-", "")
    if ex not in ("upbit", "coinone", "bithumb"):
        return {
            "known": False, "taker": None,
            "reason": f"{_exchange_label(ex)}는 아직 실제 수수료율 조회를 지원하지 않습니다.",
        }

    cred = _get_user_exchange_cred(db, current_user.id, ex)
    if not cred:
        return {
            "known": False, "taker": None,
            "reason": f"{_exchange_label(ex)} API 키가 연결되어 있지 않습니다.",
        }

    access_key, secret_key = _decrypt_exchange_keys(cred, ex)
    from app.adapters.crypto_factory import get_crypto_exchange
    adapter = get_crypto_exchange(ex)
    if adapter is None:
        return {"known": False, "taker": None, "reason": f"지원하지 않는 거래소: {ex}"}
    try:
        await adapter.connect(access_key, secret_key)
        fee = await adapter.get_trading_fee(f"KRW-{symbol}")
        taker = fee.get("bid_fee")
        return {"known": taker is not None, "taker": taker, "reason": None}
    except Exception as e:
        logger.warning(f"[Crypto] 수수료 조회 실패 {ex}/{symbol}: {e}")
        return {"known": False, "taker": None, "reason": "수수료율을 받지 못했습니다."}
    finally:
        await adapter.disconnect()


# ──────────────────────────────────────────────────────────────────────────────
# 코인 전략 CRUD (DB 기반)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/strategies", summary="코인 전략 목록")
async def list_strategies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategies = db.query(Strategy).filter(
        Strategy.user_id == current_user.id,
        Strategy.strategy_type.in_(["COIN_GRID", "COIN_DCA", "COIN_VB", "COIN_MOMENTUM"]),
    ).order_by(Strategy.id.desc()).all()

    # 엔진 런타임 상태 병합
    result = []
    for s in strategies:
        settings = s.settings or {}
        runtime = coin_strategy_manager.get_state(s.id)
        result.append(CryptoStrategyOut(
            id=s.id,
            name=s.name,
            type=settings.get("coin_strategy", s.strategy_type),
            symbol=settings.get("coinMarket", "KRW-BTC").replace("KRW-", ""),
            exchange=settings.get("coinExchange", "upbit"),
            enabled=s.is_active,
            pnl=runtime.pnl if runtime else float(settings.get("pnl", 0)),
            pnl_measured=coin_pnl_measured(runtime is not None, settings.get("pnl")),
            trade_count=runtime.trade_count if runtime else int(settings.get("trade_count", 0)),
            config=settings,
            status=runtime.status if runtime else settings.get("status", "idle"),
            # 러너가 있고 그 러너가 도는 중일 때만 True. DB 는 안 본다.
            engine_running=bool(runtime and runtime.status == "running"),
            engine_lost=_engine_lost(runtime, settings),
            # 러너가 없으면 «모른다» 다 — DB 에는 이 사실이 적히는 자리가 없다.
            last_error=(runtime.last_error or "") if runtime else None,
        ))

    return {"ok": True, "total": len(result), "strategies": [s.model_dump() for s in result]}


@router.post("/strategy", summary="코인 전략 생성")
async def create_strategy(
    data: CoinStrategyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    type_map = {
        "grid": "COIN_GRID",
        "dca": "COIN_DCA",
        "volatility_breakout": "COIN_VB",
        "momentum_coin": "COIN_MOMENTUM",
    }
    db_type = type_map.get(data.strategy_type, "COIN_DCA")

    strategy = Strategy(
        user_id=current_user.id,
        name=data.name or f"{data.market} {data.strategy_type}",
        asset_type="coin",
        exchange=data.exchange,
        market_code=data.market,
        strategy_type=db_type,
        settings={
            "coin_strategy": data.strategy_type,
            "coinExchange": data.exchange,
            "coinMarket": data.market,
            "status": "idle",
            **data.settings,
        },
        performance={"pnl": 0, "trade_count": 0, "win_rate": 0},
    )
    db.add(strategy)
    db.commit()
    db.refresh(strategy)

    logger.info(f"[Crypto] 전략 생성 id={strategy.id} type={data.strategy_type} user={current_user.id}")
    return {"ok": True, "strategy_id": strategy.id, "message": f"코인 전략 '{strategy.name}' 생성 완료"}


@router.put("/strategy/{strategy_id}", summary="코인 전략 수정")
async def update_strategy(
    strategy_id: int,
    data: CoinStrategyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    if data.name is not None:
        strategy.name = data.name
    if data.settings is not None:
        strategy.settings = {**(strategy.settings or {}), **data.settings}
    if data.is_active is not None:
        strategy.is_active = data.is_active

    db.commit()
    return {"ok": True, "message": "전략 수정 완료"}


@router.delete("/strategy/{strategy_id}", summary="코인 전략 삭제")
async def delete_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    # 실행 중이면 먼저 중지
    runtime = coin_strategy_manager.get_state(strategy_id)
    if runtime and runtime.status == "running":
        await coin_strategy_manager.stop_strategy(strategy_id)

    db.delete(strategy)
    db.commit()
    return {"ok": True, "message": "전략 삭제 완료"}


@router.get("/strategy/{strategy_id}", summary="코인 전략 조회")
async def get_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """단일 코인 전략 상세 조회 (수정 모드용)"""
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    settings = strategy.settings or {}
    runtime = coin_strategy_manager.get_state(strategy_id)

    return {
        "ok": True,
        "strategy": {
            "id": strategy.id,
            "name": strategy.name,
            "type": settings.get("coin_strategy", strategy.strategy_type),
            "exchange": settings.get("coinExchange", "upbit"),
            "market": settings.get("coinMarket", "KRW-BTC"),
            "is_active": strategy.is_active,
            "status": runtime.status if runtime else settings.get("status", "idle"),
            "pnl": runtime.pnl if runtime else float(settings.get("pnl", 0)),
            "trade_count": runtime.trade_count if runtime else int(settings.get("trade_count", 0)),
            "settings": settings,
        }
    }


# ──────────────────────────────────────────────────────────────────────────────
# 전략 실행/중지
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/strategy/{strategy_id}/start", summary="코인 전략 시작")
async def start_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    settings = strategy.settings or {}
    exchange = settings.get("coinExchange", "upbit")
    market = settings.get("coinMarket", "KRW-BTC")

    # 전략 타입 매핑
    type_rev = {
        "COIN_GRID": "grid",
        "COIN_DCA": "dca",
        "COIN_VB": "volatility_breakout",
        "COIN_MOMENTUM": "momentum_coin",
    }
    strategy_type = type_rev.get(strategy.strategy_type, settings.get("coin_strategy", "dca"))


    # API KEY 조회
    cred = _get_user_exchange_cred(db, current_user.id, exchange)
    if not cred:
        raise HTTPException(400, _no_exchange_key_detail(db, current_user.id, exchange))

    access_key, secret_key = _decrypt_exchange_keys(cred, exchange)

    # ★실자금 문지기(WO-L1)★ 코인 전략은 시작하면 고객 키로 매수를 반복한다 — 라이선스가
    #   유효할 때만 시작한다(한도는 러너가 주문마다 세는 자리가 아니라 여기선 라이선스만).
    from app.services.real_order_gate import RealOrderBlocked, check_real_order
    try:
        check_real_order(db, user_id=current_user.id, is_mock=False, side="buy",
                         amount_krw=None, label="코인 전략 시작")
    except RealOrderBlocked as blocked:
        raise HTTPException(blocked.status_code, blocked.detail)

    try:
        state = await coin_strategy_manager.start_strategy(
            strategy_id=strategy_id,
            user_id=current_user.id,
            exchange=exchange,
            market=market,
            strategy_type=strategy_type,
            config=settings,
            access_key=access_key,
            secret_key=secret_key,
        )

        strategy.is_active = True
        strategy.settings = {**settings, "status": "running", "started_at": datetime.now(timezone.utc).isoformat()}
        db.commit()

        return {
            "ok": True,
            "strategy_id": strategy_id,
            "status": "running",
            "message": f"전략 '{strategy.name}' 실행 시작",
        }
    except Exception as e:
        logger.error(f"[Crypto] 전략 시작 실패: {e}", exc_info=True)
        # ★「안 켜졌다」고 단정하지 않는다★ 예외는 start_strategy 안 어디에서나
        #   날 수 있어, 이 자리에서 우리가 아는 것은 「끝까지 못 갔다」 하나다.
        raise HTTPException(
            500,
            upstream_error_message(
                "전략을 시작하지 못했습니다.",
                e,
                tail="전략 목록에서 현재 상태를 확인한 뒤 다시 시작해 주세요.",
            ),
        )


# ── [중지] 가 예외로 끝난 회에 고객에게 할 말 ────────────────────────────
#
# ★왜 생겼나(2026-09-20 실측 · BACKLOG ᵈʳᵛ-g⁴ᵃ)★ 짝인 [시작](바로 위)은 예외를
#   `upstream_error_message(...)` 로 감싸 **한국어 사유**를 내는데, [중지] 에는 그
#   감싸개가 없었다. `coin_strategy_manager.stop_strategy()`(거래소 미체결 취소를
#   부른다)나 뒤따르는 `db.commit()` 이 터지면 Starlette 기본 평문
#   `Internal Server Error` 가 그대로 나가고, 폰은 사유 없이 `API Error: 500` 만
#   쥐었다(백엔드에 `add_exception_handler` 0곳). 폰 쪽은 그 자리를 이미 알고
#   기다리고 있었다 — `alpha-mobile/src/lib/cryptoToggleFailNote.ts` 가 제 머리말에
#   「`crypto.py` stop 은 `try/except` 가 없어 … `API Error: 500` 만 던진다」고
#   적어 두었다. 이제 그 자리에 **우리가 아는 만큼의 한국어**가 간다.
#
# ★단정하지 않는다(§178)★ 예외는 `stop_strategy()` 안 어디에서나 날 수 있다.
#   `runner.on_stop()` 이 터진 회에는 **틱 태스크는 이미 취소돼 있고**
#   (`coin_strategy_engine.py` — `task.cancel()` 이 `on_stop()` 보다 앞이다)
#   `db.commit()` 이 터진 회에는 **러너는 멎었는데 DB 만 「켜짐」으로 남는다.**
#   즉 이 자리에서 우리가 아는 것은 「끝까지 못 갔다」 하나뿐이라, 뒤따르는 할 일이
#   **확인할 자리**를 알려 준다. [중지] 를 다시 누르는 것은 안전하다 — 그 경로는
#   주문을 새로 내지 않는다.
#
# ★새 어휘를 0줄 지었다★ 두 문장 다 제품에 이미 있는 것이다:
#   · 앞 줄 — [시작] 의 `tail`(「전략 목록에서 현재 상태를 확인한 뒤 다시 시작해
#     주세요.」)에서 **동사만** 이 라우트의 것으로 바꿨다.
#   · 뒷 줄 — `coin_stop_cancel_note()` 가 「확인하지 못했다」 갈래에서 이미 쓰는 말
#     (「주문이 그대로 남아 있을 수 있으니 거래소에서 직접 확인해 주세요.」)이다.
#     [중지] 가 예외로 끝난 회는 그 갈래와 **같은 상태**다 — 취소했는지 모른다.
COIN_STOP_FAIL_ACTION = "전략을 중지하지 못했습니다."
COIN_STOP_FAIL_TAIL = (
    "전략 목록에서 현재 상태를 확인한 뒤 다시 중지해 주세요. "
    "거래소에 미체결 주문이 그대로 남아 있을 수 있으니 거래소에서도 확인해 주세요."
)


def coin_stop_fail_detail(exc: BaseException) -> str:
    """[중지] 가 예외로 끝났을 때 고객 화면에 그대로 나갈 한 문장.

    갈래 판정·예외 원문 감추기는 `upstream_error_message()` 한 벌이 한다
    (원문에는 요청 URL·자격증명이 섞일 수 있어 고객 화면에 싣지 않는다).
    `auth` 갈래에서는 그 함수가 `tail` 대신 `AUTH_HINT` 를 넣는다 — 키를 확인하는
    것이 먼저인 회라 [시작] 과 같은 규칙으로 둔다.
    """
    return upstream_error_message(COIN_STOP_FAIL_ACTION, exc, tail=COIN_STOP_FAIL_TAIL)



@router.post("/strategy/{strategy_id}/stop", summary="코인 전략 중지")
async def stop_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    try:
        state = await coin_strategy_manager.stop_strategy(strategy_id)

        strategy.is_active = False
        settings = strategy.settings or {}
        performance = strategy.performance or {}

        # ★러너가 이 워커에 없으면 «성과를 재지 못한 것»이지 «0» 이 아니다★
        #   운영은 워커 둘이라(`Dockerfile:35` --workers 2) [시작] 과 [중지] 가
        #   다른 프로세스로 갈라질 수 있다. 그때 예전 코드는 0 을 적어 고객의 누적
        #   손익·거래횟수를 지웠다(§178). 이제 못 잰 회차는 두 칸을 그대로 둔다.
        pnl, trade_count, measured = coin_stop_numbers(
            state.pnl if state else None,
            state.trade_count if state else None,
            performance.get("pnl", settings.get("pnl")),
            performance.get("trade_count", settings.get("trade_count")),
        )

        new_settings = {
            **settings,
            "status": "stopped",
            "stopped_at": datetime.now(timezone.utc).isoformat(),
        }
        new_performance = {**performance}
        if measured:
            new_settings["pnl"] = pnl
            new_settings["trade_count"] = trade_count
            new_performance["pnl"] = pnl
            new_performance["trade_count"] = trade_count

        strategy.settings = new_settings
        strategy.performance = new_performance
        db.commit()

        # ★「중지 완료」가 늘 참말은 아니었다 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹)★
        #   그리드 중지는 거래소의 미체결을 전부 취소하는데, 그 취소가 실패해도 이 자리는
        #   늘 「중지 완료」를 돌려줬다. 전략은 꺼졌지만 **거래소에는 실돈 주문이 살아
        #   있는** 상태를 고객이 알 길이 없었다. 이제 러너가 남긴 표를 읽어 할 말이 있을
        #   때만 한 문장을 함께 낸다(§178 — 모르면 모른다고 한다).
        #   러너가 이 워커에 없으면 표도 없다 → `None`. 없는 사실을 지어내지 않는다.
        cancel_report = (state.internal or {}).get("stop_cancel") if state else None
        # ★그리드만 고쳐져 있었다 (2026-09-26)★ 변동성돌파·모멘텀 [중지] 는 포지션을
        #   들고 있으면 **실돈 시장가 매도**로 청산하는데, 그 매도가 거절되거나 터져도
        #   이 자리는 늘 「중지 완료」였다 — 전략은 꺼졌는데 코인은 거래소에 남고,
        #   이제 그것을 팔아 줄 전략도 없다. 러너가 남긴 표를 같은 규칙으로 읽는다.
        #   ★같은 칸(`open_orders_note`)으로 말한다★ 폰·PC 가 이미 그 칸을 읽는
        #   한 벌(`openOrdersLeftNote`)을 쥐고 있다 — 새 칸을 만들면 또 「서버는
        #   실어 보내는데 읽는 자리가 0곳」이 된다. 한 전략은 갈래가 하나뿐이라
        #   둘이 동시에 설 일은 없지만, 서면 취소 쪽을 먼저 말한다.
        exit_report = (state.internal or {}).get("stop_exit") if state else None
        open_orders_note = (
            coin_stop_cancel_note(cancel_report) or coin_stop_exit_note(exit_report)
        )

        return {
            "ok": True,
            "strategy_id": strategy_id,
            "status": "stopped",
            "pnl": pnl,
            "trade_count": trade_count,
            # 이 회차에 실제로 잰 숫자인가. False 면 위 둘은 «전에 적혀 있던 값» 이다.
            "numbers_measured": measured,
            # 거래소에 주문이 남았는가. `null` 이면 할 말이 없거나(전부 취소됨)
            # 이 워커가 취소를 시도한 적이 없다(러너가 다른 프로세스에 있다).
            "open_orders_note": open_orders_note,
            "cancel_report": cancel_report,
            "message": (
                f"전략 '{strategy.name}' 중지 완료"
                if not open_orders_note
                else f"전략 '{strategy.name}' 중지 — {open_orders_note}"
            ),
        }
    except Exception as e:
        # 커밋이 남아 있으면 되돌린다(이미 커밋된 뒤 터진 회에는 아무 일도 안 한다).
        db.rollback()
        logger.error(f"[Crypto] 전략 중지 실패 strategy={strategy_id}: {e}", exc_info=True)
        raise HTTPException(500, coin_stop_fail_detail(e))


@router.get("/strategy/{strategy_id}/status", summary="코인 전략 상태")
async def get_strategy_status(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
    ).first()
    if not strategy:
        raise HTTPException(404, "전략 없음")

    runtime = coin_strategy_manager.get_state(strategy_id)
    settings = strategy.settings or {}

    return {
        "ok": True,
        "strategy_id": strategy_id,
        "name": strategy.name,
        "status": runtime.status if runtime else settings.get("status", "idle"),
        "pnl": runtime.pnl if runtime else float(settings.get("pnl", 0)),
        "trade_count": runtime.trade_count if runtime else int(settings.get("trade_count", 0)),
        "last_tick_price": runtime.last_tick.trade_price if runtime and runtime.last_tick else None,
        "last_error": runtime.last_error if runtime else None,
        "started_at": runtime.started_at.isoformat() if runtime and runtime.started_at else settings.get("started_at"),
    }


# ──────────────────────────────────────────────────────────────────────────────
# 캔들(OHLCV) 데이터 조회
# ──────────────────────────────────────────────────────────────────────────────

async def _fetch_upbit_candles(market: str, interval: str = "1d", count: int = 200) -> List[dict]:
    """업비트 캔들 데이터 조회 (일봉/분봉/주봉)"""
    url_map = {
        "1m": f"{REST_BASE}/candles/minutes/1",
        "3m": f"{REST_BASE}/candles/minutes/3",
        "5m": f"{REST_BASE}/candles/minutes/5",
        "15m": f"{REST_BASE}/candles/minutes/15",
        "30m": f"{REST_BASE}/candles/minutes/30",
        "1h": f"{REST_BASE}/candles/minutes/60",
        "4h": f"{REST_BASE}/candles/minutes/240",
        "1d": f"{REST_BASE}/candles/days",
        "1w": f"{REST_BASE}/candles/weeks",
        "1M": f"{REST_BASE}/candles/months",
    }
    url = url_map.get(interval, url_map["1d"])

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(url, params={"market": market, "count": min(count, 200)})
            if res.status_code == 200:
                return res.json()
    except Exception as e:
        logger.warning(f"[Crypto] 캔들 조회 실패 {market}: {e}")
    return []


# 프론트 interval → 빗썸 candlestick interval 매핑
# ★2026-09-11 실측 — 추측 0건, 빗썸 공개 API 를 직접 두드렸다★ BTC_KRW 로 재 보니
# `15m`(gap 900s) · `4h`(gap 14400s) · `1w`(gap 604800s) 셋 다 **status 0000 · 200봉**
# 으로 제대로 답한다. 그런데 여태 이 표에 그 셋이 없어 전부 `24h` 로 떨어졌다 —
# 고객이 [15분]·[4시간]·[주] 를 눌러도 **일봉이 그려지고 화면은 그 사실을 말하지 않았다**(§178).
# ★`1M`(월봉)은 일부러 안 넣는다★ 빗썸 경로는 대소문자를 안 가려 `1M` 이 `1m`(1분)으로
# 붙는다(실측: gap 60s). `1mon`·`month` 는 status 5500. **빗썸에 월봉은 없다** —
# 없는 것을 있는 척 매핑하면 월봉 자리에 1분봉이 그려진다.
_BITHUMB_INTERVAL = {
    "1m": "1m", "3m": "3m", "5m": "5m", "10m": "10m", "15m": "15m", "30m": "30m",
    "1h": "1h", "4h": "4h", "6h": "6h", "12h": "12h", "1d": "24h", "24h": "24h",
    "1w": "1w",
}


async def _fetch_bithumb_candles(symbol: str, interval: str = "24h", count: int = 200) -> List[dict]:
    """빗썸 캔들(candlestick) 조회. 업비트 필드명으로 정규화해 반환(과거→최신).

    GET /public/candlestick/{symbol}_KRW/{interval}
    → {"status":"0000","data":[[ts_ms, open, close, high, low, volume], ...]}

    ★왜 여기서 정규화하는가 — 실측 2026-09-11★ 종전에는 빗썸 원본 **리스트**를 그대로
    돌려줬다. 업비트·코인원 두 형제는 전부 dict(업비트 필드명)인데 빗썸만 리스트였고,
    그래서 이 함수를 쓰는 **두 곳이 모두 조용히 깨져 있었다**:
      · 백테스트 — `normalize_candles()` 가 `if not isinstance(c, dict): continue` 라
        빗썸 캔들이 **한 봉도 남지 않고 전부 버려졌다**. 빗썸 계좌 고객의 코인 백테스트는
        언제나 「캔들 부족」이었다(`backtest_engine._fetch_crypto` 의 bithumb 갈래).
      · 데스크톱 코인 차트 — `get_candles` 가 `timestamp=str(ts_ms)` 로 내보내고 화면이
        `new Date(ts + '+09:00')` 로 읽어 **전 봉의 시간축이 NaN** 이었다
        (`CoinChartPanel.tsx` — KR 갈래는 ISO KST 를 전제한다).
    코인원이 이미 같은 이유로 같은 자리에서 정규화하고 있다(`_fetch_coinone_candles`).
    형제 셋의 모양을 여기서 맞춘다 — 호출측에 새 갈래를 만들지 않는다.
    """
    bithumb_interval = _BITHUMB_INTERVAL.get(interval, "24h")
    url = f"https://api.bithumb.com/public/candlestick/{symbol}_KRW/{bithumb_interval}"

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(url)
            if res.status_code == 200:
                data = res.json()
                if data.get("status") == "0000":
                    out = []
                    for c in data.get("data", []):
                        if not isinstance(c, (list, tuple)) or len(c) < 6:
                            continue
                        ts_ms = int(float(c[0] or 0))
                        if ts_ms > 0:
                            kst = datetime.fromtimestamp(ts_ms / 1000, tz=timezone(timedelta(hours=9)))
                            ts_str = kst.strftime("%Y-%m-%dT%H:%M:%S")
                        else:
                            ts_str = ""
                        # 빗썸 배열 순서는 [ts, 시가, 종가, 고가, 저가, 거래량] 이다.
                        out.append({
                            "candle_date_time_kst": ts_str,
                            "opening_price": float(c[1] or 0),
                            "trade_price": float(c[2] or 0),
                            "high_price": float(c[3] or 0),
                            "low_price": float(c[4] or 0),
                            "candle_acc_trade_volume": float(c[5] or 0),
                        })
                    return out
    except Exception as e:
        logger.warning(f"[Crypto] 빗썸 캔들 조회 실패 {symbol}: {e}")
    return []


REST_BASE = "https://api.upbit.com/v1"

_COINONE_CHART = "https://api.coinone.co.kr/public/v2/chart"
# 프론트 interval → 코인원 chart interval 매핑
_COINONE_INTERVAL = {
    "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m",
    "1h": "1h", "4h": "4h", "1d": "1d", "1w": "1w", "1M": "1mon",
}


async def _fetch_coinone_candles(symbol: str, interval: str = "1d", count: int = 200) -> List[dict]:
    """코인원 캔들(chart) 데이터 조회. 업비트 필드명으로 정규화해 반환.

    GET /public/v2/chart/{quote}/{target}?interval=&size=
    → {"chart":[{timestamp, open, high, low, close, target_volume, quote_volume}]}
    코인원은 과거→최신 순으로 내려오므로 업비트 경로와 통일하기 위해 여기서 뒤집지 않고
    호출측에서 업비트와 동일하게 처리한다(아래 참조).
    """
    ci = _COINONE_INTERVAL.get(interval, "1d")
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(
                f"{_COINONE_CHART}/KRW/{symbol}",
                params={"interval": ci, "size": min(count, 200)},
            )
            if res.status_code == 200:
                data = res.json()
                if data.get("result") == "success":
                    # 업비트 캔들 필드명으로 매핑 (opening_price/trade_price/...)
                    # 코인원 timestamp 는 epoch-ms → 업비트와 동일한 KST ISO 문자열로 변환
                    out = []
                    for c in data.get("chart", []):
                        ts_ms = int(c.get("timestamp", 0) or 0)
                        if ts_ms > 0:
                            kst = datetime.fromtimestamp(ts_ms / 1000, tz=timezone(timedelta(hours=9)))
                            ts_str = kst.strftime("%Y-%m-%dT%H:%M:%S")
                        else:
                            ts_str = ""
                        out.append({
                            "candle_date_time_kst": ts_str,
                            "opening_price": float(c.get("open", 0) or 0),
                            "high_price": float(c.get("high", 0) or 0),
                            "low_price": float(c.get("low", 0) or 0),
                            "trade_price": float(c.get("close", 0) or 0),
                            "candle_acc_trade_volume": float(c.get("target_volume", 0) or 0),
                        })
                    return out
    except Exception as e:
        logger.warning(f"[Crypto] 코인원 캔들 조회 실패 {symbol}: {e}")
    return []


@router.get("/candles/{market}", response_model=List[CandleItem], summary="코인 캔들(OHLCV) 데이터")
async def get_candles(
    market: str,
    interval: str = Query("1d", description="캔들 주기: 1m,5m,15m,30m,1h,4h,1d,1w,1M"),
    count: int = Query(100, ge=1, le=200, description="캔들 수 (최대 200)"),
    exchange: str = Query("upbit", description="거래소: upbit | bithumb | coinone"),
):
    """코인 캔들(OHLCV) 데이터 조회 — 백테스트 및 차트 표시용"""
    ex = _norm_exchange(exchange)

    if ex == "coinone":
        symbol = market.upper().replace("KRW-", "")
        raw = await _fetch_coinone_candles(symbol, interval, count)
        # 코인원 chart 는 최신→과거 순 → 업비트 경로와 동일하게 과거→최신으로 반전
        result = []
        for c in raw:
            result.append(CandleItem(
                timestamp=c.get("candle_date_time_kst", ""),
                open=float(c.get("opening_price", 0)),
                high=float(c.get("high_price", 0)),
                low=float(c.get("low_price", 0)),
                close=float(c.get("trade_price", 0)),
                volume=float(c.get("candle_acc_trade_volume", 0)),
            ))
        result.reverse()
        return result

    if ex == "bithumb":
        symbol = market.upper().replace("KRW-", "")
        # 빗썸은 과거→최신 순으로 준다 — 뒤에서 `count` 개가 「최근」이다(반전하지 않는다).
        raw = await _fetch_bithumb_candles(symbol, interval, count)
        result = []
        for c in raw[-count:]:
            result.append(CandleItem(
                timestamp=c.get("candle_date_time_kst", ""),
                open=float(c.get("opening_price", 0)),
                high=float(c.get("high_price", 0)),
                low=float(c.get("low_price", 0)),
                close=float(c.get("trade_price", 0)),
                volume=float(c.get("candle_acc_trade_volume", 0)),
            ))
        return result

    # 업비트 (기본)
    market_code = market.upper() if market.startswith("KRW-") else f"KRW-{market.upper()}"
    raw = await _fetch_upbit_candles(market_code, interval, count)
    result = []
    for c in raw:
        result.append(CandleItem(
            timestamp=c.get("candle_date_time_kst", c.get("candle_date_time_utc", "")),
            open=float(c.get("opening_price", 0)),
            high=float(c.get("high_price", 0)),
            low=float(c.get("low_price", 0)),
            close=float(c.get("trade_price", 0)),
            volume=float(c.get("candle_acc_trade_volume", 0)),
        ))
    # 최신 → 과거 순 → 과거 → 최신 순으로 반전
    result.reverse()
    return result



# ──────────────────────────────────────────────────────────────────────────────
# 최근 체결(틱) 데이터 조회 — 코인 틱차트용 (READ-ONLY, 주문 아님)
# ──────────────────────────────────────────────────────────────────────────────

async def _fetch_upbit_trades(market: str, count: int = 100) -> List[dict]:
    """업비트 최근 체결 조회 (최신→과거 순).

    GET /v1/trades/ticks?market=KRW-BTC&count=N
    → [{timestamp, trade_price, trade_volume, ask_bid, ...}]
      ask_bid: "BID"(매수 체결) | "ASK"(매도 체결)
    """
    url = f"{REST_BASE}/trades/ticks"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(url, params={"market": market, "count": min(count, 500)})
            if res.status_code == 200:
                return res.json()
    except Exception as e:
        logger.warning(f"[Crypto] 업비트 체결 조회 실패 {market}: {e}")
    return []


async def _fetch_coinone_trades(symbol: str, count: int = 100) -> List[dict]:
    """코인원 최근 체결 조회 → 공통 필드로 정규화(최신→과거 순).

    GET /public/v2/trades/{quote}/{target}?limit=N
    → {"transactions":[{id, timestamp(ms), price, qty, is_seller_maker}]}
      is_seller_maker=false → 테이커가 매수(상승·bid) / true → 테이커가 매도(하락·ask)
    코인원은 size 파라미터를 거부(error 107)하므로 limit 사용. 과거→최신으로 내려오므로
    업비트 경로와 통일하기 위해 최신→과거로 반전한다.
    """
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(
                f"{REST_BASE_COINONE}/public/v2/trades/KRW/{symbol}",
                params={"limit": min(count, 200)},
            )
            if res.status_code == 200:
                data = res.json()
                if data.get("result") == "success":
                    out = []
                    for t in data.get("transactions", []):
                        out.append({
                            "time": int(t.get("timestamp", 0) or 0),
                            "price": float(t.get("price", 0) or 0),
                            "volume": float(t.get("qty", 0) or 0),
                            # is_seller_maker=false → 매수 체결(bid)
                            "side": "ask" if bool(t.get("is_seller_maker")) else "bid",
                        })
                    out.reverse()  # 과거→최신 → 최신→과거 (업비트와 통일)
                    return out
    except Exception as e:
        logger.warning(f"[Crypto] 코인원 체결 조회 실패 {symbol}: {e}")
    return []


REST_BASE_COINONE = "https://api.coinone.co.kr"


@router.get("/trades/{symbol}", response_model=List[TradeItem], summary="코인 최근 체결(틱) 데이터")
async def get_trades(
    symbol: str,
    exchange: str = Query("upbit", description="거래소: upbit | coinone"),
    count: int = Query(100, ge=1, le=200, description="체결 수 (최대 200)"),
):
    """코인 최근 체결(틱) 데이터 조회 — 틱차트 표시용 (READ-ONLY).

    반환은 최신→과거 순 (프론트에서 시간축 정렬). 실패/미지원 시 빈 배열.
    """
    ex = _norm_exchange(exchange)
    sym = symbol.upper().replace("KRW-", "")

    if ex == "coinone":
        rows = await _fetch_coinone_trades(sym, count)
        return [
            TradeItem(time=r["time"], price=r["price"], volume=r["volume"], side=r["side"])
            for r in rows
        ]

    # 업비트 (기본)
    market_code = f"KRW-{sym}"
    raw = await _fetch_upbit_trades(market_code, count)
    result = []
    for t in raw:
        result.append(TradeItem(
            time=int(t.get("timestamp", 0) or 0),
            price=float(t.get("trade_price", 0) or 0),
            volume=float(t.get("trade_volume", 0) or 0),
            side="ask" if str(t.get("ask_bid", "")).upper() == "ASK" else "bid",
        ))
    return result


# ── 코인 백테스트 (인증 불필요, 테스트 호환) ──────────────────────────────────

import math as _math  # noqa: E402 (needed here for backtest sim)


class _BacktestIn(BaseModel):
    strategy_type: str = "dca"
    market: str = "KRW-BTC"
    settings: Dict[str, Any] = {}
    days: int = 30
    initial_krw: float = 1_000_000
    exchange: str = "upbit"


def _calc_rsi_bt(prices: List[float], period: int = 14) -> float:
    if len(prices) < period + 1:
        return 50.0
    deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]
    recent = deltas[-period:]
    gains = sum(d for d in recent if d > 0)
    losses = sum(-d for d in recent if d < 0) or 0.0001
    return 100 - (100 / (1 + gains / losses))


def _calc_ema_bt(data: List[float], period: int) -> List[float]:
    if not data:
        return []
    k = 2 / (period + 1)
    ema = [data[0]]
    for v in data[1:]:
        ema.append(v * k + ema[-1] * (1 - k))
    return ema


def _run_backtest_sim(strategy_type: str, candles: List[dict], initial_krw: float, settings: Dict) -> Dict:
    """내부 백테스트 시뮬레이터 — 테스트 호환 필드 반환"""
    cash = initial_krw
    coin_qty = 0.0
    trades: List[dict] = []
    equity: List[float] = []

    if strategy_type == "dca":
        skip = {"daily": 1, "weekly": 7, "monthly": 30}.get(settings.get("dca_interval", "daily"), 1)
        per_buy = float(settings.get("dca_amount_krw", 50000))
        for i, c in enumerate(candles):
            price = float(c.get("trade_price", c.get("close", 0)))
            if price <= 0:
                continue
            if i % skip == 0 and cash >= per_buy:
                qty = per_buy / price
                cash -= per_buy
                coin_qty += qty
                trades.append({"side": "buy", "price": price, "pnl": 0.0})
            equity.append(cash + coin_qty * price)

    elif strategy_type == "volatility_breakout":
        k = float(settings.get("vb_k_value", 0.5))
        ratio = float(settings.get("vb_invest_ratio", 0.3))
        tp = float(settings.get("vb_take_profit", 3.0))
        sl = float(settings.get("vb_stop_loss", 2.0))
        entry = 0.0
        for i, c in enumerate(candles):
            high = float(c.get("high_price", 0))
            low = float(c.get("low_price", 0))
            close = float(c.get("trade_price", c.get("close", 0)))
            ph = float(candles[i-1].get("high_price", high)) if i > 0 else high
            pl = float(candles[i-1].get("low_price", low)) if i > 0 else low
            pc = float(candles[i-1].get("trade_price", close)) if i > 0 else close
            if close <= 0:
                continue
            target = pc + (ph - pl) * k
            if coin_qty == 0 and high >= target and cash > 0:
                amt = cash * ratio
                coin_qty = amt / target
                cash -= amt
                entry = target
                trades.append({"side": "buy", "price": target, "pnl": 0.0})
            elif coin_qty > 0:
                pnl_pct = (close - entry) / entry * 100
                if pnl_pct >= tp or pnl_pct <= -sl or True:
                    pnl = (close - entry) * coin_qty
                    cash += coin_qty * close
                    trades.append({"side": "sell", "price": close, "pnl": pnl})
                    coin_qty = 0
                    entry = 0
            equity.append(cash + coin_qty * close)

    elif strategy_type == "momentum_coin":
        period = int(settings.get("coin_rsi_period", 14))
        oversold = float(settings.get("coin_rsi_oversold", 30))
        overbought = float(settings.get("coin_rsi_overbought", 70))
        macd_f = int(settings.get("coin_macd_fast", 12))
        macd_s = int(settings.get("coin_macd_slow", 26))
        macd_sig = int(settings.get("coin_macd_signal", 9))
        ratio = float(settings.get("coin_invest_ratio", 0.2))
        prices: List[float] = []
        entry = 0.0
        for c in candles:
            close = float(c.get("trade_price", c.get("close", 0)))
            if close <= 0:
                continue
            prices.append(close)
            if len(prices) < max(period + 1, macd_s + macd_sig):
                equity.append(cash + coin_qty * close)
                continue
            rsi = _calc_rsi_bt(prices, period)
            ema_f = _calc_ema_bt(prices, macd_f)
            ema_s = _calc_ema_bt(prices, macd_s)
            macd_line = [f - s for f, s in zip(ema_f, ema_s)]
            sig = _calc_ema_bt(macd_line, macd_sig)
            hist = macd_line[-1] - sig[-1] if sig else 0
            if coin_qty == 0 and rsi < oversold and hist > 0:
                amt = cash * ratio
                if amt >= 5000:
                    coin_qty = amt / close
                    cash -= amt
                    entry = close
                    trades.append({"side": "buy", "price": close, "pnl": 0.0})
            elif coin_qty > 0 and rsi > overbought and hist < 0:
                pnl = (close - entry) * coin_qty
                cash += coin_qty * close
                trades.append({"side": "sell", "price": close, "pnl": pnl})
                coin_qty = 0
                entry = 0
            equity.append(cash + coin_qty * close)

    elif strategy_type == "grid":
        gc = int(settings.get("grid_count", 10))
        interval_pct = float(settings.get("grid_interval_pct", 1.0))
        per_amt = float(settings.get("per_grid_amount_krw", 100000))
        # ★§178★ 가격을 못 읽으면 50,000,000 원을 가정하던 자리.
        #   그 값으로 짠 그리드에서 나온 수익률이 실제 백테스트 결과처럼 보인다.
        #   모르면 시뮬레이션하지 않는다.
        _raw_first = candles[0].get("trade_price", candles[0].get("close")) if candles else None
        try:
            first_price = float(_raw_first or 0)
        except (TypeError, ValueError):
            first_price = 0.0
        if first_price <= 0:
            # 함수 계약(총수익률·거래수 등)을 지키되 **아무 성과도 만들지 않는다.**
            #   available=False 로 화면이 "실행하지 못했다" 고 말할 수 있게 한다.
            logger.warning("[grid] 첫 캔들 가격을 읽지 못해 시뮬레이션을 건너뜁니다.")
            return {
                "strategy_type": strategy_type,
                "market": "",
                "total_return_pct": 0.0,
                "trade_count": 0,
                "win_rate": 0.0,
                "max_drawdown_pct": 0.0,
                "sharpe_ratio": 0.0,
                "initial_krw": initial_krw,
                "final_krw": round(initial_krw),
                "trades": [],
                "available": False,
                "reason": "시세 데이터를 읽지 못해 백테스트를 실행하지 않았습니다.",
            }
        upper = first_price * (1 + interval_pct * gc / 200)
        lower = first_price * (1 - interval_pct * gc / 200)
        step = (upper - lower) / gc if gc > 0 else 1
        levels = [lower + step * i for i in range(gc + 1)]
        grid_pos: Dict[int, float] = {}
        prev = first_price
        for c in candles:
            close = float(c.get("trade_price", c.get("close", 0)))
            low = float(c.get("low_price", close))
            high = float(c.get("high_price", close))
            if close <= 0:
                continue
            for idx, lv in enumerate(levels):
                if idx not in grid_pos and low <= lv < prev and cash >= per_amt:
                    q = per_amt / lv
                    cash -= per_amt
                    coin_qty += q
                    grid_pos[idx] = lv
                    trades.append({"side": "buy", "price": lv, "pnl": 0.0})
                elif idx in grid_pos and high >= lv * (1 + interval_pct / 100):
                    sell_p = lv * (1 + interval_pct / 100)
                    entry_p = grid_pos[idx]
                    q = per_amt / entry_p if entry_p > 0 else 0
                    if q > 0 and coin_qty >= q:
                        pnl = (sell_p - entry_p) * q
                        cash += q * sell_p
                        coin_qty -= q
                        del grid_pos[idx]
                        trades.append({"side": "sell", "price": sell_p, "pnl": pnl})
            prev = close
            equity.append(cash + coin_qty * close)

    else:
        raise ValueError(f"unknown strategy: {strategy_type}")

    final_krw = equity[-1] if equity else initial_krw

    # 통계 계산
    sells = [t for t in trades if t["side"] == "sell"]
    wins = [t for t in sells if t["pnl"] > 0]
    win_rate = len(wins) / len(sells) * 100 if sells else 0.0

    peak = initial_krw
    mdd = 0.0
    for v in equity:
        if v > peak:
            peak = v
        dd = (peak - v) / peak * 100 if peak > 0 else 0
        if dd > mdd:
            mdd = dd

    daily_rets: List[float] = []
    for i in range(1, len(equity)):
        if equity[i-1] > 0:
            daily_rets.append((equity[i] - equity[i-1]) / equity[i-1])
    avg_r = sum(daily_rets) / len(daily_rets) if daily_rets else 0
    std_r = _math.sqrt(sum((r - avg_r)**2 for r in daily_rets) / len(daily_rets)) if len(daily_rets) > 1 else 0.0001
    sharpe = (avg_r / std_r) * _math.sqrt(252) if std_r > 0 else 0

    total_return_pct = (final_krw - initial_krw) / initial_krw * 100 if initial_krw > 0 else 0

    return {
        "strategy_type": strategy_type,
        "market": "",  # filled by caller
        "total_return_pct": round(total_return_pct, 2),
        "trade_count": len(trades),
        "win_rate": round(win_rate, 1),
        "max_drawdown_pct": round(mdd, 2),
        "sharpe_ratio": round(sharpe, 2),
        "initial_krw": initial_krw,
        "final_krw": round(final_krw),
        "trades": trades[-50:],
    }


@router.post("/backtest/simple", summary="코인 전략 백테스트 (인증 불필요)")
async def backtest_crypto_strategy(req: _BacktestIn):
    """과거 캔들 기반 코인 전략 백테스트 — Grid/DCA/변동성돌파/모멘텀"""
    SUPPORTED = ("grid", "dca", "volatility_breakout", "momentum_coin")
    if req.strategy_type not in SUPPORTED:
        raise HTTPException(400, f"지원 전략: {SUPPORTED}")

    candles = await _fetch_upbit_candles(req.market, "1d", min(req.days, 200))
    if not candles:
        raise HTTPException(400, f"캔들 데이터 없음: {req.market}")

    # 최신 → 과거 순 데이터를 과거 → 최신으로 반전
    candles_sorted = list(reversed(candles))

    try:
        result = _run_backtest_sim(req.strategy_type, candles_sorted, req.initial_krw, req.settings)
    except Exception as e:
        raise HTTPException(400, f"백테스트 오류: {e}")

    result["market"] = req.market
    return result


# NOTE: 더 상세한 백테스트(인증 필요)는 crypto_backtest.py 라우터(/api/crypto/backtest/*)에서 제공.
