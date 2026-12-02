"""POST /api/broker/credentials 의 ⟪REST(OpenAPI) 갈래⟫ 계약 (Mock DB 완전 격리)

★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
  ⑴ `BrokerCredential` 은 처음부터 칸이 ⟪둘⟫ 이다 — HTS 갈래
    (`encrypted_login_id`·`encrypted_password`·`encrypted_cert_pw`)와
    REST 갈래(`encrypted_app_key`·`encrypted_app_secret`·`trading_mode`).
  ⑵ 그런데 이 라우트는 ★HTS 갈래만★ 받았다(`login_id`·`password` 필수) ⇒ 웹 가입
    2/3 단계에서 고객이 적어 넣은 AppKey·AppSecret 은 ★담을 칸이 없어 버려졌다★.
  ⑶ `go_live_service:143` 은 그 두 칸 + `account_no` 가 다 차 있는 것을 ⟪실전 전환
    준비⟫ 의 조건으로 읽으므로, 쓰는 길이 0개인 동안 어느 고객도 못 채웠다.

이 파일이 ⟪잠그는 것⟫ ::
  - REST 쌍만 보내도 저장된다(HTS 쌍 없이 422 가 아니다)
  - AppKey 가 ★전용 칸⟫ 에 담긴다(`login_id` 칸에 섞이지 않는다)
  - 두 쌍 다 비면 422 다(빈 글자를 암호화해 ⟪빈 계정⟫ 을 만들지 않는다)
  - 업데이트에서 ★안 보낸 쌍은 지우지 않는다★
  - `trading_mode` 는 두 낱말만 받고, 안 보낸 회에는 ★건드리지 않는다★
"""

import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from fastapi import FastAPI

from app.api.routes.broker_auth import (
    CREDENTIAL_PAIR_REQUIRED,
    TRADING_MODE_INVALID,
    TRADING_MODES,
    router,
)
from app.api.deps import get_current_user, get_current_user_optional
from app.db.database import get_db
from app.models.models import User

app = FastAPI()
app.include_router(router)


def _test_user():
    u = User()
    u.id = 1
    u.username = "testuser"
    u.email = "test@example.com"
    u.is_active = True
    return u


app.dependency_overrides[get_current_user] = _test_user
app.dependency_overrides[get_current_user_optional] = _test_user


def make_mock_db(existing=None):
    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = existing
    db.add = MagicMock()
    db.commit = MagicMock()
    return db


def _client(db):
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def _teardown():
    app.dependency_overrides.clear()
    app.dependency_overrides[get_current_user] = _test_user
    app.dependency_overrides[get_current_user_optional] = _test_user


# ══════════════════════════════════════════════════════════════════════════════
# 1. REST 쌍만으로 저장된다
# ══════════════════════════════════════════════════════════════════════════════

class TestRestPairSaves:
    def teardown_method(self):
        _teardown()

    def test_app_key_only_is_accepted(self):
        """HTS 아이디·비밀번호 없이 AppKey·AppSecret 만으로 저장된다."""
        db = make_mock_db()
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            resp = _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu",
                "app_key": "A" * 36,
                "app_secret": "S" * 180,
                "account_no": "12345678",
            })
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"
        db.add.assert_called_once()
        db.commit.assert_called_once()

    def test_app_key_lands_in_its_own_column(self):
        """AppKey 는 ★전용 칸★ 에 담긴다 — `login_id` 칸에 섞이지 않는다."""
        db = make_mock_db()
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            _client(db).post("/api/broker/credentials", json={
                "broker_code": "toss",
                "app_key": "KEY123",
                "app_secret": "SEC456",
            })
        cred = db.add.call_args[0][0]
        assert cred.encrypted_app_key == "enc:KEY123"
        assert cred.encrypted_app_secret == "enc:SEC456"
        # ★섞이지 않았다★ HTS 칸에는 AppKey 가 ⟪한 글자도⟫ 들어가지 않았다
        #   (들어가면 같은 칸을 HTS 아이디로 읽는 쪽과 뜻이 섞인다).
        #   이 시험의 `encrypt` 는 빈 글자도 접두를 붙이는 몫(진짜 `encrypt` 는
        #   빈 글자를 `""` 로 돌려준다) — 그래서 ⟪값이 안 섞였는가⟫ 로 센다.
        assert cred.encrypted_login_id == "enc:"
        assert cred.encrypted_password == "enc:"

    def test_default_trading_mode_is_not_real(self):
        """화면이 묻지 않은 것을 `real` 로 적지 않는다 — 안 보낸 회엔 0글자다."""
        db = make_mock_db()
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            _client(db).post("/api/broker/credentials", json={
                "broker_code": "nh", "app_key": "k", "app_secret": "s",
            })
        cred = db.add.call_args[0][0]
        assert cred.trading_mode != "real"


# ══════════════════════════════════════════════════════════════════════════════
# 2. 두 쌍 다 비면 422 — ⟪빈 계정⟫ 을 만들지 않는다
# ══════════════════════════════════════════════════════════════════════════════

class TestEmptyPairRejected:
    def teardown_method(self):
        _teardown()

    def test_both_pairs_empty_is_422(self):
        db = make_mock_db()
        resp = _client(db).post("/api/broker/credentials", json={"broker_code": "hantu"})
        assert resp.status_code == 422
        assert resp.json()["detail"] == CREDENTIAL_PAIR_REQUIRED
        db.add.assert_not_called()
        db.commit.assert_not_called()

    def test_app_key_without_secret_is_422(self):
        """한쪽만 온 회는 ⟪쌍이 아니다⟫ — 반쪽을 저장하면 연결이 안 된다."""
        db = make_mock_db()
        resp = _client(db).post("/api/broker/credentials", json={
            "broker_code": "hantu", "app_key": "k",
        })
        assert resp.status_code == 422
        db.commit.assert_not_called()

    def test_hts_pair_still_works(self):
        """종전 갈래(HTS 아이디·비밀번호)는 ★한 글자도 안 바뀐다★."""
        db = make_mock_db()
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            resp = _client(db).post("/api/broker/credentials", json={
                "broker_code": "kiwoom", "login_id": "u", "password": "p",
            })
        assert resp.status_code == 200
        cred = db.add.call_args[0][0]
        assert cred.encrypted_login_id == "enc:u"


# ══════════════════════════════════════════════════════════════════════════════
# 3. 업데이트 — 안 보낸 쌍은 지우지 않는다
# ══════════════════════════════════════════════════════════════════════════════

class TestUpdateKeepsOtherPair:
    def teardown_method(self):
        _teardown()

    def test_rest_save_does_not_wipe_hts(self):
        existing = MagicMock()
        existing.encrypted_login_id = "enc:old-id"
        existing.encrypted_password = "enc:old-pw"
        existing.account_no = "99998888"
        db = make_mock_db(existing)
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            resp = _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu", "app_key": "k", "app_secret": "s",
            })
        assert resp.status_code == 200
        assert existing.encrypted_login_id == "enc:old-id"
        assert existing.encrypted_password == "enc:old-pw"
        assert existing.encrypted_app_key == "enc:k"
        # 계좌번호도 빈 글자로 덮지 않는다.
        assert existing.account_no == "99998888"
        db.add.assert_not_called()

    def test_hts_save_does_not_wipe_app_key(self):
        existing = MagicMock()
        existing.encrypted_app_key = "enc:old-key"
        existing.encrypted_app_secret = "enc:old-sec"
        db = make_mock_db(existing)
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   side_effect=lambda v: f"enc:{v}"):
            _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu", "login_id": "u", "password": "p",
            })
        assert existing.encrypted_app_key == "enc:old-key"
        assert existing.encrypted_app_secret == "enc:old-sec"

    def test_resave_reactivates_deleted_row(self):
        """지웠던(비활성) 계정에 다시 저장하면 목록에 다시 보인다."""
        existing = MagicMock()
        existing.is_active = False
        db = make_mock_db(existing)
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu", "app_key": "k", "app_secret": "s",
            })
        assert existing.is_active is True


# ══════════════════════════════════════════════════════════════════════════════
# 4. trading_mode — 두 낱말만
# ══════════════════════════════════════════════════════════════════════════════

class TestTradingMode:
    def teardown_method(self):
        _teardown()

    def test_two_words_only(self):
        assert TRADING_MODES == ("paper", "real")

    @pytest.mark.parametrize("mode", ["paper", "real"])
    def test_known_mode_is_stored(self, mode):
        db = make_mock_db()
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            resp = _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu", "app_key": "k", "app_secret": "s",
                "trading_mode": mode,
            })
        assert resp.status_code == 200
        assert db.add.call_args[0][0].trading_mode == mode

    def test_unknown_mode_is_422(self):
        """모르는 값을 ⟪실전⟫ 으로 읽지 않는다 — 돌려보낸다."""
        db = make_mock_db()
        resp = _client(db).post("/api/broker/credentials", json={
            "broker_code": "hantu", "app_key": "k", "app_secret": "s",
            "trading_mode": "live",
        })
        assert resp.status_code == 422
        assert resp.json()["detail"] == TRADING_MODE_INVALID
        db.commit.assert_not_called()

    def test_absent_mode_does_not_touch_existing(self):
        existing = MagicMock()
        existing.trading_mode = "real"
        db = make_mock_db(existing)
        with patch("app.models.broker_credential.BrokerCredential.encrypt",
                   return_value="enc"):
            _client(db).post("/api/broker/credentials", json={
                "broker_code": "hantu", "app_key": "k", "app_secret": "s",
            })
        assert existing.trading_mode == "real"


# ══════════════════════════════════════════════════════════════════════════════
# 5. 실전 전환 준비가 ⟪채울 수 있는 조건⟫ 이 되었다
# ══════════════════════════════════════════════════════════════════════════════

class TestGoLiveColumnsNowWritable:
    def teardown_method(self):
        _teardown()

    def test_go_live_reads_the_columns_this_route_now_writes(self):
        """`go_live_service` 가 읽는 세 칸을 이 라우트가 ⟪쓴다⟫(소스로 대조한다)."""
        from pathlib import Path
        src = Path("app/services/go_live_service.py").read_text(encoding="utf-8")
        assert "encrypted_app_key" in src and "encrypted_app_secret" in src
        route = Path("app/api/routes/broker_auth.py").read_text(encoding="utf-8")
        assert "encrypted_app_key=" in route or "encrypted_app_key =" in route
        assert "encrypted_app_secret=" in route or "encrypted_app_secret =" in route
