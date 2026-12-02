# -*- coding: utf-8 -*-
"""🔔 알림함 체결 줄의 「무슨 종목인가」 — 코드만 서던 자리에 이름을 함께 세운다.

★고객이 겪던 것(2026-10-02 · 실로그로 셌다 · 추측 0건)★ 감사 기록의 `symbol` 은
종목코드뿐이다(`log_order_audit` 의 열한 칸에 이름 칸이 0개). 그 값이 알림함 본문에
가공 없이 그대로 서서 국내주식 고객은 「005930 10주 @ 70,000원」 을 읽었다.
`logs/audit/*.jsonl` 의 BUY·SELL 4,903줄 중 **894줄**이 여섯자리 숫자 코드다.

이 시험이 못질하는 것 ::
  ⑴ 이름을 알면 「{이름}({코드})」 — 코드를 버리지 않는다.
  ⑵ 모르면 **코드 그대로**(§178 — 이름을 지어내지 않는다).
  ⑶ 전략의 종목이 뒤에 바뀐 행에는 새 이름을 붙이지 않는다.
  ⑷ 기계가 읽는 칸(`symbol`·`id`)은 한 글자도 안 바뀐다.
"""
import pytest

from app.api.routes.notifications import _audit_to_notification
from app.services.audit_service import _symbol_text

NAMES = {7: ("005930", "삼성전자")}


def _rec(action="BUY", result="SUCCESS", symbol="005930", qty=10, price=70000.0,
         strategy="ScheduledStrategy#7"):
    return {"timestamp": "2026-10-02T01:00:00+00:00", "action": action,
            "symbol": symbol, "qty": qty, "price": price, "result": result,
            "strategy": strategy}


# ── ⑴ 이름을 알면 이름과 코드를 함께 ────────────────────────────────────────
def test_buy_fill_body_shows_name_with_code():
    n = _audit_to_notification(_rec(), {7: "stock"}, NAMES)
    assert n["title"] == "매수 체결"
    assert n["message"].startswith("삼성전자(005930) ")
    assert "005930 10" not in n["message"]


def test_sell_fill_body_shows_name_with_code():
    n = _audit_to_notification(_rec(action="SELL"), {7: "stock"}, NAMES)
    assert n["message"].startswith("삼성전자(005930) ")


def test_blocked_line_shows_name_with_code():
    rec = _rec(result="BLOCKED_LICENSE", qty=0, price=0)
    n = _audit_to_notification(rec, {7: "stock"}, NAMES)
    assert n["title"] == "매수 차단"
    assert n["message"].startswith("삼성전자(005930) — ")


def test_non_buy_sell_line_shows_name_with_code():
    rec = _rec(action="FUTURES_STRATEGY_LIVE_CONSENT", result="CONSENT",
               qty=0, price=0)
    n = _audit_to_notification(rec, {7: "stock"}, NAMES)
    assert n["message"].startswith("삼성전자(005930) — ")


# ── ⑵ 모르면 코드 그대로(§178) ──────────────────────────────────────────────
@pytest.mark.parametrize("names", [None, {}, {9: ("005930", "삼성전자")}])
def test_unknown_name_keeps_code_only(names):
    n = _audit_to_notification(_rec(), {7: "stock"}, names)
    assert n["message"].startswith("005930 ")
    assert "삼성전자" not in n["message"]


def test_record_without_strategy_keeps_code_only():
    n = _audit_to_notification(_rec(strategy=None), {7: "stock"}, NAMES)
    assert n["message"].startswith("005930 ")


def test_blank_name_row_is_not_in_table_so_code_only():
    # `_strategy_symbol_names` 가 빈 이름을 아예 안 담는다 — 그 상태를 그대로 센다.
    n = _audit_to_notification(_rec(), {7: "stock"}, {7: ("005930", "")})
    assert n["message"].startswith("005930 ")


# ── ⑶ 엉뚱한 이름을 붙이지 않는다 ───────────────────────────────────────────
def test_strategy_symbol_changed_later_keeps_code_only():
    # 그 전략은 지금 000660 을 보고 있다 — 옛 005930 체결 줄에 새 이름이 서면 안 된다.
    n = _audit_to_notification(_rec(), {7: "stock"}, {7: ("000660", "SK하이닉스")})
    assert n["message"].startswith("005930 ")
    assert "SK하이닉스" not in n["message"]


def test_name_same_as_code_keeps_code_only():
    n = _audit_to_notification(_rec(), {7: "stock"}, {7: ("005930", "005930")})
    assert n["message"].startswith("005930 ")
    assert "005930(005930)" not in n["message"]


# ── ⑷ 기계가 읽는 칸은 안 건드린다 ──────────────────────────────────────────
def test_symbol_field_and_id_stay_raw_code():
    with_name = _audit_to_notification(_rec(), {7: "stock"}, NAMES)
    plain = _audit_to_notification(_rec(), {7: "stock"}, None)
    assert with_name["symbol"] == plain["symbol"] == "005930"
    assert with_name["id"] == plain["id"]
    assert with_name["type"] == plain["type"]
    assert with_name["raw_result"] == plain["raw_result"]


# ── 해외·코인 티커는 손대지 않는다(표에 없으면 종전 그대로) ────────────────
def test_us_ticker_without_name_unchanged():
    n = _audit_to_notification(_rec(symbol="AAPL"), {7: "us_stock"}, NAMES)
    assert n["message"].startswith("AAPL ")


def test_us_ticker_with_name_shows_both():
    n = _audit_to_notification(_rec(symbol="AAPL"), {7: "us_stock"},
                               {7: ("AAPL", "Apple Inc.")})
    assert n["message"].startswith("Apple Inc.(AAPL) ")


# ── 순수 함수 직접 ──────────────────────────────────────────────────────────
def test_symbol_text_pure():
    assert _symbol_text("005930", NAMES, 7) == "삼성전자(005930)"
    assert _symbol_text("005930", NAMES, None) == "005930"
    assert _symbol_text("005930", NAMES, "7") == "삼성전자(005930)"
    assert _symbol_text("005930", NAMES, "ab") == "005930"
    assert _symbol_text("", NAMES, 7) == ""
    assert _symbol_text(None, NAMES, 7) == ""
    assert _symbol_text(" 005930 ", NAMES, 7) == "삼성전자(005930)"
