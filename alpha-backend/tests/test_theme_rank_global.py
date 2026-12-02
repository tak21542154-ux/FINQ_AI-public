"""테마 순위의 «순위» 열이 전체 목록 기준인지 (test_theme_rank_global.py)

★왜 있나(2026-09-03 실측)★ `get_themes` 는 `rank` 를 **그 페이지 안에서만** 1 부터
셌다. 네이버 테마 목록은 전일대비 등락률 **내림차순 전역 정렬**이라 3페이지 첫 줄도
`rank=1` 로 나왔고, 데스크톱 `ThemePanel` 의 「순위」 열이 페이지마다 다른 뜻을
가졌다 — 고객은 그 열을 보고 테마를 등락률 순으로 고른다(§178).

한 페이지 행 수(40)는 규칙으로 계산한 값이 아니라 `theme.naver?page=1·2·3` 을
실제로 받아 센 값이다(세 페이지 모두 40행).
"""

import pytest
from fastapi.testclient import TestClient


def _theme_html(names: list[str]) -> str:
    """네이버 테마 목록 페이지의 최소 구조. 실제 페이지의 컬럼 순서를 그대로 따른다."""
    rows = "".join(
        f"<tr>"
        f"<td><a href='/sise/sise_group_detail.naver?type=theme&no={100 + i}'>{n}</a></td>"
        f"<td>+{i + 1}.00%</td><td>+2.00%</td>"
        f"<td>{i}</td><td>0</td><td>1</td>"
        f"</tr>"
        for i, n in enumerate(names)
    )
    return f"<html><body><table class='type_1'>{rows}</table></body></html>"


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def fake_naver(monkeypatch):
    """`_naver_get` 을 고정 HTML 로 바꾸고 60초 캐시를 비운다(테스트끼리 새지 않게)."""
    from app.api.routes import market

    market._cache.clear()
    names = ["가", "나", "다"]
    monkeypatch.setattr(market, "_naver_get", lambda url, encoding="euc-kr": _theme_html(names))
    yield
    market._cache.clear()


class TestThemeRankIsGlobal:
    def test_page1_starts_at_1(self, client, fake_naver):
        items = client.get("/api/market/themes?page=1").json()
        assert [t["rank"] for t in items] == [1, 2, 3]

    def test_page2_starts_at_41(self, client, fake_naver):
        """★이것이 고쳐진 것★ 종전에는 2페이지도 1,2,3 이었다."""
        items = client.get("/api/market/themes?page=2").json()
        assert [t["rank"] for t in items] == [41, 42, 43]

    def test_page3_starts_at_81(self, client, fake_naver):
        items = client.get("/api/market/themes?page=3").json()
        assert [t["rank"] for t in items] == [81, 82, 83]

    def test_rank_never_negative_on_bad_page(self, client, fake_naver):
        """0·음수 페이지는 네이버가 1페이지를 준다 — 순위도 1페이지로 센다."""
        for bad in (0, -3):
            items = client.get(f"/api/market/themes?page={bad}").json()
            assert [t["rank"] for t in items] == [1, 2, 3]

    def test_no_synth_on_fetch_failure(self, client, monkeypatch):
        """받지 못하면 빈 배열이다 — 순위를 지어내지 않는다(§178)."""
        from app.api.routes import market

        market._cache.clear()
        monkeypatch.setattr(market, "_naver_get", lambda url, encoding="euc-kr": None)
        assert client.get("/api/market/themes?page=2").json() == []
        market._cache.clear()
