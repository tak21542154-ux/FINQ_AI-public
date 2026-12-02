"""포트폴리오 종합 API 가드 + 환율 + aggregator 테스트 (v10.4 — 2026-05-14)."""
import os
import pytest
from fastapi.testclient import TestClient

import main
from app.services.fx_rate import get_usd_krw, to_krw, detect_currency

client = TestClient(main.app)


def test_fx_public():
    """환율 조회는 인증 불필요 — 모바일/데스크톱 모두 사용."""
    r = client.get("/api/fx")
    assert r.status_code == 200
    body = r.json()
    assert "usd_krw" in body
    assert body["usd_krw"] > 0


def test_portfolio_summary_requires_auth():
    r = client.get("/api/portfolio/summary")
    assert r.status_code in (401, 403)


def test_admin_global_requires_admin():
    r = client.get("/api/admin/portfolio/global")
    assert r.status_code in (401, 403)


def test_fx_rate_env_override(monkeypatch):
    """ENV 가 있으면 즉시 반영."""
    monkeypatch.setenv("FX_USD_KRW", "1500")
    assert get_usd_krw() == 1500.0


def test_to_krw_conversion(monkeypatch):
    monkeypatch.setenv("FX_USD_KRW", "1400")
    assert to_krw(100, "USD") == 140_000
    assert to_krw(100, "USDT") == 140_000
    assert to_krw(100_000, "KRW") == 100_000


def test_detect_currency():
    assert detect_currency("stock") == "KRW"
    assert detect_currency("us_stock") == "USD"
    assert detect_currency("crypto") == "KRW"
    assert detect_currency("spot") == "USDT"
    assert detect_currency("futures") == "USDT"


# ─────────────────────────────────────────────────────────────────────────────
# 「가동 중」 판정 — 폰 「통합 포트폴리오」의 초록 점·「가동 N」 이 읽는 그 칸
#
# ★왜 생겼나(2026-10-08 · 조각 ᵈʳᵛ-ᵖᶠʳᵘⁿⁿⁱⁿᵍ)★
# `build_user_portfolio` 는 `getattr(inst, "is_running", False)` 로 가동 여부를
# 셌는데 `TradingInstance` 에는 **그런 칸이 없다**(`models.py` · 그리고
# `db/runtime_migrations.py` 의 `trading_instances` 추가 칸 넷에도 없다).
# ⟹ 모든 고객·모든 계좌가 언제나 `is_running=False` 였고 `running_count` 는 0 이었다.
# 아래 셋은 그 거짓이 되살아나면 빨강이 된다.
# ─────────────────────────────────────────────────────────────────────────────

class _FakeQuery:
    def __init__(self, rows, scalar=0):
        self._rows, self._scalar = rows, scalar

    def filter(self, *a, **k):
        return self

    def all(self):
        return self._rows

    def scalar(self):
        return self._scalar


class _FakeDB:
    """`build_user_portfolio` 가 던지는 세 질의만 답한다.

    ⑴ `query(TradingInstance)` → 인스턴스 목록
    ⑵ `query(ScheduledStrategy)` → 오늘 청산 목록(여기선 0건)
    ⑶ `query(func.count(...))` → 개수(여기선 0)
    """

    def __init__(self, instances):
        self._instances = instances

    def query(self, *entities):
        from app.models.models import TradingInstance
        ent = entities[0]
        if ent is TradingInstance:
            return _FakeQuery(self._instances)
        if not isinstance(ent, type):      # func.count(...) 는 클래스가 아니다
            return _FakeQuery([], scalar=0)
        return _FakeQuery([])


def _inst(inst_id, status, asset_class="stock"):
    """실제 ORM 객체와 **같은 칸만** 가진 가짜 인스턴스.

    ★`total_asset`·`available_cash`·`is_running` 을 일부러 안 넣는다★
    실제 `TradingInstance` 에도 없는 칸이라, 넣으면 이 테스트가 운영에 없는
    사실을 전제하게 된다(§178).
    """
    from types import SimpleNamespace
    return SimpleNamespace(
        id=inst_id,
        name=f"계좌{inst_id}",
        broker_type="kiwoom",
        asset_class=asset_class,
        account_no="00000000",
        is_mock=True,
        status=status,
    )


def _portfolio(instances):
    from app.services.portfolio_aggregator import build_user_portfolio
    from types import SimpleNamespace
    return build_user_portfolio(_FakeDB(instances), SimpleNamespace(id=1))


def test_portfolio_running_counts_status_running():
    """`status == "running"` 인 계좌만 가동으로 센다 — 종전엔 언제나 0 이었다."""
    body = _portfolio([
        _inst(1, "running"),
        _inst(2, "stopped"),
        _inst(3, "running"),
    ])
    assert body["summary"]["instance_count"] == 3
    assert body["summary"]["running_count"] == 2
    assert [r["is_running"] for r in body["instances"]] == [True, False, True]
    assert body["by_asset_class"]["stock"]["running"] == 2


def test_portfolio_running_excludes_paused_and_error():
    """`paused`·`error` 는 가동이 아니다 — 운영자 화면과 같은 잣대다."""
    body = _portfolio([
        _inst(1, "paused"),
        _inst(2, "error"),
        _inst(3, None),
    ])
    assert body["summary"]["running_count"] == 0
    assert all(r["is_running"] is False for r in body["instances"])


def test_portfolio_running_matches_admin_monitor_rule():
    """자산군이 갈려도 자산군별 `running` 이 따로따로 맞는다."""
    body = _portfolio([
        _inst(1, "running", "stock"),
        _inst(2, "running", "crypto"),
        _inst(3, "stopped", "crypto"),
    ])
    assert body["summary"]["running_count"] == 2
    assert body["by_asset_class"]["stock"]["running"] == 1
    assert body["by_asset_class"]["crypto"]["running"] == 1
    assert body["by_asset_class"]["crypto"]["count"] == 2
