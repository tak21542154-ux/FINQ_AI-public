"""공통 pytest fixture"""
import os
# 테스트 모드 — main.py lifespan 의 백그라운드 스케줄러 14종 미기동.
# (TestClient startup/teardown 가속: 픽스처 teardown 5~9초 → 즉시. 운영엔 영향 없음.)
# main 임포트보다 먼저 설정되어야 효력 발생하므로 conftest 최상단에 둔다.
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

import pytest
from datetime import datetime, timezone, timedelta
from unittest.mock import MagicMock


# ── 영속 테스트 DB 스키마 보강 (세션당 1회) ──────────────────────────────────────
@pytest.fixture(scope="session", autouse=True)
def ensure_test_db_schema():
    """`alpha.db` 는 세션을 넘어 남는다. 새 컬럼(`runtime_migrations.PENDING_COLUMNS`)은
    앱 lifespan 이 한 번 떠야 붙는데, `TestClient(app)` 를 `with` 없이 쓰는 테스트는
    lifespan 을 안 탄다 — 그러면 새 컬럼을 읽는 테스트가 «no such column» 으로 죽는다.
    운영과 같은 순서(create_all → 런타임 마이그레이션)를 한 번 돌려 둔다. 실패해도 막지 않는다."""
    try:
        from app.db.database import Base, engine
        from app.db.runtime_migrations import apply_runtime_migrations
        import main  # noqa: F401  (모델 등록)
        Base.metadata.create_all(bind=engine)
        apply_runtime_migrations(engine)
    except Exception:
        pass
    yield


# ── Rate Limiter 리셋 (테스트 격리) ────────────────────────────────────────────
@pytest.fixture(autouse=True)
def reset_rate_limiters():
    """각 테스트 전에 rate limiter 내부 상태를 초기화하여 429 방지."""
    try:
        from app.middleware.security import _global_bucket, _order_bucket, _auth_bucket, _lead_bucket
        _global_bucket._calls.clear()
        _order_bucket._calls.clear()
        _auth_bucket._calls.clear()
        _lead_bucket._calls.clear()
        from app.middleware.security import _market_bucket
        _market_bucket._calls.clear()
    except ImportError:
        pass

    # ★계정 잠금도 함께 푼다★ rate limiter 만 풀어선 부족했다.
    #
    # 무엇이 문제였나(2026-09-02 확인): 전수 pytest 에서 `test_coin_portfolio` 의
    # `*_returns_200_with_auth` 3건이 **6회 연속** 실패했는데 단독으로 돌리면 통과했다.
    # 그 테스트들은 이름이 `_auth` 로 끝나 아래 `_REAL_AUTH_NAME_HINTS` 에 걸리므로
    # 인증 override 를 받지 않고 **실제 로그인**을 한다. 그런데 전수에는 일부러 틀린
    # 비번을 넣는 테스트가 많고, `login_fail_count` 는 `alpha.db` 에 **누적**된다.
    # 5회가 되면 admin 이 잠기고(auth_service.MAX_LOGIN_ATTEMPTS), 그 뒤로 실제
    # 로그인을 하는 테스트는 전부 401 이 된다.
    #
    # 잠금 자체를 검증하는 테스트는 한 테스트 안에서 5회를 만들므로 이 초기화에
    # 영향받지 않는다.
    try:
        from app.db.database import SessionLocal
        from app.models.models import User
        db = SessionLocal()
        try:
            # 대개 0건이라 비용이 없다 — 잠긴 게 있을 때만 쓴다.
            locked = db.query(User).filter(
                (User.login_fail_count > 0) | (User.locked_until.isnot(None))
            ).all()
            if locked:
                for u in locked:
                    u.login_fail_count = 0
                    u.locked_until = None
                db.commit()
        finally:
            db.close()
    except Exception:
        # 테스트 격리용 보조 장치다 — 여기서 실패해도 테스트를 막지 않는다.
        pass

    yield


# ── 인증 의존성 override (라우트 비즈니스 로직 테스트용) ──────────────────────────
# 2026-07 보안 하드닝으로 다수 엔드포인트가 get_current_user/get_current_admin 필수가 됐다.
# 각 테스트가 실토큰을 만들지 않아도 되도록 테스트 유저(id=1, admin)로 통과시킨다.
# 인증/권한 자체 검증은 test_auth*/test_security* 에서 별도로 한다(그쪽은 opt-out 가능하도록
# 환경변수 ALPHA_TEST_REAL_AUTH=1 이면 override 생략).
# 인증/권한 자체를 검증하는 테스트는 override 를 적용하지 않는다(실제 401/403 확인해야 함).
_REAL_AUTH_NAME_HINTS = (
    "requires_auth", "requires_admin", "requires_login", "unauthorized",
    "forbidden", "no_token", "_auth", "auth_required", "needs_auth",
    "admin_gate", "admin_only", "_gate", "permission",
)


@pytest.fixture(autouse=True)
def override_auth(request, monkeypatch):
    name = request.node.name.lower()
    real_auth = (
        os.environ.get("ALPHA_TEST_REAL_AUTH") == "1"
        or request.node.get_closest_marker("real_auth") is not None
        or any(h in name for h in _REAL_AUTH_NAME_HINTS)
    )
    if real_auth:
        yield
        return
    try:
        from app.api.deps import get_current_user, get_current_admin
        from app.models.models import User
        import fastapi
    except Exception:
        yield
        return
    tu = User()
    tu.id = 1
    tu.username = "testuser"
    tu.email = "test@example.com"
    tu.is_active = True
    tu.is_admin = True

    def _apply(app):
        try:
            app.dependency_overrides[get_current_user] = lambda: tu
            app.dependency_overrides[get_current_admin] = lambda: tu
        except Exception:
            pass

    # 1) 이미 생성된 main.app
    try:
        from main import app as _main_app
        _apply(_main_app)
    except Exception:
        _main_app = None

    # 2) 테스트 중 새로 만드는 로컬 FastAPI() 앱(cs 등 자체앱 fixture)에도 자동 적용.
    #    → 파일마다 override 를 넣지 않아도 인증 회귀가 전역 해소된다.
    _orig_init = fastapi.FastAPI.__init__

    def _patched_init(self, *a, **k):
        _orig_init(self, *a, **k)
        _apply(self)

    monkeypatch.setattr(fastapi.FastAPI, "__init__", _patched_init)
    yield
    # monkeypatch 가 FastAPI.__init__ 복원. main.app override 는 수동 정리(다음 테스트 오염 방지).
    if _main_app is not None:
        _main_app.dependency_overrides.pop(get_current_user, None)
        _main_app.dependency_overrides.pop(get_current_admin, None)

# ── Engine fixtures ─────────────────────────────────────────────────────────

@pytest.fixture
def buy_config():
    from app.engine.buy_strategy import BuyConfig
    return BuyConfig(
        drop_rates=[3.0, 5.0, 7.0, 10.0, 13.0],
        multipliers=[1.0, 1.5, 2.0, 3.0, 5.0],
        max_rounds=5,
        base_amount=100_000,
        ai_mode=False,
        consecutive_buy_block=False,
    )


@pytest.fixture
def sell_config():
    from app.engine.sell_strategy import SellConfig
    return SellConfig(
        target_profit_pct=2.0,
        max_hold_minutes=120,
        split_sell_interval=30,
        split_sell_count=3,
        stop_loss_pct=5.0,
        repeat_trading=True,
    )


@pytest.fixture
def risk_config():
    from app.engine.risk_manager import RiskConfig
    return RiskConfig(
        daily_loss_limit=300_000,
        per_stock_limit=1_000_000,
        max_concurrent_stocks=3,
        max_daily_trades=50,
        single_order_limit=500_000,
        total_investment_limit=3_000_000,
    )


@pytest.fixture
def buy_strategy(buy_config):
    from app.engine.buy_strategy import BuyStrategy
    return BuyStrategy(buy_config)


@pytest.fixture
def sell_strategy(sell_config):
    from app.engine.sell_strategy import SellStrategy
    return SellStrategy(sell_config)


@pytest.fixture
def risk_manager(risk_config):
    from app.engine.risk_manager import RiskManager
    return RiskManager(risk_config)


@pytest.fixture
def engine_config(buy_config, sell_config, risk_config):
    from app.engine.strategy_engine import EngineConfig
    return EngineConfig(
        buy=buy_config,
        sell=sell_config,
        risk=risk_config,
        watchlist=[],
        tick_interval=1.0,
        dry_run=True,
    )


@pytest.fixture
def strategy_engine(engine_config):
    from app.engine.strategy_engine import StrategyEngine
    return StrategyEngine(engine_config)


# ── Adapter fixtures ────────────────────────────────────────────────────────

@pytest.fixture
def paper_market(monkeypatch):
    """모의투자용 시장 스냅샷을 테스트가 직접 정한다.

    `MockBroker` 는 이제 실시세(`app.services.paper_market.get_snapshot`)로
    체결한다. 스텁을 끼우지 않으면 테스트가 **실제 네트워크(FDR)** 를 때리고,
    장 마감·휴장 여부에 따라 결과가 흔들린다.

    사용법::

        def test_x(mock_broker, paper_market):
            paper_market["price"] = 80_000     # 시세 변경
            paper_market["price"] = None       # 시세 없음(체결 거부) 재현
            paper_market["asks"] = ((10_000, 5),)  # 호가창 주입 (가격, 잔량)
    """
    from app.engine.paper_fill import BookLevel, MarketSnapshot

    state = {"price": 74_800.0, "bids": (), "asks": (), "delayed": False,
             "source": "test_stub", "change_pct": None, "volume": None,
             "open": None, "high": None, "low": None, "prev_close": None}

    def _get_snapshot(code, orderbook=None):
        if not state["price"]:
            return None
        return MarketSnapshot(
            code=code,
            last_price=float(state["price"]),
            bids=tuple(BookLevel(price=p, qty=q) for p, q in state["bids"]),
            asks=tuple(BookLevel(price=p, qty=q) for p, q in state["asks"]),
            source=state["source"],
            delayed=state["delayed"],
            change_pct=state["change_pct"],
            volume=state["volume"],
            open_price=state["open"],
            high=state["high"],
            low=state["low"],
            prev_close=state["prev_close"],
        )

    monkeypatch.setattr("app.services.paper_market.get_snapshot", _get_snapshot)
    return state


@pytest.fixture
def mock_broker(paper_market):
    """모의투자 어댑터. 시세는 `paper_market` 스텁이 공급한다(네트워크 차단)."""
    from app.adapters.mock_broker import MockBroker
    return MockBroker()


# ── DB / License fixtures ───────────────────────────────────────────────────

@pytest.fixture
def mock_db():
    """SQLAlchemy Session Mock"""
    db = MagicMock()
    return db


@pytest.fixture
def db():
    """SQLAlchemy Session Mock (mock_db alias — test_api_integration 호환)"""
    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = None
    db.query.return_value.filter.return_value.all.return_value = []
    db.add = MagicMock()
    db.commit = MagicMock()
    db.refresh = MagicMock()
    return db


@pytest.fixture
def active_license():
    """유효한 라이센스 Mock"""
    from app.models.models import License
    lic = MagicMock(spec=License)
    lic.status = "active"
    lic.type = "trial"
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=5)
    return lic


@pytest.fixture
def expired_license():
    """만료된 라이센스 Mock"""
    from app.models.models import License
    lic = MagicMock(spec=License)
    lic.status = "active"
    lic.type = "trial"
    lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
    return lic


@pytest.fixture
def locked_license():
    from app.models.models import License
    lic = MagicMock(spec=License)
    lic.status = "locked"
    lic.type = "trial"
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=5)
    return lic


@pytest.fixture
def mock_user():
    from app.models.models import User
    user = MagicMock(spec=User)
    user.id = 1
    user.username = "testuser"
    user.is_active = True
    return user


@pytest.fixture
def mock_account():
    from app.models.models import Account
    acc = MagicMock(spec=Account)
    acc.id = 1
    acc.account_number = "12345678901234"
    acc.user_id = 1
    return acc


# ── Mock price data ─────────────────────────────────────────────────────────

@pytest.fixture
def sample_prices():
    """간단한 가격 시계열 (상승 트렌드)"""
    base = 10000.0
    return [base + i * 10 for i in range(50)]


@pytest.fixture
def sample_prices_flat():
    """횡보 가격"""
    return [10000.0] * 50


@pytest.fixture
def sample_prices_down():
    """하락 가격"""
    base = 15000.0
    return [base - i * 50 for i in range(50)]


# ── 텔레그램 실발송 전역 차단 (2026-07-12) ─────────────────────────────────────
# 사고: .env 의 실 TELEGRAM_BOT_TOKEN 으로 pytest 의 trial-signup 등 테스트가
# 실제 텔레그램 알림을 발사("Trial User" 스팸, 전체 스위트 1회당 다수 건).
# 해결: httpx 의 (Async)Client.send 를 감싸 api.telegram.org 행 요청만 가짜 200으로
# 응답(그 외 트래픽·테스트별 목킹은 그대로). requests 사용처(multi_notification)도 동일.
import httpx as _httpx
import requests as _requests

_TG_HOST = "api.telegram.org"


def _fake_tg_response(request):
    return _httpx.Response(
        200,
        json={"ok": True, "result": {"message_id": 0, "_test_blocked": True}},
        request=request,
    )


@pytest.fixture(autouse=True)
def _block_real_telegram(monkeypatch):
    """모든 테스트에서 텔레그램 실발송 차단 — 성공 응답 모사(호출부 로직은 정상 경로 유지)."""
    _orig_send = _httpx.Client.send
    _orig_async_send = _httpx.AsyncClient.send

    def _guarded_send(self, request, **kw):
        if request.url.host == _TG_HOST:
            return _fake_tg_response(request)
        return _orig_send(self, request, **kw)

    async def _guarded_async_send(self, request, **kw):
        if request.url.host == _TG_HOST:
            return _fake_tg_response(request)
        return await _orig_async_send(self, request, **kw)

    monkeypatch.setattr(_httpx.Client, "send", _guarded_send)
    monkeypatch.setattr(_httpx.AsyncClient, "send", _guarded_async_send)

    # requests 계열 (multi_notification 등)
    _orig_req_send = _requests.Session.send

    def _guarded_req_send(self, prep, **kw):
        if _TG_HOST in (prep.url or ""):
            r = _requests.Response()
            r.status_code = 200
            r._content = b'{"ok": true, "result": {"message_id": 0, "_test_blocked": true}}'
            r.url = prep.url
            return r
        return _orig_req_send(self, prep, **kw)

    monkeypatch.setattr(_requests.Session, "send", _guarded_req_send)
    yield


# ── 거래시간: 테스트는 '장중' 을 가정한다 ─────────────────────────────────
@pytest.fixture(autouse=True)
def _assume_market_open(request, monkeypatch):
    """모의투자 주문 테스트가 장 시간에 좌우되지 않게 한다.

    ★왜 필요해졌나★ 거래시간 게이트를 넣자 기존 테스트 41건이 깨졌다. 코드가
    틀려서가 아니라, 그 테스트들이 **'지금은 장중' 을 말없이 가정**하고 있었기
    때문이다. 새벽에 CI 를 돌리면 주문이 거부돼 체결 로직을 검증할 수 없다.

    그 가정을 여기서 명시적으로 만든다. 거래시간 판정 자체를 보는 테스트는
    ``@pytest.mark.real_market_hours`` 로 빠져나가 실제 규칙을 그대로 쓴다 —
    그렇게 하지 않으면 이 픽스처가 검증 대상을 덮어써 **항상 통과**하게 된다.
    """
    if request.node.get_closest_marker("real_market_hours"):
        return

    from app.services import market_hours as _mh

    def _always_open(market: str, now=None):
        base = _mh.MarketSession(
            market=market, is_open=True, label="정규장",
            next_open=None, schedule="테스트: 장중 가정", caveat="",
        )
        return base

    monkeypatch.setattr(_mh, "session", _always_open)
    monkeypatch.setattr(_mh, "is_open", lambda market, now=None: True)

    # ★거래일도 함께 고정한다★ 장중이라고만 해 두고 거래일은 실제 시각을 쓰면
    #   둘이 어긋난다. '장중' 인데 trading_date 는 '다음 개장일' 을 돌려주고,
    #   그 사이에 자정이 지나면 예약주문이 만료돼 사라진다. 실제로
    #   test_paper_pending_scheduler 가 자정을 넘기며 그렇게 깨졌다(2026-08-25).
    from datetime import datetime as _dt, timedelta as _td, timezone as _tz

    _KST = _tz(_td(hours=9))

    def _fixed_trading_date(market: str, now=None):
        if market in _mh.ALWAYS_OPEN:
            return None            # 24시간 자산군은 거래일 경계가 없다
        return (now or _dt.now(_KST)).astimezone(_KST).strftime("%Y-%m-%d")

    monkeypatch.setattr(_mh, "trading_date", _fixed_trading_date)

    # ★장중 가정의 부작용을 막는다★ 국내 호가 조달은 '장중이면' KIS 를 실제로
    #   두드린다. 위에서 항상 장중으로 만들었으므로, 이 처리가 없으면 **테스트가
    #   실제 KIS API 를 호출**한다 — 실제로 그래서 test_paper_market 이 장중에만
    #   깨졌다. 네트워크·시장 상태에 따라 결과가 갈리는 테스트는 테스트가 아니다.
    #   호가 조달 자체를 보는 테스트는 real_market_hours 로 빠져나가 직접 꾸민다.
    try:
        from app.services import paper_market as _pm
        monkeypatch.setattr(_pm, "_kis_depth", lambda code: None)
        monkeypatch.setattr(_pm, "_from_kis_rest", lambda code: None)
    except Exception:  # noqa: BLE001
        pass

    # 해외주식도 같은 함정 — us_stock 스냅샷이 KIS 를 실제로 두드린다.
    try:
        from app.services import paper_market_global as _pmg

        async def _no_kis_us(code):
            return None

        monkeypatch.setattr(_pmg, "_kis_us_snapshot", _no_kis_us)
    except Exception:  # noqa: BLE001
        pass


@pytest.fixture(autouse=True)
def _reset_lead_spam_guard():
    """홈페이지 신청서 IP 요청 제한 계수를 회차마다 비운다.

    ★왜 필요한가★ `lead_spam_guard` 의 계수는 **프로세스 전역**이다(운영에서 그게
    맞다 — 한 서버가 한 사람을 세야 하니까). 그런데 테스트는 전부 같은 IP
    (`testclient`)로 신청을 내므로, 비우지 않으면 앞 회차가 쓴 몫 때문에 뒤 회차가
    429 를 맞는다. 제한 자체를 끄지는 않는다 — 규칙이 실제로 도는 채로 회차만
    격리한다(끄면 그 경로를 아무도 시험하지 않게 된다).
    """
    from app.services import lead_spam_guard

    lead_spam_guard.reset()
    yield
    lead_spam_guard.reset()


@pytest.fixture(autouse=True)
def _no_real_index_fetch(request, monkeypatch):
    """지수 등락률 조회가 테스트에서 **실제 네트워크(FDR)** 를 때리지 않게 한다.

    ★왜 필요한가★ 장 마감 요약(`default_closing_handler`)과
    `/api/ai/report/closing` 은 이제 코스피·코스닥 종가를 실제로 조회한다.
    막지 않으면 그 테스트들이 FDR 을 부르고, **장 마감·휴장 여부에 따라 결과가
    흔들린다** — 장 끝난 평일에 돌리면 값이 들어오고 새벽에 돌리면 안 들어온다.

    기본값은 「못 쟀다」(=``None``)다. 운영 기본 경로와 같은 모양이라 기존
    테스트의 기대(「미연동」)가 그대로 유지된다. 조회 함수 자체를 검증하는
    테스트는 ``@pytest.mark.real_index_fetch`` 로 빠져나가 실제 구현을 쓴다
    (그 테스트는 `_fdr_read` 를 직접 스텁하므로 네트워크를 때리지 않는다) —
    그렇게 하지 않으면 이 픽스처가 검증 대상을 덮어써 **항상 None** 이 된다.
    """
    if request.node.get_closest_marker("real_index_fetch"):
        return

    from app.services import price_history

    monkeypatch.setattr(
        price_history, "real_index_change_sync", lambda *a, **kw: None
    )
    # 장전 브리핑이 쓰는 「직전 거래일」 조회도 같은 이유로 막는다(2026-09-17).
    monkeypatch.setattr(
        price_history, "real_index_change_last_sync", lambda *a, **kw: None
    )
    # 장 마감 요약은 「오늘 봉이 아직 안 올라왔을 수 있다」며 몇 분간 다시 묻는다
    # (`fetch_index_changes_settled`). 위에서 조회를 막아 두었으므로 그 재시도는
    # 테스트에서 **영원히 못 재는 채로 실제로 잠든다** — 핸들러 테스트 하나가 5분씩
    # 걸린다. 여기서는 «한 번만 보고 만다» 로 줄인다(운영 기본 경로와 같은 모양).
    # 재시도 자체를 검증하는 테스트는 인자로 직접 넘겨 이 값을 쓰지 않는다.
    monkeypatch.setattr(price_history, "CLOSING_INDEX_RETRY_ATTEMPTS", 1)
    monkeypatch.setattr(price_history, "CLOSING_INDEX_RETRY_DELAY_SEC", 0.0)


@pytest.fixture(autouse=True)
def _clear_real_order_gate_window():
    """실자금 문지기의 5초 중복 창은 프로세스 전역이다 — 테스트끼리 같은 주문 본문을 쓰면
    서로를 409 로 막는다(2026-10-28 WO-L1). 테스트마다 비운다."""
    try:
        from app.services import real_order_gate as _g
        _g._recent.clear()
    except Exception:  # noqa: BLE001
        pass
    yield


@pytest.fixture(autouse=True)
def _clear_quote_cache():
    """코인 시세/호가 TTL 캐시(`quote_cache`)도 프로세스 전역이다(2026-11-02, 429 대응).

    테스트가 같은 심볼을 여러 회차에서 반복해서 부르는데(`test_crypto_api.py` 가
    `BTC`·`upbit` 조합을 수십 번 쓴다), 비우지 않으면 앞 회차가 mock 으로 채운
    값을 뒤 회차가 — mock 을 새로 세팅했는데도 — 그대로 돌려받는다. TTL(1.5~2.5초)
    은 운영에서는 짧지만 pytest 전체 스위트보다는 길 수 있어, 회차마다 비운다.
    """
    from app.services import quote_cache as _qc
    _qc.clear()
    yield
    _qc.clear()
