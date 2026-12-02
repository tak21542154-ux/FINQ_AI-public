"""계좌를 만들다 막힌 고객이 «영문 broker id» 를 읽지 않는다 (2026-10-01).

★지어낸 문제가 아니다 — 소스로 셌다 · 추측 0건★
`api/routes/instances.py` 의 계좌 생성 게이트 **넷**은 거절 사유에
`f"'{data.broker_type}' 는 …"` 이라고 적었다. 그런데 **같은 백엔드**가 같은
증권사를 주문 경로에서는 이미 한글로 부른다 ::

    주문이 막힐 때  `order_adapter_reason` → 「삼성증권 계좌로는 주문이 …」
    계좌를 만들 때  `instances.py`         → 「'samsung' 는 아직 연동되지 …」

고객은 드롭다운에서 「삼성증권」(PC `types/index.ts` BROKERS)을 골랐는데 돌아온
400 에는 그 이름이 **0건**이었다. 한 제품이 같은 사실을 두 글자로 말했다.

★이름이 이미 백엔드에 있던 id 는 열넷이다(실측)★
  · `BROKER_DISPLAY_NAMES` 11 — samsung·samsungpop·mirae·miraeasset·
    daishin·cybos·nh·nhqv·ibkr·schwab·tdameritrade
  · `core/venues.py VENUES` 3 — krx·nxt·auto
★없는 이름은 지어내지 않는다★ `yuanta`·`kb`·오타는 받은 id 를 그대로 적는다.
"""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.adapters.unified_registry import UnifiedRegistry
from app.core.venues import VENUES
from app.services.order_adapter_reason import (
    BROKER_DISPLAY_NAMES,
    broker_display_name,
)
from main import app

client = TestClient(app)


def _create(bt: str, **extra):
    body = {
        "name": f"nm-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": f"acc-{uuid.uuid4().hex[:8]}",
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
    }
    body.update(extra)
    return client.post("/api/instances", json=body)


# ── 이름표 한 벌 ───────────────────────────────────────────────────────────

@pytest.mark.parametrize("bt", sorted(BROKER_DISPLAY_NAMES))
def test_known_broker_resolves_to_korean_name(bt):
    """표에 있는 id 는 표의 이름으로 불린다 — 두 번째 표를 만들지 않았다."""
    assert broker_display_name(bt) == BROKER_DISPLAY_NAMES[bt]


@pytest.mark.parametrize("vid", sorted(VENUES))
def test_venue_resolves_to_its_own_name(vid):
    """거래소 이름은 `core/venues.py` 가 이미 갖고 있던 그것이다."""
    assert broker_display_name(vid) == VENUES[vid].name


@pytest.mark.parametrize("bt", ["yuanta", "kb", "kiwoomm"])
def test_unknown_broker_keeps_raw_id(bt):
    """★§178 — 모르는 이름을 지어내지 않는다★ 고객이 보낸 글자를 그대로 적는다."""
    assert broker_display_name(bt) == bt


def test_case_and_space_are_tolerated():
    assert broker_display_name("  SamsungPop ") == "삼성증권"


def test_empty_broker_type_does_not_print_nothing():
    assert broker_display_name("") == "이 증권사"
    assert broker_display_name(None) == "이 증권사"


# ── 게이트 넷이 그 이름으로 거절한다 ──────────────────────────────────────

@pytest.mark.parametrize("bt", sorted(UnifiedRegistry.STOCK_NO_ENDPOINT))
def test_domestic_reject_says_korean_name(bt):
    res = _create(bt)
    assert res.status_code == 400, res.text
    detail = res.json()["detail"]
    assert BROKER_DISPLAY_NAMES[bt] in detail
    assert bt not in detail


@pytest.mark.parametrize("bt", sorted(UnifiedRegistry.US_STOCK_NO_ADAPTER))
def test_us_stock_reject_says_korean_name(bt):
    res = _create(bt, asset_class="us_stock")
    assert res.status_code == 400, res.text
    detail = res.json()["detail"]
    assert BROKER_DISPLAY_NAMES[bt] in detail
    assert bt not in detail
    # 사유는 바뀌지 않았다 — 해외 전용 문구가 그대로 이긴다.
    assert "해외" in detail


def test_venue_reject_says_korean_name():
    res = _create("nxt")
    assert res.status_code == 400, res.text
    detail = res.json()["detail"]
    assert "넥스트레이드" in detail
    assert "nxt" not in detail
    # 사유를 뭉뚱그리지 않는다 — 거래소에는 「연동되면 열린다」고 말하지 않는다.
    assert "대체거래소" in detail
    assert "연동되지 않았습니다" not in detail


@pytest.mark.parametrize("bt", ["yuanta", "kb"])
def test_no_adapter_reject_keeps_raw_id_when_name_unknown(bt):
    """이름이 없는 자리는 종전과 똑같이 id 를 적는다 — 고객이 잃는 것이 0건이다."""
    res = _create(bt)
    assert res.status_code == 400, res.text
    detail = res.json()["detail"]
    assert bt in detail
    assert "연동되지 않았습니다" in detail
    assert "대체거래소" not in detail


# ── 거절 여부·코드는 한 글자도 안 바뀐다 ──────────────────────────────────

@pytest.mark.parametrize("bt", ["kiwoom", "hantu", "toss", "db", "ebest", "upbit"])
def test_working_brokers_still_create(bt):
    """막는 집합을 넓히지 않았다 — 되던 증권사는 그대로 만들어진다."""
    res = _create(bt)
    assert res.status_code != 400, res.text


def test_no_english_id_left_in_creation_source():
    """★이 줄이 다시 새는 것을 막는다★ 게이트 문장이 `broker_type` 을 그대로
    f-string 에 박으면 여기서 깨진다."""
    import os

    src = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "app", "api", "routes", "instances.py",
    )
    with open(src, encoding="utf-8") as f:
        body = f.read()
    for bad in ("f\"'{data.broker_type}' 는", "f\"'{broker_type}' 는"):
        assert bad not in body, f"영문 broker id 가 고객 문장에 다시 박혔다: {bad}"
