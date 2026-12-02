"""
입출금 내역 API 테스트 (test_transfers.py)

테스트 항목:
1. 라우트 등록 확인 — GET /api/transfers 가 main.app 에 존재
2. 미인증 401/403 — 테스트명에 'requires_auth' 포함 → conftest 인증 override 제외
3. mock 어댑터로 응답 형식 검증 — transfers/instances/count/server_time,
   항목 스키마(instance_id, instance_name, exchange, type, currency, amount,
   status, timestamp) 및 최신순 정렬
4. 미지원 어댑터(KIS 모의 등) supported=false 정직 표기 — 가짜 항목 금지(§178)
"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from fastapi.testclient import TestClient


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


def _make_instance(
    inst_id=1, name="코인원 실계좌", broker_type="coinone",
    asset_class="crypto", has_keys=True,
):
    inst = MagicMock()
    inst.id = inst_id
    inst.name = name
    inst.broker_type = broker_type
    inst.asset_class = asset_class
    inst.api_key_enc = "enc_key" if has_keys else ""
    inst.api_secret_enc = "enc_secret" if has_keys else ""
    inst.is_mock = False
    return inst


@pytest.fixture
def db_with_instances():
    """get_db override 용 — query().filter()...all() 이 지정 인스턴스를 반환."""
    def _factory(instances):
        db = MagicMock()
        chain = db.query.return_value.filter.return_value
        chain.all.return_value = instances
        chain.filter.return_value.all.return_value = instances
        return db
    return _factory


@pytest.fixture
def override_db(db_with_instances):
    """main.app 의 get_db 를 mock 세션으로 교체하고 테스트 후 원복."""
    from main import app
    from app.db.database import get_db

    def _apply(instances):
        db = db_with_instances(instances)
        app.dependency_overrides[get_db] = lambda: db
        return db

    yield _apply
    app.dependency_overrides.pop(get_db, None)


SAMPLE_TRANSFERS = [
    {
        "type": "deposit", "currency": "KRW", "amount": 1_000_000.0, "fee": 0.0,
        "status": "DEPOSIT_COMPLETE", "timestamp": "2026-07-10T01:00:00+00:00",
        "tx_id": "tx-dep-1",
    },
    {
        "type": "withdrawal", "currency": "BTC", "amount": 0.05, "fee": 0.0005,
        "status": "WITHDRAWAL_SUCCESS", "timestamp": "2026-07-09T12:00:00+00:00",
        "tx_id": "tx-wd-1",
    },
]


@pytest.fixture
def mock_adapter(monkeypatch):
    """transfers 라우트가 생성하는 어댑터를 mock 으로 교체 (실 API 호출 없음)."""
    adapter = MagicMock()
    adapter.connect = AsyncMock(return_value=True)
    adapter.disconnect = AsyncMock()
    adapter.get_transfer_history = AsyncMock(return_value=list(SAMPLE_TRANSFERS))

    monkeypatch.setattr(
        "app.api.routes.transfers.get_crypto_exchange", lambda ex: adapter
    )
    # 키 복호화 우회 (mock enc 값은 실 Fernet 토큰이 아님)
    monkeypatch.setattr(
        "app.services.instance_manager._decrypt", lambda c: "plain" if c else ""
    )
    return adapter


# ══════════════════════════════════════════════════════════════════════════════
# 1. 라우트 등록
# ══════════════════════════════════════════════════════════════════════════════

class TestRouteRegistration:

    def test_transfers_route_registered(self):
        from main import app
        paths = {getattr(r, "path", "") for r in app.routes}
        assert "/api/transfers" in paths

    def test_transfers_route_is_get(self):
        from main import app
        route = next(r for r in app.routes if getattr(r, "path", "") == "/api/transfers")
        assert "GET" in route.methods


# ══════════════════════════════════════════════════════════════════════════════
# 2. 인증 — 미인증 401/403 (conftest real-auth 힌트: 'requires_auth')
# ══════════════════════════════════════════════════════════════════════════════

class TestAuth:

    def test_transfers_requires_auth(self, client):
        """인증 없이 요청 시 401 또는 403 반환"""
        resp = client.get("/api/transfers")
        assert resp.status_code in (401, 403)


# ══════════════════════════════════════════════════════════════════════════════
# 3. mock 어댑터 — 응답 형식 검증
# ══════════════════════════════════════════════════════════════════════════════

class TestResponseFormat:

    def test_response_top_level_shape(self, client, override_db, mock_adapter):
        override_db([_make_instance()])
        resp = client.get("/api/transfers")
        assert resp.status_code == 200
        data = resp.json()
        for key in ("transfers", "instances", "count", "server_time"):
            assert key in data
        assert isinstance(data["transfers"], list)
        assert isinstance(data["instances"], list)
        assert data["count"] == len(data["transfers"]) == 2

    def test_transfer_item_schema(self, client, override_db, mock_adapter):
        override_db([_make_instance()])
        data = client.get("/api/transfers").json()
        item = data["transfers"][0]
        for key in (
            "instance_id", "instance_name", "exchange", "type",
            "currency", "amount", "fee", "status", "timestamp", "tx_id",
        ):
            assert key in item, f"missing field: {key}"
        assert item["instance_id"] == 1
        assert item["instance_name"] == "코인원 실계좌"
        assert item["exchange"] == "coinone"
        assert item["type"] in ("deposit", "withdrawal")

    def test_transfers_sorted_newest_first(self, client, override_db, mock_adapter):
        override_db([_make_instance()])
        data = client.get("/api/transfers").json()
        timestamps = [t["timestamp"] for t in data["transfers"]]
        assert timestamps == sorted(timestamps, reverse=True)
        assert data["transfers"][0]["type"] == "deposit"  # 최신 = 입금 샘플

    def test_supported_instance_status(self, client, override_db, mock_adapter):
        override_db([_make_instance()])
        data = client.get("/api/transfers").json()
        st = data["instances"][0]
        assert st["supported"] is True
        assert st["count"] == 2
        assert st["error"] is None

    def test_adapter_called_read_only(self, client, override_db, mock_adapter):
        """조회 메서드만 호출 — 주문/출금 실행 메서드는 절대 호출되지 않는다."""
        override_db([_make_instance()])
        client.get("/api/transfers")
        mock_adapter.get_transfer_history.assert_awaited()
        for forbidden in ("buy_market", "buy_limit", "sell_market", "sell_limit", "cancel_order"):
            assert not getattr(mock_adapter, forbidden).called


# ══════════════════════════════════════════════════════════════════════════════
# 4. 미지원 어댑터 — supported=false 정직 표기 (가짜 데이터 금지 §178)
# ══════════════════════════════════════════════════════════════════════════════

class TestUnsupported:

    def test_stock_instance_unsupported_no_fake_items(self, client, override_db, mock_adapter):
        """KIS 모의 등 비코인 인스턴스 — supported=false + 항목 0건"""
        override_db([_make_instance(inst_id=2, name="KIS 모의", broker_type="kis", asset_class="stock")])
        data = client.get("/api/transfers").json()
        assert data["transfers"] == []          # 가짜 항목 생성 금지
        st = data["instances"][0]
        assert st["supported"] is False
        assert st["reason"]                     # 사유 명시

    def test_no_keys_instance_unsupported(self, client, override_db, mock_adapter):
        """API 키 미등록 코인 인스턴스 — supported=false"""
        override_db([_make_instance(inst_id=3, name="키없음", has_keys=False)])
        data = client.get("/api/transfers").json()
        assert data["transfers"] == []
        assert data["instances"][0]["supported"] is False

    def test_mixed_instances(self, client, override_db, mock_adapter):
        """코인(지원) + 주식(미지원) 혼재 — 지원 인스턴스 항목만 반환"""
        override_db([
            _make_instance(inst_id=1, name="코인원", broker_type="coinone"),
            _make_instance(inst_id=2, name="KIS 모의", broker_type="kis", asset_class="stock"),
        ])
        data = client.get("/api/transfers").json()
        assert data["count"] == 2               # 코인원 2건만
        assert all(t["exchange"] == "coinone" for t in data["transfers"])
        by_id = {s["instance_id"]: s for s in data["instances"]}
        assert by_id[1]["supported"] is True
        assert by_id[2]["supported"] is False
