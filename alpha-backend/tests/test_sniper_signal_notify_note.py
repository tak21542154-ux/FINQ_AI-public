"""「🔔 신호 포착」 알림 본문이 «왜 이 코인인가» 를 고객의 말로 적는다.

★무엇이 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ `_try_entry` 의 본문은
`f"설정한 조건을 통과했습니다 (24h {change_pct:+.2f}%, {reason})"` 였고, 그 `{reason}`
자리에 닿는 값은 **`"passed"` 한 낱말뿐**이었다 — `_evaluate_filters` 의 성공 갈래가
그 낱말만 돌려주고 실패 갈래는 그 앞에서 `return` 하기 때문이다. 그래서 돈을 낸
고객의 폰 푸시·앱 알림함·텔레그램에는 「… (24h +3.21%, passed)」 가 떴다 ::
 · 바로 앞 문장이 이미 「통과했습니다」라고 말하므로 **같은 말을 영어로 한 번 더** 한 꼴이고,
 · 정작 «어떤 수 때문에 이 코인이 걸렸는가» 는 한 글자도 말하지 않았다.

이 시험이 재는 것 ::
⑴ `_signal_pass_note` 가 **잰 값만** 한국어로 적는가.
⑵ 안 잰 값(1시간 캔들 조회가 터진 회)은 **안 적는가** — 지어내지 않는다(§178).
⑶ 엔진을 **실제로 돌려**(`_try_entry`) 본문에 `passed` 가 없고 잰 수가 서는가
   — 문자열 grep 이 아니다.
⑷ 1시간 캔들이 터진 회에 괄호가 「(24h +3.21%)」 하나로 끝나는가
   — 「, 」 만 남은 줄을 안 내보낸다.
⑸ CSV 기록은 **종전 그대로 `passed`** 인가 — 집계·조회가 안 갈린다.
"""

from __future__ import annotations

import asyncio

import pytest

from app.engine.wild_sniper import (
    SniperConfig,
    WildSniperBot,
    _LEGAL_NO_ORDER_LINE,
    _LEGAL_SCHEDULED_LINE,
    _signal_pass_note,
)


# ── ⑴⑵ 순수 함수 ────────────────────────────────────────────────────────────

def test_note_is_korean_and_carries_measured_numbers():
    """⑴ 잰 값 둘이 다 있으면 둘 다 한국어로 적는다."""
    note = _signal_pass_note(1.84, 42.35)
    assert note == "최근 6시간 거래량이 24시간 평균의 1.8배 · RSI 42.4"
    assert "passed" not in note


def test_note_omits_what_was_not_measured():
    """⑵ 안 잰 것은 안 적는다(§178) — 둘 다 없으면 빈 문자열이다."""
    assert _signal_pass_note(None, 42.35) == "RSI 42.4"
    assert _signal_pass_note(1.84, None) == "최근 6시간 거래량이 24시간 평균의 1.8배"
    assert _signal_pass_note(None, None) == ""


# ── ⑶⑷⑸ 엔진을 실제로 돌린다 ───────────────────────────────────────────────

_TICKER = {"percentage": 3.21, "bid": 100.0, "ask": 102.0, "last": 101.0}


def _rising_ohlcv() -> list:
    """RSI 가 [35, 70] 안에 들고 최근 6시간 거래량이 평균의 1.5배를 넘는 24개 캔들."""
    candles = []
    close = 100.0
    for i in range(24):
        # 오르내림을 섞어 RSI 를 가운데로 둔다.
        close += 1.0 if i % 2 == 0 else -0.6
        vol = 300.0 if i >= 18 else 100.0
        candles.append([i, close, close, close, close, vol])
    return candles


class _FakeExchange:
    """필터가 쓰는 세 호출만 답한다. 네트워크를 타지 않는다."""

    def __init__(self, ohlcv_raises: bool = False):
        self._ohlcv_raises = ohlcv_raises

    def fetch_ticker(self, symbol):
        return dict(_TICKER)

    def fetch_ohlcv(self, symbol, timeframe="1h", limit=24):
        if self._ohlcv_raises:
            raise RuntimeError("binance 1h candles unavailable")
        return _rising_ohlcv()

    def fetch_balance(self):
        return {"free": {"USDT": 1000.0}}


def _run_entry(tmp_path, monkeypatch, *, ohlcv_raises: bool):
    """`_try_entry` 를 실제로 돌리고 본문과 CSV 를 붙잡는다."""
    cfg = SniperConfig(
        api_key="k", api_secret="s", is_testnet=True,
        csv_log_path=str(tmp_path / "sniper.csv"),
    )
    bot = WildSniperBot(instance_id=7778, config=cfg)
    bot.exchange = _FakeExchange(ohlcv_raises=ohlcv_raises)
    bodies: list = []

    async def _fake_notify(title, body, category=None):
        bodies.append(body)

    monkeypatch.setattr(bot, "_notify", _fake_notify)
    asyncio.run(bot._try_entry("BTC/USDT"))
    csv_text = (tmp_path / "sniper.csv").read_text(encoding="utf-8")
    return bodies, csv_text


def test_signal_body_says_the_measured_numbers(tmp_path, monkeypatch):
    """⑶ 엔진을 실제로 돌려 본문을 잰다 — `passed` 는 없고 잰 수가 선다."""
    bodies, _ = _run_entry(tmp_path, monkeypatch, ohlcv_raises=False)
    assert len(bodies) == 1, bodies
    body = bodies[0]
    assert "passed" not in body
    assert body.startswith("설정한 조건을 통과했습니다 (24h +3.21% · ")
    assert "최근 6시간 거래량이 24시간 평균의 " in body
    assert "RSI " in body
    # ★컴플라이언스 두 줄은 아침 리포트와 «같은 한 벌» 이다★
    #  (2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ) 여태 이 자리는 같은 글자를 **날글자로 한 벌**
    #  더 들고 있어서, 한쪽만 고치면 같은 고객이 같은 사실을 두 말로 읽었다.
    assert f"{_LEGAL_NO_ORDER_LINE}\n{_LEGAL_SCHEDULED_LINE}" in body
    #  맺는 말은 그대로고, «어디» 가 폰에서도 찾아갈 수 있는 자리로 바뀌었다.
    assert body.endswith("에서 회원님이 직접 등록해야 실행됩니다.")
    assert "[예약 매매] 메뉴" not in body
    assert "폰 앱은 「시스템」 탭 안" in body


def test_body_has_no_dangling_comma_when_nothing_measured(tmp_path, monkeypatch):
    """⑷ 1시간 캔들이 터진 회는 괄호가 24h 변동 하나로 끝난다(§178)."""
    bodies, _ = _run_entry(tmp_path, monkeypatch, ohlcv_raises=True)
    assert len(bodies) == 1, bodies
    body = bodies[0]
    assert body.startswith("설정한 조건을 통과했습니다 (24h +3.21%)\n")
    assert "passed" not in body
    assert " · )" not in body


@pytest.mark.parametrize("ohlcv_raises", [False, True])
def test_csv_record_is_unchanged(tmp_path, monkeypatch, ohlcv_raises):
    """⑸ CSV 는 종전 그대로 `passed` — 기록은 한 글자도 안 바꿨다."""
    _, csv_text = _run_entry(tmp_path, monkeypatch, ohlcv_raises=ohlcv_raises)
    assert "recommend" in csv_text
    assert "passed" in csv_text
    assert "RSI" not in csv_text
    assert "최근 6시간 거래량" not in csv_text
