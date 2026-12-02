"""브리지 CORS 정책 — 실주문 서버가 아무 웹페이지에나 열리지 않도록 (회귀 고정).

과거 결함: `broker_bridge/bridge_server.py` 는 127.0.0.1:5000 에 바인딩된 **실주문
서버**인데 모든 응답·preflight 에 `Access-Control-Allow-Origin: *` 를 내보내고
인바운드 인증이 없었다. 브리지가 떠 있는 동안(=장중) 사용자가 방문한 아무 사이트나
  · GET  → 계좌·잔고·보유종목 판독
  · POST /order/buy·/order/sell·/order/cancel → **실계좌 주문 집행**
이 가능했다.

★preflight 차단만으로 부족★: do_POST 는 Content-Type 을 보지 않고 json.loads 하므로
`Content-Type: text/plain` 이면 preflight 없는 simple request 로 주문이 통과한다.
따라서 요청 자체를 Origin 으로 거부해야 한다.
"""

import sys
from pathlib import Path

import pytest

# broker_bridge 는 백엔드 패키지 밖이라 경로를 직접 추가한다(순수 모듈, 의존성 없음).
_BRIDGE_DIR = Path(__file__).resolve().parents[2] / "broker_bridge"
if str(_BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(_BRIDGE_DIR))

cors_policy = pytest.importorskip(
    "cors_policy", reason="broker_bridge/cors_policy.py 를 찾을 수 없음"
)

ALLOWED = cors_policy.DEFAULT_ALLOWED_ORIGINS


class TestResolveCorsOrigin:
    def test_never_returns_wildcard(self):
        """어떤 입력에도 '*' 를 돌려주면 안 된다."""
        for origin in (None, "", "null", "https://evil.example", "file://"):
            assert cors_policy.resolve_cors_origin(origin, ALLOWED) != "*"

    def test_desktop_file_origin_allowed(self):
        """배포 데스크톱은 loadFile 이라 Origin 이 null 이다."""
        assert cors_policy.resolve_cors_origin("null", ALLOWED) == "null"
        assert cors_policy.resolve_cors_origin("file://", ALLOWED) == "file://"

    def test_dev_vite_origin_allowed(self):
        assert cors_policy.resolve_cors_origin("http://localhost:5173", ALLOWED) == (
            "http://localhost:5173"
        )

    def test_arbitrary_site_not_allowed(self):
        assert cors_policy.resolve_cors_origin("https://evil.example", ALLOWED) is None
        assert cors_policy.resolve_cors_origin("http://attacker.local", ALLOWED) is None

    def test_no_origin_gets_no_header(self):
        """네이티브 클라이언트(curl·Electron 메인) — CORS 헤더 자체가 불필요."""
        assert cors_policy.resolve_cors_origin(None, ALLOWED) is None


class TestForbiddenBrowserOrigin:
    def test_evil_site_post_is_forbidden(self):
        """★핵심★ 임의 사이트의 주문 POST 는 거부돼야 한다."""
        assert cors_policy.is_forbidden_browser_origin("https://evil.example", ALLOWED) is True

    def test_desktop_post_allowed(self):
        assert cors_policy.is_forbidden_browser_origin("null", ALLOWED) is False
        assert cors_policy.is_forbidden_browser_origin("file://", ALLOWED) is False

    def test_native_client_allowed(self):
        """Origin 헤더가 없는 요청은 브라우저 공격 벡터가 아니므로 종전대로 허용."""
        assert cors_policy.is_forbidden_browser_origin(None, ALLOWED) is False
        assert cors_policy.is_forbidden_browser_origin("", ALLOWED) is False


class TestAllowedOriginsOverride:
    def test_default_when_env_absent(self):
        assert cors_policy.allowed_origins(None) == cors_policy.DEFAULT_ALLOWED_ORIGINS
        assert cors_policy.allowed_origins("") == cors_policy.DEFAULT_ALLOWED_ORIGINS

    def test_env_override_parsed(self):
        got = cors_policy.allowed_origins("http://a.local, http://b.local")
        assert got == ("http://a.local", "http://b.local")

    def test_env_override_is_exclusive(self):
        """재정의하면 기본 목록은 더 이상 허용되지 않는다(명시적 통제)."""
        got = cors_policy.allowed_origins("http://a.local")
        assert "null" not in got
        assert cors_policy.is_forbidden_browser_origin("null", got) is True


# ── 브리지 로그 마스킹 ────────────────────────────────────────────────────────
#   브리지는 고객 PC 콘솔·로그파일에 출력이 남는다. 로그인 성공 로그가 계좌번호를
#   평문으로 남기고 있었다(백엔드는 마스킹하는데 브리지만 예외).

masking = pytest.importorskip(
    "masking", reason="broker_bridge/masking.py 를 찾을 수 없음"
)


class TestBridgeAccountMasking:
    def test_typical_account_masked(self):
        got = masking.mask_account("12345678901")
        assert got.startswith("1234")
        assert got.endswith("01")
        assert "5678" not in got
        assert len(got) == len("12345678901")

    def test_short_value_mostly_masked(self):
        assert masking.mask_account("123456") == "1*****"

    def test_empty_passthrough(self):
        assert masking.mask_account("") == ""
        assert masking.mask_account(None) is None

    def test_matches_backend_convention(self):
        """백엔드 trade_log_service.mask_account_no 와 동일 결과여야 한다."""
        from app.services.trade_log_service import mask_account_no

        for sample in ("12345678901", "5088123456", "1234567"):
            assert masking.mask_account(sample) == mask_account_no(sample)
