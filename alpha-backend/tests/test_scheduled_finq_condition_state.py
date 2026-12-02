"""등록한 뒤 조건검색식을 지운 전략이 화면에서 사실을 말하는지 (2026-08-27).

근거(코드 실측):
  · 목록의 진입조건 칸은 조건검색식 진입을 `'조건검색식 충족'` 한 마디로 찍는다
    (폰 `src/api/client.ts` · PC `src/lib/scheduledEntry.ts` — 같은 표다).
    `entry_value` 가 가격이 아니라 **조건식 ID** 라 숫자를 못 붙이기 때문이다.
  · 등록 시점에는 `_finq_condition_guard` 가 없는 조건식을 400 으로 막는다.
    그러나 등록한 **뒤에** 조건검색 탭에서 지우는 것은 아무도 막지 않는다.
  · 그때부터 엔진 `_finq_condition_met` 은 `"삭제됨/소유권 불일치"` 를 **로그로만**
    남기고 `return False` 한다 — 화면에는 '조건검색식 충족 / 감시중' 만 남는다.

→ 고객은 조건이 아직 안 맞은 줄 알고 기다리는데, 전략은 영영 사지 않는다.
  여기서 고정하는 것은 값이 아니라 **고객이 그 사실을 보는가** 다(§178).
"""

from unittest.mock import MagicMock

from app.api.routes.scheduled_strategy import (
    FINQ_CONDITION_GONE_NOTICE,
    _with_finq_condition_state,
)


class _FakeCond:
    def __init__(self, cid, user_id=7, name="급등주 포착", rules=None):
        self.id = cid
        self.user_id = user_id
        self.name = name
        self.rules = [{"indicator": "rsi", "op": "<", "value": 30}] if rules is None else rules


def _db(conds):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = conds
    return db


def _row(**kw):
    """`_to_dict` 가 만드는 dict 중 이 함수가 보는 키만."""
    d = {
        "id": 11,
        "user_id": 7,
        "entry_condition_type": "finq_condition",
        "entry_value": 12,
        "status": "pending_entry",
        "asset_class": "stock",
        "buy_at_close": False,
    }
    d.update(kw)
    return d


class TestConditionAlive:
    def test_살아있는_조건식은_이름을_내려준다(self):
        rows = _with_finq_condition_state(_db([_FakeCond(12)]), [_row()])
        assert rows[0]["entry_condition_name"] == "급등주 포착"
        assert rows[0]["entry_condition_missing"] is False
        assert "entry_condition_notice" not in rows[0]


class TestConditionGone:
    def test_지워진_조건식은_사실과_고지문을_내려준다(self):
        rows = _with_finq_condition_state(_db([]), [_row()])
        assert rows[0]["entry_condition_missing"] is True
        assert rows[0]["entry_condition_name"] == ""
        assert rows[0]["entry_condition_notice"] == FINQ_CONDITION_GONE_NOTICE

    def test_규칙이_비면_있어도_없는_것으로_본다(self):
        # 엔진도 `if not rules:` 로 보류한다 — 화면이 다른 말을 하면 안 된다.
        rows = _with_finq_condition_state(_db([_FakeCond(12, rules=[])]), [_row()])
        assert rows[0]["entry_condition_missing"] is True
        assert rows[0]["entry_condition_notice"] == FINQ_CONDITION_GONE_NOTICE

    def test_남의_조건식은_없는_것으로_본다(self):
        # 소유권 조건은 엔진(`_finq_condition_met`)과 같다.
        rows = _with_finq_condition_state(_db([_FakeCond(12, user_id=999)]), [_row()])
        assert rows[0]["entry_condition_missing"] is True


class TestSilence:
    """말할 자격이 없을 때는 말하지 않는다(§178)."""

    def test_조건검색식_진입이_아니면_아무것도_붙이지_않는다(self):
        row = _row(entry_condition_type="rsi_below", entry_value=30)
        rows = _with_finq_condition_state(_db([]), [row])
        assert "entry_condition_missing" not in rows[0]
        assert "entry_condition_name" not in rows[0]
        assert "entry_condition_notice" not in rows[0]

    def test_이미_진입한_전략에는_고지하지_않는다(self):
        # 엔진은 `status == "pending_entry"` 일 때만 진입 조건을 본다.
        rows = _with_finq_condition_state(_db([]), [_row(status="entered")])
        assert rows[0]["entry_condition_missing"] is True   # 사실은 사실대로
        assert "entry_condition_notice" not in rows[0]      # 지난 이야기는 안 한다

    def test_종가매수_전략에는_고지하지_않는다(self):
        # 종가매수(stock)는 진입 조건을 **한 번도 평가하지 않고** 마감 시각에 산다.
        # 조건식이 없어도 매수는 나가므로 "매수하지 않습니다" 는 거짓이 된다.
        rows = _with_finq_condition_state(
            _db([]), [_row(buy_at_close=True, asset_class="stock")])
        assert rows[0]["entry_condition_missing"] is True
        assert "entry_condition_notice" not in rows[0]

    def test_조회에_실패하면_삭제됨으로_단정하지_않는다(self):
        db = MagicMock()
        db.query.side_effect = RuntimeError("DB 접속 실패")
        rows = _with_finq_condition_state(db, [_row()])
        assert "entry_condition_missing" not in rows[0]
        assert "entry_condition_notice" not in rows[0]
