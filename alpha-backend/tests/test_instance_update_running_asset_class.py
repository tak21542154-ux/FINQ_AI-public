# -*- coding: utf-8 -*-
"""도는 엔진이 있는 계좌는 자산군을 못 바꾼다 (2026-09-11 · BACKLOG ㋐-4′ᵇ²ᵇ¹).

★무엇이 문제였나 — 실측★
`RuntimeInstance` 는 시작할 때 자산군을 **한 번 베껴 두고**
(`instance_manager.py` — `asset_class=getattr(inst_db, "asset_class", None)` →
`self._explicit_asset_class`) 그 값으로 어댑터를 붙인다(`_init_broker`).
그 뒤 **DB 를 다시 읽는 자리가 0건**이다(읽어서 셌다).

그런데 `PUT /api/instances/{id}` 는 `inst.status` 를 **0건** 보고 자산군을 갈았다.
그래서 도는 중에 바꾸면 셋이 서로 다른 말을 했다:

  · 화면(`_to_response`)   — **새** 자산군
  · 도는 엔진(`rt.broker`) — **옛** 자산군으로 붙인 어댑터
  · 수동 주문 경로         — 갈래는 `inst.asset_class`(**새** 값)로 고르고,
                             어댑터는 `rt.broker`(**옛** 것)를 쓴다

즉 고객은 「바꿨다」 는 200 을 받는데 주문은 바뀌지 않은 길로 나간다(§178).

★판정을 새로 만들지 않았다★ 「DB 가 running 이어도 실제로 도는지 따로 본다」 는
`start_instance`·`reconcile_dead_runtimes` 가 이미 쓰는 그 판정
(`instance_manager.is_runtime_alive`)이다. DB 만 'running' 으로 남은 계좌
(백엔드 재시작·크래시)까지 잠그면 고객이 자산군을 영영 못 고친다.

이 파일은 그 경로가 다시 열리면 깨진다.
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.api.routes import instances as instances_route  # noqa: E402
from app.services.instance_manager import instance_manager  # noqa: E402

client = TestClient(main.app)


def _create(broker_type: str = "upbit", asset_class: str = "crypto") -> int:
    res = client.post("/api/instances", json={
        "name": f"run-{uuid.uuid4().hex[:6]}",
        "broker_type": broker_type,
        "account_no": f"acc-{uuid.uuid4().hex[:8]}",
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
        "asset_class": asset_class,
    })
    assert res.status_code == 201, res.text
    return res.json()["id"]


@pytest.fixture
def alive(monkeypatch):
    """`is_runtime_alive` 가 True 를 내는 상태 — 실제 task 를 띄우지 않는다.

    엔진을 진짜로 돌리면 실증권사/거래소에 붙는다. 여기서 못박는 것은
    **라우트가 그 판정을 보는가** 하나뿐이므로 판정만 갈아 끼운다.
    """
    ids: set[int] = set()
    monkeypatch.setattr(
        instance_manager, "is_runtime_alive", lambda iid: iid in ids
    )
    return ids


# ── 도는 중에는 거절한다 ───────────────────────────────────────────────────

def test_running_instance_rejects_asset_class_change(alive):
    iid = _create("upbit", "crypto")
    alive.add(iid)

    res = client.put(f"/api/instances/{iid}", json={"asset_class": "spot"})
    assert res.status_code == 409, res.text
    detail = res.json().get("detail", "")
    # 사유가 «무엇을 해야 하는지» 까지 말해야 한다 — 고객이 읽는 문장이다.
    # ★그 «무엇» 은 화면에 실재하는 버튼 이름이어야 한다(BACKLOG ᵈʳᵛ-o¹)★
    #   계좌를 멈추는 버튼은 PC `⏹ 중지` · 폰 `중지` 다. 여태 이 시험이 «정지» 를
    #   못박고 있었는데, 그 이름의 계좌 버튼은 두 기기 어디에도 없다.
    #   (이름이 새 나가는지는 `test_instance_stop_button_name_exists.py` 가 잰다.)
    assert "[중지]" in detail
    # ★자산군은 «고객이 읽는 이름» 으로 적혀야 한다(조각 ᵈʳᵛ-ⁱⁿˢᵃᶜˡᵃᵇᵉˡ)★
    #   여태 이 시험이 내부 id(`crypto`·`spot`)를 못박고 있었다 — 그 두 낱말이
    #   409 사유에 그대로 실려 고객 화면에 떴다. 이름 한 벌은 PC·폰
    #   `assetClassLabel.ts` 와 같은 글자다(`services/asset_class_label.py`).
    assert "코인 KR" in detail and "코인 현물" in detail
    assert "crypto" not in detail and "spot" not in detail

    # 400/409 만 내고 커밋해 버리면 아무 소용이 없다 — 실제로 안 바뀌었는지 본다.
    after = client.get(f"/api/instances/{iid}")
    assert after.status_code == 200, after.text
    assert after.json()["asset_class"] == "crypto"


def test_rejection_does_not_swallow_other_fields(alive):
    """거절된 PUT 은 **아무것도** 바꾸지 않는다 — 이름만 남몰래 바뀌면 안 된다."""
    iid = _create("upbit", "crypto")
    before = client.get(f"/api/instances/{iid}").json()["name"]
    alive.add(iid)

    res = client.put(
        f"/api/instances/{iid}",
        json={"name": "바뀌면안됨", "asset_class": "spot"},
    )
    assert res.status_code == 409, res.text

    after = client.get(f"/api/instances/{iid}").json()
    assert after["name"] == before
    assert after["asset_class"] == "crypto"


# ── 막지 «않아야» 하는 갈래 ────────────────────────────────────────────────

def test_stopped_instance_can_still_change_asset_class(alive):
    """도는 것이 없으면 종전 그대로 바뀐다 — 게이트가 넓어지면 여기서 깨진다."""
    iid = _create("upbit", "crypto")
    res = client.put(f"/api/instances/{iid}", json={"asset_class": "spot"})
    assert res.status_code == 200, res.text
    assert res.json()["asset_class"] == "spot"


def test_same_asset_class_is_not_blocked_while_running(alive):
    """앱이 «현재 값» 을 그대로 실어 보내는 갈래가 있다. 갈릴 것이 없으면 막지 않는다."""
    iid = _create("upbit", "crypto")
    alive.add(iid)
    res = client.put(f"/api/instances/{iid}", json={"asset_class": "crypto"})
    assert res.status_code == 200, res.text
    assert res.json()["asset_class"] == "crypto"


def test_running_instance_can_still_rename(alive):
    """자산군 말고는 종전 그대로다 — 도는 계좌의 이름은 바꿀 수 있어야 한다.

    (이름은 화면 표시용이고, 도는 엔진이 베껴 둔 `rt.name` 은 주문 경로에 쓰이지
    않는다. 몇 건인지 모르는 채로 고객의 계좌를 잠그지 않는다 — ㋐-4′ᵇ²ᵃ 와 같은 원칙.)
    """
    iid = _create("upbit", "crypto")
    alive.add(iid)
    res = client.put(f"/api/instances/{iid}", json={"name": "이름은바꿀수있다"})
    assert res.status_code == 200, res.text
    assert res.json()["name"] == "이름은바꿀수있다"


def test_dead_runtime_with_running_db_status_is_not_locked(alive):
    """★백엔드가 재시작하면 DB 만 'running' 으로 남는다★ 그 계좌까지 잠그면
    고객이 자산군을 **영영** 못 고친다. `is_runtime_alive` 를 쓰는 이유다."""
    iid = _create("upbit", "crypto")
    # DB 상태만 'running' — `alive` 에는 넣지 않는다(도는 task 없음).
    from app.db.database import SessionLocal
    from app.models.models import TradingInstance
    db = SessionLocal()
    try:
        row = db.query(TradingInstance).filter(TradingInstance.id == iid).first()
        assert row is not None
        row.status = "running"
        db.commit()
    finally:
        db.close()

    res = client.put(f"/api/instances/{iid}", json={"asset_class": "spot"})
    assert res.status_code == 200, res.text
    assert res.json()["asset_class"] == "spot"


# ── 문구는 라우트 안에서 짓지 않는다 ───────────────────────────────────────

def test_detail_template_is_a_named_constant():
    """사유 문장이 라우트 안으로 인라인되면 두 경로가 다른 말을 하기 시작한다."""
    tpl = instances_route.ASSET_CLASS_RUNNING_DETAIL
    assert "{current}" in tpl and "{wanted}" in tpl
