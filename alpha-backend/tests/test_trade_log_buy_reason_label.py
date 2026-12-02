# -*- coding: utf-8 -*-
"""매매일지 「사유」 칸의 ★나머지★ 영문 토큰 (조각 ᵈʳᵛ-ᵗˡᵇᵘʸʳᵉᵃˢᵒⁿ).

★고친 문제 (2026-10-02 · 소스로 셌다 · 추측 0건)★
    바로 앞 두 회차가 **같은 표의 ★매도★ 쪽** 「사유」 칸을 닫았다
    (`5168eac8c` 예약매매 청산 · `5dee2f571` 스나이퍼 청산). 그런데 **같은 표의
    같은 칸**이 ★매수 쪽과 「접수 여부 불명」 줄★ 에서는 아직 내부 토큰이었다 ::

      · 진입 매수 접수불명 — `AMBIGUOUS_DISCONNECT — 접수 여부 불명(대사 대기)`
      · 물타기 셋          — `dca_tier=2 주문가능금액 부족` ·
                             `AMBIGUOUS_DISCONNECT dca_tier=2 — …` · `dca_tier=2: 소켓 끊김`
      · 절반매도 접수불명  — `AMBIGUOUS_DISCONNECT half_sell — …`
      · 자동보유선 접수불명— `AMBIGUOUS_DISCONNECT auto_hold_level=2 — …`
      · 분할 매수 셋       — `split_buy 2/5 주문가능금액 부족` ·
                             `AMBIGUOUS_DISCONNECT split_buy 2/5 — …` · `split_buy 2/5: 소켓 끊김`
      · 반복매매 재무장    — `cycle=3 재무장`

    PC 매매일지 표의 머리글은 글자 그대로 「사유」 이고, 그 칸은 서버 `message` 를
    **가공 없이** 그린다(`alpha-desktop/src/lib/tradeLogView.ts` 의 `tradeLogReason`
    = `(it.message || '').trim()`).

    ★같은 엔진이 바로 옆에서 이미 한국어로 부르고 있었다★
      · 물타기     → 알림 제목 `➕ 물타기 2차 체결`
      · 절반매도   → 카드 🔍 줄 「절반매도 주문의 접수 여부를 확인 중입니다 …」
      · 자동보유선 → 카드 🔍 줄 「자동보유선 2단계 부분매도 …」
      · 분할 매수  → 카드 🔍 줄 「분할매수 2/5번째 조각 …」
      · 재무장     → 바로 다음 줄의 로거 「반복매매 재무장 (사이클 3)」
    즉 고객은 카드·알림에서 한국어를 읽고, 바로 그 매매를 매매일지에서 찾으면
    같은 칸이 `dca_tier=2` · `split_buy 2/5` · `AMBIGUOUS_DISCONNECT` 였다.

여기서 못질하는 계약:
  · 「사유」 칸이 카드·알림과 **같은 낱말 한 벌**을 쓴다 — ★새 어휘 0글자★.
  · ★컴플라이언스 증빙은 한 글자도 안 바뀐다★ `_audit_real_order` 의 `result=`
    (실주문 감사 원장)는 `AMBIGUOUS_DISCONNECT`·`dca_tier=`·`split_buy ` 그대로다
    — `api/routes/notifications.py:224` 가 그 접두로 「접수 불명」을 가른다.
  · 증권사 거절 원문·예외 원문은 **안 잘린다**(§178).
  · `event`·`status`·`source`·`side`·`meta` 는 한 글자도 안 바뀐다.
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng

# env 픽스처가 `_maybe_recurse` 를 AsyncMock 으로 덮으므로 원본을 먼저 붙잡아 둔다.
_REARM = eng._maybe_recurse


class _Res:
    def __init__(self, success=True, order_no="A1", filled_qty=40,
                 filled_price=70000.0, message="정상처리"):
        self.message = message
        self.success = success
        self.order_no = order_no
        self.filled_qty = filled_qty
        self.filled_price = filled_price


@pytest.fixture
def env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    trade_log = MagicMock()
    audit = MagicMock()
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    monkeypatch.setattr(eng, "_audit_real_order", audit)
    monkeypatch.setattr(eng, "_trade_log", trade_log)
    monkeypatch.setattr(eng, "_record_check", MagicMock())
    monkeypatch.setattr(eng, "_record_qty_zero", MagicMock())
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_expired_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_license_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_limit_blocks_buy", lambda *a, **k: False)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    yield Session, trade_log, audit
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="tlbr_user", email="tlbr@t.com", hashed_password="x",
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
            status="entered", entry_fill_qty=40, entry_fill_price=70000.0,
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


def _rows(trade_log):
    return [c.kwargs for c in trade_log.call_args_list]


def _audit_results(audit):
    return [c.kwargs.get("result") for c in audit.call_args_list]


def _pick(trade_log, **want):
    rows = [r for r in _rows(trade_log)
            if all(r.get(k) == v for k, v in want.items())]
    assert rows, f"{want} 인 줄이 매매일지에 한 줄도 안 쌓였다 :: {_rows(trade_log)}"
    return rows[-1]


_TOKENS = ("AMBIGUOUS_DISCONNECT", "dca_tier=", "split_buy ", "auto_hold_level=",
           "half_sell", "cycle=")


def _no_internal_token(msg: str) -> None:
    for t in _TOKENS:
        assert t not in msg, f"「사유」 칸에 내부 토큰 `{t}` 이 남아 있다 :: {msg}"


# ── ① 단발 진입 매수 — 접수 여부 불명 ────────────────────────────────────────

class TestEntryAmbiguousReason:
    @pytest.mark.asyncio
    async def test_ambiguous_entry_row_is_korean(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _seed(Session, status="pending_entry", entry_fill_qty=0, entry_fill_price=0.0)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False))

        assert await eng._execute_entry(s, broker, 70000.0) is False

        row = _pick(trade_log, event="submit", status="ambiguous")
        assert row["message"] == "진입 매수 — 접수 여부 불명(대사 대기)", row["message"]
        _no_internal_token(row["message"])
        # ★«안 나갔다» 고 단정하지 않는다★ 그 경고는 그대로 남아 있어야 한다.
        assert "접수 여부 불명" in row["message"]

    @pytest.mark.asyncio
    async def test_audit_ledger_still_carries_the_token(self, env, monkeypatch):
        """★컴플라이언스 증빙은 그대로다★ 알림 분기가 이 접두를 읽는다."""
        Session, _, audit = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _seed(Session, status="pending_entry", entry_fill_qty=0, entry_fill_price=0.0)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False))

        await eng._execute_entry(s, broker, 70000.0)

        assert any((r or "").startswith("AMBIGUOUS_DISCONNECT")
                   for r in _audit_results(audit)), _audit_results(audit)


# ── ② 물타기(DCA) 세 자리 ────────────────────────────────────────────────────

def _dca(Session, tier=1, **over):
    return _seed(Session, dca_current_tier=tier, dca_max_tiers=4,
                 dca_drop_pct=3.0, dca_multiplier=1.5, **over)


class TestDcaReasonColumn:
    @pytest.mark.asyncio
    async def test_reject_row_says_물타기_and_keeps_broker_text(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _dca(Session, tier=1)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False, order_no=None, filled_qty=0,
                                                 filled_price=0, message="주문가능금액 부족"))

        assert await eng._execute_dca_add(s, broker, 67000.0) is False

        row = _pick(trade_log, event="reject", source="dca")
        assert row["message"].startswith("물타기 2차 "), row["message"]
        assert "주문가능금액 부족" in row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_ambiguous_row_says_물타기(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _dca(Session, tier=2)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False))

        assert await eng._execute_dca_add(s, broker, 64000.0) is False

        row = _pick(trade_log, event="submit", status="ambiguous")
        assert row["message"] == "물타기 3차 — 접수 여부 불명(대사 대기)", row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_exception_row_keeps_the_exception_text(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _dca(Session, tier=1)
        broker = MagicMock()
        broker.buy = MagicMock(side_effect=RuntimeError("소켓 끊김"))

        assert await eng._execute_dca_add(s, broker, 67000.0) is False

        row = _pick(trade_log, event="fail", source="dca")
        assert row["message"] == "물타기 2차: 소켓 끊김", row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_success_row_and_meta_are_untouched(self, env, monkeypatch):
        """★잃는 값이 0개다★ 체결 줄과 기계가 읽는 `meta` 는 종전 그대로다."""
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _dca(Session, tier=1)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(filled_qty=10, filled_price=67000.0))

        assert await eng._execute_dca_add(s, broker, 67000.0) is True

        row = _pick(trade_log, event="dca")
        assert row["meta"]["dca_tier"] == 2
        assert row["source"] == "dca" and row["side"] == "BUY"
        assert row["status"] == "SUCCESS"

    @pytest.mark.asyncio
    async def test_audit_ledger_still_carries_dca_tier(self, env, monkeypatch):
        Session, _, audit = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _dca(Session, tier=1)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False, order_no=None,
                                                 filled_qty=0, filled_price=0))

        await eng._execute_dca_add(s, broker, 67000.0)

        assert any("dca_tier=2" in (r or "") for r in _audit_results(audit)), _audit_results(audit)


# ── ③ 절반매도 — 접수 여부 불명 ──────────────────────────────────────────────

class TestHalfSellAmbiguousReason:
    @pytest.mark.asyncio
    async def test_ambiguous_row_says_절반매도(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        s = _seed(Session, half_sell_pct=5.0, entry_fill_qty=40)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False))

        assert await eng._execute_half_sell(s, broker, 74000.0) is False

        row = _pick(trade_log, event="submit", source="half_sell")
        assert row["message"] == "절반매도 — 접수 여부 불명(대사 대기)", row["message"]
        _no_internal_token(row["message"])
        assert row["status"] == "ambiguous" and row["side"] == "SELL"


# ── ④ 자동보유선 — 접수 여부 불명 ────────────────────────────────────────────

class TestAutoHoldAmbiguousReason:
    @pytest.mark.asyncio
    async def test_ambiguous_row_says_자동보유선(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        s = _seed(Session, entry_fill_qty=40, auto_hold_scale_pct=30.0, auto_hold_level=1)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False))

        assert await eng._execute_auto_hold_scale(s, broker, 74000.0, 1) is False

        row = _pick(trade_log, event="submit", source="auto_hold")
        assert row["message"] == "자동보유선 2단계 부분매도 — 접수 여부 불명(대사 대기)", row["message"]
        _no_internal_token(row["message"])


# ── ⑤ 분할 매수 세 자리 ──────────────────────────────────────────────────────

def _split(Session, done=1, count=5):
    return _seed(Session, split_buy_count=count, split_buy_done=done, status="entering")


class TestSplitBuyReasonColumn:
    @pytest.mark.asyncio
    async def test_reject_row_says_분할매수_and_keeps_broker_text(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False, order_no=None, filled_qty=0,
                                                 filled_price=0, message="주문가능금액 부족"))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        row = _pick(trade_log, event="reject", source="split", side="BUY")
        assert row["message"].startswith("분할매수 2/5번째 조각 "), row["message"]
        assert "주문가능금액 부족" in row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_ambiguous_row_says_분할매수(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        row = _pick(trade_log, event="submit", source="split", side="BUY")
        assert row["message"] == "분할매수 2/5번째 조각 — 접수 여부 불명(대사 대기)", row["message"]
        _no_internal_token(row["message"])
        # ★«안 들어갔다» 고 단정하지 않는다★ 그래야 고객이 손으로 또 사지 않는다.
        assert "접수 여부 불명" in row["message"]

    @pytest.mark.asyncio
    async def test_exception_row_keeps_the_exception_text(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session)
        broker = MagicMock()
        broker.buy = MagicMock(side_effect=RuntimeError("소켓 끊김"))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        row = _pick(trade_log, event="fail", source="split", side="BUY")
        assert row["message"] == "분할매수 2/5번째 조각: 소켓 끊김", row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_the_tranche_number_follows_the_done_count(self, env, monkeypatch):
        """조각 번호가 「몇 번째」 를 그대로 센다 — 1 부터가 아니다."""
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session, done=3, count=4)
        broker = MagicMock()
        broker.buy = MagicMock(side_effect=RuntimeError("소켓 끊김"))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        row = _pick(trade_log, event="fail", source="split", side="BUY")
        assert row["message"] == "분할매수 4/4번째 조각: 소켓 끊김", row["message"]

    @pytest.mark.asyncio
    async def test_audit_ledger_still_carries_split_buy(self, env, monkeypatch):
        Session, _, audit = env
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False, order_no=None,
                                                 filled_qty=0, filled_price=0))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        assert any("split_buy 2/5" in (r or "") for r in _audit_results(audit)), _audit_results(audit)

    @pytest.mark.asyncio
    async def test_the_card_line_and_the_log_line_use_the_same_words(self, env, monkeypatch):
        """★한 벌인지 직접 잰다★ 카드 🔍 줄과 매매일지 「사유」 칸이 같은 낱말이다."""
        Session, trade_log, _ = env
        card = MagicMock()
        monkeypatch.setattr(eng, "_record_check", card)
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        monkeypatch.setattr(eng, "_calc_qty", AsyncMock(return_value=10))
        s = _split(Session)
        broker = MagicMock()
        broker.buy = MagicMock(return_value=_Res(success=False))

        await eng._split_buy_tranche(s, broker, 70000.0, False)

        log_msg = _pick(trade_log, event="submit", source="split", side="BUY")["message"]
        card_notes = [c.args[1] for c in card.call_args_list if len(c.args) > 1]
        assert card_notes, card.call_args_list
        assert "분할매수 2/5번째 조각" in log_msg
        assert any("분할매수 2/5번째 조각" in n for n in card_notes), card_notes


# ── ⑥ 반복매매 재무장 ────────────────────────────────────────────────────────

class TestRecursiveRearmReason:
    @pytest.mark.asyncio
    async def test_rearm_row_is_korean(self, env):
        Session, trade_log, _ = env
        s = _seed(Session, status="exited", recursive=True, recursive_max_cycles=0,
                  cycle_count=2, exit_fill_qty=40, exit_fill_price=74000.0,
                  realized_pnl=160000.0, exit_reason="take_profit")

        await _REARM(s, 74000.0)

        row = _pick(trade_log, source="recursive")
        assert row["message"] == "반복매매 재무장(사이클 3)", row["message"]
        _no_internal_token(row["message"])

    @pytest.mark.asyncio
    async def test_rearm_meta_is_untouched(self, env):
        """★잃는 값이 0개다★ 장부로 옮겨 적는 `meta` 는 종전 그대로다."""
        Session, trade_log, _ = env
        s = _seed(Session, status="exited", recursive=True, recursive_max_cycles=0,
                  cycle_count=2, exit_fill_qty=40, exit_fill_price=74000.0,
                  realized_pnl=160000.0, exit_reason="take_profit")

        await _REARM(s, 74000.0)

        row = _pick(trade_log, source="recursive")
        assert row["meta"]["cycle"] == 3
        assert row["meta"]["exit_reason"] == "take_profit"
        assert row["meta"]["realized_pnl"] == 160000.0
        assert row["status"] == "SUCCESS" and row["side"] == "SELL"


# ── 한 벌인지 기계로 센다 ────────────────────────────────────────────────────

class TestNoInternalTokenLeftInTheColumn:
    def test_source_has_no_message_with_internal_tokens(self):
        """★소스를 직접 센다★ `message=` 인자에 내부 토큰이 ★0건★ 이어야 한다.

        감사 원장(`result=`)은 세지 않는다 — 그쪽은 종전 토큰 그대로가 **규약**이다.
        """
        import inspect
        src = inspect.getsource(eng)
        bad = []
        for lineno, line in enumerate(src.splitlines(), start=1):
            if "message=" not in line:
                continue
            tail = line.split("message=", 1)[1]
            for t in ("AMBIGUOUS_DISCONNECT", "dca_tier=", "split_buy ",
                      "auto_hold_level=", "reason={reason}"):
                if t in tail:
                    bad.append((lineno, t, line.strip()))
        assert not bad, f"「사유」 칸에 내부 토큰이 남은 자리 {len(bad)}곳 :: {bad}"
