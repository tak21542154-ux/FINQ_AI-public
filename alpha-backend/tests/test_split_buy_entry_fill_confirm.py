# -*- coding: utf-8 -*-
"""분할매수로 진입을 끝낸 전략의 ⟪진입 체결 확인⟫ (조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᶠˡᶜᶠᵐ`).

★고친 문제★
    `entry_fill_price` 를 적는 자리는 엔진에 ★셋★ 이다 — 전량 진입
    (`_execute_entry`) · 차수 물타기(`_execute_dca`) · 분할매수 조각
    (`_split_buy_tranche`). 전량 진입은 `_fill_confirmation` 을 거쳐
    `entry_fill_confirmed`·`entry_fill_source` 를 적는데 ★분할매수는
    `_place_buy` 가 돌려주는 `_fill_price` 하나만 써 ⟪확정인가⟫ 를 버렸다★.

    그래서 분할매수로 ★진입을 다 끝낸★ 전략은 `entry_fill_confirmed` 가
    모델 기본값 `False`(`models.py:647`) · `entry_fill_source` 가 `''`
    (`:651`) 에 ★영영★ 머물렀고, 그 두 칸을 읽는 PC 카드와 폰 카드
    (`entryFillLabelText`·`entryFillQtyPending`·`entryFillAtPrefix`·
    `entryFillHintText`)가 ★증권사가 진짜 체결가를 돌려준 회까지★
    「접수됨 … @ 약 … (체결 확인 중)」 을 적었다 — 다 산 전략인데 화면은
    끝까지 ⟪확인 중⟫ 이라, 고객은 평단을 보려고 매번 증권사·거래소 앱으로
    가야 했다.

    ★자(尺)★ 조각 `ᵈʳᵛ-ˢᵖˡˢʸⁿᶜ ㊂` 이 넘긴 그것이다 — `_cycle_boundary` 가
    고정한 boundary 명명을 ⟪그 글자로 거르는 자리⟫ 마다 대고 몇 개가
    통과하는가를 센다. 매수 쪽 셋(`entry`·`dca_t{n}`·`split_buy_{n}`) 가운데
    이 두 칸에 닿는 것은 ★`entry` 하나★ 였다.

여기서 못질하는 계약:
  · 증권사가 체결(수량·가격)을 돌려준 회는 **확정**으로 적는다
  · 접수(ack)만 온 회 · 우리가 보낸 주문가를 되돌려받은 회(에코)는
    **미확정 + `assumed_ack`** 으로 적는다 (가리지 않는다)
  · ★평단은 조각들의 ⟪가중평균⟫ 이다★ — 한 조각이라도 가정가면 그 수는
    확정이 아니다(조각마다 AND 로 누른다)
  · 평단을 못 잰 회(`_weighted_avg` 가 0 을 돌려주는 회)는 확정으로 적지 않는다
  · 반복매매 재무장으로 되돌아온 행은 지난 사이클의 확정을 물려받지 않는다
  · ★돈 쓰는 수는 한 글자도 안 바뀐다★ `entry_fill_price`(평단)·
    `entry_fill_qty`·`dca_last_fill_price`·`split_buy_done`·status 는 종전
    `_fill_price` 와 같은 값이다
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

    def __init__(self, success=True, order_no="B1", filled_qty=0, filled_price=0):
        self.message = "정상처리"
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


@pytest.fixture
def db_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
    monkeypatch.setattr(eng, "_trade_log", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    # 매수 앞문 셋 — 이 시험이 재는 것은 ⟪확정인가⟫ 두 칸이라 전부 열어 둔다.
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=20))
    yield Session
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        n = db.query(m.User).count() + 1
        u = m.User(username=f"sbuy_user{n}", email=f"sbuy{n}@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        fields = dict(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=40,
            take_profit_pct=5.0, stop_loss_pct=5.0, use_market_exit=True,
            status="pending_entry", entry_fill_qty=0, entry_fill_price=0.0,
            split_buy_count=2, split_buy_done=0, split_buy_interval_sec=0,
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


def _broker(*results, is_mock=False):
    """조각마다 다른 응답을 줄 수 있는 브로커. 하나만 주면 매 조각 같은 응답."""
    b = MagicMock()
    # ★`MagicMock().is_mock` 은 ⟪참⟫ 이다★ 명시하지 않으면 출처가 늘 'paper' 로 나온다.
    b.is_mock = is_mock
    if len(results) == 1:
        b.buy = MagicMock(return_value=results[0])
    else:
        b.buy = MagicMock(side_effect=list(results))
    return b


async def _run_two_tranches(Session, broker, *, price=70000.0, seed=None):
    """2조각 분할매수를 끝까지 돌린다 — 둘째가 ⟪마지막 조각⟫ 이다."""
    s = seed if seed is not None else _seed(Session)
    await eng._split_buy_tranche(s, broker, price, True)
    await eng._split_buy_tranche(s, broker, price, False)
    return _row(Session, s.id)


# ── ① 다 산 전략에 「체결 확인 중」 이 영영 서던 것이 사라진다 ────────────

class TestSplitBuyRecordsConfirmation:
    @pytest.mark.asyncio
    async def test_confirmed_fill_is_written(self, db_env):
        """증권사가 체결 수량·가격을 돌려준 회 → ★확정★ 으로 적는다.

        체결가는 ⟪우리가 보낸 주문가(70,000)와 다른 값⟫ 이어야 체결 근거다 —
        국내주식 어댑터 아홉은 접수 성공에 주문가를 그대로 되돌려 적으므로
        (`_ack_echoes_request`) 같은 수는 ⟪에코⟫ 다(아래가 그 회를 센다).
        """
        row = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=70100.0)))

        assert row.status == "entered"
        assert row.split_buy_done == 2
        assert row.entry_fill_confirmed is True, (
            "분할매수로 다 산 전략이 영영 「진입 체결 확인 중」 으로 남는다"
        )
        assert row.entry_fill_source == "broker"

    @pytest.mark.asyncio
    async def test_ack_only_stays_unconfirmed(self, db_env):
        """접수만 온 회는 ⟪샀다⟫ 고 단정하지 않는다 — 가리는 것이 아니다(§178)."""
        row = await _run_two_tranches(db_env, _broker(_Res(filled_qty=0, filled_price=0)))

        assert row.status == "entered"
        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_ack_echo_is_not_evidence(self, db_env):
        """★우리가 보낸 주문가를 그대로 되돌려받은 회는 체결 근거가 아니다★

        국내주식 어댑터 아홉(`hantu`·`daishin`·`db`·`ebest`·`kiwoom`·`mirae`·
        `nh`·`samsung`·`toss`)이 그렇게 돌려준다 — 그 수는 주문을 낼 때 엔진이
        본 현재가일 뿐이다(`_ack_echoes_request`).
        """
        row = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=70000.0)), price=70000.0)

        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_mock_account_says_paper(self, db_env):
        """모의 계좌의 체결을 실계좌 체결로 적지 않는다."""
        row = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=20, filled_price=70000.0), is_mock=True))

        assert row.entry_fill_confirmed is True
        assert row.entry_fill_source == "paper"

    @pytest.mark.asyncio
    async def test_unfinished_tranche_does_not_claim_entry(self, db_env):
        """아직 조각이 남은 회도 ⟪그때까지의 평단⟫ 이 확정인지는 정직하게 적는다."""
        s = _seed(db_env, split_buy_count=3)
        await eng._split_buy_tranche(
            s, _broker(_Res(filled_qty=20, filled_price=70100.0)), 70000.0, True)

        row = _row(db_env, s.id)
        assert row.status == "entering"
        assert row.entry_fill_confirmed is True
        assert row.entry_fill_source == "broker"


# ── ② 평단은 조각들의 가중평균이다 — 한 조각이라도 가정가면 확정이 아니다 ──

class TestWeightedAverageHonesty:
    @pytest.mark.asyncio
    async def test_assumed_last_tranche_pulls_confirmation_down(self, db_env):
        """앞 조각은 확정인데 마지막 조각이 접수만 된 회 → ★평단은 가정이다★"""
        row = await _run_two_tranches(
            db_env,
            _broker(_Res(filled_qty=20, filled_price=70100.0),
                    _Res(filled_qty=0, filled_price=0)))

        assert row.split_buy_done == 2
        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_assumed_first_tranche_pulls_confirmation_down(self, db_env):
        """앞 조각이 가정가였으면 마지막이 확정이어도 ⟪섞인 평단⟫ 은 확정이 아니다."""
        row = await _run_two_tranches(
            db_env,
            _broker(_Res(filled_qty=0, filled_price=0),
                    _Res(filled_qty=20, filled_price=70100.0)))

        assert row.split_buy_done == 2
        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_unmeasured_average_is_never_confirmed(self, db_env):
        """평단을 못 잰 회(`_weighted_avg` → 0)는 확정으로 적지 않는다.

        앞 조각 평단이 0(미확인)인 행에 이번 조각을 더하면 `_weighted_avg` 는
        ⟪0(미산출)⟫ 을 돌려준다 — 없는 수를 확정이라 적는 것이 지어내는 것이다.
        """
        s = _seed(db_env, split_buy_count=2, split_buy_done=1,
                  entry_fill_qty=20, entry_fill_price=0.0, status="entering")
        await eng._split_buy_tranche(
            s, _broker(_Res(filled_qty=20, filled_price=70100.0)), 70000.0, False)

        row = _row(db_env, s.id)
        assert (row.entry_fill_price or 0) == 0
        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"

    @pytest.mark.asyncio
    async def test_rearmed_cycle_does_not_inherit_prior_confirmation(self, db_env):
        """반복매매 재무장으로 되돌아온 행은 지난 사이클의 확정을 물려받지 않는다."""
        s = _seed(db_env, split_buy_count=2, split_buy_done=0,
                  entry_fill_qty=0, entry_fill_price=0.0,
                  entry_fill_confirmed=True, entry_fill_source="broker")
        await eng._split_buy_tranche(
            s, _broker(_Res(filled_qty=0, filled_price=0)), 70000.0, True)

        row = _row(db_env, s.id)
        assert row.entry_fill_confirmed is False
        assert row.entry_fill_source == "assumed_ack"


# ── ③ 돈 쓰는 수는 한 글자도 안 바뀐다 ───────────────────────────────────

class TestMoneyUnchanged:
    @pytest.mark.asyncio
    async def test_weighted_average_matches_fill_prices(self, db_env):
        """평단·수량·차수기준가는 종전(`_fill_price`)과 ⟪같은 값⟫ 이다."""
        row = await _run_two_tranches(
            db_env,
            _broker(_Res(filled_qty=20, filled_price=70100.0),
                    _Res(filled_qty=20, filled_price=70300.0)))

        assert row.entry_fill_qty == 40
        # (70,100×20 + 70,300×20) / 40
        assert row.entry_fill_price == pytest.approx(70200.0)
        assert row.dca_last_fill_price == pytest.approx(70300.0)
        assert row.dca_current_tier == 1

    @pytest.mark.asyncio
    async def test_ack_only_average_falls_back_to_quote(self, db_env):
        """접수만 온 회의 평단은 종전처럼 조회가다 — 수는 그대로고 ⟪가정⟫ 이라 적을 뿐."""
        row = await _run_two_tranches(
            db_env, _broker(_Res(filled_qty=0, filled_price=0)), price=70000.0)

        assert row.entry_fill_price == pytest.approx(70000.0)
        assert row.entry_fill_qty == 40
        assert row.entry_fill_confirmed is False

    @pytest.mark.asyncio
    async def test_order_path_is_untouched(self, db_env):
        """실주문 전송은 조각마다 한 번 · 인자도 종전과 같다(0줄 바뀜)."""
        b = _broker(_Res(filled_qty=20, filled_price=70100.0))
        await _run_two_tranches(db_env, b)

        assert b.buy.call_count == 2
        for call in b.buy.call_args_list:
            assert call.args == ("005930", 20, 70000.0, "limit")
