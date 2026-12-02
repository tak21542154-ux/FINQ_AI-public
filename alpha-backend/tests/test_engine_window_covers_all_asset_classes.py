# -*- coding: utf-8 -*-
"""장 마감 고지가 «계좌 종류» 를 가리지 않는다 (2026-09-17 · BACKLOG P00 ①-1ᵈ).

★고객이 겪던 일★ 저녁·주말에 인스턴스 목록에 서 있는 고지는 이렇게 시작했다 —
「오늘 장이 마감되어 … 매매 엔진은 평일 09:05~15:20(KST)에만 돕니다」. 업비트 계좌만
쓰는 고객에게 이 문장은 **KRX 이야기**로 읽힌다(「코인 거래소는 24시간인데 나랑은
상관없겠지」). 그래서 그대로 [▶ 시작] 을 눌렀고, 그 한 번에 그 계좌의 예약매매
전략이 함께 일시정지됐다(자동 재개 없음). 미국 주식 계좌도 같다 — 미국장은 밤에
열리므로 「오늘 장이 마감되어」가 자기 이야기로 안 들린다.

그런데 사실은 계좌 종류를 가리지 않는다. 아래 `TestCoinInstanceReallyDies` 가
그것을 **짐작이 아니라 실제로 태워서** 잰다 — 업비트(코인) 인스턴스를 주말에 돌려
보면 KRX 시간표로 끝난다.

여기서 못질하는 것:
  ⑴ 누른 뒤·누르기 전 두 문장 **모두** 그 사실을 적는다(한 벌, 글자까지 같다).
  ⑵ 말하지 «않는» 자리는 한 글자도 안 바뀐다 — 장중·BEFORE_OPEN 은 그대로 침묵.
  ⑶ 코인 거래소가 «닫힌다» 고 말하지 않는다 — 닫히는 것은 이 앱의 엔진이다(§178).
  ⑷ 그 말의 근거인 동작(자산군을 안 보고 KRX 스케줄러로 끝난다)이 실제로 그렇다.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
from unittest.mock import patch

import pytest

from app.engine.scheduler import (
    TradingScheduler,
    market_closed_pre_start_note,
    market_closed_start_note,
)

# 2026-09-17 은 목요일 · 09-19 토요일.
_THU = (2026, 9, 17)
_SAT = (2026, 9, 19)


def _at(y, m, d, hh, mm=0):
    return datetime(y, m, d, hh, mm)


_AFTER_CLOSE = _at(*_THU, 23, 28)
_WEEKEND = _at(*_SAT, 11, 0)


class TestBothNotesSayIt:
    """누른 뒤·누르기 전 두 문장이 같은 사실을 같은 글자로 적는다."""

    @pytest.mark.parametrize("when", [_AFTER_CLOSE, _WEEKEND])
    @pytest.mark.parametrize(
        "note_of", [market_closed_pre_start_note, market_closed_start_note]
    )
    def test_says_it_is_the_same_for_every_account_type(self, note_of, when):
        note = note_of(when)["note"]
        assert "계좌 종류와 상관없이" in note
        assert "코인 거래소" in note
        assert "미국 주식" in note

    @pytest.mark.parametrize("when", [_AFTER_CLOSE, _WEEKEND])
    def test_the_sentence_is_one_copy_not_two(self, when):
        """두 벌로 적으면 한쪽만 낡는다 — 글자까지 같은 한 문장이어야 한다."""
        pre = market_closed_pre_start_note(when)["note"]
        post = market_closed_start_note(when)["note"]
        sentence = (
            "이 시간표는 계좌 종류와 상관없이 같습니다 — 코인 거래소는 24시간 열려 있고 "
            "미국 주식은 밤에 열리지만, 그 계좌로 만든 인스턴스도 같은 시간에만 돕니다."
        )
        assert sentence in pre
        assert sentence in post

    def test_head_and_hours_are_still_shared(self):
        """머리말·시간표는 종전 그대로다 — 새 문장이 그 앞을 밀어내면 안 된다."""
        pre = market_closed_pre_start_note(_AFTER_CLOSE)["note"]
        post = market_closed_start_note(_AFTER_CLOSE)["note"]
        head = "오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다 — 매매 엔진은"
        assert pre.startswith(head)
        assert post.startswith(head)
        assert TradingScheduler.MARKET_OPEN.strftime("%H:%M") in pre
        assert TradingScheduler.MARKET_CLOSE.strftime("%H:%M") in pre

    def test_the_tail_still_comes_last(self):
        """고객이 다음에 할 일(「다음 장 시작 뒤에」)이 문장 끝에 남아야 한다."""
        for note_of in (market_closed_pre_start_note, market_closed_start_note):
            note = note_of(_AFTER_CLOSE)["note"]
            assert note.rstrip().endswith("다시 눌러 주세요.") or note.rstrip().endswith(
                "눌러 주세요."
            )
            assert note.index("계좌 종류와 상관없이") < note.index("예약매매")


class TestItDoesNotOverclaim:
    """§178 — 없는 사실을 만들지 않는다."""

    @pytest.mark.parametrize("when", [_AFTER_CLOSE, _WEEKEND])
    def test_does_not_say_the_crypto_exchange_is_closed(self, when):
        """닫히는 것은 이 앱의 엔진이지 거래소가 아니다."""
        note = market_closed_pre_start_note(when)["note"]
        assert "거래소가 마감" not in note
        assert "거래소는 24시간 열려 있고" in note

    @pytest.mark.parametrize("when", [_AFTER_CLOSE, _WEEKEND])
    def test_does_not_say_restart(self, when):
        note = market_closed_pre_start_note(when)["note"]
        assert "재시작" not in note


class TestSilenceIsUnchanged:
    """말하지 «않는» 자리는 이 변경으로 한 글자도 바뀌지 않는다."""

    @pytest.mark.parametrize(
        "when",
        [
            _at(*_THU, 8, 0),    # BEFORE_OPEN — 루프는 09:05 까지 기다린다
            _at(*_THU, 9, 4),
            _at(*_THU, 10, 0),   # 장중
            _at(*_THU, 15, 20),  # 마감 정각은 아직 TRADING
        ],
    )
    def test_still_says_nothing(self, when):
        assert market_closed_pre_start_note(when) is None
        assert market_closed_start_note(when) is None


class TestAssetClassExemptsCryptoFromTheWarning:
    """★2026-11-05 · 토니 승인★ `asset_class` 가 crypto/spot/futures 면 이 경고
    자체가 애초에 서지 않는다 — 요일·시각이 장 마감이어도 `None` 이다.
    """

    @pytest.mark.parametrize("asset_class", ["crypto", "spot", "futures"])
    @pytest.mark.parametrize("when", [_AFTER_CLOSE, _WEEKEND])
    @pytest.mark.parametrize(
        "note_of", [market_closed_pre_start_note, market_closed_start_note]
    )
    def test_no_warning_for_24h_asset_classes(self, note_of, when, asset_class):
        assert note_of(when, asset_class=asset_class) is None

    def test_omitting_asset_class_keeps_the_stock_warning(self):
        """★회귀 방지★ asset_class 를 안 넘기면(=국내주식) 경고는 그대로 선다."""
        assert market_closed_pre_start_note(_AFTER_CLOSE) is not None
        assert market_closed_start_note(_AFTER_CLOSE) is not None

    @pytest.mark.parametrize("asset_class", ["stock", "us_stock", "kr_futures", "kr_options"])
    def test_out_of_scope_asset_classes_still_warn(self, asset_class):
        """★범위 밖★ us_stock·kr_futures·kr_options 는 오늘 승인 범위가 아니다 —
        추측으로 같이 고치지 않는다(종전 그대로 경고가 선다)."""
        assert market_closed_pre_start_note(_AFTER_CLOSE, asset_class=asset_class) is not None
        assert market_closed_start_note(_AFTER_CLOSE, asset_class=asset_class) is not None


class TestCoinInstanceReallyDies:
    """★새 문장의 근거를 짐작하지 않고 실제로 태워서 잰다★

    소스에 무슨 글자가 있는지가 아니라, **업비트 인스턴스를 주말에 돌리면 KRX
    시간표로 끝나는가** 를 잰다.

    ★2026-11-05 · 토니 승인으로 코인만 갈라졌다★ 이 클래스 이름이 말하는 전제는
    이제 코인(crypto/spot/futures)에는 거짓이다 — `TestCoinInstanceNoLongerDies`
    가 그 새 사실을 실제로 태워서 잰다. `us_stock` 은 오늘 승인 범위 밖이라
    **종전 그대로** 이 클래스에 남겨 둔다(회귀 방지).
    """

    def _run(self, broker_type: str, asset_class: str, when: datetime) -> str | None:
        from app.services.instance_manager import RuntimeInstance

        rt = RuntimeInstance(
            db_id=1,
            user_id=1,
            name="코인 인스턴스",
            broker_type=broker_type,
            account_no="",
            is_mock=True,
            api_key="",
            api_secret="",
            config={},
            asset_class=asset_class,
        )
        # 어댑터 연결은 이 시험의 관심사가 아니다 — 있다고 두고 루프만 돌린다.
        rt.broker = object()
        with patch("app.engine.scheduler._now_kst", return_value=when):
            asyncio.run(rt._run_loop())
        return rt.exit_reason

    def test_us_stock_instance_ends_the_same_way(self):
        """★범위 밖·건드리지 않는다★ 미국장이 열리는 밤 시간(22:30 KST 이후)에도
        그대로 끝난다(오늘 승인은 코인/해외코인뿐이다)."""
        assert self._run("hantu", "us_stock", _at(*_THU, 22, 40)) == (
            TradingScheduler.EXIT_MARKET_CLOSED
        )


class TestCoinInstanceNoLongerDies:
    """★2026-11-05 · 토니 승인★ 코인·해외코인(crypto/spot/futures)은 이제
    24시간 상시가동이라, 주말·장 마감 뒤에 돌려도 KRX 시간표로 스스로 끝나지
    않는다 — `RuntimeInstance._run_loop` → `StrategyEngine` → `TradingScheduler`
    실제 배선을 끝까지 태워서 잰다(짐작 0건).
    """

    @staticmethod
    def _run_briefly(broker_type: str, asset_class: str, when: datetime) -> str | None:
        from app.services.instance_manager import RuntimeInstance

        rt = RuntimeInstance(
            db_id=1,
            user_id=1,
            name="코인 인스턴스",
            broker_type=broker_type,
            account_no="",
            is_mock=True,
            api_key="",
            api_secret="",
            config={},
            asset_class=asset_class,
        )
        rt.broker = object()

        ticks = {"n": 0}

        async def fast_sleep(_secs):
            # 실제 1초씩 자지 않는다 — 몇 바퀴 돈 뒤 스케줄러를 직접 멈춘다.
            ticks["n"] += 1
            if ticks["n"] >= 3 and rt.engine is not None:
                rt.engine.scheduler.stop()

        async def _go():
            with patch("app.engine.scheduler._now_kst", return_value=when), \
                 patch("app.engine.scheduler.asyncio.sleep", new=fast_sleep):
                await asyncio.wait_for(rt._run_loop(), timeout=2.0)

        asyncio.run(_go())
        return rt.exit_reason

    @pytest.mark.parametrize("broker_type,asset_class", [
        ("upbit", "crypto"),
        ("binance", "spot"),
        ("binance", "futures"),
    ])
    def test_does_not_end_on_the_krx_timetable_on_weekend(self, broker_type, asset_class):
        reason = self._run_briefly(broker_type, asset_class, _WEEKEND)
        # 바깥에서 멈춘 것이라 사유가 없다 — KRX 시간표로 스스로 끝난 것이 아니다.
        assert reason is None

    @pytest.mark.parametrize("broker_type,asset_class", [
        ("upbit", "crypto"),
        ("binance", "spot"),
        ("binance", "futures"),
    ])
    def test_does_not_end_after_krx_close(self, broker_type, asset_class):
        reason = self._run_briefly(broker_type, asset_class, _AFTER_CLOSE)
        assert reason is None
