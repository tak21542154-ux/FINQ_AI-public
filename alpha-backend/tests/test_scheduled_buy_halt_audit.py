# -*- coding: utf-8 -*-
"""매수정지를 켜고 끈 일이 고객 「📜 내 기록」에 남는가
(2026-09-28, BACKLOG ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ).

근거(코드 실측 · 추측 0건):
  · 같은 라우터에서 `record_audit` 을 부르는 자리는 넷이었다 — `/pause`·`/resume`·
    `/entry-condition`·`/venue`. **`/halt-buy`·`/resume-buy` 만 0곳**이었다.
  · 그래서 고객이 신규매수를 막아 둔 뒤 「왜 이 전략이 안 샀나」를 되짚으면 타임라인에
    **멈춘 사실 자체가 0줄**이라, 장이 안 온 회·서버가 죽은 회와 구분되지 않았다.
    고객지원도 같은 타임라인을 본다.

→ 여기서 고정하는 것은 ⑴ 두 라우트가 줄을 남기는가 ⑵ 바뀐 것이 0개인 회(이미 막혀
  있는데 또 막기 · 안 막혀 있는데 풀기)에는 안 남기는가 ⑶ 고객이 읽는 말이 한국어인가
  ⑷ 감사가 실패해도 손잡이는 동작하는가.
"""

import pytest

from app.api.routes import scheduled_strategy as route_mod
from app.api.routes.scheduled_strategy import halt_buy_scheduled, resume_buy_scheduled
from app.models.models import ScheduledStrategy
from app.services import audit_service
from app.services.audit_service import _event_title


class _FakeUser:
    def __init__(self, uid=7):
        self.id = uid


class _FakeQuery:
    def __init__(self, rows):
        self._rows = list(rows)

    def filter(self, *a, **kw):
        return self

    def first(self):
        return self._rows[0] if self._rows else None


class _FakeDB:
    def __init__(self, strategy=None):
        self.strategy = strategy
        self.commits = 0

    def query(self, model, *rest):
        if getattr(model, "__name__", "") == "ScheduledStrategy":
            return _FakeQuery([self.strategy] if self.strategy is not None else [])
        return _FakeQuery([])

    def commit(self):
        self.commits += 1

    def refresh(self, obj):
        pass


def _strategy(**kw):
    s = ScheduledStrategy()
    s.id = 11
    s.user_id = 7
    s.instance_id = 3
    s.asset_class = "stock"
    s.symbol = "005930"
    s.symbol_name = "삼성전자"
    s.status = "entered"
    s.buy_halted = False
    for k, v in kw.items():
        setattr(s, k, v)
    return s


@pytest.fixture
def recorded(monkeypatch):
    """`record_audit` 을 가로채 부른 값을 그대로 담는다 (라우트는 함수 안에서 import 한다)."""
    calls = []

    def _fake(db, *, user_id, action, instance_id=None, meta=None):
        calls.append({"user_id": user_id, "action": action,
                      "instance_id": instance_id, "meta": dict(meta or {})})
        return object()

    monkeypatch.setattr(audit_service, "record_audit", _fake)
    return calls


class TestLeavesARow:
    def test_매수정지가_타임라인에_남는다(self, recorded):
        db = _FakeDB(_strategy(buy_halted=False))
        out = halt_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert out["buy_halted"] is True
        assert [c["action"] for c in recorded] == ["STRATEGY_BUY_HALT"]
        c = recorded[0]
        assert c["user_id"] == 7
        assert c["instance_id"] == 3
        assert c["meta"]["strategy_id"] == 11
        assert c["meta"]["symbol"] == "005930"
        assert c["meta"]["asset_class"] == "stock"

    def test_해제도_남는다(self, recorded):
        db = _FakeDB(_strategy(buy_halted=True))
        out = resume_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert out["buy_halted"] is False
        assert [c["action"] for c in recorded] == ["STRATEGY_BUY_RESUME"]

    def test_상태_코드를_부제로_흘리지_않는다(self, recorded):
        """`_event_subtitle` 의 `STRATEGY_` 갈래는 `meta['from']` 을 괄호에 넣어
        「📜 내 기록」에 적는다 — 매수정지는 상태를 안 바꾸는 사건이라 적을 상태가 없다.
        (2026-10-02 조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ 가 그 괄호 안을 한글로 고쳤다 — 그래도 안 싣는다.)
        """
        db = _FakeDB(_strategy(status="pending_entry"))
        halt_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert "from" not in recorded[0]["meta"]


class TestSilentWhenNothingChanged:
    def test_이미_막혀_있으면_안_남긴다(self, recorded):
        db = _FakeDB(_strategy(buy_halted=True))
        halt_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert recorded == []

    def test_안_막혀_있는데_풀면_안_남긴다(self, recorded):
        db = _FakeDB(_strategy(buy_halted=False))
        resume_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert recorded == []


class TestHandleStillWorks:
    def test_감사가_터져도_매수정지는_걸린다(self, monkeypatch):
        """장부는 곁다리다 — 실패가 고객의 손잡이를 막으면 안 된다."""
        def _boom(*a, **kw):
            raise RuntimeError("audit down")

        monkeypatch.setattr(audit_service, "record_audit", _boom)
        db = _FakeDB(_strategy(buy_halted=False))
        out = halt_buy_scheduled(strategy_id=11, current_user=_FakeUser(), db=db)
        assert out["buy_halted"] is True
        assert db.commits == 1


class TestCustomerReadsKorean:
    @pytest.mark.parametrize("event_type,expected", [
        ("STRATEGY_BUY_HALT", "매수정지"),
        ("STRATEGY_BUY_RESUME", "매수정지 해제"),
    ])
    def test_라벨이_없으면_영문_코드가_찍힌다(self, event_type, expected):
        assert _event_title(event_type, "", {}) == expected

    def test_종목이_있으면_앞에_붙는다(self):
        assert _event_title("STRATEGY_BUY_HALT", "005930", {}) == "005930 매수정지"


def test_라우터가_여섯_자리에서_장부를_남긴다():
    """`/pause`·`/resume`·`/entry-condition`·`/venue` 넷에 매수정지 두 벌이 더해졌다."""
    import inspect

    src = inspect.getsource(route_mod)
    assert src.count("record_audit(") >= 6
    assert 'action="STRATEGY_BUY_HALT"' in src
    assert 'action="STRATEGY_BUY_RESUME"' in src
