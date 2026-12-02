"""라우트가 못 잡은 **아무 예외**에도 고객이 한국어를 읽는다.

★무엇을 못박는가★
⑴ `OperationalError` 가 **아닌** 예외(실측된 갈래 = `AttributeError`)도
   **500 + JSON `detail`** 로 나간다. 종전: Starlette 기본 `text/plain`
   「Internal Server Error」 — 한국어 화면에 영어 한 줄.
⑵ 예외 **원문이 한 글자도** 고객 화면에 안 나간다(SQL·내부 경로가 섞일 수 있다).
⑶ 단정하지 않는다(§178) — 무엇이 왜 터졌는지 이 자리는 모른다.
⑷ ★DB 갈래를 가로채지 않는다★ `OperationalError` 는 여전히 **503** 이다.
   (판정이 두 벌이 되면 재시도해도 되는 회가 안 되는 회처럼 보인다.)
⑸ `HTTPException`(404 등)은 한 글자도 안 바뀐다.
"""
from __future__ import annotations

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.services.db_outage_text import DB_OUTAGE_STATUS, db_outage_message
from app.services.server_error_text import (
    ACTION_NOT_PROCESSED,
    SERVER_ERROR_STATUS,
    server_error_message,
)


# BACKLOG ᵈʳᵛ-h⁴ᵐ³ ① 이 실측한 그 갈래 — 계좌 행이 없는 고객의 `account.cash_balance`.
def _real_exc() -> AttributeError:
    return AttributeError("'NoneType' object has no attribute 'cash_balance'")


class TestMessage:
    def test_is_korean_sentence(self):
        assert ACTION_NOT_PROCESSED in server_error_message(_real_exc())

    def test_never_leaks_exception_text(self):
        """★원문은 서버 로그의 것이다★ 한 조각이라도 새면 안 된다."""
        msg = server_error_message(_real_exc())
        for leak in ("NoneType", "cash_balance", "object has no attribute"):
            assert leak not in msg, leak

    def test_class_name_is_the_only_reference(self):
        assert "(오류 종류: AttributeError)" in server_error_message(_real_exc())

    def test_does_not_assert_a_cause(self):
        """★§178★ 무엇이 왜 터졌는지 모른다 — 원인을 한 줄도 짓지 않는다."""
        msg = server_error_message(_real_exc())
        for claim in ("데이터베이스", "연결하지 못했", "일시적"):
            assert claim not in msg, claim

    def test_tells_the_customer_it_is_not_their_fault(self):
        msg = server_error_message(_real_exc())
        assert "고객님 설정 문제가 아닙니다." in msg
        assert "잠시 후 다시 시도해" in msg

    def test_status_is_500_not_503(self):
        """★단정하지 않는다★ 다시 눌러 될 일인지 모르는 채로 503 을 주면 그것이 단정이다."""
        assert SERVER_ERROR_STATUS == 500
        assert SERVER_ERROR_STATUS != DB_OUTAGE_STATUS

    def test_shares_the_first_sentence_with_the_db_branch(self):
        """두 갈래가 같은 말로 시작한다 — 글자가 갈리면 다른 일이 난 줄 안다."""
        db_exc = OperationalError("SELECT 1", {}, Exception("boom"))
        assert db_outage_message(db_exc).startswith(ACTION_NOT_PROCESSED)
        assert server_error_message(_real_exc()).startswith(ACTION_NOT_PROCESSED)


# ── 앱에 실제로 붙어 있는가 ──────────────────────────────────────────────────

_PROBE_PATH = "/api/__unhandled_probe__"
_DB_PROBE_PATH = "/api/__unhandled_db_probe__"
_HTTP_PROBE_PATH = "/api/__unhandled_http_probe__"


@pytest.fixture(scope="module")
def client():
    """실제 `main.app` 에 임시 라우트 셋을 걸고 그 자리로 찔러 본다.

    ★`raise_server_exceptions=False`★ `Exception` 핸들러는 응답을 보낸 **뒤**
    예외를 다시 던진다(그래야 서버 로그에 스택이 남는다). 그 재던짐을 그대로
    받으면 시험이 응답을 못 본다 — 운영의 uvicorn 은 로그만 남기고 응답은 이미 갔다.
    """
    from main import app

    @app.get(_PROBE_PATH)
    def _probe():  # pragma: no cover - 본문은 항상 터진다
        raise _real_exc()

    @app.get(_DB_PROBE_PATH)
    def _db_probe():  # pragma: no cover
        raise OperationalError("SELECT users.id FROM users", {}, Exception("boom"))

    @app.get(_HTTP_PROBE_PATH)
    def _http_probe():  # pragma: no cover
        raise HTTPException(status_code=404, detail="없습니다.")

    added = app.router.routes[-3:]
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c
    for r in added:
        app.router.routes.remove(r)


class TestWiredIntoApp:
    def test_returns_500_json_not_plaintext(self, client):
        r = client.get(_PROBE_PATH)
        assert r.status_code == 500
        assert r.headers["content-type"].startswith("application/json")
        assert r.json()["detail"] == server_error_message(_real_exc())

    def test_response_body_has_no_english_bare_phrase(self, client):
        """종전 고객 화면의 그 한 줄이 더는 안 나온다."""
        assert "Internal Server Error" not in client.get(_PROBE_PATH).text

    def test_response_body_never_leaks_the_attribute(self, client):
        assert "cash_balance" not in client.get(_PROBE_PATH).text

    def test_db_branch_still_answers_503(self, client):
        """★판정을 두 벌로 만들지 않았다★ DB 갈래는 종전 그대로 503 이다."""
        r = client.get(_DB_PROBE_PATH)
        assert r.status_code == DB_OUTAGE_STATUS
        assert "데이터베이스" in r.json()["detail"]

    def test_http_exception_is_untouched(self, client):
        """404 는 한 글자도 안 바뀐다 — 이 핸들러가 삼키면 안 된다."""
        r = client.get(_HTTP_PROBE_PATH)
        assert r.status_code == 404
        assert r.json()["detail"] == "없습니다."
