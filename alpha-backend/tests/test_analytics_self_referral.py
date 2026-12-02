"""우리 사이트 안의 이동을 «외부 유입» 으로 세지 않는지 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
어드민 「유입 소스」·「최다 유입」·채널 분류는 `referrer_host` 를 그대로 유입처로 썼고,
**자기 도메인을 거르는 줄이 한 곳도 없었다**(전수 확인).

브라우저는 같은 사이트 안에서 링크를 눌러도 `Referer` 를 보낸다. 내부 이동은 외부
방문보다 훨씬 잦으므로, 거르지 않으면:
  · 「최다 유입」이 네이버·구글이 아니라 **우리 도메인**이 된다.
  · 「유입 소스」 표 맨 윗줄이 우리 사이트다.
  · 내부 이동이 전부 `referral` 로 쌓여 `direct` 가 실제보다 작아진다.

★실측이 이 문제를 더 키웠다(2026-09-17)★ 라이브 사이트 **루트**
(`한국AI투자센터.com/`)에는 추적 스크립트가 아예 없다 — 첫 접점을 못 세고, 거기서
넘어간 «두 번째 걸음»을 유입으로 읽으면서 그 유입처를 우리 도메인이라고 적는다.

숫자가 틀리는 게 아니라 **뜻이 바뀐다.** 그걸 보고 광고를 어디에 쓸지 정하면
판단이 틀린다(§178).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.services.analytics_self_host import is_self_host, self_hosts

# ★시험 벌을 새로 짓지 않는다★ 이미 있는 앱·DB 를 빌려 쓴다.
from tests.test_analytics import (            # noqa: F401 — fixtures
    SessionLocal,
    client,
    db_engine,
    _seed,
)

OURS = "alphakai.cafe24.com"
OURS_PUNY = "xn--ai-ro2im86dohhp4oltbovl.com"      # 한국AI투자센터.com


# ── 우리 것을 «손으로 적지 않는다» ──────────────────────────────────────────
def test_우리_도메인_목록을_CORS_에서_가져온다():
    """★두 벌로 두면 한쪽만 낡는다★ 새 도메인은 CORS 에 먼저 들어간다."""
    from app.core.config import settings

    hosts = self_hosts()
    assert hosts, "우리 호스트 목록이 비었다"
    for origin in settings.CORS_ORIGINS:
        if origin.startswith(("http://", "https://")) and "localhost" not in origin:
            host = origin.split("//", 1)[1].split("/")[0].split(":")[0].lower()
            host = host[4:] if host.startswith("www.") else host
            assert host in hosts, f"{host} 가 CORS 에 있는데 우리 것으로 안 잡힌다"


def test_한글_도메인은_punycode_로도_잡는다():
    """브라우저는 `Referer` 에 punycode 를 싣는다 — 한글 글자만 넣어 두면 못 거른다."""
    assert OURS_PUNY in self_hosts()


@pytest.mark.parametrize("host", [OURS, OURS_PUNY, "app.alpha-system.io", "alpha-admin.pages.dev"])
def test_우리_것으로_본다(host):
    assert is_self_host(host)


def test_www_가_붙어도_우리_것이다():
    assert is_self_host(f"www.{OURS}")


def test_하위_도메인도_우리_것이다():
    assert is_self_host("app.alpha-system.io")


@pytest.mark.parametrize("host", ["naver.com", "google.com", "", None])
def test_남의_것은_남의_것이다(host):
    assert not is_self_host(host)


def test_비슷한_이름에_속지_않는다():
    """★`endswith` 만 쓰면 남의 도메인을 삼킨다★ 점까지 보고 비교해야 한다."""
    assert not is_self_host("notalpha-system.io")
    assert not is_self_host("evil-alphakai.cafe24.com.attacker.com")


# ── 집계에서 실제로 갈리는가 ────────────────────────────────────────────────
#: ★검색엔진이 «아닌» 외부 사이트★ `naver.com` 을 썼다가 틀렸다 — 그건 검색엔진이라
#: `organic` 으로 잡히지 `referral` 이 아니다(`SEARCH_ENGINE_HOSTS`).
OUTSIDE = "someblog.example"


@pytest.fixture
def seeded(SessionLocal):
    """외부 유입 1(검색엔진 아님) · 내부 이동 2(우리 도메인) · referrer 없음 1."""
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    rows = [
        (OUTSIDE, "s-out"),
        (OURS, "s-in1"),
        (OURS_PUNY, "s-in2"),
        (None, "s-direct"),
    ]
    for host, sid in rows:
        _seed(SessionLocal, event="pageview", path="/", session_id=sid,
              referrer=(f"https://{host}/x" if host else None),
              referrer_host=host, ip_hash=f"h-{sid}", created_at=now)
    return SessionLocal


def test_유입_소스_표에_우리_도메인이_안_뜬다(client, seeded):
    """★맨 윗줄이 우리 사이트면 표가 「어디서 오는지」를 말하지 못한다★"""
    r = client.get("/api/admin/analytics/sources", params={"days": 30})
    assert r.status_code == 200, r.text
    hosts = [x["host"] for x in r.json()["referrers"]]
    assert hosts == [OUTSIDE], hosts


def test_최다_유입이_우리_도메인이_아니다(client, seeded):
    o = client.get("/api/admin/analytics/overview", params={"days": 30}).json()
    assert o["top_source"] not in (OURS, OURS_PUNY), o["top_source"]


def test_내부_이동은_direct_로_센다(client, seeded):
    """내부 이동은 «새 유입»이 아니다 — referrer 가 없는 것과 같이 본다."""
    ch = client.get("/api/admin/analytics/sources", params={"days": 30}).json()["channel"]
    assert ch["referral"] == 1, ch     # 외부 블로그 하나뿐
    assert ch["direct"] == 3, ch       # 내부 이동 2 + referrer 없음 1


def test_검색엔진_판정을_안_깼다(client, SessionLocal):
    """google 에서 온 것은 여전히 organic 이어야 한다."""
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    _seed(SessionLocal, event="pageview", path="/", session_id="s-g",
          referrer="https://www.google.com/search?q=x", referrer_host="google.com",
          ip_hash="h-g", created_at=now)
    ch = client.get("/api/admin/analytics/sources", params={"days": 30}).json()["channel"]
    assert ch["organic"] == 1, ch


def test_utm_이_있으면_그것이_이긴다(client, SessionLocal):
    """★내부 이동이라도 utm 이 붙어 있으면 그 캠페인이 유입처다★"""
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    _seed(SessionLocal, event="pageview", path="/", session_id="s-utm",
          referrer=f"https://{OURS}/x", referrer_host=OURS,
          utm_source="kakao", ip_hash="h-utm", created_at=now)
    o = client.get("/api/admin/analytics/overview", params={"days": 30}).json()
    assert o["top_source"] == "kakao", o


# ── 저장은 안 건드렸다 ──────────────────────────────────────────────────────
def test_수집은_우리_도메인도_그대로_저장한다(client, SessionLocal):
    """★거르는 일은 «읽을 때» 한다★ 저장할 때 버리면 「우리 페이지에서 왔다」와
    「referrer 가 아예 없다」를 영영 구별할 수 없다."""
    from app.models.analytics import AnalyticsEvent

    client.post("/api/track", json={"event": "pageview", "path": "/x",
                                    "referrer": f"https://{OURS}/from",
                                    "session_id": "keep-1"})
    s = SessionLocal()
    try:
        row = s.query(AnalyticsEvent).filter(AnalyticsEvent.session_id == "keep-1").one()
        assert row.referrer_host == OURS
    finally:
        s.close()
