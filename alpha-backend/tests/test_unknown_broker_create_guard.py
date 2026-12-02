"""표 어디에도 이름이 없는 증권사로 계좌가 만들어지지 않는지 (2026-09-13).

★무엇이 문제였나★ (BACKLOG ㋐-2ᵃ⁵)
`POST /api/instances` 에는 게이트가 둘 있었다 —
  · `STOCK_NO_ENDPOINT`  (표에 이름은 있는데 닿을 주소가 없는 국내주식)
  · `US_STOCK_NO_ADAPTER`(표에 이름은 있는데 어댑터 파일이 0건인 해외주식)
둘 다 **표에 이름이 있는** 자리다. 그런데 **표 어디에도 이름이 없는** id 는
검사 없이 201 로 만들어졌다 — 유안타증권(`yuanta`) · KB증권(`kb`) ·
넥스트레이드(`nxt`).

★고객에게 무슨 일이 났나★ 배포된 데스크톱은 **1.0.34**(2026-08-24)이고,
유안타·KB 를 화면에서 막은 것은 **1.0.35**(`brokerSupport.ts`, 2026-09-06)인데
1.0.35 는 아직 배포되지 않았다. 즉 지금 고객이 쓰는 앱에는 그 둘이 고를 수 있는
채로 떠 있고, 고르면 앱키·시크릿까지 받아 계좌가 **만들어졌다.** 그러고는 영영
시작되지 않았다.

★백엔드는 이미 알고 있었다★ `adapter_missing()` 은 이 셋에 True 를 돌려준다 —
어드민은 「매매 안 됨」으로 세고, 시작은 `NO_ADAPTER_NOTE` 로 실패를 말한다.
**만드는 자리만 아무 말이 없었다.**

이 파일은 그 경로가 다시 열리면 깨진다.
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.adapters.unified_registry import UnifiedRegistry  # noqa: E402
from app.core.venues import VENUES  # noqa: E402
from app.services.instance_admin_view import adapter_missing  # noqa: E402

client = TestClient(main.app)

# 화면(PC `brokerSupport.UNSUPPORTED_BROKER_IDS`)이 「미연동」이라 적는 국내주식 id.
NO_ADAPTER_AT_ALL = ["yuanta", "kb"]

# 화면(PC `brokerSupport.VENUE_NOT_BROKER_IDS`)이 「거래소」라 적는 id.
VENUE_IDS = ["nxt"]


def _create(bt, **over):
    body = {
        "name": f"guard-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": str(uuid.uuid4().int)[-10:].rjust(10, "7"),  # 2026-10-28 WO-B1: KIS 계열은 숫자 10자리만 받는다
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
    }
    body.update(over)
    return client.post("/api/instances", json=body)


# ── 근거 — 이 id 들이 정말 표 어디에도 없는가 ──────────────────────────────

@pytest.mark.parametrize("bt", NO_ADAPTER_AT_ALL + VENUE_IDS)
def test_really_absent_from_every_backend_table(bt):
    """★막는 이유가 사라지면 깨진다★ 어댑터가 생기면 여기가 먼저 깨지고,
    그때 게이트도 저절로 열린다(이름을 하드코딩하지 않았으므로)."""
    from app.adapters.broker_registry import BROKER_MAP

    assert bt not in BROKER_MAP
    assert bt not in UnifiedRegistry.STOCK_BROKERS
    assert bt not in UnifiedRegistry.US_STOCK_BROKERS
    assert bt not in UnifiedRegistry.BRIDGE_OCX_BROKERS
    assert UnifiedRegistry.asset_class_for(bt) == "unknown"
    assert adapter_missing(bt, "stock") is True


def test_venue_ids_are_really_venues():
    """`nxt` 를 「미연동 증권사」라 부르면 영영 오지 않을 것을 기다리게 한다(§178)."""
    for bt in VENUE_IDS:
        assert bt in VENUES


# ── 계좌 생성 자체를 막는다 ────────────────────────────────────────────────

@pytest.mark.parametrize("bt", NO_ADAPTER_AT_ALL)
@pytest.mark.parametrize("ct", ["openapi", "ocx"])
def test_no_adapter_broker_rejected(bt, ct):
    """고객이 앱키를 넣기 전에 이유를 밝히고 거절한다 — 두 방식 모두."""
    res = _create(bt, connection_type=ct)
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    # ★이름이 «없는» id 는 받은 글자를 그대로 적는다(§178 · 지어내지 않는다)★
    #   유안타·KB 는 백엔드 어느 표에도 한글 이름이 0건이다 — 고객이 보낸 그
    #   글자가 그대로 온다(2026-10-01).
    from app.services.order_adapter_reason import broker_display_name
    assert broker_display_name(bt) == bt
    assert bt in detail
    assert "연동되지 않았습니다" in detail
    # 거래소 문구가 섞이면 사유가 거짓이 된다.
    assert "대체거래소" not in detail


@pytest.mark.parametrize("bt", VENUE_IDS)
def test_venue_rejected_with_its_own_reason(bt):
    """거래소에는 「연동되면 열린다」고 말하지 않는다(§178)."""
    res = _create(bt)
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    # ★거래소는 이름이 «있다»★ `core/venues.py` 가 이미 「넥스트레이드」 를 갖고
    #   있었는데 이 400 만 `nxt` 라고 적었다(2026-10-01).
    from app.core.venues import VENUES
    assert VENUES[bt].name in detail
    assert bt not in detail, "영문 거래소 id 가 고객 문장에 남아 있다"
    assert "대체거래소" in detail
    assert "연동되지 않았습니다" not in detail


def test_unknown_typo_is_rejected_too():
    """표에 없는 것은 오타든 새 증권사든 계좌가 되지 않는다 — 조용히 만들지 않는다."""
    res = _create("kiwoomm")
    assert res.status_code == 400, res.text


# ── 사유가 더 정확한 게이트가 «먼저» 말해야 한다 ───────────────────────────

def test_us_no_adapter_keeps_its_own_message():
    """`ibkr` 도 adapter_missing 은 True 지만, 해외주식 전용 문구가 이겨야 한다 —
    국내 전용인 「HTS 로그인(OCX)」 을 해외 고객에게 읽히면 §178 위반이다."""
    res = _create("ibkr", asset_class="us_stock")
    assert res.status_code == 400, res.text
    assert "해외" in res.json().get("detail", "")


def test_stock_no_endpoint_keeps_its_own_message():
    """`samsung` 은 어댑터가 **있다** — 「어댑터가 없다」고 적으면 거짓이다."""
    res = _create("samsung")
    assert res.status_code == 400, res.text
    assert "접속 주소가 실재하지 않아" in res.json().get("detail", "")


# ── 회귀 — 되던 것은 그대로 돼야 한다 ──────────────────────────────────────

@pytest.mark.parametrize("bt", [
    "kiwoom", "korea", "hantu", "ebest", "db", "toss", "mock",
    "upbit", "bithumb", "coinone",
    "binance", "bybit", "okx", "tapbit",
    "binance_spot", "bybit_spot", "okx_spot", "coinbase", "kraken", "kucoin",
])
def test_supported_brokers_still_create(bt):
    res = _create(bt)
    assert res.status_code == 201, res.text


@pytest.mark.parametrize("bt", ["alpaca", "kis_us"])
def test_us_stock_still_creates(bt):
    res = _create(bt, asset_class="us_stock")
    assert res.status_code == 201, res.text


def test_kr_futures_still_creates():
    """국내 선물옵션은 `kis` 로 그대로 만들어져야 한다(PC 가 고르게 하는 그 조합)."""
    res = _create("kis", asset_class="kr_futures")
    assert res.status_code == 201, res.text
