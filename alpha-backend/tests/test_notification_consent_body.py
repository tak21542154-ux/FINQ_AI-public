"""알림함·내 기록 — BUY·SELL 밖 감사 기록의 사유가 **영문 원문**으로 서지 않는다.

★고객이 읽던 것(2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗⁿˡᵃᵇᵉˡ¹ ㈏ · 소스·실로그로 셌다 · 추측 0건)★
앞선 회차(`579e74b6c`)가 알림함 **제목**을 「FUTURES_STRATEGY_LIVE_CONSENT」 에서
「선물 실거래 사전동의」로 고쳤다. 그러나 **본문**은 그대로 서버가 적어 둔 값 원문이라
고객이 「BTC/USDT:USDT — CONSENT」 를 읽었고, 같은 감사 기록이 흐르는 「📜 내 기록」은
`price` 가 0 이라 보충줄이 **빈 칸**이었다 — 사유가 두 화면 어디에도 0글자였다.

★이 갈래의 `result` 우주는 ★값 하나★ 다★ `log_order_audit` 호출부는 둘이고 엔진 쪽이
적는 `action` 은 BUY·SELL 뿐이다 — 그러므로 else 갈래로 오는 것은
`api/routes/futures_strategy.py:116` 한 줄(`result="CONSENT"`)뿐이다.
실로그로도 셌다 :: `logs/audit/*.jsonl` 의 비-BUY/SELL 행 **27줄 전부**가 그 짝이다.

★이 파일이 지키는 경계★ ⑴ 표 밖의 값은 원문으로 되돌아간다(§178) ⑵ BUY·SELL 갈래는
한 글자도 안 움직인다 ⑶ 두 화면이 **같은 객체**를 쓴다 ⑷ 「시작했다」고 적지 않는다
(이 기록은 실전 어댑터 초기화 **전에** 남고, 초기화가 실패하면 503 으로 전략은 안 돈다).
"""
import json
from pathlib import Path

from app.api.routes.notifications import _audit_to_notification
from app.api.routes.notifications import _result_text as N_result_text
from app.services.audit_service import _RESULT_TEXT, _result_text

ROOT = Path(__file__).resolve().parents[1]
ROUTE = ROOT / "app" / "api" / "routes" / "futures_strategy.py"


def _rec(**kw) -> dict:
    base = {
        "action": "FUTURES_STRATEGY_LIVE_CONSENT",
        "symbol": "BTC/USDT:USDT",
        "qty": 0,
        "price": 0.0,
        "result": "CONSENT",
        "timestamp": "2026-10-02T01:00:00+00:00",
    }
    base.update(kw)
    return base


# ── 전제: 라우트가 정말 그 꼴로 적는가(이 시험의 근거가 낡지 않게) ────────────

def test_route_really_writes_consent_record():
    src = ROUTE.read_text(encoding="utf-8")
    assert 'action="FUTURES_STRATEGY_LIVE_CONSENT"' in src
    assert 'result="CONSENT"' in src


def test_real_audit_log_non_buysell_rows_are_only_consent():
    """실로그의 비-BUY/SELL 행이 정말 그 짝 하나인가(로그가 없으면 건너뛴다)."""
    rows = []
    for f in sorted((ROOT / "logs" / "audit").glob("*.jsonl")):
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                r = json.loads(line)
            except Exception:
                continue
            if r.get("action") not in ("BUY", "SELL"):
                rows.append((r.get("action"), r.get("result")))
    if not rows:
        return
    assert set(rows) == {("FUTURES_STRATEGY_LIVE_CONSENT", "CONSENT")}


# ── 🔔 알림함 본문 ────────────────────────────────────────────────────────────

def test_consent_body_has_no_english_token():
    n = _audit_to_notification(_rec())
    assert "CONSENT" not in n["message"]


def test_consent_body_says_live_not_simulation():
    n = _audit_to_notification(_rec())
    assert "실거래" in n["message"]
    assert "시뮬레이션" in n["message"]


def test_consent_body_says_it_is_not_a_fill():
    """`qty=0`·`price=0` 이다 — 체결로 읽히면 「차단」 건과 같은 거짓이 선다."""
    n = _audit_to_notification(_rec())
    assert "주문 체결 기록이 아닙니다" in n["message"]


def test_consent_body_does_not_claim_the_strategy_started():
    """어댑터 초기화가 실패하면 503 이라 전략은 안 돈다(§178)."""
    msg = _audit_to_notification(_rec())["message"]
    for lie in ("시작", "실행 중", "가동"):
        assert lie not in msg


def test_consent_body_keeps_the_symbol():
    assert "BTC/USDT:USDT" in _audit_to_notification(_rec())["message"]


def test_consent_title_unchanged():
    n = _audit_to_notification(_rec())
    assert n["title"] == "선물 실거래 사전동의"
    assert n["type"] == "system"


def test_unknown_result_falls_back_to_raw(monkeypatch):
    """표 밖의 값에 뜻을 지어내지 않는다 — 원문 그대로다(§178)."""
    n = _audit_to_notification(_rec(action="SOMETHING_NEW", result="WEIRD_STATE"))
    assert n["message"] == "BTC/USDT:USDT — WEIRD_STATE"


def test_raw_result_still_carried():
    assert _audit_to_notification(_rec())["raw_result"] == "CONSENT"


# ── 📜 내 기록 보충줄 ─────────────────────────────────────────────────────────

def test_timeline_subtitle_uses_the_same_words():
    """두 화면이 한 사건을 다른 말로 부르지 않는다."""
    body = _audit_to_notification(_rec())["message"]
    assert _result_text("CONSENT") in body
    assert _result_text("CONSENT") == _RESULT_TEXT["CONSENT"]


def test_two_screens_share_one_object():
    assert N_result_text is _result_text


def test_result_text_table_is_not_invented_beyond_the_counted_universe():
    assert set(_RESULT_TEXT) == {"CONSENT"}


def test_result_text_is_blank_outside_the_table():
    for v in ("", None, "WEIRD_STATE", "SUCCESS", "FAILED"):
        assert _result_text(v) == ""


def test_result_text_tolerates_whitespace():
    assert _result_text(" CONSENT ") == _RESULT_TEXT["CONSENT"]


# ── 경계: BUY·SELL 갈래는 한 글자도 안 움직인다 ──────────────────────────────

def test_buy_fill_body_unchanged():
    n = _audit_to_notification(
        _rec(action="BUY", symbol="005930", qty=10, price=70000.0,
             result="SUCCESS", asset_class="stock")
    )
    assert n["title"] == "매수 체결"
    assert "CONSENT" not in n["message"]
    assert "시뮬레이션" not in n["message"]


def test_sell_fill_body_unchanged():
    n = _audit_to_notification(
        _rec(action="SELL", symbol="005930", qty=10, price=70000.0,
             result="SUCCESS", asset_class="stock")
    )
    assert n["title"] == "매도 체결"
    assert "시뮬레이션" not in n["message"]


def test_blocked_branch_unchanged():
    n = _audit_to_notification(
        _rec(action="BUY", symbol="005930", qty=10, price=70000.0,
             result="BLOCKED_LICENSE", asset_class="stock")
    )
    assert n["title"] == "매수 차단"
    assert "시뮬레이션" not in n["message"]
