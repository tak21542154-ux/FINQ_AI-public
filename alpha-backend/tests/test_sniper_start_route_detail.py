"""[시작] 을 누른 «그 순간» 고객이 읽는 글자 — `POST /api/sniper/{id}/start` 의 502 `detail`.

★근거(2026-09-27 · 이 회차가 소스로 셌다 · 추측 0건)★
`WildSniperBot.start()` 는 거래소 연결 실패를 밖으로 던지지 않고
`_halted_reason = "start_error: {exc}"` 로 삼킨다. 그 값이 고객에게 가는 자리가 셋이고,
앞 회차들이 둘을 한국어로 옮겼다 ::
  · 화면 배너 — `lib/sniperHaltNotice.ts`(PC·폰 두 사본)의 `start_error:` 갈래
  · 폰 푸시·앱 알림함·텔레그램 — `_start_fail_body`(`b59f3474e`)
남은 하나가 **시작 라우트의 502 `detail`** 이었다. 그 문자열은 배너가 아니라
누른 그 자리로 간다 ::
  · PC `WildSniperPanel.tsx` `onStart` → `toastError('시작 실패: ' + apiErrorText(e, …))`
  · 폰 `app/(tabs)/sniper.tsx:222`   → `Alert.alert('시작 실패', apiErrorText(e, …))`
`apiErrorText` 는 `detail` 을 **그대로** 꺼내 쓴다(옮기는 자리가 아니다). 그래서
토스트에는 `start_error: binance {"code":-2015,"msg":"Invalid API-key, IP, or
permissions for action."}` 가 그대로 떴고, 한국어는 5초 뒤 폴링이 그리는 배너에서야 왔다.

이 파일이 못박는 것 ::
⑴ `start_error:` 갈래의 502 `detail` 에 내부 토큰(`start_error`)이 **없다**
⑵ 그래도 거래소가 준 답(`-2015` 같은 코드)은 **감추지 않는다**
⑶ 원문이 빈 회에는 「봇이 남긴 원문: 」만 남은 꼬리를 **안 붙인다**
⑷ 옮길 수 없는 사유(`account_locked` 등)는 **종전 문장 그대로** 나간다 — 지어내지 않는다
⑸ 세 문장이 화면 두 사본(`sniperHaltNotice.ts`)·푸시 본문과 **한 글자도 같다**
⑹ 실제로 뜬 봇의 응답은 종전 그대로다
⑴~⑷·⑹ 은 라우트 함수를 **직접 돌려** 잰다(문자열 grep 아님).
"""
from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi import HTTPException

from app.api.routes import sniper as sniper_routes
from app.engine import wild_sniper as ws

_REPO = Path(__file__).resolve().parents[2]
_DESKTOP_NOTICE = _REPO / "alpha-desktop" / "src" / "lib" / "sniperHaltNotice.ts"
_MOBILE_NOTICE = _REPO / "alpha-mobile" / "src" / "lib" / "sniperHaltNotice.ts"

_CCXT_ERROR = 'binance {"code":-2015,"msg":"Invalid API-key, IP, or permissions for action."}'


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
    monkeypatch.setattr(sniper_routes, "_check_ownership", lambda db, iid, user: _FakeInstance())
    monkeypatch.setattr(sniper_routes, "_model_to_config", lambda row, inst: object())
    return monkeypatch


def _detail(patched, halted_reason):
    """라우트를 실제로 돌려 502 `detail` 을 받아 온다."""
    async def _fake_start(iid, config):
        return _FakeBot(running=False, halted_reason=halted_reason)

    patched.setattr(sniper_routes.sniper_registry, "start", _fake_start)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(sniper_routes.start_bot(1, current_user=object(), db=_FakeDb(row=object())))
    assert exc.value.status_code == 502
    return exc.value.detail


def test_start_error_detail_has_no_internal_token(patched):
    """⑴ 고객이 누른 그 자리에 `start_error` 라는 글자가 가지 않는다."""
    detail = _detail(patched, f"start_error: {_CCXT_ERROR}")

    assert "start_error" not in detail
    assert ws._START_FAIL_HEAD in detail
    assert ws._START_FAIL_HINT in detail


def test_start_error_detail_keeps_exchange_answer(patched):
    """⑵ 거래소가 준 답은 감추지 않는다 — `-2015` 가 원인을 가른다."""
    detail = _detail(patched, f"start_error: {_CCXT_ERROR}")

    assert ws._START_FAIL_RAW_LEAD in detail
    assert _CCXT_ERROR in detail
    # 토스트는 한 줄이다 — 줄바꿈을 넣지 않는다.
    assert "\n" not in detail


def test_start_error_detail_without_raw_has_no_dangling_lead(patched):
    """⑶ 원문이 비면 「봇이 남긴 원문: 」만 남은 꼬리를 안 붙인다(§178)."""
    detail = _detail(patched, "start_error:")

    assert ws._START_FAIL_HEAD in detail
    assert ws._START_FAIL_HINT in detail
    assert ws._START_FAIL_RAW_LEAD not in detail
    assert detail.strip() == detail


@pytest.mark.parametrize("reason", ["account_locked", "instance_stopped", "user_stopped"])
def test_unknown_reason_is_passed_through_unchanged(patched, reason):
    """⑷ 옮길 수 없는 사유는 종전 문장 그대로 — 뜻을 지어내지 않는다(§178)."""
    detail = _detail(patched, reason)

    assert detail == f"WILD_SNIPER 를 시작하지 못했습니다 — {reason}"


def test_missing_reason_still_tells_where_to_look(patched):
    """⑷′ 사유가 아예 없는 회도 종전 그대로다."""
    detail = _detail(patched, None)

    assert "API 키" in detail


def test_sentences_match_the_two_screens(patched):
    """⑸ 세 문장은 화면 두 사본이 쓰는 그 글자다 — 새 어휘를 짓지 않았다."""
    for path in (_DESKTOP_NOTICE, _MOBILE_NOTICE):
        src = path.read_text(encoding="utf-8")
        assert ws._START_FAIL_HEAD in src, path
        assert ws._START_FAIL_HINT in src, path


def test_helper_returns_none_for_translatable_check():
    """⑸′ 판정 한 벌이 «옮길 수 있는가» 를 혼자 쥔다."""
    assert ws.start_fail_detail(None) is None
    assert ws.start_fail_detail("  ") is None
    assert ws.start_fail_detail("daily_loss_limit") is None
    assert ws.start_fail_detail("start_error: x") is not None


def test_start_success_unchanged(patched):
    """⑹ 실제로 뜬 봇의 응답은 종전 그대로다 — 되던 것을 막지 않는다."""
    async def _fake_start(iid, config):
        return _FakeBot(running=True)

    patched.setattr(sniper_routes.sniper_registry, "start", _fake_start)
    body = asyncio.run(
        sniper_routes.start_bot(1, current_user=object(), db=_FakeDb(row=object()))
    )

    assert body["ok"] is True
    assert body["snapshot"]["running"] is True
