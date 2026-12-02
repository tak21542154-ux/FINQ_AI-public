"""조건검색식 진입(`finq_condition`) 등록 — 화면에 있는데 서버가 422 로 막던 것.

★이 테스트가 고정하는 것★
  ① 데스크톱 전략 폼의 '진입 신호원 = 조건검색식 (핀큐AI)' 로 만든 등록 요청이
     스키마를 통과한다. 여태 `ScheduledStrategyCreate` 패턴에 `finq_condition`
     이 없어 **422** 였다 — 엔진(`_finq_condition_met`)은 진작 지원하는데
     등록만 못 했다.
  ② `condition_search`(영웅문 조건식)는 여전히 막는다 — 키움 조건검색 WS 미연결
     이라 등록해도 영원히 발동하지 않는다. 발동 못 하는 것을 '감시중' 이라
     보여주면 거짓말이다(§178).
  ③ 조건식 ID(=`entry_value`) 가 0 이거나, 없는/남의 조건식이거나, 규칙이 빈
     조건식이면 **등록 시점에** 사유와 함께 거절한다. 그러지 않으면 전략은
     '감시중' 으로 앉아 만료까지 아무 일도 안 한다.
  ④ 조건검색식 진입을 평가할 수 있는 자산군(국내주식·해외주식·코인) 밖은 거절.
"""
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.api.routes.scheduled_strategy import (
    ScheduledStrategyCreate,
    _entry_value_guard,
    _finq_condition_guard,
)


def _body(**kw):
    base = dict(
        instance_id=1,
        asset_class="stock",
        symbol="005930",
        entry_condition_type="finq_condition",
        entry_value=12,
        entry_size_value=100000,
        consent_accepted=True,
        consent_signature="홍길동",
    )
    base.update(kw)
    return ScheduledStrategyCreate(**base)


class TestSchema:
    def test_finq_condition_accepted(self):
        assert _body().entry_condition_type == "finq_condition"

    @pytest.mark.parametrize(
        "t", ["price_below", "price_above", "rsi_below", "macd_cross_up",
              "ma_cross_up", "bb_lower", "market"])
    def test_existing_entries_unchanged(self, t):
        assert _body(entry_condition_type=t, entry_value=1).entry_condition_type == t

    def test_condition_search_still_rejected(self):
        # 키움 WS 미연결 — 등록시키면 영원히 발동하지 않는다(§178).
        with pytest.raises(ValidationError):
            _body(entry_condition_type="condition_search")


class TestEntryValue:
    def test_condition_id_is_required(self):
        # 조건식 ID 가 없으면 엔진은 매 점검마다 보류만 한다 — 등록에서 막는다.
        with pytest.raises(HTTPException) as e:
            _entry_value_guard("finq_condition", 0.0)
        assert e.value.status_code == 400
        assert "조건검색식" in str(e.value.detail)

    def test_condition_id_present_passes(self):
        _entry_value_guard("finq_condition", 12.0)


class _Cond:
    def __init__(self, name="내 조건식", rules=None):
        self.name = name
        self.rules = rules if rules is not None else [{"indicator": "rsi", "op": "<=", "value": 30}]


class _Query:
    def __init__(self, result):
        self._result = result

    def filter(self, *a, **kw):
        return self

    def first(self):
        return self._result


class _DB:
    def __init__(self, result):
        self._result = result

    def query(self, *a, **kw):
        return _Query(self._result)


class _User:
    id = 7


class TestFinqConditionGuard:
    def test_other_entry_types_untouched(self):
        # 조건검색식이 아닌 전략은 이 가드가 DB 조차 보지 않는다.
        _finq_condition_guard(_DB(None), _User(), _body(entry_condition_type="market", entry_value=0))

    def test_owned_condition_with_rules_passes(self):
        _finq_condition_guard(_DB(_Cond()), _User(), _body())

    def test_missing_or_foreign_condition_rejected(self):
        # 소유권 필터에 걸려 없는 것과 남의 것은 서버에서 구분되지 않는다 — 둘 다 400.
        with pytest.raises(HTTPException) as e:
            _finq_condition_guard(_DB(None), _User(), _body())
        assert e.value.status_code == 400
        assert "찾을 수 없습니다" in str(e.value.detail)

    def test_condition_without_rules_rejected(self):
        with pytest.raises(HTTPException) as e:
            _finq_condition_guard(_DB(_Cond(rules=[])), _User(), _body())
        assert e.value.status_code == 400
        assert "규칙" in str(e.value.detail)

    @pytest.mark.parametrize("ac", ["spot", "futures", "kr_futures", "kr_options"])
    def test_unsupported_asset_class_rejected(self, ac):
        # 엔진 `_s9_symbol_candles` 가 캔들을 못 받는 자산군 — 영원히 미발동한다.
        with pytest.raises(HTTPException) as e:
            _finq_condition_guard(_DB(_Cond()), _User(), _body(asset_class=ac, symbol="BTC-USDT"))
        assert e.value.status_code == 400
        assert "영원히" in str(e.value.detail)

    @pytest.mark.parametrize("ac,sym", [("stock", "005930"), ("us_stock", "AAPL"), ("crypto", "KRW-BTC")])
    def test_supported_asset_classes_pass(self, ac, sym):
        _finq_condition_guard(_DB(_Cond()), _User(), _body(asset_class=ac, symbol=sym))
