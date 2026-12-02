"""
전략 실행 엔진 (메인 루프)

모든 컴포넌트를 통합:
- BuyStrategy: 매수 신호 생성
- SellStrategy: 매도 신호 생성
- RiskManager: 주문 승인 게이트
- TradingScheduler: 시간 관리
"""

from __future__ import annotations
import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Optional

from .buy_strategy import BuyStrategy, BuyConfig, BuySignal
from .sell_strategy import SellStrategy, SellConfig, SellSignal
from .counterattack_strategy import CounterattackStrategy, CounterattackConfig, CounterattackSignal
from .risk_manager import RiskManager, RiskConfig
from .scheduler import TradingScheduler, MarketState
from app.adapters.broker_registry import broker_registry
from app.adapters.broker_base import BrokerAdapter, OrderResult

logger = logging.getLogger(__name__)


@dataclass
class EngineConfig:
    """전략 엔진 통합 설정"""
    buy: BuyConfig = field(default_factory=BuyConfig)
    sell: SellConfig = field(default_factory=SellConfig)
    counterattack: CounterattackConfig = field(default_factory=CounterattackConfig)
    risk: RiskConfig = field(default_factory=RiskConfig)
    # 모니터링 종목 리스트
    watchlist: list[str] = field(default_factory=list)
    # 틱 인터벌(초)
    tick_interval: float = 1.0
    # 드라이런 모드 (실제 주문 없이 시뮬레이션)
    dry_run: bool = True
    # 브로커 연동 정보
    user_id: int = 0
    broker_type: str = "mock"
    account_no: str = ""
    # ★2026-11-05★ 'stock'|'us_stock'|'crypto'|'spot'|'futures'|'kr_futures'|'kr_options'.
    # TradingScheduler 에 그대로 전달되어 코인·해외코인(crypto/spot/futures)은
    # 24시간 상시가동, 그 밖은 종전 KRX 시간표를 쓴다.
    asset_class: str = "stock"


@dataclass
class StockInfo:
    """종목 기본 정보"""
    code: str
    name: str
    current_price: float = 0.0
    prev_close: float = 0.0    # 전일 종가 (기준가)
    open_price: float = 0.0   # 당일 시가
    volatility: float = 0.0   # 변동성 지수


class StrategyEngine:
    """
    시스템 트레이딩 전략 실행 엔진
    
    스케줄러와 통합되어 장 중 매 틱마다
    모든 감시 종목에 대해 매수/매도 신호를 체크한다.
    """

    def __init__(self, config: EngineConfig) -> None:
        self.config = config
        self.buy_strategy = BuyStrategy(config.buy)
        self.sell_strategy = SellStrategy(config.sell)
        self.counterattack = CounterattackStrategy(config.counterattack)
        self.risk_manager = RiskManager(config.risk)
        self.scheduler = TradingScheduler(
            tick_interval=config.tick_interval,
            on_tick=self._on_tick,
            on_market_open=self._on_market_open,
            on_market_close=self._on_market_close,
            asset_class=config.asset_class,
        )

        # 종목 정보 캐시 {stock_code: StockInfo}
        self._stock_info: dict[str, StockInfo] = {}
        # 실행 로그 (최근 N건)
        self._execution_log: list[dict[str, Any]] = []
        self._max_log_size: int = 200

        self._running: bool = False

    # ── v9: 런타임 dry_run 토글 ───────────────────────────────────────────

    def set_dry_run(self, dry_run: bool) -> bool:
        """API 에서 호출 — 실시간 dry_run 토글.

        True: 시뮬레이션 (실 주문 X, 로그만)
        False: 실전 (BrokerAdapter buy/sell 호출)

        엔진 가동 중 변경 가능.
        """
        old = self.config.dry_run
        self.config.dry_run = bool(dry_run)
        logger.info(f"[Engine] dry_run {old} → {self.config.dry_run}")
        return self.config.dry_run

    # ── 라이센스 검증 (v9) ──────────────────────────────────────────────────

    def _check_license_active(self) -> bool:
        """장중 라이센스 만료 검증 — DB 직접 조회.

        Returns: True (유효) / False (만료·잠금·없음)
        """
        try:
            from datetime import timezone as _tz
            from app.db.database import SessionLocal
            from app.models.models import License

            db = SessionLocal()
            try:
                lic = (
                    db.query(License)
                    .filter(License.user_id == self.config.user_id, License.status == "active")
                    .order_by(License.end_date.desc())
                    .first()
                )
                if not lic:
                    return False
                end = lic.end_date
                if end is None:
                    return True
                if end.tzinfo is None:
                    end = end.replace(tzinfo=_tz.utc)
                from datetime import datetime as _dt
                return end > _dt.now(_tz.utc)
            finally:
                db.close()
        except Exception as e:
            logger.warning(f"[Engine] license check error: {e}")
            return True  # DB 오류는 일단 통과

    def _notify_license_pause(self) -> None:
        """라이센스 만료로 자동 정지 — 텔레그램 알림."""
        try:
            from app.services.trade_telegram_notifier import notify_market_alert
            notify_market_alert(
                user_id=self.config.user_id,
                title="🔴 시스템 트레이딩 자동 정지",
                body="라이센스가 만료되어 시스템 트레이딩 엔진이 정지되었습니다.\n갱신 후 재시작 가능합니다.",
            )
        except Exception:
            pass

    # ── 외부 데이터 주입 ───────────────────────────────────────────────────

    def update_price(self, stock_code: str, price: float) -> None:
        """실시간 현재가 업데이트 (WebSocket에서 호출)"""
        if stock_code in self._stock_info:
            self._stock_info[stock_code].current_price = price

    def update_stock_info(self, info: StockInfo) -> None:
        """종목 정보 업데이트"""
        self._stock_info[info.code] = info
        # 기준가 설정
        base_price = info.prev_close if info.prev_close > 0 else info.open_price
        if base_price > 0:
            self.buy_strategy.set_base_price(info.code, base_price)

    def add_watchlist(self, stock_code: str, stock_name: str = "") -> None:
        """감시 종목 추가"""
        if stock_code not in self._stock_info:
            self._stock_info[stock_code] = StockInfo(code=stock_code, name=stock_name)
        if stock_code not in self.config.watchlist:
            self.config.watchlist.append(stock_code)
        logger.info(f"[Engine] 감시 종목 추가: {stock_code} {stock_name}")

    def remove_watchlist(self, stock_code: str) -> None:
        """감시 종목 제거"""
        if stock_code in self.config.watchlist:
            self.config.watchlist.remove(stock_code)
        logger.info(f"[Engine] 감시 종목 제거: {stock_code}")

    # ── 스케줄러 콜백 ─────────────────────────────────────────────────────

    async def _on_market_open(self, now: datetime) -> None:
        """장 시작 시 초기화"""
        logger.info("[Engine] 장 시작 처리")
        self._log_event("MARKET_OPEN", {"time": now.isoformat()})

    async def _on_market_close(self, now: datetime) -> None:
        """장 마감 시 정리"""
        logger.info("[Engine] 장 마감 처리")
        self._log_event("MARKET_CLOSE", {
            "time": now.isoformat(),
            "risk_status": self.risk_manager.get_status()["daily"],
        })

    async def _on_tick(self, now: datetime, tick_no: int) -> None:
        """
        매 틱마다 실행되는 메인 루프

        v9: 라이센스 5분마다 체크 → 만료 시 즉시 pause + 텔레그램 알림.

        1. 라이센스 체크 (장중 만료 방지)
        2. 리스크 한도 체크
        3. 매도 신호 체크 (보유 종목 우선)
        4. 매수 신호 체크 (감시 종목)
        """
        # v9: 5분마다 라이센스 만료 검증
        if tick_no % 300 == 0 and self.config.user_id:
            if not self._check_license_active():
                logger.warning(f"[Engine] 라이센스 만료/잠금 — user={self.config.user_id} 자동 pause")
                self._running = False
                self._notify_license_pause()
                return

        # 일일 손실 한도 도달 시 매매 중단
        if self.risk_manager.is_daily_loss_limit_reached():
            if tick_no % 60 == 0:
                logger.warning("[Engine] 일일 손실 한도 도달 — 매매 중단")
            return

        # 동시호가 시간엔 매수 금지
        is_closing = self.scheduler.is_closing_auction(now)

        for stock_code in list(self.config.watchlist):
            info = self._stock_info.get(stock_code)
            if info is None or info.current_price <= 0:
                continue

            try:
                # 1. 매도 신호 체크
                await self._process_sell(info, now)

                # 2. 반격(매대) 신호 체크 (손절 후 추가 하락 대기 중인 종목)
                if not is_closing and self.counterattack.is_pending(stock_code):
                    await self._process_counterattack(info)

                # 3. 매수 신호 체크 (동시호가 제외, 반격 대기 중이면 일반 매수 스킵)
                if not is_closing and not self.counterattack.is_pending(stock_code):
                    await self._process_buy(info)
            except Exception as e:
                logger.error(f"[Engine] 틱 처리 오류 {stock_code}: {e}", exc_info=True)

    # ── 매수/매도 처리 ────────────────────────────────────────────────────

    async def _process_buy(self, info: StockInfo) -> None:
        """매수 신호 처리"""
        signal: Optional[BuySignal] = self.buy_strategy.check_buy_signal(
            info.code, info.name, info.current_price, info.volatility
        )
        if signal is None:
            return

        # 리스크 승인
        approved, reason = self.risk_manager.approve_buy(
            info.code, signal.buy_amount, f"{signal.round_no}차 매수"
        )
        if not approved:
            logger.warning(f"[Engine] 매수 거부: {info.code} {reason}")
            self._log_event("BUY_REJECTED", {
                "stock_code": info.code, "reason": reason, "amount": signal.buy_amount
            })
            return

        # 주문 실행
        success = await self._execute_buy_order(signal)
        if success:
            self.buy_strategy.execute_buy(signal)
            self.sell_strategy.add_position(
                info.code, info.name,
                signal.buy_price, signal.buy_quantity, signal.buy_amount,
                round_no=signal.round_no,
            )
            self.risk_manager.record_buy(
                info.code, signal.buy_amount, signal.buy_price, signal.buy_quantity
            )
            self._log_event("BUY_EXECUTED", {
                "stock_code": info.code,
                "stock_name": info.name,
                "round": signal.round_no,
                "price": signal.buy_price,
                "quantity": signal.buy_quantity,
                "amount": signal.buy_amount,
                "drop_rate": signal.drop_rate,
            })

    async def _process_sell(self, info: StockInfo, now: datetime) -> None:
        """매도 신호 처리"""
        signal: Optional[SellSignal] = self.sell_strategy.check_sell_signal(
            info.code, info.current_price, now
        )
        if signal is None:
            return

        # 리스크 승인 (매도는 대부분 승인)
        sell_amount: float = signal.sell_quantity * info.current_price
        approved, reason = self.risk_manager.approve_sell(
            info.code, sell_amount, signal.sell_reason
        )
        if not approved:
            logger.warning(f"[Engine] 매도 거부: {info.code} {reason}")
            return

        # 주문 실행
        success = await self._execute_sell_order(signal)
        if success:
            self.sell_strategy.execute_sell(signal)
            # 원가 계산 (평균단가 기준)
            cost_basis: float = signal.avg_price * signal.sell_quantity
            self.risk_manager.record_sell(
                info.code, sell_amount, cost_basis, signal.sell_quantity
            )
            self._log_event("SELL_EXECUTED", {
                "stock_code": info.code,
                "stock_name": info.name,
                "reason": signal.sell_reason,
                "price": signal.current_price,
                "quantity": signal.sell_quantity,
                "profit_pct": signal.profit_pct,
                "is_split": signal.is_split,
            })

            # 손절 완료 → 반격(매대) 전략 등록
            if "손절" in signal.sell_reason and signal.sell_quantity == signal.quantity:
                self.counterattack.register_stop(
                    stock_code=info.code,
                    stock_name=info.name,
                    stop_price=signal.current_price,
                    base_amount=self.config.buy.base_amount,
                )
                logger.info(f"[Engine] {info.code} 손절 완료 → 반격 대기 등록")

            # 반복매매: 매도 완료 후 해당 종목 매수 회차 초기화
            if self.config.sell.repeat_trading:
                pos = self.sell_strategy.get_position(info.code)
                if pos is None:  # 전량 매도 완료
                    self.buy_strategy.reset_stock(info.code)

    async def _process_counterattack(self, info: StockInfo) -> None:
        """반격(매대) 신호 처리 — 손절 후 추가 하락 시 재매수"""
        signal: Optional[CounterattackSignal] = self.counterattack.check_signal(
            info.code, info.current_price
        )
        if signal is None:
            return

        approved, reason = self.risk_manager.approve_buy(
            info.code, signal.buy_amount, f"반격 {signal.counterattack_no}회차"
        )
        if not approved:
            logger.warning(f"[Engine] 반격 매수 거부: {info.code} {reason}")
            return

        if self.config.dry_run:
            logger.info(
                f"[Engine][DRY-RUN] 반격 매수: {signal.stock_code} "
                f"{signal.counterattack_no}회차 {signal.buy_quantity}주 "
                f"@{signal.buy_price:,.0f}원 (손절가 대비 {signal.drop_from_stop:.1f}% 추가 하락)"
            )
            success = True
        else:
            success = await self._place_buy_via_broker(
                signal.stock_code, signal.buy_quantity, signal.buy_price
            )

        if success:
            self.counterattack.execute_counterattack(signal)
            self.sell_strategy.add_position(
                info.code, info.name,
                signal.buy_price, signal.buy_quantity, signal.buy_amount,
                round_no=1,
            )
            self.risk_manager.record_buy(
                info.code, signal.buy_amount, signal.buy_price, signal.buy_quantity
            )
            self._log_event("COUNTERATTACK_EXECUTED", {
                "stock_code": info.code,
                "stock_name": info.name,
                "counterattack_no": signal.counterattack_no,
                "price": signal.buy_price,
                "quantity": signal.buy_quantity,
                "amount": signal.buy_amount,
                "stop_loss_price": signal.stop_loss_price,
                "drop_from_stop": signal.drop_from_stop,
            })

    # ── 주문 실행 (BrokerAdapter 연동) ────────────────────────────────────

    def _get_broker_adapter(self) -> Optional[BrokerAdapter]:
        """현재 설정된 브로커 어댑터 조회"""
        if not self.config.user_id or not self.config.broker_type:
            return None
        return broker_registry.get_adapter(
            self.config.user_id, self.config.broker_type, self.config.account_no
        )

    async def _place_buy_via_broker(
        self, stock_code: str, quantity: int, price: float
    ) -> bool:
        """BrokerAdapter.buy() 호출"""
        adapter = self._get_broker_adapter()
        if not adapter:
            logger.error("[Engine] 브로커 어댑터 미연결 — 매수 불가")
            return False
        try:
            result: OrderResult = await adapter.buy(stock_code, quantity, price)
            if result.success:
                logger.info(
                    f"[Engine] 매수 체결: {stock_code} {quantity}주 "
                    f"@{price:,.0f}원 → 주문번호 {result.order_no}"
                )
            else:
                logger.warning(f"[Engine] 매수 거부: {stock_code} — {result.message}")
            return result.success
        except Exception as e:
            logger.error(f"[Engine] 매수 주문 예외: {stock_code} — {e}", exc_info=True)
            return False

    async def _place_sell_via_broker(
        self, stock_code: str, quantity: int, price: float
    ) -> bool:
        """BrokerAdapter.sell() 호출"""
        adapter = self._get_broker_adapter()
        if not adapter:
            logger.error("[Engine] 브로커 어댑터 미연결 — 매도 불가")
            return False
        try:
            result: OrderResult = await adapter.sell(stock_code, quantity, price)
            if result.success:
                logger.info(
                    f"[Engine] 매도 체결: {stock_code} {quantity}주 "
                    f"@{price:,.0f}원 → 주문번호 {result.order_no}"
                )
            else:
                logger.warning(f"[Engine] 매도 거부: {stock_code} — {result.message}")
            return result.success
        except Exception as e:
            logger.error(f"[Engine] 매도 주문 예외: {stock_code} — {e}", exc_info=True)
            return False

    async def _execute_buy_order(self, signal: BuySignal) -> bool:
        """
        매수 주문 실행
        dry_run 모드: 시뮬레이션 | 실전 모드: BrokerAdapter API 호출
        """
        if self.config.dry_run:
            logger.info(
                f"[Engine][DRY-RUN] 매수 주문: {signal.stock_code} "
                f"{signal.round_no}차 {signal.buy_quantity}주 @{signal.buy_price:,.0f}원"
            )
            return True

        return await self._place_buy_via_broker(
            signal.stock_code, signal.buy_quantity, signal.buy_price
        )

    async def _execute_sell_order(self, signal: SellSignal) -> bool:
        """
        매도 주문 실행
        dry_run 모드: 시뮬레이션 | 실전 모드: BrokerAdapter API 호출
        """
        if self.config.dry_run:
            logger.info(
                f"[Engine][DRY-RUN] 매도 주문: {signal.stock_code} "
                f"{signal.sell_quantity}주 @{signal.current_price:,.0f}원 [{signal.sell_reason}]"
            )
            return True

        return await self._place_sell_via_broker(
            signal.stock_code, signal.sell_quantity, signal.current_price
        )

    def _log_event(self, event_type: str, data: dict[str, Any]) -> None:
        """실행 로그 기록"""
        entry: dict[str, Any] = {
            "event": event_type,
            "time": datetime.now().isoformat(),
            **data,
        }
        self._execution_log.append(entry)
        if len(self._execution_log) > self._max_log_size:
            self._execution_log.pop(0)

    # ── 엔진 제어 ─────────────────────────────────────────────────────────

    async def start(self) -> None:
        """엔진 시작"""
        if self._running:
            logger.warning("[Engine] 이미 실행 중")
            return
        self._running = True
        logger.info(f"[Engine] 시스템 트레이딩 엔진 시작 (dry_run={self.config.dry_run})")
        await self.scheduler.run()
        self._running = False

    def stop(self) -> None:
        """엔진 정지"""
        self.scheduler.stop()
        self._running = False
        logger.info("[Engine] 시스템 트레이딩 엔진 정지")

    def get_status(self) -> dict[str, Any]:
        """전체 엔진 상태 반환"""
        return {
            "engine": {
                "running": self._running,
                "dry_run": self.config.dry_run,
                "watchlist": self.config.watchlist,
                "recent_events": self._execution_log[-10:],
            },
            "scheduler": self.scheduler.get_status(),
            "buy_strategy": self.buy_strategy.get_status(),
            "sell_strategy": self.sell_strategy.get_status(),
            "counterattack": self.counterattack.get_status(),
            "risk_manager": self.risk_manager.get_status(),
        }


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    config = EngineConfig(
        buy=BuyConfig(
            drop_rates=[3.0, 5.0, 7.0, 10.0, 13.0],
            multipliers=[1.0, 1.5, 2.0, 3.0, 5.0],
            max_rounds=5,
            base_amount=100_000,
            ai_mode=False,
            consecutive_buy_block=False,
        ),
        sell=SellConfig(
            target_profit_pct=2.0,
            max_hold_minutes=60,
            split_sell_count=2,
            split_sell_interval=5,
            stop_loss_pct=5.0,
            repeat_trading=True,
        ),
        risk=RiskConfig(
            daily_loss_limit=300_000,
            per_stock_limit=1_000_000,
            max_concurrent_stocks=5,
        ),
        watchlist=[],
        tick_interval=0.5,
        dry_run=True,
    )

    engine = StrategyEngine(config)

    engine.add_watchlist("005930", "삼성전자")
    engine.update_stock_info(StockInfo(
        code="005930", name="삼성전자",
        current_price=70_000, prev_close=72_000, open_price=71_000,
    ))

    engine.update_price("005930", 69_700)

    async def run_test() -> None:
        now = datetime.now().replace(hour=10, minute=0)
        engine.scheduler._market_state = MarketState.TRADING
        await engine._on_tick(now, 1)
        print("\n📊 Engine Status:")
        status = engine.get_status()
        print(f"  감시종목: {status['engine']['watchlist']}")
        print(f"  최근이벤트: {status['engine']['recent_events']}")
        print(f"  보유포지션: {status['sell_strategy']['positions']}")
        print(f"  리스크 현황: {status['risk_manager']['daily']}")

    asyncio.run(run_test())
