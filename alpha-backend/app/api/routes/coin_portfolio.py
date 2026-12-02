"""
coin_portfolio.py — 코인 포트폴리오 대시보드 API
==================================================
통합 잔고, PnL 집계, 전략 성과 요약, 거래 내역.
CoinStrategyManage 페이지 상단 대시보드 카드에 데이터를 제공한다.
"""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
import httpx
import logging

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User, Strategy
from app.models.exchange_credential import ExchangeCredential
from app.services.coin_strategy_engine import coin_strategy_manager
from app.services.credential_error_text import (
    credential_unreadable_message,
    safe_decrypt,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/crypto/portfolio", tags=["Crypto Portfolio"])


# ── Schemas ───────────────────────────────────────────────

class PortfolioSummary(BaseModel):
    total_balance_krw: float         # 총 평가금 (KRW 현금 + 코인 평가)
    total_invested_krw: float        # 총 투자금
    total_pnl_krw: float             # 총 수익금
    total_pnl_pct: float             # 총 수익률 %
    active_strategies: int           # 활성 전략 수
    total_strategies: int            # 전체 전략 수
    total_trades: int                # 총 거래 횟수
    best_strategy: Optional[str]     # 최고 수익 전략명
    best_strategy_pnl: float         # 최고 수익 금액
    worst_strategy: Optional[str]
    worst_strategy_pnl: float
    exchanges: List[Dict[str, Any]]  # 거래소별 잔고 요약


class CoinHolding(BaseModel):
    symbol: str
    name: str
    exchange: str
    amount: float
    avg_price: float
    current_price: float
    eval_krw: float
    pnl_krw: float
    pnl_pct: float


class HoldingsOut(BaseModel):
    """보유 코인 응답. ★빈 목록에는 사유가 따라붙는다(§178)★

    `/api/crypto/balance` 가 쓰는 계약과 같은 모양이다 — 목록 + `linked` + `reason`.
    빈 목록만 내보내면 화면에서 **정말 보유가 없는 것**과 구분되지 않는다.
    """
    holdings: List[CoinHolding]
    #: 거래소 API 키가 연결돼 있는가. False 면 `holdings` 는 실보유가 아니라 빈 상태다.
    linked: bool = True
    #: 빈 상태의 사유. 정상 조회면 None — 화면은 아무 문구도 붙이지 않는다.
    reason: Optional[str] = None


class StrategyPerformance(BaseModel):
    id: int
    name: str
    type: str
    exchange: str
    symbol: str
    status: str
    pnl: float
    trade_count: int
    win_rate: float
    started_at: Optional[str]
    running_hours: float


# ── 코인 메타 ─────────────────────────────────────────────

COIN_NAMES = {
    "BTC": "비트코인", "ETH": "이더리움", "XRP": "리플", "SOL": "솔라나",
    "DOGE": "도지코인", "ADA": "에이다", "AVAX": "아발란체", "DOT": "폴카닷",
    "MATIC": "폴리곤", "LINK": "체인링크", "TRX": "트론", "ATOM": "코스모스",
}


def _exchange_label(exchange: str) -> str:
    """거래소 표시 이름. ★표기를 새로 만들지 않는다★

    코인 잔고(`/api/crypto/balance`)가 쓰는 레지스트리 한 벌을 그대로 쓴다.
    모르는 코드는 코드 그대로 내보낸다(지어내지 않는다).
    """
    from app.api.routes.public_candles import _BROKER_LABEL
    return _BROKER_LABEL.get((exchange or "").lower(), exchange or "거래소")


def _get_cred(db: Session, user_id: int, exchange: str) -> Optional[ExchangeCredential]:
    """사용자의 거래소 API KEY 조회"""
    return db.query(ExchangeCredential).filter(
        ExchangeCredential.user_id == user_id,
        ExchangeCredential.exchange == exchange,
        ExchangeCredential.is_active == True,
    ).first()


async def _fetch_prices(symbols: List[str]) -> Dict[str, float]:
    """업비트에서 현재가 일괄 조회"""
    if not symbols:
        return {}
    markets = ",".join(f"KRW-{s}" for s in symbols)
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.get(f"https://api.upbit.com/v1/ticker?markets={markets}")
            if res.status_code == 200:
                return {
                    item["market"].replace("KRW-", ""): float(item.get("trade_price", 0))
                    for item in res.json()
                }
    except Exception:
        pass
    return {}


# ── 엔드포인트 ────────────────────────────────────────────

@router.get("/summary", response_model=PortfolioSummary, summary="코인 포트폴리오 요약")
async def get_portfolio_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """코인 시스템 트레이딩 대시보드 최상단 KPI 카드용"""

    strategies = db.query(Strategy).filter(
        Strategy.user_id == current_user.id,
        Strategy.strategy_type.in_(["COIN_GRID", "COIN_DCA", "COIN_VB", "COIN_MOMENTUM"]),
    ).all()

    total_pnl = 0.0
    total_trades = 0
    active_count = 0
    best = None
    worst = None
    exchange_set = set()

    for s in strategies:
        settings = s.settings or {}
        perf = s.performance or {}
        runtime = coin_strategy_manager.get_state(s.id)

        pnl = runtime.pnl if runtime else float(perf.get("pnl", settings.get("pnl", 0)))
        trades = runtime.trade_count if runtime else int(perf.get("trade_count", settings.get("trade_count", 0)))
        status = runtime.status if runtime else settings.get("status", "idle")

        total_pnl += pnl
        total_trades += trades
        if status == "running":
            active_count += 1
        exchange_set.add(settings.get("coinExchange", "upbit"))

        if best is None or pnl > (best.performance or {}).get("pnl", 0):
            best = s
        if worst is None or pnl < (worst.performance or {}).get("pnl", 0):
            worst = s

    # 거래소별 요약 (등록된 키 기반)
    creds = db.query(ExchangeCredential).filter(
        ExchangeCredential.user_id == current_user.id,
        ExchangeCredential.is_active == True,
    ).all()

    exchanges = []
    for c in creds:
        exchanges.append({
            "exchange": c.exchange,
            "has_key": True,
            "last_used": c.last_used_at.isoformat() if c.last_used_at else None,
        })

    best_settings = (best.settings or {}) if best else {}
    worst_settings = (worst.settings or {}) if worst else {}
    best_perf = (best.performance or {}) if best else {}
    worst_perf = (worst.performance or {}) if worst else {}

    return PortfolioSummary(
        total_balance_krw=0,  # 실잔고는 exchange-key 연동 시 계산
        total_invested_krw=0,
        total_pnl_krw=total_pnl,
        total_pnl_pct=0,
        active_strategies=active_count,
        total_strategies=len(strategies),
        total_trades=total_trades,
        best_strategy=best.name if best else None,
        best_strategy_pnl=float(best_perf.get("pnl", best_settings.get("pnl", 0))) if best else 0,
        worst_strategy=worst.name if worst else None,
        worst_strategy_pnl=float(worst_perf.get("pnl", worst_settings.get("pnl", 0))) if worst else 0,
        exchanges=exchanges,
    )


@router.get("/holdings", response_model=HoldingsOut, summary="보유 코인 목록 (실시간)")
async def get_holdings(
    exchange: str = Query("upbit"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """거래소 API KEY 기반 실제 잔고 + 현재가 실시간 조회"""

    cred = _get_cred(db, current_user.id, exchange)

    if not cred:
        # ★§178★ 여기는 예전에 코드에 박힌 상수(BTC 0.031개 · ETH 0.4개)를
        #   실보유인 것처럼 내보내던 자리다. 그 숫자는 조회된 적이 없다.
        #   같은 상황에서 코인 잔고(`/api/crypto/balance`)는 이미 사유를 말하고,
        #   주문(`POST /api/crypto/order`)은 "API KEY 미등록" 으로 거절한다.
        #   보유 목록도 **빈 목록 + 사유**로 맞춘다 — 없는 보유를 만들지 않는다.
        return HoldingsOut(
            holdings=[],
            linked=False,
            reason=(
                f"{_exchange_label(exchange)} API 키가 연결되어 있지 않아 "
                "보유 코인을 불러올 수 없습니다. PC 프로그램의 거래소 연결에서 "
                "API 키를 등록하면 표시됩니다."
            ),
        )

    # 실제 잔고 조회
    # ★저장된 키가 ⟪안 풀리는⟫ 경우도 위의 '키 없음' 과 같은 꼴로 낸다★
    #   예외를 그대로 터뜨리면 고객은 「서버에서 오류가 발생했습니다」만 읽고
    #   무엇을 해야 하는지 모른다. 없는 보유를 만들지 않고, 사유를 말한다.
    access_key = safe_decrypt(ExchangeCredential, cred.access_key_enc)
    secret_key = safe_decrypt(ExchangeCredential, cred.secret_key_enc)
    if access_key is None or secret_key is None:
        logger.error(
            "[CoinPortfolio] 저장된 거래소 자격증명 복호화 실패 — exchange=%s cred_id=%s",
            exchange, cred.id,
        )
        return HoldingsOut(
            holdings=[],
            linked=False,
            reason=credential_unreadable_message(_exchange_label(exchange)),
        )

    from app.adapters.crypto_factory import get_crypto_exchange
    from app.adapters.crypto_base import total_holding
    adapter = get_crypto_exchange(exchange)

    try:
        await adapter.connect(access_key, secret_key)
        balances = await adapter.get_balance()
        await adapter.disconnect()

        # 보유 코인 심볼 추출
        # 총 보유(가용+묶인)로 센다 — 업비트의 `balance` 는 '주문가능' 이라 매도 주문을
        # 걸어 둔 코인이 포트폴리오에서 통째로 빠졌다(`crypto_base.total_holding`).
        coin_balances = [b for b in balances if b.currency != "KRW" and total_holding(b) > 0]
        symbols = [b.currency for b in coin_balances]
        prices = await _fetch_prices(symbols)

        holdings = []
        for b in coin_balances:
            qty = total_holding(b)
            cp = prices.get(b.currency, b.avg_buy_price)
            eval_krw = qty * cp
            invested = qty * b.avg_buy_price
            pnl_krw = eval_krw - invested
            pnl_pct = (pnl_krw / invested * 100) if invested > 0 else 0

            holdings.append(CoinHolding(
                symbol=b.currency,
                name=COIN_NAMES.get(b.currency, b.currency),
                exchange=exchange,
                amount=qty,
                avg_price=b.avg_buy_price,
                current_price=cp,
                eval_krw=eval_krw,
                pnl_krw=pnl_krw,
                pnl_pct=round(pnl_pct, 2),
            ))

        return HoldingsOut(holdings=holdings, linked=True)

    except Exception as e:
        # 조회 실패도 빈 목록으로 삼키면 '보유 없음' 과 구분되지 않는다.
        logger.error(f"[Portfolio] holdings 조회 실패: {e}")
        return HoldingsOut(
            holdings=[],
            linked=True,
            reason=(
                f"{_exchange_label(exchange)} 보유 코인을 불러오지 못했습니다. "
                "잠시 후 다시 시도해 주세요."
            ),
        )


@router.get("/performance", response_model=List[StrategyPerformance], summary="전략 성과 상세")
async def get_strategy_performance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략별 PnL, 승률, 가동시간 상세"""

    strategies = db.query(Strategy).filter(
        Strategy.user_id == current_user.id,
        Strategy.strategy_type.in_(["COIN_GRID", "COIN_DCA", "COIN_VB", "COIN_MOMENTUM"]),
    ).order_by(Strategy.id.desc()).all()

    now = datetime.now(timezone.utc)
    result = []

    type_map = {
        "COIN_GRID": "grid", "COIN_DCA": "dca",
        "COIN_VB": "volatility_breakout", "COIN_MOMENTUM": "momentum_coin",
    }

    for s in strategies:
        settings = s.settings or {}
        perf = s.performance or {}
        runtime = coin_strategy_manager.get_state(s.id)

        pnl = runtime.pnl if runtime else float(perf.get("pnl", settings.get("pnl", 0)))
        trades = runtime.trade_count if runtime else int(perf.get("trade_count", settings.get("trade_count", 0)))
        status = runtime.status if runtime else settings.get("status", "idle")
        win_rate = float(perf.get("win_rate", 0))

        started_str = settings.get("started_at")
        running_hours = 0.0
        if started_str and status == "running":
            try:
                started = datetime.fromisoformat(started_str.replace("Z", "+00:00"))
                running_hours = (now - started).total_seconds() / 3600
            except Exception:
                pass

        result.append(StrategyPerformance(
            id=s.id,
            name=s.name,
            type=type_map.get(s.strategy_type, s.strategy_type),
            exchange=settings.get("coinExchange", "upbit"),
            symbol=settings.get("coinMarket", "KRW-BTC").replace("KRW-", ""),
            status=status,
            pnl=pnl,
            trade_count=trades,
            win_rate=win_rate,
            started_at=started_str,
            running_hours=round(running_hours, 1),
        ))

    return result
