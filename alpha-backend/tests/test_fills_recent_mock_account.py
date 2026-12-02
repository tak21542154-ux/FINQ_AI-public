"""체결 토스트가 «실계좌인지 모의인지» 말하지 않던 자리 (조각 ⓐ-3ᵖ³⁶).

배경(소스 실측):
  `GET /api/instances/fills/recent` 는 체결마다 `instance_name` 만 실었다.
  실계좌와 모의계좌 이름이 비슷한 고객에게 그 이름은 «돈이 실제로 나갔는가» 를
  말해 주지 못한다. 보유 목록(`/api/account/holdings`)은 이미 `is_mock` 을 함께
  내고 있었다 — 체결만 빠져 있었다.

여기서 고정하는 계약:
  · 체결 줄마다 `is_mock` 이 실린다 (그 인스턴스의 값 그대로)
  · 계좌를 못 찾으면 `is_mock` 은 **None** — False(=실계좌)로 단정하지 않는다(§178)
  · DB 값이 None 이면 그대로 None (기본값을 지어내지 않는다)
  · 값을 바꾸지 않는다 — 수량·가격·side·fill_id 는 종전 그대로
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from app.api.routes.instances import get_recent_fills
from app.models.models import TradingInstance as TradingInstanceModel


def _inst(id_, name, is_mock):
    i = MagicMock()
    i.id = id_
    i.name = name
    i.is_mock = is_mock
    return i


def _strategy(id_, instance_id, when):
    s = MagicMock()
    s.id = id_
    s.instance_id = instance_id
    s.symbol = "005930"
    s.symbol_name = "삼성전자"
    s.asset_class = "stock"
    s.entry_filled_at = when
    s.entry_fill_qty = 10
    s.entry_fill_price = 70000
    s.exit_filled_at = None
    s.exit_fill_price = None
    return s


def _db(insts, strategies):
    """모델별로 갈라 주는 최소 세션 — 라우트가 부르는 체인만 흉내낸다."""
    def query(model):
        q = MagicMock()
        if model is TradingInstanceModel:
            q.filter.return_value.all.return_value = insts
        else:
            q.filter.return_value.order_by.return_value.limit.return_value.all.return_value = strategies
        return q

    db = MagicMock()
    db.query.side_effect = query
    return db


def _call(insts, strategies):
    user = MagicMock()
    user.id = 1
    return get_recent_fills(current_user=user, db=_db(insts, strategies))


NOW = datetime.now(timezone.utc) - timedelta(minutes=1)


def test_real_account_fill_says_not_mock():
    out = _call([_inst(3, "메인", False)], [_strategy(11, 3, NOW)])
    assert len(out["fills"]) == 1
    assert out["fills"][0]["is_mock"] is False
    assert out["fills"][0]["instance_name"] == "메인"


def test_mock_account_fill_says_mock():
    out = _call([_inst(4, "메인", True)], [_strategy(12, 4, NOW)])
    assert out["fills"][0]["is_mock"] is True


def test_same_name_accounts_are_told_apart():
    """★이 자리를 고친 이유★ 이름이 같으면 이름만으로는 가를 수 없다."""
    insts = [_inst(3, "메인", False), _inst(4, "메인", True)]
    out = _call(insts, [_strategy(11, 3, NOW), _strategy(12, 4, NOW)])
    by_id = {f["fill_id"]: f for f in out["fills"]}
    assert by_id["entry-11"]["instance_name"] == by_id["entry-12"]["instance_name"] == "메인"
    assert by_id["entry-11"]["is_mock"] is False
    assert by_id["entry-12"]["is_mock"] is True


def test_unknown_account_is_none_not_real():
    """★모르면 아무 말도 하지 않는다(§178)★ 못 찾은 계좌를 실계좌로 단정하지 않는다."""
    out = _call([], [_strategy(11, 99, NOW)])
    assert out["fills"][0]["is_mock"] is None
    assert out["fills"][0]["instance_name"] == ""


def test_db_null_stays_none():
    out = _call([_inst(3, "메인", None)], [_strategy(11, 3, NOW)])
    assert out["fills"][0]["is_mock"] is None


def test_exit_fill_carries_the_same_flag():
    s = _strategy(11, 4, NOW)
    s.exit_filled_at = NOW
    s.exit_fill_price = 71000
    out = _call([_inst(4, "연습", True)], [s])
    by_id = {f["fill_id"]: f for f in out["fills"]}
    assert by_id["entry-11"]["is_mock"] is True
    assert by_id["exit-11"]["is_mock"] is True


def test_values_are_unchanged():
    """값은 한 칸도 바꾸지 않았다 — 출처만 덧붙였다."""
    out = _call([_inst(3, "메인", False)], [_strategy(11, 3, NOW)])
    f = out["fills"][0]
    assert f["qty"] == 10.0 and f["price"] == 70000.0
    assert f["side"] == "buy" and f["fill_id"] == "entry-11"
    assert f["asset_class"] == "stock" and f["symbol_name"] == "삼성전자"
