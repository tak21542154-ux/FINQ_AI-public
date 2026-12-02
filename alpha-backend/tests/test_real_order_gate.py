"""실자금 수동 주문 문지기 — 라이선스·한도·중복 (WO-L1 / Q-173, 2026-10-28)."""
import inspect
from types import SimpleNamespace

import pytest

from app.services import real_order_gate as g


@pytest.fixture(autouse=True)
def _clear_recent():
    g._recent.clear()
    yield
    g._recent.clear()


def test_mock_passes_everything(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: False)
    g.check_real_order(None, user_id=1, is_mock=True, side="buy", amount_krw=10**9, dup_key=("k",))
    g.check_real_order(None, user_id=1, is_mock=True, side="buy", dup_key=("k",))


def test_sell_is_not_blocked_by_license(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: False)
    g.check_real_order(None, user_id=1, is_mock=False, side="sell", amount_krw=10**9)


def test_expired_license_blocks_buy_403(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: False)
    with pytest.raises(g.RealOrderBlocked) as e:
        g.check_real_order(None, user_id=1, is_mock=False, side="buy", amount_krw=1000)
    assert e.value.status_code == 403 and "라이선스" in e.value.detail


def test_duplicate_within_window_409():
    key = ("inst", 1, 5, "005930", "buy", "limit", 1.0, 50000.0)
    g.check_real_order(None, user_id=1, is_mock=False, side="sell", dup_key=key)
    with pytest.raises(g.RealOrderBlocked) as e:
        g.check_real_order(None, user_id=1, is_mock=False, side="sell", dup_key=key)
    assert e.value.status_code == 409


def test_per_stock_and_daily_limits(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: True)

    class Q:
        def __init__(self, lic): self.lic = lic
        def filter(self, *a): return self
        def order_by(self, *a): return self
        def first(self): return self.lic

    class DB:
        def __init__(self, lic): self.lic = lic
        def query(self, *a): return Q(self.lic)

    # 한도 «숫자» 는 사업 결정이라 표(order_validator.DEFAULT_LIMITS)에만 둔다 —
    # 여기서 다시 적으면 결정이 바뀔 때마다 이 시험이 거짓 실패한다(2026-11-15 실측:
    # 체험 일일 한도 1,000,000 -> 10,000,000 결정 뒤 이 시험이 red 였다).
    from app.middleware.order_validator import limits_for_license_type
    lim = limits_for_license_type("trial")[0]
    used = lim["daily"] - 100_000.0

    monkeypatch.setattr("app.services.daily_buy_usage.daily_buy_used_krw",
                        lambda db, u, *a, **k: used)
    db = DB(SimpleNamespace(type="trial"))
    with pytest.raises(g.RealOrderBlocked) as e:  # 종목당 상한 초과
        g.check_real_order(db, user_id=1, is_mock=False, side="buy",
                           amount_krw=lim["per_stock"] + 1)
    assert e.value.status_code == 400 and "종목당" in e.value.detail
    with pytest.raises(g.RealOrderBlocked) as e2:  # 일일 누적 초과 (used + 200k)
        g.check_real_order(db, user_id=1, is_mock=False, side="buy", amount_krw=200_000)
    assert "일일" in e2.value.detail
    g.check_real_order(db, user_id=1, is_mock=False, side="buy", amount_krw=50_000)


def test_unknown_amount_skips_limit_but_not_license(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: True)
    g.check_real_order(None, user_id=1, is_mock=False, side="buy", amount_krw=None)


def test_limit_lookup_failure_is_fail_open(monkeypatch):
    monkeypatch.setattr("app.services.license_service.is_license_valid", lambda db, u: True)

    class DB:
        def query(self, *a): raise RuntimeError("db down")

    g.check_real_order(DB(), user_id=1, is_mock=False, side="buy", amount_krw=10**9)


def test_routes_are_wired():
    from app.api.routes import instances, crypto
    assert "check_real_order" in inspect.getsource(instances.place_order_on_instance)
    assert "check_real_order" in inspect.getsource(crypto.place_order)
    assert "check_real_order" in inspect.getsource(crypto.start_strategy)
