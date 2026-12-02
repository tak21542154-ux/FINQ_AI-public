"""🔔 알림함 체결 줄 — ★달러 체결에 「원」을 붙이지 않는다(§178)★

★고객이 겪던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
`app/api/routes/notifications.py` 의 `_audit_to_notification` 은 체결 본문을
`f"{symbol} {qty}주 @ {int(price):,}원"` 으로 **박아 썼다** ::

  · 해외주식 $185.32 → 「AAPL 3주 @ 185원」 ← 통화가 틀렸고 `int()` 가 센트를 버렸다
  · 코인 0.0031 BTC → 「0.0031주」          ← BTC 수량을 「주」로 읽힌다

알림함은 고객이 체결을 **가장 먼저 보는 자리**이고, 거기 적힌 금액이 틀렸다.
「📜 내 기록」은 2026-10-01(`aaf82c1ca`)에 고쳤지만 이 화면은 **같은 감사 기록이
흐르는 두 번째 화면**이라 그대로 남아 있었다.

★이 시험이 지키는 것★ 두 화면이 **같은 네 벌**(`_fill_qty_text`·`_fill_price_text`·
`_audit_strategy_id`·`_strategy_asset_classes`)을 쓴다는 것, 그리고 자산군을
**모르는 회에는 단위·통화를 생략**한다는 것.
"""
from pathlib import Path

from app.api.routes.notifications import (
    _audit_asset_class,
    _audit_to_notification,
)

ROUTE = Path(__file__).resolve().parents[1] / "app" / "api" / "routes" / "notifications.py"


def _rec(action: str = "BUY", **kw) -> dict:
    base = {
        "action": action,
        "symbol": "AAPL",
        "qty": 3,
        "price": 185.32,
        "result": "SUCCESS",
        "timestamp": "2026-10-02T01:00:00+00:00",
    }
    base.update(kw)
    return base


# ── 전제: 종전 꼴이 정말 사라졌는가 ───────────────────────────────────────────

def _code_lines(path: Path) -> str:
    """주석을 뺀 코드만. ★머리말은 종전 꼴을 «인용»한다 — 그걸 재면 안 된다★"""
    return "\n".join(
        ln for ln in path.read_text(encoding="utf-8").splitlines()
        if not ln.lstrip().startswith("#")
    )


def test_route_no_longer_hardcodes_won_and_int_price():
    """박아 쓴 「주 @ …원」·`int(price)` 가 라우트 코드에서 사라졌다."""
    code = _code_lines(ROUTE)
    assert "주 @ {int(price):,}원" not in code
    assert "{int(price)" not in code


def test_route_reuses_my_logs_helpers():
    """새 이름을 짓지 않고 「📜 내 기록」의 네 벌을 그대로 부른다."""
    src = ROUTE.read_text(encoding="utf-8")
    for name in ("_fill_qty_text", "_fill_price_text",
                 "_audit_strategy_id", "_strategy_asset_classes"):
        assert name in src, name


# ── 해외주식 — 달러는 「$」다 ─────────────────────────────────────────────────

def test_us_stock_fill_uses_dollar_and_keeps_cents():
    n = _audit_to_notification(_rec(asset_class="us_stock"))
    assert n["message"] == "AAPL 3주 @ $185.32"
    assert "원" not in n["message"]


def test_us_stock_sell_fill_uses_dollar():
    n = _audit_to_notification(_rec(action="SELL", asset_class="us_stock"))
    assert n["message"] == "AAPL 3주 @ $185.32"


# ── 코인 — 소수 수량에 「주」를 붙이지 않는다 ─────────────────────────────────

def test_crypto_fill_is_not_counted_in_주():
    n = _audit_to_notification(
        _rec(symbol="BTC/KRW", qty=0.0031, price=43211.0, asset_class="crypto"))
    assert "주" not in n["message"]
    assert "0.0031개" in n["message"]


def test_global_spot_fill_uses_dollar_not_won():
    """글로벌 현물은 `MARKETS` 가 `USD` 로 적는다 — 「원」이 아니다."""
    n = _audit_to_notification(
        _rec(symbol="BTC/USDT", qty=0.0031, price=43211.0, asset_class="spot"))
    assert "원" not in n["message"]
    assert "$43,211.00" in n["message"]


# ── 국내주식 — 글자가 한 자도 안 바뀐다 ──────────────────────────────────────

def test_kr_stock_fill_unchanged():
    n = _audit_to_notification(
        _rec(symbol="005930", qty=10, price=70000.0, asset_class="stock"))
    assert n["message"] == "005930 10주 @ 70,000원"


# ── 모르는 줄 — 지어내지 않는다(§178) ────────────────────────────────────────

def test_unknown_asset_class_omits_unit_and_currency():
    """감사 기록은 `asset_class` 칸을 안 싣는다 — 그 회에 「원」을 지어내지 않는다."""
    n = _audit_to_notification(_rec())
    assert "원" not in n["message"]
    assert "주" not in n["message"]
    assert n["message"] == "AAPL 3 @ 185.32"


def test_unknown_asset_class_does_not_drop_cents():
    """종전 `int(price)` 가 버리던 센트가 모르는 회에도 남는다."""
    assert "185.32" in _audit_to_notification(_rec())["message"]


# ── 자산군을 찾는 순서 — 「📜 내 기록」과 같다 ────────────────────────────────

def test_asset_class_from_scheduled_strategy_number():
    """기록이 안 적어 둔 자산군을 `strategy` 칸의 번호로 되찾는다."""
    rec = _rec(strategy="ScheduledStrategy#77 venue=kis")
    assert _audit_asset_class(rec, {77: "us_stock"}) == "us_stock"
    n = _audit_to_notification(rec, {77: "us_stock"})
    assert n["message"] == "AAPL 3주 @ $185.32"


def test_record_own_asset_class_wins_over_lookup():
    rec = _rec(strategy="ScheduledStrategy#77 venue=kis", asset_class="stock")
    assert _audit_asset_class(rec, {77: "us_stock"}) == "stock"


def test_meta_asset_class_wins_first():
    rec = _rec(asset_class="stock", meta={"asset_class": "us_stock"})
    assert _audit_asset_class(rec, None) == "us_stock"


def test_missing_number_stays_unknown():
    """번호가 안 적힌 기록·지워진 전략은 종전 그대로 «모른다»."""
    assert _audit_asset_class(_rec(strategy="FUTURES_STRATEGY_LIVE_CONSENT"), {7: "stock"}) is None
    assert _audit_asset_class(_rec(strategy="ScheduledStrategy#99"), {7: "stock"}) is None


# ── 실패·손익 꼬리는 그대로 붙는다 ───────────────────────────────────────────

def test_failed_reason_tail_still_appended():
    n = _audit_to_notification(
        _rec(action="SELL", asset_class="us_stock",
             result="FAILED reason=stop_loss msg=주문가능금액을 초과했습니다"))
    assert n["message"].startswith("AAPL 3주 @ $185.32")
    assert n["message"].endswith("— 주문가능금액을 초과했습니다")


def test_pnl_tail_still_appended():
    n = _audit_to_notification(
        _rec(action="SELL", asset_class="us_stock",
             result="SUCCESS reason=take_profit pnl=+12.40 (+1.37%)"))
    assert "손익 +12.40 (+1.37%)" in n["message"]
