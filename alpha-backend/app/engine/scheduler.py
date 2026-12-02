"""
시스템 트레이딩 스케줄러
- 운영 시간: 09:05 ~ 15:20 (KST)
- 시장 이벤트 관리: 장 시작/종료/점심시간
- 자동 시작/정지
- 틱 기반 이벤트 루프
"""

from __future__ import annotations
import asyncio
import logging
from datetime import datetime, time, timedelta, timezone
from enum import Enum, auto
from typing import Callable, Optional

logger = logging.getLogger(__name__)

# 장 운영시간은 KST 기준 상수(MARKET_OPEN 등)와 비교한다. 서버(Render 컨테이너)는
# TZ 미설정 시 UTC 라 naive datetime.now() 로 비교하면 장 판정이 9시간 어긋난다.
# 앰비언트 TZ 설정에 의존하지 않도록 KST 를 명시한다
# (scheduled_strategy_engine._KST 와 동일 규약).
KST = timezone(timedelta(hours=9))


def _now_kst() -> datetime:
    """현재 KST '벽시계' 시각 — 컨테이너 TZ 와 무관하게 항상 한국 시각.

    ★naive 로 반환한다(tzinfo 제거)★ — 이 값은 on_tick 콜백으로 흘러
    sell_strategy 등 레거시 엔진의 naive 시각(pos.buy_time = datetime.now())과
    직접 빼기 연산된다(sell_strategy.py `now - pos.buy_time`).
    tz-aware 를 넘기면 aware/naive 혼합으로 TypeError 가 난다.
    엔진 전체가 '로컬 벽시계' 규약이므로, 벽시계를 KST 로 올바르게 맞춰주는 것이
    최소 변경이면서 정확한 수정이다.
    """
    return datetime.now(timezone.utc).astimezone(KST).replace(tzinfo=None)


class MarketState(Enum):
    """시장 상태"""
    BEFORE_OPEN = auto()     # 장 시작 전 (09:05 이전)
    TRADING = auto()         # 매매 가능 (09:05 ~ 15:20)
    AFTER_CLOSE = auto()     # 장 마감 후 (15:20 이후)
    CLOSED = auto()          # 주말/공휴일


# ★2026-11-05 · 토니 승인 — 코인·해외코인(crypto/spot/futures) 24시간 상시가동★
#   `unified_registry.asset_class_for` 가 돌려주는 값 중 거래소가 실제로 24시간
#   열려 있는 셋만 담는다 — 업비트/빗썸/코인원(crypto), 바이낸스현물·코인베이스
#   등(spot), 바이낸스/OKX/바이비트 선물(futures). `us_stock`(미국장은 KRX와
#   다른 시간대)·`kr_futures`·`kr_options`(야간 연장거래)도 사실은 KRX 시간표가
#   틀리지만, 오늘 승인된 범위는 코인/해외코인뿐이다 — 그 셋은 **범위 밖**이라
#   추측으로 같이 고치지 않는다(별도 판단 필요).
ALWAYS_OPEN_ASSET_CLASSES = frozenset({"crypto", "spot", "futures"})


class TradingScheduler:
    """
    시스템 트레이딩 스케줄러
    
    KST 기준으로 장 운영 시간을 관리하고,
    전략 엔진의 틱 루프를 조율한다.
    """

    # 장 운영 시간 (KST)
    MARKET_OPEN: time = time(9, 5, 0)    # 09:05:00
    MARKET_CLOSE: time = time(15, 20, 0) # 15:20:00
    # 동시호가 시작 (매도 준비)
    CLOSING_AUCTION: time = time(15, 15, 0)  # 15:15:00

    def __init__(
        self,
        tick_interval: float = 1.0,  # 초
        on_tick: Optional[Callable] = None,
        on_market_open: Optional[Callable] = None,
        on_market_close: Optional[Callable] = None,
        asset_class: str = "stock",
    ):
        self.tick_interval = tick_interval
        self._on_tick = on_tick
        self._on_market_open = on_market_open
        self._on_market_close = on_market_close
        # ★2026-11-05★ 코인·해외코인(crypto/spot/futures)은 거래소가 24시간
        #   열려 있다 — `get_market_state` 가 이 값을 보고 요일·시각 계산을
        #   건너뛴다. 국내주식 등 그 밖의 자산군은 한 글자도 바뀌지 않는다.
        self.asset_class = (asset_class or "stock").lower()

        self._running = False
        self._market_state = MarketState.BEFORE_OPEN
        self._prev_market_state: Optional[MarketState] = None
        self._tick_count = 0
        self._start_time: Optional[datetime] = None
        # ── 루프가 «왜» 끝났는가 ─────────────────────────────────────────────
        # 아래 `run()` 은 장이 닫혀 있으면 `break` 로 스스로 끝난다. 그런데 그
        # 사실이 밖으로 새어 나가지 않아서, 위층(`reconcile_dead_runtimes`)은
        # 「task 가 done 이다」만 보고 **서버가 재시작했다**고 단정했다 —
        # 평일 15:20 이후·주말 내내 고객에게 나가던 거짓 사유다(§178).
        # 여기서 사실을 한 칸 남긴다. `None` 이면 '아직 끝나지 않았다·이유를
        # 모른다' 이고, 모르는 것을 아는 척하지 않는다.
        self._exit_reason: Optional[str] = None
        # ── 루프가 «언제» 끝났는가 ───────────────────────────────────────────
        # 사유만으로는 고객에게 할 말을 못 고른다. 끝난 날과 **정정한 날이 다를
        # 수 있기** 때문이다 — 추석 15:20 에 끝난 인스턴스를 다음 영업일 아침에
        # 목록으로 열면 정정은 그때 난다. 그 자리에서 '오늘' 을 기준으로 휴장일을
        # 판정하면 **영업일을 휴장이라고 말하게 된다.** 끝난 그 시각을 여기서
        # 한 칸 남긴다. `None` 이면 '모른다' 이고, 모르는 것은 말하지 않는다.
        self._exit_at: Optional[datetime] = None

    # 장이 닫혀 있어 오늘 몫을 마치고 스스로 끝난 것.
    EXIT_MARKET_CLOSED = "market_closed"

    @property
    def is_running(self) -> bool:
        return self._running

    @property
    def market_state(self) -> MarketState:
        return self._market_state

    @property
    def exit_reason(self) -> Optional[str]:
        """루프가 끝난 사유. 아직 돌고 있거나 사유를 모르면 `None`."""
        return self._exit_reason

    @property
    def exit_at(self) -> Optional[datetime]:
        """루프가 끝난 시각(KST). 아직 돌고 있거나 모르면 `None`."""
        return self._exit_at

    def get_market_state(self, now: Optional[datetime] = None) -> MarketState:
        """현재 시장 상태 계산 (now 미지정 시 KST 기준)"""
        # ★2026-11-05★ 24시간 거래소(코인/해외코인)는 요일·시각을 보지 않는다 —
        #   주말에도 연다. 아래 요일·시각 계산 자체를 건너뛴다.
        if self.asset_class in ALWAYS_OPEN_ASSET_CLASSES:
            return MarketState.TRADING

        if now is None:
            now = _now_kst()

        # 주말 체크 (0=월요일, 6=일요일)
        if now.weekday() >= 5:
            return MarketState.CLOSED

        current_time = now.time()

        if current_time < self.MARKET_OPEN:
            return MarketState.BEFORE_OPEN
        elif current_time <= self.MARKET_CLOSE:
            return MarketState.TRADING
        else:
            return MarketState.AFTER_CLOSE

    def is_trading_hours(self, now: Optional[datetime] = None) -> bool:
        """매매 가능 시간 여부"""
        return self.get_market_state(now) == MarketState.TRADING

    def is_closing_auction(self, now: Optional[datetime] = None) -> bool:
        """동시호가 시간 여부 (15:15~15:20 KST)"""
        if now is None:
            now = _now_kst()
        t = now.time()
        return self.CLOSING_AUCTION <= t <= self.MARKET_CLOSE

    def seconds_to_open(self, now: Optional[datetime] = None) -> float:
        """장 시작까지 남은 초 (KST 기준)"""
        if now is None:
            now = _now_kst()
        open_dt = now.replace(hour=9, minute=5, second=0, microsecond=0)
        delta = (open_dt - now).total_seconds()
        return max(0.0, delta)

    def seconds_to_close(self, now: Optional[datetime] = None) -> float:
        """장 마감까지 남은 초 (KST 기준)"""
        if now is None:
            now = _now_kst()
        close_dt = now.replace(hour=15, minute=20, second=0, microsecond=0)
        delta = (close_dt - now).total_seconds()
        return max(0.0, delta)

    async def run(self) -> None:
        """
        비동기 스케줄러 메인 루프
        매 tick_interval 마다 콜백 실행.
        """
        self._running = True
        self._start_time = _now_kst()
        self._exit_reason = None    # 다시 도는 동안은 지난 회의 사유를 남기지 않는다
        self._exit_at = None
        logger.info(f"[Scheduler] 시스템 트레이딩 스케줄러 시작 (틱={self.tick_interval}초)")

        try:
            while self._running:
                now = _now_kst()
                new_state = self.get_market_state(now)

                # 상태 변화 이벤트 처리
                if new_state != self._market_state:
                    await self._handle_state_change(new_state, now)
                    self._market_state = new_state

                # 매매 가능 시간에만 틱 실행
                if self._market_state == MarketState.TRADING:
                    self._tick_count += 1
                    if self._on_tick:
                        try:
                            if asyncio.iscoroutinefunction(self._on_tick):
                                await self._on_tick(now, self._tick_count)
                            else:
                                self._on_tick(now, self._tick_count)
                        except Exception as e:
                            logger.error(f"[Scheduler] 틱 콜백 오류: {e}", exc_info=True)
                elif self._market_state == MarketState.BEFORE_OPEN:
                    remaining = self.seconds_to_open(now)
                    if int(remaining) % 60 == 0:  # 1분마다 로그
                        logger.info(f"[Scheduler] 장 시작까지 {remaining/60:.0f}분")
                elif self._market_state == MarketState.AFTER_CLOSE:
                    logger.debug(f"[Scheduler] 장 마감. 오늘 틱 수={self._tick_count}")
                    self._exit_reason = self.EXIT_MARKET_CLOSED
                    self._exit_at = now
                    break  # 장 마감 후 루프 종료
                elif self._market_state == MarketState.CLOSED:
                    logger.info("[Scheduler] 장 휴무일. 다음 영업일에 재시작.")
                    self._exit_reason = self.EXIT_MARKET_CLOSED
                    self._exit_at = now
                    break

                await asyncio.sleep(self.tick_interval)

        except asyncio.CancelledError:
            logger.info("[Scheduler] 스케줄러 취소됨")
        finally:
            self._running = False
            logger.info(f"[Scheduler] 스케줄러 종료 (총 틱={self._tick_count})")

    async def _handle_state_change(self, new_state: MarketState, now: datetime) -> None:
        """시장 상태 변화 처리"""
        old_state = self._market_state
        logger.info(f"[Scheduler] 상태 변경: {old_state.name} → {new_state.name}")

        if new_state == MarketState.TRADING:
            logger.info("🔔 [Scheduler] 장 시작! 시스템 트레이딩 활성화")
            if self._on_market_open:
                try:
                    if asyncio.iscoroutinefunction(self._on_market_open):
                        await self._on_market_open(now)
                    else:
                        self._on_market_open(now)
                except Exception as e:
                    logger.error(f"[Scheduler] 장 시작 콜백 오류: {e}")

        elif new_state in (MarketState.AFTER_CLOSE, MarketState.CLOSED):
            logger.info("🔕 [Scheduler] 장 마감! 시스템 트레이딩 비활성화")
            if self._on_market_close:
                try:
                    if asyncio.iscoroutinefunction(self._on_market_close):
                        await self._on_market_close(now)
                    else:
                        self._on_market_close(now)
                except Exception as e:
                    logger.error(f"[Scheduler] 장 마감 콜백 오류: {e}")

    def stop(self) -> None:
        """스케줄러 정지"""
        self._running = False
        logger.info("[Scheduler] 정지 요청")

    def get_status(self) -> dict:
        """스케줄러 상태 반환 (KST 기준)"""
        now = _now_kst()
        return {
            "running": self._running,
            "market_state": self._market_state.name,
            "tick_count": self._tick_count,
            "tick_interval": self.tick_interval,
            "is_trading_hours": self.is_trading_hours(now),
            "is_closing_auction": self.is_closing_auction(now),
            "seconds_to_open": self.seconds_to_open(now),
            "seconds_to_close": self.seconds_to_close(now),
            "start_time": self._start_time.isoformat() if self._start_time else None,
            "now": now.isoformat(),
            "weekday": now.strftime("%A"),
            "schedule": {
                "open": str(self.MARKET_OPEN),
                "close": str(self.MARKET_CLOSE),
                "closing_auction": str(self.CLOSING_AUCTION),
            },
        }


# ── [시작] 을 누르기 전에 «이 실행이 곧 끝날 자리인가» ──────────────────────
# ★왜 여기 있나(2026-09-17 · BACKLOG P00 ① 조각)★ 위 `run()` 은 AFTER_CLOSE·CLOSED
#   에서 `break` 한다. 그래서 그 시간대에 고객이 [▶ 시작] 을 누르면 엔진은 **같은
#   초에** 스스로 끝나고, 다음 화면 조회에서 `reconcile_dead_runtimes` 가 '중지' 로
#   정정하면서 그 인스턴스의 예약매매 전략까지 함께 일시정지한다. 고객이 보는 것은
#   「시작했습니다」 → (몇 초 뒤) 「중지」 뿐이었다.
#   사유 쪽은 이미 사실대로 고쳤지만(`b451b5a4d`), 그것은 **끝난 뒤에** 하는 말이다.
#   누르기 전·직후에 같은 사실을 말하려면 판정이 필요한데, 그 판정을 화면이
#   요일·시각으로 다시 계산하면 **두 벌**이 된다(위 시간표 상수가 바뀌면 한쪽만
#   낡는다). 그래서 스케줄러 자신이 한 줄로 답한다.
#
# ★휴장일(2026-09-17 · BACKLOG P00 ①-1ᶠ)★ `get_market_state` 는 여전히 `weekday() >= 5`
#   만 본다 — 엔진 «동작» 은 한 줄도 바꾸지 않는다(② 는 회장님 판단 대기). 그래서 평일
#   공휴일에는 엔진이 09:05~15:20 을 그대로 돈다. 종전에는 그 시간대에 이 함수들이
#   **아무 말도 하지 않았다** — 추석(2026-09-24·25)에 앱을 연 고객은 초록 ✓ 「시작
#   했습니다」만 보고 하루 종일 '가동중' 을 지켜보게 된다. 국내 증시는 닫혀 있어
#   국내주식은 한 건도 체결되지 않는데 서버는 그것을 **알면서**(`market_holidays`)
#   말하지 않았다. 알면서 말하지 않는 것도 거짓이다(§178).
#   달력은 지어내지 않고 `market_holidays` 한 벌을 그대로 쓴다 — 모르는 해면
#   `holiday_name` 이 `None` 을 주고, 그때는 종전대로 침묵한다.

# 시간표를 글자로 베끼지 않는다 — 상수가 바뀌면 이 문장도 같이 바뀐다.
_ENGINE_WINDOW = (
    f"평일 {TradingScheduler.MARKET_OPEN.strftime('%H:%M')}"
    f"~{TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}(KST)"
)

# 같은 「닫혀 있다」여도 고객이 다음에 할 일이 다르다 — 오늘 저녁이면 내일 아침,
# 주말이면 월요일이다. 그 갈림만 머리말로 갈라 적는다.
_CLOSED_START_LEAD = {
    MarketState.AFTER_CLOSE: "오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다",
    MarketState.CLOSED: "주말에는 매매 엔진이 돌지 않습니다",
}

# ★계좌 종류를 가리지 않는다(2026-09-17 · BACKLOG P00 ①-1ᵈ)★ 위 머리말은 KRX 이야기로
#   읽힌다 — 코인 계좌를 가진 고객은 「거래소는 24시간인데 나랑은 상관없겠지」로 읽고
#   그대로 [▶ 시작] 을 눌렀다. 그런데 `RuntimeInstance._run_loop` 은 자산군을 보지 않고
#   늘 `StrategyEngine` 을 만들고, 그 엔진은 이 스케줄러를 문다 — 업비트·미국주식 계좌로
#   만든 인스턴스도 **같은 초에** 끝난다. 알면서 말하지 않는 것도 거짓이다(§178).
#
# ★2026-11-05 · 토니 승인 — 위 문단은 이제 코인·해외코인(crypto/spot/futures)에는
#   거짓이다★ 그 셋은 `ALWAYS_OPEN_ASSET_CLASSES` 로 24시간 상시가동으로 바뀌어
#   더 이상 KRX 시간표로 끝나지 않는다(`_closed_note` 가 그 자산군이면 `None` 을
#   돌려준다 — 이 쪽지 자체가 안 선다). 아래 `_ALL_ASSET_CLASSES` 문장은 **그 셋을
#   뺀 나머지**(국내주식·`us_stock`·`kr_futures`·`kr_options`)에만 여전히 사실이다.
#   `us_stock`·`kr_futures`·`kr_options` 는 사실은 이 문장이 틀렸다는 것도 알지만
#   오늘 승인 범위가 코인/해외코인뿐이라 **범위 밖**으로 남겨 둔다(별도 판단 필요).
_ALL_ASSET_CLASSES = (
    "이 시간표는 계좌 종류와 상관없이 같습니다 — 코인 거래소는 24시간 열려 있고 "
    "미국 주식은 밤에 열리지만, 그 계좌로 만든 인스턴스도 같은 시간에만 돕니다."
)

# 같은 사실을 «누른 뒤» 와 «누르기 전» 에 말할 때 시제만 다르다. 머리말·시간표는
# 위 한 벌을 그대로 쓰고 이 꼬리만 가른다 — 두 벌로 적으면 한쪽만 낡는다.
_CLOSED_TAIL_PRESSED = (
    "방금 켠 실행은 곧 스스로 끝나고 목록이 '중지' 로 돌아갑니다"
    "(서버 이상이 아닙니다). 이 인스턴스에 돌고 있는 예약매매 전략이 있으면 "
    "그때 함께 일시정지되고, 자동으로 재개되지 않습니다. "
    "다음 장 시작 뒤에 다시 눌러 주세요."
)
# ★버튼 이름은 «두 기기 모두에 실재하는» 글자여야 한다(2026-09-20 · BACKLOG ᵈʳᵛ-n¹)★
#   이 쪽지들은 PC(`alpha-desktop/src/lib/engineWindowNotice.ts`)와
#   폰(`alpha-mobile/src/lib/engineWindowNotice.ts`)이 **글자 그대로** 화면에 건다.
#   그런데 그 버튼에 실제로 적힌 글자는 기기마다 다르다 —
#   PC 는 `▶ 시작`(`UnifiedDashboard.tsx`), 폰은 `시작`(`app/(tabs)/instances.tsx`).
#   여태 서버가 `[▶ 시작]` 이라고 적어 보내서, 폰으로만 쓰는 고객은 목록 위 경고가
#   가리키는 이름의 버튼을 화면에서 못 찾았다. 서버는 어느 기기가 읽을지 모르므로
#   **두 기기에 다 있는 글자**만 적는다(PC 버튼은 이 글자를 품고 있고, 폰 버튼은 이
#   글자 그대로다). 기기별 이름을 적어야 하는 자리는 프론트가 제 상수로 적는다
#   (`mockResetVerdict.DEFAULT_START_LABEL` 이 그 규약이다).
START_BUTTON = "[시작]"

# ★멈추는 버튼의 이름은 «중지» 다 — «정지» 가 아니다(2026-09-20 · BACKLOG ᵈʳᵛ-o¹)★
#   위와 같은 이유로 서버가 적어 보내는 «멈춰라» 안내도 두 기기에 다 있는 글자여야
#   한다. 계좌를 멈추는 버튼에 실제로 적힌 글자는
#   PC `⏹ 중지`(`UnifiedDashboard.tsx`) · 폰 `중지`(`app/(tabs)/instances.tsx`) 다 —
#   «정지» 라고 적힌 계좌 버튼은 **두 기기 어디에도 없다**(스나이퍼 화면의
#   `⏹ 정지`·`봇 정지` 는 봇을 멈추는 다른 버튼이다).
STOP_BUTTON = "[중지]"

# 아직 «누르지 않은» 고객에게 하는 말 — 「방금 켠 실행」이라고 하면 켜지도 않은
# 실행을 켰다고 말하는 것이다(§178).
_CLOSED_TAIL_BEFORE = (
    f"지금 {START_BUTTON} 을 눌러도 그 실행은 곧 스스로 끝나고 목록이 '중지' 로 "
    "돌아갑니다(서버 이상이 아닙니다). 그 계좌에 돌고 있는 예약매매 전략이 있으면 "
    "그때 함께 일시정지되고, 자동으로 재개되지 않습니다. "
    "다음 장 시작 뒤에 눌러 주세요."
)


#: ★세 곳이 같은 글자를 쓰게 만드는 한 벌★ 「누르기 전」·「누른 뒤」 두 쪽지와,
#: 나중에 목록에 붙는 **정정 사유**(`instance_manager._market_closed_stop_notice`)가
#: 같은 시간표를 말한다. 세 벌로 적으면 한쪽만 낡는다 — 실제로 그렇게 됐었다
#: (2026-09-17 · 정정 사유만 `_ALL_ASSET_CLASSES` 를 못 받아 KRX 이야기로 읽혔다).
ENGINE_WINDOW_LINE = f"매매 엔진은 {_ENGINE_WINDOW}에만 돕니다. {_ALL_ASSET_CLASSES}"


# ── 평일인데 국내 증시가 쉬는 날 ─────────────────────────────────────────────
# 엔진은 돈다(스케줄러는 요일만 본다). 그런데 살 시장이 없다 — 그 둘을 함께 말해야
# 사실이 된다. 「곧 끝납니다」는 여기서 거짓이라 꼬리를 따로 둔다.
_HOLIDAY_TAIL_PRESSED = (
    f"방금 켠 실행은 곧 끝나지 않고 오늘 {TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}"
    "(KST)까지 '가동중' 으로 남습니다 — 다만 국내 증시가 열리지 않아 국내주식은 "
    "오늘 한 건도 체결되지 않습니다. 그 시각에 실행은 스스로 끝나고 목록이 '중지' 로 "
    "돌아가면서, 이 인스턴스에 돌고 있는 예약매매 전략도 함께 일시정지됩니다"
    "(자동으로 재개되지 않습니다)."
)
_HOLIDAY_TAIL_BEFORE = (
    f"지금 {START_BUTTON} 을 눌러도 그 실행은 오늘 {TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}"
    "(KST)까지 '가동중' 으로만 남습니다 — 국내 증시가 열리지 않아 국내주식은 "
    "오늘 한 건도 체결되지 않습니다. 그 시각에 실행은 스스로 끝나고 목록이 '중지' 로 "
    "돌아가면서, 그 계좌에 돌고 있는 예약매매 전략도 함께 일시정지됩니다"
    "(자동으로 재개되지 않습니다)."
)


# ── 평일인데 국내 증시가 «아직» 안 열린 날 ───────────────────────────────────
# ★왜 따로 있나(2026-09-17 · BACKLOG P00 ①-1ᵍ¹)★ 수능일 KRX 는 10:00 개장인데
#   엔진 창은 09:05 시작이다. 그 55분은 엔진이 돌면서 국내주식이 한 건도 체결되지
#   않는 자리인데, 여태 **아무 말도 하지 않았다** — 고객은 '가동중' 만 보고 체결이
#   없는 이유를 모른다. 휴장일과 성질은 같지만 꼬리가 다르다: 휴장일은 「오늘 한
#   건도」지만 여기는 **개장하면 체결된다.** 「오늘 안 됩니다」라고 하면 그것도
#   거짓이다(§178).
#   시각은 글자로 베끼지 않는다 — `market_holidays` 표에서 받아 채운다.
_SPECIAL_PRE_OPEN_TAIL_PRESSED = (
    f"방금 켠 실행은 곧 끝나지 않고 오늘 {TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}"
    "(KST)까지 '가동중' 으로 남습니다 — 다만 국내 증시가 {open}(KST)에 열려서 "
    "그때까지는 국내주식이 한 건도 체결되지 않습니다.{late} 그 시각에 실행은 스스로 "
    "끝나고 목록이 '중지' 로 돌아가면서, 이 인스턴스에 돌고 있는 예약매매 전략도 "
    "함께 일시정지됩니다(자동으로 재개되지 않습니다)."
)
_SPECIAL_PRE_OPEN_TAIL_BEFORE = (
    f"지금 {START_BUTTON} 을 눌러도 그 실행은 오늘 {TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}"
    "(KST)까지 '가동중' 으로만 남습니다 — 국내 증시가 {open}(KST)에 열려서 "
    "그때까지는 국내주식이 한 건도 체결되지 않습니다.{late} 그 시각에 실행은 스스로 "
    "끝나고 목록이 '중지' 로 돌아가면서, 그 계좌에 돌고 있는 예약매매 전략도 "
    "함께 일시정지됩니다(자동으로 재개되지 않습니다)."
)


def _ro(word: str) -> str:
    """받침에 맞는 조사 — 「신정으로」·「추석 연휴로」·「한글날로」.

    ★왜 계산하나★ 「(으)로」로 적으면 고객이 읽는 한 줄에 괄호가 그대로 남는다.
    휴장일 이름은 `market_holidays` 표에서 오고 해마다 늘어난다 — 손으로 고를 수 없다.
    """
    code = ord(word[-1]) - 0xAC00
    if 0 <= code <= 11171 and code % 28 in (0, 8):   # 받침 없음 또는 ㄹ
        return "로"
    return "으로"


def _holiday_lead(now: datetime) -> Optional[str]:
    """평일인데 국내 증시가 쉬는 날이면 그 사유 한 줄. 아니거나 모르는 해면 `None`.

    ★주말은 여기서 답하지 않는다★ 주말에는 이미 제 머리말이 있고(`_CLOSED_START_LEAD`),
    연휴가 주말과 겹쳤다고 「오늘은 추석 연휴로 휴장」이라고 바꿔 말하면 고객이 다음에
    할 일(월요일에 다시 누르기)이 흐려진다.
    """
    if now.weekday() >= 5:
        return None
    from app.services import market_holidays   # 순환 임포트 방지 — 호출 시점에만
    name = market_holidays.holiday_name("kr_stock", now.date())
    if not name:
        return None
    return f"오늘은 {name}{_ro(name)} 국내 증시가 휴장입니다"


# ── 평일인데 국내 증시 시간표가 «그 날만» 다른 날(수능) ───────────────────────
# ★왜 생겼나(2026-09-17 · BACKLOG P00 ①-1ᵍ)★ 엔진 시간표(09:05~15:20)는 고정인데
#   수능일 KRX 는 **10:00~16:30** 이다(`market_holidays._KR_SPECIAL` — `market_hours`·
#   `venues`·`realtime_quote_streamer` 가 이미 그 표를 쓴다). 그래서 그 날
#   **15:20~16:30 은 장이 열려 있는데 엔진만 끝난** 시간대인데, 그 자리에서 쪽지가
#   「오늘 장이 마감되어」라고 했다 — 아직 열려 있는 장을 닫혔다고 말한 것이다(§178).
#   달력은 지어내지 않고 `market_holidays` 한 벌을 그대로 쓴다 — 모르는 해면
#   `special_hours` 가 `None` 을 주고, 그때는 종전 머리말 그대로다.

def _hhmm(minutes: int) -> str:
    """분 단위 시각을 고객이 읽는 「10:00」 꼴로. 시간표를 글자로 베끼지 않는다."""
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _special_hours_lead(now: datetime) -> Optional[str]:
    """그 날 국내 증시 시간표가 평소와 다르고 **지금이 그 장 안**이면 사실 한 줄.

    아니면 `None` — 그때는 종전 머리말이 사실이라 한 글자도 바꾸지 않는다.

    ★「장중입니다」는 정말 장중일 때만 말한다(§178)★ 수능일 09:05~10:00 은 엔진은
    도는데 장은 **아직 안 열린** 자리다. 거기서 「지금도 장중」이라고 하면 방금
    고치는 그 거짓말을 방향만 바꿔 되풀이하는 것이다 — 그 자리는 종전대로 침묵한다
    (말할지 말지는 따로 잰다 · BACKLOG ①-1ᵍ¹).
    """
    if now.weekday() >= 5:
        return None
    from app.services import market_holidays   # 순환 임포트 방지 — 호출 시점에만
    sp = market_holidays.special_hours("kr_stock", now.date())
    if not sp:
        return None
    name, open_min, close_min = sp
    minutes_now = now.hour * 60 + now.minute
    if not (open_min <= minutes_now < close_min):
        return None
    return (
        f"오늘은 {name}{_ro(name)} 국내 증시가 "
        f"{_hhmm(open_min)}~{_hhmm(close_min)}(KST)에 열려 지금도 장중입니다"
    )


def _dur(minutes: int) -> str:
    """분 수를 고객이 읽는 「1시간 10분」 꼴로. 표가 바뀌면 이 값도 같이 바뀐다."""
    h, m = divmod(minutes, 60)
    if h and m:
        return f"{h}시간 {m}분"
    return f"{h}시간" if h else f"{m}분"


def _special_hours_pre_open_lead(now: datetime) -> Optional[tuple]:
    """그 날 개장이 늦춰졌고 **지금이 그 개장 전**이면 `(머리말, 개장시각, 꼬리채움)`.

    아니면 `None` — 그때는 할 말이 없어 종전대로 침묵한다.

    ★`_special_hours_lead` 와 무엇이 다른가★ 저쪽은 **장 안**을 말한다(「지금도
    장중입니다」). 여기는 **장 앞**이다 — 수능일 09:05~10:00 은 엔진이 돌면서
    국내주식이 한 건도 체결되지 않는 자리다. 여태 그 자리는 아무 말도 하지
    않았다(BACKLOG P00 ①-1ᵍ¹).

    ★「오늘은 안 됩니다」라고 하지 않는다(§178)★ 휴장일과 달리 여기는 **개장하면
    체결된다.** 휴장일 꼬리를 그대로 쓰면 되는 것을 안 된다고 말하는 것이다.

    ★모르면 `None`★ 주말 · 특례일이 아닌 날 · 달력이 모르는 해(2029~) ·
    이미 개장한 뒤. 넷 다 한 글자도 바꾸지 않는다.
    """
    if now.weekday() >= 5:
        return None
    from app.services import market_holidays   # 순환 임포트 방지 — 호출 시점에만
    sp = market_holidays.special_hours("kr_stock", now.date())
    if not sp:
        return None
    name, open_min, close_min = sp
    if now.hour * 60 + now.minute >= open_min:
        return None
    # 엔진이 장 마감보다 «먼저» 끝나는 날에만 그 사실을 덧붙인다. 아닌 해가 표에
    # 붙으면 이 문장은 저절로 빠진다 — 지어내지 않는다.
    engine_close = (
        TradingScheduler.MARKET_CLOSE.hour * 60 + TradingScheduler.MARKET_CLOSE.minute
    )
    late = ""
    if engine_close < close_min:
        late = (
            f" 오늘은 국내 증시가 {_hhmm(close_min)}(KST)까지 열려 있지만 매매 엔진은 "
            f"{TradingScheduler.MARKET_CLOSE.strftime('%H:%M')}에 끝나므로, 그 뒤 "
            f"{_dur(close_min - engine_close)}은 장이 열려 있어도 매매하지 않습니다."
        )
    lead = (
        f"오늘은 {name}{_ro(name)} 국내 증시가 "
        f"{_hhmm(open_min)}~{_hhmm(close_min)}(KST)에 열려 지금은 아직 개장 전입니다"
    )
    return lead, _hhmm(open_min), late


def holiday_stop_lead(day) -> Optional[str]:
    """**끝난 그 날**이 평일 휴장일이었으면 지난 일로 말하는 머리말. 아니면 `None`.

    ★`_holiday_lead` 와 무엇이 다른가★ 저쪽은 고객이 «지금» 누르려는 순간을
    말한다(「오늘은 … 휴장입니다」). 이쪽은 인스턴스가 이미 끝난 «과거의 하루» 를
    말한다 — 끝난 날과 그것을 정정한 날이 다를 수 있어서, 「오늘」이라고 하면
    영업일을 휴장이라고 말하게 된다. 그래서 날짜를 **박아서** 말한다.

    ★모르면 `None`★ 주말(주말은 휴장일 이름이 아니라 그냥 주말이다) · 달력이
    모르는 해(2029~) · 영업일. 셋 다 아무 말도 하지 않는다(§178).
    """
    from app.services import market_holidays   # 순환 임포트 방지 — 호출 시점에만
    d = getattr(day, "date", None)
    d = d() if callable(d) else day
    if d is None or d.weekday() >= 5:
        return None
    name = market_holidays.holiday_name("kr_stock", d)
    if not name:
        return None
    # 「24일은」 — 날짜는 언제나 '일' 로 끝나므로 조사는 계산할 것이 없다.
    return f"{d.month}월 {d.day}일은 {name}{_ro(name)} 국내 증시가 휴장이었습니다"


def special_hours_stop_lead(ended) -> Optional[str]:
    """엔진이 끝난 **그 시각에 국내 증시가 아직 열려 있었으면** 그 사실 한 줄.

    아니면 `None` — 그때는 종전 문구(「장이 마감되어」)가 사실이라 한 글자도 바꾸지
    않는다.

    ★`holiday_stop_lead` 와 무엇이 다른가★ 저쪽은 **날짜만** 본다(그 날은 장이 아예
    열리지 않았다). 여기는 **시각까지** 봐야 한다 — 수능일 KRX 는 10:00~16:30 인데
    엔진 창은 09:05~15:20 으로 고정이라, 그 날 15:20 에 끝난 인스턴스는 **장이 아직
    한 시간 십 분 남은 자리**에서 끝난 것이다. 거기에 「장이 마감되어」를 붙이면
    열려 있는 장을 닫혔다고 말하는 것이다(§178 · BACKLOG P00 ①-1ᵍ²).

    ★모르면 `None`★ 주말 · 특례일이 아닌 날 · 달력이 모르는 해(2029~) ·
    시각이 그 날 장 밖(개장 전이거나 이미 마감 뒤)일 때. 넷 다 아무 말도 하지 않는다.
    """
    if not isinstance(ended, datetime) or ended.weekday() >= 5:
        return None
    from app.services import market_holidays   # 순환 임포트 방지 — 호출 시점에만
    sp = market_holidays.special_hours("kr_stock", ended.date())
    if not sp:
        return None
    name, open_min, close_min = sp
    if not (open_min <= ended.hour * 60 + ended.minute < close_min):
        return None
    return (
        f"{ended.month}월 {ended.day}일은 {name}{_ro(name)} 국내 증시가 "
        f"{_hhmm(open_min)}~{_hhmm(close_min)}(KST)에 열렸습니다"
    )


def _closed_note(
    now: Optional[datetime],
    tail: str,
    holiday_tail: str,
    pre_open_tail: Optional[str] = None,
    asset_class: Optional[str] = None,
) -> Optional[dict]:
    """고객이 지금 [▶ 시작] 을 눌렀을 때 «할 말이 있는가». 없으면 `None`.

    할 말이 있는 자리는 셋이다 —
      · 엔진이 첫 바퀴에 끝나는 자리(장 마감 뒤·주말) → `tail`
      · 엔진은 도는데 **국내 증시가 쉬는 날**(평일 공휴일) → `holiday_tail`
      · 엔진은 도는데 **국내 증시가 아직 안 열린 날**(수능일 09:05~10:00)
        → `pre_open_tail`(그 날 시각을 받아 채운다)

    ★2026-11-05★ `asset_class` 가 24시간 거래소(코인·해외코인)면 이 경고 자체가
    거짓이다 — 그 엔진은 이제 곧 끝나지 않는다. 요일·시각을 보기도 전에 `None`
    으로 답한다. `asset_class` 를 모르면(`None`) 종전처럼 국내주식 시간표로 답한다.
    """
    if (asset_class or "").lower() in ALWAYS_OPEN_ASSET_CLASSES:
        return None

    at = now if now is not None else _now_kst()
    state = TradingScheduler().get_market_state(at)
    holiday = _holiday_lead(at)
    lead = _CLOSED_START_LEAD.get(state)
    if lead is None:
        # 장중·장 시작 전 — 루프는 끝나지 않는다. 할 말이 있는 날에만 답한다.
        if holiday is not None:
            return {
                "state": "holiday",
                "note": f"{holiday} — {ENGINE_WINDOW_LINE} {holiday_tail}",
            }
        pre = _special_hours_pre_open_lead(at) if pre_open_tail else None
        if pre is None:
            return None
        pre_lead, open_txt, late = pre
        return {
            "state": "special_pre_open",
            "note": (
                f"{pre_lead} — {ENGINE_WINDOW_LINE} "
                + pre_open_tail.format(open=open_txt, late=late)
            ),
        }
    return {
        "state": state.name.lower(),
        # 휴장일 저녁에 「오늘 장이 마감되어」라고 하면 열린 적 없는 장이 열렸던
        # 것처럼 들린다 — 머리말만 갈고 나머지는 한 글자도 안 바뀐다.
        # 수능일 15:20~16:30 도 같다 — 그때는 장이 **아직 열려 있다**.
        "note": f"{holiday or _special_hours_lead(at) or lead} — {ENGINE_WINDOW_LINE} {tail}",
    }


def market_closed_start_note(
    now: Optional[datetime] = None, asset_class: Optional[str] = None,
) -> Optional[dict]:
    """방금 시작한 그 실행이 **곧 스스로 끝나는가**. 끝나지 않으면 `None`.

    Returns:
        `{"state": "after_close"|"closed", "note": "고객에게 그대로 보일 한 줄"}`
        또는 `None`(끝나지 않는다 = 할 말이 없다).

    ★장 시작 «전» 에는 아무 말도 하지 않는다★ BEFORE_OPEN 은 `break` 하지 않는다 —
    루프가 그대로 돌다가 09:05 에 매매를 시작한다. 그때 「곧 끝납니다」라고 말하면
    사실이 아닌 말로 고객을 돌려보내는 것이다.

    ★단, 평일 공휴일에는 `state="holiday"` 로 답한다★ 그날도 루프는 끝나지 않지만
    국내 증시가 닫혀 있어 국내주식이 한 건도 체결되지 않는다. 「곧 끝납니다」가 아니라
    그 사실을 말한다(`_HOLIDAY_TAIL_PRESSED`).

    ★`asset_class` 가 코인·해외코인(crypto/spot/futures)이면 애초에 `None`
    (2026-11-05)★ 그 자산군은 이제 24시간 상시가동이라 이 경고가 거짓이 된다.
    """
    return _closed_note(
        now, _CLOSED_TAIL_PRESSED, _HOLIDAY_TAIL_PRESSED,
        _SPECIAL_PRE_OPEN_TAIL_PRESSED, asset_class=asset_class,
    )


def market_closed_pre_start_note(
    now: Optional[datetime] = None, asset_class: Optional[str] = None,
) -> Optional[dict]:
    """아직 «누르지 않은» 고객에게 — 지금 누르면 곧 끝나는가. 아니면 `None`.

    ★왜 따로 있나(2026-09-17 · BACKLOG P00 ①-1ᵇ)★ 위 함수는 **누른 뒤** 쓰는 말이라
    「방금 켠 실행은」으로 시작한다. 화면에 상시로 서 있는 고지에 그 문장을 그대로
    쓰면 아무것도 누르지 않은 고객에게 켰다고 말하는 것이 된다. 판정(`get_market_state`)
    과 시간표(`_ENGINE_WINDOW`)·머리말은 **같은 한 벌**이고 꼬리만 시제가 다르다.

    ★`asset_class` 가 코인·해외코인(crypto/spot/futures)이면 애초에 `None`
    (2026-11-05)★ 위 함수와 같은 이유다.
    """
    return _closed_note(
        now, _CLOSED_TAIL_BEFORE, _HOLIDAY_TAIL_BEFORE,
        _SPECIAL_PRE_OPEN_TAIL_BEFORE, asset_class=asset_class,
    )


# ── Mock 테스트 ──────────────────────────────────────────────────────────────
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    tick_count = 0

    def on_tick(now, count):
        global tick_count
        tick_count = count
        if count % 5 == 0:
            print(f"  틱 #{count} @ {now.strftime('%H:%M:%S')}")

    def on_open(now):
        print(f"🔔 장 시작: {now}")

    def on_close(now):
        print(f"🔕 장 마감: {now} (총 틱={tick_count})")

    scheduler = TradingScheduler(
        tick_interval=0.1,
        on_tick=on_tick,
        on_market_open=on_open,
        on_market_close=on_close,
    )

    print("현재 상태:", scheduler.get_status())

    # 짧은 시뮬레이션 (실제로는 run() 사용)
    async def demo():
        # 상태 직접 테스트
        from datetime import datetime
        test_times = [
            datetime.now().replace(hour=8, minute=0),   # 장 시작 전
            datetime.now().replace(hour=9, minute=10),  # 장 중
            datetime.now().replace(hour=15, minute=25), # 장 마감
        ]
        for t in test_times:
            state = scheduler.get_market_state(t)
            print(f"  {t.strftime('%H:%M')} → {state.name}")

    asyncio.run(demo())
