# -*- coding: utf-8 -*-
"""지워진 조건검색식을 **전략을 버리지 않고** 다시 지정할 수 있는가 (2026-08-27).

근거(코드 실측):
  · 직전 회차들(`e73de799`·`acc7dd7d`)이 폰·PC 에 "이 전략은 매수하지 않습니다" 고지를
    띄웠다. 그런데 그 고지가 시키는 일은 "전략을 **새로 등록하세요**" 였다 —
    `app/api/routes/scheduled_strategy.py` 에 수정 경로가 **하나도 없었기 때문**이다
    (POST 등록 / DELETE 취소 / pause·resume / halt-buy·resume-buy 가 전부. PUT·PATCH 없음).
  · 즉 고객은 조건식 하나가 지워졌다는 이유로 종목·수량·익절·손절·만기까지 전부
    처음부터 다시 입력해야 했다.

→ 여기서 고정하는 것은 **진입 조건식 하나만 갈아끼우고 나머지는 그대로인가**,
  그리고 **등록과 같은 잣대(소유권·규칙·진입 전)로 막는가** 다.
"""

import pytest
from fastapi import HTTPException

from app.api.routes.scheduled_strategy import (
    EntryConditionRetarget,
    retarget_entry_condition,
)
from app.models.models import ScheduledStrategy


class _FakeCond:
    def __init__(self, cid, user_id=7, name="급등주 포착", rules=None):
        self.id = cid
        self.user_id = user_id
        self.name = name
        self.rules = [{"indicator": "rsi", "op": "<", "value": 30}] if rules is None else rules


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

    def all(self):
        return list(self._rows)


class _FakeDB:
    """모델별로 다른 행을 돌려주는 최소 세션 — 소유권 필터는 호출부가 이미 건다."""

    def __init__(self, strategy=None, conds=()):
        self.strategy = strategy
        self.conds = list(conds)
        self.commits = 0

    def query(self, model, *rest):
        if getattr(model, "__name__", "") == "ScheduledStrategy":
            return _FakeQuery([self.strategy] if self.strategy is not None else [])
        return _FakeQuery(self.conds)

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
    s.entry_condition_type = "finq_condition"
    s.entry_value = 12.0          # 지워진 조건식 ID
    s.entry_size_type = "amount"
    s.entry_size_value = 1_000_000
    s.take_profit_pct = 5.0
    s.stop_loss_pct = 3.0
    s.status = "pending_entry"
    for k, v in kw.items():
        setattr(s, k, v)
    return s


def _call(db, condition_id=99, user=None):
    return retarget_entry_condition(
        strategy_id=11,
        body=EntryConditionRetarget(condition_id=condition_id),
        current_user=user or _FakeUser(),
        db=db,
    )


class TestRetargetWorks:
    def test_지워진_조건식을_살아있는_조건식으로_갈아끼운다(self):
        db = _FakeDB(_strategy(), [_FakeCond(99, name="눌림목 반등")])
        out = _call(db)
        assert db.strategy.entry_value == 99          # 컬럼이 실제로 바뀌었다
        assert db.commits == 1
        assert out["entry_value"] == 99

    def test_바뀐_뒤의_사실을_그대로_실어_보낸다(self):
        # 목록·상세와 같은 한 벌(`_with_finq_condition_state`)을 거쳐 나가야
        # 화면이 새 이름을 곧바로 띄우고 경고가 사라진다.
        db = _FakeDB(_strategy(), [_FakeCond(99, name="눌림목 반등")])
        out = _call(db)
        assert out["entry_condition_name"] == "눌림목 반등"
        assert out["entry_condition_missing"] is False
        assert "entry_condition_notice" not in out

    def test_진입_조건식_말고는_한_줄도_안_바꾼다(self):
        # 고객이 잃을까 두려워하는 것은 조건식이 아니라 **나머지 설정**이다.
        db = _FakeDB(_strategy(), [_FakeCond(99)])
        out = _call(db)
        assert out["symbol"] == "005930"
        assert out["entry_size_value"] == 1_000_000
        assert out["take_profit_pct"] == 5.0
        assert out["stop_loss_pct"] == 3.0
        assert out["status"] == "pending_entry"
        assert out["entry_condition_type"] == "finq_condition"

    def test_살아있는_조건식도_다른_조건식으로_바꿀_수_있다(self):
        # '지워졌을 때만' 으로 좁히면 조건식을 잘못 고른 고객은 여전히 못 고친다.
        db = _FakeDB(_strategy(entry_value=12.0), [_FakeCond(99)])
        _call(db)
        assert db.strategy.entry_value == 99


class TestGuards:
    def test_없는_전략은_404(self):
        with pytest.raises(HTTPException) as e:
            _call(_FakeDB(None, [_FakeCond(99)]))
        assert e.value.status_code == 404

    def test_조건검색식_진입이_아니면_거절한다(self):
        db = _FakeDB(_strategy(entry_condition_type="rsi_below", entry_value=30.0),
                     [_FakeCond(99)])
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        # ★가격 조건 전략의 entry_value 를 조건식 ID 로 덮으면 진입가가 깨진다★
        assert db.strategy.entry_value == 30.0

    @pytest.mark.parametrize("status", ["entered", "paused", "exited", "expired", "cancelled"])
    def test_진입을_기다리는_전략만_바꾼다(self, status):
        db = _FakeDB(_strategy(status=status), [_FakeCond(99)])
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        assert db.strategy.entry_value == 12.0
        assert db.commits == 0

    def test_남의_조건식_없는_조건식은_거절한다(self):
        # 소유권 필터는 쿼리가 걸고, 여기서는 '못 찾았을 때' 를 고정한다.
        db = _FakeDB(_strategy(), [])
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        assert db.strategy.entry_value == 12.0

    def test_규칙이_비어_있으면_거절한다(self):
        # 엔진도 `if not rules:` 로 보류한다 — 등록(`_finq_condition_guard`)과 같은 잣대다.
        db = _FakeDB(_strategy(), [_FakeCond(99, rules=[])])
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        assert "규칙이 없습니다" in e.value.detail
        assert db.strategy.entry_value == 12.0
