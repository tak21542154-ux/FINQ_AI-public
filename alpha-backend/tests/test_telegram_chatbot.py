"""텔레그램 양방향 챗봇 테스트 (v10.4 — 2026-05-14)."""
import os
import pytest
from fastapi.testclient import TestClient

import main
from app.services.telegram_chatbot import handle_command, _help_text
from app.models.models import User

client = TestClient(main.app)


class FakeUser:
    """User 모델 mock — handle_command 호출용."""
    def __init__(self, uid=1, username="testuser", email="t@e.kr"):
        self.id = uid
        self.username = username
        self.email = email
        self.is_active = True


# ── 명령 파싱 단위 ────────────────────────────────────────────────────────


def test_help_command():
    h = _help_text()
    assert "/잔고" in h
    assert "/예약" in h
    assert "/취소" in h


def test_unknown_command_falls_through():
    """없는 명령은 도움말로 fallback. 실제 DB 없이도 호출 가능."""
    msg = handle_command(db=None, user=FakeUser(), text="/이상한명령")  # type: ignore
    assert "인식할 수 없는" in msg
    assert "/잔고" in msg


def test_start_returns_help():
    msg = handle_command(db=None, user=FakeUser(), text="/start")  # type: ignore
    assert "/잔고" in msg


# ── webhook API 가드 ──────────────────────────────────────────────────────


def test_webhook_endpoint_exists():
    """webhook 라우트가 존재 — secret 미설정 환경에서는 임의 payload 수락."""
    r = client.post("/api/telegram/webhook", json={})
    # secret 검증 또는 처리 결과 — 어쨌든 라우트는 존재
    assert r.status_code in (200, 400, 403, 422)


def test_webhook_rejects_bad_secret(monkeypatch):
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "expected-secret")
    r = client.post(
        "/api/telegram/webhook",
        json={"message": {"chat": {"id": "123"}, "text": "/help"}},
        headers={"X-Telegram-Bot-Api-Secret-Token": "wrong-secret"},
    )
    assert r.status_code == 403


def test_admin_process_test_requires_admin():
    r = client.post("/api/admin/telegram/process-test", json={})
    assert r.status_code in (401, 403)


# ── 긴급정지(/긴급정지) ────────────────────────────────────────────────────
# ★고친 문제★ (2026-09-14 · BACKLOG) `emergency_stop_all` 을 부르는 자리가 저장소
#   전체에 0곳이었다 — 고객은 "다 멈춰" 를 누를 방법이 없었다.

from app.services.telegram_chatbot import (  # noqa: E402
    STOP_CONFIRM_CMD,
    emergency_stop_prompt,
    format_emergency_stop_reply,
    parse_emergency_stop,
)


class TestEmergencyStopParsing:
    def test_first_word_triggers_only_the_ask_step(self):
        for t in ("/긴급정지", "/정지", "/stop", "/STOP", "  /stop  "):
            assert parse_emergency_stop(t) == "ask", t

    def test_confirm_word_executes(self):
        for t in (STOP_CONFIRM_CMD, "/stop confirm", "/긴급정지 실행", "/stop YES"):
            assert parse_emergency_stop(t) == "confirmed", t

    def test_does_not_swallow_other_commands(self):
        """★`/start` 를 삼키면 도움말이 긴급정지가 된다★"""
        for t in ("/start", "/잔고", "/취소 3", "stop", "", "   ", "/stopwatch"):
            assert parse_emergency_stop(t) is None, repr(t)


class TestEmergencyStopPrompt:
    def test_ask_step_never_stops_anything(self):
        """첫 마디는 «묻기» 다 — db 없이 불러도 동작한다(= 아무것도 안 멈춘다)."""
        msg = handle_command(db=None, user=FakeUser(), text="/stop")  # type: ignore
        assert msg == emergency_stop_prompt()

    def test_prompt_tells_what_it_will_not_do(self):
        """★누른 뒤에 알면 늦다★ 재개·미체결·청산을 실행 전에 말한다."""
        p = emergency_stop_prompt()
        assert "이미 낸 주문은 취소되지 않습니다" in p
        assert "재개는 자동으로 되지 않습니다" in p
        assert "팔지 않습니다" in p
        assert STOP_CONFIRM_CMD in p

    def test_help_lists_the_command(self):
        assert "/긴급정지" in _help_text()


class TestEmergencyStopReply:
    def test_nothing_running_is_an_empty_state_not_a_success(self):
        """★§178★ 멈출 것이 없었던 것을 「전부 멈췄다」로 말하지 않는다."""
        r = format_emergency_stop_reply(
            {"stopped": [], "failed": [], "paused_strategies": []})
        assert "멈출 것이 없었습니다" in r
        assert "정지 실행" not in r

    def test_failed_accounts_are_named_with_what_is_still_running(self):
        r = format_emergency_stop_reply({
            "stopped": [11],
            "failed": [12, 13],
            "paused_strategies": [7],
            "stop_failed_reasons": {12: "코인 봇이 멈추지 않았습니다", 13: ""},
        })
        assert "정지된 계좌: 1개" in r
        assert "계속 주문이 나갈 수 있습니다" in r
        assert "#12: 코인 봇이 멈추지 않았습니다" in r
        assert "#13:" not in r          # 모르는 것은 지어내지 않는다
        assert "함께 멈춘 예약 매매: 1건" in r

    def test_open_orders_note_is_passed_through(self):
        r = format_emergency_stop_reply({
            "stopped": [11], "failed": [], "paused_strategies": [1],
            "open_orders_note": "긴급정지는 이미 낸 주문을 취소하지 않습니다 — 2건",
        })
        assert "긴급정지는 이미 낸 주문을 취소하지 않습니다 — 2건" in r

    def test_no_html_tags_reach_the_customer(self):
        """`send_message` 는 parse_mode 를 안 쓴다 — 태그를 넣으면 그대로 보인다."""
        r = format_emergency_stop_reply({
            "stopped": [1], "failed": [2], "paused_strategies": [3],
            "stop_failed_reasons": {2: "엔진"}, "open_orders_note": "x",
        })
        assert "<b>" not in r and "<code>" not in r


# ── /예약 — 진입 조건을 «고객이 읽는 말» 로 적는가 ────────────────────────────
# ★고친 문제(2026-09-27 · 조각 drv-entlab ⓑ)★ 이 봇의 `/예약` 답은 진입 조건을
#   `price_below=50000.0` 이라는 **영어 내부 이름**으로 적었다. 앱의 전략 카드·만료
#   알림은 같은 조건을 「진입 ≤ 50,000」 으로 적는다(`0feea2d6f`). 즉 고객은 한
#   전략의 한 조건을 두 곳에서 다른 말로 읽고, 같은 것인 줄도 몰랐다.
# ★이 봇은 고객 채널이다★ `process_update` 가 `telegram_chat_id` 로 본인을 찾아
#   **그 사람의 전략만** 돌려준다 — 운영자 채널(`TELEGRAM_CHAT_ID`)이 아니다.

from app.engine.scheduled_strategy_engine import (  # noqa: E402
    _entry_condition_label,
)


class FakeStrategy:
    """ScheduledStrategy mock — `/예약` 이 읽는 칸만 있다."""
    def __init__(self, sid, symbol, cond_type, cond_value,
                 status="pending_entry", asset_class="kr_stock"):
        self.id = sid
        self.symbol = symbol
        self.entry_condition_type = cond_type
        self.entry_value = cond_value
        self.status = status
        self.asset_class = asset_class
        self.take_profit_pct = 5
        self.stop_loss_pct = 3


class _FakeQuery:
    """`query().filter().order_by().limit().all()` 만 흉내 낸다."""
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def all(self):
        return self._rows


class FakeDb:
    def __init__(self, rows):
        self._rows = rows

    def query(self, *a, **k):
        return _FakeQuery(self._rows)


def _scheduled_reply(rows):
    return handle_command(db=FakeDb(rows), user=FakeUser(), text="/예약")  # type: ignore


class TestScheduledListEntryCondition:
    def test_price_below_is_korean_not_an_internal_token(self):
        """★이 회차가 고친 것★ `price_below=50000.0` 이 그대로 새지 않는다."""
        r = _scheduled_reply([FakeStrategy(1, "005930", "price_below", 50000.0)])
        assert "진입 ≤ 50,000" in r
        assert "price_below" not in r
        assert "=50000.0" not in r

    def test_every_named_condition_matches_the_engine_label(self):
        """★두 자리가 갈리면 결함이 되돌아온다★ 엔진의 한 벌과 글자까지 같다."""
        cases = [
            ("price_below", 50000.0),
            ("price_above", 70000.0),
            ("rsi_below", 30),
            ("ma_cross_up", 20),
            ("macd_cross_up", None),
            ("bb_lower", None),
            ("market", None),
            ("finq_condition", 7),
        ]
        for cond_type, cond_value in cases:
            r = _scheduled_reply([FakeStrategy(1, "005930", cond_type, cond_value)])
            assert _entry_condition_label(cond_type, cond_value) in r, cond_type
            assert cond_type not in r, cond_type

    def test_tiny_coin_entry_price_is_not_flattened_to_zero(self):
        """★§178★ 0.00001234 짜리 진입가를 「0.00」 으로 뭉개지 않는다."""
        r = _scheduled_reply([FakeStrategy(1, "DOGE", "price_below", 0.00001234,
                                          asset_class="crypto")])
        assert "0.00001234" in r
        assert "≤ 0.00 " not in r

    def test_unknown_condition_keeps_the_old_text_and_invents_nothing(self):
        """★§178★ 표에 없는 조건은 종전 `type=value` 그대로다 — 한글을 지어내지 않는다."""
        r = _scheduled_reply([FakeStrategy(1, "005930", "brand_new_cond", 42)])
        assert "brand_new_cond=42" in r

    def test_the_rest_of_the_line_is_unchanged(self):
        """★이름표만 바꿨다★ 번호·상태·종목·자산군·TP·SL 은 종전 그대로다."""
        r = _scheduled_reply([FakeStrategy(3, "005930", "price_below", 50000.0)])
        assert "#3" in r
        assert "⏳대기" in r
        assert "005930" in r
        assert "kr_stock" in r
        assert "TP+5% SL-3%" in r

    def test_held_strategy_still_says_held(self):
        r = _scheduled_reply([FakeStrategy(4, "AAPL", "market", None,
                                          status="entered", asset_class="us_stock")])
        assert "📌보유" in r
        assert "즉시 진입" in r

    def test_empty_state_is_unchanged(self):
        r = _scheduled_reply([])
        assert "진행 중인 예약 매매가 없습니다" in r
