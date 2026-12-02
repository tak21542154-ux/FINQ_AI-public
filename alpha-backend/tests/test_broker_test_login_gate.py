"""`POST /api/broker/test` — 거래소로 나가는 갈래만 로그인을 본다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᶜ).

★무엇을 못질하나★
  ⑴ 로그인하지 않은 회는 **거래소에 한 번도 안 나간다**(`_probe_coin_account` 호출 0건).
  ⑵ 그런데도 **거절하지 않는다** — 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ 이전과 같은 「형식까지만」이다.
  ⑶ 로그인한 회는 종전 그대로 거래소에 물어본다.
  ⑷ 코인이 아닌 갈래(주식·키움 bridge)는 **한 글자도 안 바뀐다** — 그쪽은 바깥으로
     나가지 않으므로 로그인 전 고객을 막을 이유가 없다.
"""
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import get_current_user_optional
from app.api.routes import broker_auth
from app.api.routes.broker_auth import (
    LOGIN_REQUIRED_FOR_PROBE_MESSAGE,
    PROBE_OK,
    VERIFIED_ACCOUNT,
    VERIFIED_FORMAT,
    VERIFIED_NONE,
    router,
)
from app.models.models import User

_KEY = "a" * 24
_SECRET = "b" * 24


def _user():
    u = User()
    u.id = 7
    u.email = "probe@example.com"
    return u


def _client(*, logged_in: bool) -> TestClient:
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user_optional] = (
        _user if logged_in else (lambda: None)
    )
    return TestClient(app)


def _post(client: TestClient, broker_code: str, **kw):
    return client.post("/api/broker/test", json={
        "broker_code": broker_code, "api_key": _KEY, "api_secret": _SECRET, **kw})


class TestLoggedOutNeverReachesTheExchange:
    def test_probe_is_not_called(self):
        with patch.object(broker_auth, "_probe_coin_account",
                          new=AsyncMock(return_value=(PROBE_OK, ""))) as probe:
            resp = _post(_client(logged_in=False), "upbit")
        assert resp.status_code == 200
        assert probe.await_count == 0

    def test_says_format_only_and_why(self):
        with patch.object(broker_auth, "_probe_coin_account",
                          new=AsyncMock(return_value=(PROBE_OK, ""))):
            body = _post(_client(logged_in=False), "upbit").json()
        assert body["verified"] == VERIFIED_FORMAT
        assert body["message"] == LOGIN_REQUIRED_FOR_PROBE_MESSAGE

    def test_customer_is_not_blocked(self):
        """★거절이 아니다★ 401 로 끊으면 화면은 「백엔드 응답 오류 (401)」만 적는다."""
        with patch.object(broker_auth, "_probe_coin_account",
                          new=AsyncMock(return_value=(PROBE_OK, ""))):
            resp = _post(_client(logged_in=False), "upbit")
        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    def test_does_not_claim_the_key_is_wrong(self):
        """§178 — 안 물어본 것을 「거래소가 거부했다」로 적지 않는다."""
        with patch.object(broker_auth, "_probe_coin_account",
                          new=AsyncMock(return_value=(PROBE_OK, ""))):
            msg = _post(_client(logged_in=False), "upbit").json()["message"]
        assert "거부" not in msg
        assert "확인되었" not in msg


class TestLoggedInStillAsksTheExchange:
    def test_probe_is_called_once(self):
        probe = AsyncMock(return_value=(PROBE_OK, ""))
        with patch.object(broker_auth, "_probe_coin_account", new=probe):
            body = _post(_client(logged_in=True), "upbit").json()
        assert probe.await_count == 1
        assert body["verified"] == VERIFIED_ACCOUNT

    def test_the_key_is_handed_to_the_probe_unchanged(self):
        probe = AsyncMock(return_value=(PROBE_OK, ""))
        with patch.object(broker_auth, "_probe_coin_account", new=probe):
            _post(_client(logged_in=True), "upbit")
        assert probe.await_args.args[2] == _KEY
        assert probe.await_args.args[3] == _SECRET


class TestBranchesThatNeverLeaveTheServerAreUnchanged:
    """주식·형식 검증 갈래는 바깥으로 안 나간다 — 로그인 전 고객을 막지 않는다."""

    @pytest.mark.parametrize("logged_in", [False, True])
    def test_stock_still_answers_format_only(self, logged_in):
        body = _post(_client(logged_in=logged_in), "hantu").json()
        assert body["ok"] is True
        assert body["verified"] == VERIFIED_FORMAT
        # 종전 문장 그대로다 — 로그인 이야기를 꺼내지 않는다.
        assert body["message"] != LOGIN_REQUIRED_FOR_PROBE_MESSAGE

    @pytest.mark.parametrize("logged_in", [False, True])
    def test_short_key_still_rejected_before_anything_else(self, logged_in):
        body = _post(_client(logged_in=logged_in), "upbit", api_key="short").json()
        assert body["ok"] is False
        assert body["verified"] == VERIFIED_NONE

    @pytest.mark.parametrize("logged_in", [False, True])
    def test_kiwoom_bridge_branch_is_untouched(self, logged_in):
        # bridge 가 없는 PC 에서도 갈래가 갈리는 것만 본다(로그인과 무관해야 한다).
        body = _post(_client(logged_in=logged_in), "kiwoom").json()
        assert body["broker"] == "kiwoom"
        assert body["message"] != LOGIN_REQUIRED_FOR_PROBE_MESSAGE
