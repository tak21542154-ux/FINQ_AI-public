"""broker_auth API 단위 테스트 (Mock DB 완전 격리)

Coverage:
  - GET  /api/broker/list              → 9개 증권사 목록 반환
  - POST /api/broker/credentials       → 신규 자격증명 저장
  - POST /api/broker/credentials       → 기존 자격증명 업데이트
  - GET  /api/broker/credentials       → 저장된 자격증명 목록 조회
  - DELETE /api/broker/credentials/:id → 자격증명 비활성화 (soft delete)
  - DELETE /api/broker/credentials/:id → 404 없는 cred
  - GET  /api/broker/session-status    → 브릿지 연결 대기 상태
"""

import pytest
from unittest.mock import MagicMock, AsyncMock, patch, PropertyMock
from fastapi.testclient import TestClient
from fastapi import FastAPI
from datetime import datetime, timezone

# ── app 생성 (격리) ─────────────────────────────────────────────────────────
from app.api.routes.broker_auth import router

app = FastAPI()
app.include_router(router)

# ── 인증 override (2026-07 보안 하드닝 대응) ────────────────────────────────
# broker_auth 라우트가 get_current_user 필수가 됐다. 이 모듈은 import 시점에
# 자체 app 을 만들므로 conftest 의 FastAPI.__init__ 패치(테스트 실행 중 생성되는
# 앱만 커버)로는 잡히지 않는다 → 여기서 명시적으로 테스트 유저(id=1)를 주입.
from app.api.deps import get_current_user, get_current_user_optional
from app.models.models import User

def _test_user():
    u = User()
    u.id = 1
    u.username = "testuser"
    u.email = "test@example.com"
    u.is_active = True
    u.is_admin = True
    return u

app.dependency_overrides[get_current_user] = _test_user
# 거래소로 나가는 갈래(코인 probe)는 «로그인한 회» 만 탄다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᶜ) —
# 이 override 가 없으면 아래 TestCoinProbeBranch 는 로그인 전 고객이 되어
# 거래소에 한 번도 안 나가는 「형식까지만」 갈래로 떨어진다.
app.dependency_overrides[get_current_user_optional] = _test_user

# ── DB 의존성 오버라이드 ────────────────────────────────────────────────────
from app.db.database import get_db

def make_mock_db():
    db = MagicMock()
    db.add = MagicMock()
    db.commit = MagicMock()
    db.refresh = MagicMock()
    return db

# ── 헬퍼: BrokerCredential Mock ────────────────────────────────────────────
def _make_cred(cred_id=1, broker_code="kiwoom", account_no="12345678901234",
               auto_login=False, is_active=True):
    c = MagicMock()
    c.id = cred_id
    c.broker_code = broker_code
    c.account_no = account_no
    c.auto_login = auto_login
    c.last_login_at = None
    c.is_active = is_active
    return c


# ══════════════════════════════════════════════════════════════════════════════
# 1. GET /api/broker/list
# ══════════════════════════════════════════════════════════════════════════════

class TestGetBrokerList:
    def test_returns_9_brokers(self):
        """9개 증권사 목록이 정확히 반환된다"""
        client = TestClient(app)
        resp = client.get("/api/broker/list")
        assert resp.status_code == 200
        data = resp.json()
        assert "brokers" in data
        assert len(data["brokers"]) == 9

    def test_broker_has_code_and_name(self):
        """각 증권사 항목에 code/name 필드가 존재한다"""
        client = TestClient(app)
        resp = client.get("/api/broker/list")
        for b in resp.json()["brokers"]:
            assert "code" in b
            assert "name" in b

    def test_kiwoom_included(self):
        """키움증권이 목록에 포함된다"""
        client = TestClient(app)
        resp = client.get("/api/broker/list")
        codes = [b["code"] for b in resp.json()["brokers"]]
        assert "kiwoom" in codes

    def test_all_known_brokers(self):
        """9개 증권사 코드가 모두 포함된다"""
        expected = {"kiwoom", "hantu", "ebest", "daishin", "nh",
                    "samsung", "mirae", "toss", "db"}
        client = TestClient(app)
        resp = client.get("/api/broker/list")
        codes = {b["code"] for b in resp.json()["brokers"]}
        assert codes == expected

    def test_canonical_broker_names(self):
        """표시명이 public_candles._BROKER_LABEL 캐노니컬 표기와 일치한다(drift 방지)"""
        client = TestClient(app)
        resp = client.get("/api/broker/list")
        names = {b["code"]: b["name"] for b in resp.json()["brokers"]}
        assert names["ebest"] == "LS증권"
        assert names["db"] == "DB증권"


# ══════════════════════════════════════════════════════════════════════════════
# 2. POST /api/broker/credentials — 신규 저장
# ══════════════════════════════════════════════════════════════════════════════

class TestSaveCredentialsNew:
    def _client(self, db):
        app.dependency_overrides[get_db] = lambda: db
        return TestClient(app)

    def test_new_credential_saved(self):
        """기존 자격증명 없을 때 신규 레코드 추가 후 ok 반환"""
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = None

        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            client = self._client(db)
            resp = client.post("/api/broker/credentials", json={
                "broker_code": "kiwoom",
                "login_id": "user01",
                "password": "pass01",
                "cert_pw": "cert01",
                "account_no": "123456",
                "auto_login": False,
            })

        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"
        db.add.assert_called_once()
        db.commit.assert_called_once()

    def test_response_has_message(self):
        """응답에 message 필드가 포함된다"""
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = None

        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            client = self._client(db)
            resp = client.post("/api/broker/credentials", json={
                "broker_code": "hantu",
                "login_id": "u",
                "password": "p",
            })

        assert "message" in resp.json()

    def test_auto_login_true(self):
        """auto_login=True로 요청 시 저장 성공"""
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = None

        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            client = self._client(db)
            resp = client.post("/api/broker/credentials", json={
                "broker_code": "nh",
                "login_id": "u",
                "password": "p",
                "auto_login": True,
            })
        assert resp.status_code == 200

    def teardown_method(self):
        app.dependency_overrides.clear()
        # 인증 override 는 유지(모듈 전역) — clear 로 날아간 것을 재주입.
        app.dependency_overrides[get_current_user] = _test_user
        app.dependency_overrides[get_current_user_optional] = _test_user


# ══════════════════════════════════════════════════════════════════════════════
# 3. POST /api/broker/credentials — 기존 업데이트
# ══════════════════════════════════════════════════════════════════════════════

class TestSaveCredentialsUpdate:
    def _client(self, db):
        app.dependency_overrides[get_db] = lambda: db
        return TestClient(app)

    def test_existing_credential_updated(self):
        """기존 자격증명 존재 시 업데이트 후 ok 반환"""
        existing = _make_cred(broker_code="kiwoom")
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = existing

        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            client = self._client(db)
            resp = client.post("/api/broker/credentials", json={
                "broker_code": "kiwoom",
                "login_id": "newuser",
                "password": "newpass",
            })

        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"
        db.add.assert_not_called()   # 기존 레코드 업데이트 — add 호출 없음
        db.commit.assert_called_once()

    def test_update_does_not_create_duplicate(self):
        """업데이트 시 DB에 새 레코드를 추가하지 않는다"""
        existing = _make_cred(broker_code="mirae")
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = existing

        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            client = self._client(db)
            client.post("/api/broker/credentials", json={
                "broker_code": "mirae",
                "login_id": "u",
                "password": "p",
            })

        db.add.assert_not_called()

    def teardown_method(self):
        app.dependency_overrides.clear()
        # 인증 override 는 유지(모듈 전역) — clear 로 날아간 것을 재주입.
        app.dependency_overrides[get_current_user] = _test_user
        app.dependency_overrides[get_current_user_optional] = _test_user


# ══════════════════════════════════════════════════════════════════════════════
# 4. GET /api/broker/credentials
# ══════════════════════════════════════════════════════════════════════════════

class TestGetCredentials:
    def _client(self, db):
        app.dependency_overrides[get_db] = lambda: db
        return TestClient(app)

    def test_empty_list(self):
        """저장된 자격증명이 없으면 빈 리스트 반환"""
        db = make_mock_db()
        db.query.return_value.filter.return_value.all.return_value = []
        client = self._client(db)
        resp = client.get("/api/broker/credentials")
        assert resp.status_code == 200
        assert resp.json()["credentials"] == []

    def test_returns_active_credentials(self):
        """is_active=True 자격증명만 반환된다"""
        cred = _make_cred(cred_id=1, broker_code="kiwoom")
        db = make_mock_db()
        db.query.return_value.filter.return_value.all.return_value = [cred]
        client = self._client(db)
        resp = client.get("/api/broker/credentials")
        data = resp.json()["credentials"]
        assert len(data) == 1
        assert data[0]["broker_code"] == "kiwoom"

    def test_broker_name_resolved(self):
        """broker_code에 대응하는 broker_name이 반환된다"""
        cred = _make_cred(broker_code="hantu")
        db = make_mock_db()
        db.query.return_value.filter.return_value.all.return_value = [cred]
        client = self._client(db)
        resp = client.get("/api/broker/credentials")
        assert resp.json()["credentials"][0]["broker_name"] == "한국투자증권"

    def test_unknown_broker_code_fallback(self):
        """알 수 없는 broker_code는 코드 자체가 name으로 반환된다"""
        cred = _make_cred(broker_code="unknown_broker")
        db = make_mock_db()
        db.query.return_value.filter.return_value.all.return_value = [cred]
        client = self._client(db)
        resp = client.get("/api/broker/credentials")
        assert resp.json()["credentials"][0]["broker_name"] == "unknown_broker"

    def test_multiple_credentials(self):
        """여러 자격증명이 모두 반환된다"""
        creds = [_make_cred(i, f"broker_{i}") for i in range(1, 4)]
        db = make_mock_db()
        db.query.return_value.filter.return_value.all.return_value = creds
        client = self._client(db)
        resp = client.get("/api/broker/credentials")
        assert len(resp.json()["credentials"]) == 3

    def teardown_method(self):
        app.dependency_overrides.clear()
        # 인증 override 는 유지(모듈 전역) — clear 로 날아간 것을 재주입.
        app.dependency_overrides[get_current_user] = _test_user
        app.dependency_overrides[get_current_user_optional] = _test_user


# ══════════════════════════════════════════════════════════════════════════════
# 5. DELETE /api/broker/credentials/:id
# ══════════════════════════════════════════════════════════════════════════════

class TestDeleteCredential:
    def _client(self, db):
        app.dependency_overrides[get_db] = lambda: db
        return TestClient(app)

    def test_soft_delete_success(self):
        """존재하는 자격증명 비활성화 후 ok 반환"""
        cred = _make_cred(cred_id=7)
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = cred
        client = self._client(db)
        resp = client.delete("/api/broker/credentials/7")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"
        assert cred.is_active == False
        db.commit.assert_called_once()

    def test_not_found_returns_404(self):
        """존재하지 않는 id 요청 시 404 반환"""
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = None
        client = self._client(db)
        resp = client.delete("/api/broker/credentials/9999")
        assert resp.status_code == 404

    def test_delete_does_not_hard_delete(self):
        """삭제 시 DB에서 실제 레코드를 삭제하지 않는다 (soft delete)"""
        cred = _make_cred(cred_id=3)
        db = make_mock_db()
        db.query.return_value.filter.return_value.first.return_value = cred
        client = self._client(db)
        client.delete("/api/broker/credentials/3")
        db.delete.assert_not_called()

    def teardown_method(self):
        app.dependency_overrides.clear()
        # 인증 override 는 유지(모듈 전역) — clear 로 날아간 것을 재주입.
        app.dependency_overrides[get_current_user] = _test_user
        app.dependency_overrides[get_current_user_optional] = _test_user


# ══════════════════════════════════════════════════════════════════════════════
# 6. GET /api/broker/session-status
# ══════════════════════════════════════════════════════════════════════════════

class TestSessionStatus:
    def test_returns_connected_false(self):
        """브릿지 미연결 상태에서 connected=False 반환"""
        client = TestClient(app)
        resp = client.get("/api/broker/session-status")
        assert resp.status_code == 200
        assert resp.json()["connected"] == False

    def test_has_required_fields(self):
        """응답에 connected/broker/account/message 필드가 존재한다"""
        client = TestClient(app)
        resp = client.get("/api/broker/session-status")
        data = resp.json()
        for field in ("connected", "broker", "account", "message"):
            assert field in data

    def test_message_is_string(self):
        """message 필드가 문자열이다"""
        client = TestClient(app)
        resp = client.get("/api/broker/session-status")
        assert isinstance(resp.json()["message"], str)


# ══════════════════════════════════════════════════════════════════════════════
# 7. POST /api/broker/test — 「무엇을 확인했는가」 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ)
#
# 이 라우트가 키움을 뺀 모든 증권사에서 하는 일은 글자 수와 빈 칸 검사, 둘뿐이다
# (증권사 호출 0건). 그런데 화면은 「백엔드가 답했다」는 것만 보고
# 「실계좌가 확인되었습니다」라고 적고 있었다 — §178 자리다. 그래서 응답이
# `verified` 로 **무엇을 봤는지** 직접 말한다. 화면은 그 값만 보고 문구를 가른다.
# ══════════════════════════════════════════════════════════════════════════════

class TestBrokerTestVerified:
    def test_format_only_success_says_format(self):
        """키 형식만 본 성공은 verified='format' 이다 — 실계좌를 봤다고 하지 않는다"""
        client = TestClient(app)
        resp = client.post("/api/broker/test", json={
            "broker_code": "hantu", "api_key": "K" * 20, "api_secret": "S" * 20,
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["verified"] == "format"

    def test_failures_verify_nothing(self):
        """실패 갈래는 전부 verified='none' 이다"""
        client = TestClient(app)
        for payload in (
            {"broker_code": "hantu", "api_key": "short", "api_secret": "S" * 20},
            {"broker_code": "hantu", "api_key": "K" * 20, "api_secret": ""},
        ):
            data = client.post("/api/broker/test", json=payload).json()
            assert data["ok"] is False
            assert data["verified"] == "none"

    def test_kiwoom_bridge_down_verifies_nothing(self):
        """bridge 가 안 뜨면 확인한 것이 없다 — 사유는 그대로 말한다"""
        client = TestClient(app)
        with patch("httpx.AsyncClient.get", new=AsyncMock(side_effect=OSError("refused"))):
            data = client.post("/api/broker/test", json={"broker_code": "kiwoom"}).json()
        assert data["ok"] is False
        assert data["verified"] == "none"
        assert "EXE" in data["message"]

    def test_kiwoom_connected_verifies_account(self):
        """bridge 가 connected 라고 답한 경우에만 verified='account' 다"""
        client = TestClient(app)
        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json = MagicMock(return_value={"connected": True, "account_no": "12345678"})
        with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=ok_resp)):
            data = client.post("/api/broker/test", json={"broker_code": "kiwoom"}).json()
        assert data["ok"] is True
        assert data["verified"] == "account"
        assert data["account"] == "12345678"

    def test_kiwoom_not_logged_in_verifies_nothing(self):
        """bridge 는 살아 있지만 OCX 미로그인이면 확인한 계좌가 없다"""
        client = TestClient(app)
        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json = MagicMock(return_value={"connected": False, "account_no": None})
        with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=ok_resp)):
            data = client.post("/api/broker/test", json={"broker_code": "kiwoom"}).json()
        assert data["ok"] is False
        assert data["verified"] == "none"
        assert "ASTx" in data["message"]


# ══════════════════════════════════════════════════════════════════════════════
# 2026-09-13 · 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ — 코인 계열은 «저장 전에» 거래소에 물어본다
#
# 직전 조각은 거짓말을 없앴을 뿐 검증을 만들지 않았다. 코인·글로벌 거래소는
# 키 한 벌로 잔고를 물어볼 수 있어(READ-ONLY · 주문 0건) 「형식까지만」을
# 「실계좌 확인」으로 올릴 수 있다. 가르는 자리가 둘이다 —
#   ⑴ 거래소가 «거부» 했는가(키가 틀렸다고 말해도 되는 유일한 갈래),
#   ⑵ 거래소에 «못 닿았는가»(키 이야기를 하면 안 되고 고객을 막아서도 안 된다).
# ══════════════════════════════════════════════════════════════════════════════

from app.api.routes import broker_auth as _ba


class _Resp:
    def __init__(self, status_code):
        self.status_code = status_code


class _HttpErr(Exception):
    def __init__(self, status_code):
        super().__init__(f"HTTP {status_code}")
        self.response = _Resp(status_code)


class _CcxtAuthError(Exception):
    """ccxt.AuthenticationError 를 이름으로 흉내낸다(ccxt 설치 여부와 무관하게 돈다)."""
    pass
_CcxtAuthError.__name__ = "AuthenticationError"


class _CcxtNetErr(Exception):
    pass
_CcxtNetErr.__name__ = "NetworkError"


class TestClassifyProbeError:
    def test_401_403_is_rejected(self):
        """국내 코인 어댑터의 raise_for_status 401/403 은 «키 거부» 다"""
        assert _ba.classify_probe_error(_HttpErr(401)) == _ba.PROBE_REJECTED
        assert _ba.classify_probe_error(_HttpErr(403)) == _ba.PROBE_REJECTED

    def test_5xx_and_timeout_are_unreachable(self):
        """거래소가 답을 못 준 것을 «키가 틀렸다» 로 적지 않는다"""
        assert _ba.classify_probe_error(_HttpErr(500)) == _ba.PROBE_UNREACHABLE
        assert _ba.classify_probe_error(_HttpErr(502)) == _ba.PROBE_UNREACHABLE
        assert _ba.classify_probe_error(TimeoutError()) == _ba.PROBE_UNREACHABLE
        assert _ba.classify_probe_error(OSError("refused")) == _ba.PROBE_UNREACHABLE

    def test_ccxt_auth_error_is_rejected_by_name(self):
        """ccxt 계열은 예외 «이름» 으로 가른다 — NetworkError 는 거부가 아니다"""
        assert _ba.classify_probe_error(_CcxtAuthError()) == _ba.PROBE_REJECTED
        assert _ba.classify_probe_error(_CcxtNetErr()) == _ba.PROBE_UNREACHABLE

    def test_어댑터가_말한_키_거부를_믿는다(self):
        """★HTTP 상태로는 못 가르는 거래소가 있다★ 빗썸은 키가 틀려도 200 을 주고,
        본문 코드만이 거부를 말한다. 어댑터가 `is_auth_rejected` 로 실어 보낸다."""
        from app.adapters.bithumb_adapter import BithumbAPIError
        assert _ba.classify_probe_error(
            BithumbAPIError("5300", "Invalid Apikey")) == _ba.PROBE_REJECTED

    def test_어댑터가_모르겠다면_못_닿음이다(self):
        """모르는 실패 코드를 «키가 틀렸다» 로 적으면 멀쩡한 고객이 막힌다"""
        from app.adapters.bithumb_adapter import BithumbAPIError
        for code in ("5100", "5400", "5900"):
            assert _ba.classify_probe_error(
                BithumbAPIError(code, "server said no")) == _ba.PROBE_UNREACHABLE, code


class TestRedactSecrets:
    def test_key_and_secret_are_removed(self):
        """거래소가 되울린 키·시크릿은 화면·로그에 나가지 않는다"""
        key, sec = "A" * 20, "B" * 20
        out = _ba.redact_secrets(f"bad key {key} secret {sec}", key, sec)
        assert key not in out and sec not in out
        assert "***" in out

    def test_short_values_are_not_redacted(self):
        """8자 미만은 지우지 않는다 — 멀쩡한 문장이 통째로 뭉개진다"""
        assert _ba.redact_secrets("invalid access key", "key") == "invalid access key"

    def test_long_text_is_truncated(self):
        out = _ba.redact_secrets("x" * 500, limit=50)
        assert len(out) <= 51


class TestCoinProbeBranch:
    """`/api/broker/test` 의 코인 갈래 — 갈래마다 화면이 다른 말을 한다."""

    def _post(self, broker_code="upbit"):
        client = TestClient(app)
        return client.post("/api/broker/test", json={
            "broker_code": broker_code, "api_key": "K" * 20, "api_secret": "S" * 20,
        }).json()

    def test_balance_returned_means_account_verified(self):
        """거래소가 잔고를 돌려주면 그때 «실계좌 확인» 이다"""
        with patch.object(_ba, "_probe_coin_account",
                          new=AsyncMock(return_value=(_ba.PROBE_OK, ""))):
            data = self._post("upbit")
        assert data["ok"] is True
        assert data["verified"] == "account"

    def test_rejected_key_fails_and_says_so(self):
        """거래소가 거부하면 실패다 — 그리고 무엇을 확인하면 되는지 적는다"""
        with patch.object(_ba, "_probe_coin_account",
                          new=AsyncMock(return_value=(_ba.PROBE_REJECTED, "HTTP 401"))):
            data = self._post("upbit")
        assert data["ok"] is False
        assert data["verified"] == "none"
        assert "거부" in data["message"]

    def test_unreachable_does_not_blame_the_key(self):
        """★못 닿은 것은 실패가 아니다★ 고객을 막지 않고, 키 탓도 하지 않는다"""
        with patch.object(_ba, "_probe_coin_account",
                          new=AsyncMock(return_value=(_ba.PROBE_UNREACHABLE, "TimeoutError"))):
            data = self._post("binance_spot")
        assert data["ok"] is True          # 확인 버튼은 그대로 열린다
        assert data["verified"] == "format"
        assert "거부" not in data["message"]

    def test_stock_brokers_are_untouched(self):
        """주식은 종전 그대로 «형식까지만» 이다 — 읽을 경로가 없다"""
        probe = AsyncMock(return_value=(_ba.PROBE_OK, ""))
        with patch.object(_ba, "_probe_coin_account", new=probe):
            data = self._post("hantu")
        assert data["verified"] == "format"
        assert probe.await_count == 0

    def test_every_coin_broker_takes_the_probe(self):
        """코인 세 표(crypto·spot·futures)가 빠짐없이 이 갈래로 간다"""
        from app.adapters.unified_registry import UnifiedRegistry
        codes = (sorted(UnifiedRegistry.CRYPTO_BROKERS)
                 + sorted(UnifiedRegistry.SPOT_BROKERS)
                 + sorted(UnifiedRegistry.CCXT_BROKERS))
        for code in codes:
            probe = AsyncMock(return_value=(_ba.PROBE_OK, ""))
            with patch.object(_ba, "_probe_coin_account", new=probe):
                data = self._post(code)
            assert data["verified"] == "account", code
            assert probe.await_count == 1, code
