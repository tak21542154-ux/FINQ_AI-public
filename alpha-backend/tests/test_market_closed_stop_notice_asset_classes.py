# -*- coding: utf-8 -*-
"""정정 사유가 「누구의 장이 마감됐는지」를 말하지 않던 문제 (2026-09-17 · P00 ①-1ᵉ).

★고객이 겪던 일★ 업비트(코인) 계좌로 인스턴스를 만든 고객이 토요일에 [▶ 시작] 을
누른다. 목록이 곧 '중지' 로 돌아가고 이런 사유가 붙는다 —
「장이 마감되어 매매 엔진이 오늘 몫을 마치고 스스로 종료 … **다음 개장에** '시작' 을
누르고 전략도 다시 켜 주세요」. 그런데 그 고객의 거래소는 **지금 열려 있다.**
「내 장은 안 닫혔는데?」 하고 곧바로 다시 누르면 **같은 자리에서 또 꺼지고, 그
인스턴스의 예약매매 전략이 또 함께 일시정지된다**(자동 재개 없음).

★근거(추측 0건)★ `RuntimeInstance._run_loop` 은 자산군을 보지 않고 늘
`StrategyEngine` 을 만들고, 그 엔진은 KRX 요일·시각만 보는 `TradingScheduler` 를
문다 — 그래서 업비트·미국주식 계좌로 만든 인스턴스도 **같은 초에** 여기서 끝난다
(그 사실 자체는 `test_engine_window_covers_all_asset_classes.py` 가 실제로 돌려서
잰다. 여기서는 **그 사실을 고객에게 말하는가**만 잰다).

★무엇이 빠져 있었나★ 「누르기 전」·「누른 뒤」 두 쪽지는 ①-1ᵈ 로 이미 그 사실을
말한다. 정작 **사고가 난 뒤 고객이 읽는 이 한 줄**만 못 받았다. 알면서 말하지
않는 것도 거짓이다(§178).
"""

import pytest

from app.engine.scheduler import (
    ENGINE_WINDOW_LINE,
    market_closed_pre_start_note,
    market_closed_start_note,
)
from app.services.instance_manager import (
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_MARKET_CLOSED,
    SYSTEM_STOP_PAUSED_KEY,
    SYSTEM_STOP_REASON_KEY,
    SYSTEM_STOP_RUNTIME_LOST,
    system_stop_notice,
)


class _Inst:
    """정정 표시가 붙은 뒤의 인스턴스 — 화면이 읽는 그 상태 그대로."""

    def __init__(self, *, paused=0, reason=SYSTEM_STOP_MARKET_CLOSED,
                 broker_type="upbit", asset_class="crypto_spot"):
        self.id = 1
        self.status = "stopped"
        self.broker_type = broker_type
        self.asset_class = asset_class
        self.config = {
            "system_stopped_at": "2026-09-19T15:31:00+09:00",
            SYSTEM_STOP_FROM_KEY: "running",
            SYSTEM_STOP_REASON_KEY: reason,
            SYSTEM_STOP_PAUSED_KEY: paused,
        }


def _notice(**kw) -> str:
    return system_stop_notice(_Inst(**kw))


# ── ★핵심★ 코인·미국주식 고객이 「내 얘기」로 읽는가 ─────────────────────────
@pytest.mark.parametrize("paused", [0, 1, 3])
def test_정정_사유가_계좌_종류를_가리지_않는다고_말한다(paused):
    """전략을 몇 건 멈췄든 이 사실은 똑같이 실려야 한다."""
    body = _notice(paused=paused)
    assert ENGINE_WINDOW_LINE in body, f"계좌 종류 안내가 빠졌다:\n{body}"


@pytest.mark.parametrize(
    "broker_type,asset_class",
    [
        ("upbit", "crypto_spot"),
        ("binance", "crypto_futures"),
        ("kis", "us_stock"),
        ("kiwoom", "kr_stock"),
    ],
)
def test_어느_계좌로_만든_인스턴스든_같은_글자를_받는다(broker_type, asset_class):
    """★한 벌이어야 한다★ 계좌마다 다른 말을 지어내면 그것이 곧 다음 거짓말이다."""
    body = _notice(broker_type=broker_type, asset_class=asset_class)
    assert ENGINE_WINDOW_LINE in body


def test_세_쪽지가_같은_글자를_쓴다():
    """★이 시험이 «드리프트» 를 잡는다★ 한 곳만 고치면 여기서 걸린다.

    누르기 전 · 누른 뒤 · 사고 난 뒤 — 셋 다 같은 시간표를 말한다.
    (쪽지 둘은 장이 닫힌 때만 나오므로 토요일 정오를 대고 부른다.)
    """
    from datetime import datetime

    from app.core.venues import KST

    sat = datetime(2026, 9, 19, 12, 0, tzinfo=KST)   # 토요일 = CLOSED
    before = market_closed_pre_start_note(sat)
    pressed = market_closed_start_note(sat)
    assert before and pressed, "토요일인데 쪽지가 안 나왔다 — 표본이 이상하다"
    assert ENGINE_WINDOW_LINE in before["note"]
    assert ENGINE_WINDOW_LINE in pressed["note"]
    assert ENGINE_WINDOW_LINE in _notice()


# ── 말하지 «않는» 자리 (§178) ───────────────────────────────────────────────
def test_거래소가_마감됐다고_말하지_않는다():
    """닫히는 것은 이 앱의 엔진이지 거래소가 아니다."""
    body = _notice()
    assert "거래소가 마감" not in body
    assert "거래소는 24시간 열려 있고" in body


def test_재시작_갈래에는_이_문장을_붙이지_않는다():
    """서버가 죽어 사라진 갈래는 장 마감과 무관하다 — 상관없는 시간표를 들이밀지 않는다."""
    body = _notice(reason=SYSTEM_STOP_RUNTIME_LOST)
    assert body, "재시작 갈래 문구 자체가 사라졌다"
    assert ENGINE_WINDOW_LINE not in body


def test_사유를_모르는_갈래에도_붙이지_않는다():
    body = _notice(reason="어떤_새_버전이_적은_모르는_사유")
    assert ENGINE_WINDOW_LINE not in body


def test_멈추지_않은_인스턴스에는_아무_말도_없다():
    inst = _Inst()
    inst.status = "running"
    assert system_stop_notice(inst) == ""


# ── 종전에 하던 말이 사라지지 않았는지 ──────────────────────────────────────
def test_종전_문장들이_그대로_남아_있다():
    body = _notice(paused=2)
    assert "고객님이 멈춘 것이 아닙니다" in body
    assert "서버는 정상입니다" in body
    assert "예약매매 전략 2건도 함께 일시정지했습니다" in body
    assert "다음 개장에" in body
    # 재시작 갈래의 말은 여기 오면 안 된다(2026-09-16 에 걷어낸 거짓말).
    assert "재시작" not in body
    assert "체결 내역" not in body
