"""텔레그램 배치 제안이 «주문 접수 거래소»(`venue`)를 실어 보내는지.

★왜 이 파일이 생겼나 — 같은 제안인데 누른 곳에 따라 갈렸다★
앱(이미지 제안 모달)은 국내주식 배치를 등록할 때 `venue` 를 고르게 하는데,
텔레그램으로 온 같은 제안의 [예] 는 그 칸이 **0건**이었다. 배치를 등록하는
`register_from_proposal` 이 `venue="auto"` 를 못박고 있어서, 텔레그램으로
등록한 국내주식 전략은 **전부 20:00 까지** 주문을 냈다.

여기서 못박는 것:
  · 고를 수 있는 값은 앱 등록 폼과 같은 셋(`auto`·`krx`·`nxt`)
    — 2026-09-25(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)에 `nxt` 가 들어왔다. 그 전에는 이 경로만
    거절해서, 같은 고객이 등록 폼·AI 포착·조건검색에서는 고를 수 있는 값을
    이미지 제안에서만 못 골랐다.
  · 안 고르면 종전과 같은 `auto`(회귀 방지 — 오늘 고객의 전략이 안 바뀐다).
  · 코인 종목에는 `krx` 가 실리지 않는다(없는 장을 열어 주지 않는다).
  · 배치에 실린 값이 [예] 처리(`register_batch_from_proposal`)까지 그대로 간다.
  · 확인 메시지가 «몇 시까지 주문하는가»를 누르기 전에 적는다.
"""
import pytest

from app.services import strategy_proposal_bot as bot

STOCK = {"code": "005930", "name": "삼성전자", "asset": "stock"}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin"}


# ── 고를 수 있는 값 ──────────────────────────────────────────────────────────

def test_choices_match_desktop_form():
    """앱 등록 폼(`scheduledVenueFormChoices`)과 같은 셋.

    ★`nxt` 가 여기 있어야 하는 이유★ 예약 전략 등록·수정 라우트는 이미
    `^(krx|nxt|auto)$` 를 받는다. 이 경로만 400 으로 거절하면 「등록 폼에서는
    고를 수 있는데 이미지 제안에서만 못 고른다」가 된다 — 고객은 장전·장후를
    쓰려고 살아 있는 전략을 취소하고 다른 화면에서 다시 등록해야 했다.
    """
    assert bot.PROPOSAL_VENUE_CHOICES == ("auto", "krx", "nxt")


@pytest.mark.parametrize("given", [None, "", "  ", "KRX!", "sor", 0, {}])
def test_unknown_venue_falls_back_to_today_value(given):
    """모르는 값 → 종전과 같은 `auto`. 저장소에 엉뚱한 값이 들어가지 않는다."""
    assert bot.normalize_proposal_venue(given) == "auto"


@pytest.mark.parametrize("given,want", [("krx", "krx"), ("KRX", "krx"), (" krx ", "krx"),
                                        ("auto", "auto")])
def test_known_venue_normalized(given, want):
    assert bot.normalize_proposal_venue(given) == want


# ── 종목별 적용 ──────────────────────────────────────────────────────────────

def test_stock_item_takes_chosen_venue():
    assert bot.proposal_item_venue(STOCK, "krx") == "krx"


def test_coin_item_never_takes_krx():
    """코인에 `krx` 를 적으면 화면이 「평일 09:00~15:30 접수」라고 거짓을 적는다."""
    assert bot.proposal_item_venue(COIN, "krx") == "auto"
    assert bot.proposal_item_venue(COIN, "auto") == "auto"


# ── 누르기 전 문구 ───────────────────────────────────────────────────────────

def test_venue_line_says_hours_for_krx():
    lines = bot.proposal_venue_lines([STOCK], "krx")
    assert len(lines) == 1
    assert "09:00~15:30" in lines[0]
    assert "정규장만" in lines[0]


def test_venue_line_says_hours_for_auto():
    lines = bot.proposal_venue_lines([STOCK], None)
    assert len(lines) == 1
    assert "08:00~20:00" in lines[0]
    # `auto` 는 종전과 같은 값이라 «좁혔다»고 말하지 않는다.
    assert "정규장만" not in lines[0]


def test_no_venue_line_when_no_stock():
    """코인만 있는 배치는 한 글자도 안 적는다 — 없는 장을 열어 주지 않는다."""
    assert bot.proposal_venue_lines([COIN], "krx") == []
    assert bot.proposal_venue_lines([], "krx") == []


def test_venue_line_is_html_escaped_source():
    """이름은 `_escv` 를 거친다 — 한 글자가 배치 메시지 전체를 못 보내게 한다."""
    line = bot.proposal_venue_lines([STOCK], "auto")[0]
    assert line.count("<b>") == 1 and line.count("</b>") == 1


# ── [예] 처리까지 그대로 간다 ────────────────────────────────────────────────

def test_batch_carries_venue_to_each_item(monkeypatch):
    """`register_batch_from_proposal` 이 배치의 `venue` 를 단건 prop 에 실어 준다."""
    seen = []

    def fake_register(db, prop):
        seen.append(prop.get("venue"))
        raise bot.ProposalRegisterError("등록 안 함 — 이 테스트는 전달만 본다")

    monkeypatch.setattr(bot, "register_from_proposal", fake_register)
    out = bot.register_batch_from_proposal(
        None, {"items": [STOCK, COIN], "venue": "krx", "chat_id": "1"}
    )
    assert seen == ["krx", "krx"]           # 갈래는 `proposal_item_venue` 가 가른다
    assert len(out["failed"]) == 2          # 정직 집계는 그대로


def test_old_pending_batch_without_venue_key(monkeypatch):
    """`venue` 키가 없는 예전 pending 배치 → 종전과 같은 `auto` 로 간다."""
    seen = []

    def fake_register(db, prop):
        seen.append(bot.proposal_item_venue(prop["item"], prop.get("venue")))
        raise bot.ProposalRegisterError("등록 안 함")

    monkeypatch.setattr(bot, "register_from_proposal", fake_register)
    bot.register_batch_from_proposal(None, {"items": [STOCK], "chat_id": "1"})
    assert seen == ["auto"]


# ── 누른 «뒤» 결과 문구 ──────────────────────────────────────────────────────
#
# ★왜 결과에도 적어야 하나★ 시간표는 [예] 를 누르기 전 확인 메시지에만 있었다.
# 배치가 여러 조각으로 나뉘어 오면 앞 조각의 확인 메시지는 다음 조각이 올 때
# 덮인다(`_close_earlier_parts`) — 그 뒤로 고객이 «내가 무슨 시간표로 등록했지»
# 를 채팅방에서 되짚을 길이 없었다. 결과 메시지는 덮이지 않는다.


def _reg(name, venue):
    return {"id": 1, "code": "005930", "name": name, "account": "", "venue": venue}


def test_result_text_says_hours_for_krx():
    _toast, body = bot.batch_result_text([_reg("삼성전자", "krx")], [], 1)
    assert "09:00~15:30" in body
    assert "정규장만" in body


def test_result_text_says_hours_for_auto():
    _toast, body = bot.batch_result_text([_reg("삼성전자", "auto")], [], 1)
    assert "08:00~20:00" in body
    # 확인 메시지와 같은 규약 — `auto` 는 «좁혔다»고 말하지 않는다.
    assert "정규장만" not in body


def test_result_text_matches_confirm_text_word_for_word():
    """누르기 전과 누른 뒤가 **같은 한 줄**이다. 갈리면 채팅방이 서로 다른 시간을 말한다."""
    before = bot.proposal_venue_lines([STOCK], "krx")[0]
    _toast, body = bot.batch_result_text([_reg("삼성전자", "krx")], [], 1)
    assert before in body.split("\n")


def test_result_text_silent_when_no_stock_registered():
    """코인만 등록된 배치 → 한 글자도 안 적는다(없는 장을 열어 주지 않는다)."""
    _toast, body = bot.batch_result_text([_reg("비트코인", None)], [], 1)
    assert "🕒" not in body


def test_result_text_silent_when_every_stock_failed():
    """국내주식이 전부 제외됐으면 시간표를 말하지 않는다 — 등록된 행에만 키가 실린다."""
    _toast, body = bot.batch_result_text(
        [_reg("비트코인", None)], [{"name": "삼성전자", "error": "계좌 미연동"}], 2
    )
    assert "🕒" not in body


def test_result_text_silent_when_venues_disagree():
    """혹시 갈리면 한쪽만 적어 거짓이 되느니 안 적는다(§178)."""
    _toast, body = bot.batch_result_text(
        [_reg("삼성전자", "krx"), _reg("SK하이닉스", "auto")], [], 2
    )
    assert "🕒" not in body


def test_result_text_unchanged_when_nothing_registered():
    """한 건도 안 들어간 배치의 ❌ 문구는 종전 그대로 — 시간표를 붙이지 않는다."""
    _toast, body = bot.batch_result_text([], [{"name": "A", "error": "사유"}], 1)
    assert "🕒" not in body


def test_result_text_ignores_unknown_venue_value():
    """표에 없는 값이면 시간을 지어내지 않는다."""
    _toast, body = bot.batch_result_text([_reg("삼성전자", "sor")], [], 1)
    assert "🕒" not in body


def test_registered_rows_carry_venue_end_to_end(monkeypatch):
    """`register_batch_from_proposal` 이 등록된 행에 실제 적용된 `venue` 를 싣는다.

    소스 대조만으로는 함수가 값을 조용히 버리는 꼴을 못 잡는다 — 실제로 부른다.
    """
    class _Strat:
        id = 7

    monkeypatch.setattr(bot, "register_from_proposal", lambda db, prop: _Strat())
    out = bot.register_batch_from_proposal(
        None, {"items": [STOCK, COIN], "venue": "krx", "chat_id": "1"}
    )
    assert [r["venue"] for r in out["registered"]] == ["krx", None]

    _toast, body = bot.batch_result_text(out["registered"], [], 2)
    assert "09:00~15:30" in body


# ── 단건 제안의 결과 메시지 ──────────────────────────────────────────────────
# 배치 결과 메시지는 시간표를 적는데(위) 종목 한 건짜리 제안의 [예] 결과는
# **0건** 적었다. 같은 채팅방에서 배치만 시간을 말하고 단건은 안 말하면,
# 단건으로 등록한 전략이 몇 시까지 주문을 내는지 되짚을 길이 없다.

from datetime import datetime, timezone          # noqa: E402
from types import SimpleNamespace                # noqa: E402


def _row(asset_class="stock", venue="krx"):
    """`register_from_proposal` 이 돌려주는 «저장된 행» 흉내."""
    return SimpleNamespace(
        id=7, asset_class=asset_class, venue=venue,
        expires_at=datetime(2026, 7, 20, 12, 0, tzinfo=timezone.utc),
    )


def test_single_line_says_hours_for_krx():
    line = bot.registered_strategy_venue_line(_row(venue="krx"))
    assert line and "09:00~15:30" in line and "정규장만" in line


def test_single_line_says_hours_for_auto():
    """안 좁힌 전략도 «몇 시까지» 는 말한다 — 다만 «좁혔다»고는 안 한다."""
    line = bot.registered_strategy_venue_line(_row(venue="auto"))
    assert line and "08:00~20:00" in line and "정규장만" not in line


def test_single_line_matches_batch_and_confirm_word_for_word():
    """단건·배치·확인 메시지가 **같은 한 줄**이다. 갈리면 서로 다른 시간을 말한다."""
    single = bot.registered_strategy_venue_line(_row(venue="krx"))
    assert single == bot.proposal_venue_lines([STOCK], "krx")[0]
    assert single in bot.batch_result_text([_reg("삼성전자", "krx")], [], 1)[1].split("\n")


@pytest.mark.parametrize("row", [
    _row(asset_class="coin"),          # 코인 전략에 국내 장 시간표를 적지 않는다
    _row(asset_class="us_stock"),
    _row(asset_class=""),
    _row(venue=None),                  # 저장된 값이 없으면 지어내지 않는다
    _row(venue=""),
    _row(venue="sor"),                 # 표에 없는 값 — 시간을 지어내지 않는다
    SimpleNamespace(id=7),             # asset_class·venue 가 아예 없는 행
])
def test_single_line_silent_when_it_must_not_speak(row):
    assert bot.registered_strategy_venue_line(row) is None


def test_single_yes_result_message_says_hours(monkeypatch):
    """[예] 콜백을 **실제로 불러** 결과 메시지에 시간표가 실리는지 본다.

    소스 대조만으로는 문구가 조용히 빠지는 꼴을 못 잡는다.
    """
    sent = []

    def _fake_post(method, payload, timeout=10.0):
        sent.append((method, payload))
        return {"ok": True, "result": {"message_id": 1}}

    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    monkeypatch.setattr(bot, "_is_linked_chat", lambda *ids: False)
    monkeypatch.setattr(bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(bot, "_tg_post", _fake_post)
    monkeypatch.setattr(bot, "register_from_proposal",
                        lambda db, prop: _row(venue="krx"))

    bot._PROPOSALS.clear()
    bot._PROPOSALS["pidV"] = {
        "item": dict(STOCK), "user_id": 1, "instance_id": 1, "chat_id": "999",
        "created_ts": bot._now_ts(), "status": "pending", "message_id": 10,
    }
    bot.handle_callback({
        "id": "cq1", "data": "sched:pidV:y",
        "message": {"chat": {"id": "999"}, "message_id": 10},
        "from": {"id": "999"},
    })
    bot._PROPOSALS.clear()

    edits = [p.get("text", "") for m, p in sent if m == "editMessageText"]
    done = [e for e in edits if "등록 완료" in e]
    assert done, "등록 완료 메시지가 없다"
    assert "09:00~15:30" in done[0]
    assert "사용자 사전동의" in done[0]      # 종전 꼬리말은 그대로 남는다


def test_single_yes_result_message_silent_for_coin(monkeypatch):
    """코인 단건 등록에는 국내 장 시간표를 한 글자도 안 적는다."""
    sent = []
    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    monkeypatch.setattr(bot, "_is_linked_chat", lambda *ids: False)
    monkeypatch.setattr(bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(bot, "_tg_post",
                        lambda m, p, timeout=10.0: (sent.append((m, p)),
                                                    {"ok": True, "result": {"message_id": 1}})[1])
    monkeypatch.setattr(bot, "register_from_proposal",
                        lambda db, prop: _row(asset_class="coin", venue="auto"))

    bot._PROPOSALS.clear()
    bot._PROPOSALS["pidC"] = {
        "item": dict(COIN), "user_id": 1, "instance_id": 1, "chat_id": "999",
        "created_ts": bot._now_ts(), "status": "pending", "message_id": 10,
    }
    bot.handle_callback({
        "id": "cq2", "data": "sched:pidC:y",
        "message": {"chat": {"id": "999"}, "message_id": 10},
        "from": {"id": "999"},
    })
    bot._PROPOSALS.clear()

    done = [p.get("text", "") for m, p in sent
            if m == "editMessageText" and "등록 완료" in p.get("text", "")]
    assert done and "🕒" not in done[0]


# ── 단건 제안의 «누르기 전» 확인 메시지 ──────────────────────────────────────
# 배치 확인 메시지는 시간표를 적는데(`proposal_venue_lines`) 단건 확인 문구
# (`_fmt_proposal_text`)는 **0건** 적었다. 결과 메시지만 고쳐 두면 고객은
# [예] 를 «누른 뒤» 에야 몇 시까지 주문이 나가는지 알게 된다.

def _send_single(monkeypatch, item, venue=None, keep=False):
    """`send_strategy_proposal` 을 **실제로 불러** 나간 메시지를 돌려준다.

    소스 대조만으로는 문구가 조용히 빠지는 꼴을 못 잡는다.
    `keep=True` 면 `_PROPOSALS` 를 비우지 않는다 — 저장된 칸을 읽어야 할 때 쓴다.
    """
    sent = []

    def _fake_post(method, payload, timeout=10.0):
        sent.append((method, payload))
        return {"ok": True, "result": {"message_id": 11}}

    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setattr(bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(bot, "_tg_post", _fake_post)

    bot._PROPOSALS.clear()
    kwargs = {} if venue is None else {"venue": venue}
    bot.send_strategy_proposal(1, [dict(item)], chat_id="999", instance_id=1, **kwargs)
    if not keep:
        bot._PROPOSALS.clear()

    return [p.get("text", "") for m, p in sent if m == "sendMessage"]


def test_single_confirm_message_says_hours(monkeypatch):
    """국내주식 단건 제안은 누르기 전에 «몇 시까지 접수하는가»를 적는다."""
    texts = _send_single(monkeypatch, STOCK)
    assert texts, "제안이 한 통도 안 나갔다"
    assert "🕒" in texts[0]
    # 아무것도 안 고른 단건 제안은 종전과 같은 `auto` 다.
    assert "08:00~20:00" in texts[0]
    assert "정규장만" not in texts[0]
    # 종전 문구는 한 줄도 안 사라진다.
    assert "전략매매(예약)로 등록하시겠습니까?" in texts[0]


def test_single_confirm_line_matches_batch_word_for_word(monkeypatch):
    """확인·결과·배치가 **같은 한 줄**이다 — 갈리면 서로 다른 시간을 말한다."""
    texts = _send_single(monkeypatch, STOCK)
    want = bot.proposal_venue_lines([STOCK], None)[0]
    assert want in texts[0].split("\n")


def test_single_confirm_message_silent_for_coin(monkeypatch):
    """코인 단건 제안에는 국내 장 시간표를 한 글자도 안 적는다."""
    texts = _send_single(monkeypatch, COIN)
    assert texts and "🕒" not in texts[0]


def test_single_confirm_agrees_with_what_registration_will_store(monkeypatch):
    """«누르기 전» 과 «누른 뒤» 가 같은 시간을 말하는지 — 한 줄씩 대조한다.

    등록이 실제로 저장하는 값은 `proposal_item_venue(item, prop['venue'])` 다.
    확인 문구를 여기서 따로 계산하면 두 벌이 되어, 단건도 `venue` 를 고르게
    되는 날(조각 ᵃ²ᵃ²) 확인 메시지만 옛 시간을 말하게 된다.
    """
    texts = _send_single(monkeypatch, STOCK)
    stored = bot.proposal_item_venue(STOCK, None)      # 단건이 실제로 저장할 값
    after = bot.registered_strategy_venue_line(_row(venue=stored))
    assert after and after in texts[0].split("\n")


# ── 단건 제안도 이제 `venue` 를 고를 수 있다 ────────────────────────────────
# 배치는 고를 수 있는데(`send_strategy_batch_proposal`) 단건은 인자조차 없어
# **언제나 `auto`**(20:00)였다 — 같은 종목이라도 «배치로 보내면 좁힐 수 있고
# 단건으로 보내면 못 좁히는» 상태였다.

def test_single_proposal_accepts_krx_and_says_so(monkeypatch):
    """`venue='krx'` 로 보낸 단건 제안은 누르기 전에 정규장 시간표를 적는다."""
    texts = _send_single(monkeypatch, STOCK, venue="krx")
    assert texts, "제안이 한 통도 안 나갔다"
    assert "09:00~15:30" in texts[0]
    assert "08:00~20:00" not in texts[0]


def test_single_proposal_stores_chosen_venue(monkeypatch):
    """고른 값이 제안에 **실제로 실린다** — 등록이 읽는 바로 그 칸이다."""
    _send_single(monkeypatch, STOCK, venue="krx", keep=True)
    try:
        props = [p for p in bot._PROPOSALS.values() if p.get("status") == "pending"]
        assert len(props) == 1
        assert props[0].get("venue") == "krx"
        # 등록이 저장할 값도 같다.
        assert bot.proposal_item_venue(STOCK, props[0]["venue"]) == "krx"
    finally:
        bot._PROPOSALS.clear()


def test_single_proposal_unknown_venue_falls_back_to_auto(monkeypatch):
    """표에 없는 값은 종전과 같은 `auto` 다 — 없는 장을 열지 않는다."""
    texts = _send_single(monkeypatch, STOCK, venue="sor")
    assert texts and "08:00~20:00" in texts[0]


def test_single_proposal_nxt_is_carried(monkeypatch):
    """`nxt` 는 이제 표에 있다 — `auto` 로 조용히 바뀌지 않는다."""
    assert bot.normalize_proposal_venue("nxt") == "nxt"
    assert bot.proposal_item_venue(STOCK, "nxt") == "nxt"
    # 코인에는 여전히 안 실린다(없는 장을 열어 주지 않는다).
    assert bot.proposal_item_venue(COIN, "nxt") == "auto"


def test_single_proposal_krx_not_applied_to_coin(monkeypatch):
    """코인 단건에 `krx` 를 실어 보내도 한 글자도 안 적는다(없는 장)."""
    texts = _send_single(monkeypatch, COIN, venue="krx")
    assert texts and "🕒" not in texts[0]
    _send_single(monkeypatch, COIN, venue="krx", keep=True)
    try:
        props = [p for p in bot._PROPOSALS.values() if p.get("status") == "pending"]
        # 제안 칸에는 고른 값이 그대로 실리지만, 종목별 저장값은 `auto` 로 접힌다.
        assert bot.proposal_item_venue(COIN, props[0]["venue"]) == "auto"
    finally:
        bot._PROPOSALS.clear()


def test_single_proposal_default_unchanged(monkeypatch):
    """값을 안 넘기던 호출은 한 글자도 달라지지 않는다."""
    before = _send_single(monkeypatch, STOCK)
    after = _send_single(monkeypatch, STOCK, venue="auto")
    assert before[0] == after[0]


# ── 단건 발송 엔드포인트가 그 칸을 받는다 ──────────────────────────────────
# 함수에 인자를 달아 두어도 부르는 자리가 안 보내면 고객에게는 0건이다.
# (배치는 `/api/ai/image-propose` 가 이미 `venue` Form 을 받는다.)

class TestTelegramProposeVenue:
    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient
        from main import app
        return TestClient(app, raise_server_exceptions=True)

    def _capture(self, monkeypatch):
        seen = {}

        def _fake(user_id, items, chat_id=None, instance_id=None, venue=None):
            seen["venue"] = venue
            return {"sent": len(items), "failed": 0, "proposals": []}

        monkeypatch.setattr(bot, "send_strategy_proposal", _fake)
        return seen

    ITEM = {"code": "005930", "name": "삼성전자", "asset": "stock",
            "suggested": {"drop_pct": 5.0, "tiers": 3, "multiplier": 1.0,
                          "take_profit_pct": 5.0, "stop_loss_pct": 7.0}}

    def test_krx_reaches_the_bot(self, client, monkeypatch):
        """고른 값이 발송 함수까지 **실제로 간다** — 응답에도 적힌다."""
        seen = self._capture(monkeypatch)
        resp = client.post("/api/ai/telegram-propose",
                           json={"items": [self.ITEM], "venue": "krx"})
        assert resp.status_code == 200, resp.text
        assert seen["venue"] == "krx"
        assert resp.json()["venue"] == "krx"

    def test_default_is_auto(self, client, monkeypatch):
        """안 보내던 호출은 종전과 같은 `auto` 다."""
        seen = self._capture(monkeypatch)
        resp = client.post("/api/ai/telegram-propose", json={"items": [self.ITEM]})
        assert resp.status_code == 200, resp.text
        assert seen["venue"] == "auto"

    def test_unknown_venue_is_rejected_not_silently_fixed(self, client, monkeypatch):
        """못 받는 값을 `auto` 로 고쳐 놓고 성공이라 답하지 않는다(§178)."""
        seen = self._capture(monkeypatch)
        resp = client.post("/api/ai/telegram-propose",
                           json={"items": [self.ITEM], "venue": "sor"})
        assert resp.status_code == 400
        assert "sor" in resp.json()["detail"]
        assert "venue" not in seen, "거절했는데 발송 함수가 불렸다"

    def test_nxt_is_accepted(self, client, monkeypatch):
        """`nxt` 는 이제 받는다 — 이 경로만 거절해 형제 넷과 갈리지 않는다."""
        seen = self._capture(monkeypatch)
        resp = client.post("/api/ai/telegram-propose",
                           json={"items": [self.ITEM], "venue": "nxt"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["venue"] == "nxt"
        assert seen["venue"] == "nxt"
