"""WILD_SNIPER `POST /api/sniper/{id}/stop` 이 못 해낸 정지·청산을 성공으로 말하지 않는다 (§178).

근거(2026-08-28 회차 실측 — 시작 쪽 `269154cb` 의 짝):
· `_close_position()` 은 거래소 시장가 매도 실패를 `except` 로 삼키고 포지션을
  `self.positions` 에 **되돌려 놓은 뒤 조용히 리턴**한다(`wild_sniper.py:516-527`).
  그래서 `_liquidate_all()` 은 예외를 던지지 않고, 라우트는 청산이 한 건도 안 됐어도
  `{"ok": true, "liquidated": true}` 를 냈다. 고객은 "보유 포지션을 시장가로 청산하고
  봇을 정지합니다" 확인창을 누른 뒤(`WildSniperPanel.tsx:124`) 초록 「WILD_SNIPER 정지」
  토스트를 보고 자리를 뜨는데, 포지션은 거래소에 그대로 열려 있다(실자금).
· 자기정지(halted)한 봇은 레지스트리에 남고 `bot.stop()` 은 `if not self._running: return`
  으로 아무것도 안 한다 — 포지션을 들고 있어도 그렇다.
· 레지스트리에 봇이 아예 없으면 `registry.stop()` 이 `False` 를 주는데 라우트는 그것을
  200 `{"ok": false}` 로 냈다. 화면 둘 다 `ok` 를 안 본다(PC `:129` · 폰 `sniper.tsx:98`).

라우트 함수를 직접 부른다. 인증·DB·거래소를 붙이지 않는 이유는 검증 대상이
**봇에게 결과를 되묻고 응답을 가르는 부분**뿐이기 때문이다.
"""
from __future__ import annotations

import asyncio

import pytest
from fastapi import HTTPException

from app.api.routes import sniper as sniper_routes


class _FakeInstance:
    id = 1
    api_key_enc = "enc-key"
    api_secret_enc = "enc-secret"
    asset_class = "crypto"


class _FakeBot:
    """`stop()` 뒤에 무엇이 남는지를 실제 엔진과 같은 방식으로 흉내낸다."""

    def __init__(self, running: bool, positions=None, halted_reason=None,
                 liquidate_fails: bool = False):
        self.is_running = running
        self.positions = dict.fromkeys(positions or [], object())
        self.halted_reason = halted_reason
        self._liquidate_fails = liquidate_fails
        self.stop_called = False

    async def stop(self, liquidate: bool = True):
        self.stop_called = True
        if not self.is_running:
            # 엔진과 같다 — 이미 멈춘 봇은 청산도 안 한다(`wild_sniper.py:216-217`).
            return
        self.is_running = False
        if liquidate and not self._liquidate_fails:
            self.positions.clear()


class _FakeRegistry:
    def __init__(self, bot):
        self._bot = bot

    def get(self, instance_id):
        return self._bot

    async def stop(self, instance_id, liquidate=True):
        if self._bot is None:
            return False
        await self._bot.stop(liquidate=liquidate)
        return True


@pytest.fixture
def patched(monkeypatch):
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda db, iid, user: _FakeInstance())
    return monkeypatch


def _call(patched, bot, liquidate=True):
    patched.setattr(sniper_routes, "sniper_registry", _FakeRegistry(bot))
    return asyncio.run(
        sniper_routes.stop_bot(1, liquidate=liquidate, current_user=object(), db=object())
    )


def test_liquidation_failure_is_not_reported_as_success(patched):
    """청산이 실패해 포지션이 남았으면 200/ok:true 가 아니라 502 + 남은 종목이 나간다."""
    bot = _FakeBot(running=True, positions=["BTC/USDT", "ETH/USDT"], liquidate_fails=True)

    with pytest.raises(HTTPException) as exc:
        _call(patched, bot)

    assert exc.value.status_code == 502
    assert "청산하지 못했습니다" in exc.value.detail
    # 어느 종목이 열려 있는지 말한다 — 고객이 거래소에서 찾을 수 있어야 한다.
    assert "BTC/USDT" in exc.value.detail and "ETH/USDT" in exc.value.detail
    assert bot.stop_called is True  # 정지 자체는 시도했다


def test_halted_bot_holding_positions_is_not_reported_as_liquidated(patched):
    """자기정지한 봇은 `stop()` 이 아무것도 안 한다 — 그 포지션을 청산했다고 말하지 않는다."""
    bot = _FakeBot(running=False, positions=["SOL/USDT"],
                   halted_reason="start_error: binance -2015")

    with pytest.raises(HTTPException) as exc:
        _call(patched, bot)

    assert exc.value.status_code == 502
    assert "SOL/USDT" in exc.value.detail
    # 사유를 지어내지 않고 봇이 남긴 것을 그대로 붙인다.
    assert "binance -2015" in exc.value.detail


def test_missing_bot_is_an_error_not_a_silent_stop(patched):
    """레지스트리에 봇이 없으면 200 `{"ok": false}` 가 아니라 404 다 — 화면이 `ok` 를 안 본다."""
    with pytest.raises(HTTPException) as exc:
        _call(patched, None)

    assert exc.value.status_code == 404
    assert "정지할 WILD_SNIPER 봇이 없습니다" in exc.value.detail


def test_successful_stop_reports_truthfully(patched):
    """실제로 정지·청산된 경우는 종전과 같이 성공이고 `liquidated` 가 참이다."""
    bot = _FakeBot(running=True, positions=["BTC/USDT"])

    body = _call(patched, bot)

    assert body["ok"] is True
    assert body["instance_id"] == 1
    assert body["liquidated"] is True
    assert body["already_stopped"] is False
    assert body["open_positions"] == []


def test_keep_positions_request_is_not_an_error(patched):
    """`liquidate=False` 는 고객이 포지션을 남기겠다고 고른 것이다 — 오류로 만들지 않는다."""
    bot = _FakeBot(running=True, positions=["BTC/USDT"])

    body = _call(patched, bot, liquidate=False)

    assert body["ok"] is True
    assert body["liquidated"] is False       # 요청값을 되돌려 주지 않는다
    assert body["open_positions"] == ["BTC/USDT"]


def test_already_stopped_bot_without_positions_is_not_an_error(patched):
    """이미 멈춰 있고 들고 있는 것도 없으면 잘못된 것이 없다 — 다만 청산했다고는 안 한다."""
    bot = _FakeBot(running=False, positions=[])

    body = _call(patched, bot)

    assert body["ok"] is True
    assert body["already_stopped"] is True
    assert body["liquidated"] is False
