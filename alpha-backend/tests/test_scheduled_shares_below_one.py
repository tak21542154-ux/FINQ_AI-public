"""‹수량› 1 미만으로 등록된 전략은 **영영 진입하지 않는다** — 등록에서 막는다.

★근거는 소스다(추측 0건 · 2026-10-03)★
  ⑴ 엔진은 `entry_size_type == 'shares'` 면 `qty = size_value` 를 그대로 쓰고,
     `_STOCK_LIKE`(국내·해외주식 · 국내 선물·옵션)는 그 뒤 `int(qty)` 로 내린다
     (`scheduled_strategy_engine._calc_qty`) ⇒ `0.5` → `0`.
  ⑵ `if qty > 0` 이 아니면 `0.0` 을 돌려주고, 호출부 셋은 그냥 `return` 한다 —
     ★주문이 한 건도 안 나간다★.
  ⑶ 그 까닭(`_qty_zero_reason`)은 ★조건이 도달한 뒤에야★ 카드에 적힌다.
     `price_below` 로 걸어 둔 고객은 그 날까지 「감시중」 만 읽는다.
  ⑷ 종전 서버 그물은 `entry_size_value <= 0` 하나였다 — `0.5` 는 ★그대로 통과★했다.
     PC 화면은 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ 에서 막았지만, ★화면이 없는 길★(폰·어드민·
     웹훅·API 직호출)은 여전히 실을 수 있었다.

여기서 세는 것은 **거절 사유를 내는 순수 판정 한 벌**이다(DB·세션 0건).
그 한 벌이 `register_scheduled_strategy`(REST 등록 + 웹훅 발화)와
`webhooks._check_config_semantics`(웹훅 등록) 양쪽에 걸려 있다.
"""
import pytest

from app.api.routes.scheduled_strategy import scheduled_shares_below_one_reason as reason
from app.engine.scheduled_strategy_engine import _STOCK_LIKE
from app.services.asset_class_label import asset_class_qty_unit

#: 등록 스키마가 받는 일곱 자산군 (`ScheduledStrategyCreate.asset_class` pattern).
ALL_ASSET_CLASSES = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")


# ── 막는 것: 주식류·국내 파생의 ‹수량› 1 미만 ────────────────────────────────

@pytest.mark.parametrize("ac", ["stock", "us_stock", "kr_futures", "kr_options"])
@pytest.mark.parametrize("v", [0.5, 0.9, 0.001, 0.9999])
def test_stock_like_shares_below_one_rejected(ac, v):
    """엔진이 `int()` 로 0 으로 내리는 값은 등록에서 거절된다."""
    r = reason(ac, "shares", v)
    assert r, f"{ac} {v}{asset_class_qty_unit(ac)} 가 통과했다 — 등록되면 영영 진입하지 않는다"


@pytest.mark.parametrize("ac,unit", [
    ("stock", "주"), ("us_stock", "주"), ("kr_futures", "계약"), ("kr_options", "계약"),
])
def test_reason_speaks_the_accounts_own_unit(ac, unit):
    """사유문은 ★그 계좌의 단위★ 로 말한다 — 선물 1 은 1주가 아니라 1계약이다."""
    r = reason(ac, "shares", 0.5)
    assert f"1{unit} 이상" in r, r
    assert f"0{unit}" in r, r
    # 국내 파생 고객에게 「주」라고 적지 않는다(명목 = 지수 × 승수라 뜻이 아예 다르다).
    if unit != "주":
        assert "주" not in r, r


def test_reason_says_why_not_just_no():
    """「안 됩니다」 가 아니라 ★무슨 일이 일어나는가★ 를 적는다(§178)."""
    r = reason("stock", "shares", 0.5)
    assert "진입하지 않습니다" in r, r


# ── 안 막는 것 ───────────────────────────────────────────────────────────────

@pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
@pytest.mark.parametrize("v", [0.01, 0.5, 0.0001])
def test_fractional_qty_accounts_untouched(ac, v):
    """코인은 소수 수량이 실제로 나간다 — 0.01 은 ★그대로 등록된다★."""
    assert reason(ac, "shares", v) is None


@pytest.mark.parametrize("ac", ALL_ASSET_CLASSES)
@pytest.mark.parametrize("v", [1, 1.0, 1.5, 2, 100, 100000])
def test_one_or_more_untouched(ac, v):
    assert reason(ac, "shares", v) is None


@pytest.mark.parametrize("ac", ALL_ASSET_CLASSES)
@pytest.mark.parametrize("st", ["krw", "usdt", "percent_balance"])
def test_price_divided_size_types_untouched(ac, st):
    """★모르는 것을 막지 않는다(§178)★ 금액·잔고% 는 ÷현재가 라서 0 이 될지
    등록 시점에 알 수 없다. 여기서 막으면 될 주문을 막는다."""
    assert reason(ac, st, 0.5) is None


@pytest.mark.parametrize("ac", ALL_ASSET_CLASSES)
@pytest.mark.parametrize("v", [0, 0.0, -1, -100000])
def test_zero_and_negative_left_to_the_existing_net(ac, v):
    """0 이하는 ★종전 그물★(「진입 사이즈는 0보다 커야 합니다.」)이 먼저 잡는다 —
    그 문구를 바꾸지 않기 위해 이 판정은 0 초과 1 미만만 본다(0글자 바뀜)."""
    assert reason(ac, "shares", v) is None


def test_unreadable_size_value_is_not_rejected():
    """못 읽은 값을 지어내 막지 않는다 — 스키마(`float`)가 먼저 422 로 잡는다."""
    assert reason("stock", "shares", None) is None
    assert reason("stock", "shares", "x") is None


def test_unknown_asset_class_untouched():
    """표 밖의 자산군은 ★정수로 내리는지 모른다★ — 모르면 막지 않는다."""
    assert reason("elephant", "shares", 0.5) is None
    assert reason(None, "shares", 0.5) is None


# ── 한 벌이 갈리지 않는가 ────────────────────────────────────────────────────

def test_guarded_set_is_the_engines_own_set():
    """★막는 집합은 엔진이 `int()` 로 내리는 집합 그 자체다★ 베껴 적으면 갈린다."""
    rejected = {ac for ac in ALL_ASSET_CLASSES if reason(ac, "shares", 0.5)}
    assert rejected == set(_STOCK_LIKE)


def test_qty_unit_table_covers_every_registrable_asset_class():
    """일곱 칸 전부에 단위가 있다 — 없으면 사유문이 「개」로 뭉개진다."""
    from app.services.asset_class_label import ASSET_CLASS_QTY_UNITS
    assert set(ASSET_CLASS_QTY_UNITS) == set(ALL_ASSET_CLASSES)
    assert set(ASSET_CLASS_QTY_UNITS.values()) == {"주", "계약", "개"}


# ── 읽히는 한국어인가 ────────────────────────────────────────────────────────

@pytest.mark.parametrize("ac,frag", [
    ("stock", "0주로"), ("us_stock", "0주로"),
    ("kr_futures", "0계약으로"), ("kr_options", "0계약으로"),
])
def test_reason_picks_the_right_particle(ac, frag):
    """받침을 보고 조사를 고른다 — 「0주 으로」 는 고객이 읽는 문장이다."""
    assert frag in reason(ac, "shares", 0.5), reason(ac, "shares", 0.5)


# ── 분할매수가 그 1 미만을 «만든다» (조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊆) ─────────────────
#
# ★근거는 소스다(추측 0건 · 2026-10-03)★
#   ⑴ `split_buy_count > 1` 이면 진입은 `_execute_entry` 가 ★아니라★
#      `_split_buy_tranche` 하나로만 간다(`scheduled_strategy_engine.py:4479`).
#   ⑵ 그 함수는 `tranche_size = (entry_size_value or 0) / count` 로 ★나눈다★(`:3495`) —
#      나머지를 마지막 조각에 몰아주는 줄은 ★0줄★ 이다.
#   ⑶ 그 몫이 `_calc_qty` 로 가고 `shares` 는 `qty = size_value` 그대로이므로
#      `_STOCK_LIKE` 는 `int()` 가 그것을 내린다 ⇒ 몫이 1 미만이면 ★모든 조각이 0★.
#   ⑷ qty 0 인 회는 DB 를 안 건드리고 `return` 하므로 `split_buy_done` 도 그대로고
#      상태는 `pending_entry` ⇒ 카드는 ★「감시중」 으로 영영 선다.★
#   ⑸ 종전 그물은 `size_value` 자체만 봤다 — ⟨3주 · 5회⟩ 의 `3` 은 1 이상이라 통과했다.

@pytest.mark.parametrize("ac", ["stock", "us_stock", "kr_futures", "kr_options"])
@pytest.mark.parametrize("v,count", [(3, 5), (1, 2), (4, 5), (2, 3), (19, 20), (1, 20)])
def test_split_buy_divides_size_below_one_rejected(ac, v, count):
    """몫이 1 미만이면 ★모든 조각이 0★ 이다 — 등록에서 거절된다."""
    r = reason(ac, "shares", v, count)
    unit = asset_class_qty_unit(ac)
    assert r, f"{ac} {v}{unit} ÷ {count}회 = {v / count}{unit} 가 통과했다 — 주문 0건으로 선다"


def test_split_buy_reason_shows_the_division_it_counted():
    """★무슨 일이 일어나는가★ 를 센 그대로 적는다 — 고객이 고칠 숫자가 둘이다(§178)."""
    r = reason("stock", "shares", 3, 5)
    assert "3주 ÷ 5회" in r, r
    assert "0.6주" in r, r
    assert "최소 5주" in r, r
    assert "한 조각도 진입하지 않습니다" in r, r


@pytest.mark.parametrize("ac,frag", [
    ("stock", "0주로"), ("us_stock", "0주로"),
    ("kr_futures", "0계약으로"), ("kr_options", "0계약으로"),
])
def test_split_buy_reason_speaks_the_accounts_own_unit(ac, frag):
    """국내 파생 고객에게 「주」라고 적지 않는다 — 1계약의 명목은 뜻이 아예 다르다."""
    r = reason(ac, "shares", 3, 5)
    assert frag in r, r
    if "계약" in frag:
        assert "주" not in r, r


def test_split_buy_reason_has_no_trailing_zero_noise():
    """「3.0000주 ÷ 5회」 가 아니라 「3주 ÷ 5회」 다 — 고객이 읽는 문장이다."""
    r = reason("kr_futures", "shares", 3, 5)
    assert "3.0" not in r, r
    assert "0.6000" not in r, r


# ── 분할매수 — 안 막는 것 ────────────────────────────────────────────────────

@pytest.mark.parametrize("ac", ALL_ASSET_CLASSES)
@pytest.mark.parametrize("v,count", [
    (5, 5), (10, 5), (3, 3), (100, 20), (2.5, 2), (1, 1), (0.5, 1), (3, 1),
])
def test_split_buy_quotient_one_or_more_untouched(ac, v, count):
    """★엔진이 세는 순서로 센다(§178)★ 몫이 1 이상이면 엔진은 주문을 ★낸다★ —
    `2.5주 ÷ 2회 = 1.25` 는 `int(1.25) = 1` 로 실제로 나간다. 막으면 될 주문을 막는다.
    (`0.5 ÷ 1` 은 종전 1 미만 그물이 세는 몫이므로 여기 목록에서는 `shares` 가 아닌
    코인류만 통과하면 된다 — 아래 assert 가 그것을 가려 센다.)"""
    r = reason(ac, "shares", v, count)
    if v / count >= 1:
        assert r is None, r
    else:
        # 몫이 1 미만인 조합(0.5 ÷ 1)은 자산군에 따라 종전 그물이 잡는다.
        assert (r is not None) == (ac in _STOCK_LIKE), r


@pytest.mark.parametrize("ac", ["crypto", "spot", "futures"])
@pytest.mark.parametrize("count", [2, 5, 20])
def test_split_buy_fractional_qty_accounts_untouched(ac, count):
    """코인은 소수 수량이 실제로 나간다 — 나눈 몫이 0.2 여도 ★그대로 등록된다★."""
    assert reason(ac, "shares", 1, count) is None


@pytest.mark.parametrize("st", ["krw", "usdt", "percent_balance"])
@pytest.mark.parametrize("count", [2, 5, 20])
def test_split_buy_price_divided_size_types_untouched(st, count):
    """★모르는 것을 막지 않는다(§178)★ 금액·잔고% 는 ÷현재가 라서 나눈 몫이 0 이 될지
    등록 시점에 알 수 없다(‹가격이상› 한 경우만 알 수 있고 그건 화면이 센다)."""
    assert reason("stock", st, 100000, count) is None


@pytest.mark.parametrize("count", [0, -1, None, "x", 1.0])
def test_split_buy_unreadable_count_falls_back_to_the_old_net(count):
    """못 읽은 횟수를 지어내 막지 않는다 — 스키마(`int`, ge=1 le=20)가 먼저 422 다."""
    assert reason("stock", "shares", 3, count) is None
    # 그 회에도 ★종전 1 미만 그물은 그대로 돈다★ (횟수와 무관한 판정이다).
    assert reason("stock", "shares", 0.5, count)


def test_default_count_keeps_the_old_behaviour_byte_for_byte():
    """★4번째 인자를 안 주는 종전 호출은 0글자도 안 바뀐다★ (어드민·API 직호출)."""
    for ac in ALL_ASSET_CLASSES:
        assert reason(ac, "shares", 3) == reason(ac, "shares", 3, 1)
        assert reason(ac, "shares", 0.5) == reason(ac, "shares", 0.5, 1)


def test_split_buy_guarded_set_is_the_engines_own_set():
    """★막는 집합은 엔진이 `int()` 로 내리는 집합 그 자체다★ — 나눈 몫에도 같다."""
    rejected = {ac for ac in ALL_ASSET_CLASSES if reason(ac, "shares", 3, 5)}
    assert rejected == set(_STOCK_LIKE)


def test_split_buy_threshold_matches_the_engines_arithmetic():
    """★경계를 베껴 적지 않고 엔진의 셈으로 센다★ — `v / count` 가 1 을 넘는
    바로 그 점에서 갈린다(`_split_buy_tranche` 의 `/ count` + `_calc_qty` 의 `int`)."""
    count = 20
    for v in range(1, 60):
        blocked = reason("stock", "shares", v, count) is not None
        assert blocked == (int(v / count) < 1), (v, count)
