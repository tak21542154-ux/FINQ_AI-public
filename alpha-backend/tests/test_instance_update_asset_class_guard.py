# -*- coding: utf-8 -*-
"""수정(PUT)으로 생성(POST) 게이트를 돌아가지 못하는지 (2026-09-10 · BACKLOG ㋐-4′ᵇ²ᵇ).

★무엇이 문제였나★
`POST /api/instances` 는 자산군 조합을 검사한다 —
  · `connection_type=="ocx"` 인데 국내주식이 아니면 거절.
  · 해외주식인데 어댑터가 없는 증권사(ibkr·schwab·tdameritrade)면 거절.
그런데 `PUT /api/instances/{id}` 는 `asset_class` 를 **검사 없이** 대입했다.
그래서 생성이 거절하는 조합을 **수정으로 만들 수 있었다** — 국내주식 OCX 계좌를
만든 뒤 자산군만 `"crypto"` 로 바꾸면 「OCX 연결은 국내주식만 가능합니다」 를
통과한 계좌가 남았고, 라우팅(`UnifiedRegistry.get_adapter`)은 그 계좌를
브릿지가 아닌 코인 분기로 보냈다.

또 하나 — 모르는 자산군 값이 오면 **말없이 무시하고 200** 을 돌려줬다.
고객(과 앱)은 바뀐 줄 아는데 서버는 안 바꾼 상태다(§178).

★실측으로 확인한 것★ `InstanceUpdateRequest` 에 `broker_type` 필드는 **0건**이다
— 수정으로 증권사 자체를 바꿔 `STOCK_NO_ENDPOINT`(삼성·미래에셋) 게이트를
돌아갈 수는 없다. 그 자리는 아래 회귀 테스트로 못박는다.

이 파일은 그 경로가 다시 열리면 깨진다.
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.api.routes.instances import (  # noqa: E402
    VALID_ASSET_CLASSES,
    InstanceUpdateRequest,
)

client = TestClient(main.app)


def _create(broker_type: str, connection_type: str = "openapi", asset_class=None) -> int:
    body = {
        "name": f"upd-{uuid.uuid4().hex[:6]}",
        "broker_type": broker_type,
        "account_no": f"acc-{uuid.uuid4().hex[:8]}",
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
        "connection_type": connection_type,
    }
    if asset_class:
        body["asset_class"] = asset_class
    res = client.post("/api/instances", json=body)
    assert res.status_code == 201, res.text
    return res.json()["id"]


# ── 수정 스키마 자체 ───────────────────────────────────────────────────────

def test_update_request_has_no_broker_type():
    """★게이트가 생성에만 있어도 되는 근거★ 증권사를 수정으로 바꿀 수 있게 되면
    STOCK_NO_ENDPOINT·US_STOCK_NO_ADAPTER 를 여기서도 봐야 한다 — 그때 깨진다."""
    assert "broker_type" not in InstanceUpdateRequest.model_fields


# ── OCX + 비(非)국내주식 — 생성이 막는 조합을 수정으로 만들 수 없다 ────────

@pytest.mark.parametrize("ac", ["crypto", "spot", "futures", "us_stock", "kr_futures"])
def test_ocx_instance_cannot_switch_away_from_stock(ac):
    iid = _create("kiwoom", connection_type="ocx")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": ac})
    assert res.status_code == 400, res.text
    assert "OCX" in res.json().get("detail", "")

    # 그리고 실제로 안 바뀌었는지 본다 — 400 만 내고 커밋하면 아무 소용이 없다.
    after = client.get(f"/api/instances/{iid}")
    assert after.status_code == 200, after.text
    assert after.json()["asset_class"] == "stock"


def test_ocx_instance_may_stay_stock():
    """되던 것은 그대로 — 같은 값으로 다시 저장하는 것은 막지 않는다."""
    iid = _create("kiwoom", connection_type="ocx")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": "stock"})
    assert res.status_code == 200, res.text


def test_create_still_rejects_the_same_combination():
    """★두 경로가 같은 이유를 댄다★ 문구가 갈리면 고객이 다른 말을 듣는다(§178)."""
    res = client.post("/api/instances", json={
        "name": f"upd-{uuid.uuid4().hex[:6]}",
        "broker_type": "kiwoom",
        "account_no": f"acc-{uuid.uuid4().hex[:8]}",
        "is_mock": True,
        "connection_type": "ocx",
        "asset_class": "crypto",
    })
    assert res.status_code == 400, res.text
    assert "OCX" in res.json().get("detail", "")


# ── 어댑터 없는 해외주식 — 수정으로 us_stock 이 될 수 없다 ────────────────

@pytest.mark.parametrize("bt", ["ibkr", "schwab", "tdameritrade"])
def test_no_adapter_broker_cannot_become_us_stock_by_update(bt):
    """생성은 이미 막혀 있다. 그래서 «국내주식으로 만든 뒤 자산군만 바꾸는» 길이
    남아 있었다 — 그 길로 들어오면 라우팅이 고객 키를 들고 us_stock 분기로 간다."""
    iid = _create(bt, asset_class="stock")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": "us_stock"})
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    # ★수정 경로도 같은 이름표를 쓴다 (2026-10-01)★ 생성과 **같은 게이트 함수**
    #   (`_assert_asset_class_allowed`)라 종전의 「'ibkr' 는 …」 이 여기에도
    #   그대로 떴다. 이제 「찰스슈왑(Schwab) 계좌는 …」 처럼 이름으로 부른다.
    from app.services.order_adapter_reason import broker_display_name
    assert broker_display_name(bt) in detail
    assert bt not in detail, "영문 broker id 가 고객 문장에 남아 있다"

    after = client.get(f"/api/instances/{iid}")
    assert after.json()["asset_class"] == "stock"


def test_alpaca_can_still_become_us_stock():
    """되던 것은 그대로 — 어댑터가 있는 해외주식은 막지 않는다."""
    iid = _create("alpaca", asset_class="stock")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": "us_stock"})
    assert res.status_code == 200, res.text
    assert res.json()["asset_class"] == "us_stock"


# ── 모르는 자산군은 말없이 무시하지 않는다 (§178) ─────────────────────────

@pytest.mark.parametrize("ac", ["gold", "STOCK", "", "coin"])
def test_unknown_asset_class_is_rejected_not_silently_ignored(ac):
    iid = _create("kiwoom")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": ac})
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    assert "자산군" in detail


def test_valid_asset_classes_table_matches_routing():
    """표에 오타가 나면 고객이 못 고르게 된다 — 라우팅이 아는 값과 맞춘다."""
    from app.adapters.unified_registry import UnifiedRegistry
    assert UnifiedRegistry.DERIVATIVES_ASSET_CLASSES <= set(VALID_ASSET_CLASSES)
    for ac in ("stock", "us_stock", "crypto", "spot", "futures"):
        assert ac in VALID_ASSET_CLASSES


# ── 회귀 — 자산군을 안 보내는 수정은 그대로 돼야 한다 ─────────────────────

def test_update_without_asset_class_untouched():
    """데스크톱이 실제로 보내는 것은 name·api_key·auto_start·account_no 다
    (`alpha-desktop/src/api/backend.ts` updateInstance). 그 길이 막히면 안 된다."""
    iid = _create("kiwoom", connection_type="ocx")
    res = client.put(f"/api/instances/{iid}", json={
        "name": "새 이름", "account_no": "12345678-01", "auto_start": True,
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["name"] == "새 이름"
    assert body["asset_class"] == "stock"
