"""WILD_SNIPER `POST /api/sniper/{id}/start` 가 못 뜬 봇을 성공으로 말하지 않는다 (§178).

근거(2026-08-28 회차 실측):
`WildSniperBot.start()` 는 거래소 연결 실패를 밖으로 던지지 않고
`_halted_reason = "start_error: …"` 로 삼킨 뒤 `_running = False` 로 끝난다
(`app/engine/wild_sniper.py:211-214`). 라우트가 그 값을 보지 않으면 200
`{"ok": true}` 가 나가고, 데스크톱은 그것만 보고 초록 「WILD_SNIPER 가동」
토스트를 띄운다(`WildSniperPanel.tsx:79-82`) — 봇은 한 종목도 스캔하지 않는다.

라우트 함수를 직접 부른다. 인증·DB·거래소를 붙이지 않는 이유는 검증 대상이
**`bot.is_running` 을 보고 응답을 가르는 한 줄**뿐이기 때문이다.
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


class _FakeQuery:
    def __init__(self, row):
        self._row = row

    def filter(self, *_args, **_kwargs):
        return self

    def first(self):
        return self._row


class _FakeDb:
    def __init__(self, row):
        self._row = row

    def query(self, *_args, **_kwargs):
        return _FakeQuery(self._row)


class _FakeBot:
    def __init__(self, running: bool, halted_reason=None):
        self.is_running = running
        self.halted_reason = halted_reason

    def snapshot(self):
        return {"running": self.is_running, "halted_reason": self.halted_reason}


@pytest.fixture
def patched(monkeypatch):
    """소유권 확인·설정 변환은 이 테스트의 대상이 아니라 고정한다."""
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda db, iid, user: _FakeInstance())
    monkeypatch.setattr(sniper_routes, "_model_to_config", lambda row, inst: object())
    return monkeypatch


def _call(db):
    return asyncio.run(sniper_routes.start_bot(1, current_user=object(), db=db))


def test_start_failure_is_not_reported_as_success(patched):
    """봇이 못 떴으면 200/ok:true 가 아니라 502 + 봇이 남긴 사유가 나간다."""
    bot = _FakeBot(running=False, halted_reason="start_error: binance {\"code\":-2015}")

    async def _fake_start(iid, config):
        return bot

    patched.setattr(sniper_routes.sniper_registry, "start", _fake_start)

    with pytest.raises(HTTPException) as exc:
        _call(_FakeDb(row=object()))

    assert exc.value.status_code == 502
    # ★2026-09-27 고침★ 사유를 **지어내지는** 않는다 — 다만 내부 토큰(`start_error:`)을
    #   그대로 고객 토스트에 싣지도 않는다. 거래소가 준 답은 그대로 남고 앞에
    #   한국어 두 문장이 선다(`wild_sniper.start_fail_detail` ·
    #   `tests/test_sniper_start_route_detail.py` 가 여섯 갈래를 못박는다).
    assert "start_error" not in exc.value.detail
    assert 'binance {"code":-2015}' in exc.value.detail
    assert "시작되지 못했습니다" in exc.value.detail


def test_start_failure_without_reason_still_fails(patched):
    """사유가 비어 있어도 성공으로 말하지 않는다 — 확인할 곳을 알려 준다."""
    async def _fake_start(iid, config):
        return _FakeBot(running=False, halted_reason=None)

    patched.setattr(sniper_routes.sniper_registry, "start", _fake_start)

    with pytest.raises(HTTPException) as exc:
        _call(_FakeDb(row=object()))

    assert exc.value.status_code == 502
    assert "API 키" in exc.value.detail


def test_start_success_unchanged(patched):
    """실제로 뜬 봇의 응답은 종전 그대로다 — 되던 것을 막지 않는다."""
    async def _fake_start(iid, config):
        return _FakeBot(running=True)

    patched.setattr(sniper_routes.sniper_registry, "start", _fake_start)

    body = _call(_FakeDb(row=object()))

    assert body["ok"] is True
    assert body["instance_id"] == 1
    assert body["snapshot"]["running"] is True
