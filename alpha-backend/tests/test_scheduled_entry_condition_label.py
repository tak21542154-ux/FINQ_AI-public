"""진입 조건 이름표 — 고객이 읽는 두 자리가 내부 이름이 아닌지 잰다.

★무엇을 재는가★ 예약매매 엔진이 고객에게 적는 「진입 조건」 두 자리가 등록 화면·
전략 목록과 **같은 한국어**를 쓰는지 ::
  · 예약 매매 만료 알림(폰 푸시·앱 알림함·텔레그램) 본문
  · 전략 카드의 「진입 조건 대기 중」 줄(`_record_check`)

★화면 어휘와 같은지를 소스로 대조한다★ 지어낸 한글이 아니라 PC·폰
PC `src/lib/scheduledEntry.ts` · 폰 `src/api/client.ts` 의
`scheduledEntryLabel` 이 쓰는 그 글자여야 한다.
"""

from __future__ import annotations

import inspect
from pathlib import Path

from app.engine.scheduled_strategy_engine import (
    _entry_condition_label,
    _entry_num_text,
    _evaluate_one,
)

_REPO = Path(__file__).resolve().parents[2]


# ── 갈래별 말 ────────────────────────────────────────────────────────────────

def test_price_conditions_read_as_korean():
    assert _entry_condition_label("price_below", 50000.0) == "진입 ≤ 50,000"
    assert _entry_condition_label("price_above", 50000.0) == "진입 ≥ 50,000"


def test_indicator_conditions_read_as_korean():
    assert _entry_condition_label("macd_cross_up", 0) == "MACD 골든크로스"
    assert _entry_condition_label("bb_lower", 0) == "볼린저 하단 터치"
    assert _entry_condition_label("market", 0) == "즉시 진입"
    assert _entry_condition_label("finq_condition", 12) == "조건검색식 충족"


def test_rsi_threshold_is_the_one_the_engine_actually_uses():
    """엔진은 임계값이 비면 30 으로 잰다(`_entry_met_async`) — 그 수를 적는다."""
    assert _entry_condition_label("rsi_below", 25) == "RSI ≤ 25"
    assert _entry_condition_label("rsi_below", 0) == "RSI ≤ 30"
    assert _entry_condition_label("rsi_below", None) == "RSI ≤ 30"


def test_ma_cross_long_period_matches_the_engine_clamp():
    """5~120 밖이면 엔진은 20 으로 잰다 — 라벨도 같은 식을 쓴다."""
    assert _entry_condition_label("ma_cross_up", 20) == "MA5×20 골든크로스"
    assert _entry_condition_label("ma_cross_up", 0) == "MA5×20 골든크로스"
    assert _entry_condition_label("ma_cross_up", 999) == "MA5×20 골든크로스"
    assert _entry_condition_label("ma_cross_up", 60) == "MA5×60 골든크로스"


def test_unknown_condition_keeps_the_old_string_exactly():
    """지어내지 않는다(§178) — 모르는 조건은 종전 `type=value` 그대로다."""
    assert _entry_condition_label("some_new_entry", 7) == "some_new_entry=7"
    assert _entry_condition_label(None, 7) == "None=7"
    assert _entry_condition_label("", 7) == "=7"


# ── 수 적기 ──────────────────────────────────────────────────────────────────

def test_small_coin_price_is_not_crushed_to_zero():
    """`,.2f` 였다면 「0.00」 이었을 값이 그대로 선다."""
    assert _entry_num_text(0.00001234) == "0.00001234"
    assert _entry_condition_label("price_below", 0.00001234) == "진입 ≤ 0.00001234"


def test_trailing_zeros_are_dropped():
    assert _entry_num_text(50000.0) == "50,000"
    assert _entry_num_text(1234.5) == "1,234.5"
    assert _entry_num_text(0) == "0"
    assert _entry_num_text(None) == "0"


# ── 두 자리가 실제로 이 이름표를 쓰는가 ──────────────────────────────────────

def test_expiry_notice_uses_the_label_not_the_internal_name():
    src = inspect.getsource(_evaluate_one)
    assert "_entry_condition_label(s.entry_condition_type, s.entry_value)" in src
    assert "{s.entry_condition_type}={s.entry_value}" not in src


def test_waiting_note_uses_the_label_not_the_internal_name():
    src = inspect.getsource(_evaluate_one)
    assert (
        "_entry_condition_label(strategy.entry_condition_type, strategy.entry_value)"
        in src
    )
    assert "{strategy.entry_condition_type}={strategy.entry_value}" not in src


# ── 화면과 같은 말인가(PC·폰 소스를 읽어 대조한다) ───────────────────────────

def _screen_sources() -> list[str]:
    paths = [
        _REPO / "alpha-desktop" / "src" / "lib" / "scheduledEntry.ts",
        _REPO / "alpha-mobile" / "src" / "api" / "client.ts",
    ]
    for p in paths:
        assert p.exists(), f"화면 소스가 없다: {p}"
    return [p.read_text(encoding="utf-8") for p in paths]


def test_labels_are_the_words_the_screen_already_uses():
    sources = _screen_sources()
    assert sources, "화면 소스를 한 벌도 못 읽었다 — 대조 없이 통과시키지 않는다"
    for src in sources:
        for word in ("즉시 진입", "MACD 골든크로스", "볼린저 하단 터치", "조건검색식 충족"):
            assert word in src, f"화면에 없는 말을 지어냈다: {word}"
        assert "진입 ≤ " in src
        assert "진입 ≥ " in src
        assert "RSI ≤ " in src
        assert "골든크로스" in src
