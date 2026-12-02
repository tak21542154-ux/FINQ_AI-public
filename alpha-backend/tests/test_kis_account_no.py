"""KIS 계좌번호 한 벌 — 숫자 10자리 정규화·검증 (WO-B1, 2026-10-28).

★왜★ 출시 정찰에서 실전 KIS 주문이 **엉뚱한 계좌**로 나갈 수 있음이 드러났다 —
PC 는 빈 계좌번호를 보내고 서버가 `{uid}-default` 로 메웠고, 폰은 `81012345-01`
하이픈을 그대로 저장했다. KIS 는 `CANO=account_no[:8]` 로 자른다.
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.services.kis_account_no import (
    KIS_OPENAPI_BROKERS,
    is_kis_openapi,
    kis_account_no_error,
    normalize_kis_account_no,
)
from main import app

client = TestClient(app)


# ── 순수함수 ──────────────────────────────────────────────────────────────

def test_normalize_strips_everything_but_digits():
    assert normalize_kis_account_no("81012345-01") == "8101234501"
    assert normalize_kis_account_no(" 8101 2345 01 ") == "8101234501"
    assert normalize_kis_account_no(None) == ""
    assert normalize_kis_account_no("") == ""


@pytest.mark.parametrize("bt", sorted(KIS_OPENAPI_BROKERS))
def test_kis_family_is_openapi_unless_ocx(bt):
    assert is_kis_openapi(bt, "openapi") is True
    assert is_kis_openapi(bt, None) is True
    assert is_kis_openapi(bt, "ocx") is False


@pytest.mark.parametrize("bt", ["kiwoom", "upbit", "bithumb", "alpaca", "", None])
def test_non_kis_is_not_checked(bt):
    assert is_kis_openapi(bt, "openapi") is False


def test_error_messages():
    assert kis_account_no_error("8101234501", required=True) is None
    assert kis_account_no_error("", required=False) is None
    assert "비어" in kis_account_no_error("", required=True)
    err9 = kis_account_no_error("810123450", required=False)
    assert "10자리" in err9 and "9자리" in err9
    assert "10자리" in kis_account_no_error("81012345011", required=True)


# ── 라우트: POST /api/instances ───────────────────────────────────────────

def _digits(n: int = 10) -> str:
    """회차마다 다른 숫자 계좌번호 — 공유 테스트 DB 의 «동일 계좌» 검사와 부딪히지 않게."""
    return str(uuid.uuid4().int)[-n:].rjust(n, "7")


def _create(bt: str, **extra):
    body = {
        "name": f"nm-{uuid.uuid4().hex[:6]}",
        "broker_type": bt,
        "account_no": "",
        "api_key": "",
        "api_secret": "",
        "is_mock": True,
    }
    body.update(extra)
    return client.post("/api/instances", json=body)


def test_real_kis_without_account_no_is_422():
    r = _create("hantu", is_mock=False, api_key="K", api_secret="S")
    assert r.status_code == 422, r.text
    assert "10자리" in r.json()["detail"]


def test_real_kis_hyphen_account_is_normalized():
    d = _digits()
    r = _create("hantu", is_mock=False, api_key="K", api_secret="S",
                account_no=f"{d[:8]}-{d[8:]}")
    assert r.status_code in (200, 201), r.text
    assert r.json()["account_no"] == d


def test_mock_kis_with_key_requires_account_no():
    r = _create("hantu", is_mock=True, api_key="K", api_secret="S", account_no="123")
    assert r.status_code == 422, r.text


def test_local_mock_kis_without_key_allows_empty_account():
    """키 없는 로컬 모의(연결 표시만)는 종전대로 빈 계좌번호를 허용한다 — 무료체험 경로."""
    r = _create("hantu", is_mock=True)
    # 공유 DB 에 같은(빈) 계좌가 이미 있으면 400 «동일 계좌» — KIS 검사(422)가 아니면 된다.
    assert r.status_code in (200, 201) or (
        r.status_code == 400 and "이미 인스턴스" in r.json()["detail"]), r.text


def test_non_kis_broker_is_untouched():
    acct = f"whatever-{_digits(6)}"
    r = _create("upbit", is_mock=True, account_no=acct)
    assert r.status_code in (200, 201), r.text
    assert r.json()["account_no"] == acct


def test_update_kis_account_no_is_normalized_and_validated():
    created = _create("hantu", is_mock=True, api_key="K", api_secret="S",
                      account_no=_digits()).json()
    iid = created["id"]
    good_digits = _digits()
    bad = client.patch(f"/api/instances/{iid}", json={"account_no": "8101-2345"})
    if bad.status_code == 405:
        bad = client.put(f"/api/instances/{iid}", json={"account_no": "8101-2345"})
    assert bad.status_code == 422, bad.text
    hy = f"{good_digits[:4]}-{good_digits[4:8]}-{good_digits[8:]}"
    good = client.patch(f"/api/instances/{iid}", json={"account_no": hy})
    if good.status_code == 405:
        good = client.put(f"/api/instances/{iid}", json={"account_no": hy})
    assert good.status_code == 200, good.text
    assert good.json()["account_no"] == good_digits
