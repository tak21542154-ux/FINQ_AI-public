"""시장 국면(market_regime) — 점수 합성·게이트 계약 고정.

★여기서 지키는 것★
  ① 지표가 살아 있는 만큼만 점수를 낸다 — 3축 미만이면 `available: False`,
     `score: None` 이다. 결측을 0 이나 추정치로 채우지 않는다(§178).
  ② 위험회피(restrict)는 **약한** BUY 만 WATCH 로 내린다. 강한 기술적 신호를
     국면 하나로 지우면 급락 뒤 반등 신호까지 사라진다.
  ③ 스냅샷이 없거나 낡으면 게이트는 아무것도 바꾸지 않는다 — 요기 경로는
     네트워크를 타지 않는다(peek).
"""
import pathlib
import sys
import time

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.ai import signal_scanner  # noqa: E402
from app.services import market_regime as mr  # noqa: E402

_BASE_TS = 1_700_000_000
_DAY = 86400


def _series(closes):
    return {
        "closes": [float(c) for c in closes],
        "timestamps": [_BASE_TS + _DAY * i for i in range(len(closes))],
        "currency": None,
    }


def _trend(n, start, step):
    return [start + step * i for i in range(n)]


def _risk_on_rows():
    return {
        # 20일 상승 추세
        "sp500": _series(_trend(30, 100.0, 0.5)),
        "kospi": _series(_trend(30, 2500.0, 12.0)),
        # VIX 는 1년 고점에서 내려와 분위가 낮다 → 위험선호
        "vix": _series(_trend(250, 40.0, -0.1)),
        "us10y": _series(_trend(30, 5.2, -0.01)),
        "dxy": _series(_trend(30, 108.0, -0.2)),
        "usdkrw": _series(_trend(30, 1400.0, -2.0)),
        "wti": _series(_trend(30, 100.0, -0.5)),
    }


def _risk_off_rows():
    return {
        "sp500": _series(_trend(30, 120.0, -0.8)),
        "kospi": _series(_trend(30, 2800.0, -20.0)),
        # VIX 는 1년 저점에서 올라와 분위가 높다 → 위험회피
        "vix": _series(_trend(250, 12.0, 0.1)),
        "us10y": _series(_trend(30, 4.5, 0.03)),
        "dxy": _series(_trend(30, 100.0, 0.3)),
        "usdkrw": _series(_trend(30, 1300.0, 4.0)),
        "wti": _series(_trend(30, 80.0, 1.0)),
    }


def test_risk_on_scores_above_neutral():
    payload = mr.compose_regime(_risk_on_rows())
    assert payload["available"] is True
    reg = payload["regime"]
    assert reg["axes_used"] == 6
    assert reg["score"] > 55
    assert reg["bias"] == "risk_on"
    assert reg["gate"] == "normal"


def test_risk_off_restricts():
    reg = mr.compose_regime(_risk_off_rows())["regime"]
    assert reg["axes_used"] == 6
    assert reg["score"] < 30
    assert reg["label"] == "위험회피"
    assert reg["gate"] == "restrict"


def test_insufficient_axes_has_no_fake_score():
    rows = {"vix": _series(_trend(30, 20.0, 0.1)), "sp500": _series(_trend(30, 100.0, 0.1))}
    payload = mr.compose_regime(rows)
    assert payload["available"] is False
    assert payload["regime"]["score"] is None
    assert payload["regime"]["label"] == "판정 불가"
    assert payload["regime"]["gate"] == "normal"
    assert any("최소 3개" in n for n in payload["notes"])


def test_missing_axis_is_not_zero_filled():
    rows = _risk_on_rows()
    rows.pop("wti")  # 유가 축 하나 결측
    reg = mr.compose_regime(rows)["regime"]
    assert reg["axes_used"] == 5
    assert all(c["key"] != "oil" for c in reg["components"])
    # 남은 가중치로 재정규화 — 점수는 여전히 0~100 이다.
    assert 0.0 <= reg["score"] <= 100.0


def test_short_series_indicator_is_omitted():
    rows = _risk_on_rows()
    rows["us10y"] = _series([5.1])  # 봉 2개 미만 → 그 지표만 빈다
    payload = mr.compose_regime(rows)
    assert all(r["key"] != "us10y" for r in payload["indicators"])
    assert payload["available"] is True


def _candidate(score):
    return {"code": "X", "name": "테스트", "asset": "stock",
            "action": "BUY", "score": score, "reason": "테스트"}


def test_restrict_downgrades_only_weak_buy(monkeypatch):
    monkeypatch.setattr(
        mr, "regime_gate",
        lambda *a, **k: {"score": 21.0, "label": "위험회피", "gate": "restrict",
                         "axes_used": 6, "age_sec": 1.0},
    )
    items = [_candidate(signal_scanner.BUY_SCORE + 0.01), _candidate(0.90)]
    mr_summary = signal_scanner._apply_regime_gate(items)

    assert mr_summary["gate"] == "restrict"
    assert items[0]["action"] == "WATCH"
    assert items[0]["base_action"] == "BUY"
    assert "위험회피" in items[0]["regime_note"]
    assert items[1]["action"] == "BUY"          # 강한 신호는 유지
    assert "regime_note" not in items[1]


def test_caution_does_not_change_action(monkeypatch):
    monkeypatch.setattr(
        mr, "regime_gate",
        lambda *a, **k: {"score": 40.0, "label": "완만한 위험회피", "gate": "caution",
                         "axes_used": 6, "age_sec": 1.0},
    )
    items = [_candidate(0.64)]
    signal_scanner._apply_regime_gate(items)
    assert items[0]["action"] == "BUY"
    assert "완만한 위험회피" in items[0]["regime_note"]


def test_no_snapshot_leaves_items_untouched(monkeypatch):
    monkeypatch.setattr(mr, "_CACHE", None)
    items = [_candidate(0.63)]
    assert signal_scanner._apply_regime_gate(items) is None
    assert items[0]["action"] == "BUY"
    assert "regime_note" not in items[0]


def test_peek_rejects_stale_snapshot():
    saved_cache, saved_at = mr._CACHE, mr._CACHE_AT
    try:
        mr._CACHE = {"available": True, "regime": {"score": 60.0, "label": "완만한 위험선호",
                                                   "gate": "normal", "axes_used": 6}}
        mr._CACHE_AT = time.time() - 10_000
        assert mr.peek_regime() is None            # 낡음
        assert mr.peek_regime(max_age_sec=20_000) is not None
    finally:
        mr._CACHE, mr._CACHE_AT = saved_cache, saved_at


def test_gate_threshold_requires_five_axes():
    # 축이 4개뿐이면 점수가 낮아도 강한 게이트를 걸지 않는다(과신 방지).
    assert mr._gate(10.0, 4) == "caution"
    assert mr._gate(10.0, 5) == "restrict"
