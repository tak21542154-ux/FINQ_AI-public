# -*- coding: utf-8 -*-
"""[시작] 을 «누르기 전에» 서 있는 상시 고지 (2026-09-17 · BACKLOG P00 ①-1ᵇ).

★고객이 겪던 일★ 지난 두 조각(`d90f34567` PC · `c96ff6273` 폰)은 **누른 뒤**에만
말했다. 그래서 저녁·주말에는 켜졌다가 몇 초 뒤 '중지' 로 돌아가는 일 자체가 그대로
한 번 났고, 그 계좌에 예약매매 전략이 돌고 있으면 **그 한 번에 함께 일시정지**되고
자동으로 재개되지 않았다 — 고객의 실손해다. 누르기 전에 말해야 그 한 번이 없다.

여기서 고정하는 것:
  ⑴ 말하는 «자리» 는 누른 뒤와 **똑같다** — AFTER_CLOSE·CLOSED 에서만, 그 밖에는
     한 글자도 하지 않는다(BEFORE_OPEN 에 「곧 끝납니다」는 거짓이다).
  ⑵ 문장은 **시제만** 다르다 — 아직 누르지 않은 고객에게 「방금 켠 실행은」이라고
     하면 켜지도 않은 실행을 켰다고 말하는 것이다(§178).
  ⑶ 머리말·시간표는 누른 뒤와 **한 벌**이다 — 두 벌로 적으면 한쪽만 낡는다.
  ⑷ 라우트가 실제로 그 한 줄을 낸다(함수만 있고 안 불리면 화면에는 0건이다).
"""
from __future__ import annotations

from datetime import datetime
from unittest.mock import patch

from app.engine.scheduler import (
    TradingScheduler,
    market_closed_pre_start_note,
    market_closed_start_note,
)


def _at(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm)


# 2026-09-17 은 목요일 · 09-19 토요일.
_THU = (2026, 9, 17)
_SAT = (2026, 9, 19)


class TestWhenItSpeaks:
    """말하는 자리는 «누른 뒤» 와 한 글자도 다르지 않아야 한다."""

    def test_trading_hours_say_nothing(self):
        assert market_closed_pre_start_note(_at(*_THU, 10, 0)) is None

    def test_before_open_says_nothing(self):
        """루프는 09:05 까지 기다린다 — 여기서 「곧 끝납니다」는 거짓이다."""
        assert market_closed_pre_start_note(_at(*_THU, 8, 0)) is None
        assert market_closed_pre_start_note(_at(*_THU, 9, 4)) is None

    def test_closing_minute_is_still_trading(self):
        assert market_closed_pre_start_note(_at(*_THU, 15, 20)) is None
        assert market_closed_pre_start_note(_at(*_THU, 15, 21)) is not None

    def test_after_close_speaks(self):
        got = market_closed_pre_start_note(_at(*_THU, 23, 28))
        assert got is not None
        assert got["state"] == "after_close"
        assert "오늘 장이 마감" in got["note"]

    def test_weekend_speaks_with_its_own_lead(self):
        got = market_closed_pre_start_note(_at(*_SAT, 11, 0))
        assert got is not None
        assert got["state"] == "closed"
        assert "주말" in got["note"]
        # 「오늘 장이 마감되어」라고 하면 열린 적 없는 장이 열렸던 것처럼 들린다.
        assert "오늘 장이 마감" not in got["note"]

    def test_same_hours_as_after_press(self):
        """두 문장이 «다른 시각» 에 켜지면 고객은 누르기 전과 후에 다른 말을 듣는다."""
        for hh, mm in [(8, 0), (9, 4), (10, 0), (15, 20), (15, 21), (23, 59)]:
            pre = market_closed_pre_start_note(_at(*_THU, hh, mm))
            post = market_closed_start_note(_at(*_THU, hh, mm))
            assert (pre is None) == (post is None), f"{hh}:{mm}"
            if pre is not None:
                assert pre["state"] == post["state"]


class TestWhatItSays:
    def test_does_not_claim_the_customer_already_pressed(self):
        """★이 조각의 핵심★ 아직 누르지 않았다 — 「방금 켠 실행」은 거짓이다."""
        note = market_closed_pre_start_note(_at(*_THU, 23, 28))["note"]
        assert "방금 켠" not in note
        assert "시작" in note

    def test_says_the_scheduled_strategies_pause_too(self):
        """고객이 겪는 실손해가 그것이다 — 빠뜨리면 말할 이유가 절반 없어진다."""
        note = market_closed_pre_start_note(_at(*_THU, 23, 28))["note"]
        assert "예약매매" in note
        assert "자동으로 재개되지 않습니다" in note

    def test_says_the_server_is_not_broken(self):
        note = market_closed_pre_start_note(_at(*_THU, 23, 28))["note"]
        assert "서버 이상이 아닙니다" in note

    def test_does_not_say_restart(self):
        """이 갈래에 서버 재시작은 없었다 — 없는 원인을 만들지 않는다(§178)."""
        note = market_closed_pre_start_note(_at(*_THU, 23, 28))["note"]
        assert "재시작" not in note

    def test_hours_come_from_the_constants_not_typed_by_hand(self):
        """시간표가 바뀌면 이 문장도 같이 바뀌어야 한다 — 손으로 베끼면 낡는다."""
        note = market_closed_pre_start_note(_at(*_THU, 23, 28))["note"]
        assert TradingScheduler.MARKET_OPEN.strftime("%H:%M") in note
        assert TradingScheduler.MARKET_CLOSE.strftime("%H:%M") in note

    def test_lead_and_hours_are_shared_with_the_after_press_note(self):
        """머리말·시간표 부분은 두 문장이 **글자까지 같아야** 한다(한 벌)."""
        when = _at(*_THU, 23, 28)
        pre = market_closed_pre_start_note(when)["note"]
        post = market_closed_start_note(when)["note"]
        head = "오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다 — 매매 엔진은"
        assert pre.startswith(head)
        assert post.startswith(head)
        # 꼬리(시제)만 다르다.
        assert pre != post


class _FakeQuery:
    """`db.query(...).filter(...).all()` 체인을 흉내 낸다 — 실제 DB 없이."""

    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **kw):
        return self

    def all(self):
        return self._rows


class _FakeDB:
    """★2026-11-05★ `get_engine_window` 가 자산군 조회에 쓰는 `db` 흉내.

    `rows` 는 `(asset_class,)` 튜플 리스트 — `TradingInstanceModel.asset_class`
    한 칸만 고르는 쿼리 결과 모양과 같다.
    """

    def __init__(self, rows=None):
        self._rows = rows or []

    def query(self, *a, **kw):
        return _FakeQuery(self._rows)


class _User:
    def __init__(self, id=1):
        self.id = id


class TestTheRouteActuallySaysIt:
    """함수만 있고 라우트가 안 부르면 화면에는 0건이다."""

    def test_route_returns_the_note_when_closed(self):
        """★인스턴스가 0개면 종전 동작 그대로★ 보여주는 쪽으로 유지된다."""
        from app.api.routes.instances import get_engine_window

        with patch(
            "app.api.routes.instances.market_closed_pre_start_note",
            return_value={"state": "after_close", "note": "쪽지"},
        ):
            got = get_engine_window(current_user=_User(), db=_FakeDB(rows=[]))
        assert got == {"state": "after_close", "note": "쪽지"}

    def test_route_is_silent_during_trading_hours(self):
        """장중에는 `null` 이다 — 화면이 빈 문자열을 띄우게 만들지 않는다."""
        from app.api.routes.instances import get_engine_window

        with patch(
            "app.api.routes.instances.market_closed_pre_start_note",
            return_value=None,
        ):
            got = get_engine_window(current_user=_User(), db=_FakeDB())
        assert got == {"state": None, "note": None}

    def test_route_is_registered_before_the_instance_id_route(self):
        """`/{instance_id}` 가 먼저 걸리면 「engine-window」 가 id 로 읽혀 422 가 된다."""
        from app.api.routes.instances import router

        paths = [getattr(r, "path", "") for r in router.routes]
        assert "/api/instances/engine-window" in paths
        assert paths.index("/api/instances/engine-window") < paths.index(
            "/api/instances/{instance_id}"
        )


class TestRouteHidesForCoinOnlyAccounts:
    """★2026-11-05 · 토니 승인★ 코인·해외코인(crypto/spot/futures)만 가진 계좌에는
    이 경고가 거짓이다 — 엔진이 이제 24시간 상시가동이라 곧 끝나지 않는다."""

    def _get(self, rows):
        from app.api.routes.instances import get_engine_window

        with patch(
            "app.api.routes.instances.market_closed_pre_start_note",
            return_value={"state": "closed", "note": "쪽지"},
        ):
            return get_engine_window(current_user=_User(), db=_FakeDB(rows=rows))

    def test_all_crypto_hides_the_note(self):
        got = self._get([("crypto",), ("crypto",)])
        assert got == {"state": None, "note": None}

    def test_mixed_spot_and_futures_also_hides(self):
        got = self._get([("spot",), ("futures",)])
        assert got == {"state": None, "note": None}

    def test_one_kr_stock_instance_keeps_the_warning(self):
        """★그 계좌엔 여전히 사실이다★ 국내주식이 하나라도 있으면 종전대로."""
        got = self._get([("crypto",), ("stock",)])
        assert got == {"state": "closed", "note": "쪽지"}

    def test_us_stock_only_keeps_the_warning(self):
        """★범위 밖★ us_stock 은 오늘 승인 범위가 아니다 — 추측으로 같이 고치지 않는다."""
        got = self._get([("us_stock",)])
        assert got == {"state": "closed", "note": "쪽지"}

    def test_null_asset_class_defaults_to_stock_and_keeps_the_warning(self):
        """DB 기본값은 `stock` 이다 — NULL 이 와도 코인으로 오인하지 않는다."""
        got = self._get([(None,)])
        assert got == {"state": "closed", "note": "쪽지"}

    def test_zero_instances_keeps_previous_behavior(self):
        """인스턴스가 0개면 종전 동작 그대로 — 프론트가 길이로 숨긴다."""
        got = self._get([])
        assert got == {"state": "closed", "note": "쪽지"}
