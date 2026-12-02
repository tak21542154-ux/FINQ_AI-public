"""가입 전 휴대폰 인증 — ★인증번호가 «안 나간 회» 에 「보냈다」고 하지 않는다★

★왜 있나 — BACKLOG P00 `ᵈʳᵛ-ᵖʰᵛˢⁿᵈᵒᵏ`(2026-10-01)★

`POST /api/auth/phone-verify/request` 는 `sms_service.send_sms` 의 반환값을 **버리고**
`{"ok": True, "resend_after": 60}` 를 돌려줬다. `send_sms` 는 실패를 예외로 던지지
않고 반환값으로 말한다 — `"mock"`(발송 수단 미설정 · 실발송 0건) · `"failed"`
(보내려다 실패). 그래서 문자가 한 통도 안 나간 회에도 서버가 「보냈다」고 했고,
PC 무료체험 가입 창(`TrialSignupModal`)은 그 응답을 받아 「인증번호 6자리」 칸을
열었다. 고객은 오지 않는 문자를 기다리다 [재발송] 을 눌러 60초 쿨다운과 하루 5회
상한을 태운 끝에 「오늘 인증 요청 한도를 초과했습니다」를 읽는다 — 자기 잘못이
아닌 일을 자기 잘못이라고 읽는다. SMS 키가 설정된 배포에서는 `trial_signup` 의
게이트(`sms_service.is_configured()`)까지 걸려 **가입 자체가 막힌다**.

여기서 못박는 것은 **네 방향**이다.
  · 안 나갔으면 2xx 가 아니다(`mock`·`failed`·예외 — 세 갈래 전부)
  · ★나갔으면 종전과 한 글자도 다르지 않다★ — 잘못 막으면 진짜 가입이 사라진다(§178)
  · ★응답에 발송 수단·env 키·실패 사유가 한 글자도 없다★(`sms_service` 머리주석)
  · ★쿨다운·하루 상한(I-5 어뷰징 막이)을 한 줄도 바꾸지 않았다★ — 안 나간 회도
    종전과 똑같이 한 건으로 남는다(빼 줄지는 사람이 정할 몫)
"""
import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient

from app.api.routes import auth as auth_routes

PHONE = "01012345678"
PATH = "/api/auth/phone-verify/request"


class _FakeQuery:
    """`first()` → None · `count()` → 0 — 쿨다운도 하루 상한도 안 걸린 상태."""

    def filter(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def first(self):
        return None

    def count(self):
        return 0


class _FakeDb:
    def __init__(self):
        self.added = []
        self.commits = 0
        self.deleted = []

    def query(self, *a, **k):
        return _FakeQuery()

    def add(self, obj):
        self.added.append(obj)

    def delete(self, obj):
        self.deleted.append(obj)

    def commit(self):
        self.commits += 1


@pytest.fixture
def db():
    return _FakeDb()


@pytest.fixture
def client(db):
    from main import app
    from app.db.database import get_db
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def sms(monkeypatch):
    """`send_sms` 를 갈아 끼운다 — 라우트는 함수 안에서 import 하므로 모듈에 꽂는다."""
    from app.services import sms_service
    box = {"outcome": "aligo", "calls": []}

    def _fake(phone, message):
        box["calls"].append((phone, message))
        if isinstance(box["outcome"], Exception):
            raise box["outcome"]
        return box["outcome"]

    monkeypatch.setattr(sms_service, "send_sms", _fake)
    return box


# ── 나갔으면 종전 그대로다 ───────────────────────────────────────────────────
@pytest.mark.parametrize("outcome", ["aligo", "sens", "coolsms"])
def test_실발송된_회는_종전과_같다(client, sms, outcome):
    """★막지 말아야 할 것을 막지 않는가★ 세 provider 중 무엇이든 200 · 같은 본문."""
    sms["outcome"] = outcome
    r = client.post(PATH, json={"phone": PHONE})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["resend_after"] == 60
    # 라우트가 낸 칸은 이 둘뿐이다 — `disclaimer` 는 앱 전체 미들웨어가 붙인다.
    assert set(body) - {"disclaimer"} == {"ok", "resend_after"}


def test_실발송된_회에_문자가_한_통_나간다(client, sms):
    r = client.post(PATH, json={"phone": PHONE})
    assert r.status_code == 200
    assert len(sms["calls"]) == 1
    assert sms["calls"][0][0] == PHONE


# ── 안 나갔으면 ok 가 아니다 ─────────────────────────────────────────────────
def test_mock_은_200이_아니다(client, sms):
    """발송 수단 미설정 — 실발송 0건이다. 종전에는 이 회가 200 이었다."""
    sms["outcome"] = "mock"
    r = client.post(PATH, json={"phone": PHONE})
    assert r.status_code == 503


def test_failed_는_200이_아니다(client, sms):
    sms["outcome"] = "failed"
    r = client.post(PATH, json={"phone": PHONE})
    assert r.status_code == 503


def test_예외로_죽은_회도_200이_아니다(client, sms):
    """종전에는 이 갈래만 잡고도 `{"ok": True}` 를 돌려줬다."""
    sms["outcome"] = RuntimeError("provider 연결 끊김")
    r = client.post(PATH, json={"phone": PHONE})
    assert r.status_code == 503


def test_안_나간_회는_ok_라는_말을_한_글자도_안_쓴다(client, sms):
    sms["outcome"] = "failed"
    body = client.post(PATH, json={"phone": PHONE}).json()
    assert "ok" not in body
    assert "resend_after" not in body


# ── 무슨 말을 하는가 ────────────────────────────────────────────────────────
def test_보내려다_실패한_회는_다시_해_보라고_말한다(client, sms):
    sms["outcome"] = "failed"
    detail = client.post(PATH, json={"phone": PHONE}).json()["detail"]
    assert detail == auth_routes._SMS_SEND_FAILED_DETAIL
    assert "보내지 못했습니다" in detail
    assert "고객센터" in detail


def test_mock_인_회는_기다리라고_말하지_않는다(client, sms):
    """★이 회에 「잠시 후 다시」는 거짓이다 — 기다려도 영원히 안 온다★
    대신 가입 게이트가 꺼져 있다는 사실(= 인증 없이 가입 가능)을 말한다."""
    sms["outcome"] = "mock"
    detail = client.post(PATH, json={"phone": PHONE}).json()["detail"]
    assert detail == auth_routes._SMS_NOT_AVAILABLE_DETAIL
    assert "잠시 후" not in detail
    assert "인증 없이 가입" in detail


def test_두_말은_서로_다르다():
    """★고객이 다음에 할 일이 갈린다 — 한 벌로 뭉치면 그 갈림이 사라진다★"""
    assert auth_routes._SMS_SEND_FAILED_DETAIL != auth_routes._SMS_NOT_AVAILABLE_DETAIL


# ── 응답이 인프라를 불지 않는다 ──────────────────────────────────────────────
@pytest.mark.parametrize("outcome", ["mock", "failed"])
def test_응답에_수단이름과_env키가_0글자다(client, sms, outcome):
    """`sms_service` 머리주석 — 발송 수단·실패 사유는 서버 로그 전용이다."""
    sms["outcome"] = outcome
    raw = client.post(PATH, json={"phone": PHONE}).text
    for leak in ("aligo", "ALIGO", "sens", "SENS", "coolsms", "COOLSMS",
                 "mock", "failed", "provider", "API_KEY"):
        assert leak not in raw


def test_응답에_인증번호가_0글자다(client, sms):
    """★안 나간 회에 코드를 응답으로 알려 주는 «편의» 는 인증을 없애는 것이다★"""
    sms["outcome"] = "failed"
    r = client.post(PATH, json={"phone": PHONE})
    code = sms["calls"][0][1].split("인증번호 ")[1][:6]
    assert code not in r.text


# ── 어뷰징 막이를 안 건드렸다 ────────────────────────────────────────────────
@pytest.mark.parametrize("outcome", ["mock", "failed", "aligo"])
def test_안_나간_회도_한_건으로_남는다(client, sms, db, outcome):
    """★쿨다운 60초·하루 5회(I-5)는 한 줄도 안 바꿨다★ 안 나간 회를 빼 주면 어뷰징
    상한이 헐거워진다 — 그것은 사람이 정할 몫이라 이 조각이 손대지 않았다."""
    sms["outcome"] = outcome
    client.post(PATH, json={"phone": PHONE})
    assert len(db.added) == 1
    assert db.deleted == []


def test_잘못된_번호는_발송을_시도하지도_않는다(client, sms):
    """앞단 검증이 종전 그대로인가 — 503 이 400 을 먹지 않았다."""
    r = client.post(PATH, json={"phone": "010123"})
    assert r.status_code == 400
    assert sms["calls"] == []
