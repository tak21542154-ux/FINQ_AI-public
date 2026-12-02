"""📜 「내 기록」의 거래소 칸이 내부 id(`krx`·`nxt`·`auto`)를 적지 않는다.

★고객이 읽던 것(2026-10-02 · 조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ · 소스로 셌다 · 추측 0건)★
  「📜 내 기록」의 보충줄을 짓는 `_event_subtitle` 에서 거래소를 적는 자리는 **둘**이고
  둘 다 내부 id 를 원문 그대로 넣었다 ::
    ⑴ `scheduled_register`        「국내주식 · auto」   ← 예약매매를 등록한 고객 **전원**
    ⑵ `STRATEGY_VENUE_RETARGET`   「거래소 auto → nxt」 ← 고객이 제 손으로 누른 버튼
  `nxt` 가 ★넥스트레이드★ 라는 것은 그 글자로는 알 길이 없다.

★이름표는 백엔드 안에 **이미** 있었다★ `app/core/venues.py VENUES` 세 벌이고,
  그 한 벌을 ⑴ 엔진의 장 시간 안내(`_kr_offhours_note` → `f"… {v.name} 주문 접수는 …"`)
  ⑵ 주문 거절 사유(`services/order_adapter_reason:99` → `venue.name`)
  ⑶ `GET /api/venues`(`list_venues`) 가 쓴다 — 「📜 내 기록」만 그 표를 안 봤다.
  ★새로 적은 한글 이름은 0건이다★

★이 결함은 시험이 «고정하고» 있었다 — 그래서 옆에서 살아남았다★
  · `test_user_timeline.test_event_subtitle_scheduled` 가 주석에 「거래소는 서버 값
    그대로다」 라고 적고 `== "국내주식 · auto"` 를 단언했다.
  · `test_audit_record_audit.test_venue_subtitle_says_what_changed` 가
    `assert "auto" in s and "nxt" in s` 로 ★내부 id 가 서는 것★ 을 단언했다.
  2026-09-27 `AMBIGUOUS_DISCONNECT` · 2026-10-02 `BLOCKED_`·`pending_entry` 와
  **같은 꼴**이다(그 회차들도 시험이 결함을 못박고 있었다).

★§178 — 모르는 id 는 이름을 지어내지 않는다★ `venue_display_name` 은 표 밖의 값을
  **받은 그대로** 돌려준다. ★`get_venue` 를 쓰면 안 된다★ 그쪽은 모르는 id 에 KRX 를
  기본으로 주므로(판정에는 맞다 — 가장 넓은 창) 화면에서는 「한국거래소」 라는 거짓이 된다.
"""
from __future__ import annotations

import pytest

from app.core.venues import VENUES, venue_display_name
from app.services.audit_service import _event_subtitle


# ── 이름표 한 벌 그 자체 ──────────────────────────────────────────────────────

@pytest.mark.parametrize("vid,expected", [
    ("krx", "한국거래소"),
    ("nxt", "넥스트레이드"),
    ("auto", "자동 라우팅 (SOR)"),
])
def test_세_거래소_전부_한글_이름이_있다(vid, expected):
    """★값의 우주는 셋으로 닫혀 있다★ 쓰는 쪽·받는 쪽 둘 다
    `pattern="^(krx|nxt|auto)$"` 다(`scheduled_strategy.py:85` 등록 ·
    `:1747` 재지정) — 그래서 고객이 만들 수 있는 모든 값에 이름이 있다.
    """
    assert venue_display_name(vid) == expected


def test_이름표가_VENUES_한_벌을_그대로_읽는다():
    """표를 베끼지 않았다 — 베끼면 또 갈린다(앞 회차들이 같은 이유로 깨진 자리다)."""
    for vid, v in VENUES.items():
        assert venue_display_name(vid) == v.name


def test_대소문자가_달라도_같은_이름이다():
    assert venue_display_name("NXT") == "넥스트레이드"
    assert venue_display_name(" krx ") == "한국거래소"


def test_표_밖의_값은_원문_그대로다():
    """§178 — 뜻을 지어내지 않는다. ★특히 「한국거래소」 로 뭉개지 않는다★
    (`get_venue` 를 썼다면 그렇게 됐다 — 이 시험이 그 되돌아감을 막는다).
    """
    assert venue_display_name("nasdaq") == "nasdaq"
    assert venue_display_name("some_new_ats") == "some_new_ats"
    assert venue_display_name("nasdaq") != "한국거래소"


def test_빈_값은_빈_문자열이다():
    """부르는 쪽이 「거래소」 조각을 아예 안 적게 한다(「 · 」 만 남지 않는다)."""
    assert venue_display_name("") == ""
    assert venue_display_name(None) == ""
    assert venue_display_name("   ") == ""


# ── ⑴ 예약매매 등록 줄 — 등록한 고객 전원의 기록이다 ─────────────────────────

@pytest.mark.parametrize("vid,expected", [
    ("krx", "국내주식 · 한국거래소"),
    ("nxt", "국내주식 · 넥스트레이드"),
    ("auto", "국내주식 · 자동 라우팅 (SOR)"),
])
def test_등록줄의_거래소가_한글이다(vid, expected):
    assert _event_subtitle(
        "scheduled_register", {"asset_class": "stock", "venue": vid}
    ) == expected


def test_등록줄에_내부_id가_0건이다():
    """★이 줄은 예약매매를 등록한 고객 전원이 읽는다★ 등록 폼이 이 값을 항상
    싣는다(`scheduled_strategy.py:1210`·`:1224` · 기본 `"auto"`).
    """
    for vid in VENUES:
        s = _event_subtitle("scheduled_register", {"asset_class": "stock", "venue": vid})
        assert vid not in s, f"{vid} 가 고객 화면에 그대로 섰다"


def test_등록줄_자산군은_한_글자도_안_바뀐다():
    """자산군 이름표(2026-09 조각 ᵈʳᵛ-ᵗˡᵃᶜ¹)는 그대로다 — 이 회차는 거래소만 건드렸다."""
    assert _event_subtitle(
        "scheduled_register", {"asset_class": "us_stock", "venue": "krx"}
    ) == "해외주식 · 한국거래소"
    assert _event_subtitle("scheduled_register", {"asset_class": "us_stock"}) == "해외주식"


def test_등록줄_표_밖의_거래소는_원문_그대로다():
    assert _event_subtitle(
        "scheduled_register", {"asset_class": "stock", "venue": "nasdaq"}
    ) == "국내주식 · nasdaq"


def test_등록줄_거래소가_없으면_종전처럼_자산군만_남는다():
    """모양이 안 바뀐다 — 「 · 」 가 홀로 서지 않는다."""
    assert _event_subtitle("scheduled_register", {"asset_class": "stock"}) == "국내주식"
    assert _event_subtitle("scheduled_register", {"asset_class": "stock", "venue": ""}) == "국내주식"


# ── ⑵ 거래소 재지정 줄 — 고객이 제 손으로 누른 버튼이다 ──────────────────────

def test_재지정줄_양쪽_다_한글이다():
    assert _event_subtitle(
        "STRATEGY_VENUE_RETARGET", {"from_venue": "auto", "to_venue": "nxt"}
    ) == "거래소 자동 라우팅 (SOR) → 넥스트레이드"
    assert _event_subtitle(
        "STRATEGY_VENUE_RETARGET", {"from_venue": "krx", "to_venue": "auto"}
    ) == "거래소 한국거래소 → 자동 라우팅 (SOR)"


@pytest.mark.parametrize("frm", list(VENUES))
@pytest.mark.parametrize("to", list(VENUES))
def test_재지정줄_아홉_짝_전부_내부_id가_0건이다(frm, to):
    s = _event_subtitle(
        "STRATEGY_VENUE_RETARGET", {"from_venue": frm, "to_venue": to}
    )
    assert s.startswith("거래소 ")
    assert frm not in s and to not in s


def test_재지정줄_한쪽을_모르면_종전처럼_아무_말도_안_한다():
    """§178 — 「auto → None」 을 적지 않는다. 판정은 한 칸도 안 바뀌었다."""
    assert _event_subtitle("STRATEGY_VENUE_RETARGET", {"from_venue": "auto"}) == ""
    assert _event_subtitle("STRATEGY_VENUE_RETARGET", {"to_venue": "nxt"}) == ""
    assert _event_subtitle("STRATEGY_VENUE_RETARGET", {}) == ""


def test_재지정줄_표_밖의_값은_원문_그대로다():
    assert _event_subtitle(
        "STRATEGY_VENUE_RETARGET", {"from_venue": "auto", "to_venue": "some_new_ats"}
    ) == "거래소 자동 라우팅 (SOR) → some_new_ats"


def test_상태_이름표가_거래소_갈래를_가로채지_않는다():
    """`STRATEGY_` 로 시작하지만 **먼저** 제 갈래를 탄다 — 「감시중」이 끼지 않는다."""
    s = _event_subtitle(
        "STRATEGY_VENUE_RETARGET",
        {"from_venue": "auto", "to_venue": "nxt", "from": "pending_entry", "strategy_id": 7},
    )
    assert s == "거래소 자동 라우팅 (SOR) → 넥스트레이드"
    assert "감시중" not in s and "#7" not in s


# ── 옆 갈래는 0픽셀도 안 움직인다 ────────────────────────────────────────────

def test_옆_갈래는_그대로다():
    assert _event_subtitle(
        "STRATEGY_ENTRY_CONDITION_RETARGET", {"to_condition_name": "돌파 A"}
    ) == "진입 조건 → 돌파 A"
    assert _event_subtitle("INSTANCE_RESUME_STRATEGIES", {"resumed": [1, 2]}) == "재개 2건"
    assert _event_subtitle("STRATEGY_PAUSE", {"strategy_id": 5, "from": "entered"}) == "전략 #5 (보유중)"
    assert _event_subtitle("random_event", {"venue": "nxt"}) == ""
