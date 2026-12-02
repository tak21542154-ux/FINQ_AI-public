"""봇이 «돌던 중» 에 서버가 내려가면 아무 기록도 남지 않던 자리
(BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ 가 남긴 조각 ⓐ).

근거(2026-09-06 회차 실측 — 추측 0건, 소스로 셌다):
· 조각 26·28 이 남기는 기록은 **정지가 일어나는 자리에서** 쓴다 —
  엔진 훅(`_record_halt_to_db`)과 정지 라우트(`_record_user_stop`) 둘뿐이다.
· 프로세스가 죽는 순간(Render 슬립·배포·크래시)에는 그 두 자리를 지나지 않는다.
  → 재시작 뒤 `GET /status` 는 `snapshot: null` · `last_halt: null` 을 준다.
  화면에서 「돌다가 내려갔다」와 「한 번도 안 켰다」가 똑같이 아무 말 없음이었다.
· 내려가는 순간 청산은 일어나지 않는다 — 그때 열려 있던 포지션은 거래소에
  실자금으로 남는다. 고객이 알아야 하는 자리다.

라우트 함수를 직접 부른다 — 검증 대상은 **가동 표식을 남기고 되읽는 부분**뿐이다.
"""
from __future__ import annotations

from app.api.routes import sniper as sniper_routes


class _Row:
    def __init__(self, instance_id=1, extra=None):
        self.instance_id = instance_id
        self.extra_settings = extra


class _FakeQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *_a, **_k):
        return self

    def first(self):
        return self._row


class _FakeDb:
    def __init__(self, row):
        self._row = row
        self.commits = 0
        self.rollbacks = 0

    def query(self, *_a, **_k):
        return _FakeQuery(self._row)

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


# ── 표식을 남긴다 ──────────────────────────────────────────────────────────

def test_start_marks_this_process_and_keeps_other_settings():
    row = _Row(extra={"keep_me": 1})
    db = _FakeDb(row)
    sniper_routes._mark_running(db, row)
    mark = row.extra_settings["running_since"]
    assert mark["process"] == sniper_routes._PROCESS_TOKEN
    assert isinstance(mark["at"], str) and mark["at"]
    assert row.extra_settings["keep_me"] == 1
    assert db.commits == 1


def test_mark_running_survives_a_broken_extra_settings():
    """표식을 못 남겨도 시작은 성공이다 — 봇은 이미 떠 있다(§178)."""
    row = _Row(extra="notadict")
    db = _FakeDb(row)
    sniper_routes._mark_running(db, row)  # 예외를 밖으로 내지 않는다
    assert row.extra_settings["running_since"]["process"] == sniper_routes._PROCESS_TOKEN


# ── 되읽는다 ───────────────────────────────────────────────────────────────

def _other_process_mark(at="2026-09-06T01:00:00+00:00"):
    return {"running_since": {"at": at, "process": "some-older-process"}}


def test_restart_while_running_is_reported():
    rec = sniper_routes._read_last_halt(_Row(extra=_other_process_mark()))
    assert rec is not None
    assert rec["halted_reason"] == "server_restarted"
    assert rec["started_at"] == "2026-09-06T01:00:00+00:00"
    # ★언제 내려갔는지·무엇이 남았는지는 모른다 — 지어내지 않는다★
    assert rec["at"] is None
    assert rec["open_positions"] is None
    assert rec["pnl_today"] is None and rec["trades_total"] is None
    assert rec["config"] is None


def test_same_process_says_nothing():
    """★멀쩡히 돌던 봇을 죽었다고 말하지 않는다★ 서버가 안 바뀌었으면 재시작이 아니다."""
    row = _Row(extra={"running_since": {"at": "x", "process": sniper_routes._PROCESS_TOKEN}})
    assert sniper_routes._read_last_halt(row) is None


def test_unusable_marks_say_nothing():
    for extra in (
        {"running_since": "notadict"},
        {"running_since": {}},
        {"running_since": {"process": ""}},
        {"running_since": {"process": 7}},
    ):
        assert sniper_routes._read_last_halt(_Row(extra=extra)) is None


def test_missing_started_at_is_left_empty_not_invented():
    rec = sniper_routes._read_last_halt(_Row(extra={"running_since": {"process": "old"}}))
    assert rec is not None and rec["started_at"] is None


def test_a_real_halt_record_wins_over_the_mark():
    """정지 자리에서 실제로 남긴 사유가 있으면 그것이 사실이다."""
    extra = dict(_other_process_mark())
    extra["last_halt"] = {"halted_reason": "daily_loss_limit"}
    rec = sniper_routes._read_last_halt(_Row(extra=extra))
    assert rec["halted_reason"] == "daily_loss_limit"


def test_storing_a_halt_drops_the_running_mark():
    """정지 사유를 아는 회차다 — 「돌던 중 내려갔다」로 덧말하지 않는다."""
    row = _Row(extra=dict(_other_process_mark()))
    db = _FakeDb(row)
    sniper_routes._store_last_halt(db, row, "user_stopped", {"at": "2026-09-06T02:00:00+00:00"})
    assert "running_since" not in row.extra_settings
    assert row.extra_settings["last_halt"]["halted_reason"] == "user_stopped"


# ── status 라우트 ──────────────────────────────────────────────────────────

def test_status_without_bot_reports_the_lost_run(monkeypatch):
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda *_a, **_k: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda _i: None)
    out = sniper_routes.status_bot(
        1, current_user=object(), db=_FakeDb(_Row(extra=_other_process_mark()))
    )
    assert out["running"] is False and out["snapshot"] is None
    assert out["last_halt"]["halted_reason"] == "server_restarted"


def test_status_says_nothing_when_the_bot_was_never_started(monkeypatch):
    """★「한 번도 안 켰다」와 섞지 않는다★ 표식이 없으면 아무 말도 하지 않는다."""
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda *_a, **_k: object())
    monkeypatch.setattr(sniper_routes.sniper_registry, "get", lambda _i: None)
    out = sniper_routes.status_bot(1, current_user=object(), db=_FakeDb(_Row(extra={})))
    assert out["last_halt"] is None
