# -*- coding: utf-8 -*-
"""매매일지 「사유」 칸이 «고객 말» 로 청산 사유를 적는가 (조각 ᵈʳᵛ-ᵗˡᵉˣᵗʳᵉᵃˢᵒⁿ).

★고친 문제 (2026-10-02 · 소스로 셌다 · 추측 0건)★
    PC 매매일지 표에는 글자 그대로 「사유」 칸이 있고
    (`alpha-desktop/src/components/logs/MyLogsPanel.tsx:553` 의 `columns`), 그 칸은
    서버가 보낸 `message` 를 **그대로** 그린다(`tradeLogView.tradeLogReason`).
    그런데 청산 줄의 `message` 는 내부 토큰이었다 ::

      · 전량 청산 체결  — `reason=take_profit`
      · 거절            — `reason=take_profit {증권사 원문}`
      · 접수 여부 불명  — `AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)`
      · 예외            — `reason=stop_loss: {예외}`
      · 분할 매도 셋    — `split_sell 1/3 reason=take_profit …`

    ★이것은 「청산된 전략이 하나라도 있는 고객 전원」 의 줄이다★ 성공 줄
    (`event="exit"`)은 청산이 체결될 때마다 반드시 한 줄 쌓인다.

    같은 청산 한 회를 **같은 엔진이** 다른 자리에서는 이미 한국어로 부른다 ::
      · 전략 카드 🔍 줄 · 폰 푸시·앱 알림함 제목 — `_exit_reason_label` (「익절」)
      · 분할 매도 카드 줄 — `piece` (「분할 매도 2/5회차(익절)」)
    즉 고객은 카드·알림에서 「익절」을 읽고, 바로 그 매매를 매매일지에서 찾으면
    같은 칸이 `reason=take_profit` 이라고 적혀 있었다.

여기서 못질하는 계약:
  · 매매일지 「사유」 칸이 카드·알림과 **같은 낱말 한 벌**을 쓴다
    (`_exit_reason_label` · `piece` — 새 어휘 0글자).
  · 모르는 사유는 **원문 그대로** 간다 — 지어낸 한글이 틀리면 고객이 증권사에
    물을 근거가 사라진다(§178).
  · ★컴플라이언스 증빙은 한 글자도 안 바뀐다★ `_audit_real_order` 의 `result=`
    (= `log_order_audit`, 실주문 감사 원장)는 종전 내부 토큰 그대로다 —
    `AMBIGUOUS_DISCONNECT`·`reason=take_profit`·`split_sell 1/3` 이 그대로 남는다.
  · 증권사 거절 원문·예외 원문은 **안 잘린다**(§178).
  · 기계가 읽는 칸(`meta["reason"]`)은 종전대로 내부 코드다 — 잃는 값이 0개다.
  · `event`·`status`·`source`·`qty`·`price` 는 한 글자도 안 바뀐다.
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
    """브로커 OrderResult 흉내 — 체결가·수량이 있으면 «확정»."""

    def __init__(self, success=True, order_no="A1", filled_qty=40,
                 filled_price=74000.0, message="정상처리"):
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
    monkeypatch.setattr(eng, "_reserve_or_skip", lambda *a, **k: 1)
    monkeypatch.setattr(eng, "_finalize_execution", MagicMock())
    monkeypatch.setattr(eng, "_unsettled_exit_boundary", lambda *a, **k: None)
    monkeypatch.setattr(eng, "_maybe_recurse", AsyncMock())
    yield Session, trade_log, audit
    engine.dispose()


def _seed(Session, **over):
    db = Session()
    try:
        u = m.User(username="tlxr_user", email="tlxr@t.com", hashed_password="x",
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


def _rows(trade_log):
    """`_trade_log` 가 받은 줄들 — 모두 kwargs 로 넘어온다."""
    return [c.kwargs for c in trade_log.call_args_list]


def _reasons(trade_log):
    """고객이 읽는 「사유」 칸의 값들."""
    return [r.get("message") for r in _rows(trade_log)]


def _audit_results(audit):
    return [c.kwargs.get("result") for c in audit.call_args_list]


# ── 전량 청산(`_execute_exit`) ────────────────────────────────────────────────

class TestFullExitReasonColumn:
    @pytest.mark.asyncio
    async def test_success_row_says_익절_not_take_profit(self, env):
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        assert await eng._execute_exit(s, broker, 74000.0, "take_profit") is True

        exits = [r for r in _rows(trade_log) if r.get("event") == "exit"]
        assert exits, "청산 체결 줄이 매매일지에 한 줄도 안 쌓였다"
        msg = exits[-1]["message"]
        assert msg == "익절", msg
        assert "reason=" not in msg
        assert "take_profit" not in msg

    @pytest.mark.asyncio
    async def test_stop_loss_gets_its_own_word(self, env):
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_price=66000.0))

        await eng._execute_exit(s, broker, 66000.0, "stop_loss")

        msg = [r for r in _rows(trade_log) if r.get("event") == "exit"][-1]["message"]
        assert msg == "손절", msg
        assert "stop_loss" not in msg

    @pytest.mark.asyncio
    async def test_trailing_stop_gets_its_own_word(self, env):
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(filled_price=72000.0))

        await eng._execute_exit(s, broker, 72000.0, "trailing_stop")

        msg = [r for r in _rows(trade_log) if r.get("event") == "exit"][-1]["message"]
        assert msg == "트레일링 손절", msg

    @pytest.mark.asyncio
    async def test_unknown_reason_is_passed_through_verbatim(self, env):
        """★지어내지 않는다(§178)★ 표에 없는 사유는 원문 그대로여야 한다."""
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._execute_exit(s, broker, 74000.0, "some_new_reason")

        msg = [r for r in _rows(trade_log) if r.get("event") == "exit"][-1]["message"]
        assert msg == "some_new_reason", msg

    @pytest.mark.asyncio
    async def test_every_label_in_the_table_is_korean(self, env):
        """닿는 사유 전부가 한국어 이름을 갖고 있는지 센다 — 표 자체를 돈다."""
        for code, want in eng._EXIT_REASON_LABELS.items():
            assert eng._exit_reason_label(code) == want
            assert code not in want, f"{code} 의 이름표가 내부 이름을 품고 있다"

    @pytest.mark.asyncio
    async def test_machine_field_still_carries_the_code(self, env):
        """★잃는 값이 0개다★ 기계가 읽는 `meta["reason"]` 은 종전 그대로 내부 코드다."""
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._execute_exit(s, broker, 74000.0, "take_profit")

        row = [r for r in _rows(trade_log) if r.get("event") == "exit"][-1]
        assert row["meta"]["reason"] == "take_profit"
        assert "realized_pnl" in row["meta"]

    @pytest.mark.asyncio
    async def test_other_columns_did_not_change(self, env):
        """「사유」 칸만 고쳤다 — 나머지 칸은 종전 그대로다."""
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._execute_exit(s, broker, 74000.0, "take_profit")

        row = [r for r in _rows(trade_log) if r.get("event") == "exit"][-1]
        assert row["event"] == "exit"
        assert row["source"] == "scheduled"
        assert row["side"] == "SELL"
        assert row["status"] == "SUCCESS"
        assert row["qty"] == 40
        assert row["price"] == 74000.0
        assert row["filled_price"] == 74000.0

    @pytest.mark.asyncio
    async def test_reject_row_keeps_the_broker_原文(self, env):
        """거절 줄 — 앞칸은 한국어, 증권사 원문은 **안 잘린다**(§178)."""
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False, order_no=None,
                                                  filled_qty=0, filled_price=0,
                                                  message="주문가능금액 부족"))

        assert await eng._execute_exit(s, broker, 74000.0, "take_profit") is False

        rejects = [r for r in _rows(trade_log) if r.get("event") == "reject"]
        assert rejects, "거절 줄이 안 쌓였다"
        msg = rejects[-1]["message"]
        assert msg.startswith("익절 "), msg
        assert "주문가능금액 부족" in msg
        assert "reason=" not in msg

    @pytest.mark.asyncio
    async def test_ambiguous_row_is_korean_and_keeps_its_warning(self, env, monkeypatch):
        """접수 여부 불명 줄 — `AMBIGUOUS_DISCONNECT` 가 고객 칸에서 사라진다."""
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False))

        assert await eng._execute_exit(s, broker, 74000.0, "stop_loss") is False

        subs = [r for r in _rows(trade_log) if r.get("status") == "ambiguous"]
        assert subs, "접수 여부 불명 줄이 안 쌓였다"
        msg = subs[-1]["message"]
        assert msg == "손절 — 접수 여부 불명(대사 대기)", msg
        assert "AMBIGUOUS_DISCONNECT" not in msg
        # ★«거절» 이라고 단정하지 않는다★ 그 경고는 그대로 남아 있어야 한다.
        assert "접수 여부 불명" in msg

    @pytest.mark.asyncio
    async def test_exception_row_keeps_the_exception_text(self, env):
        """예외 줄 — 앞칸은 한국어, 예외 원문은 그대로 붙는다(§178)."""
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("소켓 끊김"))

        assert await eng._execute_exit(s, broker, 74000.0, "stop_loss") is False

        fails = [r for r in _rows(trade_log) if r.get("event") == "fail"]
        assert fails, "예외 줄이 안 쌓였다"
        msg = fails[-1]["message"]
        assert msg == "손절: 소켓 끊김", msg
        assert "reason=" not in msg

    @pytest.mark.asyncio
    async def test_compliance_audit_ledger_is_untouched(self, env):
        """★컴플라이언스 증빙은 한 글자도 안 바뀐다★ 감사 원장은 내부 토큰 그대로다."""
        Session, _, audit = env
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res())

        await eng._execute_exit(s, broker, 74000.0, "take_profit")

        results = _audit_results(audit)
        assert results, "감사 원장에 한 줄도 안 남았다"
        assert any("reason=take_profit" in (r or "") for r in results), results

    @pytest.mark.asyncio
    async def test_compliance_audit_keeps_ambiguous_token(self, env, monkeypatch):
        Session, _, audit = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        s = _seed(Session)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False))

        await eng._execute_exit(s, broker, 74000.0, "stop_loss")

        results = _audit_results(audit)
        assert any("AMBIGUOUS_DISCONNECT reason=stop_loss" in (r or "") for r in results), results


# ── 분할 매도(`_split_sell_tranche`) ─────────────────────────────────────────

class TestSplitSellReasonColumn:
    @pytest.mark.asyncio
    async def test_reject_row_uses_the_card_wording(self, env):
        """카드가 쓰는 `piece`(「분할 매도 1/2회차(익절)」) 와 같은 낱말이다."""
        Session, trade_log, _ = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False, order_no=None,
                                                  filled_qty=0, filled_price=0,
                                                  message="거래정지 종목"))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        rejects = [r for r in _rows(trade_log) if r.get("event") == "reject"]
        assert rejects, "분할 매도 거절 줄이 안 쌓였다"
        msg = rejects[-1]["message"]
        assert msg.startswith("분할 매도 1/2회차(익절) "), msg
        assert "거래정지 종목" in msg
        assert "split_sell" not in msg
        assert "reason=" not in msg

    @pytest.mark.asyncio
    async def test_ambiguous_row_is_korean(self, env, monkeypatch):
        Session, trade_log, _ = env
        monkeypatch.setattr(eng, "_is_disconnect_result", lambda res: True)
        s = _seed(Session, split_sell_count=3, split_sell_done=1,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False))

        await eng._split_sell_tranche(s, broker, 66000.0, "stop_loss", True)

        subs = [r for r in _rows(trade_log) if r.get("status") == "ambiguous"]
        assert subs, "분할 매도 접수 여부 불명 줄이 안 쌓였다"
        msg = subs[-1]["message"]
        assert msg == "분할 매도 2/3회차(손절) — 접수 여부 불명(대사 대기)", msg
        assert "AMBIGUOUS_DISCONNECT" not in msg

    @pytest.mark.asyncio
    async def test_exception_row_keeps_the_exception_text(self, env):
        Session, trade_log, _ = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("타임아웃"))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        fails = [r for r in _rows(trade_log) if r.get("event") == "fail"]
        assert fails, "분할 매도 예외 줄이 안 쌓였다"
        msg = fails[-1]["message"]
        assert msg == "분할 매도 1/2회차(익절): 타임아웃", msg
        assert "split_sell" not in msg

    @pytest.mark.asyncio
    async def test_unknown_reason_is_passed_through_verbatim(self, env):
        """★§178★ 표에 없는 사유는 분할 매도 쪽에서도 원문 그대로다."""
        Session, trade_log, _ = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(side_effect=RuntimeError("x"))

        await eng._split_sell_tranche(s, broker, 74000.0, "brand_new_reason", True)

        msg = [r for r in _rows(trade_log) if r.get("event") == "fail"][-1]["message"]
        assert "(brand_new_reason)" in msg, msg

    @pytest.mark.asyncio
    async def test_compliance_audit_ledger_is_untouched(self, env):
        Session, _, audit = env
        s = _seed(Session, split_sell_count=2, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        broker.sell = MagicMock(return_value=_Res(success=False, order_no=None,
                                                  filled_qty=0, filled_price=0))

        await eng._split_sell_tranche(s, broker, 74000.0, "take_profit", True)

        results = _audit_results(audit)
        assert any("split_sell 1/2 reason=take_profit" in (r or "") for r in results), results


# ── 고객 칸에 내부 토큰이 하나도 남지 않았는가 ───────────────────────────────

class TestNoInternalTokenLeaksLeft:
    """★세고 나서 적는다★ 두 청산 함수의 「사유」 칸 전부를 돌아 내부 토큰 0건을 센다."""

    _FORBIDDEN = ("reason=", "AMBIGUOUS_DISCONNECT", "split_sell",
                  "take_profit", "stop_loss", "trailing_stop", "hold_line_stop")

    @pytest.mark.asyncio
    @pytest.mark.parametrize("reason", ["take_profit", "stop_loss", "trailing_stop",
                                        "hold_line_stop", "close_time",
                                        "auto_hold_floor", "auto_hold_final"])
    @pytest.mark.parametrize("fail_mode", ["ok", "reject", "raise"])
    async def test_full_exit_never_leaks(self, env, reason, fail_mode):
        Session, trade_log, _ = env
        s = _seed(Session)
        broker = MagicMock()
        if fail_mode == "ok":
            broker.sell = MagicMock(return_value=_Res())
        elif fail_mode == "reject":
            broker.sell = MagicMock(return_value=_Res(success=False, order_no=None,
                                                      filled_qty=0, filled_price=0))
        else:
            broker.sell = MagicMock(side_effect=RuntimeError("boom"))

        await eng._execute_exit(s, broker, 74000.0, reason)

        msgs = [m for m in _reasons(trade_log) if m]
        assert msgs, f"{reason}/{fail_mode} — 줄이 한 건도 안 쌓였다"
        for msg in msgs:
            for bad in self._FORBIDDEN:
                assert bad not in msg, f"{bad} 가 고객 「사유」 칸에 남아 있다: {msg}"

    @pytest.mark.asyncio
    @pytest.mark.parametrize("reason", ["take_profit", "stop_loss", "trailing_stop"])
    @pytest.mark.parametrize("fail_mode", ["reject", "raise"])
    async def test_split_sell_never_leaks(self, env, reason, fail_mode):
        Session, trade_log, _ = env
        s = _seed(Session, split_sell_count=3, split_sell_done=0,
                  split_sell_interval_sec=0)
        broker = MagicMock()
        if fail_mode == "reject":
            broker.sell = MagicMock(return_value=_Res(success=False, order_no=None,
                                                      filled_qty=0, filled_price=0))
        else:
            broker.sell = MagicMock(side_effect=RuntimeError("boom"))

        await eng._split_sell_tranche(s, broker, 74000.0, reason, True)

        msgs = [m for m in _reasons(trade_log) if m]
        assert msgs, f"{reason}/{fail_mode} — 분할 매도 줄이 한 건도 안 쌓였다"
        for msg in msgs:
            for bad in self._FORBIDDEN:
                assert bad not in msg, f"{bad} 가 고객 「사유」 칸에 남아 있다: {msg}"
