# -*- coding: utf-8 -*-
"""나눠 보낸 «앞» 조각들이 결정한 뒤에도 「등록하시겠습니까?」인 채 남던 것 (ⓐ-3ᵖ²²).

★고객이 겪던 일★ 종목이 많아 제안이 여러 조각으로 나뉘어 오면 [✅예][❌아니오] 는
**마지막 조각**에만 붙는다. [예] 를 눌러도 `editMessageText` 는 콜백이 실어 온
message_id(= 마지막 조각) **하나만** 고쳤다. 앞 조각들은 「전부 등록하시겠습니까?」
인 채 대화창에 남아, 나중에 다시 보면 **아직 결정하지 않은 제안처럼 읽힌다.**

★ 이 테스트는 실제 텔레그램을 호출하지 않는다(_tg_post mock + fake DB).★
"""
import pytest

from app.services import strategy_proposal_bot as bot


LIMIT = 4096


def _item(i: int):
    return {
        "name": f"삼성전자우{i}",
        "code": f"{5930 + i:06d}",
        "suggested": {
            "drop_pct": 5, "tiers": 3, "multiplier": 1.5,
            "take_profit_pct": 7, "stop_loss_pct": 3,
        },
    }


class _TgRecorder:
    def __init__(self):
        self.calls = []

    def __call__(self, method, payload, timeout=10.0):
        self.calls.append((method, payload))
        return {"ok": True, "result": {"message_id": 100 + len(self.calls) - 1}}

    def sends(self):
        return [p for m, p in self.calls if m == "sendMessage"]

    def edits(self):
        return [p for m, p in self.calls if m == "editMessageText"]


class _FakeSession:
    def close(self):
        pass


def _cb(data: str, from_id="999", chat_id="999", message_id=10):
    return {
        "id": "cq1",
        "data": data,
        "message": {"chat": {"id": chat_id}, "message_id": message_id},
        "from": {"id": from_id},
    }


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    bot._PROPOSALS.clear()
    bot._BATCH_PROPOSALS.clear()
    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession())
    monkeypatch.setattr(bot, "resolve_master_target", lambda db, chat, **_k: (None, None))
    yield
    bot._PROPOSALS.clear()
    bot._BATCH_PROPOSALS.clear()


def _send(rec, monkeypatch, n=120):
    """n종목 배치를 보내고 (proposal_id, 조각수) 를 돌려준다."""
    monkeypatch.setattr(bot, "_tg_post", rec)
    out = bot.send_strategy_batch_proposal(None, [_item(i) for i in range(n)], chat_id="999")
    assert out["ok"] is True
    return out["proposal_id"], out["parts"]


# ── 순수 함수 ────────────────────────────────────────────────────────────────
class TestAppendPartNote:
    def test_appends_one_line_and_keeps_the_list(self):
        text = "🤖 <b>목록</b>\n\n• 삼성전자\n• SK하이닉스"
        out = bot.append_part_note(text, bot.PART_NOTE_DONE)
        assert out.startswith(text)          # 목록을 지우지 않는다
        assert out.endswith(f"<i>{bot.PART_NOTE_DONE}</i>")
        assert out.count("\n") == text.count("\n") + 1   # 딱 한 줄만 는다

    def test_never_exceeds_the_telegram_limit(self):
        text = "가" * (LIMIT - 10)
        out = bot.append_part_note(text, bot.PART_NOTE_DONE)
        assert out is None or len(out) <= LIMIT

    def test_replaces_the_now_meaningless_continuation_line_when_tight(self):
        """그냥 붙이면 넘칠 때는, 뜻을 잃은 「… 목록이 이어집니다」 줄을 대신 놓는다."""
        cont = "<i>… 목록이 이어집니다 (2/3)</i>"
        line_len = len(f"<i>{bot.PART_NOTE_CANCELLED}</i>")
        body = "가" * (LIMIT - 1 - line_len)      # 이어짐 줄을 내주면 «딱» 들어간다
        text = f"{body}\n{cont}"
        assert len(text) + 1 + line_len > LIMIT   # 그냥 붙이면 넘친다
        out = bot.append_part_note(text, bot.PART_NOTE_CANCELLED)
        assert out is not None and len(out) <= LIMIT
        assert cont not in out
        assert out.startswith(body)          # 종목 줄은 한 글자도 안 잘렸다
        assert out.endswith(f"<i>{bot.PART_NOTE_CANCELLED}</i>")

    def test_gives_up_rather_than_cutting_items(self):
        """붙일 자리가 없으면 None — 종목 줄을 잘라 내면서까지 붙이지 않는다."""
        text = "가" * LIMIT          # 이어짐 줄이 없어 내줄 자리가 없다
        assert bot.append_part_note(text, bot.PART_NOTE_DONE) is None

    def test_empty_inputs_are_not_edited(self):
        assert bot.append_part_note("", bot.PART_NOTE_DONE) is None
        assert bot.append_part_note("본문", "") is None


# ── 발송이 조각을 기억한다 ────────────────────────────────────────────────────
class TestSendRemembersParts:
    def test_every_sent_part_is_recorded_with_its_message_id(self, monkeypatch):
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)
        assert parts > 1
        rows = bot._BATCH_PROPOSALS[pid]["parts"]
        assert len(rows) == parts
        sends = rec.sends()
        assert [r["message_id"] for r in rows] == [100 + i for i in range(len(sends))]
        assert [r["text"] for r in rows] == [p["text"] for p in sends]
        # 되돌아온 message_id(버튼 달린 조각)는 종전 그대로 마지막 것이다.
        assert bot._BATCH_PROPOSALS[pid]["message_id"] == rows[-1]["message_id"]


# ── 결정한 뒤 앞 조각 ─────────────────────────────────────────────────────────
class TestEarlierPartsAreClosed:
    def _reg_ok(self, monkeypatch, n=120):
        monkeypatch.setattr(bot, "register_batch_from_proposal", lambda db, batch: {
            "registered": [{"id": i, "code": _item(i)["code"], "name": _item(i)["name"]}
                           for i in range(n)],
            "failed": [],
        })

    def test_yes_marks_every_earlier_part_as_handled(self, monkeypatch):
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)
        self._reg_ok(monkeypatch)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        edits = rec.edits()[before:]
        # 마지막 조각 1건(결과) + 앞 조각 전부
        assert len(edits) == parts
        assert "등록 완료" in edits[0]["text"]
        for e in edits[1:]:
            assert bot.PART_NOTE_DONE in e["text"]
            assert "• <b>삼성전자우" in e["text"]   # 목록은 그대로 남는다
        # 고친 대상은 «앞» 조각들이고, 마지막(버튼) 조각은 포함되지 않는다.
        rows = [100 + i for i in range(parts)]
        assert [e["message_id"] for e in edits[1:]] == rows[:-1]

    def test_no_marks_earlier_parts_as_cancelled(self, monkeypatch):
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:n"))
        edits = rec.edits()[before:]
        assert len(edits) == parts
        assert "취소" in edits[0]["text"]
        assert all(bot.PART_NOTE_CANCELLED in e["text"] for e in edits[1:])

    def test_expired_batch_marks_earlier_parts_too(self, monkeypatch):
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)
        bot._BATCH_PROPOSALS[pid]["created_ts"] -= bot.PROPOSAL_TTL_SEC + 10
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        edits = rec.edits()[before:]
        assert len(edits) == parts
        assert "만료" in edits[0]["text"]
        assert all(bot.PART_NOTE_EXPIRED in e["text"] for e in edits[1:])

    def test_registration_failure_leaves_earlier_parts_pending(self, monkeypatch):
        """★아직 결정되지 않았다★ 등록이 실패하면 제안은 pending 으로 돌아간다 —
        그때 앞 조각을 「처리했습니다」로 고치면 그것이야말로 §178 위장이다."""
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)

        def _boom(db, batch):
            raise RuntimeError("DB 연결 실패")

        monkeypatch.setattr(bot, "register_batch_from_proposal", _boom)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        edits = rec.edits()[before:]
        assert len(edits) == 1                  # 마지막 조각 1건뿐
        assert "등록 실패" in edits[0]["text"]
        assert bot._BATCH_PROPOSALS[pid]["status"] == "pending"

    def test_single_part_batch_behaves_exactly_as_before(self, monkeypatch):
        """나뉘지 않은 제안은 종전 그대로 — 추가 edit 이 0건이다."""
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch, n=5)
        assert parts == 1
        self._reg_ok(monkeypatch, n=5)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        assert len(rec.edits()) - before == 1

    def test_marked_parts_stay_within_the_telegram_limit(self, monkeypatch):
        rec = _TgRecorder()
        pid, _ = _send(rec, monkeypatch)
        self._reg_ok(monkeypatch)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        assert all(len(e["text"]) <= LIMIT for e in rec.edits()[before:])

    def test_a_part_without_message_id_is_skipped_not_faked(self, monkeypatch):
        """message_id 를 못 받은 조각은 고칠 수 없다 — 지어내지 않고 건너뛴다."""
        rec = _TgRecorder()
        pid, parts = _send(rec, monkeypatch)
        bot._BATCH_PROPOSALS[pid]["parts"][0]["message_id"] = None
        self._reg_ok(monkeypatch)
        before = len(rec.edits())
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        assert len(rec.edits()) - before == parts - 1
