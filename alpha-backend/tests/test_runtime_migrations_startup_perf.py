"""런타임 마이그레이션 기동 지연 (2026-09-07 실장애) — 회귀 방지.

★실제로 겪은 일★ PENDING_COLUMNS 가 85개 항목(테이블은 10개뿐)까지 늘었는데,
옛 코드는 항목마다 `inspect(engine).get_table_names()` + `get_columns(table)`
를 새로 물었다 — 최대 170회의 DB 왕복. 재배포 때마다 이 왕복이 쌓여 기동이
3분 가까이 멎었고(2026-09-05~07 사이 4번의 재배포 실측: 2:54~3:12), 그동안
uvicorn 이 포트를 못 열어 `/health` 조차 응답하지 않아 실제 서비스가 끊겼다.

여기서 붙드는 것: 테이블 목록은 **한 번**, 테이블별 컬럼 목록은 **테이블당
한 번만** 물어야 한다 — 항목 수(85)가 아니라 테이블 수(10)에 비례해야 한다.
"""
from __future__ import annotations

from sqlalchemy import create_engine, inspect
from sqlalchemy.pool import StaticPool

from app.db.runtime_migrations import PENDING_COLUMNS, apply_runtime_migrations


def _make_sqlite_engine():
    return create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )


def test_pending_columns_reuses_few_tables():
    """전제 확인 — 85개 항목이 10개 테이블에 몰려 있다(그래서 캐싱이 값을 낸다)."""
    tables = {t for (t, _c, _d) in PENDING_COLUMNS}
    assert len(PENDING_COLUMNS) >= 50          # 앞으로도 계속 늘어날 항목 수
    assert len(tables) < len(PENDING_COLUMNS) / 2  # 테이블은 항목 수의 절반도 안 된다


def test_get_columns_called_once_per_table_not_per_entry(monkeypatch):
    """★핵심 회귀 방지★ get_columns() 호출 횟수가 PENDING_COLUMNS 길이가 아니라
    유니크 테이블 개수만큼만 나가야 한다 — 이게 3분 지연을 없앤 그 캐싱이다."""
    engine = _make_sqlite_engine()
    # 대상 테이블을 전부 실제로 만들어 둔다(테스트가 스키마 자체를 검증하진 않음).
    tables = {t for (t, _c, _d) in PENDING_COLUMNS}
    with engine.begin() as conn:
        for t in tables:
            conn.exec_driver_sql(f"CREATE TABLE {t} (id INTEGER PRIMARY KEY)")

    from sqlalchemy.engine.reflection import Inspector
    call_count = {"get_columns": 0, "get_table_names": 0}
    orig_get_columns = Inspector.get_columns
    orig_get_table_names = Inspector.get_table_names

    def counted_get_columns(self, table_name, *a, **kw):
        call_count["get_columns"] += 1
        return orig_get_columns(self, table_name, *a, **kw)

    def counted_get_table_names(self, *a, **kw):
        call_count["get_table_names"] += 1
        return orig_get_table_names(self, *a, **kw)

    monkeypatch.setattr(Inspector, "get_columns", counted_get_columns)
    monkeypatch.setattr(Inspector, "get_table_names", counted_get_table_names)

    apply_runtime_migrations(engine)

    # 옛 코드라면 get_table_names 가 85회, get_columns 가 최대 85회 나갔다.
    # 새 코드는 각각 한 자릿수(테이블 수 근방)여야 한다 — 항목 수(85)에 비례하면 회귀.
    assert call_count["get_table_names"] <= 3, \
        f"get_table_names가 {call_count['get_table_names']}회 호출됨 — 캐싱이 깨졌다"
    assert call_count["get_columns"] <= len(tables) + 2, \
        f"get_columns가 {call_count['get_columns']}회 호출됨(테이블 {len(tables)}개인데) — 항목마다 다시 묻고 있다"

    engine.dispose()


def test_apply_runtime_migrations_still_adds_missing_columns():
    """캐싱을 넣었다고 실제 동작(컬럼 추가)까지 생략되면 안 된다 — 결과는 그대로."""
    engine = _make_sqlite_engine()
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")

    apply_runtime_migrations(engine, pending=(("users", "telegram_chat_id", "telegram_chat_id VARCHAR(64)"),))

    cols = {c["name"] for c in inspect(engine).get_columns("users")}
    assert "telegram_chat_id" in cols
    engine.dispose()


def test_same_table_multiple_columns_only_one_lookup(monkeypatch):
    """같은 테이블에 컬럼 3개를 추가해도 get_columns 는 한 번만 나가야 한다."""
    engine = _make_sqlite_engine()
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE t (id INTEGER PRIMARY KEY)")

    from sqlalchemy.engine.reflection import Inspector
    calls = {"n": 0}
    orig = Inspector.get_columns

    def counted(self, table_name, *a, **kw):
        calls["n"] += 1
        return orig(self, table_name, *a, **kw)

    monkeypatch.setattr(Inspector, "get_columns", counted)

    apply_runtime_migrations(engine, pending=(
        ("t", "a", "a VARCHAR(10)"),
        ("t", "b", "b VARCHAR(10)"),
        ("t", "c", "c VARCHAR(10)"),
    ))

    assert calls["n"] == 1
    cols = {c["name"] for c in inspect(engine).get_columns("t")}
    assert {"a", "b", "c"}.issubset(cols)
    engine.dispose()
