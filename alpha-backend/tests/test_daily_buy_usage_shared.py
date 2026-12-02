# -*- coding: utf-8 -*-
"""「오늘 이미 쓴 매수 금액」이 ⟪한 벌⟫ 인지 잰다 (2026-10-09 · 조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀).

★고객이 겪던 일★ 앞 조각(`a9258a911`)이 세운 등록 전 경고는 ⟪일일 매수 한도⟫ 를
«오늘 다른 주문이 0원이어도» 라는 ★바닥★ 에서만 말했다 — `GET /api/account/license`
에 「오늘 이미 쓴 금액」 칸이 ★0개★ 여서다(한도 넷뿐). 그래서 오늘 이미 80만원을 쓴
체험판 고객은 ★1차부터★ 막히는데도 화면은 「3차부터 막힙니다」 를 적었다.

★이 시험이 재는 것★
  · 두 원장 합산식이 `services/daily_buy_usage` 한 곳에 있고, ★엔진이 그것을 읽는가★
    (엔진 안에 인라인 복제가 남아 있으면 화면의 수와 엔진이 막는 수가 갈라진다).
  · 합산이 ⟪한도를 쓴 상태만⟫ 세는가 — 최종 거부/실패는 한도를 쓰지 않았다.
  · 라우트가 그 칸을 내려주고, ★못 쟀으면 0 이 아니라 비우는가★
    (0 을 내려주면 화면이 ⟪0원 썼다⟫ 로 읽고 «아직 여유가 있다» 는 거짓을 말한다 · §178).
  · ★한도 값·막는 판정은 0줄 변경★ — 이 조각은 엔진이 세던 수를 **보이게만** 한다.
"""
import inspect

from app.services.daily_buy_usage import (
    BUY_USED_EXEC_STATUSES,
    BUY_USED_ORDER_STATUSES,
    daily_buy_used_krw,
)


# ── 합산식이 한 벌인가 ────────────────────────────────────────────

def _engine_limit_source() -> str:
    from app.engine import scheduled_strategy_engine as eng
    return inspect.getsource(eng._limit_blocks_buy)


def _license_route_source() -> str:
    from app.api.routes import account as account_routes
    return inspect.getsource(account_routes.my_license)


def test_engine_reads_the_shared_unit_instead_of_its_own_copy():
    """★엔진 안에 두 원장 합산이 ⟪다시⟫ 있으면 안 된다★ 갈라지면 화면이 거짓말한다."""
    src = _engine_limit_source()
    assert "daily_buy_used_krw" in src
    # 종전 인라인의 자취 — 남아 있으면 두 자리가 따로 센다.
    assert "exec_total" not in src
    assert "manual_total" not in src


def test_route_exposes_used_today_from_the_same_function():
    src = _license_route_source()
    assert '"used_today"' in src
    assert "daily_buy_used_krw" in src


def test_route_leaves_the_field_empty_when_it_could_not_count():
    """★못 쟀으면 `None`★ 0 을 내려주면 화면이 ⟪0원 썼다⟫ 로 읽는다."""
    src = _license_route_source()
    assert "_used_today = None" in src
    assert "_used_today = 0" not in src


def test_route_still_does_not_hardcode_any_limit_number():
    """★한도 값은 0줄 변경★ (사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`)."""
    src = _license_route_source()
    assert "500_000" not in src and "500000" not in src


# ── 합산이 ⟪한도를 쓴 상태만⟫ 세는가 ─────────────────────────────

def test_only_statuses_that_actually_consumed_the_limit_are_counted():
    """최종 거부/실패는 한도를 쓰지 않았다 — 엔진 주석이 적어 둔 그 목록 그대로."""
    assert BUY_USED_EXEC_STATUSES == ("submitting", "acked", "filled")
    assert "rejected" not in BUY_USED_EXEC_STATUSES
    assert "failed" not in BUY_USED_EXEC_STATUSES
    assert BUY_USED_ORDER_STATUSES == ("PENDING", "EXECUTED", "PARTIAL")
    for dead in ("CANCELLED", "REJECTED", "FAILED"):
        assert dead not in BUY_USED_ORDER_STATUSES


# ── 셈 자체 — 가짜 세션으로 ⟪산수⟫ 를 잰다 ───────────────────────
#   DB 를 세우지 않는다(이 PC 에서 전수는 회차가 죽는다). 재는 것은 ★금액 계산과
#   `None` 처리★ 다 — 필터는 위 시험이 목록으로, 배선은 소스로 잰다.

class _FakeRow:
    def __init__(self, **kw):
        for k, v in kw.items():
            setattr(self, k, v)


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **kw):
        return self

    def all(self):
        return self._rows


class _FakeSession:
    """`query(Model)` 를 모델별로 미리 정해 둔 줄로 답한다."""

    def __init__(self, by_name):
        self._by_name = by_name
        self.asked = []

    def query(self, model):
        self.asked.append(model.__name__)
        return _FakeQuery(self._by_name.get(model.__name__, []))


def _session(exec_rows, order_rows):
    return _FakeSession({"OrderExecution": exec_rows, "Order": order_rows})


def test_sums_both_ledgers():
    """예약매매(qty×req_price) + 수동(order_price×order_quantity)."""
    db = _session(
        [_FakeRow(qty=2, req_price=100_000)],          # 20만
        [_FakeRow(order_price=50_000, order_quantity=3)],  # 15만
    )
    assert daily_buy_used_krw(db, 1, "2026-10-09") == 350_000.0
    # ★두 원장을 둘 다 물었다★ 한쪽만 물으면 누계가 조용히 작아진다.
    assert set(db.asked) == {"OrderExecution", "Order"}


def test_empty_ledgers_are_zero_not_none():
    """오늘 0원 쓴 것은 ⟪사실⟫ 이다 — 「모름」으로 돌려주지 않는다."""
    assert daily_buy_used_krw(_session([], []), 1, "2026-10-09") == 0.0


def test_null_columns_count_as_zero_and_do_not_raise():
    """원장에 빈 칸이 있어도 터지지 않는다 — 터지면 라우트가 칸을 비우고 화면이 침묵한다."""
    db = _session(
        [_FakeRow(qty=None, req_price=100_000), _FakeRow(qty=1, req_price=None)],
        [_FakeRow(order_price=None, order_quantity=None)],
    )
    assert daily_buy_used_krw(db, 1, "2026-10-09") == 0.0


def test_does_not_swallow_errors():
    """★못 재면 그 사실이 호출부로 올라가야 한다★ 0 을 돌려주면 ⟪0원 썼다⟫ 가 된다."""
    class _Boom:
        def query(self, model):
            raise RuntimeError("db down")

    try:
        daily_buy_used_krw(_Boom(), 1, "2026-10-09")
    except RuntimeError:
        pass
    else:  # pragma: no cover
        raise AssertionError("예외를 삼켰다 — 0 이 «0원 썼다» 로 읽힌다")


def test_trading_day_defaults_to_now_in_kst():
    from app.services.daily_buy_usage import kst_trading_day
    day = kst_trading_day()
    assert len(day) == 10 and day[4] == "-" and day[7] == "-"
    # 엔진과 같은 식인가 — 같은 순간에 같은 날짜를 내야 한다.
    from app.engine.scheduled_strategy_engine import _kst_trading_day
    assert day == _kst_trading_day()
