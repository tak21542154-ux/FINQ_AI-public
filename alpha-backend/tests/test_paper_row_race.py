"""모의투자 계좌 행 생성 경합 + DB 잠금 상한 (2026-10-28 운영 멎음 사고 — 감시견 덤프로 확정)."""
from types import SimpleNamespace

from sqlalchemy.exc import IntegrityError

from app.services import paper_trading_service as svc
from app.db.database import build_engine_kwargs


def test_row_recovers_from_concurrent_insert(monkeypatch):
    """flush 가 유니크 위반으로 넘어지면 롤백 뒤 남이 만든 행을 읽어 돌려준다."""
    other = SimpleNamespace(user_id=7, market="kr_stock", state={})
    calls = {"select": 0, "rollback": 0}

    def fake_select(db, uid, m):
        calls["select"] += 1
        return None if calls["select"] == 1 else other
    monkeypatch.setattr(svc, "_select_row", fake_select)

    class DB:
        def add(self, r): pass
        def flush(self): raise IntegrityError("INSERT", {}, Exception("duplicate key"))
        def rollback(self): calls["rollback"] += 1
    row = svc._row(DB(), 7, "kr_stock")
    assert row is other
    assert calls["rollback"] == 1 and calls["select"] == 2


def test_row_reraises_when_nobody_made_it(monkeypatch):
    monkeypatch.setattr(svc, "_select_row", lambda db, u, m: None)
    class DB:
        def add(self, r): pass
        def flush(self): raise IntegrityError("INSERT", {}, Exception("x"))
        def rollback(self): pass
    try:
        svc._row(DB(), 1, "kr_stock")
        raise AssertionError("예외가 올라와야 한다")
    except IntegrityError:
        pass


def test_async_paths_do_not_touch_db_on_loop_thread():
    """async 함수 안에서 동기 load/save 를 직접 부르지 않는다(소스 대조)."""
    import inspect, re
    src = inspect.getsource(svc)
    parts = re.split(r"(?m)^(?=(?:async )?def )", src)
    for part in parts:
        if part.startswith("async def ") and not part.startswith(("async def _load_async", "async def _save_async")):
            assert not re.search(r"(?<![\w.])load_account\(", part), part[:60]
            assert not re.search(r"(?<![\w.])save_account\(", part), part[:60]


def test_postgres_engine_has_lock_and_statement_timeout(monkeypatch):
    monkeypatch.setenv("ALPHA_DB_LOCK_TIMEOUT_MS", "5000")
    kw = build_engine_kwargs("postgresql://u:p@h/db")
    opts = kw["connect_args"]["options"]
    assert "lock_timeout=5000" in opts and "statement_timeout=" in opts
    assert "options" not in build_engine_kwargs("sqlite:///x.db")["connect_args"]
