# -*- coding: utf-8 -*-
"""배치 제안 메시지가 텔레그램 상한(4,096자)을 넘어 «통째로 안 가던» 것 (ⓐ-3ᵖ²¹).

★고객이 겪던 일★ 종목이 많은 차트 이미지를 보내면 제안이 **한 건도 오지 않았다.**
`_fmt_batch_text` 는 종목 수만큼 줄이 늘어나는데 아무 데서도 자르지 않았고,
넘치면 sendMessage 가 400 을 내고 `_tg_post` 는 warning 만 남겼다.

★ 이 테스트는 실제 텔레그램을 호출하지 않는다(_tg_post mock + fake DB).★
"""
import pytest

from app.services import strategy_proposal_bot as bot


LIMIT = 4096


def _item(i: int, name=None):
    return {
        "name": name if name is not None else f"삼성전자우{i}",
        "code": f"{5930 + i:06d}",
        "suggested": {
            "drop_pct": 5, "tiers": 3, "multiplier": 1.5,
            "take_profit_pct": 7, "stop_loss_pct": 3,
        },
    }


class _TgRecorder:
    """bot._tg_post 대체. fail_at 번째(0-base) 호출만 실패시킬 수 있다."""

    def __init__(self, fail_at=None):
        self.calls = []
        self.fail_at = fail_at

    def __call__(self, method, payload, timeout=10.0):
        idx = len(self.calls)
        self.calls.append((method, payload))
        if self.fail_at is not None and idx == self.fail_at:
            return {"ok": False, "description": "Bad Request: message is too long"}
        return {"ok": True, "result": {"message_id": 100 + idx}}

    def sends(self):
        return [p for m, p in self.calls if m == "sendMessage"]


class _FakeSession:
    def close(self):
        pass


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    bot._BATCH_PROPOSALS.clear()
    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession())
    monkeypatch.setattr(bot, "resolve_master_target", lambda db, chat, **_k: (None, None))
    yield
    bot._BATCH_PROPOSALS.clear()


# ── 포맷터 ────────────────────────────────────────────────────────────────────
class TestBatchChunking:
    def test_short_batch_is_one_message_and_unchanged(self):
        """한 통에 들어가면 조각은 1개이고 문구는 종전과 한 글자도 다르지 않다."""
        items = [_item(i) for i in range(10)]
        tl = ["· 대상 계좌: <b>내 계좌</b> · 국내주식"]
        assert bot._fmt_batch_texts(items, tl) == [bot._fmt_batch_text(items, tl)]

    def test_overflowing_batch_used_to_exceed_limit(self):
        """★버그의 근거★ 종전 한 통 포맷은 60종목에서 상한을 넘는다."""
        items = [_item(i) for i in range(60)]
        assert len(bot._fmt_batch_text(items)) > LIMIT

    @pytest.mark.parametrize("n", [60, 120, 300])
    def test_every_part_is_within_limit(self, n):
        parts = bot._fmt_batch_texts([_item(i) for i in range(n)])
        assert len(parts) > 1
        assert all(len(t) <= LIMIT for t in parts)

    @pytest.mark.parametrize("n", [55, 120, 300])
    def test_no_symbol_is_dropped(self, n):
        """★§178★ 상한을 이유로 종목을 빼 놓고 전부인 척하지 않는다."""
        items = [_item(i) for i in range(n)]
        joined = "\n".join(bot._fmt_batch_texts(items))
        missing = [it["code"] for it in items if it["code"] not in joined]
        assert missing == []

    def test_parts_say_they_continue(self):
        parts = bot._fmt_batch_texts([_item(i) for i in range(120)])
        k = len(parts)
        assert f"(1/{k})" in parts[0]
        assert "목록이 이어집니다" in parts[0]
        assert f"({k}/{k})" in parts[-1]
        assert "목록이 이어집니다" not in parts[-1]

    def test_total_count_is_the_real_total_in_every_part(self):
        """조각마다 '몇 개 인식' 은 «전체» 수다 — 조각 안의 수가 아니다."""
        parts = bot._fmt_batch_texts([_item(i) for i in range(120)])
        assert all("120개 인식" in t for t in parts)

    def test_target_account_line_only_on_first_part(self):
        tl = ["· 대상 계좌: <b>내 계좌</b> · 국내주식"]
        parts = bot._fmt_batch_texts([_item(i) for i in range(120)], tl)
        assert tl[0] in parts[0]
        assert all(tl[0] not in t for t in parts[1:])

    def test_disclaimer_on_last_part(self):
        parts = bot._fmt_batch_texts([_item(i) for i in range(120)])
        assert "§178" in parts[-1]

    def test_escaping_survives_chunking(self):
        """`<`·`&` 이스케이프는 나눠도 그대로다(dd45920c7 의 수정을 되돌리지 않는다)."""
        items = [_item(i) for i in range(60)]
        items[0]["name"] = "AT&T <b>주식</b>"
        joined = "\n".join(bot._fmt_batch_texts(items))
        assert "AT&amp;T &lt;b&gt;주식&lt;/b&gt;" in joined

    def test_absurdly_long_single_row_still_lists_every_symbol(self):
        """한 줄 자체가 상한을 넘어도 종목을 «빼지» 않는다 — 한 종목씩 나눈다."""
        items = [_item(i, name="가" * 3000) for i in range(3)]
        parts = bot._fmt_batch_texts(items)
        assert len(parts) == 3
        joined = "\n".join(parts)
        assert all(it["code"] in joined for it in items)


# ── 발송 ──────────────────────────────────────────────────────────────────────
class TestBatchSend:
    def test_long_batch_is_sent_in_parts_with_buttons_on_the_last(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        out = bot.send_strategy_batch_proposal(
            None, [_item(i) for i in range(120)], chat_id="999"
        )
        assert out["ok"] is True
        assert out["count"] == 120
        assert out["parts"] > 1
        sends = rec.sends()
        assert len(sends) == out["parts"]
        # 버튼은 «마지막» 조각에만 — 목록을 다 본 자리에서 결정한다.
        assert all("reply_markup" not in p for p in sends[:-1])
        assert "reply_markup" in sends[-1]
        # 되돌아온 message_id 는 버튼이 달린 그 메시지여야 [예] 가 그것을 고친다.
        assert out["message_id"] == 100 + len(sends) - 1
        assert bot._BATCH_PROPOSALS[out["proposal_id"]]["message_id"] == out["message_id"]

    def test_short_batch_still_sends_exactly_one_message(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        out = bot.send_strategy_batch_proposal(
            None, [_item(i) for i in range(5)], chat_id="999"
        )
        assert out["ok"] is True and out["parts"] == 1
        assert len(rec.sends()) == 1
        assert "reply_markup" in rec.sends()[0]

    def test_partial_send_failure_does_not_leave_a_silent_dead_proposal(self, monkeypatch):
        """★§178★ 두 번째 조각이 실패하면 성공을 위장하지 않고, 왜 누를 곳이
        없는지 고객에게 말해 준다. 제안은 남기지 않는다."""
        rec = _TgRecorder(fail_at=1)
        monkeypatch.setattr(bot, "_tg_post", rec)
        out = bot.send_strategy_batch_proposal(
            None, [_item(i) for i in range(120)], chat_id="999"
        )
        assert out["ok"] is False
        assert out["sent_parts"] == 1 and out["parts"] > 1
        assert bot._BATCH_PROPOSALS == {}
        last = rec.sends()[-1]
        assert "끝까지 보내지 못했습니다" in last["text"]
        assert "아무것도 등록되지 않았습니다" in last["text"]
        assert "reply_markup" not in last

    def test_first_part_failure_sends_no_extra_notice(self, monkeypatch):
        """한 조각도 못 나갔으면 «못 보냈다»는 안내조차 보낼 통로가 없다 —
        떠 있지도 않은 목록을 설명하지 않는다."""
        rec = _TgRecorder(fail_at=0)
        monkeypatch.setattr(bot, "_tg_post", rec)
        out = bot.send_strategy_batch_proposal(
            None, [_item(i) for i in range(120)], chat_id="999"
        )
        assert out["ok"] is False and out["sent_parts"] == 0
        assert len(rec.sends()) == 1
        assert bot._BATCH_PROPOSALS == {}
