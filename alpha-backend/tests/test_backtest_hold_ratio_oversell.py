# -*- coding: utf-8 -*-
"""보유비율(hold_ratio)이 음수일 때 **보유 수량보다 많이 팔리던** 것을 막는다.

★고객이 겪던 것★ 트레이닝 시스템의 `holdv` 칸은 기본값이 -3.0 이고 입력이
`max: 0` 이라, 고객이 손대지 않고 [실행]만 눌러도 늘 음수가 엔진에 갔다.
엔진의 매도 수량은 `int(position_qty * (1 - hold_ratio / 100))` 이라 음수면
계수가 1 을 넘어 **없는 주식까지 팔았다.** 그 대금이 손익에 섞이고, 남은
음수 포지션이 다음 매수의 평단가를 망쳐 수익률까지 틀어졌다(§178).

★수정 전 실측(아래 합성 일봉과 같은 조건)★
  매도 1: 381주 / 114,300원   (참값 370주 / 111,000원)
  매도 2: 478주 / 336,862원 / 101.36%  (참값 476주 / 333,200원 / 100.0%)
  총수익률 44.2  (참값 44.42)

0~100 사이 값에서는 계수가 1 이하라 하한이 걸리지 않는다 — 그쪽 숫자는
한 값도 바뀌지 않는다. 그것도 아래에서 못 박는다.
"""
from app.engine.backtester import StrategyParams, run_backtest


def _bar(i: int, close: float) -> dict:
    return {"date": f"2026-01-{i + 1:02d}", "open": close, "high": close,
            "low": close, "close": close, "volume": 1000}


def _candles(closes):
    return [_bar(i, c) for i, c in enumerate(closes)]


# 20봉 평탄 → 급락(매수) → 급등(목표매도) → 재하락(재매수) → 급등(목표매도)
_SEQ = [1000.0] * 21 + [900.0] + [1200.0] * 3 + [700.0] * 3 + [1400.0] * 4


def _run(hold_ratio: float):
    params = StrategyParams(
        initial_amount=1_000_000, max_rounds=3, multiplier=1.0,
        drop_rate=3.0, target_rate=5.0, stop_loss=-30.0, hold_ratio=hold_ratio,
    )
    return run_backtest(params, prices=_candles(_SEQ))


def _sells(result):
    return [t for t in result.trades if t["type"] == "sell_target"]


class TestHoldRatioOversell:
    def test_음수_보유비율이어도_보유수량보다_많이_팔지_않는다(self):
        """화면 기본값 -3.0 — 수정 전에는 370주를 들고 381주를 팔았다."""
        sells = _sells(_run(-3.0))
        assert [t["qty"] for t in sells] == [370, 476]

    def test_음수_보유비율의_손익이_없는_주식_대금으로_부풀지_않는다(self):
        sells = _sells(_run(-3.0))
        assert [t["profit"] for t in sells] == [111000, 333200]

    def test_초과매도가_다음_매수의_평단가를_망치지_않는다(self):
        """수정 전 두 번째 거래의 수익률은 101.36% 였다 — 음수 포지션이 만든 값이다."""
        sells = _sells(_run(-3.0))
        assert [t["pnl_pct"] for t in sells] == [33.33, 100.0]

    def test_음수_보유비율은_전량매도와_같은_결과가_된다(self):
        """'남길 비율' 이 0 이하면 결국 다 파는 것이다 — 그보다 더 팔 수는 없다."""
        neg, zero = _run(-3.0), _run(0.0)
        assert _sells(neg) == _sells(zero)
        assert neg.total_return_pct == zero.total_return_pct == 44.42

    def test_0에서_100_사이_값은_예전과_한_값도_다르지_않다(self):
        """하한은 계수가 1 을 넘을 때만 걸린다 — 정상 범위 결과를 건드리지 않는다."""
        sells = _sells(_run(50.0))
        assert [t["qty"] for t in sells] == [185, 92, 46, 261, 131, 65, 33]

    def test_보유비율_100이면_한_주도_팔지_않는다(self):
        """계수가 0 이라 `sell_qty > 0` 에서 걸린다 — 하한과 무관하게 예전 그대로다."""
        assert _sells(_run(100.0)) == []


class TestHoldRatioRangeIsRealOnScreen:
    """트레이닝 시스템이 `holdv` 칸을 0~100 으로 연 근거를 엔진 쪽에서 못 박는다.

    화면은 이제 '매도 후 남길 비율(%)' 이라 부르고 0~100 을 받는다. 그 문구가
    사실이려면 엔진이 (1) 0 과 예전 기본값 -3.0 을 **같게** 다루고, (2) 0~100
    사이에서 실제로 **부분 매도**를 내고, (3) 100 에서 한 주도 팔지 않아야 한다.
    셋 중 하나라도 깨지면 화면 문구가 거짓이 된다(§178).
    """

    def test_기본값을_옮겨도_결과가_한_값도_바뀌지_않는다(self):
        """-3.0 → 0 은 고객이 보던 숫자를 건드리지 않는다."""
        before, after = _run(-3.0), _run(0.0)
        assert [(t["qty"], t["profit"]) for t in _sells(before)] == \
               [(t["qty"], t["profit"]) for t in _sells(after)]
        assert before.total_return == after.total_return
        assert before.total_return_pct == after.total_return_pct

    def test_0과_100_사이는_부분_매도가_실제로_나온다(self):
        """이 칸을 연 이유 — 고객이 분할 익절을 백테스트로 잴 수 있게 된다."""
        sells = _sells(_run(50.0))
        assert [t["qty"] for t in sells] == [185, 92, 46, 261, 131, 65, 33]
        assert len(sells) > len(_sells(_run(0.0)))

    def test_100은_한_주도_팔지_않는다(self):
        assert _sells(_run(100.0)) == []
