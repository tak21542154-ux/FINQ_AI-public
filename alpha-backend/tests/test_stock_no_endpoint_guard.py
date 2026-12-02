"""국내주식 — 두 방식이 «모두 벽» 인 증권사로 계좌가 만들어지지 않는지 (2026-09-10).

★무엇이 문제였나★ (BACKLOG ㋐-4′ᵇ²)
삼성증권·미래에셋은 어댑터 파일이 **있다**(`BROKER_MAP['samsung'|'mirae']`).
그런데 닿는 곳이 없다 —
  · 앱키(OpenAPI): 어댑터가 치는 주소가 이름 조회 실패
    (`samsung_broker.py:7` · `mirae_broker.py:7`).
  · HTS 로그인(OCX): `ct=="ocx"` 는 `KiwoomBridgeBroker` 한 벌로 가고, 그 브릿지가
    여는 것은 `KHOPENAPI.KHOpenAPICtrl.1`(키움 OpenAPI+) 하나다. 어느 증권사를
    골랐는지가 그 경로에 전달되지 않아, 고객 PC 에 키움 브릿지가 떠 있으면
    주문이 **키움 계좌로 나갈 수 있다.**
PC·폰 화면은 이미 막았지만(`brokerSupport.ts` `OCX_KIWOOM_ONLY_BROKER_IDS`),
옛 버전 앱과 API 직접 호출은 `POST /api/instances` 로 그대로 들어왔다.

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

client = TestClient(main.app)

# 별칭까지 전부 — 별칭으로 돌아 들어오는 길을 남기지 않는다.
# ★2026-09-10 대신·NH 추가 (BACKLOG ㋐-2)★ 종전 주석은 이 둘을 「앱키라는 살아
# 있는 길이 있는」 쪽으로 적어 두었는데, 그 전제를 처음 재 보니 거짓이었다 —
# `openapi.ds.co.kr`·`openapi.nhqv.com` 둘 다 이름 조회 실패다(부모 도메인은 살아
# 있고 실제로 쓰는 openapi.* 넷은 정상 조회 — 우리 망 문제가 아니다).
NO_ENDPOINT = [
    "samsung", "samsungpop",
    "mirae", "miraeasset",
    "daishin", "cybos",
    "nh", "nhqv",
]


# ── 표 자체 ────────────────────────────────────────────────────────────────

def test_table_matches_measured_ids():
    assert UnifiedRegistry.STOCK_NO_ENDPOINT == set(NO_ENDPOINT)


def test_not_confused_with_us_stock_table():
    """사유가 다른 두 표가 섞이면 문구가 거짓이 된다(§178)."""
    assert not (UnifiedRegistry.STOCK_NO_ENDPOINT & UnifiedRegistry.US_STOCK_NO_ADAPTER)


def test_these_brokers_really_have_an_adapter():
    """★근거를 코드로 못박는다★ 이 둘은 「어댑터가 없다」가 아니다 —
    어댑터는 있고 닿을 곳이 없다. 어댑터가 사라지면 사유를 다시 써야 한다."""
    adapters_dir = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "adapters"
    )
    files = set(os.listdir(adapters_dir))
    for f in ("samsung_broker.py", "mirae_broker.py",
              "daishin_broker.py", "nh_broker.py"):
        assert f in files, f


def test_ocx_route_is_still_kiwoom_only():
    """★막는 이유가 사라지면 깨진다★ 브릿지 어댑터가 broker_type 을 받게 되면
    (= 증권사를 갈라 열 수 있게 되면) 이 테스트가 깨지고, 그때 표에서 빼면 된다."""
    src = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "app", "adapters", "kiwoom_bridge_broker.py",
    )
    with open(src, encoding="utf-8") as f:
        body = f.read()
    assert "broker_type" not in body, (
        "브릿지가 broker_type 을 받는다 — STOCK_NO_ENDPOINT 사유를 다시 재라"
    )


# ── 계좌 생성 자체를 막는다 ────────────────────────────────────────────────

@pytest.mark.parametrize("bt", NO_ENDPOINT)
@pytest.mark.parametrize("ct", ["openapi", "ocx"])
def test_create_instance_rejected(bt, ct):
    """고객이 앱키를 넣기 전에 이유를 밝히고 거절한다 — 두 방식 모두."""
    res = client.post("/api/instances", json={
        "name": f"guard-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": str(uuid.uuid4().int)[-10:].rjust(10, "7"),  # 2026-10-28 WO-B1: KIS 계열은 숫자 10자리만 받는다
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
        "connection_type": ct,
    })
    assert res.status_code == 400, res.text
    detail = res.json().get("detail", "")
    assert "연동" in detail
    # ★고객이 고른 그 이름으로 거절한다 (2026-10-01)★ 종전에는 `bt in detail`
    #   이었다 — 드롭다운에서 「삼성증권」 을 고른 고객이 「'samsung' 는 …」 을
    #   읽었다. 주문 경로가 쓰는 이름표 한 벌을 그대로 쓴다.
    from app.services.order_adapter_reason import broker_display_name
    assert broker_display_name(bt) in detail
    assert bt not in detail, "영문 broker id 가 고객 문장에 남아 있다"


def test_create_instance_rejected_without_asset_class_alias():
    """별칭 miraeasset 은 asset_class_for 가 'unknown' 을 돌려준다 —
    자산군으로 걸었다면 새어 나갔을 자리."""
    assert UnifiedRegistry.asset_class_for("miraeasset") == "unknown"
    res = client.post("/api/instances", json={
        "name": f"guard-{uuid.uuid4().hex[:6]}",
        "broker_type": "miraeasset",
        "account_no": str(uuid.uuid4().int)[-10:].rjust(10, "7"),  # 2026-10-28 WO-B1: KIS 계열은 숫자 10자리만 받는다
        "api_key": "CUSTOMER_KEY",
        "api_secret": "CUSTOMER_SECRET",
        "is_mock": True,
    })
    assert res.status_code == 400, res.text


# ── 회귀 — 되던 것은 그대로 돼야 한다 ──────────────────────────────────────

@pytest.mark.parametrize("bt", ["kiwoom", "hantu", "toss", "db", "ebest"])
def test_other_domestic_brokers_still_create(bt):
    """★이 표를 함부로 늘리지 않았다는 것을 못박는다★ 앱키 주소가 **실제로
    조회되는** 국내주식 증권사는 그대로 만들어져야 한다.

    ★`nh` 를 여기서 뺐다 (2026-09-10 · ㋐-2)★ 종전에는 이 목록에 있었다 —
    「앱키라는 살아 있는 길이 있다」는 **재 보지 않은 전제**였고, 재 보니
    `openapi.nhqv.com` 은 이름 조회 실패였다. 이제 NO_ENDPOINT 쪽이 막는다.
    ★`toss` 는 여기 남겼다★ `openapi.tossinvest.com` 은 실제로 조회되고 토스
    API 엣지가 응답한다 — 막는 사유가 다르다(어댑터가 헤더·경로를 틀린다).
    없는 사유로 고객 계좌를 막지 않는다(§178)."""
    res = client.post("/api/instances", json={
        "name": f"ok-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": str(uuid.uuid4().int)[-10:].rjust(10, "7"),  # 2026-10-28 WO-B1: KIS 계열은 숫자 10자리만 받는다
        "api_key": "K",
        "api_secret": "S",
        "is_mock": True,
    })
    assert res.status_code == 201, res.text


# ── 이미 만들어져 있던 계좌 — 어댑터를 내주지 않는다 (2026-09-10 · ㋐-2ᵃ²) ────
#
# ★위 생성 게이트로는 못 막는 자리다★ 생성 게이트는 **새 계좌**만 본다. 그것이
# 생기기 전에 만들어진 계좌는 `UnifiedRegistry.get_adapter()` 로 그대로 들어와,
# `ct=="ocx"` 이면 `KiwoomBridgeBroker` 를 받아 갔다 — 그 브릿지가 여는 것은
# 키움 OpenAPI+ 컨트롤 한 벌이므로 **주문이 키움 계좌로 나갈 수 있었다.**

import asyncio  # noqa: E402

from app.services.instance_admin_view import adapter_missing, no_adapter_note  # noqa: E402


@pytest.mark.parametrize("bt", NO_ENDPOINT)
@pytest.mark.parametrize("ct", ["openapi", "ocx"])
@pytest.mark.parametrize("is_mock", [True, False])
def test_get_adapter_returns_none(bt, ct, is_mock):
    """sync 경로 — 대체 연결하지 않고 None. 모의도 함께 막는다(생성 게이트와 같은 규칙)."""
    assert UnifiedRegistry.get_adapter(
        user_id=1, broker_type=bt, account_no="1234-56",
        is_mock=is_mock, api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
        connection_type=ct,
    ) is None


@pytest.mark.parametrize("bt", NO_ENDPOINT)
@pytest.mark.parametrize("ct", ["openapi", "ocx"])
def test_get_adapter_async_returns_none(bt, ct):
    """async 경로도 같은 규칙 — 한쪽만 막으면 엔진 경로로 새어 나간다."""
    got = asyncio.run(UnifiedRegistry.get_adapter_async(
        user_id=1, broker_type=bt, account_no="1234-56",
        is_mock=False, api_key="CUSTOMER_KEY", api_secret="CUSTOMER_SECRET",
        connection_type=ct,
    ))
    assert got is None


@pytest.mark.parametrize("bt", ["kiwoom", "hantu", "db", "ebest"])
def test_other_domestic_brokers_still_get_ocx_bridge(bt):
    """★회귀 — 되던 것은 그대로 돼야 한다★ 앱키 주소가 실제로 조회되는
    국내주식 증권사는 OCX 브릿지를 그대로 받는다."""
    got = UnifiedRegistry.get_adapter(
        user_id=1, broker_type=bt, account_no="1234-56",
        is_mock=True, connection_type="ocx",
    )
    assert got is not None


# ── 화면·어드민이 같은 사실을 말한다 ──────────────────────────────────────

@pytest.mark.parametrize("bt", NO_ENDPOINT)
def test_customer_reads_the_reason(bt):
    """★실행 경로가 거절하는데 화면만 «어댑터 있다» 라고 말하면 안 된다★
    us_stock 때와 같은 어긋남(BACKLOG ㋐-3)이 국내주식에서 돌아오는 것을 막는다."""
    assert adapter_missing(bt) is True
    assert no_adapter_note(bt) is not None


@pytest.mark.parametrize("bt", ["kiwoom", "hantu", "db", "ebest", "toss"])
def test_working_brokers_are_not_called_missing(bt):
    assert adapter_missing(bt) is False
    assert no_adapter_note(bt) is None
