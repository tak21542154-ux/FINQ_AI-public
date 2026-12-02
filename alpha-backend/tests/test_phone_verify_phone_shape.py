"""가입 휴대폰 인증 ②확인 — ★꼴이 어긋난 번호를 ⟪요청을 먼저 하라⟫ 로 돌려보내지 않는다★

★왜 있나 — BACKLOG P00 `ᵈʳᵛ-ᵖʰᵛᶜᶠᵐʰᵈ`(2026-10-17)★

`POST /api/auth/phone-verify/confirm` 은 받은 ★번호★ 의 자릿수를 **0회 셌다**.
바로 위 ①요청(`phone-verify/request`)은 2026-07 부터 10자리 미만을 400
「올바른 휴대폰 번호를 입력하세요.」 로 돌려보내는데, ②확인은 ★그 문이 0개★ 라
`0101234`·빈 칸이 들어오면 조용히 조회를 빗겨 나가 `pv is None` 으로 떨어져
「인증 요청을 먼저 진행하세요.」 를 냈다 — ★그 고객은 요청을 했다★(번호를 덜
적었을 뿐이다). 그 말을 읽은 고객은 [인증번호 받기] 를 다시 눌러 60초 쿨다운과
하루 5회 상한을 태우고 끝에 「오늘 인증 요청 한도를 초과했습니다」 를 만난다.

여기서 못박는 것은 **다섯 방향**이다.
  · 10자리 미만은 400 + ①요청과 ★같은 문장★ 이다(「요청을 먼저」 가 아니다)
  · 그 회는 DB 를 ★0번 본다★(enumeration 0줄) · `attempts` 를 ★0 올린다★
  · ★10자리 이상은 종전과 한 글자도 다르지 않다★(새로 막히는 고객 0명)
  · 앞문의 자릿수·문장은 ⟪①요청⟫ 과 ★같은 한 벌★ 이다(갈라질 자리 0곳)
  · 코드 꼴 문이 ★먼저★ 다 — 형제 `reset-by-phone/confirm` 과 같은 순서다
"""
import pytest
from fastapi.testclient import TestClient

from app.api.routes import auth as auth_routes

PATH = "/api/auth/phone-verify/confirm"
PHONE = "01012345678"
GOOD = "123456"

# ①요청이 ⟪인증번호를 보낼 수조차 없다⟫ 고 되돌리는 번호 — 고객 손에서 실제로 나온다
BAD_PHONES = [
    "",                 # 빈 칸(구버전 앱·직접 호출)
    "   ",              # 공백만
    "010",              # 앞 세 자만 쳤다
    "0101234",          # 고쳐 적다 멈췄다
    "010-1234",         # 하이픈까지 긁어 붙였고 뒤가 없다
    "123456789",        # 아홉 자(①요청의 10자리 문턱 바로 아래)
    "휴대폰",            # 숫자가 0개
]


class _Pv:
    """`PhoneVerification` 한 줄 — 라우트가 만지는 칸만 둔다."""

    def __init__(self, attempts=0, minutes_left=5):
        from datetime import datetime, timedelta, timezone
        self.phone = PHONE
        self.code_hash = "hash::" + GOOD
        self.expires_at = datetime.now(timezone.utc) + timedelta(minutes=minutes_left)
        self.verified = False
        self.verified_at = None
        self.attempts = attempts


class _FakeQuery:
    def __init__(self, pv):
        self._pv = pv

    def filter(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def first(self):
        return self._pv


class _FakeDb:
    """★조회 수를 센다★ — 앞문이 DB 를 안 보는지가 이 시험의 핵이다."""

    def __init__(self, pv):
        self.pv = pv
        self.queries = 0
        self.commits = 0

    def query(self, *a, **k):
        self.queries += 1
        return _FakeQuery(self.pv)

    def add(self, obj):  # pragma: no cover — 이 라우트는 안 부른다
        pass

    def commit(self):
        self.commits += 1


@pytest.fixture
def pv():
    return _Pv()


@pytest.fixture
def db(pv):
    return _FakeDb(pv)


@pytest.fixture
def client(db):
    from main import app
    from app.db.database import get_db
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def verify(monkeypatch):
    """해시 대조를 갈아 끼운다 — ★몇 번 불렸는지★ 를 센다."""
    box = {"calls": []}

    def _fake(code, hashed):
        box["calls"].append((code, hashed))
        return hashed == "hash::" + code

    monkeypatch.setattr(auth_routes, "verify_password", _fake)
    return box


# ── 꼴이 어긋난 번호는 ①요청과 같은 말을 듣는다 ──────────────────────────────
@pytest.mark.parametrize("bad", BAD_PHONES)
def test_꼴이_어긋난_번호는_400이다(client, verify, bad):
    r = client.post(PATH, json={"phone": bad, "code": GOOD})
    assert r.status_code == 400


@pytest.mark.parametrize("bad", BAD_PHONES)
def test_꼴이_어긋난_번호에_요청을_먼저_하라고_하지_않는다(client, verify, bad):
    """★이것이 이 조각의 핵이다★ 고객은 ⟪요청을 이미 했다⟫."""
    detail = client.post(PATH, json={"phone": bad, "code": GOOD}).json()["detail"]
    assert detail != "인증 요청을 먼저 진행하세요."
    assert detail == "올바른 휴대폰 번호를 입력하세요."


@pytest.mark.parametrize("bad", BAD_PHONES)
def test_꼴이_어긋난_번호는_DB를_0번_본다(client, verify, db, bad):
    """이 번호의 인증 요청 유무를 ★밝히지 않는다★(enumeration 0줄)."""
    client.post(PATH, json={"phone": bad, "code": GOOD})
    assert db.queries == 0


@pytest.mark.parametrize("bad", BAD_PHONES)
def test_꼴이_어긋난_번호는_남은_기회를_0_깎는다(client, verify, db, pv, bad):
    client.post(PATH, json={"phone": bad, "code": GOOD})
    assert pv.attempts == 0
    assert db.commits == 0
    assert verify["calls"] == []


@pytest.mark.parametrize("bad", BAD_PHONES)
def test_꼴이_어긋난_번호는_인증을_안_시켜_준다(client, verify, pv, bad):
    client.post(PATH, json={"phone": bad, "code": GOOD})
    assert pv.verified is False


# ── 코드 꼴 문이 먼저다 (형제 `reset-by-phone/confirm` 과 같은 순서) ─────────
def test_번호도_코드도_어긋난_회는_코드_문장이_먼저다(client, verify):
    r = client.post(PATH, json={"phone": "010", "code": "12345"})
    assert r.status_code == 400
    assert r.json()["detail"] == "SMS로 받은 인증번호 6자리를 입력해주세요."


# ── 10자리 이상은 종전과 한 글자도 다르지 않다 ───────────────────────────────
def test_맞는_번호와_인증번호는_종전처럼_인증된다(client, verify, pv):
    r = client.post(PATH, json={"phone": PHONE, "code": GOOD})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and body["verified"] is True
    assert pv.verified is True
    assert pv.attempts == 1


def test_하이픈_섞인_열한_자리는_종전처럼_지나간다(client, verify, pv):
    """`_norm_phone` 이 숫자만 턴다 — 새로 막히는 고객 0명."""
    r = client.post(PATH, json={"phone": "010-1234-5678", "code": GOOD})
    assert r.status_code == 200
    assert pv.verified is True


def test_열_자리_정각은_지나간다(client, verify, pv):
    """문턱은 ⟪미만⟫ 이다 — 011·016 같은 옛 번호를 막지 않는다."""
    r = client.post(PATH, json={"phone": "0111234567", "code": GOOD})
    assert r.status_code == 200
    assert pv.verified is True


def test_요청이_0건인_열한_자리는_종전_문장_그대로다(client, verify):
    """★앞문이 삼키지 않는다★ 꼴이 멀쩡한 회는 종전 갈래로 간다."""
    from main import app
    from app.db.database import get_db
    db = _FakeDb(None)                     # 이 번호로 발급된 줄이 0개
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as c:
            r = c.post(PATH, json={"phone": PHONE, "code": GOOD})
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 400
    assert r.json()["detail"] == "인증 요청을 먼저 진행하세요."
    assert db.queries == 1                 # 꼴이 멀쩡하니 ★조회는 한다★


# ── 새 어휘 0단어 · ①요청과 같은 한 벌 ──────────────────────────────────────
def test_새_어휘_0단어_요청과_같은_한_벌이다():
    assert auth_routes._PHONE_MIN_DIGITS == 10
    assert auth_routes._PHONE_INVALID_DETAIL == "올바른 휴대폰 번호를 입력하세요."


def test_요청도_같은_번호를_같은_문장으로_되돌린다(client, verify):
    """★비대칭이 사라졌는가★ — 두 라우트에 같은 값을 넣어 견준다."""
    one = client.post("/api/auth/phone-verify/request", json={"phone": "010"})
    two = client.post(PATH, json={"phone": "010", "code": GOOD})
    assert one.status_code == two.status_code == 400
    assert one.json()["detail"] == two.json()["detail"]
