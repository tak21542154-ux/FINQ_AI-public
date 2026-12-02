"""브리지 push 의 주인 찾기 — 남의 체결이 남에게 가지 않는다 (2026-09-30).

★이 시험이 못 박는 사실★ 앞 조각(`test_bridge_push_scope.py`)이 `chejan`·`balance` 를
전체 방송에서 뗐지만 **주인을 아는 자리가 0곳**이라 그 둘은 아무에게도 가지 않았다.
이제 릴레이 `register` 가 계좌번호로 주인을 풀어 그 사람에게만 보낸다.

★가장 중요한 갈래는 «보내는 쪽»이 아니라 «안 보내는 쪽»이다★ 계좌번호가 서로 다른
user 여러 명에 걸려 있으면 하나를 고르지 않는다 — 고르는 순간 남의 주문번호·수량·
단가가 남에게 간다.
"""
import pytest

from app.ws.bridge_push_owner import (
    MIN_ACCOUNT_DIGITS,
    RESOLVE_AMBIGUOUS,
    RESOLVE_LOOKUP_FAILED,
    RESOLVE_NOT_FOUND,
    RESOLVE_NO_ACCOUNT,
    RESOLVE_OK,
    account_keys,
    in_mask,
    normalize_account_no,
    owner_candidates,
    pick_owner,
    query_in_list,
    resolve_bridge_owner,
)


# ── 계좌번호 정규화(순수 함수) ──────────────────────────────────

@pytest.mark.parametrize("raw,expected", [
    ("8012345678", "8012345678"),      # 키움 10자리 원문
    ("80123456-78", "8012345678"),     # 하이픈 표기 → 같은 계좌로 본다
    (" 8012345678 ", "8012345678"),    # 앞뒤 공백
    ("8012345678", "8012345678"),
])
def test_normalize_keeps_digits_only(raw, expected):
    assert normalize_account_no(raw) == expected


@pytest.mark.parametrize("raw", [None, "", "  ", "bridge-default", "0", "1234567"])
def test_normalize_rejects_non_account_values(raw):
    """★계좌번호가 아닌 값으로 주인을 찾지 않는다★

    `bridge_id` 기본값(`bridge-default`)이나 짧은 숫자로 DB 를 뒤지면 엉뚱한 사람이
    후보로 잡힌다. 최소 자릿수 미달은 «계좌번호 없음»으로 본다.
    """
    assert normalize_account_no(raw) == ""


def test_min_digits_is_the_boundary():
    assert normalize_account_no("1" * (MIN_ACCOUNT_DIGITS - 1)) == ""
    assert normalize_account_no("1" * MIN_ACCOUNT_DIGITS) == "1" * MIN_ACCOUNT_DIGITS


def test_account_keys_uses_both_account_no_and_accounts():
    """브리지는 대표 계좌와 OCX 계좌 목록을 둘 다 준다 — 둘 다 쓴다."""
    keys = account_keys("8012345678", ["8012345678", "8099998888", "", None])
    assert keys == {"8012345678", "8099998888"}


def test_account_keys_empty_when_nothing_usable():
    assert account_keys(None, None) == set()
    assert account_keys("bridge-default", []) == set()


# ── DB IN 목록(순수 함수) ───────────────────────────────────────

def test_query_in_list_includes_raw_and_normalized():
    """DB 에 하이픈 표기로 적혀 있을 수 있으므로 원문도 묻는다."""
    got = query_in_list("80123456-78", None)
    assert "80123456-78" in got and "8012345678" in got


def test_query_in_list_skips_non_accounts():
    assert query_in_list("bridge-default", ["x"]) == []


# ── 주인 판정(순수 함수 · 이 파일의 핵심) ───────────────────────

def test_pick_owner_single_candidate():
    assert pick_owner({7}) == (RESOLVE_OK, 7)


def test_pick_owner_refuses_to_choose_when_ambiguous():
    """★여러 명이면 «아무에게도» 안 보낸다★

    다수결도 첫 행도 쓰지 않는다 — 고르면 남의 체결이 남에게 간다.
    """
    reason, user_id = pick_owner({7, 9})
    assert reason == RESOLVE_AMBIGUOUS
    assert user_id is None


def test_pick_owner_not_found_is_not_ambiguous():
    assert pick_owner(set()) == (RESOLVE_NOT_FOUND, None)


def test_pick_owner_no_account_is_distinguished_from_not_found():
    """사유를 구분해야 운영에서 «계좌를 못 받았다» 와 «주인이 없다» 를 가른다."""
    assert pick_owner(set(), had_keys=False) == (RESOLVE_NO_ACCOUNT, None)


# ── 행 맞춤(순수 함수) ──────────────────────────────────────────

def test_owner_candidates_matches_across_notations():
    rows = [(7, "80123456-78"), (9, "8099998888")]
    assert owner_candidates(rows, {"8012345678"}) == {7}


def test_owner_candidates_two_users_on_one_account():
    rows = [(7, "8012345678"), (9, "8012345678")]
    assert owner_candidates(rows, {"8012345678"}) == {7, 9}


def test_owner_candidates_ignores_broken_rows():
    rows = [None, (None, "8012345678"), (7,), ("x", "8012345678"), (7, "8012345678")]
    assert owner_candidates(rows, {"8012345678"}) == {7}


def test_owner_candidates_without_keys_matches_nothing():
    assert owner_candidates([(7, "8012345678")], set()) == set()


# ── 조회 글루(가짜 세션) ────────────────────────────────────────

class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *_a, **_k):
        return self

    def all(self):
        return self._rows


class _FakeDb:
    """두 표를 순서대로 돌려주는 가짜 세션 (TradingInstance → BrokerCredential)."""

    def __init__(self, *row_sets):
        self._row_sets = list(row_sets)
        self.closed = False
        self.queries = 0

    def query(self, *_cols):
        self.queries += 1
        rows = self._row_sets.pop(0) if self._row_sets else []
        return _FakeQuery(rows)

    def close(self):
        self.closed = True


class _ExplodingDb:
    def query(self, *_a, **_k):
        raise RuntimeError("quota exceeded")


def test_resolve_finds_owner_from_trading_instance():
    reason, user_id = resolve_bridge_owner(
        "8012345678", None, db=_FakeDb([(7, "8012345678")], []))
    assert (reason, user_id) == (RESOLVE_OK, 7)


def test_resolve_finds_owner_from_broker_credential():
    """인스턴스를 아직 안 만들었어도 증권사 인증정보로 주인을 찾는다."""
    reason, user_id = resolve_bridge_owner(
        "8012345678", None, db=_FakeDb([], [(7, "8012345678")]))
    assert (reason, user_id) == (RESOLVE_OK, 7)


def test_resolve_same_user_in_both_tables_is_not_ambiguous():
    reason, user_id = resolve_bridge_owner(
        "8012345678", None,
        db=_FakeDb([(7, "8012345678")], [(7, "80123456-78")]))
    assert (reason, user_id) == (RESOLVE_OK, 7)


def test_resolve_two_users_sends_to_nobody():
    """★두 표가 서로 다른 주인을 가리키면 아무에게도 안 보낸다★"""
    reason, user_id = resolve_bridge_owner(
        "8012345678", None, db=_FakeDb([(7, "8012345678")], [(9, "8012345678")]))
    assert reason == RESOLVE_AMBIGUOUS
    assert user_id is None


def test_resolve_no_account_does_not_touch_db():
    """★계좌번호가 없으면 DB 를 아예 묻지 않는다★ 엉뚱한 후보를 만들지 않는다."""
    db = _FakeDb([(7, "8012345678")], [])
    reason, user_id = resolve_bridge_owner("bridge-default", [], db=db)
    assert (reason, user_id) == (RESOLVE_NO_ACCOUNT, None)
    assert db.queries == 0


def test_resolve_not_found_when_no_row_matches():
    reason, user_id = resolve_bridge_owner(
        "8012345678", None, db=_FakeDb([], []))
    assert (reason, user_id) == (RESOLVE_NOT_FOUND, None)


def test_resolve_survives_db_failure():
    """★운영 DB 가 쿼터 초과로 죽어 있어도 릴레이는 살아 있어야 한다★

    조회가 터지면 주인은 None — 사유 push 는 안 나가고 시세는 종전대로 흐른다.
    """
    reason, user_id = resolve_bridge_owner("8012345678", None, db=_ExplodingDb())
    assert (reason, user_id) == (RESOLVE_LOOKUP_FAILED, None)


def test_resolve_does_not_close_a_session_it_did_not_open():
    db = _FakeDb([(7, "8012345678")], [])
    resolve_bridge_owner("8012345678", None, db=db)
    assert db.closed is False


# ── 로그 위생 ───────────────────────────────────────────────────

def test_in_mask_does_not_leak_full_account_no():
    """★계좌번호 원문을 로그에 남기지 않는다★ (`trade_log` 의 마스킹 규칙과 같은 등급)"""
    masked = in_mask({"8012345678"})
    assert "8012345678" not in masked
    assert masked.startswith("8012") and masked.endswith("78")


def test_in_mask_empty():
    assert in_mask(set()) == "(없음)"
