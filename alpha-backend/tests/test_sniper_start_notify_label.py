"""SNIPER 시작 실패 알림 본문이 **화면과 같은 말**을 한다.

★무엇이 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ `WildSniperBot.start()` 가
거래소 연결에 실패하면 예외를 밖으로 던지지 않고 `_halted_reason = "start_error: {exc}"`
로 삼킨다. 그 값이 고객에게 닿는 자리가 셋인데 **둘만 한국어였다** ::
 · PC 패널·폰 화면 — `lib/sniperHaltNotice.ts`(두 사본)의 `start_error:` 갈래가
   한국어 두 문장으로 옮기고, 거래소가 준 답만 「봇이 남긴 원문: …」으로 뒤에 붙인다.
 · 시작 라우트의 502 `detail` — 그 문자열을 그대로 싣고 화면이 옮긴다.
 · **폰 푸시·앱 알림함·텔레그램 본문** — `start()` 의 `_notify` 가 `str(exc)` 를
   **본문 전체로** 실었다. 봇을 켜다 키가 거절된 고객이 받은 것은
   「❌ WILD_SNIPER 시작 실패 / binance {"code":-2015,"msg":"Invalid API-key, …"}」
   뿐이었다 — 영어 한 줄이고, 무엇을 확인해야 하는지가 없다.

이 시험이 재는 것 ::
⑴ 두 문장이 **PC `sniperHaltNotice.ts` 의 글자와 한 글자도 같은가**(우리가 한국어를
   지어내지 않았음을 못박는다).
⑵ 폰 사본도 **같은 글자인가**(두 기기가 갈리지 않게 한다).
⑶ 「봇이 남긴 원문: 」 머리말이 **PC·폰 화면이 쓰는 그 글자인가**.
⑷ 실제로 `start()` 를 **돌려서** 알림 본문이 한국어로 나가는가(문자열 grep 아님).
⑸ 거래소가 준 답을 **감추지 않는가**(`-2015` 가 원인을 가른다).
⑹ 예외 문장이 빈 회에 「봇이 남긴 원문: 」만 남은 줄이 안 나가는가(§178).
⑺ **기록은 한 글자도 안 바뀌었는가** — `_halted_reason`·CSV 는 `start_error: {exc}`
   그대로여야 화면 두 사본의 갈래 판정과 집계가 안 갈린다.
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

from app.engine import wild_sniper
from app.engine.wild_sniper import (
    SniperConfig,
    WildSniperBot,
    _START_FAIL_HEAD,
    _START_FAIL_HINT,
    _START_FAIL_RAW_LEAD,
    _start_fail_body,
)

_ROOT = Path(__file__).resolve().parents[2]
_PC_NOTICE = _ROOT / "alpha-desktop" / "src" / "lib" / "sniperHaltNotice.ts"
_MO_NOTICE = _ROOT / "alpha-mobile" / "src" / "lib" / "sniperHaltNotice.ts"
_PC_PANEL = _ROOT / "alpha-desktop" / "src" / "components" / "trading" / "WildSniperPanel.tsx"
_MO_SCREEN = _ROOT / "alpha-mobile" / "app" / "(tabs)" / "sniper.tsx"


def _start_error_branch(path: Path) -> tuple[str, str]:
    """화면의 `start_error:` 갈래에서 `title`·`detail` 을 소스에서 그대로 읽는다."""
    src = path.read_text(encoding="utf-8")
    body = re.search(r"start_error:'\)\s*\)\s*\{(.*?)\n  \}", src, re.S)
    assert body, f"{path.name} 의 start_error 갈래를 못 찾았다 — 옮겼으면 이 시험을 먼저 고쳐라"
    title = re.search(r"title:\s*'([^']+)'", body.group(1))
    detail = re.search(r"detail:\s*'([^']+)'", body.group(1))
    assert title and detail, f"{path.name} 의 title/detail 을 못 찾았다"
    return title.group(1), detail.group(1)


def test_sentences_match_pc_screen():
    """⑴ 두 문장이 PC 화면 글자와 **한 글자도** 같다."""
    assert _start_error_branch(_PC_NOTICE) == (_START_FAIL_HEAD, _START_FAIL_HINT)


def test_sentences_match_mobile_screen():
    """⑵ 폰 사본도 같은 글자다."""
    assert _start_error_branch(_MO_NOTICE) == (_START_FAIL_HEAD, _START_FAIL_HINT)


def test_raw_lead_matches_both_screens():
    """⑶ 「봇이 남긴 원문: 」 머리말이 PC·폰 화면이 그리는 그 글자다."""
    for path in (_PC_PANEL, _MO_SCREEN):
        assert _START_FAIL_RAW_LEAD in path.read_text(encoding="utf-8"), path.name


def test_body_keeps_exchange_answer():
    """⑸ 거래소가 준 답을 감추지 않는다 — 한국어 뒤에 그대로 붙는다."""
    raw = 'binance {"code":-2015,"msg":"Invalid API-key, IP, or permissions for action."}'
    body = _start_fail_body(RuntimeError(raw))
    assert body.splitlines() == [
        _START_FAIL_HEAD,
        _START_FAIL_HINT,
        f"{_START_FAIL_RAW_LEAD}{raw}",
    ]


def test_body_omits_empty_raw_line():
    """⑹ 예외 문장이 비면 머리말째 안 적는다(§178)."""
    body = _start_fail_body(RuntimeError("   "))
    assert body.splitlines() == [_START_FAIL_HEAD, _START_FAIL_HINT]
    assert _START_FAIL_RAW_LEAD not in body


# ── 실제로 돌려서 잰다 ────────────────────────────────────────────────────────


def _config() -> SniperConfig:
    return SniperConfig(api_key="k", api_secret="s", is_testnet=True)


def _bot_that_fails_to_start(monkeypatch, exc: BaseException) -> tuple[WildSniperBot, list]:
    bot = WildSniperBot(instance_id=7, config=_config())
    sent: list = []

    def boom() -> None:
        raise exc

    async def fake_notify(title, body, category=None):
        sent.append((title, body, category))

    monkeypatch.setattr(bot, "_init_exchange", boom)
    monkeypatch.setattr(bot, "_notify", fake_notify)
    monkeypatch.setattr(bot, "_record_halt", lambda reason: None)
    monkeypatch.setattr(wild_sniper, "_spawn_bg", lambda *a, **k: None, raising=False)
    return bot, sent


def test_start_failure_notify_is_korean(monkeypatch):
    """⑷ `start()` 를 실제로 돌려 알림 본문이 한국어로 나가는지 본다."""
    raw = 'binance {"code":-2015,"msg":"Invalid API-key, IP, or permissions for action."}'
    bot, sent = _bot_that_fails_to_start(monkeypatch, RuntimeError(raw))

    asyncio.run(bot.start())

    assert len(sent) == 1, sent
    title, body, _cat = sent[0]
    # 제목은 한 글자도 안 바뀌었다.
    assert title == "❌ WILD_SNIPER 시작 실패"
    # 종전에는 이 본문이 `str(exc)` 한 줄이었다.
    assert body != raw
    assert body.startswith(_START_FAIL_HEAD)
    assert _START_FAIL_HINT in body
    assert raw in body
    assert not bot.is_running


def test_start_failure_record_is_unchanged(monkeypatch):
    """⑺ 기록(`_halted_reason`)은 종전 그대로 `start_error: {exc}` 다."""
    raw = "binance -2015"
    bot, _sent = _bot_that_fails_to_start(monkeypatch, RuntimeError(raw))

    asyncio.run(bot.start())

    assert bot.halted_reason == f"start_error: {raw}"
    # 화면 두 사본이 이 접두사로 갈래를 고른다.
    assert bot.halted_reason.startswith("start_error:")
