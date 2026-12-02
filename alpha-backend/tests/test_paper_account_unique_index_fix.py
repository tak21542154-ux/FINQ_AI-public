"""모의투자 코인 계좌 IntegrityError 재발 방지 (2026-11-14 운영 실측).

운영 DB 에는 복합 UNIQUE(user_id, market) 는 이미 있었는데, 옛 모델이 남긴
**유니크 인덱스** `ix_paper_account_states_user_id` 가 그대로 남아 있었다.
`get_unique_constraints` 는 유니크 인덱스를 보지 못해 마이그레이션이 매 기동마다
"이미 고쳐짐" 으로 빠져나갔고, 국내주식 계좌가 있는 회원의 코인 계좌 INSERT 가
매번 UniqueViolation 으로 터졌다(계좌·성과·체결 500).
"""
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

from app.db.runtime_migrations import _fix_paper_account_unique


def _make_prod_shaped_table(engine):
    """운영과 같은 모양 — 복합 제약 + user_id 단독 유니크 인덱스."""
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY)"))
        conn.execute(text("INSERT INTO users (id) VALUES (22)"))
        conn.execute(text("""
            CREATE TABLE paper_account_states (
                id INTEGER NOT NULL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                market VARCHAR(20) NOT NULL DEFAULT 'kr_stock',
                state JSON NOT NULL,
                created_at TIMESTAMP,
                updated_at TIMESTAMP,
                CONSTRAINT uq_paper_account_user_market UNIQUE (user_id, market)
            )
        """))
        conn.execute(text(
            "CREATE UNIQUE INDEX ix_paper_account_states_user_id "
            "ON paper_account_states (user_id)"))
        conn.execute(text(
            "INSERT INTO paper_account_states (user_id, market, state) "
            "VALUES (22, 'kr_stock', '{}')"))


def _insert_crypto(engine):
    with engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO paper_account_states (user_id, market, state) "
            "VALUES (22, 'crypto', '{}')"))


def test_prod_shape_reproduces_failure_before_fix():
    engine = create_engine("sqlite://")
    _make_prod_shaped_table(engine)
    with pytest.raises(IntegrityError):
        _insert_crypto(engine)


def test_fix_drops_legacy_unique_index_even_when_composite_exists():
    engine = create_engine("sqlite://")
    _make_prod_shaped_table(engine)

    _fix_paper_account_unique(engine)

    # 같은 회원의 두 번째 자산군 계좌가 이제 만들어진다.
    _insert_crypto(engine)

    idx = {i["name"]: i for i in inspect(engine).get_indexes("paper_account_states")}
    # 조회용 인덱스는 남되 유니크는 아니다.
    assert "ix_paper_account_states_user_id" in idx
    assert not idx["ix_paper_account_states_user_id"]["unique"]

    # 같은 (user, market) 중복은 여전히 막힌다.
    with pytest.raises(IntegrityError):
        _insert_crypto(engine)


def test_fix_is_idempotent():
    engine = create_engine("sqlite://")
    _make_prod_shaped_table(engine)
    _fix_paper_account_unique(engine)
    _fix_paper_account_unique(engine)
    _insert_crypto(engine)
