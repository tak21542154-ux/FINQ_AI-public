# -*- coding: utf-8 -*-
"""📜 「내 기록」 표의 「종목」 칸 — 코드만 서던 자리에 이름을 함께 보낸다.

★고객이 겪던 것★ 감사 기록의 `symbol` 은 종목**코드**다(`log_order_audit` 의 열한
칸에 이름 칸이 0개). 🔔 알림함은 `cb610bd23` 계열에서 이름을 되찾아 적는데
「📜 내 기록」 표는 그대로 「005930」 이었다 — 같은 체결을 같은 앱의 두 화면이
서로 다른 말로 불렀다.

이 시험이 못질하는 것 ::
  ⑴ 이름을 알면 새 칸 `symbol_name` 에 **이름만** 담는다(꼴은 화면이 고른다).
  ⑵ 모르면 ``""`` — ★이름을 지어내지 않는다(§178)★.
  ⑶ 전략의 종목이 뒤에 바뀐 행에는 새 이름을 붙이지 않는다.
  ⑷ 기계가 읽는 칸(`symbol`)은 한 글자도 안 바뀐다.
  ⑸ 🔔 알림함이 쓰는 `_symbol_text` 의 답은 **종전과 모든 값에서 같다**
     (판정을 `_symbol_name` 으로 옮겼을 뿐이다 — 알림 문구 0글자 변경).
"""
import pytest

from app.services.audit_service import _symbol_name, _symbol_text

NAMES = {7: ("005930", "삼성전자")}


# ── ⑴ 이름을 알면 이름만 ────────────────────────────────────────────────────
def test_known_name_returns_name_only():
    assert _symbol_name("005930", NAMES, 7) == "삼성전자"


def test_strategy_id_accepts_string_number():
    assert _symbol_name("005930", NAMES, "7") == "삼성전자"


# ── ⑵ 모르면 빈 문자열(§178) ────────────────────────────────────────────────
@pytest.mark.parametrize("names", [None, {}, {9: ("005930", "삼성전자")}])
def test_unknown_name_is_empty(names):
    assert _symbol_name("005930", names, 7) == ""


@pytest.mark.parametrize("sid", [None, "", "abc", object()])
def test_missing_strategy_id_is_empty(sid):
    assert _symbol_name("005930", NAMES, sid) == ""


def test_empty_symbol_is_empty():
    assert _symbol_name("", NAMES, 7) == ""
    assert _symbol_name(None, NAMES, 7) == ""


def test_name_equal_to_code_is_empty():
    """이름을 안 적어 코드가 그대로 들어간 행 — 같은 말을 두 번 적지 않는다."""
    assert _symbol_name("005930", {7: ("005930", "005930")}, 7) == ""


# ── ⑶ 전략의 종목이 바뀐 행 ─────────────────────────────────────────────────
def test_symbol_changed_later_keeps_no_name():
    """전략이 지금은 000660 인데 이 기록은 005930 — 새 이름을 붙이면 거짓이다."""
    assert _symbol_name("005930", {7: ("000660", "SK하이닉스")}, 7) == ""


# ── ⑸ 🔔 알림함 문구는 0글자 바뀌지 않는다 ──────────────────────────────────
@pytest.mark.parametrize("symbol,names,sid,expect", [
    ("005930", NAMES, 7, "삼성전자(005930)"),
    ("005930", NAMES, "7", "삼성전자(005930)"),
    ("005930", None, 7, "005930"),
    ("005930", {}, 7, "005930"),
    ("005930", {9: ("005930", "삼성전자")}, 7, "005930"),
    ("005930", NAMES, None, "005930"),
    ("005930", {7: ("000660", "SK하이닉스")}, 7, "005930"),
    ("005930", {7: ("005930", "005930")}, 7, "005930"),
    ("AAPL", NAMES, 7, "AAPL"),
    ("", NAMES, 7, ""),
    (None, NAMES, 7, ""),
    ("  005930  ", NAMES, 7, "삼성전자(005930)"),
])
def test_symbol_text_unchanged_for_every_value(symbol, names, sid, expect):
    assert _symbol_text(symbol, names, sid) == expect


# ── ⑷ 타임라인 줄에 새 칸이 서고 `symbol` 은 그대로다 ───────────────────────
def test_timeline_row_carries_name_and_keeps_code(monkeypatch):
    from app.services import audit_service as mod

    rec = {"timestamp": "2026-10-02T01:00:00+00:00", "action": "BUY",
           "symbol": "005930", "quantity": 10, "price": 70000.0,
           "result": "SUCCESS", "strategy": "ScheduledStrategy#7",
           "meta": {"asset_class": "stock"}}
    monkeypatch.setattr(mod, "get_audit_logs", lambda **kw: [rec])
    monkeypatch.setattr(mod, "_strategy_asset_classes", lambda *a, **k: {})
    monkeypatch.setattr(mod, "_strategy_symbol_names", lambda *a, **k: NAMES)

    class _Q:
        def filter(self, *a, **k): return self
        def with_entities(self, *a, **k): return self
        def distinct(self): return self
        def order_by(self, *a, **k): return self
        def limit(self, *a, **k): return self
        def all(self): return []

    class _Db:
        def query(self, *a, **k): return _Q()
        def close(self): pass

    import app.db.database as _dbmod
    monkeypatch.setattr(_dbmod, "SessionLocal", lambda: _Db())

    rows = mod.get_user_timeline(user_id=1, days=7)
    assert len(rows) == 1
    assert rows[0]["symbol"] == "005930"          # 기계 칸 — 한 글자도 안 바뀐다
    assert rows[0]["symbol_name"] == "삼성전자"     # 사람이 읽는 새 칸
    assert rows[0]["title"].startswith("005930 ")  # 제목은 이 조각이 안 건드린다


def test_timeline_row_without_name_is_empty_string(monkeypatch):
    """이름을 모르는 고객 — 새 칸은 `""` 라 화면이 종전처럼 코드만 그린다."""
    from app.services import audit_service as mod

    rec = {"timestamp": "2026-10-02T01:00:00+00:00", "action": "BUY",
           "symbol": "005930", "quantity": 10, "price": 70000.0,
           "result": "SUCCESS", "strategy": "ScheduledStrategy#7", "meta": {}}
    monkeypatch.setattr(mod, "get_audit_logs", lambda **kw: [rec])
    monkeypatch.setattr(mod, "_strategy_asset_classes", lambda *a, **k: {})
    monkeypatch.setattr(mod, "_strategy_symbol_names", lambda *a, **k: {})

    class _Q:
        def filter(self, *a, **k): return self
        def with_entities(self, *a, **k): return self
        def distinct(self): return self
        def order_by(self, *a, **k): return self
        def limit(self, *a, **k): return self
        def all(self): return []

    class _Db:
        def query(self, *a, **k): return _Q()
        def close(self): pass

    import app.db.database as _dbmod
    monkeypatch.setattr(_dbmod, "SessionLocal", lambda: _Db())

    rows = mod.get_user_timeline(user_id=1, days=7)
    assert rows[0]["symbol_name"] == ""
    assert rows[0]["symbol"] == "005930"
