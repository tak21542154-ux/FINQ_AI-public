"""정수 칸 → 실수 칸 넓히기 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴″, 2026-09-05).

★이 테스트가 무엇을 못 하는지 먼저 적는다(§178)★
고객이 실제로 겪는 손실은 **운영 Postgres 에서만** 난다 — `integer` 칸에 0.5 를
대입하면 반올림되어 0 이 된다. 로컬·CI 는 SQLite 이고, SQLite 의 `INTEGER` 는
저장 타입이 아니라 affinity 라 소수를 그대로 담는다(아래 첫 테스트가 그 사실을
직접 잰다). 그래서 **고객이 겪는 그 손실 자체는 여기서 재현할 수 없다** — 아래
어떤 테스트도 운영에서 0.5 가 0 이 되는 것을 보여 주지 못한다.
(다만 `test_holding_quantity_column_is_float` 는 고치기 전 모델에서 실제로 빨개진다 —
계약은 붙들지만 그것이 운영의 반올림을 잰 것은 아니다.)
여기서 붙드는 것은 두 가지다:
  ① 모델 계약 — `Holding.quantity` 가 실수 칸이라는 것
  ② 마이그레이션이 idempotent 하고, 방언을 보고, 실패해도 기동을 안 막는다는 것
"""
from __future__ import annotations

import sqlite3

from sqlalchemy import Float, Integer, create_engine, inspect, text

from app.db.runtime_migrations import (
    WIDEN_TO_FLOAT,
    _widen_column_to_float,
    apply_runtime_migrations,
)
from app.models.models import Holding


def test_sqlite_integer_is_affinity_not_storage():
    """왜 SQLite 에서는 손댈 것이 없는지 — 지어내지 않고 직접 잰다."""
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE h (id INTEGER PRIMARY KEY, quantity INTEGER DEFAULT 0)")
    conn.execute("INSERT INTO h (quantity) VALUES (?)", (0.5,))
    conn.execute("INSERT INTO h (quantity) VALUES (?)", (6.99451991,))
    rows = conn.execute("SELECT quantity, typeof(quantity) FROM h ORDER BY id").fetchall()
    assert rows == [(0.5, "real"), (6.99451991, "real")]


def test_holding_quantity_column_is_float():
    """모델 계약 — 누적기가 써 넣는 실수를 담을 수 있어야 한다."""
    col = Holding.__table__.c.quantity
    assert isinstance(col.type, Float)
    assert not isinstance(col.type, Integer)


def test_holdings_quantity_is_registered_for_widening():
    assert ("holdings", "quantity") in WIDEN_TO_FLOAT


def test_widen_is_noop_on_sqlite_and_keeps_the_fraction():
    """SQLite 에서는 DDL 을 쏘지 않고, 소수는 그대로 남는다."""
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE holdings (id INTEGER PRIMARY KEY, quantity INTEGER)"))
        conn.execute(text("INSERT INTO holdings (quantity) VALUES (0.5)"))

    _widen_column_to_float(engine, "holdings", "quantity")

    with engine.begin() as conn:
        assert conn.execute(text("SELECT quantity FROM holdings")).scalar() == 0.5
    # 칸은 그대로 — SQLite 는 넓힐 필요가 없다(위 실측).
    assert inspect(engine).get_columns("holdings")[1]["name"] == "quantity"


def test_widen_skips_missing_table_and_column():
    """없는 테이블·없는 칸에 DDL 을 쏘지 않는다(create_all 이 만들 자리다)."""
    engine = create_engine("sqlite://")
    _widen_column_to_float(engine, "holdings", "quantity")  # 테이블 없음
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE holdings (id INTEGER PRIMARY KEY)"))
    _widen_column_to_float(engine, "holdings", "quantity")  # 칸 없음
    assert [c["name"] for c in inspect(engine).get_columns("holdings")] == ["id"]


def test_widen_is_idempotent_on_already_float_column():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE holdings (id INTEGER PRIMARY KEY, quantity FLOAT)"))
        conn.execute(text("INSERT INTO holdings (quantity) VALUES (0.5)"))
    for _ in range(3):
        _widen_column_to_float(engine, "holdings", "quantity")
    with engine.begin() as conn:
        assert conn.execute(text("SELECT quantity FROM holdings")).scalar() == 0.5


def test_widen_failure_does_not_raise():
    """마이그레이션 실패가 서버 기동을 막으면 안 된다."""
    class _Boom:
        dialect = type("D", (), {"name": "postgresql"})()

    _widen_column_to_float(_Boom(), "holdings", "quantity")  # inspect() 가 터진다 → 경고만


def test_apply_runtime_migrations_runs_widening(monkeypatch):
    seen: list[tuple[str, str]] = []
    monkeypatch.setattr(
        "app.db.runtime_migrations._widen_column_to_float",
        lambda engine, table, column: seen.append((table, column)),
    )
    monkeypatch.setattr(
        "app.db.runtime_migrations._fix_paper_account_unique", lambda engine: None
    )
    engine = create_engine("sqlite://")
    apply_runtime_migrations(engine, pending=())
    assert seen == list(WIDEN_TO_FLOAT)
