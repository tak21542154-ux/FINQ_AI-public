# -*- coding: utf-8 -*-
"""이미 등록된 국내주식 예약 전략의 **주문 접수 시간대**를 전략을 버리지 않고 바꿀 수 있는가
(2026-09-11, BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²).

근거(코드 실측):
  · `venue` 는 등록(`POST ""`, `ScheduledStrategyCreate.venue`) 때만 정해졌고 이 라우터에
    수정 경로가 **0건**이었다(등록 / 취소 / pause·resume / halt-buy·resume-buy /
    entry-condition 뿐. PUT·PATCH 없음).
  · 그런데 이 값은 엔진이 **몇 시까지 주문을 받는지**를 가른다
    (`_kr_offhours_note`, `scheduled_strategy_engine.py:2044` → `app/core/venues.py`:
    krx 09:00~15:30 · nxt/auto 08:00~20:00).
  · 등록 폼이 여태 이 필드를 안 보냈으므로 오늘 돌고 있는 국내주식 예약 전략은 전부
    `auto` 다 — 15:30 뒤에도 20:00 까지 주문을 낸다. 정규장으로 좁히려면 고객은
    **살아 있는 전략을 버리고 처음부터 다시 등록**하는 수밖에 없었다.

→ 여기서 고정하는 것은 **접수 시간대 하나만 바뀌고 나머지는 그대로인가**, 그리고
  **엔진이 이 값을 보지 않는 자리(비국내주식)·지난 이야기(종료된 전략)를 막는가** 다.
"""

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.api.routes import scheduled_strategy as ss
from app.api.routes.scheduled_strategy import VenueRetarget, retarget_venue
from app.models.models import ScheduledStrategy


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
    """최소 세션 — 소유권 필터는 호출부가 이미 건다."""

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
    s.venue = "auto"
    s.entry_condition_type = "price_below"
    s.entry_value = 70000.0
    s.entry_size_type = "amount"
    s.entry_size_value = 1_000_000
    s.take_profit_pct = 5.0
    s.stop_loss_pct = 3.0
    s.status = "pending_entry"
    for k, v in kw.items():
        setattr(s, k, v)
    return s


def _call(db, venue="krx", user=None):
    return retarget_venue(
        strategy_id=11,
        body=VenueRetarget(venue=venue),
        current_user=user or _FakeUser(),
        db=db,
    )


class TestRetargetWorks:
    def test_auto_전략을_정규장만으로_좁힌다(self):
        # 고객이 하려던 바로 그 일 — 15:30 뒤에 주문이 나가는 것을 막는다.
        db = _FakeDB(_strategy(venue="auto"))
        out = _call(db, "krx")
        assert db.strategy.venue == "krx"      # 컬럼이 실제로 바뀌었다
        assert db.commits == 1
        assert out["venue"] == "krx"

    def test_다시_넓힐_수도_있다(self):
        db = _FakeDB(_strategy(venue="krx"))
        out = _call(db, "auto")
        assert out["venue"] == "auto"

    def test_nxt_도_받는다(self):
        # 폰 등록 폼이 오늘도 고르게 하는 값이다(`scheduled-new.tsx`).
        db = _FakeDB(_strategy(venue="auto"))
        assert _call(db, "nxt")["venue"] == "nxt"

    def test_접수_시간대_말고는_한_줄도_안_바꾼다(self):
        # 고객이 잃을까 두려워하는 것은 거래소가 아니라 **나머지 설정**이다.
        db = _FakeDB(_strategy())
        out = _call(db, "krx")
        assert out["symbol"] == "005930"
        assert out["entry_value"] == 70000.0
        assert out["entry_size_value"] == 1_000_000
        assert out["take_profit_pct"] == 5.0
        assert out["stop_loss_pct"] == 3.0
        assert out["status"] == "pending_entry"

    def test_일시정지된_전략도_고칠_수_있다(self):
        # 재개하면 그 시간대로 다시 주문한다 — 멈춘 동안 고쳐 두는 것이 고객이 하려는 일이다.
        db = _FakeDB(_strategy(status="paused"))
        assert _call(db, "krx")["venue"] == "krx"

    def test_이미_진입한_전략도_고칠_수_있다(self):
        # 청산 주문도 같은 접수 창을 쓴다.
        db = _FakeDB(_strategy(status="entered"))
        assert _call(db, "krx")["venue"] == "krx"


class TestGuards:
    def test_남의_전략은_없는_것으로_본다(self):
        db = _FakeDB(None)
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 404
        assert db.commits == 0

    @pytest.mark.parametrize("ac", ["crypto", "us_stock", "kr_futures"])
    def test_엔진이_안_보는_자산군은_막는다(self, ac):
        # `_kr_offhours_note` 는 첫 줄에서 `asset_class != 'stock'` 이면 아무것도 안 한다.
        # 여기서 통과시키면 화면에는 뭔가 한 것처럼 보이는데 엔진은 한 글자도 안 본다(§178).
        db = _FakeDB(_strategy(asset_class=ac))
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        # 사유문은 **고객 말**로 자산군을 적는다 — 내부 id 를 읽히지 않는다
        # (2026-10-02 `_ac_label`. 종전엔 `assert ac in detail` 로 결함을 못박고 있었다).
        d = str(e.value.detail)
        assert f"(자산군: {ss._ac_label(ac)})." in d, d
        assert ac not in d, d
        assert db.commits == 0

    @pytest.mark.parametrize("st", ["exited", "expired", "cancelled"])
    def test_끝난_전략의_지난_이야기는_안_고친다(self, st):
        # 취소(`DELETE`)와 같은 잣대.
        db = _FakeDB(_strategy(status=st))
        with pytest.raises(HTTPException) as e:
            _call(db)
        assert e.value.status_code == 400
        assert db.commits == 0

    @pytest.mark.parametrize("bad", ["", "KRX", "kospi", "auto ", "nxt;drop"])
    def test_표에_없는_거래소는_받지_않는다(self, bad):
        # 등록(`ScheduledStrategyCreate.venue`)과 **같은 pattern** 이다 — 갈라지면
        # 등록은 막히는데 재지정은 통과하는 구멍이 생긴다.
        with pytest.raises(ValidationError):
            VenueRetarget(venue=bad)
