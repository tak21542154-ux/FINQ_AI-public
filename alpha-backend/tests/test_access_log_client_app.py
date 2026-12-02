"""접속 기록이 ⟪어느 앱에서 들어왔나⟫ 를 가른다 (2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ).

★왜 생겼나★ `device_type` 은 «기기» 만 가른다 — Electron PC 프로그램도 웹 브라우저도
둘 다 `desktop` 이다. 고객의 보안 화면 「접속 기록」이 그 둘을 같은 한 글자로 그렸고,
운영에서 ⟪어느 클라이언트가 실제로 쓰이는가⟫ 를 세는 자리도 0곳이었다.
"""
from app.api.routes.access_logs import parse_client_app, _origin_host, _CLIENT_APP_ORDER

# 실제 UA 꼴(발췌) — 지어낸 문자열이 아니라 각 런타임이 기본으로 보내는 모양.
UA_ELECTRON = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "AlphaSystem/1.0.0 Chrome/126.0.0.0 Electron/31.0.2 Safari/537.36"
)
UA_CHROME = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Safari/537.36"
)
UA_ANDROID_RN = "okhttp/4.9.2"
UA_IOS_RN = "AlphaSystem/1.0 CFNetwork/1498.700.2 Darwin/23.6.0"


class TestPcAppVsBrowser:
    """★이 조각의 전부★ 종전에는 아래 두 줄이 둘 다 `desktop` 한 값이었다."""

    def test_electron_은_pc_app(self):
        assert parse_client_app(UA_ELECTRON) == "pc-app"

    def test_브라우저는_browser(self):
        assert parse_client_app(UA_CHROME) == "browser"

    def test_둘이_실제로_갈린다(self):
        assert parse_client_app(UA_ELECTRON) != parse_client_app(UA_CHROME)


class TestMobileApp:
    def test_안드로이드_네이티브_fetch(self):
        assert parse_client_app(UA_ANDROID_RN) == "mobile-app"

    def test_ios_네이티브_fetch(self):
        assert parse_client_app(UA_IOS_RN) == "mobile-app"

    def test_앱이_origin_을_안_보내도_가린다(self):
        # 네이티브 fetch 는 Origin 이 없다 — UA 가 유일한 단서다.
        assert parse_client_app(UA_ANDROID_RN, None) == "mobile-app"


class TestOriginGate:
    def test_어드민웹_origin(self):
        assert parse_client_app(UA_CHROME, "https://alpha-admin.pages.dev") == "admin-web"

    def test_어드민웹_브랜치_프리뷰도_같은_값(self):
        # CORS_ORIGIN_REGEX 가 허용하는 <branch>.alpha-admin.pages.dev.
        assert parse_client_app(UA_CHROME, "https://dev.alpha-admin.pages.dev") == "admin-web"

    def test_홈페이지_cafe24(self):
        assert parse_client_app(UA_CHROME, "https://alphakai.cafe24.com") == "homepage"

    def test_홈페이지_punycode(self):
        assert parse_client_app(
            UA_CHROME, "https://xn--ai-ro2im86dohhp4oltbovl86d.com"
        ) == "homepage"

    def test_앱_UA_가_origin_보다_세다(self):
        # Electron 렌더러는 개발 중 Origin 이 http://localhost:5173 다 — 그래도 PC 앱이다.
        assert parse_client_app(UA_ELECTRON, "http://localhost:5173") == "pc-app"

    def test_모르는_브라우저_origin_은_browser(self):
        # ★`web-trading` 이라고 적지 않는다★ 그 앱의 운영 Origin 이 CORS_ORIGINS 에
        # 0개라 브라우저 중에서 가를 근거가 없다(§178).
        assert parse_client_app(UA_CHROME, "https://some-host.example.com") == "browser"


class TestUnknown:
    def test_단서가_0개면_unknown(self):
        assert parse_client_app(None, None) == "unknown"
        assert parse_client_app("", "") == "unknown"

    def test_모르는_UA_만으로는_browser_라고_단정하지_않는다(self):
        assert parse_client_app("curl/8.4.0") == "unknown"

    def test_내는_값은_전부_표_안에_있다(self):
        for ua, org in [
            (UA_ELECTRON, None), (UA_CHROME, None), (UA_ANDROID_RN, None),
            (UA_CHROME, "https://alpha-admin.pages.dev"),
            (UA_CHROME, "https://alphakai.cafe24.com"),
            (None, None), ("curl/8.4.0", None),
        ]:
            assert parse_client_app(ua, org) in _CLIENT_APP_ORDER


class TestDeclaredHeader:
    def test_클라이언트가_밝힌_값을_받는다(self):
        assert parse_client_app(UA_CHROME, None, "pc-app") == "pc-app"

    def test_표에_없는_값은_무시하고_UA_로_간다(self):
        # 임의 문자열을 그대로 적으면 이 칸이 곧 쓰레기가 된다 — `event` 와 같은 규칙.
        assert parse_client_app(UA_ELECTRON, None, "내맘대로") == "pc-app"

    def test_unknown_을_밝혀도_실제로_가려_본다(self):
        assert parse_client_app(UA_ELECTRON, None, "unknown") == "pc-app"


class TestOriginHost:
    def test_스킴_경로_포트를_걷어낸다(self):
        assert _origin_host("https://alpha-admin.pages.dev:443/x/y") == "alpha-admin.pages.dev"
        assert _origin_host("http://localhost:5173") == "localhost"
        assert _origin_host("") == ""
        assert _origin_host(None) == ""


# ── 배선 — 진짜 로그인 한 번이 그 칸을 적고, 조회 API 가 그것을 내려주는가 ──
import os
import sys
import uuid

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from app.db.database import SessionLocal, engine, Base  # noqa: E402
from app.models.access_log import AccessLog  # noqa: E402

Base.metadata.create_all(bind=engine)
client = TestClient(main.app)


def _uniq(prefix: str = "capp") -> str:
    return f"{prefix}{uuid.uuid4().hex[:10]}"


def _register(username: str) -> dict:
    r = client.post("/api/auth/register", json={
        "username": username, "password": "pw12345",
        "email": f"{username}@example.com", "full_name": "클라이언트앱시험",
    })
    assert r.status_code in (200, 201), r.text
    return r.json()


def _rows(user_id: int):
    db = SessionLocal()
    try:
        return (db.query(AccessLog)
                .filter(AccessLog.user_id == user_id)
                .order_by(AccessLog.id.desc()).all())
    finally:
        db.close()


class TestLoginWiring:
    def test_PC_프로그램_로그인이_pc_app_으로_적힌다(self):
        u = _uniq("pc")
        uid = _register(u)["user_id"]
        r = client.post("/api/auth/login", json={"username": u, "password": "pw12345"},
                        headers={"User-Agent": UA_ELECTRON})
        assert r.status_code == 200, r.text
        logins = [x for x in _rows(uid) if x.event == "login"]
        assert logins and logins[0].client_app == "pc-app"
        # ★종전에는 이 둘이 같은 한 글자였다★
        assert logins[0].device_type == "desktop"

    def test_같은_desktop_인데_브라우저는_browser_로_갈린다(self):
        u = _uniq("br")
        uid = _register(u)["user_id"]
        r = client.post("/api/auth/login", json={"username": u, "password": "pw12345"},
                        headers={"User-Agent": UA_CHROME, "Origin": "http://localhost:5173"})
        assert r.status_code == 200, r.text
        logins = [x for x in _rows(uid) if x.event == "login"]
        assert logins and logins[0].client_app == "browser"
        assert logins[0].device_type == "desktop"

    # ★실토큰으로 본다★ conftest 의 `override_auth` 는 `get_current_user` 를
    #  고정 테스트 유저(id=1)로 바꾼다 — 그러면 ⟪방금 로그인한 그 회원⟫ 이 아니라
    #  다른 테스트가 쌓아 둔 남의 기록을 보게 된다.
    @pytest.mark.real_auth
    def test_조회_API_가_그_칸과_갈래를_내려준다(self):
        u = _uniq("api")
        _register(u)
        r = client.post("/api/auth/login", json={"username": u, "password": "pw12345"},
                        headers={"User-Agent": UA_ELECTRON})
        token = r.json()["access_token"]
        h = {"Authorization": f"Bearer {token}", "User-Agent": UA_ELECTRON}
        g = client.get("/api/access-logs?limit=10", headers=h)
        assert g.status_code == 200, g.text
        body = g.json()
        assert "client_apps" in body
        assert "pc-app" in body["client_apps"]
        assert body["items"] and body["items"][0]["client_app"] == "pc-app"

    # ★실토큰으로 본다★ conftest 의 `override_auth` 는 `get_current_user` 를
    #  고정 테스트 유저(id=1)로 바꾼다 — 그러면 ⟪방금 로그인한 그 회원⟫ 이 아니라
    #  다른 테스트가 쌓아 둔 남의 기록을 보게 된다.
    @pytest.mark.real_auth
    def test_앱으로_좁혀_볼_수_있다(self):
        u = _uniq("flt")
        _register(u)
        r = client.post("/api/auth/login", json={"username": u, "password": "pw12345"},
                        headers={"User-Agent": UA_ELECTRON})
        token = r.json()["access_token"]
        h = {"Authorization": f"Bearer {token}", "User-Agent": UA_ELECTRON}
        hit = client.get("/api/access-logs?client_app=pc-app&limit=50", headers=h).json()
        assert hit["total"] >= 1
        assert all(i["client_app"] == "pc-app" for i in hit["items"])
        miss = client.get("/api/access-logs?client_app=mobile-app&limit=50", headers=h).json()
        assert miss["total"] == 0

    def test_클라이언트가_밝힌_헤더도_받는다(self):
        u = _uniq("hdr")
        uid = _register(u)["user_id"]
        r = client.post("/api/auth/login", json={"username": u, "password": "pw12345"},
                        headers={"User-Agent": UA_CHROME, "X-Client-App": "pc-app"})
        assert r.status_code == 200, r.text
        logins = [x for x in _rows(uid) if x.event == "login"]
        assert logins and logins[0].client_app == "pc-app"
