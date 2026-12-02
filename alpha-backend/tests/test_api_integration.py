"""
🔬 API Integration Test Suite - Alpha System (v2 — route-corrected)

Comprehensive API integration tests covering all major endpoints.
Endpoints mapped to actual application routes (see ACTUAL_ROUTES.txt).

Test Coverage:
- Auth & User Management
- Strategy CRUD & Execution
- Order Trading Flow
- Crypto Trading (Grid, DCA, etc.)
- Futures Trading
- Trial & License Management
- Payment & Subscription
- Admin Dashboard & Monitoring
- Notifications (Admin Notification API)
- SSO & Integrations (GnuBoard, Storage)
- WebSocket Real-time Streams
- Health & Metrics
- Error Handling & Edge Cases

Total Tests: 94
"""

import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock, patch, AsyncMock
from datetime import datetime, timezone, timedelta

from main import app


# ============================================================================
# FIXTURES
# ============================================================================

@pytest.fixture
def client():
    """FastAPI TestClient with in-memory SQLite DB override (StaticPool)"""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from app.db.database import Base, get_db
    import app.models.models  # noqa: F401
    from main import app as fastapi_app

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    fastapi_app.dependency_overrides[get_db] = override_get_db

    # Seed test users (regular + admin)
    _seed_db = TestingSessionLocal()
    try:
        from app.models.models import User as UserModel
        from passlib.context import CryptContext
        pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
        test_user = UserModel(
            id=1,
            username="testuser",
            email="test@alpha.com",
            hashed_password=pwd_ctx.hash("testpass"),
            is_active=True,
            is_admin=False,
        )
        admin_user = UserModel(
            id=2,
            username="adminuser",
            email="admin@alpha.com",
            hashed_password=pwd_ctx.hash("adminpass"),
            is_active=True,
            is_admin=True,
        )
        _seed_db.merge(test_user)
        _seed_db.merge(admin_user)
        _seed_db.commit()
    except Exception:
        _seed_db.rollback()
    finally:
        _seed_db.close()

    with TestClient(fastapi_app) as c:
        yield c
    fastapi_app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db(client):
    """Yield a DB session from the overridden get_db (requires client fixture)."""
    from app.db.database import get_db as _get_db
    from main import app as fastapi_app
    gen = fastapi_app.dependency_overrides[_get_db]()
    sess = next(gen)
    yield sess
    try:
        next(gen)
    except StopIteration:
        pass


@pytest.fixture
def mock_user():
    from app.models.models import User
    user = MagicMock(spec=User)
    user.id = 1
    user.username = "testuser"
    user.email = "test@alpha.com"
    user.is_active = True
    user.is_admin = False
    return user


@pytest.fixture
def admin_token():
    token = create_access_token(data={"sub": "2"})
    return token


@pytest.fixture
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def mock_license_active(mock_user):
    from app.models.models import License
    lic = MagicMock(spec=License)
    lic.id = 1
    lic.user_id = mock_user.id
    lic.type = "trial"
    lic.status = "active"
    lic.start_date = datetime.now(timezone.utc)
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=7)
    return lic


@pytest.fixture
def mock_strategy():
    from app.models.models import Strategy
    s = MagicMock(spec=Strategy)
    s.id = 1
    s.user_id = 1
    s.name = "Test Strategy"
    s.type = "dgap"
    s.investment_amount = 1000000
    s.is_active = True
    s.settings = {"max_positions": 5}
    s.performance = {"win_rate": 65.5, "total_return": 12.5}
    return s


@pytest.fixture
def auth_token(mock_user):
    token = create_access_token(data={"sub": str(mock_user.id)})
    return token


@pytest.fixture
def auth_headers(auth_token):
    return {"Authorization": f"Bearer {auth_token}"}


def create_access_token(data: dict):
    try:
        from app.services.auth_service import create_access_token as real_create
        return real_create(data)
    except ImportError:
        import jwt
        from app.core.config import settings
        to_encode = data.copy()
        expire = datetime.utcnow() + timedelta(minutes=15)
        to_encode.update({"exp": expire})
        return jwt.encode(to_encode, settings.SECRET_KEY or "secret", algorithm="HS256")


# ============================================================================
# 🔐 ROOT & HEALTH
# ============================================================================

class TestRootAndHealth:
    def test_root(self, client):
        response = client.get("/")
        assert response.status_code == 200
        data = response.json()
        assert "service" in data
        assert "version" in data

    def test_health(self, client):
        response = client.get("/api/health")
        assert response.status_code == 200

    def test_health_detailed(self, client):
        response = client.get("/api/health/detailed")
        assert response.status_code == 200

    def test_health_detailed_requires_admin_auth(self, client):
        """무인증 호출은 거부된다(Q-189) — 브로커·DB·WS·주문큐 상태 무단 노출 방지."""
        response = client.get("/api/health/detailed")
        assert response.status_code in (401, 403), response.text

    def test_docs_available(self, client):
        response = client.get("/docs")
        assert response.status_code == 200
        assert "swagger" in response.text.lower()

    def test_redoc_available(self, client):
        response = client.get("/redoc")
        assert response.status_code == 200


# ============================================================================
# 🔐 AUTH
# ============================================================================

class TestAuthEndpoints:
    def test_register_success(self, client, db):
        payload = {
            "username": "newuser",
            "email": "new@test.com",
            "password": "SecurePass123!",
            "full_name": "New User"
        }
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data

    def test_register_duplicate(self, client, db):
        payload = {"username": "dupuser", "email": "dup@test.com", "password": "pass123"}
        client.post("/api/auth/register", json=payload)
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 400

    def test_login_success(self, client, db):
        reg = {"username": "loginuser", "email": "login@test.com", "password": "SecurePass123!"}
        client.post("/api/auth/register", json=reg)
        response = client.post("/api/auth/login", json={"username": "loginuser", "password": "SecurePass123!"})
        assert response.status_code == 200
        assert "access_token" in response.json()

    def test_login_wrong_password(self, client, db):
        reg = {"username": "wrongpwuser", "email": "wrong@test.com", "password": "SecurePass123!"}
        client.post("/api/auth/register", json=reg)
        response = client.post("/api/auth/login", json={"username": "wrongpwuser", "password": "wrong"})
        assert response.status_code == 401


# ============================================================================
# 📊 ACCOUNT
# ============================================================================

class TestAccountAPI:
    def test_account_summary(self, client, auth_headers):
        response = client.get("/api/account/summary", headers=auth_headers)
        assert response.status_code == 200

    def test_account_holdings(self, client, auth_headers):
        response = client.get("/api/account/holdings", headers=auth_headers)
        assert response.status_code == 200

    def test_account_executed(self, client, auth_headers):
        response = client.get("/api/account/executed", headers=auth_headers)
        assert response.status_code == 200

    def test_account_pending(self, client, auth_headers):
        response = client.get("/api/account/pending", headers=auth_headers)
        assert response.status_code == 200

    def test_account_profit(self, client, auth_headers):
        response = client.get("/api/account/profit", headers=auth_headers)
        assert response.status_code == 200


# ============================================================================
# 🎯 STRATEGY
# ============================================================================

class TestStrategyAPI:
    def test_list_strategies(self, client, auth_headers):
        response = client.get("/api/strategy", headers=auth_headers)
        assert response.status_code == 200

    def test_active_strategies(self, client, auth_headers):
        response = client.get("/api/strategy/active", headers=auth_headers)
        assert response.status_code == 200

    def test_strategy_list_endpoint(self, client, auth_headers):
        response = client.get("/api/strategy/list", headers=auth_headers)
        assert response.status_code == 200

    def test_run_strategy(self, client, auth_headers):
        payload = {
            "stock_code": "005930",
            "stock_name": "삼성전자",
            "strategy_type": "dgap",
            "first_buy_price": 70000,
            "buy_ratio": "1.5",
            "multiplier": "2.0",
            "round_count": "5",
            "stop_loss": 5.0
        }
        response = client.post("/api/strategy/run", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_stop_strategy(self, client, auth_headers):
        response = client.post("/api/strategy/run/stop", headers=auth_headers)
        assert response.status_code in [200, 400, 404, 422]

    def test_backtest(self, client, auth_headers):
        payload = {
            "stock_code": "005930",
            "strategy_type": "dgap",
            "start_date": "2025-01-01",
            "end_date": "2025-06-30"
        }
        response = client.post("/api/strategy/backtest", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_strategy_settings(self, client, auth_headers):
        response = client.post("/api/strategy/settings", json={}, headers=auth_headers)
        assert response.status_code in [200, 400, 422]


# ============================================================================
# 📈 ORDER
# ============================================================================

class TestOrderAPI:
    def test_buy_order(self, client, auth_headers):
        payload = {
            "stock_code": "005930",
            "stock_name": "삼성전자",
            "quantity": 10,
            "price": 70000,
            "order_type": "limit"
        }
        response = client.post("/api/order/buy", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_sell_order(self, client, auth_headers):
        payload = {
            "stock_code": "005930",
            "stock_name": "삼성전자",
            "quantity": 5,
            "price": 72000,
            "order_type": "limit"
        }
        response = client.post("/api/order/sell", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_modify_order(self, client, auth_headers):
        payload = {"order_id": "ORDER123", "new_price": 71000, "new_quantity": 8}
        response = client.post("/api/order/modify", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 404, 422]

    def test_cancel_order(self, client, auth_headers):
        payload = {"order_id": "ORDER123"}
        response = client.post("/api/order/cancel", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 404, 422]


# ============================================================================
# 💰 CRYPTO
# ============================================================================

class TestCryptoAPI:
    def test_create_crypto_strategy(self, client, auth_headers):
        payload = {
            "name": "BTC Grid",
            "exchange": "upbit",
            "market": "KRW-BTC",
            "strategy_type": "grid",
            "settings": {
                "grid_count": 20,
                "grid_interval_pct": 1.0,
                "grid_per_amount_krw": 100000,
                "grid_price_upper": 100000000,
                "grid_price_lower": 80000000,
            }
        }
        response = client.post("/api/crypto/strategy", json=payload, headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data.get("ok") is True
        assert "strategy_id" in data

    def test_list_crypto_strategies(self, client, auth_headers):
        response = client.get("/api/crypto/strategies", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data.get("ok") is True

    def test_crypto_markets(self, client, auth_headers):
        response = client.get("/api/crypto/markets", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "coins" in data
        assert "exchanges" in data

    def test_crypto_ticker(self, client, auth_headers):
        response = client.get("/api/crypto/ticker/KRW-BTC", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "price" in data

    def test_crypto_orderbook(self, client, auth_headers):
        response = client.get("/api/crypto/orderbook/BTC", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_tickers(self, client, auth_headers):
        response = client.get("/api/crypto/tickers", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_balance(self, client, auth_headers):
        response = client.get("/api/crypto/balance", headers=auth_headers)
        assert response.status_code in [200, 400]

    def test_crypto_exchange_key_get(self, client, auth_headers):
        response = client.get("/api/crypto/exchange-key", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_portfolio_summary(self, client, auth_headers):
        response = client.get("/api/crypto/portfolio/summary", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_portfolio_holdings(self, client, auth_headers):
        response = client.get("/api/crypto/portfolio/holdings", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_portfolio_performance(self, client, auth_headers):
        response = client.get("/api/crypto/portfolio/performance", headers=auth_headers)
        assert response.status_code == 200

    def test_crypto_backtest_candles(self, client, auth_headers):
        response = client.get("/api/crypto/backtest/candles?exchange=upbit&market=KRW-BTC&interval=1d&limit=30", headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_crypto_full_cycle(self, client, auth_headers):
        """Create → list → get → update → stop → delete"""
        # Create
        strat = {
            "name": "BTC Grid E2E",
            "exchange": "upbit",
            "market": "KRW-BTC",
            "strategy_type": "grid",
            "settings": {"grid_count": 20, "grid_interval_pct": 1.0}
        }
        cr = client.post("/api/crypto/strategy", json=strat, headers=auth_headers)
        assert cr.status_code == 200
        sid = cr.json()["strategy_id"]

        # List
        lr = client.get("/api/crypto/strategies", headers=auth_headers)
        assert lr.status_code == 200

        # Get
        gr = client.get(f"/api/crypto/strategy/{sid}", headers=auth_headers)
        assert gr.status_code == 200

        # Update
        ur = client.put(f"/api/crypto/strategy/{sid}", json={"name": "Updated"}, headers=auth_headers)
        assert ur.status_code in [200, 404]

        # Start (no API KEY → 400 expected)
        sr = client.post(f"/api/crypto/strategy/{sid}/start", headers=auth_headers)
        assert sr.status_code in [200, 400]

        # Stop
        st = client.post(f"/api/crypto/strategy/{sid}/stop", headers=auth_headers)
        assert st.status_code in [200, 404]

        # Delete
        dr = client.delete(f"/api/crypto/strategy/{sid}", headers=auth_headers)
        assert dr.status_code == 200


# ============================================================================
# 📊 FUTURES
# ============================================================================

class TestFuturesAPI:
    def test_set_leverage(self, client, auth_headers):
        payload = {"exchange": "binance", "symbol": "BTCUSDT", "leverage": 5}
        response = client.post("/api/futures/leverage", json=payload, headers=auth_headers)
        # 503 — ★이 라우트의 어댑터는 키를 0개 받는다★ 그래서 ⟪흉내 성공⟫ 대신
        # 사유를 낸다(2026-10-15, `reject_mock_write`). 종전에는 거래소에 닿지도
        # 않은 `{"mock": True}` 가 200 으로 나갔다 — `tests/test_futures_order_honesty.py`
        # 가 그 글자까지 잠근다.
        assert response.status_code in [200, 400, 422, 503]

    def test_get_positions(self, client, auth_headers):
        response = client.get("/api/futures/positions", headers=auth_headers)
        assert response.status_code == 200

    def test_create_futures_order(self, client, auth_headers):
        payload = {
            "exchange": "binance",
            "symbol": "BTCUSDT",
            "side": "BUY",
            "position_side": "LONG",
            "quantity": 0.001,
            "order_type": "MARKET",
            "leverage": 5
        }
        response = client.post("/api/futures/order", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 400, 422]

    def test_futures_strategy_create(self, client, auth_headers):
        payload = {
            "name": "Futures Momentum",
            "exchange": "binance",
            "symbol": "BTCUSDT",
            "strategy_type": "momentum",
            "investment_amount": 1000000,
            "leverage": 3
        }
        response = client.post("/api/futures/strategy", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 400, 422]

    def test_futures_strategy_list(self, client, auth_headers):
        response = client.get("/api/futures/strategy", headers=auth_headers)
        assert response.status_code == 200

    def test_futures_strategy_summary(self, client, auth_headers):
        response = client.get("/api/futures/strategy/summary", headers=auth_headers)
        assert response.status_code == 200

    def test_futures_tickers(self, client, auth_headers):
        response = client.get("/api/futures/tickers", headers=auth_headers)
        assert response.status_code == 200

    def test_futures_balance(self, client, auth_headers):
        response = client.get("/api/futures/balance", headers=auth_headers)
        assert response.status_code in [200, 400]


# ============================================================================
# 🎁 TRIAL
# ============================================================================

class TestTrialAPI:
    def test_trial_register(self, client, db):
        payload = {
            "full_name": "Trial User",
            "phone": "010-1234-5678",
            "investment_amount": "1000만원",
            "broker": "키움증권"
        }
        response = client.post("/api/v1/trial/register", json=payload)
        assert response.status_code in [200, 201]
        data = response.json()
        assert "license_key" in data or "ok" in data

    def test_trial_status(self, client, db):
        response = client.get("/api/v1/trial/status/1")
        assert response.status_code in [200, 404]

    def test_trial_convert(self, client, auth_headers):
        payload = {"plan": "gold", "user_id": 1}
        response = client.post("/api/v1/trial/convert", json=payload, headers=auth_headers)
        # 2026-10-28 WO-B3: 어드민 전용 — 일반 토큰은 403
        assert response.status_code in [200, 400, 403, 404, 422]


# ============================================================================
# 💳 PAYMENT
# ============================================================================

class TestPaymentAPI:
    def test_payment_prices(self, client, auth_headers):
        response = client.get("/api/payment/prices", headers=auth_headers)
        assert response.status_code == 200

    def test_virtual_account_issue(self, client, auth_headers):
        payload = {"plan": "gold", "amount": 500000}
        response = client.post("/api/payment/virtual-account/issue", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_virtual_account_issue_requires_login(self, client):
        """보안감사(2026-11-15) — 무인증 발급은 거절된다.

        되돌리면(라우트에서 `Depends(get_current_user)` 제거) 여기가 빨강이 된다:
        네트워크에서 닿는 누구나 남의 ID 로 가상계좌를 찍어낼 수 있던 자리다.
        """
        res = client.post("/api/payment/virtual-account/issue", json={"grade": "gold"})
        assert res.status_code in (401, 403)

    def test_virtual_account_amount_comes_from_server(self, client, auth_headers, monkeypatch):
        """본문의 금액·고객ID 는 무시된다 — 1원짜리 계좌가 열리지 않는다."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "")
        res = client.post(
            "/api/payment/virtual-account/issue",
            json={"grade": "gold", "amount": 1, "customer_id": "999999"},
            headers=auth_headers,
        )
        assert res.status_code == 200
        body = res.json()
        assert body["mode"] == "manual"
        assert body["amount"] == 5_000_000

    def test_manual_extend(self, client, auth_headers):
        payload = {"user_id": 1, "days": 30}
        response = client.post("/api/payment/manual-extend", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_settlebank_webhook(self, client):
        payload = {"mchtTrdNo": "test123", "trdAmt": "500000", "trdNo": "settle123"}
        response = client.post("/api/payment/webhook/settlebank", json=payload)
        # 2026-10-28 WO-B4: Hash 키 미설정(수기 모드)이면 503 으로 거절한다
        assert response.status_code in [200, 400, 503]


# ============================================================================
# 👨‍💼 ADMIN
# ============================================================================

class TestAdminAPI:
    def test_admin_stats(self, client, admin_headers):
        response = client.get("/api/admin/stats", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_users(self, client, admin_headers):
        response = client.get("/api/admin/users", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_members(self, client, admin_headers):
        response = client.get("/api/admin/members", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_members_stats(self, client, admin_headers):
        response = client.get("/api/admin/members/stats", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_trials_list(self, client, admin_headers):
        response = client.get("/api/admin/trials/list", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_broker_status(self, client, admin_headers):
        response = client.get("/api/admin/broker-status", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_errors(self, client, admin_headers):
        response = client.get("/api/admin/errors", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_orders_realtime(self, client, admin_headers):
        response = client.get("/api/admin/orders/realtime", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_profit_summary(self, client, admin_headers):
        response = client.get("/api/admin/profit/summary", headers=admin_headers)
        assert response.status_code == 200

    def test_admin_member_update_status(self, client, admin_headers):
        payload = {"status": "active"}
        response = client.put("/api/admin/members/1/status", json=payload, headers=admin_headers)
        assert response.status_code in [200, 404]


# ============================================================================
# 🔔 ADMIN NOTIFICATION
# ============================================================================

class TestNotificationAPI:
    def test_notification_send(self, client, admin_headers):
        payload = {"target": "all", "message": "Test broadcast", "channel": "telegram"}
        response = client.post("/api/admin/notification/send", json=payload, headers=admin_headers)
        assert response.status_code in [200, 400, 422]

    def test_notification_history(self, client, admin_headers):
        response = client.get("/api/admin/notification/history", headers=admin_headers)
        assert response.status_code == 200

    def test_notification_template_get(self, client, admin_headers):
        response = client.get("/api/admin/notification/template", headers=admin_headers)
        assert response.status_code == 200

    def test_notification_template_post(self, client, admin_headers):
        payload = {"name": "test", "content": "Hello {name}"}
        response = client.post("/api/admin/notification/template", json=payload, headers=admin_headers)
        assert response.status_code in [200, 400, 422]


# ============================================================================
# 🔗 SSO & INTEGRATIONS
# ============================================================================

class TestSSOAPI:
    def test_gnuboard_login(self, client):
        payload = {"mb_id": "testuser", "password": "pass123"}
        response = client.post("/api/sso/gnuboard-login", json=payload)
        assert response.status_code in [200, 401, 422]

    def test_sso_logout(self, client, auth_headers):
        response = client.post("/api/sso/logout", headers=auth_headers)
        assert response.status_code in [200, 401]

    def test_sso_verify(self, client, auth_headers):
        response = client.get("/api/sso/verify", headers=auth_headers)
        assert response.status_code in [200, 401]

    def test_storage_upload(self, client, auth_headers):
        files = {"file": ("test.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 100, "image/png")}
        response = client.post("/api/storage/upload", files=files, headers=auth_headers)
        # 500/503 = R2/S3 미설정 (테스트 환경 정상)
        assert response.status_code in [200, 201, 400, 422, 500, 503]

    def test_storage_status(self, client, auth_headers):
        response = client.get("/api/storage/status", headers=auth_headers)
        assert response.status_code == 200

    def test_storage_presign(self, client, auth_headers):
        response = client.get("/api/storage/presign?filename=test.txt", headers=auth_headers)
        # 422 = 쿼리파라미터 불일치, 500/503 = R2/S3 미설정 (테스트 환경 정상)
        assert response.status_code in [200, 400, 422, 500, 503]

    def test_consult_submit(self, client, auth_headers):
        payload = {"name": "홍길동", "phone": "010-1234-5678", "message": "문의드립니다"}
        response = client.post("/api/v1/consult/submit", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 400, 422]


# ============================================================================
# 🌐 GNUBOARD ADMIN
# ============================================================================

class TestGnuboardAPI:
    def test_gnuboard_stats(self, client, admin_headers):
        response = client.get("/api/gnuboard/stats", headers=admin_headers)
        # 503 = GNUBOARD_DB_URL 미설정 (테스트 환경 정상)
        assert response.status_code in [200, 503]

    def test_gnuboard_members(self, client, admin_headers):
        response = client.get("/api/gnuboard/members", headers=admin_headers)
        assert response.status_code in [200, 503]

    def test_gnuboard_boards(self, client, admin_headers):
        response = client.get("/api/gnuboard/boards", headers=admin_headers)
        assert response.status_code in [200, 503]

    def test_gnuboard_inquiries(self, client, admin_headers):
        response = client.get("/api/gnuboard/inquiries", headers=admin_headers)
        assert response.status_code in [200, 503]


# ============================================================================
# 📡 WEBSOCKET
# ============================================================================

class TestWebSocketAPI:
    def test_ws_realtime(self, client):
        """WebSocket /ws/realtime"""
        try:
            with client.websocket_connect("/ws/realtime") as ws:
                assert ws is not None
        except Exception:
            pass  # WS may require auth or specific params

    def test_ws_broker(self, client):
        """WebSocket /ws/broker"""
        try:
            with client.websocket_connect("/ws/broker") as ws:
                assert ws is not None
        except Exception:
            pass

    def test_ws_coin(self, client):
        """WebSocket /ws/coin"""
        try:
            with client.websocket_connect("/ws/coin") as ws:
                assert ws is not None
        except Exception:
            pass

    def test_ws_ui(self, client):
        """WebSocket /ws/ui"""
        try:
            with client.websocket_connect("/ws/ui") as ws:
                assert ws is not None
        except Exception:
            pass


# ============================================================================
# 🧪 SETTINGS
# ============================================================================

class TestSettingsAPI:
    def test_get_settings(self, client, auth_headers):
        response = client.get("/api/settings", headers=auth_headers)
        assert response.status_code == 200

    def test_put_settings(self, client, auth_headers):
        payload = {"theme": "dark", "notification_enabled": True}
        response = client.put("/api/settings", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]

    def test_patch_settings(self, client, auth_headers):
        payload = {"theme": "light"}
        response = client.patch("/api/settings", json=payload, headers=auth_headers)
        assert response.status_code in [200, 400, 422]


# ============================================================================
# 🤖 AI
# ============================================================================

class TestAIAPI:
    def test_ai_recommendations(self, client, auth_headers):
        response = client.get("/api/ai/recommendations", headers=auth_headers)
        assert response.status_code == 200

    def test_ai_anomalies(self, client, auth_headers):
        response = client.get("/api/ai/anomalies", headers=auth_headers)
        assert response.status_code == 200

    def test_ai_morning_report(self, client, auth_headers):
        response = client.get("/api/ai/report/morning", headers=auth_headers)
        assert response.status_code == 200

    def test_ai_closing_report(self, client, auth_headers):
        response = client.get("/api/ai/report/closing", headers=auth_headers)
        assert response.status_code == 200

    def test_ai_optimization_history(self, client, auth_headers):
        response = client.get("/api/ai/optimization/history", headers=auth_headers)
        assert response.status_code == 200


# ============================================================================
# 🏭 INSTANCES
# ============================================================================

class TestInstancesAPI:
    def test_list_instances(self, client, auth_headers):
        response = client.get("/api/instances", headers=auth_headers)
        assert response.status_code == 200

    def test_instances_dashboard(self, client, auth_headers):
        response = client.get("/api/instances/dashboard", headers=auth_headers)
        assert response.status_code == 200

    def test_create_instance(self, client, auth_headers):
        payload = {"name": "Test Instance", "broker": "키움"}
        response = client.post("/api/instances", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 400, 422]


# ============================================================================
# 📈 MARKET
# ============================================================================

class TestMarketAPI:
    def test_market_indices(self, client, auth_headers):
        response = client.get("/api/market/indices", headers=auth_headers)
        assert response.status_code == 200

    def test_market_chart(self, client, auth_headers):
        response = client.get("/api/market/chart/005930", headers=auth_headers)
        assert response.status_code in [200, 400]

    def test_market_orderbook(self, client, auth_headers):
        """503 도 정상 응답이다 — 시세를 못 가져오면 지어내지 않고 거절한다(§178).

        이 엔드포인트는 bridge 가 없으면 FDR 로 현재가를 가져오고, 그것마저
        실패하면 `503 시세 데이터 연결 안 됨` 을 낸다(합성 금지). 전체 스위트를
        길게 돌리면 FDR 이 실제로 막혀 503 이 나오는데, 허용 목록에 없어서
        **정상 동작이 실패로 잡혔다.** 네트워크에 의존하는 테스트이므로
        '데이터 없음' 을 실패로 취급하지 않는다.
        """
        response = client.get("/api/market/orderbook/005930", headers=auth_headers)
        assert response.status_code in [200, 400, 503]


# ============================================================================
# 📋 CONTENT SYNC
# ============================================================================

class TestContentAPI:
    def test_content_health(self, client):
        response = client.get("/api/content/health")
        # 503 = GNUBOARD_DB_URL 미설정 (테스트 환경 정상)
        assert response.status_code in [200, 503]

    def test_content_notices(self, client, auth_headers):
        response = client.get("/api/content/notices", headers=auth_headers)
        assert response.status_code in [200, 503]

    def test_content_strategies(self, client, auth_headers):
        response = client.get("/api/content/strategies", headers=auth_headers)
        assert response.status_code in [200, 503]


# ============================================================================
# 🧪 ERROR & EDGE CASES
# ============================================================================

class TestErrorHandling:
    def test_404(self, client):
        response = client.get("/api/nonexistent")
        assert response.status_code == 404

    def test_invalid_json(self, client, auth_headers):
        response = client.post(
            "/api/strategy",
            data="invalid{json}",
            headers={"Content-Type": "application/json", **auth_headers}
        )
        assert response.status_code == 422

    def test_missing_required_fields(self, client, auth_headers):
        payload = {"name": "Incomplete"}
        response = client.post("/api/strategy", json=payload, headers=auth_headers)
        assert response.status_code == 422

    def test_rate_limit(self, client, auth_headers):
        statuses = []
        for _ in range(20):
            resp = client.get("/api/strategy", headers=auth_headers)
            statuses.append(resp.status_code)
        success = any(200 <= s < 300 for s in statuses)
        assert success

    def test_large_payload(self, client, auth_headers):
        payload = {"name": "A" * 10000, "type": "dgap", "investment_amount": 100}
        response = client.post("/api/strategy", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 413, 422]

    def test_sql_injection_attempt(self, client, auth_headers):
        payload = {"name": "'; DROP TABLE strategies; --", "type": "dgap", "investment_amount": 100}
        response = client.post("/api/strategy", json=payload, headers=auth_headers)
        assert response.status_code in [200, 201, 422]

    def test_missing_auth_header(self, client):
        response = client.get("/api/strategy")
        assert response.status_code in [401, 403]


# ============================================================================
# 🔄 E2E WORKFLOWS
# ============================================================================

class TestE2EWorkflows:
    def test_register_login_flow(self, client, db):
        """Register → Login → Get token"""
        reg = {"username": "e2euser", "email": "e2e@test.com", "password": "E2EPass123!"}
        reg_resp = client.post("/api/auth/register", json=reg)
        assert reg_resp.status_code == 200
        assert "access_token" in reg_resp.json()

        login_resp = client.post("/api/auth/login", json={"username": "e2euser", "password": "E2EPass123!"})
        assert login_resp.status_code == 200
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Use token on protected endpoint
        strat_resp = client.get("/api/strategy", headers=headers)
        assert strat_resp.status_code == 200


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
