"""코인 봇(WILD_SNIPER) 청산이 「체결」 칸에 한 줄도 없던 자리 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²).

배경(소스 실측 · 2026-09-18):
  `GET /api/instances/fills/recent` 는 `ScheduledStrategy` 의 진입·청산 컬럼만
  읽었다. 봇 청산은 `SniperBotTrade` 에 남는데(`wild_sniper._persist_trade`)
  이 라우트가 그 표를 안 읽어, 봇만 켠 고객에게 PC 「체결」 탭의 이 칸은 늘
  「0건」 이었다 — 거래소에는 남아 있는 체결이다.

여기서 고정하는 계약:
  · `include_bot` 을 안 주면 **종전 그대로** — 이 라우트를 이미 쓰던 체결 토스트
    (`FillToast`)가 한 줄도 달라지지 않는다.
  · `include_bot=True` 면 봇 사이클이 진입(buy)·청산(sell) 두 줄로 들어온다.
  · `fill_id` 는 `bot-` 접두어로 갈린다 — 예약매매 id 와 겹쳐 뭉치지 않는다.
  · 자산군은 그 **계좌**의 것을 쓴다(`SniperBotTrade` 에 컬럼이 없다).
  · 잰 값이 아닌 줄은 안 낸다 — 수량 0, 가격 0, 시각 없음은 §178 로 빠진다.
  · 남의 계좌 봇 행은 애초에 조회 대상이 아니다(내 인스턴스 id 로만 묻는다).
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from app.api.routes.instances import get_recent_fills
from app.models.models import (
    SniperBotTrade as SniperBotTradeModel,
    TradingInstance as TradingInstanceModel,
)

NOW = datetime.now(timezone.utc) - timedelta(minutes=1)
EARLIER = NOW - timedelta(minutes=30)


def _inst(id_=7, name="봇 계좌", is_mock=False, asset_class="futures"):
    i = MagicMock()
    i.id = id_
    i.name = name
    i.is_mock = is_mock
    i.asset_class = asset_class
    return i


def _bot(id_=3, instance_id=7, qty=0.5, entry_price=27000.0, exit_price=27500.0,
         entry_at=EARLIER, exit_at=NOW):
    t = MagicMock()
    t.id = id_
    t.instance_id = instance_id
    t.symbol = "BTCUSDT"
    t.qty = qty
    t.entry_price = entry_price
    t.exit_price = exit_price
    t.entry_at = entry_at
    t.exit_at = exit_at
    return t


def _db(insts, strategies, bots):
    captured = {}

    def query(model):
        q = MagicMock()
        if model is TradingInstanceModel:
            q.filter.return_value.all.return_value = insts
        elif model is SniperBotTradeModel:
            def _filter(*args, **kwargs):
                captured["bot_filter_called"] = True
                inner = MagicMock()
                inner.order_by.return_value.limit.return_value.all.return_value = bots
                return inner
            q.filter.side_effect = _filter
        else:
            q.filter.return_value.order_by.return_value.limit.return_value.all.return_value = strategies
        return q

    db = MagicMock()
    db.query.side_effect = query
    db._captured = captured
    return db


def _call(insts, bots, *, include_bot=False, strategies=None):
    user = MagicMock()
    user.id = 1
    db = _db(insts, strategies or [], bots)
    resp = get_recent_fills(include_bot=include_bot, current_user=user, db=db)
    return resp, db


def _ids(resp):
    return [f["fill_id"] for f in resp["fills"]]


def test_default_call_is_unchanged_no_bot_rows():
    """기본값에서는 봇 표를 **묻지도 않는다** — 토스트가 종전 그대로인 근거다."""
    resp, db = _call([_inst()], [_bot()])
    assert resp["fills"] == []
    assert "bot_filter_called" not in db._captured


def test_include_bot_adds_entry_and_exit_rows():
    resp, _ = _call([_inst()], [_bot()], include_bot=True)
    assert _ids(resp) == ["bot-entry-3", "bot-exit-3"]
    entry, exit_ = resp["fills"]
    assert entry["side"] == "buy" and exit_["side"] == "sell"
    assert entry["price"] == 27000.0 and exit_["price"] == 27500.0
    assert entry["qty"] == 0.5 and exit_["qty"] == 0.5
    assert entry["symbol"] == "BTCUSDT"


def test_asset_class_comes_from_the_account():
    """봇 행에는 자산군 컬럼이 없다 — 그 계좌 것을 쓴다(없으면 빈 문자열)."""
    resp, _ = _call([_inst(asset_class="futures")], [_bot()], include_bot=True)
    assert all(f["asset_class"] == "futures" for f in resp["fills"])

    resp2, _ = _call([_inst(asset_class=None)], [_bot()], include_bot=True)
    assert all(f["asset_class"] == "" for f in resp2["fills"])


def test_is_mock_follows_the_account_and_stays_none_when_unknown():
    resp, _ = _call([_inst(is_mock=True)], [_bot()], include_bot=True)
    assert all(f["is_mock"] is True for f in resp["fills"])

    resp2, _ = _call([_inst(is_mock=None)], [_bot()], include_bot=True)
    assert all(f["is_mock"] is None for f in resp2["fills"])


def test_unmeasured_rows_are_not_invented():
    """수량 0 · 가격 0 · 시각 없음은 «잰 값» 이 아니다 — 줄을 만들지 않는다(§178)."""
    assert _call([_inst()], [_bot(qty=0)], include_bot=True)[0]["fills"] == []
    assert _ids(_call([_inst()], [_bot(entry_price=0)], include_bot=True)[0]) == ["bot-exit-3"]
    assert _ids(_call([_inst()], [_bot(exit_price=0)], include_bot=True)[0]) == ["bot-entry-3"]
    assert _call([_inst()], [_bot(entry_at=None, exit_at=None)], include_bot=True)[0]["fills"] == []


def test_naive_timestamps_are_read_as_utc():
    """DB 가 tz 없는 값을 주는 회 — 예약매매 줄과 같은 규약(`_aware`)이다."""
    naive = NOW.replace(tzinfo=None)
    resp, _ = _call([_inst()], [_bot(entry_at=naive, exit_at=naive)], include_bot=True)
    assert len(resp["fills"]) == 2
    assert all(f["ts"].endswith("+00:00") for f in resp["fills"])


def test_no_instances_means_no_bot_query():
    """계좌가 하나도 없으면 봇 표도 안 묻는다 — 남의 행을 긁을 길이 없다."""
    resp, db = _call([], [_bot()], include_bot=True)
    assert resp["fills"] == []
    assert "bot_filter_called" not in db._captured


def test_bot_ids_do_not_collide_with_scheduled_ids():
    """`entry-3` 와 `bot-entry-3` 가 «같은 체결» 로 뭉치지 않는다."""
    s = MagicMock()
    s.id = 3
    s.instance_id = 7
    s.symbol = "005930"
    s.symbol_name = "삼성전자"
    s.asset_class = "stock"
    s.entry_filled_at = NOW
    s.entry_fill_qty = 10
    s.entry_fill_price = 70000
    s.exit_filled_at = None
    s.exit_fill_price = None
    resp, _ = _call([_inst()], [_bot()], include_bot=True, strategies=[s])
    ids = _ids(resp)
    assert "entry-3" in ids and "bot-entry-3" in ids
    assert len(set(ids)) == len(ids)
