"""시장 브리핑 §178 회귀 고정 — 난수 시세로 매매신호를 만들지 않는다.

배경: `main.py` lifespan 에서 `run_market_briefing_loop()` 가 **실제로 가동 중**이고
결과는 `/api/briefing/latest`·`/api/briefing/today` 로 서빙된다. 그런데
`_collect_top_cards` 는 시세 미연동을 이유로

    price       = random.randint(5_000, 500_000)
    change_pct  = random.uniform(-5, 6)
    volume      = random.randint(...)

로 **가짜 시세**를 만들고, 그것을 `_score_symbol` 에 넣어 삼성전자·SK하이닉스 등
실종목에 '강매수/매수/매도' 신호와 "진입 검토 — 추세 추종 적합" 문구까지 붙였다.
난수라 새로고침할 때마다 같은 종목의 신호가 바뀌는 상태였다.
"""

import ast
import inspect
from unittest.mock import MagicMock, patch

import pytest

from app.services import market_briefing


def _mock_db(order_rows=(), sched_rows=()):
    """`_collect_top_cards` 내부 쿼리 두 건을 흉내내는 Session Mock."""
    db = MagicMock()
    chain_order = db.query.return_value.filter.return_value.group_by.return_value
    chain_order.order_by.return_value.limit.return_value.all.return_value = list(order_rows)
    chain_order.all.return_value = list(sched_rows)
    return db


class TestNoFabricatedQuotes:
    def test_no_random_calls_in_executable_code(self):
        """난수 호출이 실행 코드에 남아있으면 안 된다(주석 언급은 허용)."""
        tree = ast.parse(inspect.getsource(market_briefing))
        offenders = [
            ast.unparse(n.func)
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and ast.unparse(n.func).startswith("random.")
        ]
        assert offenders == [], f"난수 호출 잔존: {offenders}"

    def test_returns_empty_when_all_quotes_unavailable(self):
        """★핵심★ 시세를 전부 못 가져오면 카드를 지어내지 않고 빈 목록."""
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value={}):
            cards = market_briefing._collect_top_cards(_mock_db(), limit=5)
        assert cards == []

    def test_symbols_without_quote_are_dropped(self):
        """일부만 조회되면 조회된 종목만 카드가 된다 — 나머지를 채우지 않는다."""
        quotes = {"005930": {"price": 70000.0, "change_pct": 1.5, "volume": 1_000_000.0}}
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value=quotes):
            cards = market_briefing._collect_top_cards(_mock_db(), limit=30)
        assert [c["code"] for c in cards] == ["005930"]
        assert cards[0]["price"] == 70000.0
        assert cards[0]["change_pct"] == 1.5

    def test_card_values_come_from_quote_not_invented(self):
        quotes = {
            "005930": {"price": 12345.0, "change_pct": -2.25, "volume": 777.0},
            "000660": {"price": 200000.0, "change_pct": 4.0, "volume": 5_000_000.0},
        }
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value=quotes):
            cards = market_briefing._collect_top_cards(_mock_db(), limit=30)
        by_code = {c["code"]: c for c in cards}
        assert by_code["005930"]["volume"] == 777.0
        assert by_code["000660"]["change_pct"] == 4.0

    def test_two_runs_give_identical_cards(self):
        """난수였다면 호출마다 값이 달라졌다 — 실데이터는 결정적이어야 한다."""
        quotes = {"005930": {"price": 70000.0, "change_pct": 1.0, "volume": 100.0}}
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value=quotes):
            a = market_briefing._collect_top_cards(_mock_db(), limit=30)
            b = market_briefing._collect_top_cards(_mock_db(), limit=30)
        assert a == b


class TestBriefingEnvelope:
    def test_empty_briefing_declares_reason(self):
        """빈 브리핑은 '데이터 없음' 사유를 명시한다(성공 위장 금지)."""
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value={}):
            out = market_briefing.generate_briefing(_mock_db(), slot="morning")
        assert out["cards_total"] == 0
        assert out["source"] == "unavailable"
        assert "추정치로 대체하지 않습니다" in out["notice"]

    def test_populated_briefing_declares_source_and_disclaimer(self):
        quotes = {"005930": {"price": 70000.0, "change_pct": 1.0, "volume": 100.0}}
        with patch.object(market_briefing, "fetch_quotes_map_sync", return_value=quotes):
            out = market_briefing.generate_briefing(_mock_db(), slot="morning")
        assert out["source"] == "fdr"
        assert out["cards_total"] == 1
        # 수익보장을 '주장'하지 않고 '부정'하는 형태여야 한다.
        assert "수익보장이 아니" in out["notice"]


class TestCompliantWording:
    def test_deep_analysis_has_no_advice_verbs(self):
        """'권장·적합' 등 투자권유 어투를 쓰지 않는다."""
        cards = [
            {"code": "A", "name": "A", "price": 1.0, "change_pct": 9.0,
             "volume": 1e9, "order_count": 0, "sched_count": 0,
             "score": 99.0, "signal": sig}
            for sig in ("강매수", "매수", "보유", "매도", "강매도")
        ]
        deep = market_briefing._collect_deep_analysis(cards, top_n=10)
        assert len(deep) == 5
        joined = " ".join(d["action"] + d["risk"] for d in deep)
        for banned in ("권장", "적합", "자동매매"):
            assert banned not in joined, f"투자권유/금지 표현 '{banned}' 잔존"
