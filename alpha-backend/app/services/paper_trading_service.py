"""회원 내장 모의투자 — 계좌 로드/저장 + 주문 처리.

증권사 계정·API 키·모의투자 신청 없이 프로그램 안에서 매매한다.
체결은 `app/engine/paper_fill.py`(실호가 소진), 시세는
`app/services/paper_market.py`(실데이터 전용)가 담당하고, 이 모듈은 그 둘을
회원 계좌(`PaperAccountState`)에 붙인다.

★AI 자동 모의투자(`app/ai/autoresearch/paper_trading.py`)와 별개다.★
  그쪽은 시스템이 전략을 검증하려고 스스로 돌리는 루프, 이쪽은 **회원이 직접
  주문을 넣는** 체험 계좌다. 둘 다 그대로 유지된다.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Dict, List, Optional

from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.services import market_hours

from app.engine.paper_account import DEFAULT_SEED_CASH, PaperAccount

from app.engine.paper_fill import no_tick, round_to_tick
from app.models.paper_account import PaperAccountState

logger = logging.getLogger(__name__)

#: 달러 계좌 시드. 원화 시드(1천만원)와 같은 체감이 되도록 환율 대략 1,400원 기준.
#: 원화 시드를 그대로 쓰면 1천만 달러가 되어 연습이 되지 않는다.
USD_SEED_CASH = 7_000.0


# ── 자산군 설정 ───────────────────────────────────────────────────────────
#
# 같은 체결 엔진을 쓰되, **비용·호가단위·시세 출처만** 자산군별로 다르다.
# 코인에 주식 기본값(증권거래세 0.15%, KRX 호가단위)을 그대로 쓰면 손익이
# 크게 틀어지고, 사용자가 넣은 주문가가 임의로 반올림된다.

MARKETS = {
    "kr_stock": {
        "label": "국내주식",
        "commission_rate": 0.00015,   # 위탁수수료 0.015%
        "sell_tax_rate": 0.0015,      # 증권거래세(농특세 포함) 0.15%
        "tick_rule": round_to_tick,   # KRX 호가단위
        "seed_cash": DEFAULT_SEED_CASH,
        "integer_qty": True,          # 주식은 1주 단위
        "min_order_amount": 0.0,      # 국내주식은 최소 주문금액 규정이 없다
        "amount_decimals": 0,         # 원화는 1원 단위
    },
    "crypto": {
        "label": "코인(원화마켓)",
        "commission_rate": 0.0005,    # 업비트 원화마켓 0.05%
        "sell_tax_rate": 0.0,         # ★코인에는 증권거래세가 없다★
        "tick_rule": no_tick,         # 거래소마다 달라 임의 반올림하지 않는다
        "seed_cash": DEFAULT_SEED_CASH,
        "integer_qty": False,         # 0.001 BTC 같은 소수 수량 허용
        # 업비트 원화마켓 최소 주문금액. 이게 없으면 10원으로 0.0000001 BTC 를
        # 사는 비현실적인 주문이 체결돼 연습이 되지 않는다.
        "min_order_amount": 5_000.0,
        "amount_decimals": 0,         # 원화는 1원 단위
    },
    # ── 아래 3자산군은 통화가 USD 다 ──────────────────────────────────────
    # 계좌는 (user_id, market) 로 분리 저장되므로 원화 계좌와 섞이지 않는다.
    # 시드도 원화 1천만원이 아니라 달러 기준으로 따로 준다 — 1천만 달러를 주면
    # 연습이 되지 않는다.
    "us_stock": {
        "label": "해외주식(미국)",
        # 국내 증권사 해외주식 온라인 위탁수수료 통상 0.25% 수준.
        "commission_rate": 0.0025,
        "sell_tax_rate": 0.0,         # 미국 주식에는 증권거래세가 없다(SEC fee 는 무시 가능 수준)
        "tick_rule": no_tick,         # 미국은 0.01달러 단위 — 임의 반올림하지 않는다
        "seed_cash": USD_SEED_CASH,
        "integer_qty": True,          # 소수점 매매는 증권사별로 달라 1주 단위로 통일
        "min_order_amount": 0.0,
        "currency": "USD",
        "amount_decimals": 2,   # 달러는 센트까지 — 0 이면 $0.35 수수료가 사라진다
    },
    "spot": {
        "label": "글로벌 코인 현물",
        "commission_rate": 0.001,     # 바이낸스 현물 taker 0.1%
        "sell_tax_rate": 0.0,
        "tick_rule": no_tick,
        "seed_cash": USD_SEED_CASH,
        "integer_qty": False,
        "min_order_amount": 10.0,     # 바이낸스 최소 주문 10 USDT
        "currency": "USD",
        "amount_decimals": 2,   # 달러는 센트까지 — 0 이면 $0.35 수수료가 사라진다
    },
    "futures": {
        "label": "글로벌 코인 선물",
        "commission_rate": 0.0005,    # 바이낸스 USDT-M taker 0.05%
        "sell_tax_rate": 0.0,
        "tick_rule": no_tick,
        "seed_cash": USD_SEED_CASH,
        "integer_qty": False,
        "min_order_amount": 5.0,      # 바이낸스 선물 최소 주문 5 USDT
        "currency": "USD",
        "amount_decimals": 2,   # 달러는 센트까지 — 0 이면 $0.35 수수료가 사라진다
        # ★레버리지★ 명목금액의 1/L 만 증거금으로 묶이고 손익은 명목 기준으로 커진다.
        # 기본 3배 — 체험 계좌에서 10배로 시작하면 대부분 첫날 청산된다.
        "leverage": 3.0,
        #: 유지증거금률. 바이낸스 BTC 무기한 최저 구간이 0.4% 수준.
        "maintenance_margin_rate": 0.004,
        # ★숏(공매도) 지원★ 보유 없이 매도하면 숏 포지션이 열린다. 선물의 절반은
        # 숏이라 이게 없으면 하락장 연습이 아예 안 된다.
        "short_supported": True,
    },
}

DEFAULT_MARKET = "kr_stock"

#: 통화 표기 기본값. 위 설정에 currency 가 없으면 원화로 본다.
DEFAULT_CURRENCY = "KRW"


def market_config(market: str) -> dict:
    """자산군 설정. 모르는 값이면 국내주식으로 떨어뜨리지 않고 예외를 낸다 —
    조용히 다른 수수료·세금으로 계산되면 손익이 거짓이 된다."""
    cfg = MARKETS.get(market)
    if cfg is None:
        raise ValueError(f"지원하지 않는 자산군: {market!r}")
    return cfg


# ── 계좌 로드/저장 ────────────────────────────────────────────────────────

def _select_row(db: Session, user_id: int, market: str):
    return (
        db.query(PaperAccountState)
        .filter(PaperAccountState.user_id == user_id, PaperAccountState.market == market)
        .first()
    )


def _row(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> PaperAccountState:
    """계좌 행 get-or-create — **경합에 안전하게**(2026-10-28 운영 멎음 사고).

    ★무엇이 있었나★ 새 고객이 모의투자 화면을 처음 열면 PC 가 `/portfolio`·`/performance`·
    `/trades`·`/markets` 를 **동시에** 부른다. 넷 다 이 함수에 와서 같은 (user_id, market)
    행을 INSERT 했다 — 두 번째부터는 첫 트랜잭션이 끝날 때까지 유니크 인덱스 잠금을
    기다린다. 그중 하나(`/portfolio`, async 라우트)는 **이벤트 루프 스레드**에서 기다렸고,
    첫 트랜잭션을 쥔 요청은 루프가 돌아야 끝난다 → 교착 → 서버 전체 무응답.
    고침: 잠금 대기/유니크 위반이 나면 롤백하고 **다시 읽는다**(남이 만든 행을 쓴다).
    """
    row = _select_row(db, user_id, market)
    if row is not None:
        return row
    row = PaperAccountState(user_id=user_id, market=market, state={})
    db.add(row)
    try:
        db.flush()
    except (IntegrityError, OperationalError) as exc:
        # 동시 생성 경합(유니크 위반) 또는 lock_timeout — 내 삽입을 버리고 남의 행을 읽는다.
        logger.warning("[paper] 계좌 행 생성 경합 user=%s market=%s: %s — 다시 읽는다",
                       user_id, market, type(exc).__name__)
        db.rollback()
        row = _select_row(db, user_id, market)
        if row is None:
            raise
    return row


async def _load_async(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> PaperAccount:
    """async 경로용 — DB 작업을 **루프 밖 스레드**에서 한다. 루프 스레드가 DB 잠금을 기다리면
    서버 전체가 멎는다(2026-10-28). 같은 Session 을 순차로만 쓴다(동시 접근 없음)."""
    return await asyncio.to_thread(load_account, db, user_id, market)


async def _save_async(db: Session, user_id: int, account: PaperAccount,
                      market: str = DEFAULT_MARKET) -> None:
    await asyncio.to_thread(save_account, db, user_id, account, market)


def load_account(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> PaperAccount:
    """계좌 복원 + **자산군 규칙 적용**.

    수수료·세금·호가단위·수량 단위는 계좌 데이터가 아니라 자산군 설정에서 온다.
    (DB 에 굳혀두면 요율을 고칠 때 기존 계좌만 옛 값으로 계산되는 사고가 난다.)
    """
    cfg = market_config(market)
    row = _row(db, user_id, market)
    acc = PaperAccount.from_dict(row.state)

    # ★새 계좌는 자산군 시드로 연다★ from_dict 는 상태가 비면 기본값(원화 1천만)을
    # 쓴다. 그대로 두면 **달러 계좌가 1천만 달러**로 열린다 — 연습이 되지 않고,
    # 화면의 수익률도 의미를 잃는다. 설정에 seed_cash 를 둔 이유가 이것이다.
    if not row.state:
        seed = float(cfg["seed_cash"])
        acc.cash = seed
        acc.seed_cash = seed

    # 통화는 거부 사유 문구의 단위에 쓴다 — 없으면 달러 계좌가 '원' 으로 안내된다.
    acc.currency = cfg.get("currency", DEFAULT_CURRENCY)
    acc.commission_rate = cfg["commission_rate"]
    acc.sell_tax_rate = cfg["sell_tax_rate"]
    acc.tick_rule = cfg["tick_rule"]
    acc.integer_qty = cfg["integer_qty"]
    acc.min_order_amount = cfg["min_order_amount"]
    acc.amount_decimals = int(cfg.get("amount_decimals", 0))
    acc.leverage = float(cfg.get("leverage", 1.0))
    acc.maintenance_margin_rate = float(cfg.get("maintenance_margin_rate", 0.0))
    acc.short_supported = bool(cfg.get("short_supported", False))
    return acc


def save_account(
    db: Session, user_id: int, account: PaperAccount, market: str = DEFAULT_MARKET
) -> None:
    row = _row(db, user_id, market)
    row.state = account.to_dict()
    db.commit()


def reset_account(
    db: Session, user_id: int, seed_cash: float = DEFAULT_SEED_CASH,
    market: str = DEFAULT_MARKET,
) -> PaperAccount:
    """계좌 초기화 — 예수금만 남기고 보유·내역을 비운다."""
    acc = PaperAccount(cash=seed_cash, seed_cash=seed_cash)
    save_account(db, user_id, acc, market)
    return acc


# ── 시세 ──────────────────────────────────────────────────────────────────

async def snapshot(code: str, orderbook: Optional[dict] = None,
                   market: str = DEFAULT_MARKET):
    """실시장 스냅샷. 동기 조회는 블로킹이므로 스레드로 뺀다.

    · kr_stock — KIS 실시간 캐시 → FDR 일봉 (`paper_market`)
    · crypto   — 업비트 공개 REST (`paper_market_crypto`, 실호가 포함)
    · us_stock — Yahoo 공개 차트 (`paper_market_global`, 호가 없음·지연 가능)
    · spot     — 거래소 공개 API, 현물 (`paper_market_global`, 실호가 포함)
    · futures  — 거래소 공개 API, 선물 (`paper_market_global`, 실호가 포함)

    셋 다 **키가 필요 없는 공개 데이터**로 조달한다 — 체험 고객은 증권사 계좌도
    거래소 키도 없기 때문이다.

    실패 시 ``None`` — 호출부는 체결을 만들지 않는다(§178).
    """
    if market == "crypto":
        from app.services.paper_market_crypto import get_crypto_snapshot

        return await asyncio.to_thread(get_crypto_snapshot, code)

    if market in ("us_stock", "spot", "futures"):
        from app.services.paper_market_global import get_global_snapshot

        # 이쪽은 원래 async 라 to_thread 로 감싸지 않는다.
        return await get_global_snapshot(code, market)

    from app.services.paper_market import get_snapshot

    return await asyncio.to_thread(get_snapshot, code, orderbook)


async def price_map(codes, market: str = DEFAULT_MARKET) -> Dict[str, float]:
    """보유 종목 현재가 — **조회된 것만** 담는다(없는 건 평가에서 제외)."""
    codes = list(codes)
    if not codes:
        return {}
    snaps = await asyncio.gather(*[snapshot(c, market=market) for c in codes])
    return {c: s.last_price for c, s in zip(codes, snaps) if s and s.last_price > 0}


# ── 주문 ──────────────────────────────────────────────────────────────────

async def place_order(
    db: Session,
    user_id: int,
    code: str,
    side: str,
    qty: float,
    order_type: str = "지정가",
    limit_price: Optional[float] = None,
    market: str = DEFAULT_MARKET,
) -> dict:
    """모의 주문 한 건. 실시세가 없으면 체결하지 않고 사유를 돌려준다(§178).

    ★거래시간을 지킨다★ 장이 닫혀 있으면 시장가는 거부하고, 지정가는 예약주문으로
    걸어둔다 — 실제 증권사와 같은 두 갈래다. 이게 없을 때는 새벽에도 전일 종가로
    시장가가 체결되고 성공으로 보고됐다.
    """
    sess = market_hours.session(market)
    acc = await _load_async(db, user_id, market)

    if not sess.is_open and order_type != "지정가":
        return {
            "ok": False,
            "status": "rejected",
            "code": code,
            "side": side,
            "requested_qty": qty,
            "filled_qty": 0,
            "avg_price": 0.0,
            "reason": (f"{sess.label} — 시장가 주문은 장중에만 받습니다. "
                       f"지정가로 넣으면 예약주문으로 접수됩니다."),
            "market_session": sess.as_dict(),
        }

    snap = await snapshot(code, market=market)
    result = acc.place_order(
        code=code, side=side, qty=qty, snapshot=snap,
        order_type=order_type, limit_price=limit_price,
        # 회원이 직접 넣는 주문만 대기 등록을 허용한다 — 지정가로 걸어두고
        # 기다리는 것이 실전의 절반이다. 어댑터 경로(MockBroker)는 즉시 확정 계약.
        allow_resting=True,
        defer_fill=not sess.is_open,
        # 예약은 '지금 속한 거래일' 에만 유효하다 — 실전 지정가와 같게.
        valid_date=market_hours.trading_date(market),
    )
    result["market_session"] = sess.as_dict()
    # 계좌가 실제로 바뀐 경우에만 저장한다(미체결·거절은 상태 변화 없음).
    if result.get("ok"):
        await _save_async(db, user_id, acc, market)
    return result


def expire_pending(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> list:
    """유효 거래일이 지난 예약주문을 취소하고 예수금을 돌려준다.

    ★장이 닫혀 있어도 돌아야 한다★ 국내주식 지정가는 15:30 마감과 동시에
    취소되는 것이 실전이다. `match_pending` 은 장외에 조기 반환하므로 여기에
    둘 수 없다. 조회 시점과 주기 루프 양쪽에서 부른다.
    """
    acc = load_account(db, user_id, market)
    if not acc.pending_orders:
        return []
    expired = acc.expire_orders(market_hours.trading_date(market))
    if expired:
        save_account(db, user_id, acc, market)
        logger.info("[paper] user=%s market=%s 예약주문 %d건 유효기간 만료",
                    user_id, market, len(expired))
    return expired


async def match_pending(db: Session, user_id: int, market: str = DEFAULT_MARKET,
                        snaps: Optional[Dict[str, object]] = None) -> list:
    """대기 지정가 주문을 현재 시세에 대고 체결 시도.

    전용 스케줄러를 두지 않고 **조회 시점에 처리**한다. 사용자가 화면을 열 때마다
    돌아가므로 별도 인프라 없이 동작하고, 시세를 못 가져온 종목은 건드리지 않아
    안전하다(§178). 체결이 일어난 경우에만 저장한다.
    """
    # ★장이 닫혀 있으면 체결시키지 않는다★ 전일 종가는 지정가에 이미 닿아 있는
    #   경우가 많아, 이 게이트가 없으면 예약주문이 접수 직후 어제 가격으로 체결된다.
    if not market_hours.is_open(market):
        return []
    acc = await _load_async(db, user_id, market)
    if not acc.pending_orders:
        return []
    codes = {o["code"] for o in acc.pending_orders}
    # ★같은 종목을 회원 수만큼 조회하지 않는다★ 예약주문 루프는 매 분 돌면서
    #   계좌를 하나씩 처리한다. 100명이 삼성전자에 예약을 걸어두면 같은 시세를
    #   분당 100번 가져오게 된다. 루프가 미리 받아 둔 것이 있으면 그걸 쓴다.
    if snaps is not None:
        by_code = {c: snaps.get(c) for c in codes}
    else:
        got = await asyncio.gather(*[snapshot(c, market=market) for c in codes])
        by_code = dict(zip(codes, got))
    filled = acc.match_pending(by_code)
    # ★체결이 없어도 저장해야 할 때가 있다★ 가격은 닿았는데 돈이 모자라 못 채운
    #   주문에는 보류 사유가 적힌다. 여기서 저장을 건너뛰면 호출부가 계좌를 다시
    #   읽는 순간 그 사유가 사라져, 고객은 여전히 이유 없는 미체결만 본다.
    if filled or acc.pending_changed:
        await _save_async(db, user_id, acc, market)
    return filled


async def check_liquidations(db: Session, user_id: int,
                             market: str = DEFAULT_MARKET) -> list:
    """청산가에 닿은 레버리지 포지션을 닫는다 — 조회 시점 처리(match_pending 과 동일 방식).

    전용 스케줄러를 두지 않는 이유도 같다: 사용자가 화면을 열 때마다 돌아가므로
    별도 인프라 없이 동작하고, 시세를 못 가져온 종목은 건드리지 않아 안전하다.

    ★한계를 분명히 한다★ 화면을 열지 않는 동안에는 청산이 판정되지 않는다. 실거래는
    거래소가 실시간으로 청산하지만 여기는 조회 시점이다. 그 사이 가격이 청산가를
    지나쳤다가 돌아오면 청산되지 않는다 — 모의투자가 실전보다 관대한 지점이다.
    """
    acc = await _load_async(db, user_id, market)
    leveraged = [c for c, h in acc.holdings.items() if h.leverage > 1.0]
    if not leveraged:
        return []
    prices = await price_map(leveraged, market=market)
    done = acc.check_liquidations(prices)
    if done:
        await _save_async(db, user_id, acc, market)
        logger.info("[paper] user=%s market=%s 강제청산 %d건", user_id, market, len(done))
    return done


async def get_portfolio(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> dict:
    """잔고·보유·평가. 현재가를 못 가져온 종목은 평가를 비우고 알린다.

    조회 전에 대기 주문 체결을 먼저 시도한다 — 지정가에 도달했는데 화면에는
    미체결로 남아 있으면 사용자가 실제 매매를 연습할 수 없다.
    """
    # 전략매매(Phase 1, 2026-11) — 등록된 전략이 있으면 먼저 평가해 다음 주문까지
    # 낸다. 전용 스케줄러가 없는 이 모듈의 "조회 시점에 처리" 패턴을 그대로 따른다
    # (바로 아래 만료 체결·대기 체결·강제청산과 같은 자리). 지연 import —
    # paper_strategy_engine 이 이 모듈을 `svc` 로 다시 import 하므로 모듈 최상단에
    # 두면 순환 import 가 된다.
    from app.engine.paper_strategy_engine import evaluate_for_portfolio

    await evaluate_for_portfolio(db, user_id, market)

    # ★만료를 먼저★ 유효기간이 지난 주문을 체결시키면 어제 주문이 오늘 시세에
    #   체결된다. 잡아둔 예수금도 여기서 풀려야 잔고가 맞다.
    expired = expire_pending(db, user_id, market)
    newly_filled = await match_pending(db, user_id, market)
    acc = await _load_async(db, user_id, market)
    prices = await price_map(acc.holdings.keys(), market=market)
    v = acc.valuation(prices)
    v["trades_count"] = len(acc.trades)
    # 방금 체결된 대기 주문이 있으면 화면이 알려줄 수 있게 실어 보낸다.
    v["newly_filled"] = newly_filled
    # 장 상태 — 화면이 "장 마감" 과 "예약주문만 가능" 을 안내할 수 있게 함께 보낸다.
    v["market_session"] = market_hours.session(market).as_dict()
    # 조용히 사라지면 고객은 주문이 왜 없어졌는지 모른다 — 만료도 알린다.
    if expired:
        v["expired_orders"] = expired
    # 총자산 시계열 기록 — 별도 스케줄러가 없으므로 조회 시점에 남긴다.
    acc.record_equity(v)
    await _save_async(db, user_id, acc, market)
    return v


async def get_performance(db: Session, user_id: int, market: str = DEFAULT_MARKET) -> dict:
    """성과 통계 + 총자산 시계열.

    ★청산된 매도만 승률에 넣는다★ — 보유 중인 종목의 평가손익은 확정이 아니다.
    표본이 적으면 `reliable: false` 로 알려 화면이 단정하지 않게 한다.
    """
    acc = await _load_async(db, user_id, market)
    perf = acc.performance()
    perf["equity_curve"] = acc.equity_curve
    perf["seed_cash"] = acc.seed_cash
    return perf


async def get_all_markets_summary(db: Session, user_id: int) -> dict:
    """5자산군 계좌를 한 번에 요약 — 어디서 잘하고 있는지 나란히 본다.

    ★왜 필요한가★ 자산군별로 계좌가 분리돼 있어 화면을 하나씩 옮겨다녀야
    비교가 된다. 5개를 다 열어 놓고 "어디서 잘하는지" 볼 방법이 없으면
    고객은 자기 강점을 모른 채 연습하게 된다.

    ★금액이 아니라 %로 비교한다★ 원화 1천만 계좌의 +10만원과 달러 7천 계좌의
    +100달러 중 어느 쪽이 나은지 금액으로는 알 수 없다.

    ★손대지 않은 자산군은 'started: false' 로 구분한다★ 거래가 없는 계좌를
    "수익률 0%" 로 섞으면 평균이 왜곡되고, 안 해본 것과 본전인 것이 같아 보인다.
    """
    out = []
    for market, cfg in MARKETS.items():
        acc = await _load_async(db, user_id, market)
        perf = acc.performance()
        started = bool(acc.trades) or bool(acc.holdings)

        # 평가는 보유가 있을 때만 — 없는데 시세를 부르면 느리기만 하다.
        total_asset = acc.cash
        partial = False
        if acc.holdings:
            prices = await price_map(acc.holdings.keys(), market=market)
            v = acc.valuation(prices)
            total_asset = v["total_asset"]
            partial = v["partial"]

        total_rate = (
            round((total_asset - acc.seed_cash) / acc.seed_cash * 100.0, 2)
            if acc.seed_cash else None
        )
        out.append({
            "market": market,
            "label": cfg["label"],
            "currency": cfg.get("currency", DEFAULT_CURRENCY),
            "leveraged": float(cfg.get("leverage", 1.0)) > 1.0,
            "started": started,
            "seed_cash": round(acc.seed_cash, 2),
            "total_asset": round(total_asset, 2),
            #: 시드 대비 총자산 변화율 — 자산군끼리 비교 가능한 유일한 지표.
            "total_return_pct": total_rate,
            "realized_pnl": perf["realized_pnl"],
            "closed_trades": perf["closed_trades"],
            "win_rate": perf["win_rate"],
            "days_active": perf["days_active"],
            "reliable": perf["reliable"],
            #: 평가 못 한 종목이 있으면 총자산을 단정하지 않는다.
            "partial": partial,
        })

    traded = [r for r in out if r["started"]]
    return {
        "markets": out,
        "started_count": len(traded),
        #: 표본이 충분한 자산군만 '비교할 만하다'. 나머지는 참고용이다.
        "comparable": [r["market"] for r in traded if r["reliable"]],
        "notice": (
            "거래가 없는 자산군은 started=false 입니다 — 수익률 0%와 구분해 보세요."
            if len(traded) < len(out) else ""
        ),
    }


def cancel_order(db: Session, user_id: int, order_no: str, market: str = DEFAULT_MARKET) -> dict:
    acc = load_account(db, user_id, market)
    out = acc.cancel_pending(order_no)
    if out["ok"]:
        save_account(db, user_id, acc, market)
    return out


def get_trades(db: Session, user_id: int, limit: int = 100, market: str = DEFAULT_MARKET) -> List[dict]:
    acc = load_account(db, user_id, market)
    return list(reversed(acc.trades[-limit:]))


# ── 보유종목 심볼(조건검색 스캔 대상용) ────────────────────────────────────

def get_holdings_symbols(db: Session, user_id: int) -> dict:
    """모의투자 5자산군에서 **지금 들고 있는 종목코드**만 읽어 돌려준다.

    ★조회 전용이다 — 계좌를 만들지도, 주문을 체결시키지도 않는다.★
      · `load_account`/`_row` 를 쓰지 않는다. 그 둘은 행이 없으면 **INSERT 한다** —
        조건검색 화면을 한 번 여는 것만으로 만져본 적 없는 자산군 계좌 5개가
        생기고, 그러면 '손대지 않은 자산군'(summary 의 started=false)이 거짓이 된다.
      · `get_portfolio` 도 쓰면 안 된다. 그쪽은 조회하면서 만료 주문을 정리하고
        대기 주문을 체결시킨 뒤 `newly_filled` 를 돌려주는데, 그것을 화면에
        띄우는 곳은 모의투자 화면뿐이다. 조건검색이 같은 함수를 부르면 **체결
        알림을 삼켜** 고객이 자기 지정가 주문 체결을 영영 모르게 된다.

    수량이 **0 이 아닌** 것만 보유다 — 음수는 숏 포지션이라 그대로 보유다.

    §178: 조건검색 일봉 소스가 없는 종목(글로벌 현물·선물)은 빼지 않고
    `unsupported` 에 사유와 함께 담는다. 조용히 빼면 고객은 자기 포지션이
    '훑었는데 안 걸린 것'인지 '아예 안 훑힌 것'인지 구분할 수 없다.
    """
    from app.ai.condition_engine import classify_symbol

    rows = (
        db.query(PaperAccountState)
        .filter(PaperAccountState.user_id == user_id)
        .all()
    )
    by_market = {r.market: (r.state or {}) for r in rows}

    symbols: List[dict] = []
    unsupported: List[dict] = []
    seen: set = set()
    for market, cfg in MARKETS.items():
        state = by_market.get(market) or {}
        holdings = state.get("holdings") or {}
        if not isinstance(holdings, dict):
            continue
        for code, h in holdings.items():
            try:
                qty = float((h or {}).get("qty") or 0)
            except (TypeError, ValueError):
                continue
            if qty == 0:
                continue
            code = str(code).strip()
            if not code:
                continue
            entry = {
                "code": code,
                "market": market,
                "label": cfg["label"],
                "qty": qty,
                #: 음수 수량은 숏이다. 화면이 '매도 포지션'으로 표시해야
                #: 고객이 청산 방향을 반대로 잡지 않는다.
                "short": qty < 0,
            }
            if classify_symbol(code) is None:
                unsupported.append({
                    **entry,
                    "reason": (
                        "조건검색 일봉 소스가 없는 자산군입니다 "
                        "(국내·해외주식과 업비트 원화마켓만 훑을 수 있습니다)"
                    ),
                })
                continue
            # 스캔 대상은 코드 기준으로 중복을 없앤다 — 엔진도 코드로 중복을
            # 거르므로, 여기서 두 번 실어 보내면 요청 수만 부풀고 결과는 같다.
            key = code.upper()
            if key in seen:
                continue
            seen.add(key)
            symbols.append(entry)

    return {
        "symbols": symbols,
        "unsupported": unsupported,
        "scannable": len(symbols),
        "total": len(symbols) + len(unsupported),
    }
