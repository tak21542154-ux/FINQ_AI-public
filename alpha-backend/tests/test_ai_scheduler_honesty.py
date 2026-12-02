"""AI 스케줄러 정직·시각 규약 회귀 고정 (§178 + KST).

배경 — 이 스케줄러는 `main.py` lifespan 에서 `ai_scheduler.start()` 로 **실제로
가동 중**이며, 결과를 **전체 활성 사용자 FCM 푸시**로 내보낸다. 그 상태에서:

  ① `_build_mock_price_history()` — `random.uniform(-0.02, 0.02)` 난수 워크로
     만든 가짜 주가를 삼성전자(005930) 등 **실종목 코드**에 붙여 6시그널 BUY/SELL
     을 산출하고, "AI 추천: 005930, 000660" 을 전 사용자에게 푸시했다.
  ② 장중 시그널도 같은 난수로 '이상 감지'를 만들어 "⚡ 세력 이상 감지!" 를
     최대 500명에게 푸시했다.
  ③ 스케줄 상수는 KST(08:30/15:30/22:00, 장 09:00~15:30)인데 naive
     `datetime.now()` 로 비교했다. Dockerfile 에 TZ 가 없어 컨테이너는 UTC —
     장전 브리핑이 17:30 KST 에, 장중 시그널이 심야에 돌았다.
  ④ 마감 요약은 산출된 적 없는 하드코딩 0.0 을 "오늘 수익률: +0.00%" 로 푸시했다.

이 파일은 위 네 가지가 되살아나지 못하게 고정한다.
"""

import inspect
from datetime import datetime, time, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.ai import ai_scheduler


# ── ① / ② 난수 주가 근절 ─────────────────────────────────────────────────────

class TestNoFabricatedPrices:
    def test_mock_price_builder_is_gone(self):
        """난수 주가 생성기 자체가 모듈에 남아있으면 안 된다."""
        assert not hasattr(ai_scheduler, "_build_mock_price_history")

    def test_no_random_calls_in_executable_code(self):
        """난수 호출이 **실행되는 코드**에 없어야 한다.

        문자열 검색은 쓰지 않는다 — 이 모듈의 주석이 '과거엔 random.uniform 을
        썼다'고 결함 이력을 설명하고 있어, 단순 substring 검사는 주석까지 잡아
        무의미하게 실패한다. AST 로 실제 호출만 본다.
        """
        import ast

        tree = ast.parse(inspect.getsource(ai_scheduler))
        calls = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
        ]
        offenders = [c for c in calls if c.startswith("random.")]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    @pytest.mark.asyncio
    async def test_morning_aborts_when_no_real_data(self):
        """★핵심★ 실데이터 0건이면 브리핑을 만들지도, 푸시하지도 않는다."""
        push = MagicMock()
        telegram = MagicMock()
        with (
            patch("app.ai.ai_scheduler.fetch_closes_map", AsyncMock(return_value={})),
            patch("app.ai.ai_scheduler.send_batch_push", push),
            patch("app.ai.ai_scheduler.send_telegram_alert", telegram),
            patch("app.ai.ai_scheduler.SessionLocal", MagicMock()),
        ):
            await ai_scheduler.default_morning_handler()

        push.assert_not_called()
        telegram.assert_not_called()

    @pytest.mark.asyncio
    async def test_morning_analyzes_only_available_codes(self):
        """조회된 종목만 분석 대상 — 없는 종목을 기본값으로 채우지 않는다."""
        recommender = MagicMock()
        recommender.recommend.return_value = {"stock_code": "005930", "action": "HOLD"}
        generator = MagicMock()
        generator.generate_morning_briefing.return_value = {
            "market_sentiment": "NEUTRAL", "summary": "s", "top_recommendations": [],
        }
        db = MagicMock()
        db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        with (
            patch(
                "app.ai.ai_scheduler.fetch_closes_map",
                AsyncMock(return_value={"005930": [1.0] * 30}),
            ),
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=generator),
            patch("app.ai.ai_scheduler.send_batch_push", MagicMock()),
            patch("app.ai.ai_scheduler.send_telegram_alert", MagicMock()),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=db),
        ):
            await ai_scheduler.default_morning_handler()

        # 관심종목이 10개여도 데이터가 1개면 1번만 분석한다.
        assert recommender.recommend.call_count == 1
        assert recommender.recommend.call_args[0][0] == "005930"

    @pytest.mark.asyncio
    async def test_signal_aborts_when_no_real_data(self):
        """실데이터 없으면 '이상 감지' 푸시를 만들지 않는다."""
        push = MagicMock()
        detector = MagicMock()
        with (
            patch("app.ai.ai_scheduler.fetch_closes_map", AsyncMock(return_value={})),
            patch("app.ai.ai_scheduler.AnomalyDetector", return_value=detector),
            patch("app.ai.ai_scheduler.send_batch_push", push),
            patch("app.ai.ai_scheduler.SessionLocal", MagicMock()),
        ):
            await ai_scheduler.default_signal_handler()

        detector.detect.assert_not_called()
        push.assert_not_called()


# ── 컴플라이언스 문구 ────────────────────────────────────────────────────────

class TestCompliantWording:
    @pytest.mark.asyncio
    async def test_push_does_not_say_recommendation_or_sesok(self):
        """'AI 추천'(투자자문 표현)·'세력'(근거 없는 단정)을 쓰지 않는다."""
        sent: list[dict] = []

        def _capture(**kw):
            sent.append(kw)
            return {"success_count": 1, "failure_count": 0}

        recommender = MagicMock()
        recommender.recommend.return_value = {"stock_code": "005930", "action": "BUY"}
        generator = MagicMock()
        generator.generate_morning_briefing.return_value = {
            "market_sentiment": "BULLISH", "summary": "s",
            "top_recommendations": [{"stock_code": "005930"}],
        }
        db = MagicMock()
        db.query.return_value.join.return_value.filter.return_value.all.return_value = [("tok",)]

        with (
            patch(
                "app.ai.ai_scheduler.fetch_closes_map",
                AsyncMock(return_value={"005930": [1.0] * 30}),
            ),
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=generator),
            patch("app.ai.ai_scheduler.send_batch_push", _capture),
            patch("app.ai.ai_scheduler.send_telegram_alert", MagicMock()),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=db),
        ):
            await ai_scheduler.default_morning_handler()

        assert sent, "푸시가 발송돼야 한다"
        body = sent[0]["body"] + sent[0]["title"]
        assert "추천" not in body
        assert "세력" not in body

    def test_source_has_no_banned_terms(self):
        src = inspect.getsource(ai_scheduler)
        # 주석에서 '과거 결함' 설명으로 언급하는 건 허용 — 실제 발송 문자열만 본다.
        assert 'title="⚡ 세력 이상 감지!"' not in src
        assert "자동매매" not in src


# ── ④ 산출되지 않은 수익률을 실적처럼 표기하지 않는다 ─────────────────────────

class TestClosingReportHonesty:
    @pytest.mark.asyncio
    async def test_closing_push_does_not_claim_zero_return(self):
        sent: list[dict] = []

        def _capture(**kw):
            sent.append(kw)
            return {"success_count": 1, "failure_count": 0}

        generator = MagicMock()
        generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "관망", "portfolio_return_pct": 0.0, "summary": "s",
        }
        db = MagicMock()
        # 고객별 발송 — 활성 고객 한 명, 그 사람의 토큰 하나(2026-09-17).
        db.query.return_value.filter.return_value.all.return_value = [(1,)]
        db.query.return_value.join.return_value.filter.return_value.all.return_value = [(1, "tok")]

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=generator),
            patch("app.ai.ai_scheduler.send_batch_push", _capture),
            patch("app.ai.ai_scheduler.send_telegram_alert", MagicMock()),
            # 손익을 «못 쟀을» 때도 0% 를 적지 않는지 보는 시험이다.
            patch("app.ai.ai_scheduler.compute_closing_pnl", return_value=None),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=db),
        ):
            await ai_scheduler.default_closing_handler()

        assert sent
        body = sent[0]["body"]
        assert "+0.00%" not in body, "산출된 적 없는 0% 를 실적처럼 표기하면 안 된다"
        assert "미연동" in body


# ── ③ KST 고정 ───────────────────────────────────────────────────────────────

class TestKstSchedule:
    def test_now_kst_matches_utc_plus_9(self):
        got = ai_scheduler._now_kst()
        expect = datetime.now(timezone.utc).astimezone(
            timezone(timedelta(hours=9))
        ).replace(tzinfo=None)
        assert abs((got - expect).total_seconds()) < 5

    def test_now_kst_is_naive(self):
        """`_seconds_until` 이 naive replace() 결과와 빼기 연산을 한다."""
        assert ai_scheduler._now_kst().tzinfo is None

    def test_seconds_until_uses_kst_not_container_tz(self):
        """UTC 컨테이너(=KST-9)에서도 08:30 KST 까지 남은 시간이 정확해야 한다."""
        # KST 08:00 인 순간 → 08:30 까지 30분
        with patch.object(
            ai_scheduler, "_now_kst", return_value=datetime(2026, 8, 6, 8, 0, 0)
        ):
            assert ai_scheduler._seconds_until(ai_scheduler.MORNING_BRIEF_TIME) == 1800

    def test_market_open_window_is_kst(self):
        # 10:00 KST = 장중
        with patch.object(
            ai_scheduler, "_now_kst", return_value=datetime(2026, 8, 6, 10, 0, 0)
        ):  # 목요일
            assert ai_scheduler._is_market_open() is True
        # 19:00 KST(=10:00 UTC) — 과거 버그면 '장중'으로 오판하던 시각
        with patch.object(
            ai_scheduler, "_now_kst", return_value=datetime(2026, 8, 6, 19, 0, 0)
        ):
            assert ai_scheduler._is_market_open() is False

    def test_weekend_is_closed(self):
        with patch.object(
            ai_scheduler, "_now_kst", return_value=datetime(2026, 8, 8, 10, 0, 0)
        ):  # 토요일
            assert ai_scheduler._is_market_open() is False


# ── 공용 실데이터 모듈 규약 ──────────────────────────────────────────────────

class TestPriceHistoryModule:
    def test_returns_none_when_fdr_missing(self):
        from app.services import price_history

        with patch.dict("sys.modules", {"FinanceDataReader": None}):
            assert price_history.real_closes_sync("005930") is None

    def test_rejects_short_series(self):
        from app.services import price_history

        df = MagicMock()
        df.__len__ = lambda self: 5
        df.columns = ["Close"]
        fake = MagicMock()
        fake.DataReader.return_value = df
        with patch.dict("sys.modules", {"FinanceDataReader": fake}):
            assert price_history.real_closes_sync("005930") is None

    @pytest.mark.asyncio
    async def test_fetch_map_omits_unavailable(self):
        from app.services import price_history

        def _fake(code, days, min_len):
            return [1.0] * 30 if code == "A" else None

        with patch.object(price_history, "real_closes_sync", _fake):
            got = await price_history.fetch_closes_map(["A", "B"])
        assert set(got) == {"A"}
