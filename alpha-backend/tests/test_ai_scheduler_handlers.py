"""
AI 스케줄러 핸들러 단위 테스트 (test_ai_scheduler_handlers.py)

커버리지:
  - default_morning_handler  : AIStockRecommender + ReportGenerator + FCM + 텔레그램
  - default_signal_handler   : AnomalyDetector + FCM 조건 분기 (이상 있음/없음)
  - default_closing_handler  : ReportGenerator + FCM + 텔레그램 (파라미터 버그 수정 검증)
  - default_optimize_handler : AIStrategyOptimizer + DB 전략 조회 + 텔레그램
  - create_default_scheduler : 반환 타입 + 4개 핸들러 모두 주입 확인

모든 외부 의존성(DB/FCM/텔레그램/AI)은 Mock으로 완전 격리.
"""
import asyncio
import pytest
from unittest.mock import AsyncMock, MagicMock, patch


# ─────────────────────────────────────────────────────────────────────────────
# 공통 헬퍼
# ─────────────────────────────────────────────────────────────────────────────

def _make_mock_db(strategies=None):
    """SQLAlchemy Session Mock — 전략 목록 반환 지원"""
    db = MagicMock()
    if strategies is not None:
        db.query.return_value.filter.return_value.limit.return_value.all.return_value = strategies
    return db


def _make_mock_tokens(*token_strings):
    """DeviceToken 쿼리 결과용 튜플 목록"""
    return [(t,) for t in token_strings]


@pytest.fixture(autouse=True)
def _stub_price_history():
    """일봉 실데이터 조회를 스텁으로 격리.

    핸들러는 이제 FinanceDataReader 로 **실제 종가**를 가져온다(§178). 스텁하지
    않으면 이 파일 전체가 네트워크에 의존해 오프라인/장애 시 실패한다.
    ★여기서 데이터를 '있다'고 가정하는 건 파이프라인 배선 검증이 목적★이며,
    "데이터 없으면 발송 안 함" 규약 자체는
    `test_ai_scheduler_honesty.py` 에서 별도로 고정한다.
    """
    from app.ai.ai_scheduler import _DEFAULT_WATCH_STOCKS

    series = [60000.0 + i * 10 for i in range(60)]
    with patch(
        "app.ai.ai_scheduler.fetch_closes_map",
        AsyncMock(return_value={c: list(series) for c in _DEFAULT_WATCH_STOCKS}),
    ):
        yield


# ─────────────────────────────────────────────────────────────────────────────
# 1. default_morning_handler
# ─────────────────────────────────────────────────────────────────────────────

class TestDefaultMorningHandler:
    """08:30 장전 브리핑 핸들러 단위 테스트"""

    @pytest.mark.asyncio
    async def test_runs_without_exception_no_tokens(self):
        """FCM 토큰이 없어도 예외 없이 완료된다"""
        mock_recommender = MagicMock()
        mock_recommender.recommend.return_value = {
            "stock_code": "005930",
            "action": "BUY",
            "confidence": 0.85,
        }
        mock_generator = MagicMock()
        mock_generator.generate_morning_briefing.return_value = {
            "market_sentiment": "BULLISH",
            "summary": "오늘 시장 긍정적",
            "top_recommendations": [{"stock_code": "005930"}],
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=mock_recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0, "failure_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_morning_handler
            await default_morning_handler()  # 예외 없이 완료

    @pytest.mark.asyncio
    async def test_sends_fcm_when_tokens_exist(self):
        """FCM 토큰이 있으면 send_batch_push가 호출된다"""
        mock_recommender = MagicMock()
        mock_recommender.recommend.return_value = {
            "stock_code": "000660",
            "action": "BUY",
            "confidence": 0.75,
        }
        mock_generator = MagicMock()
        mock_generator.generate_morning_briefing.return_value = {
            "market_sentiment": "NEUTRAL",
            "summary": "보통 장세",
            "top_recommendations": [],
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = [
            ("token-abc",),
            ("token-def",),
        ]
        mock_push = MagicMock(return_value={"success_count": 2, "failure_count": 0})

        with (
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=mock_recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", mock_push),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_morning_handler
            await default_morning_handler()

        mock_push.assert_called_once()
        call_kwargs = mock_push.call_args
        assert len(call_kwargs[1]["tokens"]) == 2

    @pytest.mark.asyncio
    async def test_morning_sentiment_bearish(self):
        """BEARISH 감성도 정상 처리된다"""
        mock_recommender = MagicMock()
        mock_recommender.recommend.return_value = {"stock_code": "005380", "action": "HOLD", "confidence": 0.5}
        mock_generator = MagicMock()
        mock_generator.generate_morning_briefing.return_value = {
            "market_sentiment": "BEARISH",
            "summary": "하락 주의",
            "top_recommendations": [],
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=mock_recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=False),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_morning_handler
            await default_morning_handler()  # 예외 없이 완료

    @pytest.mark.asyncio
    async def test_db_exception_does_not_raise(self):
        """DB 조회 실패해도 핸들러가 폭발하지 않는다"""
        mock_recommender = MagicMock()
        mock_recommender.recommend.return_value = {"stock_code": "035420", "action": "BUY", "confidence": 0.9}
        mock_generator = MagicMock()
        mock_generator.generate_morning_briefing.return_value = {
            "market_sentiment": "BULLISH",
            "summary": "좋음",
            "top_recommendations": [],
        }
        bad_db = MagicMock()
        bad_db.query.side_effect = Exception("DB 연결 실패")

        with (
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=mock_recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=bad_db),
        ):
            from app.ai.ai_scheduler import default_morning_handler
            await default_morning_handler()  # 예외 없이 완료

    @pytest.mark.asyncio
    async def test_telegram_alert_called_once(self):
        """장전 브리핑 완료 시 텔레그램 알림이 정확히 1회 호출된다"""
        mock_recommender = MagicMock()
        mock_recommender.recommend.return_value = {"stock_code": "006400", "action": "BUY", "confidence": 0.8}
        mock_generator = MagicMock()
        mock_generator.generate_morning_briefing.return_value = {
            "market_sentiment": "BULLISH",
            "summary": "매수 타이밍",
            "top_recommendations": [{"stock_code": "006400"}],
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []
        mock_telegram = MagicMock(return_value=True)

        with (
            patch("app.ai.ai_scheduler.AIStockRecommender", return_value=mock_recommender),
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", mock_telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_morning_handler
            await default_morning_handler()

        mock_telegram.assert_called_once()


# ─────────────────────────────────────────────────────────────────────────────
# 2. default_signal_handler
# ─────────────────────────────────────────────────────────────────────────────

class TestDefaultSignalHandler:
    """장중 이상 감지 핸들러 단위 테스트"""

    @pytest.mark.asyncio
    async def test_no_anomalies_no_push(self):
        """이상 없음 → FCM 푸시 호출 안 됨"""
        mock_detector = MagicMock()
        mock_detector.detect.return_value = {"is_anomaly": False, "stock_code": "005930"}
        mock_push = MagicMock(return_value={"success_count": 0})

        with (
            patch("app.ai.ai_scheduler.AnomalyDetector", return_value=mock_detector),
            patch("app.ai.ai_scheduler.send_batch_push", mock_push),
            patch("app.ai.ai_scheduler.SessionLocal"),
        ):
            from app.ai.ai_scheduler import default_signal_handler
            await default_signal_handler()

        mock_push.assert_not_called()

    @pytest.mark.asyncio
    async def test_anomaly_detected_sends_push(self):
        """이상 감지 → FCM 푸시 호출"""
        mock_detector = MagicMock()
        mock_detector.detect.return_value = {"is_anomaly": True, "stock_code": "005930"}
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.limit.return_value.all.return_value = [
            ("token-111",),
        ]
        mock_push = MagicMock(return_value={"success_count": 1})

        with (
            patch("app.ai.ai_scheduler.AnomalyDetector", return_value=mock_detector),
            patch("app.ai.ai_scheduler.send_batch_push", mock_push),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_signal_handler
            await default_signal_handler()

        mock_push.assert_called_once()

    @pytest.mark.asyncio
    async def test_detector_exception_no_crash(self):
        """detector.detect() 예외 → 시그널 무시, 핸들러 정상 완료"""
        mock_detector = MagicMock()
        mock_detector.detect.side_effect = Exception("데이터 없음")
        mock_push = MagicMock()

        with (
            patch("app.ai.ai_scheduler.AnomalyDetector", return_value=mock_detector),
            patch("app.ai.ai_scheduler.send_batch_push", mock_push),
            patch("app.ai.ai_scheduler.SessionLocal"),
        ):
            from app.ai.ai_scheduler import default_signal_handler
            await default_signal_handler()  # 예외 없이 완료

        mock_push.assert_not_called()

    @pytest.mark.asyncio
    async def test_anomaly_with_no_tokens_no_crash(self):
        """이상 감지됐지만 FCM 토큰 없음 → 예외 없이 완료"""
        mock_detector = MagicMock()
        mock_detector.detect.return_value = {"is_anomaly": True, "stock_code": "000660"}
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.limit.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.AnomalyDetector", return_value=mock_detector),
            patch("app.ai.ai_scheduler.send_batch_push") as mock_push,
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_signal_handler
            await default_signal_handler()

        mock_push.assert_not_called()


# ─────────────────────────────────────────────────────────────────────────────
# 3. default_closing_handler
# ─────────────────────────────────────────────────────────────────────────────

class TestDefaultClosingHandler:
    """15:30 장 마감 요약 핸들러 단위 테스트 (파라미터 버그 수정 검증 포함)"""

    @pytest.mark.asyncio
    async def test_runs_without_exception(self):
        """기본 실행 — 예외 없이 완료"""
        mock_generator = MagicMock()
        mock_generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "내일 보합 예상",
            "portfolio_return_pct": 1.23,
            "summary": "오늘 +1.23%",
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_closing_handler
            await default_closing_handler()

    @pytest.mark.asyncio
    async def test_generate_closing_report_called_with_portfolio_data(self):
        """generate_closing_report가 portfolio_data 키로 호출된다 (파라미터 버그 수정 확인)"""
        mock_generator = MagicMock()
        mock_generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "상승 전망",
            "portfolio_return_pct": 2.5,
            "summary": "좋은 하루",
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_closing_handler
            await default_closing_handler()

        # 반드시 portfolio_data로 호출되어야 함 (구버그: portfolio_return_pct / trade_results)
        call_kwargs = mock_generator.generate_closing_report.call_args
        assert "portfolio_data" in (call_kwargs.kwargs if call_kwargs.kwargs else {})

    @pytest.mark.asyncio
    async def test_fcm_push_when_tokens_present(self):
        """토큰 있으면 FCM 푸시 호출"""
        mock_generator = MagicMock()
        mock_generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "하락 주의",
            "portfolio_return_pct": -0.5,
            "summary": "손실 하루",
        }
        # ★고객별 발송이다(2026-09-17)★ 장 마감 알림은 이제 한 벌의 글을 전체에
        #   뿌리지 않는다 — 활성 고객을 세고, 그 고객의 토큰으로 보낸다. 그래서
        #   토큰 행도 `(user_id, token)` 이다.
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [(1,)]
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = [
            (1, "tok-aaa"), (1, "tok-bbb"),
        ]
        mock_push = MagicMock(return_value={"success_count": 2})

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", mock_push),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.compute_closing_pnl", return_value=None),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_closing_handler
            await default_closing_handler()

        # 고객 한 사람 — 그 사람의 토큰 둘에 한 번 부른다.
        mock_push.assert_called_once()
        assert mock_push.call_args.kwargs["tokens"] == ["tok-aaa", "tok-bbb"]

    @pytest.mark.asyncio
    async def test_telegram_called_once_in_closing(self):
        """텔레그램 알림이 정확히 1회 발송된다"""
        mock_generator = MagicMock()
        mock_generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "보합",
            "portfolio_return_pct": 0.0,
            "summary": "평범한 하루",
        }
        mock_db = MagicMock()
        mock_db.query.return_value.join.return_value.filter.return_value.all.return_value = []
        mock_telegram = MagicMock(return_value=True)

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=mock_generator),
            patch("app.ai.ai_scheduler.send_batch_push", return_value={"success_count": 0}),
            patch("app.ai.ai_scheduler.send_telegram_alert", mock_telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_closing_handler
            await default_closing_handler()

        mock_telegram.assert_called_once()


# ─────────────────────────────────────────────────────────────────────────────
# 4. default_optimize_handler
# ─────────────────────────────────────────────────────────────────────────────

class TestDefaultOptimizeHandler:
    """22:00 전략 최적화 핸들러 단위 테스트"""

    @pytest.mark.asyncio
    async def test_no_strategies_reports_none_instead_of_fake_run(self):
        """★§178★ 활성 전략이 없으면 '없음'을 보고한다.

        과거엔 기본 파라미터로 optimize 를 1회 더 돌려 "기본 전략 최적화"를
        결과로 실었는데, 실 데이터 없이 도는 난수 백테스트라 의미가 없었다.
        """
        mock_optimizer = MagicMock()
        telegram = MagicMock(return_value=True)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.limit.return_value.all.return_value = []

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()

        mock_optimizer.optimize.assert_not_called()
        assert "활성 전략 없음" in telegram.call_args[0][0]

    @pytest.mark.asyncio
    async def test_reports_only_actually_performed_runs(self):
        """★§178★ 수행되지 않은 최적화를 '완료'로 보고하지 않는다.

        과거엔 결과 dict 만 오면 무조건 optimized_count += 1 하고
        "전략 #N: +0.0% 개선"을 발송했다. 게다가 반영 로직은
        result["best_params"] 를 읽는데 optimize() 는 그 키를 만든 적이 없어
        (params_after 임) 실제로는 **아무것도 반영되지 않았다.**
        """
        mock_strategy = MagicMock()
        mock_strategy.id = 7
        mock_strategy.settings = {}
        mock_strategy.market_code = None

        mock_optimizer = MagicMock()
        mock_optimizer.optimize.return_value = {
            "available": False, "reason": "실 가격 데이터 없음", "improved": False,
        }
        telegram = MagicMock(return_value=True)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.limit.return_value.all.return_value = [mock_strategy]

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()

        msg = telegram.call_args[0][0]
        assert "개선안 도출: <b>0개</b>" in msg
        assert "건너뜀" in msg

    @pytest.mark.asyncio
    async def test_improvement_reported_but_not_auto_applied(self):
        """개선안이 나와도 고객 전략 파라미터를 자동으로 덮어쓰지 않는다."""
        mock_strategy = MagicMock()
        mock_strategy.id = 3
        mock_strategy.settings = {"symbol": "005930"}
        mock_strategy.market_code = None
        mock_strategy.drop_rate = 5.0

        mock_optimizer = MagicMock()
        mock_optimizer.optimize.return_value = {
            "available": True, "improved": True, "delta_sharpe": 0.42,
            "params_after": {"drop_rate": 9.9},
        }
        telegram = MagicMock(return_value=True)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.limit.return_value.all.return_value = [mock_strategy]

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
            patch("app.ai.ai_scheduler.real_closes_sync", lambda *a, **k: [1000.0] * 80),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()

        assert mock_strategy.drop_rate == 5.0, "전략 파라미터가 자동 변경되면 안 된다"
        msg = telegram.call_args[0][0]
        assert "개선안 도출: <b>1개</b>" in msg
        assert "자동 반영 안 함" in msg

    @pytest.mark.asyncio
    async def test_optimizer_exception_continues(self):
        """특정 전략 최적화 실패해도 나머지 전략 처리 계속"""
        mock_strategy1 = MagicMock()
        mock_strategy1.id = 1
        mock_strategy1.is_active = True
        for attr in ("drop_rate", "multiplier", "max_rounds", "target_rate", "stop_loss", "hold_ratio", "split_count"):
            setattr(mock_strategy1, attr, 5.0)

        mock_strategy2 = MagicMock()
        mock_strategy2.id = 2
        mock_strategy2.is_active = True
        for attr in ("drop_rate", "multiplier", "max_rounds", "target_rate", "stop_loss", "hold_ratio", "split_count"):
            setattr(mock_strategy2, attr, 3.0)

        call_count = {"n": 0}
        # ★대역의 서명을 ⟪진짜 `optimize()`⟫ 에 맞춘다★ 종전 대역에는
        #   `strategy_name` 이 0개여서, 호출부가 그 이름을 넘기기 시작한 뒤로는
        #   ⟪파이프라인이 전략마다 예외를 삼키고 계속 도는가⟫ 를 재기도 전에
        #   `TypeError` 로 떨어져 「0회 호출」 이 되었다 — ★제품이 아니라 대역이
        #   낡은 것이다★(`strategy_optimizer.optimize` 는 그 인자를 받는다).
        def optimize_side_effect(
            strategy_id, current_params, price_data=None, strategy_name=None
        ):
            call_count["n"] += 1
            if strategy_id == "1":
                raise Exception("최적화 실패")
            return {"available": True, "improved": False, "delta_sharpe": 0.0}

        mock_optimizer = MagicMock()
        mock_optimizer.optimize.side_effect = optimize_side_effect
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.limit.return_value.all.return_value = [mock_strategy1, mock_strategy2]

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()  # 예외 없이 완료

        # 2개 모두 호출 시도됨
        assert call_count["n"] == 2

    @pytest.mark.asyncio
    async def test_telegram_sent_after_optimization(self):
        """최적화 완료 후 텔레그램 발송 1회"""
        mock_optimizer = MagicMock()
        mock_optimizer.optimize.return_value = {}
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.limit.return_value.all.return_value = []
        mock_telegram = MagicMock(return_value=True)

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", mock_telegram),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=mock_db),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()

        mock_telegram.assert_called_once()

    @pytest.mark.asyncio
    async def test_db_exception_no_crash(self):
        """DB 조회 실패해도 핸들러 폭발 없이 완료"""
        mock_optimizer = MagicMock()
        mock_optimizer.optimize.return_value = {}
        bad_db = MagicMock()
        bad_db.query.side_effect = Exception("DB 연결 끊김")

        with (
            patch("app.ai.ai_scheduler.AIStrategyOptimizer", return_value=mock_optimizer),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=bad_db),
        ):
            from app.ai.ai_scheduler import default_optimize_handler
            await default_optimize_handler()  # 예외 없이 완료


# ─────────────────────────────────────────────────────────────────────────────
# 5. create_default_scheduler
# ─────────────────────────────────────────────────────────────────────────────

class TestCreateDefaultScheduler:
    """create_default_scheduler 팩토리 함수 단위 테스트"""

    def test_returns_ai_scheduler_instance(self):
        from app.ai.ai_scheduler import create_default_scheduler, AIScheduler
        scheduler = create_default_scheduler()
        assert isinstance(scheduler, AIScheduler)

    def test_all_four_handlers_injected(self):
        """4개 핸들러가 모두 주입된다 (noop이 아닌 실제 핸들러)"""
        from app.ai.ai_scheduler import (
            create_default_scheduler,
            default_morning_handler,
            default_signal_handler,
            default_closing_handler,
            default_optimize_handler,
        )
        scheduler = create_default_scheduler()
        assert scheduler.morning_fn is default_morning_handler
        assert scheduler.signal_fn is default_signal_handler
        assert scheduler.closing_fn is default_closing_handler
        assert scheduler.optimize_fn is default_optimize_handler

    def test_is_market_open_property(self):
        """is_market_open 프로퍼티 접근 가능"""
        from app.ai.ai_scheduler import create_default_scheduler
        scheduler = create_default_scheduler()
        result = scheduler.is_market_open
        assert isinstance(result, bool)
