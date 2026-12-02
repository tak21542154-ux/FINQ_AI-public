"""
코인 시스템 트레이딩 전략 엔진
=======================
4대 전략: Grid / DCA / Volatility Breakout / Momentum (RSI+MACD)

각 전략은 CoinStrategyRunner를 상속하며, run_cycle()을 1틱마다 호출한다.
CoinStrategyManager가 활성 전략들의 라이프사이클을 관리한다.
"""

import asyncio
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.adapters.crypto_base import CryptoExchangeAdapter, CryptoTicker, available_amount
from app.adapters.crypto_factory import get_crypto_exchange

logger = logging.getLogger(__name__)


#: [중지] 신호를 DB 에서 다시 확인하기 전에 주는 유예(초).
#:  왜 필요한가 — 시작 라우트는 `start_strategy()` 가 **돌아온 뒤에야**
#:  `is_active = True` 를 커밋한다(`crypto.py` start 라우트). 그런데 틱 루프는
#:  `start_strategy()` 안에서 이미 떠 있으므로, 유예가 없으면 첫 틱이 아직
#:  커밋되지 않은 `is_active=False` 를 읽고 **방금 켠 전략을 스스로 꺼 버린다.**
COIN_STOP_SIGNAL_GRACE_SEC = 15.0


def coin_should_stop_from_db(
    is_active: Optional[bool],
    started_at: Optional[datetime],
    now: datetime,
    grace_sec: float = COIN_STOP_SIGNAL_GRACE_SEC,
    row_missing: bool = False,
) -> bool:
    """★고객이 누른 [중지] 가 «다른 워커» 에서 처리됐는가 — 그래서 이 루프도 멈춰야 하는가★

    왜 필요한가(2026-09-10 실측, BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²ᵃ⁴):
      러너는 `CoinStrategyManager._runners` 라는 **프로세스별 메모리**에만 살고,
      운영은 워커를 **둘** 띄운다(`alpha-backend/Dockerfile:35` `--workers 2`).
      [시작] 을 워커 A 가 받고 [중지] 가 워커 B 로 가면 `stop_strategy()` 는
      러너를 못 찾아 `None` 을 돌려주는데, 라우트는 그래도 `is_active=False` 를
      적고 **200 「중지 완료」**를 준다. 그 사이 워커 A 의 `_tick_loop` 는
      제 프로세스의 `runner.state.status` 만 보고 계속 돌며 `run_cycle()` 로
      **실주문을 낸다.** 화면은 껐다고 하는데 돈이 계속 움직였다.

      프로세스 둘이 함께 보는 곳은 **DB 한 곳**이다. 그래서 틱마다 DB 에게
      「고객이 아직 켜 두었는가」를 다시 묻고, **껐다고 하면 이 루프도 멈춘다.**

    ★증명되는 것만 멈춘다(§178 은 양쪽 거짓말을 다 금지한다)★
      · `is_active is False` — 행을 읽었고 «꺼져 있다» 고 답했다. → True.
      · `row_missing is True` — **조회가 성공했는데 행이 없었다.** 전략이 지워진
        것이 증명됐다는 뜻이다. → True. (2026-09-10 실측, BACKLOG ᵃ⁴-①)
      · `is_active is None` 이면서 `row_missing` 이 False — DB 를 **못 읽었다.**
        모르는 것이지 꺼진 것이 아니다. 돌고 있는 전략을 DB 한 번 삐끗했다고
        죽이면 반대쪽 거짓말이 된다. → False.
      · `True` — 켜져 있다. 계속 돈다.
      · 유예 안(위 상수) — 시작 커밋과 겹치는 구간이라 판정하지 않는다.
        `started_at` 을 모르면 유예를 잴 수 없으므로 역시 멈추지 않는다.

    ★«행이 없다» 와 «못 읽었다» 는 원래 갈라져 있었다 — 합쳐서 부르던 쪽이 문제였다★
      `db.query(...).first()` 가 `None` 을 돌려준 것은 **조회가 성공했다**는 뜻이다.
      DB 가 죽으면 그 자리는 예외를 던진다. 두 길은 처음부터 구분 가능했는데
      부르는 쪽이 둘 다 `None` 으로 뭉개고 있었다. `_read_is_active()` 가 이제
      갈라서 돌려준다.

    이 판정은 **멈추는 쪽으로만** 작동한다 — 주문을 새로 내보내는 길은 없다.
    """
    if not row_missing and is_active is not False:
        return False
    if started_at is None:
        return False
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    if (now - started_at).total_seconds() < grace_sec:
        return False
    return True


def coin_stop_numbers(
    measured_pnl: Optional[float],
    measured_trade_count: Optional[int],
    prev_pnl: Optional[float],
    prev_trade_count: Optional[int],
) -> tuple:
    """★[중지] 때 DB 에 적을 누적 손익·거래횟수를 고른다 — 모르는 것을 0 이라고 적지 않는다★

    왜 필요한가(2026-09-10 실측, BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²ᵃ⁴-②):
      러너는 프로세스별 메모리에만 살고 운영은 워커를 **둘** 띄운다. [시작] 이 워커 A,
      [중지] 가 워커 B 로 가면 `stop_strategy()` 는 `None` 을 돌려준다 — 그때 라우트가
      `pnl = 0` · `trade_count = 0` 을 그대로 `settings`·`performance` 에 적어
      **고객의 실제 성과 숫자가 지워졌다.** 러너가 이 워커에 없었을 뿐인데.

    ★재지 못한 것은 «0» 이 아니라 «모른다» 다(§178)★
      · 잰 값이 둘 다 있으면 그것을 쓴다 → `(값, 값, True)`
      · 하나라도 없으면 **이전에 적혀 있던 값을 그대로** 돌려준다 → `(이전, 이전, False)`
        부르는 쪽은 `False` 일 때 그 두 칸을 **안 건드린다.**

    돌려주는 것: `(pnl, trade_count, measured)`
    """
    if measured_pnl is None or measured_trade_count is None:
        return prev_pnl, prev_trade_count, False
    return measured_pnl, measured_trade_count, True


def coin_stop_cancel_note(report: Optional[Dict[str, Any]]) -> Optional[str]:
    """★[중지] 를 누른 고객에게 «거래소에 주문이 남았는가» 를 말해 준다★

    왜 필요한가(2026-09-13 실측, BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹):
      그리드 [중지] 는 거래소의 미체결을 전부 취소하고 끝낸다. 그런데 그 취소가
      **실패해도** 라우트는 늘 「전략 '이름' 중지 완료」를 돌려줬다
      (`crypto.py` stop 라우트). 취소 실패는 매매일지에 `grid_stop_cancel` fail 로
      남지만(`GridStrategy.on_stop`), 고객이 [중지] 를 누른 그 자리에서 보는 말은
      「완료」뿐이다 — **전략을 껐는데 거래소에는 실돈 주문이 그대로 살아 있고,
      고객은 그 사실을 모른다.** 취소 자체를 다시 시도하는 것은 실자금 경로라
      이 조각이 손대지 않는다. 대신 **일어난 일을 그대로 말한다**(§178).

    ★재시도를 넣지 않는 이유★ `cancel_order` 실패의 사유는 「이미 체결됨」·「이미
      취소됨」·「키 권한 없음」·「거래소 점검」이 섞여 있고, 여기서 그것을 가르지
      못한다. 가르지 못하는 채로 재시도를 돌리면 실계좌에 취소를 반복해 던진다.
      말해 주면 고객이 거래소에서 직접 처리할 수 있다.

    받는 것 — `GridStrategy.on_stop()` 이 `state.internal["stop_cancel"]` 에 남긴 표:
      `{"checked": bool, "found": int|None, "canceled": int, "failed": int,
        "error": str|None}`

    돌려주는 것 — 고객에게 보일 한 문장. **말할 것이 없으면 `None`** 이다:
      · `report` 가 없다 → `None`. 이 워커가 취소를 시도한 적이 없다는 뜻이므로
        (러너가 다른 워커에 있다) 여기서 「남았다」고도 「없다」고도 하지 않는다.
      · 조회를 못 했거나(`checked` False) 도중에 끊겼다(`error`) → **모른다.**
        「다 취소됐다」고도 「남았다」고도 단정하지 않고, 확인을 청한다.
      · 취소 실패가 **한 건이라도** 있다 → 몇 건이 남았는지 그대로 적는다.
      · 그 밖(전부 취소됨 · 미체결이 애초에 0건) → `None`. 할 말이 없다.
    """
    if not isinstance(report, dict):
        return None
    if not report.get("checked") or report.get("error"):
        return (
            "중지했지만 거래소의 미체결 주문을 확인하지 못했습니다 — "
            "주문이 그대로 남아 있을 수 있으니 거래소에서 직접 확인해 주세요."
        )
    try:
        failed = int(report.get("failed") or 0)
    except (TypeError, ValueError):
        failed = 0
    if failed > 0:
        return (
            f"중지했지만 미체결 주문 {failed}건을 취소하지 못했습니다 — "
            "거래소에 그대로 남아 있습니다. 거래소에서 직접 취소해 주세요."
        )
    return None


def coin_stop_exit_note(report: Optional[Dict[str, Any]]) -> Optional[str]:
    """★[중지] 가 «보유 코인을 시장가로 정리»하다 실패했는가 를 고객에게 말해 준다★

    왜 필요한가(2026-09-26 실측 · 소스로 셌다 · 추측 0건):
      변동성돌파(`VolatilityBreakoutStrategy`)·모멘텀(`MomentumCoinStrategy`) 의
      `on_stop()` 은 포지션을 들고 있으면 **시장가 매도를 실제로 낸다**(실돈이다).
      그런데 그 매도가 거절되거나(`result.success` False) 그 앞뒤가 터져도
      (`except Exception` → `logger.warning` 하나) stop 라우트는 늘
      「전략 '이름' 중지 완료」를 돌려줬다 — **전략은 꺼졌는데 코인은 거래소에
      그대로 남아 있고, 이제 그것을 팔아 줄 전략도 없다.** 고객은 매매일지의
      `reject` 줄을 찾아내야만 알 수 있었다.

    ★같은 결함이 이미 한 번 고쳐져 있었다 — 그 고침이 이 갈래에만 안 왔다★
      그리드 [중지] 의 «취소 실패» 는 2026-09-13 에 `coin_stop_cancel_note()` 로
      고쳐졌다(`84fd9b78d`). 형제인 이 «청산 실패» 는 그대로였다.

    ★주문 «동작» 은 한 줄도 안 바뀐다★ 재시도도, 인자도, 순서도 그대로다.
      일어난 일을 **그대로 말하기만** 한다(§178). 재시도를 넣지 않는 이유는
      `coin_stop_cancel_note()` 의 그것과 같다 — 거절 사유를 여기서 가르지
      못한 채 실계좌에 시장가 매도를 반복해 던질 수 없다.

    받는 것 — `on_stop()` 이 `state.internal["stop_exit"]` 에 남긴 표:
      `{"attempted": bool, "volume": float|None, "sold": bool,
        "error": str|None, "message": str|None}`

    돌려주는 것 — 고객에게 보일 한 문장. **말할 것이 없으면 `None`** 이다:
      · 표가 없다 → `None`. 포지션이 없었거나 이 워커에 러너가 없다(운영 워커는
        둘이다) — 「남았다」고도 「없다」고도 하지 않는다.
      · 팔렸다(`sold`) → `None`. 할 말이 없다.
      · 도중에 끊겼다(`error`) → **모른다.** 팔렸다고도 남았다고도 단정하지 않는다.
      · 냈는데 거절됐다(`attempted` · not `sold`) → 남아 있다고 그대로 적는다.
        거래소가 준 사유가 있으면 **그 원문을** 덧붙인다(우리 진단을 짓지 않는다).
      · 낸 적이 없다(`attempted` False · `error` 없음) → 팔 수량이 0이었다는 뜻이라
        `None`. 없는 일을 말하지 않는다.
    """
    if not isinstance(report, dict):
        return None
    if report.get("sold"):
        return None
    if report.get("error"):
        return (
            "중지했지만 보유 코인을 정리했는지 확인하지 못했습니다 — "
            "코인이 그대로 남아 있을 수 있으니 거래소에서 직접 확인해 주세요."
        )
    if not report.get("attempted"):
        return None
    reason = (report.get("message") or "").strip()
    tail = f" (거래소 응답: {reason})" if reason else ""
    return (
        "중지했지만 보유 코인을 정리하는 매도 주문이 거래소에서 거절됐습니다 — "
        f"코인이 그대로 남아 있습니다. 거래소에서 직접 처리해 주세요.{tail}"
    )


def coin_pnl_measured(has_runtime: bool, recorded_pnl: Any) -> bool:
    """★§178★ 목록/상세가 내보내는 `pnl` 이 «잰 값» 인가, «없어서 0 이라고 적은 것» 인가

    왜 필요한가(2026-09-12 실측, BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹):
      목록 라우트는 `pnl=runtime.pnl if runtime else float(settings.get("pnl", 0))`
      이고 `CryptoStrategyOut.pnl` 은 `float`(필수)다. 러너가 없고 DB `settings` 에
      `pnl` 이 **적힌 적도 없으면** 서버는 **0.0** 을 「측정값」으로 내보낸다.
      DB 에 `pnl` 이 적히는 자리는 [중지] 한 곳뿐이고(`coin_stop_numbers` 를 거친다),
      러너는 메모리에만 살아 배포·재시작마다 사라진다. 그래서 ★한 번도 중지된 적 없는
      전략은 재시작 뒤에 「손익 0원」이라는 거짓 측정값을 받는다★ — 고객은 그것을
      「본전」으로 읽는다.

    ★칸을 새로 만들고 `pnl` 은 안 건드린다★ `pnl` 을 `Optional[float]` 로 열면
      이 라우트를 읽는 다른 화면이 깨진다(어드민 `CoinStrategyManage.tsx` 는
      `s.pnl.toLocaleString()` 을 그대로 부른다 — 2026-09-12 소스로 셈).
      그래서 **더하는 칸**으로 말한다. 이 칸을 모르는 옛 화면은 종전과 같이 동작한다.

    잰 값의 뜻:
      · 이 워커에 러너가 있으면 그 러너가 지금 재고 있는 값이다 → True
      · 러너가 없으면, DB 에 **숫자가 적혀 있을 때만** 잰 값이다([중지] 때 적힌 값)
      · DB 에도 없으면 → False. 응답의 `0.0` 은 자리를 채운 값이지 사실이 아니다.
    """
    if has_runtime:
        return True
    if isinstance(recorded_pnl, bool):
        # 파이썬에서 bool 은 int 다 — 손익으로 받아 주면 True 가 1원이 된다.
        return False
    if isinstance(recorded_pnl, (int, float)):
        return True
    if isinstance(recorded_pnl, str) and recorded_pnl.strip():
        # DB JSON 왕복으로 문자열이 되어 돌아온 숫자까지만 받는다.
        try:
            float(recorded_pnl)
        except ValueError:
            return False
        return True
    return False


def coin_performance_to_persist(
    pnl: Any,
    trade_count: Any,
    last_written: Optional[tuple],
) -> Optional[tuple]:
    """도는 동안 DB 에 적을 «이번 가동 성과» 한 쌍 — 적을 것이 없으면 `None`.

    왜 필요한가(2026-09-15 · BACKLOG ᵃ⁴-②′):
      `state.pnl`·`state.trade_count` 는 틱마다 러너 **메모리**에서만 오르고, DB 에
      적히는 자리는 [중지] 라우트 **한 곳뿐**이었다. 그런데
        · 운영은 워커 둘이다(`Dockerfile:35` `--workers 2`) — 목록 요청이 러너 없는
          워커로 가면 `settings["pnl"]` 을 읽는데 거기엔 **아무것도 적힌 적이 없어**
          `coin_pnl_measured()` 가 False 를 내고 화면은 「모름」이 된다.
        · 서버가 재시작되거나 [중지] 가 끝내 다른 워커로만 가면 그동안의 손익은
          **아무 데도 안 남는다.**
      그래서 틱 루프가 같은 두 칸을 **값이 바뀐 회차에만** 적는다.

    ★쓸 것이 없으면 안 쓴다★ 직전에 적은 값과 같으면 `None` 이다 — 거래가 없는
      전략이 5초마다 DB 를 두드리지 않는다.
    ★잰 0 은 0 으로 적는다(§178)★ 한 건도 거래 안 한 가동까지 「모름」으로 밀면
      그것도 거짓말이다. 반대로 **잴 수 없는 값은 지어내지 않는다** — 숫자가 아닌
      것(`None`·`bool`·문자열)은 `None` 을 돌려 그 회차를 건너뛴다.
    """
    if isinstance(pnl, bool) or not isinstance(pnl, (int, float)):
        return None
    if isinstance(trade_count, bool) or not isinstance(trade_count, int):
        return None
    if trade_count < 0:
        return None
    pair = (float(pnl), int(trade_count))
    if last_written is not None and tuple(last_written) == pair:
        return None
    return pair


def coin_cycle_error_to_record(prev_logged: Any, err: Any) -> Optional[str]:
    """이번 틱의 실패를 매매일지에 «적을 것인가» — 적을 사유, 아니면 `None`.

    왜 필요한가(2026-09-19 실측, BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵇ):
      코인 전략의 틱 실패는 `logger.warning` 으로만 갔다(`GridStrategy.run_cycle`
      의 `except` · `CoinStrategyManager._tick_loop` 의 `except`). 서버 로그는
      고객이 못 본다. 그래서 거래소 키가 끊기거나 권한이 빠진 고객에게는 전략이
      **«켜져 있는데 아무 일도 안 하는»** 것으로만 보였다 — 왜 안 도는지 물어볼
      곳이 화면에 없었다. 매매일지에는 이미 [사유] 열이 있다(`tradeLogView`).

    ★주기마다 쌓지 않는다★ 틱은 5초마다 돈다. 같은 사유를 그대로 다시 적으면
      하루에 만 줄이 쌓여 고객의 매매일지가 제 기록을 덮는다. 그래서 **사유가
      바뀐 회** 에만 한 줄 남긴다(상태 전이).
    ★§178★ 사유가 비었으면 지어내지 않는다 — 그런 회는 적지 않는다(`None`).
    """
    text = str(err or "").strip()
    if not text:
        return None
    if text == str(prev_logged or "").strip():
        return None
    return text[:500]


# ── 데이터 구조 ───────────────────────────────────────────────

@dataclass
class StrategyState:
    """전략 런타임 상태"""
    strategy_id: int = 0
    user_id: int = 0
    exchange: str = "upbit"
    market: str = "KRW-BTC"
    strategy_type: str = "dca"
    config: Dict[str, Any] = field(default_factory=dict)
    status: str = "idle"          # idle | running | paused | stopped | error
    pnl: float = 0.0             # 누적 PnL (KRW)
    trade_count: int = 0
    last_tick: Optional[CryptoTicker] = None
    last_error: str = ""
    #: 매매일지에 **이미 적은** 사유. `last_error` 와 갈라 둔 이유는
    #:  `coin_cycle_error_to_record` 주석에 있다(같은 사유를 5초마다 다시 적지 않는다).
    last_logged_error: str = ""
    started_at: Optional[datetime] = None
    # 전략별 내부 상태
    internal: Dict[str, Any] = field(default_factory=dict)


# ── 정지 3종 문지기 ───────────────────────────────────────────

_BUY_METHODS = ("buy_market", "buy_limit")
_SELL_METHODS = ("sell_market", "sell_limit")


class _HaltGatedAdapter:
    """러너가 부르는 어댑터를 감싸 정지 3종(2026-10-28 · 토니)을 한 곳에서 건다.

    러너 클래스마다 `self.adapter.buy_*`/`sell_*` 를 직접 부르는 자리가 열 곳이라
    각각에 정지 확인을 넣으면 하나는 빠진다 — 주문이 나가는 문(어댑터)에서 한 번 막는다.
    막히면 **주문을 만들지 않고** `success=False` 결과를 돌려준다(§178: 가짜 성공 금지) —
    러너는 그것을 기존 «주문 거절» 갈래로 기록한다.
    그 밖의 속성·메서드(조회·취소 등)는 감싼 어댑터로 그대로 간다.
    """

    def __init__(self, inner, runner: "CoinStrategyRunner"):
        object.__setattr__(self, "_inner", inner)
        object.__setattr__(self, "_runner", runner)

    def __getattr__(self, name):
        attr = getattr(self._inner, name)
        side = "buy" if name in _BUY_METHODS else ("sell" if name in _SELL_METHODS else None)
        if side is None or not callable(attr):
            return attr

        async def _gated(*args, **kwargs):
            note = self._runner.halt_blocks.get(side)
            if note:
                from app.adapters.crypto_base import CryptoOrderResult
                return CryptoOrderResult(success=False, message=note)
            return await attr(*args, **kwargs)

        return _gated

    def __setattr__(self, name, value):
        setattr(self._inner, name, value)


# ── 전략 기본 클래스 ──────────────────────────────────────────

class CoinStrategyRunner(ABC):
    """코인 전략 베이스 클래스"""

    def __init__(self, adapter: CryptoExchangeAdapter, state: StrategyState):
        self.adapter = _HaltGatedAdapter(adapter, self)
        self.state = state
        # {"buy": 사유|None, "sell": 사유|None} — `_tick_loop` 이 틱마다 채운다. 비어 있으면
        # 막히지 않은 것이다(정지 3종: 매수정지는 buy 만, 매도정지는 sell 만, 매매정지는 둘 다).
        self.halt_blocks: Dict[str, Optional[str]] = {}

    @abstractmethod
    async def on_start(self) -> None:
        """전략 시작 시 초기화"""

    @abstractmethod
    async def run_cycle(self, ticker: CryptoTicker) -> None:
        """매 틱(시세 갱신)마다 호출되는 전략 로직"""

    @abstractmethod
    async def on_stop(self) -> None:
        """전략 중지 시 정리 (미체결 주문 취소 등)"""

    # ── 매매일지(TradeLog) 기록 ──────────────────────────────
    #  왜 여기 있나 — 이 엔진은 주문을 내고도 **아무 표에도 안 남기던** 유일한
    #  엔진이었다(주식 `scheduled_strategy_engine` · 해외 `futures_strategy_engine` ·
    #  `order_engine` · `wild_sniper` 는 전부 `record_trade` 를 부른다). 그래서
    #  고객이 코인 전략으로 낸 주문은 매매일지에 한 건도 안 보였고, 전략을
    #  [삭제] 하면 `strategies` 행과 함께 그 거래가 있었다는 사실 자체가 사라졌다.
    #  `trade_logs` 는 `strategies` 를 FK 로 걸지 않으므로(`trade_log.py`),
    #  여기 한 행을 남겨 두면 전략을 지워도 거래 기록은 남는다.
    def _record_order(
        self,
        *,
        event: str,
        side: Optional[str] = None,
        qty: Optional[float] = None,
        price: Optional[float] = None,
        order_no: Optional[str] = None,
        status: Optional[str] = None,
        message: Optional[str] = None,
        meta: Optional[Dict[str, Any]] = None,
    ) -> None:
        """코인 전략이 낸 주문 1건을 매매일지에 남긴다 — best-effort.

        ★로깅 실패가 매매를 절대 막지 않는다★ `record_trade` 가 예외를 삼키지만,
        인자를 만드는 이 자리도 함께 감싼다(이중 안전망). 대신 **조용히 넘기지는
        않는다** — 주문은 나갔는데 감사 기록만 없는 상태를 아무도 모르면 안 된다.
        ★§178★ 재지 못한 값은 0 으로 채우지 않고 `None` 으로 둔다.
        """
        try:
            from app.services.trade_log_service import record_trade

            message = self._reason_text(message, meta, status)

            record_trade(
                user_id=self.state.user_id,
                event=event,
                source="coin",
                symbol=self.state.market,
                side=side,
                qty=qty,
                price=price,
                order_no=(order_no or None),
                broker=self.state.exchange,
                is_mock=bool(getattr(self.adapter, "is_mock", False)),
                strategy_id=self.state.strategy_id,
                asset_class="crypto",
                status=status,
                message=message,
                meta={"coin_strategy": self.state.strategy_type, **(meta or {})},
            )
        except Exception as exc:  # noqa: BLE001 — 이중 안전망
            logger.warning(
                "[TradeLog] 코인 감사 기록 실패(매매는 계속) — strategy=%s event=%s side=%s: %s",
                self.state.strategy_id, event, side, exc,
            )

    # ── 이 전략이 산 만큼만 판다 (2026-11-06) ─────────────────────
    #  왜 — 돌파·모멘텀은 매도·중지 청산 때 그 코인 **잔고 전체**를 시장가로 팔았다.
    #  고객이 원래 들고 있던 BTC 가 있거나 같은 코인에 다른 전략이 돌면, 전략이
    #  10만원어치 사고 나서 손절 한 번에 고객 BTC 전부가 팔렸다. 이제 매수 직후
    #  잔고 증가분(=이 전략이 산 수량)을 `held_qty` 로 재 두고, 팔 때는
    #  min(현재 잔고, held_qty) 만 판다. 재지 못했으면(재시작 전 포지션 등) 종전대로.
    _BALANCE_SETTLE_SEC = 1.0

    def _coin_symbol(self) -> str:
        m = self.state.market
        return m.split("-")[1] if "-" in m else m

    async def _coin_volume(self) -> Optional[float]:
        """이 코인의 잔고(종전 매도 수량 산정과 같은 합). 못 읽으면 None."""
        try:
            balances = await self.adapter.get_balance(self._coin_symbol())
            return float(sum(available_amount(b) for b in balances))
        except Exception as e:  # noqa: BLE001
            logger.warning("[%s] 코인 잔고 조회 실패: %s", self.state.strategy_type, e)
            return None

    async def _measure_bought(
        self, before: Optional[float], result: Any, buy_amount: float, price: float,
    ) -> "tuple[Optional[float], str]":
        """(산 수량, 출처). 출처: balance_delta | order_result | estimate | unknown."""
        if before is not None:
            for wait in (0.0, self._BALANCE_SETTLE_SEC):
                if wait:
                    await asyncio.sleep(wait)
                after = await self._coin_volume()
                if after is not None and after - before > 0:
                    return after - before, "balance_delta"
        vol = getattr(result, "volume", None)
        if isinstance(vol, (int, float)) and not isinstance(vol, bool) and vol > 0:
            return float(vol), "order_result"
        if price > 0 and buy_amount > 0:
            return buy_amount / price, "estimate"
        return None, "unknown"

    def _sell_volume(self, current: float) -> float:
        """팔 수량 — 이 전략이 산 수량이 있으면 그 이하로만."""
        held = self.state.internal.get("held_qty")
        if isinstance(held, (int, float)) and not isinstance(held, bool) and held > 0:
            return min(current, float(held))
        if current > 0:
            logger.warning(
                "[%s] 이 전략이 산 수량 기록이 없어 잔고 전체(%s)를 매도 대상으로 둡니다 "
                "strategy=%s", self.state.strategy_type, current, self.state.strategy_id,
            )
        return current

    async def _buy_and_track(self, buy_amount: float, price: float) -> Any:
        """시장가 매수 + 산 수량을 `held_qty` 에 기록. result 를 돌려준다."""
        before = await self._coin_volume()
        result = await self.adapter.buy_market(self.state.market, buy_amount)
        if result.success:
            held, src = await self._measure_bought(before, result, buy_amount, price)
            self.state.internal["held_qty"] = held
            self.state.internal["held_qty_source"] = src
        return result

    def _held_fields(self) -> "tuple[Optional[float], Dict[str, Any]]":
        """매수 체결 줄에 실을 (qty, meta 추가분). 추정치는 qty 칸에 쓰지 않는다(§178)."""
        held = self.state.internal.get("held_qty")
        src = self.state.internal.get("held_qty_source")
        if src in ("balance_delta", "order_result"):
            return held, {"held_qty_source": src}
        return None, {"held_qty_source": src, "qty_estimate": held}


    @classmethod
    def _reason_text(cls, message, meta, status):
        """「사유」 칸에 실을 한 줄 — 거래소 원문이 있으면 **그것이 이긴다**.

        ★§178 — 원문을 절대 덮지 않는다★ 거절·실패 줄이 싣고 온 거래소 사유
        (`result.message`)·예외 원문은 한 글자도 안 바뀐다. 이 함수는 그 자리가
        **비어 있을 때만** `meta["reason"]` 을 읽어 화면용 한 줄을 만든다.

        ★거절인데 원문이 없으면 «왜 거절인지 아는 척» 하지 않는다★ 그 줄의 사유는
        어떤 주문이었는지(=`reason`)뿐이고 거절 사유는 모른다 — 그래서 모른다고
        적는다. 종전처럼 `-` 만 두면 고객은 어떤 주문이 막혔는지조차 못 본다.
        """
        text = (message or "").strip()
        if text:
            return message
        label = (meta or {}).get("reason")
        label = cls._REASON_LABEL.get(label, label)
        if not isinstance(label, str) or not label.strip():
            return message
        label = label.strip()
        if (status or "").upper() == "FAILED":
            return f"{label} — 거래소가 거절 사유를 주지 않았습니다"
        return label

    # ── 「사유」 칸이 비어 있던 자리 ────────────────────────────
    #  왜 — PC/폰 매매일지 표의 「사유」 칸은 서버 `message` 를 **가공 없이** 그리고
    #  (`tradeLogView.tradeLogReason` = `(it.message || '').trim()`), 없으면 `-` 를
    #  적는다. 그런데 이 엔진이 남기는 줄 가운데 **성공한 줄은 `message` 를 한 번도
    #  싣지 않았다** — 왜 그 주문이 나갔는지는 `meta["reason"]` 에만 있고, 그 칸은
    #  고객 화면에 닿지 않는다. 그래서 그리드 고객의 매매일지는 「코인 현물 · 매수 ·
    #  접수」 가 수십 줄 쌓이는데 사유는 전부 `-` 였다 — 첫 배치인지, 체결 뒤
    #  반대편 재배치인지, [중지] 때 취소된 것인지 고객이 가를 수 없었다.
    #
    #  ★`meta["reason"]` 은 한 글자도 안 바꾼다★ 기계가 읽는 칸이다
    #  (`tests/test_coin_trade_log.py` 가 `grid_init`·`grid_reorder`·
    #  `grid_stop_cancel` 를 그대로 못질한다). 여기서는 **읽기만** 하고,
    #  화면용 한 줄을 `message` 에 따로 싣는다.
    #
    #  ★새 낱말을 짓지 않았다★ 넷 다 이 파일이 바로 옆 줄에서 이미 쓰던 말이다 ::
    #  「초기 그리드 배치」(로거 `_place_grid`) · 「체결된 그리드 칸의 반대편
    #  재배치」(`_record_reorder` 독스트링) · 「미체결을 전부 취소」(`on_stop` 로거)
    #  · 「주기적 시장가 매수」(`DCAStrategy` 독스트링).
    #  나머지 사유(`돌파 매수`·`중지 청산`·`익절 +x%`·`RSI 과매도 + MACD 상향` …)는
    #  **이미 한국어라** 그대로 통과시킨다.
    _REASON_LABEL = {
        "grid_init": "그리드 초기 배치",
        "grid_reorder": "그리드 반대편 재배치",
        "grid_stop_cancel": "중지 시 미체결 취소",
        "dca": "DCA 주기 매수",
    }

    def _record_cycle_error(self, exc: BaseException, *, where: str) -> None:
        """이번 틱이 실패한 사유를 매매일지에 **한 번만** 남긴다 — best-effort.

        고객이 보는 것은 [구분] 「실패」 한 줄과 [사유] 열의 이 문장이다. 무엇이
        일어났는지까지만 적는다 — 「키가 끊겼습니다」 처럼 **원인을 단정하지 않는다**
        (§178). 원문은 서버가 받은 예외 그대로다.
        """
        text = coin_cycle_error_to_record(self.state.last_logged_error, f"{type(exc).__name__}: {exc}")
        if text is None:
            return
        self.state.last_logged_error = text
        self._record_order(
            event="fail",
            status="FAILED",
            message=f"전략이 이번 회차를 건너뛰었습니다(전략은 계속 돕니다) — {text}",
            meta={"reason": where},
        )


# ── 1. 그리드 전략 ────────────────────────────────────────────

class GridStrategy(CoinStrategyRunner):
    """
    그리드 트레이딩 — 가격 범위를 N등분하여 매수/매도 주문을 배치.
    횡보장에서 스프레드 수익을 자동 확보한다.
    """

    async def on_start(self) -> None:
        cfg = self.state.config
        self.grid_count = int(cfg.get("grid_count", 10))
        self.interval_pct = float(cfg.get("grid_interval_pct", 1.0))
        self.per_amount = float(cfg.get("grid_per_amount_krw", 100000))
        self.price_upper = float(cfg.get("grid_price_upper", 0))
        self.price_lower = float(cfg.get("grid_price_lower", 0))
        self.state.internal["grid_orders"] = {}       # price_level → order_id
        self.state.internal["grid_fills"] = []
        self.state.internal["initialized"] = False
        logger.info(f"[Grid] Start market={self.state.market} grids={self.grid_count} interval={self.interval_pct}%")

    async def run_cycle(self, ticker: CryptoTicker) -> None:
        price = ticker.trade_price
        if price <= 0:
            return

        # 첫 틱에서 그리드 레벨 계산
        if not self.state.internal.get("initialized"):
            if self.price_upper <= 0:
                self.price_upper = price * (1 + self.interval_pct * self.grid_count / 200)
            if self.price_lower <= 0:
                self.price_lower = price * (1 - self.interval_pct * self.grid_count / 200)

            step = (self.price_upper - self.price_lower) / self.grid_count
            levels = [self.price_lower + step * i for i in range(self.grid_count + 1)]
            self.state.internal["grid_levels"] = levels
            self.state.internal["initialized"] = True

            # 현재가 아래 레벨에 매수 주문, 위 레벨에 매도 주문
            for level in levels:
                volume = self.per_amount / level if level > 0 else 0
                if volume <= 0:
                    continue
                if level == price:
                    continue          # 종전과 같다 — 현재가와 같은 레벨은 배치하지 않는다
                side = "BUY" if level < price else "SELL"
                try:
                    if level < price:
                        result = await self.adapter.buy_limit(self.state.market, level, volume)
                    else:
                        result = await self.adapter.sell_limit(self.state.market, level, volume)
                    if result.success:
                        self.state.internal["grid_orders"][str(level)] = result.order_id
                        # ★§178★ 지정가는 «낸 것» 과 «체결된 것» 이 다른 시점이다.
                        #   여기서 아는 것은 접수뿐이므로 fill 이 아니라 submit 으로 남긴다.
                        self._record_order(
                            event="submit", side=side, qty=volume, price=level,
                            order_no=result.order_id, status="SUCCESS",
                            meta={"reason": "grid_init", "ord_type": "limit",
                                  "level": level, "ref_price": price},
                        )
                    else:
                        self._record_order(
                            event="reject", side=side, qty=volume, price=level,
                            status="FAILED", message=(result.message or None),
                            meta={"reason": "grid_init", "ord_type": "limit",
                                  "level": level, "ref_price": price},
                        )
                except Exception as e:
                    logger.warning(f"[Grid] 주문 실패 level={level}: {e}")
                    self._record_order(
                        event="fail", side=side, qty=volume, price=level,
                        status="FAILED", message=str(e),
                        meta={"reason": "grid_init", "ord_type": "limit",
                              "level": level, "ref_price": price},
                    )

            logger.info(f"[Grid] 초기 그리드 배치 완료 levels={len(levels)}")
            return

        # 체결 확인 및 반대 주문 재배치 (간략화)
        try:
            open_orders = await self.adapter.get_open_orders(self.state.market)
            open_ids = {o.order_id for o in open_orders}
            grid_orders = self.state.internal.get("grid_orders", {})

            for level_str, oid in list(grid_orders.items()):
                if oid and oid not in open_ids:
                    # 체결됨 → 반대 주문
                    level = float(level_str)
                    volume = self.per_amount / level if level > 0 else 0
                    if level < price:
                        # 매수 체결 → 위에 매도
                        sell_price = level * (1 + self.interval_pct / 100)
                        r = await self.adapter.sell_limit(self.state.market, sell_price, volume)
                        if r.success:
                            grid_orders[str(sell_price)] = r.order_id
                        self._record_reorder("SELL", r, sell_price, volume, level)
                        self.state.trade_count += 1
                        self.state.pnl += self.per_amount * self.interval_pct / 100
                    else:
                        # 매도 체결 → 아래에 매수
                        buy_price = level * (1 - self.interval_pct / 100)
                        r = await self.adapter.buy_limit(self.state.market, buy_price, volume)
                        if r.success:
                            grid_orders[str(buy_price)] = r.order_id
                        self._record_reorder("BUY", r, buy_price, volume, level)
                        self.state.trade_count += 1
                        self.state.pnl += self.per_amount * self.interval_pct / 100
                    del grid_orders[level_str]
        except Exception as e:
            logger.warning(f"[Grid] cycle error: {e}")
            # ★고객에게도 말한다★ 여태 이 자리는 서버 로그뿐이라, 미체결 조회가
            #   막힌 고객은 «켜져 있는데 아무 일도 안 하는» 전략만 봤다.
            self._record_cycle_error(e, where="grid_cycle")

    def _record_reorder(self, side, result, price, volume, filled_level) -> None:
        """체결된 그리드 칸의 반대편 재배치 1건을 남긴다.

        ★§178★ 「반대편을 냈다」까지만 안다. 사라진 주문이 체결인지 취소인지는
        이 자리(`get_open_orders` 에서 없어진 것)로는 못 가르므로 **fill 을 적지
        않는다** — 재배치를 submit 으로 남기고, 무엇 때문에 냈는지는 meta 의
        `filled_level` 로 밝힌다.
        """
        if result is not None and getattr(result, "success", False):
            self._record_order(
                event="submit", side=side, qty=volume, price=price,
                order_no=result.order_id, status="SUCCESS",
                meta={"reason": "grid_reorder", "ord_type": "limit",
                      "filled_level": filled_level},
            )
        else:
            self._record_order(
                event="reject", side=side, qty=volume, price=price,
                status="FAILED",
                message=(getattr(result, "message", "") or None),
                meta={"reason": "grid_reorder", "ord_type": "limit",
                      "filled_level": filled_level},
            )

    async def on_stop(self) -> None:
        # 미체결 전부 취소
        # ★일어난 일을 «숫자로도» 남긴다 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹)★
        #   종전에도 실패 1건마다 매매일지에는 남았지만, [중지] 를 누른 고객이 그 자리에서
        #   받는 말은 라우트의 「중지 완료」 하나뿐이었다 — 거래소에 실돈 주문이 살아
        #   있어도 화면은 완료라고 했다. 이 표를 `state.internal` 에 두면 stop 라우트가
        #   `coin_stop_cancel_note()` 로 **참말 한 문장**을 만들어 함께 돌려줄 수 있다.
        #   ★취소 «동작» 은 한 줄도 안 바뀐다★ 재시도도, 순서도, 인자도 그대로다.
        report: Dict[str, Any] = {
            "checked": False,   # get_open_orders 가 실제로 목록을 줬는가
            "found": None,      # 그 목록의 건수(모르면 None — 0 이라고 적지 않는다)
            "canceled": 0,
            "failed": 0,
            "error": None,      # 도중에 끊겼으면 그 사유
        }
        self.state.internal["stop_cancel"] = report
        try:
            orders = await self.adapter.get_open_orders(self.state.market)
            report["checked"] = True
            report["found"] = len(orders)
            for o in orders:
                # ★결과를 버리지 않는다★ 종전엔 취소가 실패해도 「N개 취소」라고만
                #   적었다. 중지했는데 주문이 살아 있으면 고객이 알아야 한다.
                side = "BUY" if (getattr(o, "side", "") or "").lower() in ("bid", "buy") else "SELL"
                qty = (getattr(o, "remaining_volume", 0) or getattr(o, "volume", 0) or None)
                try:
                    r = await self.adapter.cancel_order(o.order_id)
                except Exception as ce:
                    report["failed"] += 1
                    logger.warning(f"[Grid] 취소 에러 order={o.order_id}: {ce}")
                    self._record_order(
                        event="fail", side=side, qty=qty,
                        price=(getattr(o, "price", 0) or None), order_no=o.order_id,
                        status="FAILED", message=str(ce),
                        meta={"reason": "grid_stop_cancel", "ord_type": "limit"},
                    )
                    continue
                if r is not None and getattr(r, "success", False):
                    report["canceled"] += 1
                    self._record_order(
                        event="cancel", side=side, qty=qty,
                        price=(getattr(o, "price", 0) or None), order_no=o.order_id,
                        status="SUCCESS",
                        meta={"reason": "grid_stop_cancel", "ord_type": "limit"},
                    )
                else:
                    report["failed"] += 1
                    self._record_order(
                        event="fail", side=side, qty=qty,
                        price=(getattr(o, "price", 0) or None), order_no=o.order_id,
                        status="FAILED",
                        message=(getattr(r, "message", "") or None),
                        meta={"reason": "grid_stop_cancel", "ord_type": "limit"},
                    )
            logger.info(
                f"[Grid] 중지 — 미체결 {len(orders)}건 중 "
                f"{report['canceled']}건 취소 / {report['failed']}건 실패"
            )
        except Exception as e:
            report["error"] = str(e)
            logger.warning(f"[Grid] stop error: {e}")


# ── 2. DCA 전략 ──────────────────────────────────────────────

class DCAStrategy(CoinStrategyRunner):
    """Dollar Cost Averaging — 주기적 시장가 매수"""

    async def on_start(self) -> None:
        cfg = self.state.config
        self.interval = cfg.get("dca_interval", "daily")
        self.buy_time = cfg.get("dca_buy_time", "09:00")
        self.amount_krw = float(cfg.get("dca_amount_krw", 50000))
        self.state.internal["last_buy_date"] = None
        logger.info(f"[DCA] Start market={self.state.market} interval={self.interval} amount={self.amount_krw}")

    async def run_cycle(self, ticker: CryptoTicker) -> None:
        now = datetime.now(timezone.utc)
        today_str = now.strftime("%Y-%m-%d")
        last_buy = self.state.internal.get("last_buy_date")

        # 이미 오늘 매수했으면 스킵
        if last_buy == today_str and self.interval == "daily":
            return

        # 주간 체크
        if self.interval == "weekly" and last_buy:
            try:
                last_dt = datetime.strptime(last_buy, "%Y-%m-%d")
                if (now.replace(tzinfo=None) - last_dt).days < 7:
                    return
            except Exception:
                pass

        # 매수 실행
        try:
            result = await self.adapter.buy_market(self.state.market, self.amount_krw)
            if result.success:
                self.state.internal["last_buy_date"] = today_str
                self.state.trade_count += 1
                logger.info(f"[DCA] 매수 완료 market={self.state.market} amount={self.amount_krw} KRW")
                # 시장가 매수는 «얼마어치» 만 정해 보내므로 수량·체결가는 이 자리에서
                # 재지 못한다 — 0 으로 채우지 않고 비워 둔다(§178). 아는 것(현재가·
                # 주문금액)만 남긴다.
                self._record_order(
                    event="fill", side="BUY", price=(ticker.trade_price or None),
                    order_no=result.order_id, status="SUCCESS",
                    meta={"amount_krw": self.amount_krw, "reason": "dca"},
                )
            else:
                logger.warning(f"[DCA] 매수 실패: {result.message}")
                self._record_order(
                    event="reject", side="BUY", price=(ticker.trade_price or None),
                    status="FAILED", message=(result.message or None),
                    meta={"amount_krw": self.amount_krw, "reason": "dca"},
                )
        except Exception as e:
            logger.error(f"[DCA] 매수 에러: {e}")

    async def on_stop(self) -> None:
        logger.info(f"[DCA] 중지 trades={self.state.trade_count}")


# ── 3. 변동성 돌파 전략 ──────────────────────────────────────

class VolatilityBreakoutStrategy(CoinStrategyRunner):
    """래리 윌리엄스 변동성 돌파 — K × 전일 변동폭 돌파 시 매수"""

    async def on_start(self) -> None:
        cfg = self.state.config
        self.k_value = float(cfg.get("vb_k_value", 0.5))
        self.invest_ratio = float(cfg.get("vb_invest_ratio", 0.3))
        self.take_profit = float(cfg.get("vb_take_profit", 3.0))
        self.stop_loss = float(cfg.get("vb_stop_loss", 2.0))
        self.sell_at_close = cfg.get("vb_sell_at_close", True)
        self.state.internal["target_price"] = 0
        self.state.internal["position"] = False
        self.state.internal["entry_price"] = 0
        self.state.internal["last_calc_date"] = None
        self.state.internal["held_qty"] = None
        logger.info(f"[VB] Start market={self.state.market} k={self.k_value}")

    async def run_cycle(self, ticker: CryptoTicker) -> None:
        price = ticker.trade_price
        if price <= 0:
            return

        now = datetime.now(timezone.utc)
        today_str = now.strftime("%Y-%m-%d")

        # 매일 목표가 재계산
        if self.state.internal.get("last_calc_date") != today_str:
            # ★§178★ 결측 시세를 추정치로 대체하지 않는다.
            # 과거: `ticker.high_price or price * 1.02` — 거래소 응답이 비거나 실패해
            # 필드가 0.0 으로 떨어지면 현재가 ±2% 를 '고가/저가'로 지어내고, 그 조작된
            # 변동폭이 그대로 실계좌 매수 목표가가 됐다(시세가 없을 때가 가장 위험한
            # 순간인데 숫자를 만들어냄). 이제 결측이면 목표가를 산출하지 않는다
            # = 신규 진입 보류. 보유 포지션의 익절·손절·종가청산은 아래에서 그대로 동작.
            high = ticker.high_price or 0.0
            low = ticker.low_price or 0.0
            prev_close = ticker.prev_closing_price or 0.0
            if high > 0 and low > 0 and prev_close > 0 and high >= low:
                target = prev_close + (high - low) * self.k_value
                self.state.internal["target_price"] = target
                self.state.internal["last_calc_date"] = today_str
                self.state.internal["position"] = False
                logger.info(f"[VB] 목표가 갱신 target={target:.0f}")
            else:
                # last_calc_date 는 갱신하지 않는다 — 시세 복구되면 다음 사이클에 재시도.
                self.state.internal["target_price"] = 0
                logger.warning(
                    "[VB] 시세 결측(high=%s low=%s prev_close=%s) — 목표가 미산출, "
                    "신규 진입 보류 (§178: 추정치로 대체하지 않음) market=%s",
                    high, low, prev_close, self.state.market,
                )

        target = self.state.internal.get("target_price", 0)

        if not self.state.internal.get("position"):
            # 돌파 매수
            if target > 0 and price >= target:
                try:
                    balances = await self.adapter.get_balance("KRW")
                    available_krw = sum(available_amount(b) for b in balances if b.currency == "KRW")
                    buy_amount = available_krw * self.invest_ratio
                    if buy_amount >= 5000:
                        result = await self._buy_and_track(buy_amount, price)
                        if result.success:
                            self.state.internal["position"] = True
                            self.state.internal["entry_price"] = price
                            self.state.trade_count += 1
                            logger.info(f"[VB] 돌파 매수 price={price:.0f} amount={buy_amount:.0f}")
                            held_qty, held_meta = self._held_fields()
                            self._record_order(
                                event="fill", side="BUY", qty=held_qty, price=(price or None),
                                order_no=result.order_id, status="SUCCESS",
                                meta={"amount_krw": buy_amount, "reason": "돌파 매수",
                                      "target_price": target, **held_meta},
                            )
                        else:
                            self._record_order(
                                event="reject", side="BUY", price=(price or None),
                                status="FAILED", message=(result.message or None),
                                meta={"amount_krw": buy_amount, "reason": "돌파 매수"},
                            )
                except Exception as e:
                    logger.error(f"[VB] 매수 에러: {e}")
        else:
            # 이미 포지션 보유 → 익절/손절 체크
            entry = self.state.internal.get("entry_price", price)
            pnl_pct = (price - entry) / entry * 100 if entry > 0 else 0

            should_sell = False
            reason = ""

            if pnl_pct >= self.take_profit:
                should_sell = True
                reason = f"익절 +{pnl_pct:.1f}%"
            elif pnl_pct <= -self.stop_loss:
                should_sell = True
                reason = f"손절 {pnl_pct:.1f}%"
            elif self.sell_at_close and now.hour >= 23 and now.minute >= 50:
                should_sell = True
                reason = "종가 청산"

            if should_sell:
                try:
                    coin = self.state.market.split("-")[1] if "-" in self.state.market else self.state.market
                    balances = await self.adapter.get_balance(coin)
                    volume = self._sell_volume(sum(available_amount(b) for b in balances))
                    if volume > 0:
                        result = await self.adapter.sell_market(self.state.market, volume)
                        if result.success:
                            self.state.internal["position"] = False
                            self.state.internal["held_qty"] = None
                            profit = (price - entry) * volume
                            self.state.pnl += profit
                            self.state.trade_count += 1
                            logger.info(f"[VB] 매도 ({reason}) price={price:.0f} profit={profit:.0f}")
                            self._record_order(
                                event="fill", side="SELL", qty=volume, price=(price or None),
                                order_no=result.order_id, status="SUCCESS",
                                meta={"reason": reason, "entry_price": entry, "profit": profit},
                            )
                        else:
                            self._record_order(
                                event="reject", side="SELL", qty=volume, price=(price or None),
                                status="FAILED", message=(result.message or None),
                                meta={"reason": reason},
                            )
                except Exception as e:
                    logger.error(f"[VB] 매도 에러: {e}")

    async def on_stop(self) -> None:
        # 포지션 보유 시 시장가 청산
        if self.state.internal.get("position"):
            # ★일어난 일을 «고객이 보는 자리» 에도 남긴다 (2026-09-26)★
            #   이 청산은 **실돈 시장가 매도**인데, 거절되거나 터져도 여태 남는
            #   곳은 매매일지 한 줄과 서버 로그뿐이었다 — [중지] 를 누른 고객이
            #   받는 말은 라우트의 「중지 완료」 하나였고, 전략이 꺼진 뒤로는
            #   그 코인을 팔아 줄 것이 아무것도 없었다. 이 표를 두면 stop 라우트가
            #   `coin_stop_exit_note()` 로 참말 한 문장을 함께 돌려준다.
            #   ★주문 동작은 한 줄도 안 바뀐다★ 같은 호출·같은 인자·같은 순서다.
            exit_report: Dict[str, Any] = {
                "attempted": False,   # sell_market 을 실제로 냈는가
                "volume": None,       # 팔려고 한 수량(모르면 None — 0 이라 적지 않는다)
                "sold": False,        # 거래소가 «성공» 이라 답했는가
                "error": None,        # 도중에 끊겼으면 그 사유
                "message": None,      # 거래소가 준 거절 사유(원문)
            }
            self.state.internal["stop_exit"] = exit_report
            try:
                coin = self.state.market.split("-")[1] if "-" in self.state.market else self.state.market
                balances = await self.adapter.get_balance(coin)
                volume = self._sell_volume(sum(available_amount(b) for b in balances))
                if volume > 0:
                    exit_report["volume"] = volume
                    exit_report["attempted"] = True
                    result = await self.adapter.sell_market(self.state.market, volume)
                    exit_report["sold"] = bool(getattr(result, "success", False))
                    if not exit_report["sold"]:
                        exit_report["message"] = (getattr(result, "message", "") or None)
                    logger.info(f"[VB] 중지 — 포지션 청산 volume={volume}")
                    # 중지 청산은 «전략을 끄는 순간 나가는 실주문» 이라 오히려 더
                    # 남아야 한다 — 전략 행이 곧 사라져도 이 거래는 남는다.
                    self._record_order(
                        event=("fill" if result.success else "reject"), side="SELL",
                        qty=volume, order_no=(result.order_id or None),
                        status=("SUCCESS" if result.success else "FAILED"),
                        message=(None if result.success else (result.message or None)),
                        meta={"reason": "중지 청산"},
                    )
            except Exception as e:
                exit_report["error"] = str(e)
                logger.warning(f"[VB] stop error: {e}")


# ── 4. 모멘텀 전략 (RSI + MACD) ──────────────────────────────

class MomentumCoinStrategy(CoinStrategyRunner):
    """RSI + MACD 기반 코인 모멘텀 전략"""

    async def on_start(self) -> None:
        cfg = self.state.config
        self.rsi_period = int(cfg.get("coin_rsi_period", 14))
        self.rsi_oversold = float(cfg.get("coin_rsi_oversold", 30))
        self.rsi_overbought = float(cfg.get("coin_rsi_overbought", 70))
        self.macd_fast = int(cfg.get("coin_macd_fast", 12))
        self.macd_slow = int(cfg.get("coin_macd_slow", 26))
        self.macd_signal = int(cfg.get("coin_macd_signal", 9))
        self.invest_ratio = float(cfg.get("coin_invest_ratio", 0.2))
        self.state.internal["prices"] = []
        self.state.internal["position"] = False
        self.state.internal["entry_price"] = 0
        self.state.internal["last_signal"] = None
        self.state.internal["held_qty"] = None
        logger.info(f"[Momentum] Start market={self.state.market} RSI={self.rsi_period}")

    def _calc_rsi(self, prices: List[float], period: int) -> float:
        if len(prices) < period + 1:
            return 50.0
        deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]
        recent = deltas[-period:]
        gains = [d for d in recent if d > 0]
        losses = [-d for d in recent if d < 0]
        avg_gain = sum(gains) / period if gains else 0
        avg_loss = sum(losses) / period if losses else 0.0001
        rs = avg_gain / avg_loss
        return 100 - (100 / (1 + rs))

    def _calc_ema(self, data: List[float], period: int) -> List[float]:
        if not data:
            return []
        k = 2 / (period + 1)
        ema = [data[0]]
        for i in range(1, len(data)):
            ema.append(data[i] * k + ema[-1] * (1 - k))
        return ema

    def _calc_macd(self, prices: List[float]) -> tuple:
        """MACD, Signal, Histogram"""
        if len(prices) < self.macd_slow + self.macd_signal:
            return 0, 0, 0
        ema_fast = self._calc_ema(prices, self.macd_fast)
        ema_slow = self._calc_ema(prices, self.macd_slow)
        macd_line = [f - s for f, s in zip(ema_fast, ema_slow)]
        signal_line = self._calc_ema(macd_line, self.macd_signal)
        if not signal_line:
            return 0, 0, 0
        macd = macd_line[-1]
        signal = signal_line[-1]
        hist = macd - signal
        return macd, signal, hist

    async def run_cycle(self, ticker: CryptoTicker) -> None:
        price = ticker.trade_price
        if price <= 0:
            return

        prices = self.state.internal["prices"]
        prices.append(price)
        # 최대 200개 유지
        if len(prices) > 200:
            self.state.internal["prices"] = prices[-200:]
            prices = self.state.internal["prices"]

        min_data = max(self.rsi_period + 1, self.macd_slow + self.macd_signal)
        if len(prices) < min_data:
            return

        rsi = self._calc_rsi(prices, self.rsi_period)
        macd, signal, hist = self._calc_macd(prices)

        has_position = self.state.internal.get("position", False)

        # 매수 신호: RSI 과매도 + MACD 상향돌파
        if not has_position:
            if rsi < self.rsi_oversold and hist > 0:
                try:
                    balances = await self.adapter.get_balance("KRW")
                    available = sum(available_amount(b) for b in balances if b.currency == "KRW")
                    buy_amount = available * self.invest_ratio
                    if buy_amount >= 5000:
                        result = await self._buy_and_track(buy_amount, price)
                        if result.success:
                            self.state.internal["position"] = True
                            self.state.internal["entry_price"] = price
                            self.state.internal["last_signal"] = "buy"
                            self.state.trade_count += 1
                            logger.info(f"[Momentum] 매수 RSI={rsi:.1f} MACD hist={hist:.2f} price={price:.0f}")
                            held_qty, held_meta = self._held_fields()
                            self._record_order(
                                event="fill", side="BUY", qty=held_qty, price=(price or None),
                                order_no=result.order_id, status="SUCCESS",
                                meta={"amount_krw": buy_amount, "reason": "RSI 과매도 + MACD 상향",
                                      "rsi": rsi, "macd_hist": hist, **held_meta},
                            )
                        else:
                            self._record_order(
                                event="reject", side="BUY", price=(price or None),
                                status="FAILED", message=(result.message or None),
                                meta={"amount_krw": buy_amount, "reason": "RSI 과매도 + MACD 상향"},
                            )
                except Exception as e:
                    logger.error(f"[Momentum] 매수 에러: {e}")

        # 매도 신호: RSI 과매수 + MACD 하향돌파
        elif has_position:
            if rsi > self.rsi_overbought and hist < 0:
                try:
                    coin = self.state.market.split("-")[1] if "-" in self.state.market else self.state.market
                    balances = await self.adapter.get_balance(coin)
                    volume = self._sell_volume(sum(available_amount(b) for b in balances))
                    if volume > 0:
                        result = await self.adapter.sell_market(self.state.market, volume)
                        if result.success:
                            entry = self.state.internal.get("entry_price", price)
                            profit = (price - entry) * volume
                            self.state.pnl += profit
                            self.state.internal["position"] = False
                            self.state.internal["held_qty"] = None
                            self.state.internal["last_signal"] = "sell"
                            self.state.trade_count += 1
                            logger.info(f"[Momentum] 매도 RSI={rsi:.1f} profit={profit:.0f}")
                            self._record_order(
                                event="fill", side="SELL", qty=volume, price=(price or None),
                                order_no=result.order_id, status="SUCCESS",
                                meta={"reason": "RSI 과매수 + MACD 하향", "entry_price": entry,
                                      "profit": profit, "rsi": rsi},
                            )
                        else:
                            self._record_order(
                                event="reject", side="SELL", qty=volume, price=(price or None),
                                status="FAILED", message=(result.message or None),
                                meta={"reason": "RSI 과매수 + MACD 하향"},
                            )
                except Exception as e:
                    logger.error(f"[Momentum] 매도 에러: {e}")

    async def on_stop(self) -> None:
        if self.state.internal.get("position"):
            # ★일어난 일을 «고객이 보는 자리» 에도 남긴다 (2026-09-26)★
            #   이 청산은 **실돈 시장가 매도**인데, 거절되거나 터져도 여태 남는
            #   곳은 매매일지 한 줄과 서버 로그뿐이었다 — [중지] 를 누른 고객이
            #   받는 말은 라우트의 「중지 완료」 하나였고, 전략이 꺼진 뒤로는
            #   그 코인을 팔아 줄 것이 아무것도 없었다. 이 표를 두면 stop 라우트가
            #   `coin_stop_exit_note()` 로 참말 한 문장을 함께 돌려준다.
            #   ★주문 동작은 한 줄도 안 바뀐다★ 같은 호출·같은 인자·같은 순서다.
            exit_report: Dict[str, Any] = {
                "attempted": False,   # sell_market 을 실제로 냈는가
                "volume": None,       # 팔려고 한 수량(모르면 None — 0 이라 적지 않는다)
                "sold": False,        # 거래소가 «성공» 이라 답했는가
                "error": None,        # 도중에 끊겼으면 그 사유
                "message": None,      # 거래소가 준 거절 사유(원문)
            }
            self.state.internal["stop_exit"] = exit_report
            try:
                coin = self.state.market.split("-")[1] if "-" in self.state.market else self.state.market
                balances = await self.adapter.get_balance(coin)
                volume = self._sell_volume(sum(available_amount(b) for b in balances))
                if volume > 0:
                    exit_report["volume"] = volume
                    exit_report["attempted"] = True
                    result = await self.adapter.sell_market(self.state.market, volume)
                    exit_report["sold"] = bool(getattr(result, "success", False))
                    if not exit_report["sold"]:
                        exit_report["message"] = (getattr(result, "message", "") or None)
                    logger.info(f"[Momentum] 중지 — 포지션 청산")
                    self._record_order(
                        event=("fill" if result.success else "reject"), side="SELL",
                        qty=volume, order_no=(result.order_id or None),
                        status=("SUCCESS" if result.success else "FAILED"),
                        message=(None if result.success else (result.message or None)),
                        meta={"reason": "중지 청산"},
                    )
            except Exception as e:
                exit_report["error"] = str(e)
                logger.warning(f"[Momentum] stop error: {e}")


# ── 전략 팩토리 ───────────────────────────────────────────────

STRATEGY_MAP = {
    "grid": GridStrategy,
    "dca": DCAStrategy,
    "volatility_breakout": VolatilityBreakoutStrategy,
    "momentum_coin": MomentumCoinStrategy,
}


def create_strategy_runner(
    adapter: CryptoExchangeAdapter,
    state: StrategyState,
) -> CoinStrategyRunner:
    """전략 타입 문자열 → Runner 인스턴스"""
    cls = STRATEGY_MAP.get(state.strategy_type)
    if not cls:
        raise ValueError(f"알 수 없는 코인 전략: {state.strategy_type}. 지원: {list(STRATEGY_MAP.keys())}")
    return cls(adapter, state)


# ── 전략 매니저 (라이프사이클 관리) ───────────────────────────

class CoinStrategyManager:
    """활성 코인 전략 관리 — start/stop/tick"""

    def __init__(self):
        self._runners: Dict[int, CoinStrategyRunner] = {}   # strategy_id → runner
        self._adapters: Dict[str, CryptoExchangeAdapter] = {}  # "upbit:{user_id}" → adapter
        self._tasks: Dict[int, asyncio.Task] = {}

    async def start_strategy(
        self,
        strategy_id: int,
        user_id: int,
        exchange: str,
        market: str,
        strategy_type: str,
        config: Dict[str, Any],
        access_key: str,
        secret_key: str,
        restore_internal: Optional[Dict[str, Any]] = None,
    ) -> StrategyState:
        """전략 시작. `restore_internal` 은 서버 재시작 뒤 재개(`coin_strategy_resume`) 전용 —
        `on_start()` 가 비운 내부 상태 위에 덮어써 이중주문을 막는다."""
        if strategy_id in self._runners:
            raise RuntimeError(f"전략 {strategy_id} 이미 실행 중")

        # 어댑터 생성 및 연결
        adapter_key = f"{exchange}:{user_id}"
        adapter = self._adapters.get(adapter_key)
        if not adapter:
            adapter = get_crypto_exchange(exchange)
            connected = await adapter.connect(access_key, secret_key)
            if not connected:
                raise ConnectionError(f"{exchange} 연결 실패")
            self._adapters[adapter_key] = adapter

        state = StrategyState(
            strategy_id=strategy_id,
            user_id=user_id,
            exchange=exchange,
            market=market,
            strategy_type=strategy_type,
            config=config,
            status="running",
            started_at=datetime.now(timezone.utc),
        )

        runner = create_strategy_runner(adapter, state)
        await runner.on_start()
        if restore_internal:
            state.internal.update(restore_internal)
        self._runners[strategy_id] = runner

        # 백그라운드 틱 루프 시작
        task = asyncio.create_task(self._tick_loop(strategy_id))
        self._tasks[strategy_id] = task

        logger.info(f"[CoinManager] 전략 {strategy_id} 시작 ({strategy_type} on {exchange}:{market})")
        return state

    async def stop_strategy(self, strategy_id: int) -> Optional[StrategyState]:
        """전략 중지"""
        runner = self._runners.get(strategy_id)
        if not runner:
            return None

        runner.state.status = "stopped"

        # 태스크 취소
        task = self._tasks.pop(strategy_id, None)
        if task and not task.done():
            task.cancel()

        await runner.on_stop()
        del self._runners[strategy_id]

        logger.info(f"[CoinManager] 전략 {strategy_id} 중지")
        return runner.state

    def get_state(self, strategy_id: int) -> Optional[StrategyState]:
        runner = self._runners.get(strategy_id)
        return runner.state if runner else None

    def list_active(self, user_id: Optional[int] = None) -> List[StrategyState]:
        states = [r.state for r in self._runners.values()]
        if user_id is not None:
            states = [s for s in states if s.user_id == user_id]
        return states

    @staticmethod
    def _read_halt_blocks() -> Dict[str, Optional[str]]:
        """정지 3종(2026-10-28 · 토니) — `{"buy": 사유|None, "sell": 사유|None}`.

        읽기 실패는 **매수만** 막는다(fail-closed 는 신규 진입에만). 정지 여부를 모르는 채로
        열린 포지션의 손절 매도까지 막으면 손실이 커진다 — 매도는 그대로 둔다.
        """
        try:
            from app.db.database import SessionLocal
            from app.services.platform_halt import is_halted_for

            db = SessionLocal()
            try:
                out: Dict[str, Optional[str]] = {}
                for side in ("buy", "sell"):
                    halted, note = is_halted_for(db, "crypto", side)
                    out[side] = note if halted else None
                return out
            finally:
                db.close()
        except Exception as e:  # noqa: BLE001
            logger.error(f"[CoinManager] 킬스위치 조회 실패 — 이번 틱 매수만 보수적으로 막음: {e}")
            return {"buy": "플랫폼 긴급 정지 중(상태 확인 실패 — 매수 보수적으로 스킵)", "sell": None}

    @staticmethod
    def _check_platform_halt() -> tuple:
        """플랫폼 전역 킬스위치(코인 자산군) — `(막혔는가, 사유)`.

        (2026-10-18 · 토니 승인 "진행해") 세 주문 진입점 중 하나 — 실시간 코인
        전략 폴링 루프. 판정은 `platform_halt` 한 벌만 본다. 조회 자체가 터지면
        "안 막혔다" 로 단정하지 않고 **일단 막는다** — 못 멈추는 것보다
        한 틱 쉬는 쪽이 낫다(§178).
        """
        try:
            from app.db.database import SessionLocal
            from app.services.platform_halt import is_halted_for

            db = SessionLocal()
            try:
                return is_halted_for(db, "crypto")
            finally:
                db.close()
        except Exception as e:  # noqa: BLE001
            logger.error(f"[CoinManager] 킬스위치 조회 실패 — 이번 틱 보수적으로 스킵: {e}")
            return True, "플랫폼 긴급 정지 중(상태 확인 실패 — 보수적으로 스킵)"

    @staticmethod
    def _read_is_active(strategy_id: int) -> tuple:
        """DB 가 이 전략을 뭐라고 하는가 (동기). 돌려주는 것: `(is_active, row_missing)`

        ★세 가지를 갈라 돌려준다 — 판정은 `coin_should_stop_from_db()` 한 벌이 한다★
          · `(True, False)`  — 행이 있고 켜져 있다.
          · `(False, False)` — 행이 있고 **고객이 껐다.**
          · `(None, True)`   — **조회는 성공했는데 행이 없었다** = 전략이 지워졌다.
          · `(None, False)`  — DB 를 **못 읽었다.** 모르는 것이지 꺼진 것이 아니다(§178).

        「행이 없다」와 「DB 가 죽었다」를 둘 다 `None` 으로 뭉개면, 고객이 [삭제] 를
        눌러 행이 사라진 전략의 러너가 다른 워커에서 **영원히 실주문을 낸다**
        (2026-09-10 실측, BACKLOG ᵃ⁴-①). 조회 성공/예외는 원래 갈라져 있다.
        """
        try:
            from app.db.database import SessionLocal
            from app.models.models import Strategy

            db = SessionLocal()
            try:
                row = db.query(Strategy.is_active).filter(
                    Strategy.id == strategy_id
                ).first()
            finally:
                db.close()
            if row is None:  # 조회는 됐는데 행이 없다 = 지워졌다(증명됨)
                return None, True
            return bool(row[0]), False
        except Exception as e:  # DB 를 못 읽은 것이지 전략이 꺼진 것이 아니다
            logger.warning(f"[CoinManager] 중지신호 확인 실패 sid={strategy_id}: {e}")
            return None, False

    @staticmethod
    def _write_performance(strategy_id: int, pnl: float, trade_count: int) -> bool:
        """도는 동안의 성과 두 칸을 DB 에 적는다 (동기). 적었으면 True.

        ★[중지] 라우트와 **같은 두 자리**에 적는다★ `settings["pnl"]`·
          `["trade_count"]` 와 `performance` 의 같은 두 칸 — 목록 라우트가
          러너 없는 워커에서 읽는 자리가 바로 여기다(`crypto.py:909`).
        ★상태는 안 건드린다★ `is_active`·`status`·`stopped_at` 은 손대지 않는다.
          여기서 상태를 적으면 ᵃ⁴ 의 중지 브레이크(다른 워커가 `is_active=False`
          를 읽어 루프를 멈추는 규칙)를 이 루프가 스스로 지워 버린다.
        ★못 적어도 매매는 계속된다★ DB 가 잠깐 죽은 것이 주문을 멈출 이유는
          아니다. False 를 돌려주면 다음 틱이 같은 값을 다시 적어 본다.
        """
        try:
            from app.db.database import SessionLocal
            from app.models.models import Strategy

            db = SessionLocal()
            try:
                row = db.query(Strategy).filter(Strategy.id == strategy_id).first()
                if row is None:  # 고객이 지운 전략 — 없는 행을 되살리지 않는다
                    return False
                settings = dict(row.settings or {})
                performance = dict(row.performance or {})
                settings["pnl"] = pnl
                settings["trade_count"] = trade_count
                performance["pnl"] = pnl
                performance["trade_count"] = trade_count
                # JSON 칼럼은 **새 딕셔너리를 물려야** 바뀐 것으로 본다.
                row.settings = settings
                row.performance = performance
                db.commit()
            finally:
                db.close()
            return True
        except Exception as e:
            logger.warning(f"[CoinManager] 성과 기록 실패 sid={strategy_id}: {e}")
            return False

    @staticmethod
    def _write_internal(strategy_id: int, strategy_type: str, snap: Dict[str, Any]) -> bool:
        """재개용 내부 상태를 `settings["runner_internal"]` 에 적는다 (동기). 꺼진 전략엔 안 적는다."""
        try:
            from app.db.database import SessionLocal
            from app.models.models import Strategy

            db = SessionLocal()
            try:
                row = db.query(Strategy).filter(Strategy.id == strategy_id).first()
                if row is None or not row.is_active:
                    return False
                settings = dict(row.settings or {})
                settings["runner_internal"] = {
                    "v": 1, "type": strategy_type,
                    "saved_at": datetime.now(timezone.utc).isoformat(), "data": snap,
                }
                row.settings = settings
                db.commit()
            finally:
                db.close()
            return True
        except Exception as e:  # noqa: BLE001 — 못 적어도 매매는 계속, 다음 틱에 다시
            logger.warning(f"[CoinManager] 재개 스냅숏 기록 실패 sid={strategy_id}: {e}")
            return False

    async def _stop_from_stop_signal(self, strategy_id: int) -> None:
        """다른 워커가 처리한 [중지] 를 이 프로세스에도 반영한다.

        `stop_strategy()` 를 그대로 부르지 않는 이유 — 그쪽은 틱 태스크를
        `cancel()` 하는데, 여기서는 **그 태스크가 자기 자신**이라 뒷정리
        (`on_stop()`)가 `CancelledError` 로 끊긴다.
        """
        runner = self._runners.get(strategy_id)
        if not runner:
            return
        runner.state.status = "stopped"
        self._tasks.pop(strategy_id, None)  # 자기 자신이므로 cancel 하지 않는다
        try:
            await runner.on_stop()
        except Exception as e:
            logger.warning(f"[CoinManager] on_stop 실패 sid={strategy_id}: {e}")
        self._runners.pop(strategy_id, None)
        logger.info(
            f"[CoinManager] 전략 {strategy_id} 중지 — DB 에서 확인"
            " (다른 워커가 [중지] 를 받았거나 고객이 전략을 지웠다)"
        )

    async def _tick_loop(self, strategy_id: int) -> None:
        """전략별 시세 폴링 루프 (5초 간격)"""
        runner = self._runners.get(strategy_id)
        if not runner:
            return

        last_written: Optional[tuple] = None
        from app.services.coin_strategy_resume import snapshot_internal, snapshot_signature
        stype = runner.state.strategy_type
        last_snap_sig: Optional[str] = None

        def _snap_if_changed():
            snap = snapshot_internal(stype, runner.state.internal)
            sig = snapshot_signature(snap)
            return (snap, sig) if sig is not None and sig != last_snap_sig else (None, None)

        while runner.state.status == "running":
            try:
                ticker = await runner.adapter.get_ticker(runner.state.market)
                runner.state.last_tick = ticker
                # ★플랫폼 전역 킬스위치(2026-10-18)★ 막혀 있으면 이번 틱은 시세만
                #   갱신하고 매수/매도는 만들지 않는다(§178 — 가짜 성공 금지).
                #   ★`continue` 하지 않는다★ 아래 is_active 확인([중지] 반영)까지
                #   막히면 정지 중에는 고객이 [중지] 를 눌러도 영원히 안 먹힌다.
                blocks = await asyncio.to_thread(self._read_halt_blocks)
                runner.halt_blocks = blocks
                if blocks.get("buy") and blocks.get("sell"):
                    # 매매정지 — 매수·매도 모두 막혔으니 이번 틱은 주문을 만들지 않는다.
                    runner.state.last_error = blocks["buy"]
                else:
                    # 매수정지·매도정지(또는 정지 아님) — 사이클은 돌고, 막힌 쪽 주문만
                    # 어댑터 문지기(`_HaltGatedAdapter`)가 거절한다. 손절 매도는 매수정지에서 진행된다.
                    await runner.run_cycle(ticker)
                    # ★지난 실패를 끌고 다니지 않는다(§178)★ 이 칸은 목록 라우트가
                    #   고객 화면으로 실어 보낸다(`CryptoStrategyOut.last_error`).
                    #   지우지 않으면 한 번 스친 오류가 **끝까지** 카드에 남아, 멀쩡히
                    #   도는 전략을 「건너뛰는 중」이라고 말하게 된다. 즉 이 칸의 뜻은
                    #   «지금까지 한 번이라도 터졌는가» 가 아니라 **«가장 최근 회차가
                    #   실패했는가»** 다. 매매일지 중복을 막는 `last_logged_error` 는
                    #   그대로 둔다 — 같은 사유가 다시 나도 일지를 두 번 적지 않는다.
                    runner.state.last_error = ""
                # ★재시작 뒤 재개용 스냅숏★ 주문을 낸 바로 그 회차에 저장한다 —
                #   그리드 주문표를 잃으면 재개가 새 그리드를 겹쳐 깐다(`coin_strategy_resume`).
                snap, sig = _snap_if_changed()
                if sig is not None and await asyncio.to_thread(
                    self._write_internal, strategy_id, stype, snap
                ):
                    last_snap_sig = sig
            except asyncio.CancelledError:
                # 종료(배포) 중에도 마지막 상태는 남긴다 — 루프가 닫히는 중이라 잠깐 막혀도 된다.
                snap, sig = _snap_if_changed()
                if sig is not None:
                    self._write_internal(strategy_id, stype, snap)
                break
            except Exception as e:
                runner.state.last_error = str(e)
                logger.warning(f"[CoinManager] tick error sid={strategy_id}: {e}")
                # ★고객에게도 말한다★ 시세 조회·전략 본문이 터진 회차도 여태
                #   서버 로그뿐이었다. 사유가 바뀐 회에만 한 줄 남는다.
                runner._record_cycle_error(e, where="tick")
            await asyncio.sleep(5)
            # ★도는 동안에도 «지금까지 얼마» 를 남긴다★ (BACKLOG ᵃ⁴-②′) 성과는
            #   러너 메모리에만 쌓여, 목록 요청이 다른 워커로 가거나 서버가
            #   재시작되면 고객이 그 숫자를 영영 못 봤다. 값이 바뀐 회차에만 적는다.
            to_write = coin_performance_to_persist(
                runner.state.pnl, runner.state.trade_count, last_written
            )
            if to_write is not None and await asyncio.to_thread(
                self._write_performance, strategy_id, to_write[0], to_write[1]
            ):
                last_written = to_write
            # ★[중지] 는 다른 워커로 갔을 수 있다★ 프로세스 둘이 함께 보는 곳은
            #   DB 뿐이다. 「고객이 껐다」가 **증명될 때만** 이 루프도 멈춘다.
            is_active, row_missing = await asyncio.to_thread(
                self._read_is_active, strategy_id
            )
            if coin_should_stop_from_db(
                is_active,
                runner.state.started_at,
                datetime.now(timezone.utc),
                row_missing=row_missing,
            ):
                await self._stop_from_stop_signal(strategy_id)
                break


# 싱글턴 인스턴스
coin_strategy_manager = CoinStrategyManager()
