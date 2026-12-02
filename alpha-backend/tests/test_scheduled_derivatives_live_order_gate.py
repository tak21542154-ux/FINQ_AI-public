# -*- coding: utf-8 -*-
"""국내 선물·옵션 예약매매가 **90초 만에 스스로 정지하지 않는가.**

★여기는 '거절 폭탄' 이 아니었다 — 백로그가 가정한 것과 다르다★
`kr_futures`·`kr_options` 는 증권사까지 주문이 나가지도 않는다.
`kis_derivatives_broker._LIVE_ORDER_ENABLED = False` 라 어댑터가 POST 전에 막고
``success=False, "선물옵션 실주문 미검증 — …(주문 미전송)"`` 을 돌려준다.
가짜 체결을 만들지 않는 그 판단 자체는 옳다(§178).

★진짜 피해는 그 다음 줄에 있었다★ 엔진은 그 실패를 `rejected` 로 적고
`_apply_circuit_breaker` 를 +1 한다. 그런데 그 문구에는 `_MARKET_CLOSED_HINTS`
("휴장"·"거래시간"·"market closed" …) 가 **하나도 없다** — 아래 첫 테스트가
그것을 실측으로 고정한다. 즉 '장이 아니라서' 가 아니라 '전략이 고장나서' 로
세어진다. 엔진은 30초 폴링이므로 조건이 처음 맞는 순간부터 **약 90초 만에
3연속 실패**로 CB(임계 3)가 터져 `status='paused'` ·
`exit_reason='circuit_breaker'` 가 된다. **자동 재개는 없다.**

그래서 고객이 겪던 것: 등록 화면은 `LIVE_ORDER_UNSUPPORTED` 로 "조건 감시·기록은
동작하지만 주문은 나가지 않습니다" 라고 **약속한다.** 그런데 조건이 처음 맞는
순간 전략이 통째로 멈추고 사유는 '서킷브레이커' 로 표시된다 — 감시도 기록도
거기서 끝난다. 약속이 지켜지지 않았고, 정상 상태가 고장으로 보였다.

★★아래 절반은 '막지 않는다' 를 고정한다 — 그쪽이 더 위험하다★★
주식·미국주식·코인·현물·해외선물은 실주문 경로가 살아 있다. 그것까지 막으면
고객이 매매를 통째로 잃는다. 실주문 스위치가 켜지는 날 문이 저절로 열리는지도
함께 고정한다 — 안 열리면 스위치를 켜고도 주문이 안 나간다.
"""
import pytest

import app.engine.scheduled_strategy_engine as E
from app.api.routes.scheduled_strategy import LIVE_ORDER_UNSUPPORTED


class _S:
    """가드가 읽는 필드만 가진 최소 전략."""
    def __init__(self, asset_class):
        self.id = 1
        self.venue = "auto"
        self.asset_class = asset_class


# ── ㉠ 문제의 뿌리 — 어댑터 거절 문구가 CB 를 올린다 ────────────────────────

def test_어댑터_미전송_문구는_장마감으로_안_걸러져_CB를_올린다():
    """이 테스트가 깨지면 위 전제가 바뀐 것이다 — 가드를 지우기 전에 여기부터 보라."""
    msg = ("선물옵션 실주문 미검증 — 실키(선물옵션 계좌)·장중 검증 후 "
           "_LIVE_ORDER_ENABLED 활성화 필요. (주문 미전송)")
    assert E._is_market_closed_reason(msg) is False, (
        "이 문구가 '장 마감' 으로 걸러지면 CB 가 안 올라간다 — 그러면 이 가드는 불필요하다"
    )


def test_CB_임계는_3이고_자동재개가_없다():
    """30초 폴링 × 3 = 90초. 이 숫자가 '90초 만에 정지' 의 근거다."""
    assert E.CB_MAX_CONSECUTIVE_FAILURES == 3


# ── ㉡ 막아야 하는 자리 ─────────────────────────────────────────────────────

@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_실주문_미지원_자산군은_주문을_시도하지_않는다(ac):
    note = E._live_order_unsupported_note(_S(ac))
    assert note is not None, f"{ac} 는 실주문이 나가지 않는데 주문을 시도한다 — CB 로 정지한다"
    assert note == LIVE_ORDER_UNSUPPORTED[ac], "사유는 등록 화면이 약속한 문구와 같아야 한다"


@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_사유가_고장이_아니라_미지원이라고_말한다(ac):
    """§178 — '주문이 체결되지 않았습니다' 는 계좌·연결 고장으로 오해된다."""
    note = E._live_order_unsupported_note(_S(ac))
    assert "실주문 전송이 아직 지원되지 않습니다" in note
    assert "조건 감시·기록은 동작" in note


# ── ㉢ 절대 막으면 안 되는 자리 (막으면 고객이 매매를 잃는다) ────────────────

@pytest.mark.parametrize("ac", ["stock", "us_stock", "crypto", "spot", "futures"])
def test_실주문이_되는_자산군은_한_곳도_막지_않는다(ac):
    assert E._live_order_unsupported_note(_S(ac)) is None, (
        f"{ac} 는 실주문 경로가 살아 있다 — 막으면 고객 매매가 통째로 사라진다"
    )


def test_asset_class가_없거나_이상해도_막지_않는다():
    class _Bare:
        id = 1
    assert E._live_order_unsupported_note(_Bare()) is None
    assert E._live_order_unsupported_note(_S(None)) is None
    assert E._live_order_unsupported_note(_S("")) is None


# ── ㉣ 실주문 스위치가 켜지면 문이 저절로 열려야 한다 ───────────────────────

@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_LIVE_ORDER_ENABLED가_켜지면_더는_막지_않는다(ac, monkeypatch):
    """상수를 복제해 뒀다면 스위치를 켜도 여기가 계속 막는다 — 그것을 잡는다."""
    from app.adapters import kis_derivatives_broker as deriv
    monkeypatch.setattr(deriv, "_LIVE_ORDER_ENABLED", True, raising=False)
    assert E._live_order_unsupported_note(_S(ac)) is None


# ── ㉤ 가드를 만들고 안 붙이면 아무것도 막지 못한다 ─────────────────────────

def test_가드가_평가루프에_실제로_붙어_있다():
    import inspect
    src = inspect.getsource(E._evaluate_one)
    assert "_live_order_unsupported_note(strategy)" in src, "가드가 _evaluate_one 에 없다"
    # 상태 분기(pending_entry/entering/exiting/entered)보다 **앞**이어야 네 갈래 전부 덮는다.
    assert src.index("_live_order_unsupported_note") < src.index('if strategy.status == "pending_entry":'), (
        "가드가 상태 분기 뒤에 있으면 분할매수·청산 경로가 그대로 뚫린다"
    )
    # 시세 조회보다는 **뒤**여야 '감시는 계속된다' 는 약속이 지켜진다.
    assert src.index("_get_current_price") < src.index("_live_order_unsupported_note"), (
        "시세 조회 앞에서 끊으면 감시가 멈춘 것이다 — 등록 화면의 약속과 다르다"
    )
