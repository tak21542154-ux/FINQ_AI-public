"""장전 브리핑의 「시장 감성」이 **실제로 잰 지수**를 보는가.

★배경(2026-09-17 · BACKLOG ʷʳᵈ-c¹ᵇ)★
    `_judge_market_sentiment` 는 `market_data["futures"]` 로 ±0.15 를 더하게 돼
    있었는데, 그 키를 **채우는 곳이 코드 전체에 0곳**이었다. 즉 보정은 언제나 0
    이었고 시장 감성은 «우리 추천의 매수 비율» 하나로만 정해졌다 — 우리가 사라고
    한 종목이 많으면 시장이 강세라는 순환 논리다. 그 결과 08:30 푸시 한 줄에
    「시장 감성: 🟢 상승 | 9월 16일 마감 — 코스피 -3.00%」 가 나란히 찍힐 수 있었다.

    같은 `market_data` 에 이미 **잰** 코스피·코스닥이 들어 있다
    (`price_history.fetch_last_index_changes`). 이제 그것을 본다.

여기서 못 박는 것:

1. 지수가 크게 빠진 날은 우리 매수 비율이 반반이어도 강세라고 하지 않는다.
2. **못 잰 날은 종전 그대로다** — 지어낸 0% 로 판정을 흔들지 않는다(§178).
3. 근거 문구는 **무엇을 언제 잰 값인지** 밝힌다 — 날짜를 숨기면 연휴 뒤 브리핑에서
   나흘 전 값이 오늘 것으로 읽힌다.
"""

import pytest

from app.ai.report_generator import ReportGenerator


@pytest.fixture
def rg():
    return ReportGenerator()


def _half_and_half():
    """매수 50% — 지수를 안 보면 NEUTRAL 로 떨어지는 자리."""
    return (
        [{"stock_code": f"A{i:04d}", "action": "BUY", "confidence": 0.7} for i in range(5)]
        + [{"stock_code": f"B{i:04d}", "action": "SELL", "confidence": 0.3} for i in range(5)]
    )


class TestMeasuredIndexMovesTheVerdict:
    def test_crash_day_is_not_called_bullish(self, rg):
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(),
            market_data={"as_of": "2026-09-16", "kospi": -3.1, "kosdaq": -2.9},
        )
        assert b["market_sentiment"] == "BEARISH"

    def test_rally_day_lifts_the_verdict(self, rg):
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(),
            market_data={"as_of": "2026-09-16", "kospi": 2.0, "kosdaq": 1.4},
        )
        assert b["market_sentiment"] == "BULLISH"

    def test_small_move_changes_nothing(self, rg):
        """±0.5% 안쪽은 보정하지 않는다 — 잡음으로 판정을 흔들지 않는다."""
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(),
            market_data={"as_of": "2026-09-16", "kospi": 0.4, "kosdaq": -0.4},
        )
        assert b["market_sentiment"] == "NEUTRAL"

    def test_two_indices_are_averaged_not_summed(self, rg):
        """코스피 +2.0 · 코스닥 -1.4 → 평균 +0.30% → 보정 없음."""
        adj, text = ReportGenerator._index_sentiment_adjustment(
            {"as_of": "2026-09-16", "kospi": 2.0, "kosdaq": -1.4}
        )
        assert adj == 0.0
        assert text == "코스피·코스닥 9월 16일 마감 평균 +0.30%"


class TestUnmeasuredDaysAreUntouched:
    """★§178★ 못 잰 지수를 0% 로 메우면 «보합» 이라고 말하는 셈이 된다."""

    @pytest.mark.parametrize(
        "market_data", [None, {}, {"as_of": "2026-09-16"}, {"kospi": None, "kosdaq": None}]
    )
    def test_no_adjustment_and_no_words(self, market_data):
        assert ReportGenerator._index_sentiment_adjustment(market_data) == (0.0, None)

    def test_verdict_matches_the_old_behaviour(self, rg):
        recs = _half_and_half()
        before = rg.generate_morning_briefing(recommendations=recs, market_data=None)
        assert before["market_sentiment"] == "NEUTRAL"
        assert "코스피" not in before["sentiment_reason"]

    def test_half_measured_day_uses_only_what_was_measured(self, rg):
        """코스닥만 쟀으면 코스닥만 말한다 — 없는 코스피를 0 으로 채우면
        평균이 절반으로 희석돼 판정이 조용히 달라진다."""
        adj, text = ReportGenerator._index_sentiment_adjustment(
            {"as_of": "2026-09-16", "kosdaq": -2.0}
        )
        assert adj == -0.15
        assert text == "코스닥 9월 16일 마감 -2.00%"

    def test_bool_is_not_a_measurement(self):
        """`bool` 은 `int` 의 하위형이다 — 걸러 내지 않으면 True 가 +1% 로 더해진다."""
        assert ReportGenerator._index_sentiment_adjustment(
            {"as_of": "2026-09-16", "kospi": True}
        ) == (0.0, None)


class TestReasonStatesWhatWasMeasured:
    def test_reason_carries_index_and_date(self, rg):
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(),
            market_data={"as_of": "2026-09-16", "kospi": -3.1, "kosdaq": -2.9},
        )
        assert "코스피·코스닥 9월 16일 마감 평균 -3.00%" in b["sentiment_reason"]
        # 종목 근거도 함께 남는다 — 지수가 종목 집계를 밀어내면 안 된다.
        assert "시그널" in b["sentiment_reason"]

    def test_reason_reaches_the_customer_summary(self, rg):
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(),
            market_data={"as_of": "2026-09-16", "kospi": -3.1, "kosdaq": -2.9},
        )
        assert b["sentiment_reason"] in b["summary"]

    def test_flat_close_is_still_stated(self, rg):
        """보합 0.00% 는 **잰 값**이다 — 판정은 안 바뀌어도 말은 한다."""
        adj, text = ReportGenerator._index_sentiment_adjustment(
            {"as_of": "2026-09-16", "kospi": 0.0}
        )
        assert adj == 0.0
        assert text == "코스피 9월 16일 마감 +0.00%"

    def test_no_date_falls_back_to_the_closing_wording(self):
        """장 마감 요약처럼 `as_of` 가 없는 값은 종전 표기(「전일대비」)를 쓴다."""
        _, text = ReportGenerator._index_sentiment_adjustment({"kospi": -2.0})
        assert text == "코스피 전일대비 -2.00%"


class TestDeadFuturesKeyIsGone:
    """★없는 데이터로 판정하지 않는다★ `futures` 를 채우는 곳은 0곳이었다."""

    def test_source_no_longer_reads_futures(self):
        import inspect

        src = inspect.getsource(ReportGenerator._judge_market_sentiment)
        code = "\n".join(
            ln for ln in src.splitlines() if not ln.lstrip().startswith("#")
        )
        assert '"futures"' not in code and "'futures'" not in code

    def test_stray_futures_key_is_ignored(self, rg):
        """혹시 남아 있는 호출부가 `futures` 를 넘겨도 판정에 쓰지 않는다."""
        b = rg.generate_morning_briefing(
            recommendations=_half_and_half(), market_data={"futures": -5.0}
        )
        assert b["market_sentiment"] == "NEUTRAL"
