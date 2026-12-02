# -*- coding: utf-8 -*-
"""분할매도로 끝난 전략의 ⟪청산 체결 확인⟫ (조각 `ᵈʳᵛ-ˢᵖˡˢᵉˡˡᶠˡᶜᶠᵐ`).

★고친 문제★
    `status = "exited"` 로 닫는 자리는 엔진에 ★셋★ 이다 — 전량 청산 ·
    자동보유선 계단 · 분할매도 마지막 조각. 앞 둘은 `_fill_confirmation` 을
    거쳐 `exit_fill_confirmed`·`exit_fill_source` 를 적는데 ★분할매도만
    `_fill_price` 를 써 그 두 칸에 0글자★ 였다.

    그래서 분할매도로 ★정상 종료된★ 전략은 `exit_fill_confirmed` 가 모델
    기본값 `False` 에 머물렀고(`models.py:648`), 그 `False` 를 읽는 PC
    (`StrategyPanel`·`StrategyRunList`·`ScheduledStrategyPanel`)·폰 카드·웹
    「전략」 탭이 ★영영★ 「청산 체결 확인 중」 을 적었다. 체결이 다 끝난
    매매인데 화면은 끝까지 ⟪확인 중⟫ 이라, 고객은 매번 증권사 앱으로 가서
    직접 확인해야 했다.

    ★`_sync_strategy_fill` 도 이 갈래를 못 고친다★ 그 함수는
    `boundary.startswith("exit")` 로 거르는데 분할 조각의 boundary 는
    `split_sell_{n}` 이라 ★한 번도 안 걸린다★ — 뒤늦게라도 올라갈 길이 0개다.

여기서 못질하는 계약:
  · 증권사가 체결(수량·가격)을 돌려준 회는 **확정**으로 적는다
  · 접수(ack)만 온 회는 **미확정 + `assumed_ack`** 으로 적는다 (가리지 않는다)
  · ★같은 응답이면 형제 갈래(전량 청산)와 ⟪같은 판정⟫ 이다★ — 이 비대칭이 결함이었다
  · ★돈 쪽 수는 한 글자도 안 바뀐다★ `exit_fill_price`·`realized_pnl`·
    `realized_pnl_pct` 는 종전 `_fill_price` 와 같은 값이다
  · 주문이 한 건도 안 나간 회(0주 조각)는 두 칸을 **안 적는다**(§178)
  · 실주문 전송 경로는 0줄 — 보내는 인자·횟수가 종전과 같다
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
    """브로커 `OrderResult` 흉내 — `filled_qty`·`filled_price` 가 있으면 «확정»."""

    def __init__(self, success=True, order_no="A1", filled_qty=0, filled_price=0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


class _CryptoRes:
    """`CryptoOrderResult` 흉내 — ★체결 수량·체결가 칸이 아예 없다★(`crypto_base.py:77`)."""

    def __init__(self, success=True, price=0.0, volume=0.0):
        self.success = success
        self.order_id = "C1"
        self.market = "KRW-BTC"
        self.side = "ask"
        self.ord_type = "limit"
        self.price = price
        self.volume = volume
        self.state = "wait"
        self.message = ""


def _base_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    return engine, Session


@pytest.fixture
def db_env(monkeypatch):
    engine, Session = _base_env(monkeypatch)
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        # ★한 시험이 전략을 둘 세울 수 있다★ (전량 청산 ↔ 분할매도 대칭) — 메일은 유일키다.
        n = db.query(m.User).count() + 1
        u = m.User(username=f"spl_user{n}", email=f"spl{n}@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=50,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            status="exiting", entry_fill_qty=40, entry_fill_price=70000.0,
            entry_filled_at=now - timedelta(hours=2),
            expires_at=now + timedelta(days=3), user_consent_at=now,
            last_check_note="조건 감시 중",
        )
        fields.update(over)
        s = m.ScheduledStrategy(**fields)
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


def _broker(res, *, is_mock=False):
    b = MagicMock()
    # ★`MagicMock().is_mock` 은 ⟪참⟫ 이다★ 명시하지 않으면 출처가 늘 'paper' 로 나온다.
    b.is_mock = is_mock
    b.sell = MagicMock(return_value=res)
    return b


async def _run_two_tranches(Session, broker, *, price=74000.0):
    """2조각 분할매도를 끝까지 돌린다 — 둘째가 ⟪마지막 조각⟫ 이다."""
    s = _seed(Session, split_sell_count=2, split_sell_done=0, split_sell_interval_sec=0)
    await eng._split_sell_tranche(s, broker, price, "take_profit", True)
    await eng._split_sell_tranche(s, broker, price, "take_profit", False)
    return _row(Session, s.id)


# ── ① 끝난 매매에 「확인 중」 이 영영 서던 것이 사라진다 ──────────────────

class TestSplitSellRecordsConfirmation:
    @pytest.mark.asyncio
    async def test_confirmed_fill_is_written(self, db_env):
        """증권사가 체결 수량·가격을 돌려준 회 → ★확정★ 으로 적는다.

        ★2026-10-17 — 전제가 바뀌었다★ 체결가는 ⟪우리가 보낸 주문가(74,000)와 다른
        값⟫ 이어야 체결 근거다. 국내주식 어댑터 열은 접수 성공에 주문가를 그대로
        되돌려 적으므로(`_ack_echoes_request`), 주문가와 같은 수는 이제 ⟪에코⟫ 로
        보고 확정으로 올리지 않는다 — 그 회를 아래 `TestAckEchoIsNotEvidence` 가 센다.
        """
        last = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=74050.0)))

        assert last.status == "exited"
        assert last.exit_fill_confirmed is True, (
            "분할매도로 끝난 전략이 영영 「청산 체결 확인 중」 으로 남는다"
        )
        assert last.exit_fill_source == "broker"

    @pytest.mark.asyncio
    async def test_ack_only_stays_unconfirmed(self, db_env):
        """접수만 온 회는 ⟪팔렸다⟫ 고 단정하지 않는다 — 가리는 것이 아니다(§178)."""
        last = await _run_two_tranches(db_env, _broker(_Res(filled_qty=0, filled_price=0)))

        assert last.status == "exited"
        assert last.exit_fill_confirmed is False
        assert last.exit_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_mock_account_says_paper(self, db_env):
        """모의 계좌의 체결을 실계좌 체결로 적지 않는다."""
        last = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=74000.0), is_mock=True))

        assert last.exit_fill_confirmed is True
        assert last.exit_fill_source == "paper"

    @pytest.mark.asyncio
    async def test_unfinished_tranche_does_not_claim_an_exit(self, db_env):
        """아직 안 끝난 조각은 청산이 아니다 — 두 칸이 서지 않는다."""
        s = _seed(db_env, split_sell_count=2, split_sell_done=0, split_sell_interval_sec=0)
        await eng._split_sell_tranche(
            s, _broker(_Res(filled_qty=20, filled_price=74000.0)),
            74000.0, "take_profit", True)

        row = _row(db_env, s.id)
        assert row.status == "exiting"
        assert not row.exit_fill_confirmed
        assert not row.exit_fill_source


# ── ①-b ★접수 응답이 ⟪우리가 보낸 가격⟫ 을 되돌려 준 회는 근거가 아니다★ ─────

class TestAckEchoIsNotEvidence:
    """국내주식 어댑터 열(`hantu`·`daishin`·`db`·`ebest`·`kiwoom`·`mirae`·`nh`·
    `samsung`·`toss`)은 ★체결 조회를 한 번도 하지 않고★ 접수 성공에
    `filled_qty=qty, filled_price=price` 를 ⟪우리가 넘긴 인자로⟫ 지어 돌려준다.
    그 수를 확정으로 읽으면 ★접수만 된 주문이 「증권사 확정 체결가」 로 선다.★"""

    @pytest.mark.asyncio
    async def test_echoed_order_price_stays_unconfirmed(self, db_env):
        """체결가가 주문가와 ⟪같은 값⟫ 이면 확정이 아니다 — 「확인 중」 이 맞다."""
        last = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=74000.0)), price=74000.0)

        assert last.status == "exited"
        assert last.exit_fill_confirmed is False, (
            "접수 성공에 주문가를 되돌려 적는 어댑터 응답을 ⟪증권사 확정⟫ 으로 읽었다"
        )
        assert last.exit_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_money_numbers_do_not_move(self, db_env):
        """★돈 쪽 수는 0글자 움직인다★ 에코 회의 체결가는 fallback 과 같은 값이다."""
        echoed = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=74000.0)), price=74000.0)
        ack_only = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=0, filled_price=0)), price=74000.0)

        assert echoed.exit_fill_price == ack_only.exit_fill_price
        assert echoed.realized_pnl == ack_only.realized_pnl
        assert echoed.realized_pnl_pct == ack_only.realized_pnl_pct

    def test_the_adapters_really_echo_the_request(self):
        """★근거는 소스다★ 어댑터가 정말 ⟪우리가 넘긴 인자⟫ 를 되돌려 적는가."""
        import pathlib
        import re

        root = pathlib.Path(__file__).resolve().parents[1] / "app" / "adapters"
        echoing = sorted(
            f.name for f in root.glob("*_broker.py")
            if re.search(r"filled_qty=qty,\s*filled_price=price", f.read_text(encoding="utf-8"))
        )
        assert "hantu_broker.py" in echoing, (
            "KIS 국내주식 어댑터가 접수 응답에 주문 인자를 되돌려 적는 자리가 사라졌다 — "
            "그렇다면 이 시험과 `_ack_echoes_request` 의 전제를 다시 세라"
        )
        assert len(echoing) >= 5, f"에코하는 어댑터가 줄었다: {echoing}"


# ── ② 형제 갈래와 ⟪같은 응답 · 같은 판정⟫ 이어야 한다 ────────────────────

class TestSymmetryWithFullExit:
    @pytest.mark.asyncio
    async def test_same_response_same_verdict(self, db_env):
        """같은 브로커 응답인데 전량 청산은 ⟪확정⟫, 분할매도는 ⟪확인 중⟫ 이던 비대칭."""
        res = _Res(filled_qty=40, filled_price=74000.0)

        full = _seed(db_env)
        await eng._execute_exit(full, _broker(res), 74000.0, "take_profit")
        full_row = _row(db_env, full.id)

        split_row = await _run_two_tranches(db_env, _broker(res))

        assert (split_row.exit_fill_confirmed, split_row.exit_fill_source) == \
               (full_row.exit_fill_confirmed, full_row.exit_fill_source)


# ── ③ ★돈 쪽 수는 한 글자도 안 바뀐다★ ───────────────────────────────────

class TestMoneyNumbersUnchanged:
    """`_fill_confirmation` 의 체결가는 이 엔진이 받는 ★세 응답꼴 전부★ 에서
    종전 `_fill_price` 와 같은 값이다 — 그래서 `exit_fill_price`·`realized_pnl`·
    `realized_pnl_pct` 가 0글자 바뀌지 않는다."""

    @pytest.mark.parametrize("res", [
        _Res(filled_qty=20, filled_price=74000.0),          # 주식·선물(확정)
        _Res(filled_qty=0, filled_price=0),                 # 주식·선물(접수만)
        _CryptoRes(price=74000.0, volume=20.0),             # 업비트·빗썸·코인원
        {"filled": 20, "average": 74000.0, "price": 73000.0},   # ccxt(평균체결가 있음)
        {"filled": 20, "price": 73000.0, "status": "open"},     # ccxt(평균체결가 없음)
        {"id": "mock", "price": None, "status": "closed", "filled": 20},  # ccxt 모의
    ])
    def test_price_is_identical_to_the_old_function(self, res):
        fallback = 75000.0
        assert eng._fill_confirmation(res, fallback, None)[0] == \
               eng._fill_price(res, fallback)

    @pytest.mark.asyncio
    async def test_realized_numbers_match_the_old_formula(self, db_env):
        """진입 70,000 · 40주를 74,000 에 두 조각으로 팔면 종전과 같은 수다."""
        last = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=74000.0)))

        assert last.exit_fill_price == pytest.approx(74000.0)
        assert last.exit_fill_qty == pytest.approx(40)
        assert last.realized_pnl == pytest.approx((74000.0 - 70000.0) * 40)
        assert last.realized_pnl_pct == pytest.approx((74000.0 - 70000.0) / 70000.0 * 100)


# ── ④ 주문이 안 나간 회에는 ⟪없는 주장⟫ 을 적지 않는다(§178) ──────────────

class TestZeroQtyPieceWritesNothing:
    @pytest.mark.asyncio
    async def test_zero_qty_close_leaves_both_columns_default(self, db_env):
        """보유가 0 이라 한 건도 안 보낸 채 닫히는 회 — 두 칸은 종전 그대로다."""
        s = _seed(db_env, split_sell_count=1, split_sell_done=0,
                  entry_fill_qty=0, split_sell_interval_sec=0)
        broker = _broker(_Res(filled_qty=0, filled_price=0))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        row = _row(db_env, s.id)
        assert row.status == "exited"
        broker.sell.assert_not_called()
        assert not row.exit_fill_confirmed
        assert not row.exit_fill_source, (
            "주문이 한 건도 안 나갔는데 'assumed_ack'(=접수는 됐다) 를 적으면 거짓이다"
        )


# ── ⑤ 실주문 전송 경로 0줄 ────────────────────────────────────────────────

class TestLiveOrderPathUntouched:
    @pytest.mark.asyncio
    async def test_sell_call_args_and_count_unchanged(self, db_env):
        """보내는 인자·횟수가 종전과 같다 — 이 조각은 ⟪적는 것⟫ 만 바꾼다."""
        broker = _broker(_Res(filled_qty=20, filled_price=74000.0))

        await _run_two_tranches(db_env, broker)

        assert broker.sell.call_count == 2
        for call in broker.sell.call_args_list:
            assert call.args[0] == "005930"
            assert call.args[1] == 20            # 40주 ÷ 2조각
            assert call.args[2] == 74000.0
            assert call.args[3] == "market"      # use_market_exit=True

    def test_engine_does_not_touch_the_live_order_switch(self):
        """`_LIVE_ORDER_ENABLED` 는 이 조각이 한 글자도 안 건드린다."""
        import inspect
        src = inspect.getsource(eng._split_sell_tranche)
        assert "_LIVE_ORDER_ENABLED" not in src
