"""브로드캐스트가 «보낸 사람의 계좌» 를 남의 제안에 실어 보내던 것.

★고객이 겪던 일★ 어드민이 이미지로 종목을 인식시켜 여러 고객에게 배치 제안을
보내면, 고객의 텔레그램에는 **남의(어드민) 계좌 이름**이 「대상 계좌」로 뜨고,
[예] 를 눌러도 소유권 검사에 걸려 **한 건도 등록되지 않았다.**

여기서 못박는 것:
  1) 수신자 본인 계좌면 그대로 쓴다.
  2) 남의 계좌면 실어 보내지 않는다(None → 발송부가 본인 계좌로 재해석).
  3) 마스터 단건(어드민 자기검증)은 종전 그대로다.
  4) 브로드캐스트가 수신자마다 실제로 그렇게 부른다.
  5) dry_run 미리보기도 수신자별 계좌를 정직하게 보여 준다.

★실제 텔레그램을 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


ITEMS = [{"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}]


class _FakeSession:
    """계좌 소유자 조회만 답하는 최소 세션."""

    def __init__(self, owner_uid=None, raise_on_query=False):
        self._owner_uid = owner_uid
        self._raise = raise_on_query
        self.closed = False

    def query(self, *_a, **_k):
        if self._raise:
            raise RuntimeError("db down")
        return self

    def filter(self, *_a, **_k):
        return self

    def first(self):
        if self._owner_uid is None:
            return None
        return type("Row", (), {"user_id": self._owner_uid})()

    def close(self):
        self.closed = True


# ══════════════════════════════════════════════════════════════════════════════
# 1. 순수 규칙 — broadcast_instance_for
# ══════════════════════════════════════════════════════════════════════════════
class TestBroadcastInstanceFor:
    def test_own_account_is_kept(self):
        assert bot.broadcast_instance_for(7, 42, 42) == 7

    def test_someone_elses_account_is_not_sent(self):
        """★핵심★ 남의 계좌 id 는 실어 보내지 않는다 — 이름이 새고 등록도 실패했다."""
        assert bot.broadcast_instance_for(7, 42, 99) is None

    def test_master_single_keeps_chosen_account(self):
        """target='master' 는 보낸 사람 자신 — 종전 동작 그대로."""
        assert bot.broadcast_instance_for(7, 42, None) == 7

    def test_unknown_owner_is_not_guessed(self):
        """소유자를 못 읽었으면(§178) 남의 것일 수 있으므로 보내지 않는다."""
        assert bot.broadcast_instance_for(7, None, 99) is None

    def test_no_instance_stays_none(self):
        assert bot.broadcast_instance_for(None, 42, 42) is None
        assert bot.broadcast_instance_for(None, None, None) is None

    def test_string_ids_compare_by_value(self):
        assert bot.broadcast_instance_for(7, "42", 42) == 7
        assert bot.broadcast_instance_for(7, "42", 99) is None

    def test_garbage_owner_id_is_not_matched(self):
        assert bot.broadcast_instance_for(7, "abc", 42) is None


# ══════════════════════════════════════════════════════════════════════════════
# 2. 브로드캐스트가 수신자마다 그 규칙으로 부른다
# ══════════════════════════════════════════════════════════════════════════════
class TestBroadcastWiring:
    def _recipients(self, monkeypatch, rows):
        monkeypatch.setattr(bot, "resolve_recipients", lambda *a, **k: {
            "target": "all", "recipients": rows,
            "unlinked_count": 0, "requested_missing": [],
        })

    def test_only_the_owner_gets_the_chosen_account(self, monkeypatch):
        """계좌 주인에게는 그 계좌로, 나머지에게는 None(본인 계좌 재해석)."""
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession(owner_uid=1))
        self._recipients(monkeypatch, [
            {"user_id": 1, "chat_id": "111", "username": "owner"},
            {"user_id": 2, "chat_id": "222", "username": "other"},
        ])
        seen = []

        def _fake_send(*, user_id=None, items=None, chat_id=None, instance_id=None, **_):
            seen.append((user_id, instance_id))
            return {"ok": True, "proposal_id": f"pid-{chat_id}", "count": len(items)}

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _fake_send)

        res = bot.send_strategy_batch_broadcast(ITEMS, target="all", instance_id=7)
        assert res["sent"] == 2 and res["failed"] == 0
        assert seen == [(1, 7), (2, None)]

    def test_db_failure_does_not_leak_the_account(self, monkeypatch):
        """소유자 조회가 깨져도 발송은 막지 않되, 남의 계좌를 실어 보내지도 않는다."""
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession(raise_on_query=True))
        self._recipients(monkeypatch, [{"user_id": 2, "chat_id": "222", "username": "b"}])
        seen = []

        def _fake_send(*, user_id=None, items=None, chat_id=None, instance_id=None, **_):
            seen.append((user_id, instance_id))
            return {"ok": True, "proposal_id": "pid", "count": len(items)}

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _fake_send)

        res = bot.send_strategy_batch_broadcast(ITEMS, target="all", instance_id=7)
        assert res["ok"] is True and res["sent"] == 1
        assert seen == [(2, None)]

    def test_no_instance_id_behaves_exactly_as_before(self, monkeypatch):
        """instance_id 를 안 준 종전 경로는 한 글자도 달라지지 않는다."""
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession(owner_uid=1))
        self._recipients(monkeypatch, [
            {"user_id": 1, "chat_id": "111", "username": "a"},
            {"user_id": 2, "chat_id": "222", "username": "b"},
        ])
        seen = []

        def _fake_send(*, user_id=None, items=None, chat_id=None, instance_id=None, **_):
            seen.append((user_id, instance_id))
            return {"ok": True, "proposal_id": "pid", "count": len(items)}

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _fake_send)

        bot.send_strategy_batch_broadcast(ITEMS, target="all")
        assert seen == [(1, None), (2, None)]

    def test_dry_run_preview_shows_per_recipient_account(self, monkeypatch):
        """미리보기가 «고른 계좌가 남에게는 안 쓰인다» 는 사실을 감추지 않는다."""
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession(owner_uid=1))
        self._recipients(monkeypatch, [
            {"user_id": 1, "chat_id": "111", "username": "owner"},
            {"user_id": 2, "chat_id": "222", "username": "other"},
        ])

        def _boom(*a, **k):
            raise AssertionError("dry_run 에서 실발송이 호출되면 안 됨")

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _boom)

        res = bot.send_strategy_batch_broadcast(
            ITEMS, target="all", instance_id=7, dry_run=True
        )
        assert res["planned"] == 2 and res["sent"] == 0
        assert [r["instance_id"] for r in res["results"]] == [7, None]
