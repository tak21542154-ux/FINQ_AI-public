"""앱·PC 사용 기록이 홈페이지 방문자 수에 «섞이지 않는지» 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
폰·PC 에 「어느 화면을 봤다」 기록을 붙이면서 경로 앞에 `/app/`·`/pc/` 를 달았고,
그 코드 주석은 「홈페이지 방문과 섞이지 않게」라고 적어 두었다.

**그런데 섞이지 않게 만든 것은 보내는 쪽뿐이었다.** 어드민 집계(`analytics.py`)에는
경로를 가르는 줄이 한 곳도 없었다(2026-09-17 전수 확인). 표식만 만들고 읽는 쪽을
안 만든 것이다. 그대로 폰 앱이 나갔으면:

  · 「방문자」 — 앱을 켠 고객이 홈페이지 방문자로 섞인다.
  · 「세션」   — 앱을 다섯 번 켜면 세션 다섯 개(실행마다 새 `app-…` 세션).
  · 「전환율」 — `가입 / 세션` 인데 분모만 부풀어 **조용히 낮아진다.**
  · 「상위 페이지」 — 앱 화면이 홈페이지 인기글 목록에 끼어든다.

숫자가 틀리는 게 아니라 **뜻이 조용히 바뀐다.** 그 숫자로 마케팅을 판단하면
판단이 틀린다(§178).

★여기서는 규칙을 외우지 않고 «데이터를 넣고 센다»★ 홈페이지 2 · 앱 3 · PC 1 을
심어 놓고 각 집계가 몇을 돌려주는지 본다. 필터가 빠지면 숫자가 달라져 바로 걸린다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from app.services.analytics_surface import (
    APP_PREFIX,
    DEFAULT_SURFACE,
    PC_PREFIX,
    SURFACE_ALL,
    SURFACE_APP,
    SURFACE_PC,
    SURFACE_WEB,
    normalize_surface,
    surface_of,
)

REPO = Path(__file__).resolve().parents[2]


# ── 순수 판정 ───────────────────────────────────────────────────────────────
@pytest.mark.parametrize(
    "path, want",
    [
        ("/app/home", SURFACE_APP),
        ("/app/other", SURFACE_APP),
        ("/pc/payment", SURFACE_PC),
        ("/pc/main", SURFACE_PC),
        ("/", SURFACE_WEB),
        ("/company.php", SURFACE_WEB),
        ("/bbs/board.php?bo_table=notice", SURFACE_WEB),
        ("", SURFACE_WEB),
        (None, SURFACE_WEB),
    ],
)
def test_경로로_표면을_가른다(path, want):
    assert surface_of(path) == want


def test_비슷하지만_다른_경로에_속지_않는다():
    """★`/apply` 는 앱이 아니다★ 접두어는 «슬래시까지» 봐야 한다."""
    assert surface_of("/apply") == SURFACE_WEB
    assert surface_of("/application.php") == SURFACE_WEB
    assert surface_of("/pcroom") == SURFACE_WEB
    assert surface_of("/company/app/intro") == SURFACE_WEB   # 중간에 있는 건 아니다


def test_기본은_홈페이지다():
    """★기본을 «전체» 로 두면 옛 화면이 말없이 다른 뜻의 숫자를 보여 준다★"""
    assert DEFAULT_SURFACE == SURFACE_WEB
    assert normalize_surface(None) == SURFACE_WEB
    assert normalize_surface("") == SURFACE_WEB
    assert normalize_surface("듣도보도못한값") == SURFACE_WEB   # 오타로 전체가 나오지 않게
    assert normalize_surface("ALL") == SURFACE_ALL
    assert normalize_surface(" app ") == SURFACE_APP


# ── ★짝 맞춤★ 보내는 쪽과 읽는 쪽의 접두어가 같은가 ────────────────────────
@pytest.mark.parametrize(
    "rel, prefix",
    [
        ("alpha-mobile/src/lib/appTrackPath.ts", APP_PREFIX),
        ("alpha-desktop/src/lib/appTrackPath.ts", PC_PREFIX),
    ],
)
def test_클라이언트가_같은_접두어를_보낸다(rel, prefix):
    """한쪽만 바꾸면 집계가 조용히 다시 섞인다 — 그게 이번에 생긴 일이다."""
    f = REPO / rel
    assert f.exists(), f
    src = f.read_text(encoding="utf-8")
    assert f"`{prefix}${{" in src, f"{rel} 가 {prefix} 로 시작하는 경로를 안 만든다"


# ── 데이터를 넣고 «숫자가 갈리는지» 센다 ────────────────────────────────────
# ★시험 벌을 새로 짓지 않는다★ `tests/test_analytics.py` 가 이미 같은 앱·DB 를
#   세우고 있다. 그것을 그대로 빌려 쓴다 — 두 벌이 되면 한쪽만 낡는다.
from tests.test_analytics import (            # noqa: E402
    SessionLocal,                             # noqa: F401 — fixture
    client,                                   # noqa: F401 — fixture
    db_engine,                                # noqa: F401 — fixture
    _seed,
)


@pytest.fixture
def seeded(SessionLocal):
    """홈페이지 2 · 앱 3 · PC 1 개의 pageview 를 심는다."""
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    for path, sid in [
        ("/", "web-1"), ("/company.php", "web-2"),
        (f"{APP_PREFIX}home", "app-1"), (f"{APP_PREFIX}market", "app-1"),
        (f"{APP_PREFIX}home", "app-2"),
        (f"{PC_PREFIX}payment", "pc-1"),
    ]:
        _seed(SessionLocal, event="pageview", path=path, session_id=sid,
              ip_hash=f"h-{sid}", created_at=now)
    return SessionLocal


def _traffic(client, **q):
    r = client.get("/api/admin/analytics/traffic", params=q)
    assert r.status_code == 200, r.text
    return r.json()


# ── ★핵심★ 홈페이지 숫자에 앱이 섞이지 않는가 ──────────────────────────────
def test_기본값은_홈페이지만_센다(client, seeded):
    t = _traffic(client)
    assert t["totals"]["pageviews"] == 2, t
    assert t["totals"]["sessions"] == 2
    assert t["surface"] == SURFACE_WEB


def test_앱만_따로_볼_수_있다(client, seeded):
    t = _traffic(client, surface=SURFACE_APP)
    assert t["totals"]["pageviews"] == 3
    assert t["totals"]["sessions"] == 2      # app-1 · app-2
    assert t["surface_label"] == "폰 앱"


def test_PC_만_따로_볼_수_있다(client, seeded):
    assert _traffic(client, surface=SURFACE_PC)["totals"]["pageviews"] == 1


def test_전체를_물으면_다_센다(client, seeded):
    """★가른 것이 사라지지 않았는지★ 합이 전체와 맞아야 한다."""
    web = _traffic(client)["totals"]["pageviews"]
    app = _traffic(client, surface=SURFACE_APP)["totals"]["pageviews"]
    pc = _traffic(client, surface=SURFACE_PC)["totals"]["pageviews"]
    allv = _traffic(client, surface=SURFACE_ALL)["totals"]["pageviews"]
    assert web + app + pc == allv == 6


def test_오타를_전체로_읽지_않는다(client, seeded):
    """`surface=aII` 같은 오타가 조용히 «전체» 가 되면 안 된다."""
    assert _traffic(client, surface="aII")["totals"]["pageviews"] == 2


# ── 상위 페이지 목록에 앱 화면이 끼지 않는다 ────────────────────────────────
def test_상위_페이지에_앱_화면이_안_낀다(client, seeded):
    r = client.get("/api/admin/analytics/pages", params={"days": 30})
    assert r.status_code == 200, r.text
    rows = r.json()
    assert isinstance(rows, list), "모양을 바꾸면 어드민 화면이 깨진다"
    paths = [x["path"] for x in rows]
    assert paths and all(not p.startswith((APP_PREFIX, PC_PREFIX)) for p in paths), paths


def test_앱을_물으면_앱_화면만_나온다(client, seeded):
    rows = client.get("/api/admin/analytics/pages",
                      params={"days": 30, "surface": SURFACE_APP}).json()
    paths = [x["path"] for x in rows]
    assert paths and all(p.startswith(APP_PREFIX) for p in paths), paths


# ── 요약 타일 — 전환율 분모가 부풀지 않는가 ─────────────────────────────────
def test_요약은_홈페이지_세션만_분모로_쓴다(client, seeded, SessionLocal):
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    _seed(SessionLocal, event="signup_start", path="/signup", session_id="web-1",
          user_id=7, ip_hash="h-web-1", created_at=now)

    o = client.get("/api/admin/analytics/overview", params={"days": 30}).json()
    assert o["sessions"] == 2, o          # 앱 2 · PC 1 이 섞였으면 5 가 된다
    assert o["signups"] == 1
    assert o["conversion_rate"] == 0.5    # 1/2. 섞였으면 0.2 로 «조용히» 낮아진다


def test_요약이_앱_PC_사용량을_숨기지_않는다(client, seeded):
    """★가르되 버리지 않는다★ 앱·PC 사용량도 볼 값어치가 있는 숫자다."""
    o = client.get("/api/admin/analytics/overview", params={"days": 30}).json()
    assert o["product_usage"][SURFACE_APP] == {"pageviews": 3, "sessions": 2}
    assert o["product_usage"][SURFACE_PC] == {"pageviews": 1, "sessions": 1}
    assert o["surface"] == SURFACE_WEB


def test_경로가_비어도_홈페이지로_센다(client, seeded, SessionLocal):
    """★NULL 을 놓치면 옛 기록이 통째로 사라진다★ SQL 의 `NOT(NULL LIKE …)` 은 NULL 이다."""
    now = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
    _seed(SessionLocal, event="pageview", path=None, session_id="old-1", created_at=now)
    _seed(SessionLocal, event="pageview", path="", session_id="old-2", created_at=now)
    assert _traffic(client)["totals"]["pageviews"] == 4


# ── 수집 쪽은 안 건드렸다 ───────────────────────────────────────────────────
def test_수집은_경로를_그대로_저장한다(client, SessionLocal):
    """★가르는 일은 «읽을 때» 한다★ 저장할 때 버리면 되돌릴 수 없다."""
    from app.models.analytics import AnalyticsEvent

    client.post("/api/track", json={"event": "pageview", "path": f"{APP_PREFIX}home",
                                    "session_id": "app-9"})
    s = SessionLocal()
    try:
        row = s.query(AnalyticsEvent).filter(AnalyticsEvent.session_id == "app-9").one()
        assert row.path == f"{APP_PREFIX}home"
    finally:
        s.close()
