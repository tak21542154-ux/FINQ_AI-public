"""GET /api/broker/credentials 가 ⟪이 계정에 API 키가 들어 있는가⟫ 를 말한다는 계약.

★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
  ⑴ 종전 응답의 칸은 여섯이었다 — `id`·`broker_code`·`broker_name`·`account_no`·
    `auto_login`·`last_login_at`. ⟪API 키가 저장돼 있는가⟫ 를 말하는 칸이 ★0개★ 다.
  ⑵ 그래서 「증권사 자동로그인」 목록(`BrokerLoginModal`)은 ⟪HTS 아이디만 저장된
    계정⟫ 과 ⟪API 키가 저장된 계정⟫ 을 ★같은 모양으로★ 그렸다.
  ⑶ 그 차이가 고객을 막고 있었다 — `go_live_service` 가 ⟪실전 전환 준비⟫ 의 조건으로
    읽는 것은 `encrypted_app_key`·`encrypted_app_secret` 쪽이다(`:143`).

이 파일이 ⟪잠그는 것⟫ ::
  - 두 참거짓(`has_api_key`·`has_hts_login`)이 응답에 선다
  - ★값·앞자리가 0글자다★ 암호문·평문이 어느 칸에도 실리지 않는다(보안 원칙)
  - 한쪽만 찬 행(`app_key` 만 · `app_secret` 만)은 `has_api_key == False` 다 —
    `go_live_service` 가 ⟪둘 다⟫ 를 보기 때문이다
  - 종전 여섯 칸은 하나도 사라지지 않는다
"""

import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from fastapi import FastAPI

from app.api.routes.broker_auth import router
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


def _cred(**kw):
    """목록이 그리는 한 행. 칸 이름은 `BrokerCredential` 의 `Column` 그대로다."""
    c = MagicMock()
    c.id = kw.get("id", 7)
    c.broker_code = kw.get("broker_code", "hantu")
    c.account_no = kw.get("account_no", "12345678-01")
    c.auto_login = kw.get("auto_login", False)
    c.last_login_at = None
    c.encrypted_app_key = kw.get("encrypted_app_key", None)
    c.encrypted_app_secret = kw.get("encrypted_app_secret", None)
    c.encrypted_login_id = kw.get("encrypted_login_id", None)
    return c


def _client(rows):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = rows
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def _teardown():
    app.dependency_overrides.clear()
    app.dependency_overrides[get_current_user] = _test_user
    app.dependency_overrides[get_current_user_optional] = _test_user


@pytest.fixture(autouse=True)
def _clean():
    yield
    _teardown()


def _rows(res):
    assert res.status_code == 200, res.text
    return res.json()["credentials"]


# ── 두 칸이 선다 ────────────────────────────────────────────────────────────
def test_api_key_both_filled_is_true():
    rows = _rows(_client([_cred(encrypted_app_key="ct-k", encrypted_app_secret="ct-s")]).get("/api/broker/credentials"))
    assert rows[0]["has_api_key"] is True


def test_hts_only_row_says_has_api_key_false():
    rows = _rows(_client([_cred(encrypted_login_id="ct-id")]).get("/api/broker/credentials"))
    assert rows[0]["has_api_key"] is False
    assert rows[0]["has_hts_login"] is True


def test_rest_only_row_says_has_hts_login_false():
    rows = _rows(_client([_cred(encrypted_app_key="ct-k", encrypted_app_secret="ct-s")]).get("/api/broker/credentials"))
    assert rows[0]["has_hts_login"] is False


def test_empty_row_says_both_false():
    rows = _rows(_client([_cred()]).get("/api/broker/credentials"))
    assert rows[0]["has_api_key"] is False
    assert rows[0]["has_hts_login"] is False


# ── ★한쪽만 찬 행은 참이 아니다★ `go_live_service` 가 ⟪둘 다⟫ 를 본다 ──────
@pytest.mark.parametrize("kw", [
    {"encrypted_app_key": "ct-k"},
    {"encrypted_app_secret": "ct-s"},
])
def test_half_filled_api_key_is_false(kw):
    rows = _rows(_client([_cred(**kw)]).get("/api/broker/credentials"))
    assert rows[0]["has_api_key"] is False


def test_empty_string_is_not_present():
    """빈 글자를 암호화해 둔 옛 행도 ⟪없다⟫ 다 — `bool("")` 는 거짓이다."""
    rows = _rows(_client([_cred(encrypted_app_key="", encrypted_app_secret="", encrypted_login_id="")]).get("/api/broker/credentials"))
    assert rows[0]["has_api_key"] is False
    assert rows[0]["has_hts_login"] is False


# ── ★보안 — 값·앞자리가 0글자다★ ──────────────────────────────────────────
def test_response_carries_no_secret_material():
    secret_values = ("ct-appkey-AAAA", "ct-appsecret-BBBB", "ct-loginid-CCCC")
    res = _client([_cred(
        encrypted_app_key=secret_values[0],
        encrypted_app_secret=secret_values[1],
        encrypted_login_id=secret_values[2],
    )]).get("/api/broker/credentials")
    body = res.text
    for v in secret_values:
        assert v not in body
        # 앞자리(마스킹된 미리보기)도 0글자다
        assert v[:4] not in body
    row = res.json()["credentials"][0]
    for banned in ("encrypted_app_key", "encrypted_app_secret", "encrypted_login_id",
                   "app_key", "app_secret", "login_id", "password"):
        assert banned not in row


def test_response_keys_are_exactly_eight():
    """칸을 더했지만 ⟪새 칸 둘⟫ 뿐이다 — 값이 흘러나갈 칸이 더 생기지 않았다."""
    rows = _rows(_client([_cred()]).get("/api/broker/credentials"))
    assert set(rows[0]) == {
        "id", "broker_code", "broker_name", "account_no",
        "auto_login", "last_login_at", "has_api_key", "has_hts_login",
    }


# ── 종전 여섯 칸은 그대로다 ────────────────────────────────────────────────
def test_existing_six_fields_survive():
    rows = _rows(_client([_cred(id=42, broker_code="hantu", account_no="55-66", auto_login=True)]).get("/api/broker/credentials"))
    r = rows[0]
    assert r["id"] == 42
    assert r["broker_code"] == "hantu"
    assert r["broker_name"] == "한국투자증권"
    assert r["account_no"] == "55-66"
    assert r["auto_login"] is True
    assert r["last_login_at"] is None


def test_unknown_broker_code_still_falls_back_to_code():
    rows = _rows(_client([_cred(broker_code="not-a-broker")]).get("/api/broker/credentials"))
    assert rows[0]["broker_name"] == "not-a-broker"


def test_empty_list_is_empty_list():
    assert _rows(_client([]).get("/api/broker/credentials")) == []


def test_many_rows_each_get_own_verdict():
    rows = _rows(_client([
        _cred(id=1, encrypted_app_key="k", encrypted_app_secret="s"),
        _cred(id=2, encrypted_login_id="i"),
    ]).get("/api/broker/credentials"))
    assert [(r["id"], r["has_api_key"], r["has_hts_login"]) for r in rows] == [
        (1, True, False), (2, False, True),
    ]


# ── 인증 ──────────────────────────────────────────────────────────────────
def test_route_still_requires_login():
    """토큰 없이 닿을 수 있는 길이 0개다 — 이 칸들은 ⟪내 계정⟫ 의 사실이다."""
    bare = FastAPI()
    bare.include_router(router)
    bare.dependency_overrides[get_db] = lambda: MagicMock()
    res = TestClient(bare).get("/api/broker/credentials")
    assert res.status_code in (401, 403)
