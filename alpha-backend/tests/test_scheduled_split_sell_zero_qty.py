# -*- coding: utf-8 -*-
"""조각이 «0주» 인 분할 매도는 «체결» 이 아니다.

★고친 문제★
    `_split_sell_tranche` 는 조각 수량이 0 이면 주문을 **한 건도 내지 않고** 그대로
    마감 처리로 내려간다(`sell_qty = 0`). 거기까지는 옳다. 그런데 그 아래가 실주문
    때와 **똑같이** 돌았다:

      · `_audit_real_order(... result="SUCCESS split_sell n/N ...")` — 실주문 원장에
        0주 매도가 **SUCCESS** 로 적혔다.
      · `_notify("🧩 분할 매도 n/N회 … 조각수량 0.000000 · 실현 +0")` — 고객의
        텔레그램·FCM 푸시에 **«체결»** 이 떴다. 통장에는 아무 일도 없는데.
      · `_record_check` 는 **0건** — 카드에는 직전 점검 문장이 그대로 남았다.

    §178(가짜 데이터·성공 위장 금지) 위반이 고객이 보는 채널 두 곳에서 났다.

★언제 닿나 — 새로 닿게 된 자리다★
    직전 회차(`87453542f`)가 절반매도의 «수량 0» 갈래를 익절·손절 평가로 통과시켰다.
    그 아래 `split_sell_count > 1` 이면 청산은 `_split_sell_tranche` 로 간다. 즉
    **1주 보유 + 분할매도 3조각** 인 고객이 이번에 처음으로 이 자리에 닿는다 —
    `int(1/3) == 0`. 그러면 두 사이클 동안 «분할 매도 1/3회 체결»·«2/3회 체결» 푸시가
    가고, 실제로는 마지막 3/3 조각에서 1주가 한 번에 나간다.

    → 원장·체결알림은 실주문이 나간 조각에서만 부르고, 0주 조각은 **왜 0주인지**를
      카드에 적는다. 상태 기계(조각 소진·마감 판정)는 **한 줄도 바꾸지 않았다**.
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng


class _Res:
    def __init__(self, message="", success=True, order_no="A1"):
        self.message = message
        self.success = success
        self.order_no = order_no


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    yield Session
    engine.dispose()


@pytest.fixture
def notify(monkeypatch):
    mock = AsyncMock()
    monkeypatch.setattr(eng, "_notify", mock)
    return mock


@pytest.fixture
def audit(monkeypatch):
    mock = MagicMock()
    monkeypatch.setattr(eng, "_audit_real_order", mock)
    return mock


def _seed(Session, *, count=3, done=0, qty=1, asset_class="stock", symbol="005930"):
    db = Session()
    try:
        u = m.User(username=f"spz_{done}_{qty}_{asset_class}",
                   email=f"spz{done}{qty}{asset_class}@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class=asset_class,
            symbol=symbol, symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=2.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=qty, entry_fill_price=70000.0,
            split_sell_count=count, split_sell_done=done, split_sell_interval_sec=60,
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        db.expunge(s)
        return s
    finally:
        db.close()


def _row(Session, sid):
    db = Session()
    try:
        return db.query(m.ScheduledStrategy).filter(m.ScheduledStrategy.id == sid).first()
    finally:
        db.close()


class TestZeroQtyTrancheDoesNotClaimAFill:
    """2주 보유 + 3조각 — `int(2/3) == 0` 인데 뒤쪽 조각(0·1·1)은 실제로 쪼개진다.

    ★1주 보유는 더 이상 이 갈래가 아니다★ 더 쪼갤 수 없는 1단위 잔량은
    `TestIndivisibleRemainderGoesOutNow` 로 옮겼다 — 기다려도 결과가 같아
    이제 그 자리에서 바로 나간다.
    """

    @pytest.mark.asyncio
    async def test_no_fill_push_when_nothing_was_sold(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=2)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert broker.sell.call_count == 0, "0주 조각인데 매도 주문이 나갔다"
        assert notify.await_count == 0, (
            "한 주도 안 팔렸는데 «분할 매도 1/3회 체결» 푸시가 고객에게 갔다(§178)")
        assert audit.call_count == 0, "실주문 원장에 0주 매도가 SUCCESS 로 적혔다(§178)"

    @pytest.mark.asyncio
    async def test_card_says_why_it_was_zero(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=2)
        broker = MagicMock()

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        note = _row(db_env, s.id).last_check_note
        assert note != "조건 감시 중", "0주로 조각이 넘어갔는데 카드는 예전 문장 그대로였다"
        assert "분할 매도 1/3회차" in note, f"몇 번째 조각인지가 없다: {note}"
        assert "1주에 못 미쳐" in note, f"왜 0주인지가 없다: {note}"
        assert "보유 2주" in note, f"얼마를 들고 있는지가 없다: {note}"

    @pytest.mark.asyncio
    async def test_card_does_not_blame_the_broker(self, db_env, notify, audit):
        """증권사에게 물어보기도 «전» 이다 — 원문을 붙이면 헛되이 문의한다."""
        s = _seed(db_env, count=3, done=0, qty=2)
        setattr(s, "_order_fail_note", "주문가능수량이 부족합니다")  # 지난 사이클 원문

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=True)

        note = _row(db_env, s.id).last_check_note
        assert "주문가능수량이 부족합니다" not in note, f"증권사 원문이 샜다: {note}"
        assert "증권사" not in note, f"증권사 탓으로 적었다: {note}"

    @pytest.mark.asyncio
    async def test_state_machine_is_untouched(self, db_env, notify, audit):
        """조각 소진·다음 예정시각은 **그대로다** — 이번 회차는 말만 고쳤다."""
        s = _seed(db_env, count=3, done=0, qty=2)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=True)

        row = _row(db_env, s.id)
        assert row.split_sell_done == 1, "조각 소진이 달라졌다"
        assert row.status == "exiting", "0주 조각이 전략을 끝내 버렸다"
        assert (row.entry_fill_qty or 0) == 2, "판 것이 없는데 보유가 줄었다"
        assert row.split_next_at is not None, "다음 조각 예정이 사라졌다"

    @pytest.mark.asyncio
    async def test_last_tranche_still_sells_everything(self, db_env, notify, audit):
        """뒤쪽 조각에서 나간다 — 카드가 적은 그 말이 사실이어야 한다."""
        s = _seed(db_env, count=3, done=2, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        assert broker.sell.call_count == 1, "마지막 조각인데 주문이 안 나갔다"
        assert broker.sell.call_args[0][1] == 1, "마지막 조각은 잔량 전부를 팔아야 한다"
        assert notify.await_count == 1, "실제로 팔렸는데 체결 알림이 없다"
        assert audit.call_count == 1, "실주문인데 원장에 안 적혔다"
        assert _row(db_env, s.id).status == "exited"


class TestZeroHoldingSaysSoInstead:
    """보유 자체가 0 인 것과, 조각이 1주에 못 미치는 것은 고객이 할 일이 다르다."""

    @pytest.mark.asyncio
    async def test_zero_holding_wording(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=0)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "stop_loss", first=True)

        note = _row(db_env, s.id).last_check_note
        assert "팔 수 있는 보유 수량이 0 입니다" in note, note
        assert "1주에 못 미쳐" not in note, f"보유 0 인데 조각 탓으로 적었다: {note}"
        assert notify.await_count == 0
        assert audit.call_count == 0

    @pytest.mark.asyncio
    async def test_zero_holding_on_final_tranche_says_it_ended(self, db_env, notify, audit):
        """마지막 조각 + 보유 0 — 전략은 끝나지만 «청산 완료» 푸시는 거짓말이다."""
        s = _seed(db_env, count=3, done=2, qty=0)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "stop_loss", first=False)

        row = _row(db_env, s.id)
        assert row.status == "exited", "마감 처리는 그대로여야 한다"
        note = row.last_check_note
        assert "전략을 종료합니다" in note, note
        assert "주문은 한 건도 나가지 않았습니다" in note, note
        assert notify.await_count == 0, "판 것이 없는데 «청산 완료» 푸시가 갔다(§178)"
        assert audit.call_count == 0


class TestFuturesSaysContracts:
    @pytest.mark.asyncio
    async def test_kr_futures_uses_contract_unit(self, db_env, notify, audit):
        s = _seed(db_env, count=4, done=0, qty=2, asset_class="kr_futures", symbol="101W09")

        await eng._split_sell_tranche(s, MagicMock(), 320.5, "stop_loss", first=True)

        note = _row(db_env, s.id).last_check_note
        assert "1계약에 못 미쳐" in note, f"국내 선물인데 «주» 로 적었다: {note}"
        assert "주에 못 미쳐" not in note, note


class TestCryptoIsUnaffected:
    """코인·현물은 내림이 없다 — 0.5개 조각이 그대로 나가야 한다(회귀 방지)."""

    @pytest.mark.asyncio
    async def test_fractional_crypto_tranche_still_goes_out(self, db_env, notify, audit):
        s = _seed(db_env, count=2, done=0, qty=1, asset_class="crypto", symbol="KRW-BTC")
        broker = MagicMock()
        broker.sell_market = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert broker.sell_market.call_count == 1, "코인 0.5개 조각이 막혔다"
        assert broker.sell_market.call_args[0][1] == 0.5
        assert notify.await_count == 1
        assert audit.call_count == 1


class TestNoteFitsTheCard:
    """카드는 200자에서 잘린다 — 가장 긴 문장이 들어가는지 잰다."""

    @pytest.mark.asyncio
    async def test_longest_zero_note_is_within_limit(self, db_env, notify, audit):
        s = _seed(db_env, count=99, done=0, qty=98, asset_class="kr_options", symbol="201W09300")

        await eng._split_sell_tranche(s, MagicMock(), 3.21, "take_profit", first=True)

        note = _row(db_env, s.id).last_check_note
        assert len(note) < 200, f"카드에서 잘린다({len(note)}자): {note}"
        assert note.endswith("나갑니다."), f"끝이 잘렸다: {note}"


class TestIndivisibleRemainderGoesOutNow:
    """더 쪼갤 수 없는 1단위 잔량은 «조각만 삼키며» 기다리지 않는다.

    ★고친 문제★
        1주 보유 + 3조각이면 `int(1/3)==0` · `int(1/2)==0` 이라 앞 두 조각이
        주문 없이 소진되고, 실제 1주는 마지막 조각에서야 나갔다. 나가는 수량도
        주문 건수도 **결국 같은데**(1주 한 건) 그때까지
        `split_sell_interval_sec × 2` 를 기다린다 — 익절·손절로 걸린 청산이라
        그 대기 동안 값이 움직인다.

    ★안 바꾼 것★ 보유가 2단위 이상이면 뒤쪽 조각이 실제로 쪼개지므로(2주·3조각
        → 0·1·1) 앞당기지 않는다. 그건 분할 자체를 바꾸는 일이다.
    """

    @pytest.mark.asyncio
    async def test_single_share_sells_on_the_first_tranche(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert broker.sell.call_count == 1, "1주뿐이라 기다려도 결과가 같은데 또 기다렸다"
        assert broker.sell.call_args[0][1] == 1, "1주를 그대로 내보내야 한다"
        assert notify.await_count == 1, "실제로 팔렸는데 체결 알림이 없다"
        assert audit.call_count == 1, "실주문인데 원장에 안 적혔다"

    @pytest.mark.asyncio
    async def test_it_ends_the_strategy_and_stops_waiting(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        row = _row(db_env, s.id)
        assert row.status == "exited", "잔량이 0 인데 전략이 안 끝났다"
        assert (row.entry_fill_qty or 0) == 0
        assert row.split_next_at is None, "남은 조각이 없는데 다음 예정이 남았다"

    @pytest.mark.asyncio
    async def test_card_says_why_it_all_went_at_once(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        note = _row(db_env, s.id).last_check_note
        assert "1주뿐이라" in note, f"«분할» 인데 왜 한 번에 다 나갔는지가 없다: {note}"
        assert "전량 내보냈습니다" in note, note
        assert "증권사" not in note, f"증권사 탓으로 적었다: {note}"
        assert len(note) < 200, f"카드에서 잘린다({len(note)}자): {note}"

    @pytest.mark.asyncio
    async def test_futures_says_contracts(self, db_env, notify, audit):
        s = _seed(db_env, count=4, done=0, qty=1, asset_class="kr_futures", symbol="101W09")
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 320.5, "stop_loss", first=True)

        assert broker.sell.call_args[0][1] == 1
        note = _row(db_env, s.id).last_check_note
        assert "1계약뿐이라" in note, f"국내 선물인데 «주» 로 적었다: {note}"

    @pytest.mark.asyncio
    async def test_two_shares_are_still_split(self, db_env, notify, audit):
        """★앞당기는 것은 1단위 잔량뿐이다★ 2주·3조각은 종전 그대로 0·1·1 이다."""
        s = _seed(db_env, count=3, done=0, qty=2)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert broker.sell.call_count == 0, "2주를 한 번에 내보내 분할 자체를 바꿔 버렸다"
        row = _row(db_env, s.id)
        assert row.status == "exiting"
        assert (row.entry_fill_qty or 0) == 2

    @pytest.mark.asyncio
    async def test_zero_holding_is_not_dragged_in(self, db_env, notify, audit):
        """보유 0 은 «쪼갤 수 없는 1단위» 가 아니다 — 주문은 여전히 0건이다."""
        s = _seed(db_env, count=3, done=0, qty=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "stop_loss", first=True)

        assert broker.sell.call_count == 0
        assert notify.await_count == 0
        assert audit.call_count == 0

    @pytest.mark.asyncio
    async def test_crypto_is_untouched(self, db_env, notify, audit):
        """코인은 내림이 없다 — 1개·3조각이면 0.333… 이 그대로 나간다(회귀)."""
        s = _seed(db_env, count=3, done=0, qty=1, asset_class="crypto", symbol="KRW-BTC")
        broker = MagicMock()
        broker.sell_market = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert broker.sell_market.call_count == 1
        assert abs(broker.sell_market.call_args[0][1] - 1 / 3) < 1e-9, "코인 조각이 1개로 부풀었다"
        assert _row(db_env, s.id).status == "exiting", "코인 1/3 조각이 전략을 끝내 버렸다"


class TestTheAlertSaysItTooNotJustTheCard:
    """카드(🔍)와 알림(텔레그램·FCM)이 다른 말을 하면 안 된다.

    ★고친 문제★
        1단위 잔량이 1회차에서 전량 나간 회차인데 푸시 제목은 여전히
        「🧩 분할 매도 1/3회 … · 청산 완료」 였다. 꼬리가 끝났다는 «결과» 만
        말할 뿐 «왜 1회차에서» 끝났는지가 없어, 고객은 남은 두 조각이 조용히
        사라졌다고 읽는다. 카드에는 이미 적혀 있던 문장이 알림에는 없었다.

    ★두 채널이 한 자리다★ `_notify` 가 텔레그램(title+body)과 FCM(title, body)에
        같은 문자열을 넘기므로(`scheduled_strategy_engine.py`) 여기 한 벌이
        두 채널을 함께 덮는다.
    """

    @pytest.mark.asyncio
    async def test_push_title_says_why_it_ended_on_the_first_tranche(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        assert notify.await_count == 1
        title = notify.await_args[0][0]
        assert "더 쪼갤 수 없어 전량 청산" in title, (
            f"1회차에서 왜 끝났는지가 제목에 없다 — 조각 둘이 사라진 줄 안다: {title}")

    @pytest.mark.asyncio
    async def test_push_body_repeats_the_card_sentence(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        body = notify.await_args[0][1]
        note = _row(db_env, s.id).last_check_note
        assert "1주뿐이라" in body, f"카드에 있는 사유가 알림에 없다: {body}"
        assert "전량 내보냈습니다" in body and "남은 조각은 없습니다" in body, body
        assert "1주뿐이라" in note and "1주뿐이라" in body, "카드와 알림이 다른 말을 한다"
        assert "청산가" in body and "실현" in body, f"종전 본문이 사라졌다: {body}"
        assert "전략 #" in body, f"전략 번호가 사라졌다: {body}"

    @pytest.mark.asyncio
    async def test_futures_alert_says_contracts(self, db_env, notify, audit):
        s = _seed(db_env, count=4, done=0, qty=1, asset_class="kr_futures", symbol="101W09")
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 320.5, "stop_loss", first=True)

        body = notify.await_args[0][1]
        assert "1계약뿐이라" in body, f"국내 선물인데 «주» 로 적었다: {body}"

    @pytest.mark.asyncio
    async def test_ordinary_final_tranche_wording_is_unchanged(self, db_env, notify, audit):
        """★보통 조각은 종전과 글자 하나 다르지 않다★ 3주·3조각의 마지막 회차."""
        s = _seed(db_env, count=3, done=2, qty=1)
        # done=2 · qty=1 → 남은 조각 1 이라 remaining_tranches<=1 갈래로 전량이 나간다.
        # 이건 «쪼갤 수 없어서» 가 아니라 원래 마지막 조각이다.
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        title = notify.await_args[0][0]
        body = notify.await_args[0][1]
        assert title.endswith(" · 청산 완료"), f"마지막 조각 문안이 바뀌었다: {title}"
        assert "쪼갤 수 없어" not in title, title
        assert "쪼갤 수 없어" not in body, body

    @pytest.mark.asyncio
    async def test_middle_tranche_has_no_tail_at_all(self, db_env, notify, audit):
        """★중간 조각도 종전 그대로★ 2주·2조각의 1회차는 꼬리가 없다."""
        s = _seed(db_env, count=2, done=0, qty=2)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=True)

        title = notify.await_args[0][0]
        assert "청산 완료" not in title and "쪼갤 수 없어" not in title, title


class TestEmptyTrancheDoesNotEatAnInterval:
    """★주문이 한 건도 안 나간 조각은 «분할 간격» 을 먹지 않는다★

    분할 간격은 «방금 낸 주문» 과 다음 주문 사이를 벌리는 값이다. 0주 조각은 낸
    주문이 없으므로 벌릴 것이 없는데, 지금까지는 똑같이 재웠다 — 2주·3조각이면
    1회차가 0주로 지나가며 간격 한 번, 5주·9조각이면 넷(1~4회차)을 헛대기했다.
    보유는 청산 중에 늘지 않으므로 그 조각은 다시 봐도 **영영 0주다** — 익절·
    손절로 걸린 청산이라 그 대기 동안 값만 움직인다.
    """

    @pytest.mark.asyncio
    async def test_zero_tranche_is_due_again_right_away(self, db_env, notify, audit):
        s = _seed(db_env, count=3, done=0, qty=2)   # int(2/3) == 0

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=True)

        row = _row(db_env, s.id)
        assert row.split_next_at is not None, "다음 조각 예정이 사라졌다"
        assert eng._due(row.split_next_at), (
            "한 주도 안 팔린 조각인데 다음 조각이 분할 간격만큼 미뤄졌다")

    @pytest.mark.asyncio
    async def test_ordinary_tranche_still_waits_the_full_interval(self, db_env, notify, audit):
        """★실제로 판 조각은 종전 그대로 기다린다★ 간격이 무의미해지면 안 된다."""
        s = _seed(db_env, count=3, done=1, qty=2)   # 남은 2조각 → int(2/2) == 1 주 매도
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._split_sell_tranche(s, broker, 71400.0, "take_profit", first=False)

        assert broker.sell.call_count == 1, "이 조각은 실제로 팔려야 한다"
        row = _row(db_env, s.id)
        assert not eng._due(row.split_next_at), "판 조각인데 간격을 안 기다린다"
        gap = (row.split_next_at.replace(tzinfo=timezone.utc)
               - datetime.now(timezone.utc)).total_seconds()
        assert 50 <= gap <= 60, f"분할 간격(60초)이 달라졌다: {gap:.0f}초"

    @pytest.mark.asyncio
    async def test_five_shares_nine_tranches_stops_waiting_four_times(self, db_env, notify, audit):
        """5주·9조각 — 1~4회차는 0주다. 넷 다 기다리지 않고, 5회차에서 실제로 판다."""
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        for done in (0, 1, 2, 3):
            s = _seed(db_env, count=9, done=done, qty=5)
            await eng._split_sell_tranche(s, broker, 71400.0, "stop_loss", first=(done == 0))
            row = _row(db_env, s.id)
            assert row.split_sell_done == done + 1, f"{done + 1}회차 소진이 달라졌다"
            assert eng._due(row.split_next_at), (
                f"{done + 1}/9 회차는 0주인데 간격을 기다린다 — 여기서만 넷을 헛대기한다")
        assert broker.sell.call_count == 0, "1~4회차는 주문이 나가면 안 된다"

        s = _seed(db_env, count=9, done=4, qty=5)   # 남은 5조각 → int(5/5) == 1
        await eng._split_sell_tranche(s, broker, 71400.0, "stop_loss", first=False)
        assert broker.sell.call_count == 1, "5/9 회차에서는 1주가 나가야 한다"
        assert not eng._due(_row(db_env, s.id).split_next_at), "판 조각은 간격을 기다린다"

    @pytest.mark.asyncio
    async def test_card_says_it_is_not_waiting(self, db_env, notify, audit):
        """카드가 «뒤쪽 조각에서 나갑니다» 만 말하면 고객은 간격만큼 더 기다릴 줄 안다."""
        s = _seed(db_env, count=3, done=0, qty=2)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=True)

        note = _row(db_env, s.id).last_check_note
        assert "기다리지 않고" in note, f"기다리지 않는다는 사실이 카드에 없다: {note}"
        assert len(note) < 200, f"카드에서 잘린다({len(note)}자): {note}"

    @pytest.mark.asyncio
    async def test_zero_holding_still_ends_without_a_next_time(self, db_env, notify, audit):
        """★보유 0 갈래는 손대지 않았다★ 마감이므로 다음 예정 자체가 없다."""
        s = _seed(db_env, count=3, done=0, qty=0)

        await eng._split_sell_tranche(s, MagicMock(), 71400.0, "take_profit", first=True)

        row = _row(db_env, s.id)
        assert row.status == "exited", "보유 0 인데 전략이 안 끝났다"
        assert row.split_next_at is None, "끝난 전략에 다음 조각 예정이 남았다"
