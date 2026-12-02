"""실전 모의투자 (Paper Trading) — 챔피언 전략을 실시간 데이터에 적용.

가상 포트폴리오 + 실 시세(FDR/ccxt) 로 체결 시뮬. 실 브로커 호출 ✗ — 100% 안전.
법적 합법: 사용자에게 결과만 정보 제공, 실제 매매는 ScheduledStrategy 통해서만.

JSON 파일 영속화:
  /tmp/alpha_paper/{asset_class}_portfolio.json
  /tmp/alpha_paper/{asset_class}_trades.jsonl
"""
from __future__ import annotations

import json
import logging
import os
import time
import uuid
from dataclasses import dataclass, asdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional

import pandas as pd

from app.ai.autoresearch import strategy_template as _st
from app.ai.autoresearch.strategy_template import Strategy
from app.ai.autoresearch.data_source import load_universe, default_universe
from app.monitoring.prometheus_metrics import (
    PAPER_TICKS_TOTAL, PAPER_TRADES_TOTAL, PAPER_EQUITY, PAPER_PNL_PCT,
)

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))
PAPER_DIR = Path(os.getenv("PAPER_TRADING_DIR", "/tmp/alpha_paper"))
PAPER_DIR.mkdir(parents=True, exist_ok=True)

INITIAL_CAPITAL = 10_000_000.0    # 1000만원 가상 시드 자본
FEE_TAKER = 0.0005                # Crypto 기본 (binance taker 5bps)
FEE_SLIPPAGE = 0.0001


def _get_fee_for_asset(asset_class: str) -> float:
    """자산군 + venue 따라 동적 수수료 결정.

    KOSPI 의 경우 PAPER_VENUE 환경변수로 KRX (2.5bps) / NXT (1.7bps) / auto (2.0bps).
    Crypto 는 binance taker 5bps.
    """
    if asset_class != "kospi":
        return FEE_TAKER
    try:
        from app.core.venues import get_venue
        venue_id = os.getenv("PAPER_VENUE", "krx")
        return get_venue(venue_id).fee_taker_bps / 10_000   # bps → ratio
    except Exception:
        return 0.00025   # KRX 기본 fallback


# ──────────────────────────────────────────────────────────────────
# 데이터 모델 — 파일 영속화 형식
# ──────────────────────────────────────────────────────────────────
@dataclass
class PaperPosition:
    symbol: str
    notional: float       # 양수=롱, 음수=숏, 0=청산
    entry_price: float
    entry_time: int       # epoch
    peak_price: float     # 트레일링 스톱용
    last_price: float


@dataclass
class PaperPortfolio:
    asset_class: str
    cash: float
    positions: dict[str, PaperPosition]
    initial_capital: float
    started_at: int
    last_tick_at: int
    bar_count: int        # 누적 처리한 바 수 (strategy state)

    def to_dict(self) -> dict:
        return {
            "asset_class": self.asset_class,
            "cash": self.cash,
            "initial_capital": self.initial_capital,
            "started_at": self.started_at,
            "last_tick_at": self.last_tick_at,
            "bar_count": self.bar_count,
            "positions": {k: asdict(v) for k, v in self.positions.items()},
        }

    @classmethod
    def from_dict(cls, d: dict) -> "PaperPortfolio":
        return cls(
            asset_class=d["asset_class"],
            cash=d["cash"],
            initial_capital=d.get("initial_capital", INITIAL_CAPITAL),
            started_at=d["started_at"],
            last_tick_at=d["last_tick_at"],
            bar_count=d.get("bar_count", 0),
            positions={k: PaperPosition(**v) for k, v in d.get("positions", {}).items()},
        )

    def equity(self) -> float:
        return self.cash + sum(p.notional for p in self.positions.values())

    def pnl(self) -> tuple[float, float]:
        eq = self.equity()
        return (eq - self.initial_capital, (eq / self.initial_capital - 1) * 100)


# ──────────────────────────────────────────────────────────────────
# 파일 I/O
# ──────────────────────────────────────────────────────────────────
def _portfolio_path(asset_class: str) -> Path:
    return PAPER_DIR / f"{asset_class}_portfolio.json"


def _trades_path(asset_class: str) -> Path:
    return PAPER_DIR / f"{asset_class}_trades.jsonl"


def _equity_path(asset_class: str) -> Path:
    return PAPER_DIR / f"{asset_class}_equity.jsonl"


def _append_equity_snapshot(asset_class: str, equity: float, cash: float, positions: int) -> None:
    snap = {
        "ts": int(time.time()),
        "datetime_kst": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S"),
        "equity": round(equity, 2),
        "cash": round(cash, 2),
        "positions": positions,
    }
    with _equity_path(asset_class).open("a", encoding="utf-8") as f:
        f.write(json.dumps(snap, ensure_ascii=False) + "\n")


def list_equity_history(asset_class: str = "kospi", limit: int = 200) -> list[dict]:
    p = _equity_path(asset_class)
    if not p.exists():
        return []
    lines = p.read_text(encoding="utf-8").splitlines()
    out: list[dict] = []
    for line in lines[-limit:]:
        try:
            out.append(json.loads(line))
        except Exception:
            pass
    return out


def load_portfolio(asset_class: str = "kospi") -> Optional[PaperPortfolio]:
    p = _portfolio_path(asset_class)
    if not p.exists():
        return None
    try:
        return PaperPortfolio.from_dict(json.loads(p.read_text(encoding="utf-8")))
    except Exception as e:
        logger.error(f"[paper] portfolio 로드 실패: {e}")
        return None


def save_portfolio(pf: PaperPortfolio) -> None:
    _portfolio_path(pf.asset_class).write_text(
        json.dumps(pf.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8"
    )


def reset_portfolio(asset_class: str = "kospi", capital: float = INITIAL_CAPITAL) -> PaperPortfolio:
    pf = PaperPortfolio(
        asset_class=asset_class,
        cash=capital,
        positions={},
        initial_capital=capital,
        started_at=int(time.time()),
        last_tick_at=int(time.time()),
        bar_count=0,
    )
    save_portfolio(pf)
    # 거래 로그 + equity 이력 초기화
    _trades_path(asset_class).write_text("", encoding="utf-8")
    _equity_path(asset_class).write_text("", encoding="utf-8")
    _append_equity_snapshot(asset_class, capital, capital, 0)
    return pf


def _append_trade(asset_class: str, trade: dict) -> None:
    with _trades_path(asset_class).open("a", encoding="utf-8") as f:
        f.write(json.dumps(trade, ensure_ascii=False) + "\n")


def list_trades(asset_class: str = "kospi", limit: int = 100) -> list[dict]:
    p = _trades_path(asset_class)
    if not p.exists():
        return []
    lines = p.read_text(encoding="utf-8").splitlines()
    out: list[dict] = []
    for line in lines[-limit:]:
        try:
            out.append(json.loads(line))
        except Exception:
            pass
    return list(reversed(out))   # 최신순


# ──────────────────────────────────────────────────────────────────
# 1 틱 실행 — 최신 시세 가져와 챔피언 전략 적용 + 가상 체결
# ──────────────────────────────────────────────────────────────────
def run_one_tick(asset_class: str = "kospi", *, universe: Optional[list[str]] = None) -> dict:
    """포트폴리오 1 틱 진행 — 최신 바에서 신호 평가 후 가상 주문 체결.

    Returns: 실행 결과 요약 (트레이드 카운트, 현재 equity, etc.)
    """
    syms = universe or default_universe(asset_class, top_n=5)
    pf = load_portfolio(asset_class) or reset_portfolio(asset_class)

    # 최신 데이터 로드 (백테스트보다 짧게 — 최근 300바 정도면 모든 지표 계산 가능)
    #
    # ★§178★ `allow_synthetic=False` 필수. 과거엔 `load_series` 가 실데이터 조회
    #   실패 시 아무 표시 없이 **기하 브라운 운동 난수 시계열**로 폴백했고, 이
    #   모의투자는 그 위에서 '체결'과 손익을 만들어 포트폴리오에 누적했다. 즉
    #   삼성전자 모의투자 성과가 실제 삼성전자 주가와 무관할 수 있었다.
    #   실데이터 없는 종목은 이번 틱에서 제외한다.
    series = load_universe(
        syms, n_bars=300, asset_class=asset_class, allow_synthetic=False
    )
    excluded = [s for s in syms if s not in series]
    if not series:
        logger.warning(
            "[Paper] %s 실데이터 조회 실패(%d종목 전부) — 틱 건너뜀 (§178)",
            asset_class, len(syms),
        )
        # 반환 키는 정상 경로와 동일해야 한다 — 호출부(paper_scheduler)가
        # r['trades_done']·r['equity']·r['pnl_pct'] 를 바로 읽으므로, 키가 다르면
        # KeyError 가 나서 '틱 실패'로 로그에 남는다(실제로는 정상적으로 건너뛴 것).
        return {
            "ok": False,
            "skipped": True,
            "reason": "실데이터를 조회하지 못해 모의투자 틱을 실행하지 않았습니다.",
            "asset_class": asset_class,
            "excluded": excluded,
            "ticked_at": pf.last_tick_at,
            "trades_done": 0,
            "equity": round(pf.equity(), 2),
            "cash": round(pf.cash, 2),
            "pnl_abs": 0.0,
            "pnl_pct": 0.0,
        }
    if excluded:
        logger.info("[Paper] 실데이터 없음 → 제외: %s", ", ".join(excluded))
        syms = [s for s in syms if s in series]

    # 챔피언 ACTIVE_SYMBOLS / weights 임시 오버라이드
    saved_syms = _st.ACTIVE_SYMBOLS
    saved_weights = _st.SYMBOL_WEIGHTS
    _st.ACTIVE_SYMBOLS = syms
    weight = 1.0 / max(len(syms), 1)
    _st.SYMBOL_WEIGHTS = {s: weight for s in syms}

    strategy = Strategy()
    # bar_count 를 누적 복원 — 쿨다운 일관성 유지
    strategy.bar_count = pf.bar_count
    # 보유 포지션의 진입가/peak 복원
    for sym, pos in pf.positions.items():
        if pos.notional != 0:
            strategy.entry_prices[sym] = pos.entry_price
            strategy.peak_prices[sym] = pos.peak_price

    trades_done = 0
    try:
        # 마지막 바 한 개만 실행 (실시간 진행과 동일)
        i = len(next(iter(series.values()))) - 1
        if i < 200:
            raise ValueError("데이터 부족")

        bar_data = {}
        from app.ai.autoresearch.data_source import BarData
        for sym, df in series.items():
            row = df.iloc[i]
            hist = df.iloc[max(0, i - 100):i].reset_index(drop=True)
            bar_data[sym] = BarData(
                close=float(row["close"]),
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                volume=float(row["volume"]),
                funding_rate=float(row["funding_rate"]),
                history=hist,
            )

        equity = pf.equity()

        class _P:
            cash = pf.cash
            positions = {s: (pf.positions[s].notional if s in pf.positions else 0.0) for s in syms}

        _P.equity = equity
        signals = strategy.on_bar(bar_data, _P())
        strategy.bar_count = pf.bar_count + 1

        for sig in signals:
            sym = sig.symbol
            target = sig.target_position
            cur = pf.positions.get(sym, PaperPosition(sym, 0.0, 0.0, 0, 0.0, 0.0)).notional
            delta = target - cur
            if abs(delta) < 1.0:
                continue
            price = bar_data[sym].close
            side = "BUY" if delta > 0 else "SELL"
            exec_price = price * (1 + (FEE_SLIPPAGE if delta > 0 else -FEE_SLIPPAGE))
            fee_taker = _get_fee_for_asset(asset_class)
            fee = abs(delta) * fee_taker
            pf.cash -= delta
            pf.cash -= fee

            if target == 0:
                pf.positions.pop(sym, None)
            else:
                # 진입가/peak 갱신
                existing = pf.positions.get(sym)
                if existing is None or existing.notional == 0:
                    pf.positions[sym] = PaperPosition(
                        symbol=sym, notional=target, entry_price=price,
                        entry_time=int(time.time()), peak_price=price, last_price=price,
                    )
                elif (target > 0) != (existing.notional > 0):
                    # 방향 반전 → 새 진입가
                    pf.positions[sym] = PaperPosition(
                        symbol=sym, notional=target, entry_price=price,
                        entry_time=int(time.time()), peak_price=price, last_price=price,
                    )
                else:
                    # 같은 방향 증감 — 진입가 유지
                    existing.notional = target

            _append_trade(asset_class, {
                "trade_id": uuid.uuid4().hex[:12],
                "symbol": sym,
                "side": side,
                "price": round(price, 2),
                "exec_price": round(exec_price, 4),
                "delta_notional": round(delta, 2),
                "new_notional": round(target, 2),
                "fee": round(fee, 4),
                "fee_bps": round(fee_taker * 10_000, 2),
                "venue": os.getenv("PAPER_VENUE", "krx") if asset_class == "kospi" else "binance",
                "timestamp": int(time.time()),
                "datetime_kst": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S"),
            })
            PAPER_TRADES_TOTAL.labels(asset_class=asset_class, side=side).inc()
            trades_done += 1

        # 모든 포지션 last_price 갱신 (mark-to-market)
        for sym, pos in pf.positions.items():
            if sym in bar_data:
                new_price = bar_data[sym].close
                if pos.notional > 0:
                    pos.peak_price = max(pos.peak_price, new_price)
                    pos.notional = pos.notional * (new_price / pos.last_price)
                elif pos.notional < 0:
                    pos.peak_price = min(pos.peak_price, new_price)
                    pos.notional = pos.notional * (new_price / pos.last_price)
                pos.last_price = new_price

        pf.bar_count = strategy.bar_count
        pf.last_tick_at = int(time.time())
        save_portfolio(pf)
        # equity 스냅샷 — 차트용 시계열
        _append_equity_snapshot(asset_class, pf.equity(), pf.cash, len(pf.positions))

    finally:
        _st.ACTIVE_SYMBOLS = saved_syms
        _st.SYMBOL_WEIGHTS = saved_weights

    pnl_abs, pnl_pct = pf.pnl()
    PAPER_TICKS_TOTAL.labels(asset_class=asset_class).inc()
    PAPER_EQUITY.labels(asset_class=asset_class).set(pf.equity())
    PAPER_PNL_PCT.labels(asset_class=asset_class).set(pnl_pct)
    return {
        "asset_class": asset_class,
        "ticked_at": pf.last_tick_at,
        "trades_done": trades_done,
        "equity": round(pf.equity(), 2),
        "cash": round(pf.cash, 2),
        "pnl_abs": round(pnl_abs, 2),
        "pnl_pct": round(pnl_pct, 3),
        "open_positions": len(pf.positions),
    }


def summary(asset_class: str = "kospi") -> dict:
    pf = load_portfolio(asset_class)
    if pf is None:
        return {"started": False, "asset_class": asset_class}
    pnl_abs, pnl_pct = pf.pnl()
    return {
        "started": True,
        "asset_class": asset_class,
        "started_at": pf.started_at,
        "last_tick_at": pf.last_tick_at,
        "initial_capital": pf.initial_capital,
        "cash": round(pf.cash, 2),
        "equity": round(pf.equity(), 2),
        "pnl_abs": round(pnl_abs, 2),
        "pnl_pct": round(pnl_pct, 3),
        "bar_count": pf.bar_count,
        "positions": [
            {
                "symbol": p.symbol,
                "notional": round(p.notional, 2),
                "entry_price": p.entry_price,
                "last_price": p.last_price,
                "peak_price": p.peak_price,
                "entry_time": p.entry_time,
                "unrealized_pct": round((p.last_price / p.entry_price - 1) * 100 * (1 if p.notional > 0 else -1), 2) if p.entry_price > 0 else 0,
            }
            for p in pf.positions.values()
        ],
    }
