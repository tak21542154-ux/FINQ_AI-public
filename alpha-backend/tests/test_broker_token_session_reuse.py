"""증권사 OAuth 어댑터가 ⟪세션을 다시 쓸 수 있다⟫ 고 말하는가 — DB금융투자·LS(이베스트)·키움.

★무엇이 문제였나★ `DBBroker`·`EbestBroker`·`KiwoomBroker` 는 `self.connected` 를 한 번도 세우지
않아 `BrokerAdapter.is_connected` 의 `getattr(self, "connected", False)` 가
★영원히 False★ 였다. `broker_registry.get_or_connect` 는 그 False 를 「연결 끊김」
으로 읽어 ★점검마다★ 세션을 버리고 어댑터를 새로 만들어 ★토큰을 다시 발급★ 했다
(엔진은 전략 점검마다 `get_adapter_async` → `get_or_connect` 를 부른다).

이 시험이 세는 것 ::
  ⑴ 발급 응답이 `expires_in` 을 말해 준 회는 `is_connected()` 가 True 다
     → 레지스트리가 같은 세션을 다시 쓴다(토큰 발급 1회).
  ⑵ 말해 주지 않은 회는 ★종전과 같다★(False · 매번 재발급) — 만료를 지어내지 않는다.
  ⑶ `access_token` 이 0글자인 200 은 「연결 성공」 이 아니다(DB).
  ⑷ `disconnect()` 뒤에는 「연결됨」 이라 말하지 않는다.
  ⑸ ★키움(2026-10-04)★ 은 토큰 칸 이름이 `token` 이다(`access_token` 아님) —
     위 두 어댑터와 같은 구멍인데 `a0bcffd53` 회차의 셈에서 빠져 있었다.
"""
import time
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.adapters.db_broker import DBBroker
from app.adapters.ebest_broker import EbestBroker
from app.adapters.kiwoom_broker import KiwoomBroker
from app.adapters.oauth_token_life import token_expiry_from


def _token_resp(body: dict, status: int = 200):
    r = MagicMock()
    r.status_code = status
    r.json.return_value = body
    return r


def _mk(cls, body: dict, status: int = 200):
    b = cls(is_mock=False)
    b.client = AsyncMock()
    b.client.post = AsyncMock(return_value=_token_resp(body, status))
    return b


# ── 한 벌(순수): token_expiry_from ───────────────────────────────────────────

class TestTokenExpiryFrom:
    def test_reads_expires_in_seconds(self):
        assert token_expiry_from({"expires_in": 86400}, 1000.0) == 1000.0 + 86400

    def test_reads_string_seconds(self):
        # KIS 계열은 숫자를 문자로 싣는 회가 있다.
        assert token_expiry_from({"expires_in": "3600"}, 10.0) == 3610.0

    def test_missing_is_unknown(self):
        assert token_expiry_from({"access_token": "t"}, 1000.0) == 0.0

    def test_zero_and_negative_are_unknown(self):
        assert token_expiry_from({"expires_in": 0}, 1000.0) == 0.0
        assert token_expiry_from({"expires_in": -5}, 1000.0) == 0.0

    def test_bool_is_not_one_second(self):
        # bool 은 int 의 서브클래스다 — True 를 1초로 읽으면 안 된다.
        assert token_expiry_from({"expires_in": True}, 1000.0) == 0.0

    def test_garbage_is_unknown(self):
        assert token_expiry_from({"expires_in": "하루"}, 1000.0) == 0.0
        assert token_expiry_from({"expires_in": None}, 1000.0) == 0.0

    def test_non_dict_is_unknown(self):
        assert token_expiry_from(None, 1000.0) == 0.0
        assert token_expiry_from([{"expires_in": 60}], 1000.0) == 0.0

    def test_does_not_invent_a_default(self):
        # ★24시간 같은 기본값을 꽂지 않는다★ — 수명이 짧은 증권사에서
        #   죽은 토큰을 오래 들고 있게 된다(§178).
        assert token_expiry_from({}, 0.0) == 0.0


# ── 어댑터 배선 ──────────────────────────────────────────────────────────────

@pytest.mark.parametrize("cls", [DBBroker, EbestBroker])
class TestConnectedWhenBrokerToldUsLifetime:
    @pytest.mark.asyncio
    async def test_connected_true_with_expires_in(self, cls):
        b = _mk(cls, {"access_token": "tok", "expires_in": 86400})
        assert await b.connect("key-0123456789", "secret", "1234567801") is True
        assert b.is_connected() is True

    @pytest.mark.asyncio
    async def test_expiry_is_stored_as_epoch(self, cls):
        before = time.time()
        b = _mk(cls, {"access_token": "tok", "expires_in": 600})
        await b.connect("key-0123456789", "secret", "1234567801")
        assert before + 600 <= b.token_expires_at <= time.time() + 600

    @pytest.mark.asyncio
    async def test_unknown_lifetime_behaves_as_before(self, cls):
        # ⟪모른다⟫ → 종전과 같이 「연결 아님」 → 레지스트리가 다시 발급한다.
        b = _mk(cls, {"access_token": "tok"})
        assert await b.connect("key-0123456789", "secret", "1234567801") is True
        assert b.token_expires_at == 0.0
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_expired_token_is_not_connected(self, cls):
        b = _mk(cls, {"access_token": "tok", "expires_in": 60})
        await b.connect("key-0123456789", "secret", "1234567801")
        b.token_expires_at = time.time() - 1
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_rejected_token_is_not_connected(self, cls):
        b = _mk(cls, {"error": "unauthorized"}, status=401)
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_empty_access_token_is_not_success(self, cls):
        # ★DB 는 종전에 이 회를 「연결 성공」 이라 말했다★ (200 만 보고 True)
        b = _mk(cls, {"access_token": "", "expires_in": 86400})
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_non_dict_body_is_not_success(self, cls):
        b = _mk(cls, ["not", "a", "dict"])
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_disconnect_stops_saying_connected(self, cls):
        b = _mk(cls, {"access_token": "tok", "expires_in": 86400})
        await b.connect("key-0123456789", "secret", "1234567801")
        assert b.is_connected() is True
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_awaited_once()
        assert b.is_connected() is False
        assert b.token == ""


# ── 레지스트리가 실제로 세션을 다시 쓰는가(이게 고객이 겪던 자리다) ─────────

@pytest.mark.parametrize(("cls", "broker_type"), [(DBBroker, "db"), (EbestBroker, "ebest")])
class TestRegistryReusesSession:
    """★`BrokerRegistry` 는 싱글턴이다(`__new__` 가 `_instance` 를 돌려준다)★
    그래서 시험마다 ⟪다른 계좌번호⟫ 를 쓴다 — 앞 시험이 남긴 세션을 집으면
    이 시험이 세려는 것(어댑터를 몇 번 만들었나)을 못 센다.
    """

    @pytest.mark.asyncio
    async def test_second_call_reuses_and_issues_token_once(self, cls, broker_type, monkeypatch):
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = _mk(cls, {"access_token": "tok", "expires_in": 86400})
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)

        acct = f"reuse-{broker_type}"
        a1 = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)
        a2 = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert a1 is a2, "같은 세션을 다시 써야 한다"
        assert len(made) == 1, "어댑터를 두 번 만들면 토큰도 두 번 발급된다"
        a1.client.post.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_sync_lookup_finds_the_live_session(self, cls, broker_type, monkeypatch):
        # 종전엔 `is_connected()` 가 False 라 캐시된 연결을 ★0건★ 찾았다.
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        monkeypatch.setattr(
            registry, "create_adapter",
            lambda bt, is_mock=False: _mk(cls, {"access_token": "tok", "expires_in": 86400}),
        )
        acct = f"synclookup-{broker_type}"
        await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)
        assert registry.get_adapter(1, broker_type, acct) is not None

    @pytest.mark.asyncio
    async def test_unknown_lifetime_reissues_token_on_the_same_object(self, cls, broker_type, monkeypatch):
        """⟪모른다⟫ 인 증권사도 ★토큰은 다시 발급★ 하지만 ★객체는 같다★.

        ★종전엔 `len(made) == 2` 였다(어댑터를 새로 만들었다)★ 그래서 화면이 들고
        있는 옛 어댑터는 ⟪죽은 토큰⟫ 을 그대로 쥔 채 남았다 — 아래
        `TestScreenHeldAdapterIsRevived` 가 그 결과를 센다.
        """
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = _mk(cls, {"access_token": "tok"})
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)
        acct = f"unknownlife-{broker_type}"
        a1 = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)
        a2 = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert len(made) == 1, "어댑터를 새로 만들면 화면이 든 옛 객체가 죽은 채 남는다"
        assert a1 is a2
        assert a1.client.post.await_count == 2, "토큰은 ⟪모른다⟫ 이므로 그대로 다시 발급한다"


# ── 키움 — 같은 구멍 · 토큰 칸 이름만 다르다(`token`) ────────────────────────

def _mk_kiwoom(body: dict, status: int = 200):
    """키움 발급 응답은 `token` 칸이다 — `_mk` 의 `access_token` 과 이름이 다르다."""
    b = KiwoomBroker(is_mock=False)
    b.client = AsyncMock()
    b.client.post = AsyncMock(return_value=_token_resp(body, status))
    return b


class TestKiwoomConnectedWhenBrokerToldUsLifetime:
    @pytest.mark.asyncio
    async def test_connected_true_with_expires_in(self):
        b = _mk_kiwoom({"token": "tok", "expires_in": 86400})
        assert await b.connect("key-0123456789", "secret", "1234567801") is True
        assert b.is_connected() is True

    @pytest.mark.asyncio
    async def test_expiry_is_stored_as_epoch(self):
        before = time.time()
        b = _mk_kiwoom({"token": "tok", "expires_in": 600})
        await b.connect("key-0123456789", "secret", "1234567801")
        assert before + 600 <= b.token_expires_at <= time.time() + 600

    @pytest.mark.asyncio
    async def test_unknown_lifetime_behaves_as_before(self):
        # ⟪모른다⟫ → 종전과 같이 「연결 아님」 → 레지스트리가 다시 발급한다.
        #   ★키움이 `expires_in` 을 싣는지는 실응답으로 못 봤다(§178)★ — 안 싣는
        #   꼴이면 이 갈래를 타고 동작이 0글자 안 바뀐다.
        b = _mk_kiwoom({"token": "tok"})
        assert await b.connect("key-0123456789", "secret", "1234567801") is True
        assert b.token_expires_at == 0.0
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_expired_token_is_not_connected(self):
        b = _mk_kiwoom({"token": "tok", "expires_in": 60})
        await b.connect("key-0123456789", "secret", "1234567801")
        b.token_expires_at = time.time() - 1
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_rejected_token_is_not_connected(self):
        b = _mk_kiwoom({"error": "unauthorized"}, status=401)
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_empty_token_is_not_success(self):
        b = _mk_kiwoom({"token": "", "expires_in": 86400})
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_non_dict_body_is_not_success(self):
        # 종전엔 `res.json().get(...)` 가 AttributeError 로 터졌다.
        b = _mk_kiwoom(["not", "a", "dict"])
        assert await b.connect("key-0123456789", "secret", "1234567801") is False
        assert b.is_connected() is False

    @pytest.mark.asyncio
    async def test_disconnect_stops_saying_connected(self):
        b = _mk_kiwoom({"token": "tok", "expires_in": 86400})
        await b.connect("key-0123456789", "secret", "1234567801")
        assert b.is_connected() is True
        b.client.aclose = AsyncMock()
        await b.disconnect()
        b.client.aclose.assert_awaited_once()
        assert b.is_connected() is False
        assert b.token == ""

    @pytest.mark.asyncio
    async def test_mock_mode_is_unchanged(self):
        # 모의는 토큰을 0개 받는다 — 종전과 같이 「연결 아님」 이다(§178).
        b = KiwoomBroker(is_mock=True)
        b.client = AsyncMock()
        assert await b.connect("key-0123456789", "secret", "1234567801") is True
        assert b.token == ""
        assert b.is_connected() is False
        b.client.post.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_sent_request_is_unchanged(self):
        # ★보내는 요청은 0글자 바뀐다★ 주소·바디 그대로 — 응답에서 한 칸을 더 읽을 뿐이다.
        b = _mk_kiwoom({"token": "tok", "expires_in": 86400})
        await b.connect("key-0123456789", "secret", "1234567801")
        args, kwargs = b.client.post.await_args
        assert args[0].endswith("/oauth2/token")
        assert kwargs["data"] == {
            "grant_type": "client_credentials",
            "appkey": "key-0123456789",
            "secretkey": "secret",
        }


class TestKiwoomRegistryReusesSession:
    """★이게 고객이 겪던 자리다★ `BrokerRegistry` 는 싱글턴이라 계좌번호를 달리 쓴다."""

    @pytest.mark.asyncio
    async def test_second_call_reuses_and_issues_token_once(self, monkeypatch):
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = _mk_kiwoom({"token": "tok", "expires_in": 86400})
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)

        acct = "reuse-kiwoom"
        a1 = await registry.get_or_connect(1, "kiwoom", "key-0123456789", "secret", acct)
        a2 = await registry.get_or_connect(1, "kiwoom", "key-0123456789", "secret", acct)

        assert a1 is a2, "같은 세션을 다시 써야 한다"
        assert len(made) == 1, "어댑터를 두 번 만들면 토큰도 두 번 발급된다"
        a1.client.post.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_sync_lookup_finds_the_live_session(self, monkeypatch):
        # 종전엔 `is_connected()` 가 False 라 캐시된 연결을 ★0건★ 찾았다.
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        monkeypatch.setattr(
            registry, "create_adapter",
            lambda bt, is_mock=False: _mk_kiwoom({"token": "tok", "expires_in": 86400}),
        )
        acct = "synclookup-kiwoom"
        await registry.get_or_connect(1, "kiwoom", "key-0123456789", "secret", acct)
        assert registry.get_adapter(1, "kiwoom", acct) is not None

    @pytest.mark.asyncio
    async def test_unknown_lifetime_reissues_token_on_the_same_object(self, monkeypatch):
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = _mk_kiwoom({"token": "tok"})
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)
        acct = "unknownlife-kiwoom"
        a1 = await registry.get_or_connect(1, "kiwoom", "key-0123456789", "secret", acct)
        a2 = await registry.get_or_connect(1, "kiwoom", "key-0123456789", "secret", acct)

        assert len(made) == 1
        assert a1 is a2
        assert a1.client.post.await_count == 2


# ── 화면이 들고 있는 어댑터도 같이 살아나는가 ────────────────────────────────

@pytest.mark.parametrize(
    ("cls", "broker_type"),
    [(DBBroker, "db"), (EbestBroker, "ebest"), (KiwoomBroker, "kiwoom")],
)
class TestScreenHeldAdapterIsRevived:
    """★고객 화면은 인스턴스가 start 때 받은 ⟪그 어댑터 객체⟫ 를 끝까지 들고 있다★

    `instance_manager._init_broker` 가 `self.broker` 를 ★단 한 번★ 채우고
    (`self.broker = await UnifiedRegistry.get_adapter_async(...)`),
    `routes/account.py:548`(보유종목)·`routes/instances.py:1456·1751`·
    `routes/transfers.py:74` 가 전부 그 `rt.broker` 를 그대로 부른다.

    종전에 `get_or_connect` 는 토큰이 만료된 어댑터를 ★버리고 새로 만들었다★ —
    엔진은 새 어댑터를 받지만 ★화면이 든 옛 객체는 죽은 토큰을 쥔 채 남았다★.
    `db`·`ebest`(LS)·`kiwoom` 은 메서드마다 토큰을 되살리는 `ensure_token()` 이
    ★없어서(`grep ensure_token` → 0건)★ 그 객체로는 그 뒤 모든 조회가 떨어졌고,
    고객의 「보유종목」·「잔고」 화면이 인스턴스를 다시 켤 때까지 ⟪못 물었다⟫ 로
    비었다. (한투(KIS)는 `ensure_token()` 이 있어 이 구멍에 안 걸린다.)
    """

    def _token_body(self, cls, expires_in=None):
        # 키움은 토큰 칸 이름이 `token` 이다 — 형제 둘은 `access_token`.
        key = "token" if cls is KiwoomBroker else "access_token"
        body = {key: "tok"}
        if expires_in is not None:
            body["expires_in"] = expires_in
        return body

    def _mk_one(self, cls, expires_in=None):
        b = cls(is_mock=False)
        b.client = AsyncMock()
        b.client.post = AsyncMock(return_value=_token_resp(self._token_body(cls, expires_in)))
        return b

    @pytest.mark.asyncio
    async def test_expired_token_is_refreshed_on_the_held_object(self, cls, broker_type, monkeypatch):
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = self._mk_one(cls, expires_in=86400)
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)
        acct = f"revive-{broker_type}"
        held = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        # 증권사 토큰이 만료됐다 — 화면은 아직 이 객체를 들고 있다.
        held.token_expires_at = time.time() - 1
        assert held.is_connected() is False

        again = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert again is held, "화면이 든 그 객체가 되살아나야 한다"
        assert held.is_connected() is True, "되살아난 객체로 조회가 나갈 수 있어야 한다"
        assert len(made) == 1, "새 어댑터를 만들면 화면이 든 객체는 죽은 채 남는다"

    @pytest.mark.asyncio
    async def test_revive_reuses_the_same_http_client(self, cls, broker_type, monkeypatch):
        """★버려지며 닫히지도 않던 `httpx.AsyncClient` 가 안 생긴다★

        이 어댑터들은 `AsyncClient` 를 `__init__` 에서 만들고 `connect()` 는
        그것을 다시 쓴다 — 같은 객체를 되살리면 새 연결이 0개다.
        """
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        monkeypatch.setattr(
            registry, "create_adapter",
            lambda bt, is_mock=False: self._mk_one(cls, expires_in=86400),
        )
        acct = f"reviveclient-{broker_type}"
        held = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)
        client_before = held.client

        held.token_expires_at = time.time() - 1
        await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert held.client is client_before
        held.client.aclose.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_falls_back_to_a_new_adapter_when_revive_fails(self, cls, broker_type, monkeypatch):
        """재연결까지 실패하면 ★종전 길(새 어댑터)★ 이 그대로 남아 있어야 한다."""
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = self._mk_one(cls, expires_in=86400)
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)
        acct = f"revivefail-{broker_type}"
        held = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        held.token_expires_at = time.time() - 1
        # 증권사가 발급을 거절한다 — 이 객체로는 되살릴 수 없다.
        held.client.post = AsyncMock(return_value=_token_resp({}, 500))

        again = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert again is not held
        assert len(made) == 2
        assert again.is_connected() is True
        # ★화면이 든 객체를 닫지는 않는다★ 닫으면 그 화면의 실패가
        #   「조회 실패」에서 「닫힌 연결」로 바뀔 뿐이다(위 네 라우트가 든다).
        held.client.aclose.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_closed_client_raises_and_still_falls_back(self, cls, broker_type, monkeypatch):
        """누가 그 어댑터를 이미 `disconnect()` 했다면 `connect()` 가 터진다 — 삼키고 새로 만든다."""
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        made = []

        def _create(bt, is_mock=False):
            b = self._mk_one(cls, expires_in=86400)
            made.append(b)
            return b

        monkeypatch.setattr(registry, "create_adapter", _create)
        acct = f"reviveboom-{broker_type}"
        held = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        held.token_expires_at = time.time() - 1
        held.client.post = AsyncMock(
            side_effect=RuntimeError("Cannot send a request, as the client has been closed.")
        )

        again = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        assert again is not held
        assert len(made) == 2
        assert again.is_connected() is True

    @pytest.mark.asyncio
    async def test_live_session_is_not_reconnected(self, cls, broker_type, monkeypatch):
        """★멀쩡한 세션에는 0글자도 안 한다★ 토큰 발급을 한 번도 더 부르지 않는다."""
        from app.adapters.broker_registry import BrokerRegistry

        registry = BrokerRegistry()
        monkeypatch.setattr(
            registry, "create_adapter",
            lambda bt, is_mock=False: self._mk_one(cls, expires_in=86400),
        )
        acct = f"revivelive-{broker_type}"
        held = await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)
        await registry.get_or_connect(1, broker_type, "key-0123456789", "secret", acct)

        held.client.post.assert_awaited_once()


class TestNoOtherStockAdapterIsLeftOnThisLine:
    """★이 줄에 남은 어댑터를 세어 둔다(§178)★

    `grep 'self.connected|def is_connected' app/adapters/*.py` 로 세면 아직
    0건인 것은 `toss`·`nh`·`samsung`·`mirae`·`daishin` 다 ::
      · `toss` — 그 앞에 ⟪연결이 안 된다⟫ 가 먼저다(`connect()` 가
        `Authorization` 을 0개 보낸다) · 사람이 정할 몫.
      · 나머지 넷 — `STOCK_NO_ENDPOINT` 라 어댑터가 아예 만들어지지 않는다.
    이 시험은 ★그 넷이 닿게 되는 날 빨강으로 바뀌어 알려 준다★.
    """

    def test_unreachable_four_are_still_unreachable(self):
        from app.adapters.unified_registry import UnifiedRegistry

        assert {"nh", "nhqv", "samsung", "samsungpop",
                "mirae", "miraeasset", "daishin", "cybos"} <= UnifiedRegistry.STOCK_NO_ENDPOINT

    def test_kiwoom_is_a_customer_path(self):
        # 키움은 `STOCK_NO_ENDPOINT` 에 ★없다★ — 그래서 어댑터가 실제로 만들어진다.
        from app.adapters.broker_registry import BROKER_MAP
        from app.adapters.unified_registry import UnifiedRegistry

        assert "kiwoom" not in UnifiedRegistry.STOCK_NO_ENDPOINT
        assert BROKER_MAP["kiwoom"] is KiwoomBroker
