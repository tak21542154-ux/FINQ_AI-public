"""GET /api/ai/recommendations — §178 정직 원칙 회귀 고정.

과거 결함: `_mock_price_history()` 가 `random.gauss` 난수 워크로 가짜 주가를 만들고,
그 위에서 삼성전자·SK하이닉스 등 **실종목**에 BUY/SELL 판정을 내려 클라이언트에
반환했다(모의 표기도 없음). 데스크톱·모바일이 실제로 호출하는 엔드포인트라
고객이 난수 기반 매매신호를 봤다.

이제: FinanceDataReader 일봉 실데이터만 사용하고, 데이터 없는 종목은 `unavailable`
로 제외한다. 아래 테스트는 그 계약을 고정한다(네트워크 없이 결정적으로 검증).
"""

from unittest.mock import patch

import pytest

from app.api.routes import ai as ai_routes


@pytest.fixture
def client():
    """이 엔드포인트는 DB 를 쓰지 않으므로 앱 그대로 띄운다."""
    from fastapi.testclient import TestClient
    from main import app as fastapi_app

    with TestClient(fastapi_app) as c:
        yield c


@pytest.fixture
def auth_headers():
    from app.services.auth_service import create_access_token

    return {"Authorization": f"Bearer {create_access_token({'sub': '1'})}"}


def _fake_closes(n: int = 60, base: float = 70000.0):
    """단조 상승 종가 시계열 — 결정적(난수 아님)."""
    return [base + i * 100.0 for i in range(n)]


class TestRecommendationsUsesRealDataOnly:
    def test_no_random_price_history_in_response_path(self, client, auth_headers):
        """실데이터가 있으면 그 시계열로 추천을 산출한다."""
        with patch.object(ai_routes, "_real_closes_sync", return_value=_fake_closes()) as m:
            res = client.get("/api/ai/recommendations", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert m.called, "실데이터 조회 경로를 타야 한다"
        assert body["source"] == "fdr"
        assert body["unavailable"] == []
        assert body["total"] == len(body["recommendations"])

    def test_unavailable_codes_are_excluded_not_faked(self, client, auth_headers):
        """실데이터가 없으면 추천을 만들지 않고 unavailable 로 정직하게 비운다."""
        with patch.object(ai_routes, "_real_closes_sync", return_value=None):
            res = client.get(
                "/api/ai/recommendations?stock_codes=005930,000660",
                headers=auth_headers,
            )
        assert res.status_code == 200
        body = res.json()
        assert body["recommendations"] == []
        assert body["total"] == 0
        assert body["buy_count"] == 0
        assert set(body["unavailable"]) == {"005930", "000660"}

    def test_partial_availability_reports_both_sides(self, client, auth_headers):
        """일부만 조회되면 조회된 것만 추천하고 나머지는 unavailable 에 남긴다."""

        def _side_effect(code, days=90):
            return _fake_closes() if code == "005930" else None

        with patch.object(ai_routes, "_real_closes_sync", side_effect=_side_effect):
            res = client.get(
                "/api/ai/recommendations?stock_codes=005930,000660",
                headers=auth_headers,
            )
        body = res.json()
        assert body["unavailable"] == ["000660"]
        assert body["total"] == 1

    def test_notice_has_no_guarantee_language(self, client, auth_headers):
        """컴플라이언스: 고지문에 수익보장·자문 표현이 없어야 한다."""
        with patch.object(ai_routes, "_real_closes_sync", return_value=_fake_closes()):
            res = client.get("/api/ai/recommendations", headers=auth_headers)
        notice = res.json()["notice"]
        # 부인(否認) 형태로만 등장해야 한다 — "수익보장이 아니며"
        assert "수익보장이 아니" in notice
        assert "책임은 본인" in notice
        # 단정적 보장/자동매매/일임 표현은 어떤 형태로도 없어야 한다
        for banned in ("수익을 보장", "원금 보장", "원금을 보장", "자동매매", "일임"):
            assert banned not in notice


class TestRealClosesHelper:
    def test_returns_none_when_fdr_unavailable(self):
        """FDR import/조회 실패 시 난수 대체 없이 None 을 돌려준다."""
        with patch.dict("sys.modules", {"FinanceDataReader": None}):
            assert ai_routes._real_closes_sync("005930") is None

    def test_returns_none_on_short_series(self):
        """표본이 21개 미만이면 지표 산출 불가 — None(추정치 생성 금지)."""

        class _DF:
            columns = ["Close"]

            def __len__(self):
                return 5

        class _FakeFdr:
            @staticmethod
            def DataReader(code, start):
                return _DF()

        with patch.dict("sys.modules", {"FinanceDataReader": _FakeFdr}):
            assert ai_routes._real_closes_sync("005930") is None
