"""코인 잔고 — 폰이 거래소를 말하지 않을 때 **실제로 연결된 거래소**를 읽는다 (§178).

배경(실측 2026-09-10):
  폰 코인 홈은 `GET /api/crypto/balance` 를 **쿼리 없이** 부른다
  (`alpha-mobile/app/(tabs)/crypto-home.tsx:124` — `exchange` 0건).
  그런데 라우트 기본값이 `Query("upbit")` 로 박혀 있어, 서버는 언제나 업비트
  자격증명만 찾았다. 키 저장은 세 곳 전부를 받는데도
  (`save_exchange_key`: upbit · bithumb · coinone) — 그래서 빗썸이나 코인원 키만
  연결한 고객은 폰에서 **실잔고를 한 번도 못 봤고**, 화면은 「업비트 API 키가
  연결되어 있지 않아…」라며 **하지 않아도 될 등록**을 시켰다.

여기서 고정하는 계약:
  · 호출자가 거래소를 말하면 그대로 읽는다 (종전 동작 보존)
  · 안 말했는데 업비트가 연결돼 있으면 업비트 (종전 동작 보존)
  · 안 말했고 연결된 것이 하나뿐이면 그것을 읽는다
  · 고를 수 없으면(0건 · 업비트 없이 여럿) 지어내지 않고 `upbit` 로 둔다
  · 응답은 **어느 거래소에서 읽었는지** 말한다 (`Balance.exchange`)
  · 다른 거래소가 연결돼 있으면 빈 상태 사유가 그 사실을 말한다
"""

import pytest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.api.routes.crypto import _resolve_balance_exchange


# ── 어느 계좌를 읽을지 정하는 규칙 (순수 함수) ────────────────────────────────

class Test거래소를_고르는_규칙:

    def test_말했으면_그대로_읽는다(self):
        assert _resolve_balance_exchange("bithumb", ["upbit"]) == "bithumb"

    def test_말했으면_연결이_0건이어도_그대로다(self):
        assert _resolve_balance_exchange("coinone", []) == "coinone"

    def test_안_말했고_업비트가_있으면_업비트다(self):
        """종전 동작 보존 — 업비트 고객의 화면은 조금도 달라지지 않는다."""
        assert _resolve_balance_exchange(None, ["bithumb", "upbit"]) == "upbit"

    def test_안_말했고_연결이_하나뿐이면_그것을_읽는다(self):
        assert _resolve_balance_exchange(None, ["bithumb"]) == "bithumb"
        assert _resolve_balance_exchange(None, ["coinone"]) == "coinone"

    def test_연결이_0건이면_업비트로_둔다(self):
        assert _resolve_balance_exchange(None, []) == "upbit"

    def test_업비트_없이_여럿이면_고르지_않는다(self):
        """★지어내지 않는다★ 어느 계좌를 뜻하는지 서버가 알 수 없다(§178)."""
        assert _resolve_balance_exchange(None, ["bithumb", "coinone"]) == "upbit"

    def test_빈_문자열은_말하지_않은_것으로_본다(self):
        assert _resolve_balance_exchange("", ["bithumb"]) == "bithumb"


# ── 라우트가 그 규칙을 실제로 쓰는가 ─────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        return {"Authorization": f"Bearer {resp.json().get('access_token', '')}"}
    return {"Authorization": "Bearer test_token"}


def _mock_adapter():
    class _Bal:
        currency = "KRW"
        balance = 1_000_000.0
        locked = 0.0
        avg_buy_price = 0.0

    adapter = AsyncMock()
    adapter.get_balance = AsyncMock(return_value=[_Bal()])
    return adapter


def _get(client, headers, url="/api/crypto/balance"):
    resp = client.get(url, headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


class Test라우트가_연결된_거래소를_읽는다:

    def test_빗썸만_연결한_고객은_빗썸_잔고를_받는다(self, client, auth_headers):
        """★이 회차가 없애는 실패★ 종전에는 언제나 업비트를 찾아 빈 상태였다."""
        seen = {}

        def _cred(db, user_id, exchange):
            seen["exchange"] = exchange
            class _C:
                access_key_enc = "x"
                secret_key_enc = "y"
            return _C()

        with patch("app.api.routes.crypto._linked_exchanges", return_value=["bithumb"]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", side_effect=_cred), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=_mock_adapter()):
            data = _get(client, auth_headers)

        assert seen["exchange"] == "bithumb", "빗썸 자격증명을 찾지 않았다"
        assert data["linked"] is True
        assert data["exchange"] == "bithumb", "어느 계좌인지 말하지 않는다(§178)"
        assert data["total_krw"] == 1_000_000.0

    def test_업비트_고객의_동작은_그대로다(self, client, auth_headers):
        seen = {}

        def _cred(db, user_id, exchange):
            seen["exchange"] = exchange
            class _C:
                access_key_enc = "x"
                secret_key_enc = "y"
            return _C()

        with patch("app.api.routes.crypto._linked_exchanges", return_value=["upbit", "bithumb"]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", side_effect=_cred), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=_mock_adapter()):
            data = _get(client, auth_headers)

        assert seen["exchange"] == "upbit"
        assert data["exchange"] == "upbit"

    def test_말한_거래소가_이긴다(self, client, auth_headers):
        seen = {}

        def _cred(db, user_id, exchange):
            seen["exchange"] = exchange
            return None

        with patch("app.api.routes.crypto._linked_exchanges", return_value=["bithumb"]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", side_effect=_cred):
            data = _get(client, auth_headers, "/api/crypto/balance?exchange=coinone")

        assert seen["exchange"] == "coinone"
        assert data["exchange"] == "coinone"


class Test빈_상태가_이미_연결된_거래소를_말한다:

    def test_다른_거래소가_연결돼_있으면_그것을_말한다(self, client, auth_headers):
        """★하지 않아도 될 일을 시키지 않는다★ 이미 연결해 둔 고객에게
        '등록하면 표시됩니다' 만 말하면 틀린 안내가 된다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=["bithumb", "coinone"]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers)

        assert data["linked"] is False
        assert "빗썸" in data["reason"] and "코인원" in data["reason"], data["reason"]
        assert data["exchange"] == "upbit"

    def test_연결이_0건이면_종전_문구_그대로다(self, client, auth_headers):
        """없는 연결을 말하지 않는다 — 그 회차의 할 일은 여전히 '등록' 이다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=[]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers)

        assert data["linked"] is False
        assert "등록" in data["reason"] and "연결" in data["reason"], data["reason"]
        assert "빗썸" not in data["reason"] and "코인원" not in data["reason"], data["reason"]

    def test_빈_상태도_어느_거래소였는지_말한다(self, client, auth_headers):
        with patch("app.api.routes.crypto._linked_exchanges", return_value=[]), \
             patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers, "/api/crypto/balance?exchange=coinone")
        assert data["exchange"] == "coinone"


# ── 화면이 «고를 칸» 을 세울 수 있는가 (조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ) ─────────────────────
#
# 사유 문구는 이미 「지금 연결된 거래소는 빗썸 · 코인원 입니다」라고 말했다.
# 그건 **글자**일 뿐, 폰이 그 글자를 되파싱해 버튼을 세울 수는 없다(사람 말은 바뀐다).
# 라우트는 `?exchange=` 를 이미 받으므로, 화면에 없던 것은 «목록» 하나뿐이었다.

class Test연결해_둔_거래소_목록을_함께_낸다:

    def test_빈_상태에도_목록을_낸다(self, client, auth_headers):
        """★이 조각이 없애는 실패★ 업비트 없이 빗썸·코인원을 «둘 다» 연결한 고객은
        서버가 (옳게) 고르지 않아 영영 「업비트 API 키가 없다」만 봤다 —
        폰에 옮겨 갈 칸이 0건이었기 때문이다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=["bithumb", "coinone"]),              patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers)

        assert data["linked"] is False
        assert data["linked_exchanges"] == ["bithumb", "coinone"], data
        assert data["exchange"] == "upbit"

    def test_연결이_0건이면_빈_목록이다(self, client, auth_headers):
        """없는 거래소를 만들지 않는다 — 화면은 아무 칸도 세우지 않는다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=[]),              patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers)

        assert data["linked_exchanges"] == []

    def test_정상_조회에도_같은_목록을_낸다(self, client, auth_headers):
        """★한 방향 문이 되지 않게★ 빗썸으로 옮겨 간 뒤에도 코인원으로 되돌아갈
        칸이 남아야 한다. 성공 회차에 목록을 빼면 그 길이 사라진다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=["bithumb", "coinone"]),              patch("app.api.routes.crypto._get_user_exchange_cred", return_value=type(
                 "_C", (), {"access_key_enc": "x", "secret_key_enc": "y"})()),              patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"),              patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=_mock_adapter()):
            data = _get(client, auth_headers, "/api/crypto/balance?exchange=bithumb")

        assert data["linked"] is True
        assert data["exchange"] == "bithumb"
        assert data["linked_exchanges"] == ["bithumb", "coinone"], data

    def test_등록_순서를_바꾸지_않는다(self, client, auth_headers):
        """정렬하지 않는다 — 고객이 등록한 순서 그대로가 화면의 칸 순서다."""
        with patch("app.api.routes.crypto._linked_exchanges", return_value=["coinone", "bithumb"]),              patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _get(client, auth_headers)

        assert data["linked_exchanges"] == ["coinone", "bithumb"]
