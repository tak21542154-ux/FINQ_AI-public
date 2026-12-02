"""
선물 시스템 트레이딩 전략 엔진 v1

지원 전략:
  1. TrendFollowing — EMA 교차 (단기/장기 EMA)
  2. Momentum      — RSI + MACD 복합 신호
  3. FundingArb    — 펀딩비 차익거래 (극단 펀딩비에서 반대 포지션)

기능:
  - 멀티 전략 동시 실행 (심볼별 독립 인스턴스)
  - 스톱로스 / 익절 자동 처리
  - 드라이런(시뮬레이션) 모드
  - 실행 이력 로그 (DB 없이 메모리 로그)
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


# ── 상수 / 기본값 ─────────────────────────────────────────────────────────────

DEFAULT_TICK_INTERVAL = 5.0   # 초 (Mock: 빠른 시뮬레이션)
MAX_LOG_ENTRIES = 500

# 파생 리스크 가드 (시스템트레이딩 전략 레벨).
# 거래소 원 레버리지 엔드포인트(futures.py)는 최대 125x 를 허용하지만,
# 자동 실행 전략은 청산 리스크를 제한하기 위해 더 보수적인 상한을 둔다.
MAX_STRATEGY_LEVERAGE = 25            # 전략 레버리지 상한 (초과 시 거절)
MAX_NOTIONAL_USDT = 1_000_000.0      # 포지션 명목가(=투자금×레버리지) 상한 USDT


class RiskGuardError(ValueError):
    """레버리지/명목가 등 파생 리스크 가드 위반."""


def validate_risk(leverage: int, position_usdt: float) -> Optional[str]:
    """파생 리스크 가드 검증. 위반 시 사유 문자열, 정상이면 None.

    - 레버리지 상한(MAX_STRATEGY_LEVERAGE) 검증
    - 명목가(notional = position_usdt × leverage) 상한 검증
    """
    if leverage < 1:
        return f"레버리지는 1 이상이어야 합니다 (입력={leverage})"
    if leverage > MAX_STRATEGY_LEVERAGE:
        return (f"레버리지 상한 초과: {leverage}x > 허용 {MAX_STRATEGY_LEVERAGE}x "
                f"(파생 리스크 가드)")
    if position_usdt <= 0:
        return f"포지션 금액은 0보다 커야 합니다 (입력={position_usdt})"
    notional = position_usdt * leverage
    if notional > MAX_NOTIONAL_USDT:
        return (f"명목가 상한 초과: {notional:,.0f} > 허용 {MAX_NOTIONAL_USDT:,.0f} USDT "
                f"(투자금 {position_usdt:,.0f} × {leverage}x)")
    return None


# ── Enum ──────────────────────────────────────────────────────────────────────

class StrategyType(str, Enum):
    TREND_FOLLOWING = "trend_following"
    MOMENTUM        = "momentum"
    FUNDING_ARB     = "funding_arb"


class StrategyStatus(str, Enum):
    IDLE     = "idle"
    RUNNING  = "running"
    STOPPED  = "stopped"
    ERROR    = "error"


class Side(str, Enum):
    LONG  = "long"
    SHORT = "short"


# ── 데이터 모델 ───────────────────────────────────────────────────────────────

@dataclass
class FuturesStrategyConfig:
    """전략 공통 설정"""
    strategy_id: str = field(default_factory=lambda: str(uuid.uuid4())[:8])
    user_id: Optional[int] = None       # 소유자 (사용자별 격리 — None=레거시/미지정)
    name: str = "선물전략"
    strategy_type: StrategyType = StrategyType.TREND_FOLLOWING
    exchange: str = "tapbit"
    symbol: str = "BTC/USDT:USDT"
    leverage: int = 5
    margin_mode: str = "cross"          # "cross" | "isolated"
    position_usdt: float = 100.0        # 포지션당 투자 금액 (USDT)
    stop_loss_pct: float = 2.0          # 스톱로스 % (엔트리 대비)
    take_profit_pct: float = 4.0        # 익절 %
    dry_run: bool = True                # True → 실제 주문 없이 시뮬
    live_consent: bool = False          # 실거래(dry_run=False) 사전동의 플래그

    # 전략별 파라미터
    ema_fast: int = 9
    ema_slow: int = 21
    rsi_period: int = 14
    rsi_ob: float = 70.0               # RSI 과매수 기준
    rsi_os: float = 30.0               # RSI 과매도 기준
    funding_threshold: float = 0.05    # 펀딩비 임계값 % (절댓값)


@dataclass
class TradeLog:
    """거래 이력 단건"""
    ts: str
    action: str        # "OPEN_LONG" | "OPEN_SHORT" | "CLOSE" | "SL_HIT" | "TP_HIT" | "SIGNAL"
    symbol: str
    price: float
    amount: float      # 계약 수
    pnl: float = 0.0
    note: str = ""


@dataclass
class ActivePosition:
    """현재 보유 포지션"""
    side: Side
    entry_price: float
    contracts: float
    leverage: int
    stop_loss: float
    take_profit: float
    opened_at: str = field(default_factory=lambda: _now())
    unrealized_pnl: float = 0.0


# ── 보조 함수 ──────────────────────────────────────────────────────────────────

def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _ema(prices: List[float], period: int) -> float:
    """단순 EMA (최근 prices[-period:] 기반)"""
    if len(prices) < period:
        return prices[-1] if prices else 0.0
    k = 2 / (period + 1)
    ema = sum(prices[:period]) / period
    for p in prices[period:]:
        ema = p * k + ema * (1 - k)
    return ema


def _rsi(prices: List[float], period: int = 14) -> float:
    """RSI 계산"""
    if len(prices) < period + 1:
        return 50.0
    gains, losses = [], []
    for i in range(1, len(prices)):
        diff = prices[i] - prices[i - 1]
        gains.append(max(diff, 0))
        losses.append(max(-diff, 0))
    avg_gain = sum(gains[-period:]) / period
    avg_loss = sum(losses[-period:]) / period
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def _macd(prices: List[float]) -> tuple[float, float]:
    """MACD 라인과 시그널 라인 (12/26/9)"""
    if len(prices) < 26:
        return 0.0, 0.0
    ema12 = _ema(prices, 12)
    ema26 = _ema(prices, 26)
    macd_line = ema12 - ema26
    # 시그널: 마지막 9봉 MACD 평균으로 근사
    return macd_line, macd_line * 0.9   # 간략 근사


# ── 핵심 전략 클래스 ──────────────────────────────────────────────────────────

class FuturesStrategyRunner:
    """단일 전략 실행기 (심볼 + 전략 1개)"""

    def __init__(self, config: FuturesStrategyConfig, adapter=None):
        self.cfg = config
        self.adapter = adapter          # CCXTAdapter 인스턴스 (None → mock)
        self.status = StrategyStatus.IDLE
        self.position: Optional[ActivePosition] = None
        self.logs: List[TradeLog] = []
        self.total_pnl: float = 0.0
        self.trade_count: int = 0
        self.win_count: int = 0
        self._price_history: List[float] = []
        self._funding_history: List[float] = []
        self._task: Optional[asyncio.Task] = None
        self._mock_price: float = 65000.0   # BTC mock 시작가

    # ── 공개 메서드 ──────────────────────────────────────────────────────────

    def start(self) -> None:
        if self.status == StrategyStatus.RUNNING:
            return
        self.status = StrategyStatus.RUNNING
        self._task = asyncio.create_task(self._run_loop())
        logger.info(f"[FuturesStrategy] {self.cfg.strategy_id} 시작 — {self.cfg.symbol}")

    def stop(self) -> None:
        self.status = StrategyStatus.STOPPED
        if self._task:
            self._task.cancel()
        self._log("STOP", self.cfg.symbol, 0, 0, note="전략 수동 중단")
        logger.info(f"[FuturesStrategy] {self.cfg.strategy_id} 중단")

    def snapshot(self) -> Dict[str, Any]:
        pos = None
        if self.position:
            pos = {
                "side": self.position.side.value,
                "entry_price": self.position.entry_price,
                "contracts": self.position.contracts,
                "leverage": self.position.leverage,
                "stop_loss": self.position.stop_loss,
                "take_profit": self.position.take_profit,
                "unrealized_pnl": self.position.unrealized_pnl,
                "opened_at": self.position.opened_at,
            }
        return {
            "strategy_id": self.cfg.strategy_id,
            "user_id": self.cfg.user_id,
            "name": self.cfg.name,
            "type": self.cfg.strategy_type.value,
            "exchange": self.cfg.exchange,
            "symbol": self.cfg.symbol,
            "status": self.status.value,
            "leverage": self.cfg.leverage,
            "dry_run": self.cfg.dry_run,
            "total_pnl": round(self.total_pnl, 4),
            "trade_count": self.trade_count,
            "win_rate": round(self.win_count / self.trade_count * 100, 1) if self.trade_count else 0,
            "position": pos,
            "recent_logs": [
                {"ts": l.ts, "action": l.action, "price": l.price, "pnl": l.pnl, "note": l.note}
                for l in self.logs[-20:]
            ],
        }

    # ── 내부: 메인 루프 ──────────────────────────────────────────────────────

    async def _run_loop(self) -> None:
        try:
            while self.status == StrategyStatus.RUNNING:
                market = await self._fetch_market()
                if market is None:
                    # 시세 없음 — 판단 자체를 하지 않는다. 직전 가격을 재사용하거나
                    # 난수로 메우면 그 값이 실주문 판단에 쓰인다(§178).
                    await asyncio.sleep(DEFAULT_TICK_INTERVAL)
                    continue
                price, funding_rate = market
                self._price_history.append(price)
                self._funding_history.append(funding_rate)
                if len(self._price_history) > 200:
                    self._price_history.pop(0)
                if len(self._funding_history) > 50:
                    self._funding_history.pop(0)

                # 보유 포지션 PnL 업데이트 + SL/TP 체크
                if self.position:
                    await self._update_position(price)

                # 포지션 없을 때만 신규 진입 신호 체크
                if not self.position and len(self._price_history) >= 30:
                    await self._check_entry_signal(price, funding_rate)

                await asyncio.sleep(DEFAULT_TICK_INTERVAL)

        except asyncio.CancelledError:
            pass
        except Exception as e:
            self.status = StrategyStatus.ERROR
            logger.exception(f"[FuturesStrategy] {self.cfg.strategy_id} 오류: {e}")

    # ── 내부: 시세 조회 ──────────────────────────────────────────────────────

    async def _fetch_market(self) -> Optional[tuple[float, float]]:
        """시세 조회. **실거래(어댑터 보유) 중 조회 실패면 ``None``.**

        ★§178 · 실자금★ 과거엔 어댑터가 있어도 `get_ticker` 가 예외를 던지면
        `except Exception: pass` 로 조용히 삼키고 **아래 랜덤 워크로 폴백**했다.
        그 난수 가격이 `_price_history` 에 쌓여 `_check_entry_signal` /
        `_update_position` 의 손절·익절 판단에 쓰였고, 그 판단은
        `adapter.futures_order()` / `adapter.close_position()` 으로 **실제 선물
        주문**을 낸다. 즉 거래소 일시 장애·레이트리밋 한 번이면 **난수 시세로
        실주문**이 나갈 수 있는 구조였다. `ticker["last"]` 가 없을 때 직전
        mock 가격을 쓰던 것도 같은 문제다.

        이제 실거래 중 시세를 못 얻으면 None 을 돌려주고, 호출부가 그 틱을
        통째로 건너뛴다(진입·청산 판단 없음).
        랜덤 워크는 **어댑터가 없는 dry_run 시뮬레이션에서만** 쓴다.
        """
        if self.adapter:
            try:
                ticker = await self.adapter.get_ticker(self.cfg.symbol)
                price = ticker.get("last")
                if price is None or float(price) <= 0:
                    logger.warning(
                        "[FuturesStrategy] %s 시세 결측(last 없음) — 이번 틱 건너뜀",
                        self.cfg.strategy_id,
                    )
                    return None
                price = float(price)
                funding = (ticker.get("fundingRate") or 0.0) * 100  # % 변환
                self._mock_price = price
                return price, funding
            except Exception as e:
                logger.warning(
                    "[FuturesStrategy] %s 시세 조회 실패 — 이번 틱 건너뜀 "
                    "(§178: 난수로 대체하지 않음): %s",
                    self.cfg.strategy_id, e,
                )
                return None

        # dry_run 시뮬레이션 전용 랜덤 워크 (실주문 경로 아님).
        import random
        change = (random.random() - 0.499) * self._mock_price * 0.003
        self._mock_price = max(1.0, self._mock_price + change)
        mock_funding = (random.random() - 0.48) * 0.12
        return self._mock_price, mock_funding

    # ── 내부: 포지션 관리 ────────────────────────────────────────────────────

    async def _update_position(self, current_price: float) -> None:
        pos = self.position
        if pos is None:
            return

        # 미실현 PnL 계산
        if pos.side == Side.LONG:
            pct = (current_price - pos.entry_price) / pos.entry_price * 100
        else:
            pct = (pos.entry_price - current_price) / pos.entry_price * 100

        pnl = pos.contracts * pos.entry_price * pct / 100
        self.position.unrealized_pnl = round(pnl, 4)

        # 스톱로스
        if pos.side == Side.LONG and current_price <= pos.stop_loss:
            await self._close_position(current_price, reason="SL_HIT")
        elif pos.side == Side.SHORT and current_price >= pos.stop_loss:
            await self._close_position(current_price, reason="SL_HIT")

        # 익절
        elif pos.side == Side.LONG and current_price >= pos.take_profit:
            await self._close_position(current_price, reason="TP_HIT")
        elif pos.side == Side.SHORT and current_price <= pos.take_profit:
            await self._close_position(current_price, reason="TP_HIT")

    async def _close_position(self, price: float, reason: str = "CLOSE") -> None:
        pos = self.position
        if not pos:
            return
        halt_note = self._exit_halted()
        if halt_note:
            # 매매정지·매도정지 — 청산도 막는다(토니 결정 2026-10-28). 포지션은 그대로 두고
            # 정지가 풀린 뒤 다음 틱에 다시 평가한다(손익·거래수 집계도 건드리지 않는다).
            logger.warning("[futures] 청산 차단 — %s (symbol=%s)", halt_note, self.cfg.symbol)
            self._log("EXIT_BLOCKED_HALT", self.cfg.symbol, price, pos.contracts, note=halt_note)
            return
        pnl = pos.unrealized_pnl
        self.total_pnl += pnl
        self.trade_count += 1
        if pnl > 0:
            self.win_count += 1

        if not self.cfg.dry_run and self.adapter:
            try:
                await self.adapter.close_position(self.cfg.symbol, pos.side.value)
            except Exception as e:
                logger.error(f"포지션 청산 오류: {e}")

        self._log(reason, self.cfg.symbol, price, pos.contracts, pnl=pnl,
                  note=f"{'DRY-RUN' if self.cfg.dry_run else 'LIVE'} | pnl={pnl:+.4f} USDT")
        self.position = None

    # ── 내부: 진입 신호 ──────────────────────────────────────────────────────

    async def _check_entry_signal(self, price: float, funding_rate: float) -> None:
        stype = self.cfg.strategy_type

        if stype == StrategyType.TREND_FOLLOWING:
            signal = self._signal_trend()
        elif stype == StrategyType.MOMENTUM:
            signal = self._signal_momentum()
        elif stype == StrategyType.FUNDING_ARB:
            signal = self._signal_funding_arb(funding_rate)
        else:
            return

        if signal in (Side.LONG, Side.SHORT):
            await self._open_position(price, signal)

    def _signal_trend(self) -> Optional[Side]:
        """EMA 교차 신호"""
        ph = self._price_history
        if len(ph) < self.cfg.ema_slow + 5:
            return None
        ema_f_now  = _ema(ph, self.cfg.ema_fast)
        ema_s_now  = _ema(ph, self.cfg.ema_slow)
        ema_f_prev = _ema(ph[:-1], self.cfg.ema_fast)
        ema_s_prev = _ema(ph[:-1], self.cfg.ema_slow)

        # 골든 크로스 → 롱
        if ema_f_prev <= ema_s_prev and ema_f_now > ema_s_now:
            self._log("SIGNAL", self.cfg.symbol, ph[-1], 0,
                      note=f"골든크로스 EMA{self.cfg.ema_fast}/{self.cfg.ema_slow}")
            return Side.LONG
        # 데드 크로스 → 숏
        if ema_f_prev >= ema_s_prev and ema_f_now < ema_s_now:
            self._log("SIGNAL", self.cfg.symbol, ph[-1], 0,
                      note=f"데드크로스 EMA{self.cfg.ema_fast}/{self.cfg.ema_slow}")
            return Side.SHORT
        return None

    def _signal_momentum(self) -> Optional[Side]:
        """RSI + MACD 복합 신호"""
        ph = self._price_history
        if len(ph) < self.cfg.rsi_period + 5:
            return None
        rsi = _rsi(ph, self.cfg.rsi_period)
        macd_line, signal_line = _macd(ph)

        # 과매도 + MACD 상향 돌파 → 롱
        if rsi < self.cfg.rsi_os and macd_line > signal_line:
            self._log("SIGNAL", self.cfg.symbol, ph[-1], 0,
                      note=f"RSI과매도({rsi:.1f}) + MACD상향 → 롱")
            return Side.LONG
        # 과매수 + MACD 하향 돌파 → 숏
        if rsi > self.cfg.rsi_ob and macd_line < signal_line:
            self._log("SIGNAL", self.cfg.symbol, ph[-1], 0,
                      note=f"RSI과매수({rsi:.1f}) + MACD하향 → 숏")
            return Side.SHORT
        return None

    def _signal_funding_arb(self, funding_rate: float) -> Optional[Side]:
        """극단 펀딩비 차익거래
        양의 펀딩이 매우 크다 → 롱이 많다 → 숏 진입
        음의 펀딩이 매우 크다 → 숏이 많다 → 롱 진입
        """
        thr = self.cfg.funding_threshold
        if funding_rate > thr:
            self._log("SIGNAL", self.cfg.symbol, self._mock_price, 0,
                      note=f"펀딩비 과도 양수({funding_rate:.4f}%) → 숏")
            return Side.SHORT
        if funding_rate < -thr:
            self._log("SIGNAL", self.cfg.symbol, self._mock_price, 0,
                      note=f"펀딩비 과도 음수({funding_rate:.4f}%) → 롱")
            return Side.LONG
        return None

    # ── 내부: 주문 실행 ──────────────────────────────────────────────────────

    def _halt_note(self, side: str) -> Optional[str]:
        """플랫폼 긴급정지가 이 러너의 `side` 주문을 막으면 사유, 아니면 None.

        정지 3종(2026-10-28 · 토니): 신규 진입은 `buy`, 청산(손절·익절)은 `sell` 로 본다.
        매매정지(all)는 둘 다, 매수정지는 진입만, 매도정지는 청산만 막는다.
        읽기 실패는 «정지»로 본다(fail-closed): 정지 여부를 모르는 채로 레버리지 포지션을
        새로 열지 않는다(청산은 아래 `_exit_halted` 가 따로 본다). DRY-RUN 은 주문이 없으니 미적용.
        """
        if self.cfg.dry_run:
            return None
        try:
            from app.db.database import SessionLocal
            from app.services.platform_halt import is_halted_for
            db = SessionLocal()
            try:
                halted, note = is_halted_for(db, "futures", side)
            finally:
                db.close()
            return note if halted else None
        except Exception as exc:  # noqa: BLE001
            return f"긴급정지 상태를 확인하지 못해 주문을 건너뜁니다({type(exc).__name__})"

    def _entry_halted(self) -> Optional[str]:
        return self._halt_note("buy")

    def _exit_halted(self) -> Optional[str]:
        """청산(손절·익절)이 막혔는가. 매매정지·매도정지에서만 막힌다.
        ★읽기 실패는 청산을 막지 않는다★ 못 닫는 것이 못 여는 것보다 위험하다 — 정지가
        켜져 있는지 모를 때 열린 레버리지 포지션을 붙들고 있지 않는다."""
        if self.cfg.dry_run:
            return None
        try:
            from app.db.database import SessionLocal
            from app.services.platform_halt import is_halted_for
            db = SessionLocal()
            try:
                halted, note = is_halted_for(db, "futures", "sell")
            finally:
                db.close()
            return note if halted else None
        except Exception as exc:  # noqa: BLE001
            logger.error("[futures] 정지 상태 조회 실패 — 청산은 막지 않는다: %s", exc)
            return None

    async def _open_position(self, price: float, side: Side) -> None:
        halt_note = self._entry_halted()
        if halt_note:
            logger.warning("[futures] 신규 진입 차단 — %s (symbol=%s)", halt_note, self.cfg.symbol)
            self._log("ENTRY_BLOCKED_HALT", self.cfg.symbol, price, 0.0, note=halt_note)
            return
        contracts = self.cfg.position_usdt / price
        sl_pct = self.cfg.stop_loss_pct / 100
        tp_pct = self.cfg.take_profit_pct / 100

        if side == Side.LONG:
            sl_price = price * (1 - sl_pct)
            tp_price = price * (1 + tp_pct)
        else:
            sl_price = price * (1 + sl_pct)
            tp_price = price * (1 - tp_pct)

        if not self.cfg.dry_run and self.adapter:
            try:
                await self.adapter.set_leverage(self.cfg.symbol, self.cfg.leverage)
                order_side = "buy" if side == Side.LONG else "sell"
                await self.adapter.futures_order(
                    symbol=self.cfg.symbol,
                    side=order_side,
                    amount=contracts,
                    take_profit=tp_price,
                    stop_loss=sl_price,
                )
            except Exception as e:
                logger.error(f"주문 실행 오류: {e}")
                return

        self.position = ActivePosition(
            side=side,
            entry_price=price,
            contracts=round(contracts, 6),
            leverage=self.cfg.leverage,
            stop_loss=round(sl_price, 2),
            take_profit=round(tp_price, 2),
        )

        action = "OPEN_LONG" if side == Side.LONG else "OPEN_SHORT"
        self._log(action, self.cfg.symbol, price, contracts,
                  note=(
                      f"{'DRY-RUN' if self.cfg.dry_run else 'LIVE'} "
                      f"| lev={self.cfg.leverage}x "
                      f"| SL={sl_price:.2f} TP={tp_price:.2f}"
                  ))

    # ── 내부: 로그 ──────────────────────────────────────────────────────────

    def _log(self, action: str, symbol: str, price: float,
             amount: float, pnl: float = 0.0, note: str = "") -> None:
        entry = TradeLog(
            ts=_now(),
            action=action,
            symbol=symbol,
            price=price,
            amount=amount,
            pnl=pnl,
            note=note,
        )
        self.logs.append(entry)
        if len(self.logs) > MAX_LOG_ENTRIES:
            self.logs.pop(0)
        logger.info(f"[{action}] {symbol} @ {price:.2f} | pnl={pnl:+.4f} | {note}")


# ── 글로벌 엔진 레지스트리 ────────────────────────────────────────────────────

class FuturesStrategyRegistry:
    """전략 인스턴스 글로벌 저장소 (싱글턴)"""

    def __init__(self):
        self._runners: Dict[str, FuturesStrategyRunner] = {}

    def create(self, config: FuturesStrategyConfig, adapter=None) -> FuturesStrategyRunner:
        runner = FuturesStrategyRunner(config, adapter)
        self._runners[config.strategy_id] = runner
        return runner

    def _owned(self, runner: Optional[FuturesStrategyRunner], user_id: Optional[int]) -> bool:
        """소유권 필터. user_id=None 이면 필터 비활성(레거시/내부 호출)."""
        if runner is None:
            return False
        if user_id is None:
            return True
        return runner.cfg.user_id == user_id

    def get(self, strategy_id: str, user_id: Optional[int] = None) -> Optional[FuturesStrategyRunner]:
        """전략 조회. user_id 지정 시 소유자가 아니면 None(→ 404) 반환."""
        runner = self._runners.get(strategy_id)
        return runner if self._owned(runner, user_id) else None

    def list_all(self, user_id: Optional[int] = None) -> List[Dict[str, Any]]:
        """전략 목록. user_id 지정 시 본인 소유 전략만."""
        return [
            r.snapshot() for r in self._runners.values()
            if self._owned(r, user_id)
        ]

    def delete(self, strategy_id: str, user_id: Optional[int] = None) -> bool:
        """전략 삭제. user_id 지정 시 본인 소유가 아니면 삭제 불가(False)."""
        runner = self._runners.get(strategy_id)
        if not self._owned(runner, user_id):
            return False
        self._runners.pop(strategy_id, None)
        runner.stop()
        return True

    def active_count_for(self, user_id: Optional[int] = None) -> int:
        return sum(1 for r in self._runners.values()
                   if self._owned(r, user_id) and r.status == StrategyStatus.RUNNING)

    @property
    def active_count(self) -> int:
        return sum(1 for r in self._runners.values()
                   if r.status == StrategyStatus.RUNNING)


# 싱글턴 인스턴스
registry = FuturesStrategyRegistry()
