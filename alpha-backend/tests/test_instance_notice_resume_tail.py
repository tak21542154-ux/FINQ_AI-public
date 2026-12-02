# -*- coding: utf-8 -*-
"""안내의 **마지막 한 문장**이 「'시작' 을 다시 눌러 주세요」 라고 말해도 되는가.

★고객이 겪던 일(2026-09-10 실측 · BACKLOG ㋐-2ᵃ²¹)★
어댑터가 백엔드에 아예 없는 증권사/거래소(대신·NH·삼성·미래에셋 · IBKR·Schwab·TD ·
유안타·KB·NXT)로 만들어 둔 계좌는 `start_instance` 가 **먼저 거절한다**
(`rt.broker is None and not rt.is_mock`). 그런데 고객이 읽는 두 안내는 끝에서 늘
「'시작' 을 다시 눌러 주세요」 · 「API 키…를 확인한 뒤 '시작' 을 다시 눌러 주세요」
로 닫고 있었다 — 몇 번을 눌러도 같은 실패로 돌아오는 계좌에 대고서다.
특히 `start_failure_notice` 는 **한 문장 안에서 스스로를 뒤집었다**: 사유 칸에는
이미 「기다려도 주문이 나가지 않습니다 — 연동된 계좌로 다시 등록해 주세요」가
실려 나가는데 바로 다음 문장이 「키를 확인한 뒤 '시작' 을 다시 눌러 주세요」였다.

여기서 못박는 것 넷:
  ① 어댑터가 없는 계좌에는 재시도를 권하지 않는다(두 안내 모두).
  ② 대신 `NO_ADAPTER_NOTE` 한 벌을 그대로 말한다(문장을 베끼지 않는다).
  ③ 사유 칸이 이미 그 말을 했으면 **두 번 말하지 않는다**.
  ④ 어댑터가 있거나 «모르는» 계좌의 문장은 **한 글자도 바뀌지 않는다**(§178).
"""
from datetime import datetime

import pytest

from app.services.instance_admin_view import NO_ADAPTER_NOTE
from app.services.instance_manager import (
    KST,
    START_FAIL_AT_KEY,
    START_FAIL_AUTO_KEY,
    START_FAIL_REASON_KEY,
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_PAUSED_KEY,
    start_failure_notice,
    system_stop_notice,
)

# 재시도를 권하는 말머리. `system_stop_notice` 는 예약매매 건수에 따라 뒷말이
# 갈리므로(「다시 눌러 주세요」 / 「누르고 전략도 다시 켜 주세요」) **세 갈래에
# 공통인 머리**로 잡는다 — 한 갈래만 재는 테스트는 나머지 둘을 통과시켜 버린다.
RESUME = "이어가려면"
RETRY = "'시작' 을 다시 눌러 주세요"
KEY_CHECK = "API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인한 뒤"

# 어댑터가 «아예 없는» 자리 — 사유는 셋으로 갈리지만 고객이 할 일은 같다.
#   US_STOCK_NO_ADAPTER(어댑터 파일 0건) · STOCK_NO_ENDPOINT(닿을 주소 없음) ·
#   표에 아예 없는 별칭(asset_class_for → unknown)
NO_ADAPTER_CASES = [
    ("ibkr", "us_stock"),
    ("schwab", "us_stock"),
    ("tdameritrade", "us_stock"),
    ("daishin", "stock"),
    ("nh", "stock"),
    ("samsung", "stock"),
    ("miraeasset", "stock"),
    ("yuanta", "stock"),
]

# 어댑터가 있는 자리 — 여기 문장은 종전 그대로여야 한다.
ALIVE_CASES = [
    ("kiwoom", "stock"),
    ("kis", "stock"),
    ("alpaca", "us_stock"),
    ("binance", "futures"),
    ("upbit", "crypto"),
]


class _Inst:
    """`config` JSON 한 벌만 들고 있는 최소 인스턴스(라우터·DB 없이 문장만 본다)."""

    def __init__(self, status="stopped", broker_type=None, asset_class=None, config=None):
        self.id = 1
        self.status = status
        if broker_type is not None:
            self.broker_type = broker_type
        if asset_class is not None:
            self.asset_class = asset_class
        self.config = config


def _now():
    return datetime.now(KST).isoformat()


def _system_stopped(broker_type=None, asset_class=None, paused=None):
    cfg = {SYSTEM_STOP_AT_KEY: _now(), SYSTEM_STOP_FROM_KEY: "running"}
    if paused is not None:
        cfg[SYSTEM_STOP_PAUSED_KEY] = paused
    return _Inst(broker_type=broker_type, asset_class=asset_class, config=cfg)


def _start_failed(broker_type=None, asset_class=None, reason="", auto=False):
    return _Inst(
        broker_type=broker_type,
        asset_class=asset_class,
        config={
            START_FAIL_AT_KEY: _now(),
            START_FAIL_REASON_KEY: reason,
            START_FAIL_AUTO_KEY: auto,
        },
    )


# ── ① · ② 어댑터가 없으면 재시도를 권하지 않고 사실을 말한다 ──────────────────

class TestNoAdapterNeverSaysRetry:
    @pytest.mark.parametrize("bt,ac", NO_ADAPTER_CASES)
    @pytest.mark.parametrize("paused", [None, 0, 3])
    def test_system_stop_notice_drops_retry(self, bt, ac, paused):
        msg = system_stop_notice(_system_stopped(bt, ac, paused=paused))
        assert msg, "표시가 있으면 안내는 나와야 한다"
        assert RESUME not in msg, f"{bt}/{ac}: 영영 안 되는 계좌에 재시도를 권했다"
        assert "'시작'" not in msg, f"{bt}/{ac}: 눌러도 안 되는 버튼을 가리켰다"
        assert NO_ADAPTER_NOTE in msg

    @pytest.mark.parametrize("bt,ac", NO_ADAPTER_CASES)
    def test_start_failure_notice_drops_key_check(self, bt, ac):
        msg = start_failure_notice(_start_failed(bt, ac, reason=""))
        assert msg
        assert RETRY not in msg, f"{bt}/{ac}: 영영 안 되는 계좌에 재시도를 권했다"
        assert KEY_CHECK not in msg, f"{bt}/{ac}: 넣어도 안 되는 키를 확인하라 했다"
        assert NO_ADAPTER_NOTE in msg

    @pytest.mark.parametrize("bt,ac", NO_ADAPTER_CASES)
    def test_system_stop_notice_keeps_what_it_knew(self, bt, ac):
        """말을 **바꾸는 것은 마지막 문장 하나뿐**이다 — 앞의 사실은 그대로 남는다."""
        msg = system_stop_notice(_system_stopped(bt, ac, paused=3))
        assert "고객님이 멈춘 것이 아닙니다" in msg
        assert "예약매매 전략 3건도 함께 일시정지했습니다" in msg
        assert "체결 내역을 확인해 주세요" in msg


# ── ③ 사유 칸이 이미 말했으면 두 번 말하지 않는다 ──────────────────────────

class TestNoDoubleTalk:
    @pytest.mark.parametrize("bt,ac", NO_ADAPTER_CASES)
    def test_reason_already_carries_the_note(self, bt, ac):
        """`start_instance` 는 사유로 `NO_ADAPTER_NOTE` 를 그대로 넣는다 — 그 회다."""
        msg = start_failure_notice(_start_failed(bt, ac, reason=NO_ADAPTER_NOTE))
        assert msg.count(NO_ADAPTER_NOTE) == 1, "같은 말을 두 번 했다"
        assert RETRY not in msg
        assert KEY_CHECK not in msg

    def test_start_gate_reason_is_the_same_one_vintage(self):
        """게이트가 넣는 사유와 이 안내가 보는 판정이 **같은 한 벌**인지 확인한다."""
        import inspect

        from app.services.instance_manager import InstanceManager

        src = inspect.getsource(InstanceManager.start_instance)
        assert "no_adapter_note" in src


# ── ④ 어댑터가 있는·모르는 계좌의 문장은 한 글자도 안 바뀐다 ────────────────

class TestAliveAndUnknownUnchanged:
    @pytest.mark.parametrize("bt,ac", ALIVE_CASES)
    @pytest.mark.parametrize("paused", [None, 0, 3])
    def test_alive_broker_still_says_retry(self, bt, ac, paused):
        msg = system_stop_notice(_system_stopped(bt, ac, paused=paused))
        assert RESUME in msg
        assert NO_ADAPTER_NOTE not in msg

    @pytest.mark.parametrize("bt,ac", ALIVE_CASES)
    def test_alive_broker_still_says_key_check(self, bt, ac):
        msg = start_failure_notice(_start_failed(bt, ac, reason="인증 실패"))
        assert KEY_CHECK in msg
        assert NO_ADAPTER_NOTE not in msg

    @pytest.mark.parametrize("paused", [None, 0, 3])
    def test_unknown_broker_keeps_old_sentence(self, paused):
        """★모르면 갈라 말하지 않는다(§178)★ `broker_type` 이 없으면 종전 그대로다."""
        msg = system_stop_notice(_system_stopped(None, None, paused=paused))
        assert RESUME in msg
        assert NO_ADAPTER_NOTE not in msg

    @pytest.mark.parametrize("bt", ["", "   ", None])
    def test_blank_broker_keeps_old_sentence(self, bt):
        msg = start_failure_notice(_start_failed(bt, "stock", reason="인증 실패"))
        assert KEY_CHECK in msg
        assert NO_ADAPTER_NOTE not in msg

    def test_account_locked_branch_untouched(self):
        """계정 잠금 갈래는 애초에 재시도를 권하지 않는다 — 그 문장은 안 건드렸다."""
        from app.services.instance_manager import (
            SYSTEM_STOP_REASON_KEY,
            SYSTEM_STOP_ACCOUNT_LOCKED,
        )

        inst = _system_stopped("ibkr", "us_stock")
        cfg = dict(inst.config)
        cfg[SYSTEM_STOP_REASON_KEY] = SYSTEM_STOP_ACCOUNT_LOCKED
        inst.config = cfg
        msg = system_stop_notice(inst)
        assert "라이선스가 만료되었거나 계정이 정지되어" in msg
        assert NO_ADAPTER_NOTE not in msg


# ── 판정이 터져도 안내는 나온다(§178 — 덜 친절해질 뿐이다) ──────────────────

def test_notice_survives_broken_judgement(monkeypatch):
    import app.services.instance_admin_view as view

    def boom(*_a, **_k):
        raise RuntimeError("판정 불가")

    monkeypatch.setattr(view, "adapter_missing", boom)
    msg = system_stop_notice(_system_stopped("ibkr", "us_stock", paused=0))
    assert "고객님이 멈춘 것이 아닙니다" in msg
    assert RETRY in msg  # 판정을 못 했으니 종전 문장이다
    assert NO_ADAPTER_NOTE not in msg
