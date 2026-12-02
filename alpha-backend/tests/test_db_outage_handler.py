"""DB 가 죽은 회에 고객이 읽는 것 — 영어 평문 대신 한국어 사유가 간다.

★무엇을 못박는가★
⑴ 라우트가 못 잡은 `OperationalError` 가 **503 + JSON `detail`** 로 나간다
   (종전: Starlette 기본 `500` + `text/plain` 「Internal Server Error」).
⑵ 예외 **원문이 한 글자도** 고객 화면에 안 나간다 — 이 갈래의 원문에는 DB 접속
   호스트·주소·요금제 문구가 통째로 들어 있다(2026-09-24 운영 실측).
⑶ 단정하지 않는다 — 「연결하지 못했습니다」라고 말하지 않는다. `OperationalError`
   는 잠금·연결 고갈에서도 나므로 이 자리에서 아는 것은 「끝까지 못 갔다」 하나다.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.services.db_outage_text import DB_OUTAGE_STATUS, db_outage_message


# 2026-09-24 운영 `/health` 가 실제로 실어 보낸 원문(그대로 옮겼다).
# 고객 화면에 나가면 안 되는 것이 무엇인지 이 문자열이 스스로 말한다.
_REAL_ORIG = (
    'connection to server at "ep-wandering-cherry-aywtx9ym-pooler.c-5.us-east-2.aws.neon.tech" '
    "(2600:1f16:1c2b:4114:3707:e566:b74b:792e), port 5432 failed: ERROR:  Your account or "
    "project has exceeded the quota. Upgrade your plan to increase limits."
)


def _real_exc() -> OperationalError:
    return OperationalError("SELECT users.id FROM users", {}, Exception(_REAL_ORIG))


class TestMessage:
    def test_is_korean_sentence(self):
        msg = db_outage_message(_real_exc())
        assert "요청을 처리하지 못했습니다." in msg
        assert "서버가 데이터베이스 작업을 끝내지 못했습니다." in msg

    def test_never_leaks_exception_text(self):
        """★원문은 서버 로그의 것이다★ 한 조각이라도 새면 안 된다."""
        msg = db_outage_message(_real_exc())
        for leak in ("neon.tech", "ep-wandering-cherry", "5432", "quota", "Upgrade your plan",
                     "SELECT", "2600:1f16"):
            assert leak not in msg, leak

    def test_class_name_is_the_only_reference(self):
        """운영자가 로그의 그 줄을 찾을 수 있게 클래스 이름만 붙인다."""
        assert "(오류 종류: OperationalError)" in db_outage_message(_real_exc())

    def test_does_not_assert_a_cause(self):
        """★§178★ 연결 실패라고 단정하지 않는다 — 잠금·연결 고갈에서도 나는 예외다."""
        assert "연결하지 못했" not in db_outage_message(_real_exc())

    def test_tells_the_customer_it_is_not_their_fault(self):
        """고객이 손댈 자리가 없다 — 그 사실과 다음에 할 일을 말한다."""
        msg = db_outage_message(_real_exc())
        assert "고객님 설정 문제가 아닙니다." in msg
        assert "잠시 후 다시 시도해" in msg

    def test_status_is_retryable(self):
        """500 이 아니라 503 — 「지금 못 한다」는 것이지 요청이 틀린 게 아니다."""
        assert DB_OUTAGE_STATUS == 503


# ── 앱에 실제로 붙어 있는가 ──────────────────────────────────────────────────

_PROBE_PATH = "/api/__db_outage_probe__"


@pytest.fixture(scope="module")
def client():
    """실제 `main.app` 에 임시 라우트를 하나 걸고 그 자리로 찔러 본다.

    라우트를 고쳐서 고친 것이 아니므로(핸들러는 앱 바깥이다) **어떤 경로든**
    같은 답이 나와야 한다 — 그것을 보이는 것이 이 픽스처의 목적이다.
    """
    from main import app

    @app.get(_PROBE_PATH)
    def _probe():  # pragma: no cover - 본문은 항상 터진다
        raise _real_exc()

    added = app.router.routes[-1]
    with TestClient(app) as c:
        yield c
    app.router.routes.remove(added)


class TestWiredIntoApp:
    def test_returns_503_json_not_plaintext_500(self, client):
        r = client.get(_PROBE_PATH)
        assert r.status_code == 503
        assert r.headers["content-type"].startswith("application/json")
        assert r.json()["detail"] == db_outage_message(_real_exc())

    def test_response_body_has_no_english_bare_phrase(self, client):
        """종전 고객 화면의 그 한 줄이 더는 안 나온다."""
        assert "Internal Server Error" not in client.get(_PROBE_PATH).text

    def test_response_body_never_leaks_the_host(self, client):
        assert "neon.tech" not in client.get(_PROBE_PATH).text
