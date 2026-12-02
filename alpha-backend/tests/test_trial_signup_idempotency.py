"""가입 재전송 멱등 — 같은 키로 두 번 들어온 가입이 두 번 처리되지 않는지.

★무엇을 재는가★ 폰은 답이 20초 안에 안 오면 같은 가입 POST 를 한 번 더 보낸다
(`RESEND_SAFE_PATHS`). 그 2차가 「이미 사용 중인 아이디입니다」로 거절되면 계정은
만들어졌는데 고객은 실패로 읽는다. 여기서 못박는 것은 **판정이 아니라 배선**이다 —
라우트가 실제로 core 를 한 번만 부르고 1차의 토큰을 그대로 돌려주는지 센다.

★DB 를 건드리지 않는다★ core 를 대신 세워 호출 횟수만 센다(운영 데이터 0건).
"""
import threading
import time

import pytest

from app.api.routes import auth as auth_mod
from app.api.routes.auth import TrialSignup
from app.services import signup_idempotency as idem


@pytest.fixture(autouse=True)
def _clean():
    idem.reset()
    yield
    idem.reset()


def _body(**kw):
    base = dict(
        full_name="홍길동", phone="010-1111-2222",
        username="tester01", password="pw1234", consent=True,
    )
    base.update(kw)
    return TrialSignup(**base)


class _Token:
    """TokenResponse 자리 — 라우트는 이 값을 그대로 흘려보내기만 한다."""
    def __init__(self, n):
        self.n = n


def _stub_core(monkeypatch, *, delay=0.0, fail=None):
    calls = []

    def fake(data, request, db):
        calls.append(data.username)
        if delay:
            time.sleep(delay)
        if fail is not None:
            raise fail
        return _Token(len(calls))

    monkeypatch.setattr(auth_mod, "_trial_signup_core", fake)
    return calls


class TestKeyGate:
    def test_키가_없으면_종전대로_매번_처리된다(self, monkeypatch):
        calls = _stub_core(monkeypatch)
        auth_mod.trial_signup(_body(), None, None)
        auth_mod.trial_signup(_body(), None, None)
        assert len(calls) == 2

    @pytest.mark.parametrize("bad", ["", "   ", "short7c", None, 12345, "x" * 129])
    def test_못_쓸_키는_없는_것으로_본다(self, monkeypatch, bad):
        """짧은 키는 우연히 겹칠 수 있다 — 남의 토큰이 나가느니 종전 동작이 낫다."""
        calls = _stub_core(monkeypatch)
        assert idem.normalize_key(bad) is None
        auth_mod.trial_signup(_body(idempotency_key=bad if isinstance(bad, str) else None), None, None)
        auth_mod.trial_signup(_body(idempotency_key=bad if isinstance(bad, str) else None), None, None)
        assert len(calls) == 2

    def test_공백은_다듬어_같은_키로_본다(self):
        assert idem.normalize_key("  abcdefgh  ") == "abcdefgh"


class TestResend:
    def test_같은_키_두_번이면_한_번만_처리하고_같은_토큰을_준다(self, monkeypatch):
        calls = _stub_core(monkeypatch)
        k = "idem-key-0001"
        first = auth_mod.trial_signup(_body(idempotency_key=k), None, None)
        second = auth_mod.trial_signup(_body(idempotency_key=k), None, None)
        assert len(calls) == 1
        assert second is first

    def test_키가_다르면_각자_처리된다(self, monkeypatch):
        calls = _stub_core(monkeypatch)
        auth_mod.trial_signup(_body(idempotency_key="idem-key-0001"), None, None)
        auth_mod.trial_signup(_body(idempotency_key="idem-key-0002"), None, None)
        assert len(calls) == 2

    def test_키가_같아도_아이디가_다르면_남의_토큰을_주지_않는다(self, monkeypatch):
        """클라이언트가 키를 잘못 재사용해도 다른 사람의 토큰이 나가면 안 된다."""
        calls = _stub_core(monkeypatch)
        k = "idem-key-0001"
        first = auth_mod.trial_signup(_body(idempotency_key=k), None, None)
        other = auth_mod.trial_signup(_body(idempotency_key=k, username="other99"), None, None)
        assert len(calls) == 2
        assert other is not first

    def test_1차가_실패했으면_붙잡지_않아_2차는_평소대로_간다(self, monkeypatch):
        """실패를 재생하면 「원래 안 되는 것」으로 굳는다 — 성공만 기억한다(§178)."""
        from fastapi import HTTPException
        k = "idem-key-0001"
        _stub_core(monkeypatch, fail=HTTPException(400, "휴대폰 본인인증을 먼저 완료해주세요."))
        with pytest.raises(HTTPException):
            auth_mod.trial_signup(_body(idempotency_key=k), None, None)
        calls = _stub_core(monkeypatch)   # 이번엔 성공하는 core 로 갈아끼운다
        token = auth_mod.trial_signup(_body(idempotency_key=k), None, None)
        assert len(calls) == 1
        assert token is not None


class TestConcurrent:
    def test_1차가_아직_처리_중일_때_들어온_2차는_기다렸다_같은_토큰을_받는다(self, monkeypatch):
        """★재전송은 1차가 «끝나기 전»에 온다★ 끝난 뒤에만 막으면 소용이 없다."""
        calls = _stub_core(monkeypatch, delay=0.3)
        k = "idem-key-0001"
        out = {}

        def run(tag):
            out[tag] = auth_mod.trial_signup(_body(idempotency_key=k), None, None)

        t1 = threading.Thread(target=run, args=("a",))
        t2 = threading.Thread(target=run, args=("b",))
        t1.start()
        time.sleep(0.05)   # 1차가 core 안에 들어간 뒤 2차가 온다
        t2.start()
        t1.join(5)
        t2.join(5)
        assert len(calls) == 1
        assert out["a"] is out["b"]

    def test_기다림이_한도를_넘으면_멱등을_포기하고_평소_경로로_간다(self, monkeypatch):
        """없는 결과를 지어내지 않는다 — 요청 자체는 오늘과 똑같이 처리된다."""
        monkeypatch.setattr(idem, "WAIT_SEC", 0.05)
        calls = _stub_core(monkeypatch, delay=0.4)
        k = "idem-key-0001"
        out = {}

        def run(tag):
            out[tag] = auth_mod.trial_signup(_body(idempotency_key=k), None, None)

        t1 = threading.Thread(target=run, args=("a",))
        t1.start()
        time.sleep(0.05)
        run("b")
        t1.join(5)
        assert len(calls) == 2          # 포기했으므로 2차도 그냥 처리됐다
        assert out["b"] is not out["a"]


class TestStore:
    def test_만료된_기억은_버린다(self, monkeypatch):
        """★시계가 아니라 «규칙» 을 잰다★ (2026-09-17 실측)

        종전에는 `TTL_SEC = 0.0` 으로 두고 `time.sleep(0.01)` 로 시간을 흘려
        만료를 만들었다. 그런데 만료 판정은 `time.monotonic()` 으로 하는데,
        **윈도우에서 그 시계의 해상도는 15.625ms** 다(`time.get_clock_info`).
        10ms 를 자도 시계가 **한 눈금도 안 움직일 수 있다** — 이 PC 에서
        3,000번 중 **1,006번** 그랬다. 그러면 `now - created > 0.0` 이 거짓이라
        만료로 안 잡히고 시험이 터진다. 실제로 09-16 16:11 전수에서 이 시험
        하나만 실패했다(나머지 9,770개 통과).

        TTL 을 **음수**로 두면 「이미 지난 것」이 시계와 무관하게 참이 된다 —
        재려던 것(만료된 기억은 버린다)은 그대로 재고, 시계에는 기대지 않는다.
        """
        monkeypatch.setattr(idem, "TTL_SEC", -1.0)
        with idem.slot("idem-key-0001") as s:
            s.store("tester01", "T1")
        # 만료분 청소는 다른 키를 한 번 지날 때 일어난다(종전 그대로).
        with idem.slot("idem-key-0002"):
            pass
        with idem.slot("idem-key-0001") as s:
            assert s.cached_for("tester01") is None

    def test_None_은_붙잡지_않는다(self):
        with idem.slot("idem-key-0001") as s:
            s.store("tester01", None)
        with idem.slot("idem-key-0001") as s:
            assert s.cached_for("tester01") is None
