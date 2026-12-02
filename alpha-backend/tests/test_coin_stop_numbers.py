# -*- coding: utf-8 -*-
"""[중지] 가 «러너 없는 워커» 로 갔을 때 고객의 누적 손익·거래횟수가 살아남는가.

★2026-09-10 실측(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²ᵃ⁴-②)★ 운영은 워커 둘이라
(`alpha-backend/Dockerfile:35` `--workers 2`) [시작] 을 받은 워커와 [중지] 를
받은 워커가 갈라질 수 있다. 그때 `stop_strategy()` 는 `None` 을 돌려주는데
라우트는 `pnl = 0` · `trade_count = 0` 을 그대로 `settings`·`performance` 에
적었다 — 러너가 이 워커에 없었을 뿐인데 **고객의 실제 성과가 지워졌다.**

여기서 못박는 것 — 재지 못한 것은 «0» 이 아니라 «모른다» 이고, 모르는 회차는
**전에 적혀 있던 값을 안 건드린다**(§178).
"""

from app.services.coin_strategy_engine import coin_stop_numbers


def test_잰_값이_있으면_그것을_쓴다():
    assert coin_stop_numbers(12345.0, 7, 999.0, 1) == (12345.0, 7, True)


def test_잰_값이_0_이면_0_을_그대로_쓴다():
    """진짜로 0 인 회차까지 «모른다» 로 밀지 않는다 — 반대쪽 거짓말이 된다."""
    assert coin_stop_numbers(0.0, 0, 555.0, 3) == (0.0, 0, True)


def test_러너가_없으면_이전_값을_그대로_돌려주고_안_잰_것으로_표시한다():
    pnl, trade_count, measured = coin_stop_numbers(None, None, 555.0, 3)
    assert (pnl, trade_count) == (555.0, 3)
    assert measured is False


def test_러너가_없고_이전_값도_없으면_None_이다_0_이_아니다():
    """★이 항목의 핵심★ 0 을 지어내면 고객 화면에 «손익 0원» 이라는 거짓이 남는다."""
    assert coin_stop_numbers(None, None, None, None) == (None, None, False)


def test_한쪽만_비어도_안_잰_것으로_본다():
    assert coin_stop_numbers(12345.0, None, 555.0, 3) == (555.0, 3, False)
    assert coin_stop_numbers(None, 7, 555.0, 3) == (555.0, 3, False)


def test_판정은_이전_값을_고쳐_쓰지_않는다():
    """돌려주는 것은 받은 그대로여야 한다 — 여기서 반올림·형변환을 하면 안 된다."""
    prev_pnl = -1234.56
    pnl, trade_count, measured = coin_stop_numbers(None, None, prev_pnl, 0)
    assert pnl == prev_pnl
    assert trade_count == 0
    assert measured is False


# ──────────────────────────────────────────────────────────────────────────────
# coin_pnl_measured — 「잰 값인가」 (BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹)
# ──────────────────────────────────────────────────────────────────────────────

def test_pnl_measured_러너가_있으면_잰_값이다():
    from app.services.coin_strategy_engine import coin_pnl_measured
    # DB 에 아무것도 없어도 러너가 지금 재고 있다.
    assert coin_pnl_measured(True, None) is True


def test_pnl_measured_러너가_없고_DB에도_없으면_안_잰_것이다():
    """★이 회차가 고치는 자리★ 응답의 0.0 을 「본전」이라고 말하면 안 된다."""
    from app.services.coin_strategy_engine import coin_pnl_measured
    assert coin_pnl_measured(False, None) is False


def test_pnl_measured_러너가_없어도_DB에_적혀_있으면_잰_값이다():
    """[중지] 때 `coin_stop_numbers` 를 거쳐 적힌 값이다."""
    from app.services.coin_strategy_engine import coin_pnl_measured
    assert coin_pnl_measured(False, 0) is True          # 진짜 0원도 잰 값이다
    assert coin_pnl_measured(False, -1234.5) is True
    assert coin_pnl_measured(False, "0") is True        # DB JSON 왕복
    assert coin_pnl_measured(False, "  12.5 ") is True


def test_pnl_measured_숫자가_아닌_것은_안_받는다():
    from app.services.coin_strategy_engine import coin_pnl_measured
    assert coin_pnl_measured(False, "") is False
    assert coin_pnl_measured(False, "없음") is False
    assert coin_pnl_measured(False, {}) is False
    assert coin_pnl_measured(False, []) is False
    # 파이썬에서 bool 은 int 라 걸러 주지 않으면 True 가 1원이 된다.
    assert coin_pnl_measured(False, True) is False
    assert coin_pnl_measured(False, False) is False
