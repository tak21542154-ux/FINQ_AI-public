"""WILD_SNIPER 「누적 PnL」이 재시작을 넘어 «잰 값» 으로 남는지 (BACKLOG ᵃ⁴-②′ᶜ′).

봇의 `stats.pnl_total` 은 프로세스 메모리라 재시작마다 0 이 된다. 그래서 화면은
DB 에 적힌 청산 거래(`sniper_bot_trades.pnl_usdt`)의 합을 쓴다.
"""

import math

from app.services.sniper_recorded_stats import recorded_pnl_total


class TestRecordedPnlTotal:
    def test_더한다(self):
        assert recorded_pnl_total([12.5, -4.0, 1.5]) == (10.0, True)

    def test_거래가_없으면_잰_0_이다(self):
        # ★청산된 거래가 0건이면 실현손익은 실제로 0 이다★ 「모름」으로 밀면 그것도 거짓이다.
        assert recorded_pnl_total([]) == (0.0, True)

    def test_손익이_모두_0_이어도_잰_0_이다(self):
        assert recorded_pnl_total([0.0, 0.0]) == (0.0, True)

    def test_숫자가_아닌_칸이_하나라도_있으면_모름(self):
        # 일부만 더한 합계를 「누적」이라 부르지 않는다.
        assert recorded_pnl_total([10.0, None, 5.0]) == (None, False)
        assert recorded_pnl_total([10.0, "", 5.0]) == (None, False)
        assert recorded_pnl_total([10.0, "abc"]) == (None, False)

    def test_bool_은_손익이_아니다(self):
        # 파이썬에서 True 는 1 이다 — 받아 주면 1 USDT 를 벌었다고 말하게 된다.
        assert recorded_pnl_total([True]) == (None, False)
        assert recorded_pnl_total([1.0, False]) == (None, False)

    def test_문자열_숫자는_받는다(self):
        # DB JSON 왕복으로 문자열이 되어 돌아온 숫자까지만 받는다.
        assert recorded_pnl_total(["1.5", 2]) == (3.5, True)

    def test_nan_과_inf_는_손익이_아니다(self):
        assert recorded_pnl_total([float("nan")]) == (None, False)
        assert recorded_pnl_total([float("inf")]) == (None, False)
        assert recorded_pnl_total([1.0, "nan"]) == (None, False)

    def test_음수_누적도_그대로_낸다(self):
        # ★손실을 감추지 않는다★
        total, measured = recorded_pnl_total([-3.0, -7.25])
        assert measured is True
        assert math.isclose(total, -10.25)

    def test_정수도_받는다(self):
        assert recorded_pnl_total([3, -1]) == (2.0, True)


class TestLedgerPnlTotal:
    """빈 장부를 「전체 청산분 +0.00」이라 부르지 않는다 (2026-09-19).

    `sniper_bot_trades` 에 행을 적는 곳은 `wild_sniper._persist_trade` 한 곳뿐이고
    그 함수까지 닿는 길이 없다(`self.positions` 에 새 포지션을 담는 곳이 0곳 —
    v9 LEGAL 에서 봇은 주문을 내지 않고 신호만 알린다). 즉 0건은 «청산이 없었다»
    가 아니라 «이 제품이 봇 청산을 적지 않는다» 는 뜻이다.
    """

    def test_행이_0건이면_잰_값이_아니다(self):
        from app.services.sniper_recorded_stats import ledger_pnl_total

        assert ledger_pnl_total([], 0) == (None, False)

    def test_행이_있으면_종전_그대로_더한다(self):
        from app.services.sniper_recorded_stats import ledger_pnl_total

        assert ledger_pnl_total([12.5, -4.0, 1.5], 3) == (10.0, True)

    def test_행이_있고_손익이_모두_0_이면_잰_0_이다(self):
        # 정말로 적힌 청산이 있는데 합이 0 이면 그것은 잰 0 이다.
        from app.services.sniper_recorded_stats import ledger_pnl_total

        assert ledger_pnl_total([0.0, 0.0], 2) == (0.0, True)

    def test_행이_있어도_숫자가_아닌_칸이_섞이면_모름(self):
        from app.services.sniper_recorded_stats import ledger_pnl_total

        assert ledger_pnl_total([10.0, None], 2) == (None, False)

    def test_음수_건수는_빈_장부로_본다(self):
        from app.services.sniper_recorded_stats import ledger_pnl_total

        assert ledger_pnl_total([], -1) == (None, False)

    def test_종전_함수는_한_줄도_안_바뀐다(self):
        # `recorded_pnl_total` 의 「잰 0」 규칙은 장부에 적히는 길이 있을 때 옳다.
        # 이 회차는 그 규칙을 고치지 않고, 부르는 자리에서 가른다.
        assert recorded_pnl_total([]) == (0.0, True)
