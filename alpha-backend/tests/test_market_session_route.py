"""GET /api/market/session — 거래시간 조회 라우터.

★왜 이 라우터가 생겼나★ 판정(`services/market_hours`)은 이미 있었는데 응답에
실려 나가는 곳이 모의투자 경로뿐이라, 상태바처럼 자산군과 무관한 화면은 쓸 수가
없었다. 그래서 데스크톱이 요일·시각으로 다시 계산했고 **평일 공휴일에 `장중`**
이라고 적었다. 이 테스트는 그 자리가 다시 비지 않게 못 박는다.
"""

from datetime import datetime, timezone, timedelta

import pytest
from fastapi.testclient import TestClient

KST = timezone(timedelta(hours=9))

# ★conftest 의 `_assume_market_open` 을 빠져나간다★ 그 픽스처는 모든 테스트에
# '지금은 장중' 을 주입한다(주문 테스트가 새벽에 깨지지 않도록). 거래시간 판정
# 자체를 보는 이 파일이 그것을 쓰면 **항상 통과**해 검증이 사라진다.
pytestmark = pytest.mark.real_market_hours


@pytest.fixture
def client():
    from main import app
    with TestClient(app) as c:
        yield c


def test_공휴일에는_휴장이라고_답한다(client, monkeypatch):
    """이 라우터의 존재 이유 — 평일 공휴일. 2026-03-01(삼일절)은 일요일이라
    대체공휴일 2026-03-02(월)로 확인한다."""
    from app.services import market_hours

    real = market_hours.session
    monkeypatch.setattr(
        market_hours, "session",
        lambda m, now=None: real(m, now or datetime(2026, 3, 2, 10, 0, tzinfo=KST)),
    )
    r = client.get("/api/market/session")
    assert r.status_code == 200
    body = r.json()
    assert body["is_open"] is False          # 평일 10시인데도 열려 있지 않다
    assert body["label"].startswith("휴장")   # 화면이 그대로 띄울 수 있는 문구
    assert body["next_open"]                  # 다음 개장을 함께 준다


def test_인증_없이도_답한다(client):
    """상태바는 로그인 전에도 떠 있다 — 401 이면 화면이 다시 계산하게 된다."""
    r = client.get("/api/market/session")
    assert r.status_code == 200
    body = r.json()
    assert body["market"] == "kr_stock"       # 기본 자산군
    assert body["schedule"]                   # 시간표를 함께 준다
    assert body["caveat"]                     # §178 — 달력이 못 담는 것을 밝힌다


def test_Q192_추가필드가_라우터_응답에도_실린다(client, monkeypatch):
    """mode·is_trading_day·times — 추가 필드만, 기존 필드는 변경 0."""
    from app.services import market_hours

    real = market_hours.session
    when = datetime(2026, 8, 24, 12, 0, tzinfo=KST)   # 월요일 정규장
    monkeypatch.setattr(market_hours, "session",
                        lambda m, now=None: real(m, now or when))
    r = client.get("/api/market/session")
    assert r.status_code == 200
    body = r.json()
    # 기존 필드 — 변경 0
    assert body["is_open"] is True
    assert body["schedule"]
    # 신규 필드(Q-192)
    assert body["mode"] == "regular"
    assert body["is_trading_day"] is True
    assert body["times"] == {"open": "09:00", "close": "15:30",
                             "after_market_end": "18:00", "special": None}


def test_코인은_24시간_열려있다고_답한다(client):
    r = client.get("/api/market/session", params={"market": "crypto"})
    assert r.status_code == 200
    body = r.json()
    assert body["is_open"] is True
    assert body["next_open"] is None
    assert body["caveat"] == ""               # 없는 사실을 지어내지 않는다


def test_모르는_자산군은_조용히_주식으로_바꾸지_않는다(client):
    """조용히 kr_stock 으로 떨어뜨리면 코인 화면이 주식 휴장을 받아 적는다."""
    r = client.get("/api/market/session", params={"market": "kospi200_futures"})
    assert r.status_code == 400


def test_국내_선물옵션도_답한다_주식과_15분_다르다(client, monkeypatch):
    """★화면이 물을 수 없던 자산군★ 종전에는 400 이라, 파생 인스턴스도 `kr_stock`
    으로 물을 수밖에 없었다 — 그래서 15:30~15:45 에 **열려 있는 파생 정규장을
    「장 마감」이라고** 적었다. 2026-09-16(수) 15:35 로 그 15분을 못 박는다."""
    from app.services import market_hours

    real = market_hours.session
    when = datetime(2026, 9, 16, 15, 35, tzinfo=KST)
    monkeypatch.setattr(market_hours, "session",
                        lambda m, now=None: real(m, now or when))

    assert client.get("/api/market/session?market=kr_stock").json()["is_open"] is False
    for m in ("kr_futures", "kr_options"):
        r = client.get(f"/api/market/session?market={m}")
        assert r.status_code == 200, m
        body = r.json()
        assert body["is_open"] is True, m
        assert body["market"] == m
        assert "15:45" in body["schedule"]
        # 단정하지 않는다 — 최종거래일 거래종료 표는 없다(§178).
        assert "최종거래일" in body["caveat"]
