"""가입 휴대폰 인증 — ★맞을 수가 없는 꼴은 ⟪남은 기회를 깎지 않는다⟫★

★왜 있나 — BACKLOG P00 `ᵈʳᵛ-ᵖʰᵛᶜᵈˢʰᵖ`(2026-10-16)★

`POST /api/auth/phone-verify/confirm` 은 받은 값의 **자릿수를 0회 셌다**. 위
`request` 가 내는 인증번호는 언제나 ASCII 숫자 여섯 자(`randbelow(10**6)` ·
`:06d`)라 그 꼴이 아닌 값은 해시 대조에서 떨어질 수밖에 없는데, 종전에는 그
회마다 `pv.attempts` 가 하나씩 차서 ⟪다섯이면 그 인증번호가 죽었다⟫
(429 「시도 횟수를 초과했습니다. 다시 요청하세요.」). 빠져나갈 문인 재발송에도
60초 쿨다운 + 하루 5회 상한이 걸려 있어 ★그 번호로는 그날 가입을 못 했다★.

여기서 못박는 것은 **네 방향**이다.
  · 꼴이 어긋난 값은 `pv.attempts` 를 ★0 올린다★ · 해시 대조를 ★0회★ 한다
  · ★여섯 자 숫자인 값은 종전과 한 글자도 다르지 않다★(추측 공격은 그대로 깎인다)
  · 앞문의 자릿수는 ⟪코드를 내는 자리⟫ 와 ★같은 한 벌★ 이다(갈라질 자리 0곳)
  · 새 어휘 0단어 — 문장은 앱이 이미 읽는 그 줄 그대로다
"""
import re

import pytest
from fastapi.testclient import TestClient

from app.api.routes import auth as auth_routes
from app.api.routes import password_reset as pr_routes

PATH = "/api/auth/phone-verify/confirm"
PHONE = "01012345678"
GOOD = "123456"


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
    """해시 대조를 갈아 끼운다 — ★몇 번 불렸는지★ 가 이 시험의 핵이다."""
    box = {"calls": []}

    def _fake(code, hashed):
        box["calls"].append((code, hashed))
        return hashed == "hash::" + code

    monkeypatch.setattr(auth_routes, "verify_password", _fake)
    return box


# 서버가 맞다고 할 수 없는 꼴 — 고객 손에서 실제로 나오는 것들이다
BAD_CODES = [
    "",                 # 빈 칸(구버전 앱·직접 호출)
    "   ",              # 공백만
    "12345",            # 한 자를 덜 쳤다
    "1234567",          # 한 자를 더 쳤다
    "12 34 56",         # 문자 앱에서 긁어 붙였다
    "123-456",          # 하이픈이 섞였다
    "코드: 123456",      # 라벨까지 긁어 붙였다
    "１２３４５６",        # 전각 숫자(`isdigit()` 는 True 다)
    "abcdef",           # 글자
    "12345a",           # 섞였다
]


# ── 꼴이 어긋난 값은 기회를 깎지 않는다 ──────────────────────────────────────
@pytest.mark.parametrize("bad", BAD_CODES)
def test_꼴이_어긋난_값은_400이다(client, verify, bad):
    r = client.post(PATH, json={"phone": PHONE, "code": bad})
    assert r.status_code == 400


@pytest.mark.parametrize("bad", BAD_CODES)
def test_꼴이_어긋난_값은_시도_횟수를_0_올린다(client, verify, db, pv, bad):
    client.post(PATH, json={"phone": PHONE, "code": bad})
    assert pv.attempts == 0
    assert db.commits == 0


@pytest.mark.parametrize("bad", BAD_CODES)
def test_꼴이_어긋난_값은_해시_대조를_0회_한다(client, verify, bad):
    client.post(PATH, json={"phone": PHONE, "code": bad})
    assert verify["calls"] == []


@pytest.mark.parametrize("bad", BAD_CODES)
def test_꼴이_어긋난_값은_DB를_0번_본다(client, verify, db, bad):
    """이 번호의 인증 요청 유무를 ★밝히지 않는다★ — 종전보다 덜 말한다."""
    client.post(PATH, json={"phone": PHONE, "code": bad})
    assert db.queries == 0


@pytest.mark.parametrize("bad", BAD_CODES)
def test_꼴이_어긋난_값은_인증을_안_시켜_준다(client, verify, pv, bad):
    client.post(PATH, json={"phone": PHONE, "code": bad})
    assert pv.verified is False


def test_꼴이_어긋난_값에_앱이_이미_읽는_그_줄을_돌려준다(client, verify):
    r = client.post(PATH, json={"phone": PHONE, "code": "12345"})
    assert r.json()["detail"] == "SMS로 받은 인증번호 6자리를 입력해주세요."


def test_새_어휘_0단어_한_벌을_그대로_쓴다():
    """문장·자릿수는 `password_reset` 이 세운 그 한 벌이다(베낀 글자 0개)."""
    assert auth_routes._PHONE_VERIFY_CODE_SHAPE_FAULT is pr_routes._PHONE_CODE_SHAPE_FAULT
    assert auth_routes._phone_code_looks_issued is pr_routes._code_looks_issued
    assert auth_routes.PHONE_VERIFY_CODE_LEN == pr_routes.RESET_CODE_LEN == 6


# ── 여섯 자 숫자는 종전과 한 글자도 다르지 않다 ──────────────────────────────
def test_맞는_인증번호는_종전처럼_인증된다(client, verify, db, pv):
    r = client.post(PATH, json={"phone": PHONE, "code": GOOD})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and body["verified"] is True
    assert pv.verified is True
    assert pv.attempts == 1          # 종전과 같다 — 대조 전에 하나 올린다
    assert len(verify["calls"]) == 1


def test_틀린_여섯_자는_종전처럼_기회를_깎는다(client, verify, db, pv):
    """★추측 공격은 이 조각이 풀어 주지 않는다★ — 여섯 자면 종전 그대로다."""
    r = client.post(PATH, json={"phone": PHONE, "code": "999999"})
    assert r.status_code == 400
    assert r.json()["detail"] == "인증번호가 일치하지 않습니다."
    assert pv.attempts == 1
    assert db.commits == 1
    assert len(verify["calls"]) == 1


def test_앞뒤_공백은_종전처럼_다듬어_통과한다(client, verify, pv):
    """앱이 `trim` 해 보내던 그 꼴 — 새로 막히는 고객 0명."""
    r = client.post(PATH, json={"phone": PHONE, "code": f"  {GOOD}  "})
    assert r.status_code == 200
    assert pv.verified is True


def _post_with(pv_obj, code):
    from main import app
    from app.db.database import get_db
    db = _FakeDb(pv_obj)
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as c:
            return c.post(PATH, json={"phone": PHONE, "code": code})
    finally:
        app.dependency_overrides.clear()


def test_시도_다섯이_찬_회는_종전처럼_429다(verify):
    r = _post_with(_Pv(attempts=5), GOOD)
    assert r.status_code == 429
    assert "시도 횟수" in r.json()["detail"]


def test_만료된_회는_종전처럼_400이다(verify):
    r = _post_with(_Pv(minutes_left=-1), GOOD)
    assert r.status_code == 400
    assert "만료" in r.json()["detail"]


def test_인증_요청이_0건인_회는_종전처럼_먼저_하라고_말한다(verify):
    """꼴이 맞는 값에서는 그 갈림이 종전 그대로다."""
    r = _post_with(None, GOOD)
    assert r.status_code == 400
    assert r.json()["detail"] == "인증 요청을 먼저 진행하세요."


# ── 앞문의 자릿수가 ⟪코드를 내는 자리⟫ 와 같은 한 벌이다 ────────────────────
def test_request_가_내는_코드는_언제나_앞문을_지난다():
    """`request` 의 그 식을 ★소스에서 읽어★ 1,000회 돌려 앞문에 견준다."""
    import inspect
    import secrets
    src = inspect.getsource(auth_routes.phone_verify_request)
    assert "randbelow(10 ** PHONE_VERIFY_CODE_LEN)" in src, "코드 생성식이 바뀌었다"
    n = auth_routes.PHONE_VERIFY_CODE_LEN
    for _ in range(1000):
        code = f"{secrets.randbelow(10 ** n):0{n}d}"
        assert auth_routes._phone_code_looks_issued(code), code


def test_자릿수가_바뀌면_둘이_함께_바뀐다():
    """`:06d` 를 손박지 않았다 — 생성식·앞문이 같은 상수를 읽는다."""
    import inspect
    src = inspect.getsource(auth_routes.phone_verify_request)
    code_lines = [ln for ln in src.splitlines() if not ln.lstrip().startswith("#")]
    assert ":06d" not in "\n".join(code_lines)
    assert re.search(r"PHONE_VERIFY_CODE_LEN\}d\}", src)


def test_값은_종전과_같다():
    assert 10 ** auth_routes.PHONE_VERIFY_CODE_LEN == 1_000_000
