"""조건검색이 시세 데이터 장애로 멈출 때 고객 화면에 나가는 말.

★왜 이 파일이 있는가(2026-09-07 실측)★

`condition_search.py` 의 스캔 갈래는 외부 데이터 장애를 이렇게 내보냈다 —

    raise HTTPException(503, f"조건검색 데이터 연결 안 됨: {e}")

부르는 쪽이 PC 조건검색 화면(`ConditionSearchPanel.tsx:358` →
`조건검색 실패: ${apiErrorText(...)}`)이고 `apiErrorText` 는 서버 `detail` 을
**그대로** 싣는다. 그래서 고객이 읽던 것은 파이썬 예외 원문이었다. 게다가 이
자리에는 `logger` 가 한 줄도 없어 원문이 **서버에는 안 남고 고객 화면에만** 갔다.

여기서 못박는 것 —
- 예외 **원문**(`str(e)`)이 응답에 실리지 않는다. 클래스 이름만 참조로 붙는다.
- 갈래 판정은 `upstream_error_kind()` **한 벌**을 그대로 쓴다.
- 조건검색에는 고객 자격증명이 없으므로 「거래소에서 API 키를 확인하라」는 말이
  **나오지 않는다**(그 화면에서는 거짓 안내다).
- 규칙이 어긋난 400 갈래의 문장은 **종전 그대로**다(고객이 넣은 값을 짚어 준다).
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai import condition_engine
from app.services.upstream_error_text import (
    AUTH_HINT,
    DATA_AUTH_HINT,
    data_source_error_message,
)


# ═════════════════════════════════════════════════════════════════════════════
# 1) 순수 함수 — 갈래별로 무엇을 말하고 무엇을 안 말하는가
# ═════════════════════════════════════════════════════════════════════════════
class _Boom(Exception):
    pass


class AuthenticationError(Exception):
    pass


SECRET_LOOKING = (
    "https://api.upbit.com/v1/candles?access_key=SHOULD_NOT_LEAK&market=KRW-BTC"
)


class TestDataSourceErrorMessage:
    def test_timeout_says_no_answer_not_wrong_key(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", TimeoutError(SECRET_LOOKING))
        assert "제한 시간" in msg
        # ★단정하지 않는다★ 답이 늦은 것은 '키가 틀린 것' 이 아니다.
        assert "API 키" not in msg

    def test_connection_error_is_not_called_a_key_problem(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", ConnectionError(SECRET_LOOKING))
        assert "연결하지 못했습니다" in msg
        assert "API 키" not in msg

    def test_raw_exception_text_is_never_carried(self):
        """무슨 갈래든 예외 **원문**은 응답 문장에 들어가지 않는다."""
        for exc in (TimeoutError(SECRET_LOOKING), ConnectionError(SECRET_LOOKING), _Boom(SECRET_LOOKING)):
            msg = data_source_error_message("조건검색을 실행하지 못했습니다.", exc)
            assert "SHOULD_NOT_LEAK" not in msg
            assert "api.upbit.com" not in msg

    def test_class_name_is_kept_as_the_only_reference(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", _Boom("x"))
        assert "(오류 종류: _Boom)" in msg

    def test_unknown_kind_does_not_invent_a_reason(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", _Boom("invalid_access_key"))
        # message 낱말을 뒤지지 않는다 — 'invalid_access_key' 가 들어 있어도 auth 가 아니다.
        assert "시세 데이터를 불러오지 못했습니다." in msg
        assert DATA_AUTH_HINT not in msg

    def test_auth_kind_does_not_tell_customer_to_check_their_keys(self):
        """★거래소 문구를 그대로 쓰지 않는다★ 조건검색엔 고객 키가 없다."""
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", AuthenticationError("nope"))
        assert DATA_AUTH_HINT in msg
        assert AUTH_HINT not in msg          # 「거래소에서 API 키·시크릿…」 은 여기선 거짓 안내다
        assert "API 키" not in msg

    def test_tail_is_used_outside_auth_branch(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", TimeoutError(), tail="잠시 후 다시 시도해 주세요.")
        assert msg.endswith("(오류 종류: TimeoutError)")
        assert "잠시 후 다시 시도해 주세요." in msg

    def test_auth_branch_replaces_tail(self):
        msg = data_source_error_message("조건검색을 실행하지 못했습니다.", AuthenticationError(), tail="화면을 새로고침해 주세요.")
        assert "화면을 새로고침해 주세요." not in msg
        assert DATA_AUTH_HINT in msg


# ═════════════════════════════════════════════════════════════════════════════
# 2) 라우트 — 실제로 고객에게 나가는 본문
# ═════════════════════════════════════════════════════════════════════════════
from app.db.database import Base, get_db  # noqa: E402
from app.api.deps import get_current_user  # noqa: E402
from app.models.models import User  # noqa: E402
from app.models.condition_models import UserCondition  # noqa: E402,F401
from app.api.routes.condition_search import router as condition_router  # noqa: E402


@pytest.fixture()
def api_ctx():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    u1 = User(username="cond_err_user", email="cond_err@test.local", hashed_password="x", is_active=True)
    session.add(u1)
    session.commit()
    session.refresh(u1)

    app = FastAPI()
    app.include_router(condition_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: u1

    yield {"client": TestClient(app, raise_server_exceptions=False), "user": u1}
    session.close()


VALID_RULES = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]


def _scan_raising(exc):
    async def _fake(*args, **kwargs):
        raise exc
    return _fake


class TestScanRouteErrorBody:
    def test_data_outage_does_not_leak_the_exception_text(self, api_ctx, monkeypatch):
        monkeypatch.setattr(
            condition_engine, "scan", _scan_raising(ConnectionError(SECRET_LOOKING))
        )
        r = api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert r.status_code == 503
        detail = r.json()["detail"]
        assert "SHOULD_NOT_LEAK" not in detail
        assert "api.upbit.com" not in detail
        assert "조건검색을 실행하지 못했습니다." in detail
        assert "시세 데이터 서버에 연결하지 못했습니다." in detail
        assert "(오류 종류: ConnectionError)" in detail

    def test_customer_is_told_their_condition_is_not_the_problem(self, api_ctx, monkeypatch):
        monkeypatch.setattr(condition_engine, "scan", _scan_raising(TimeoutError()))
        r = api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert r.status_code == 503
        assert "조건식 검증은 통과했습니다" in r.json()["detail"]

    def test_no_false_key_advice_on_this_screen(self, api_ctx, monkeypatch):
        monkeypatch.setattr(condition_engine, "scan", _scan_raising(AuthenticationError("x")))
        r = api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert r.status_code == 503
        assert "API 키" not in r.json()["detail"]

    def test_raw_text_now_goes_to_the_server_log(self, api_ctx, monkeypatch, caplog):
        """원문을 화면에서 걷어내면서 **버리지는 않았다** — 운영자는 로그에서 본다."""
        monkeypatch.setattr(condition_engine, "scan", _scan_raising(ConnectionError(SECRET_LOOKING)))
        with caplog.at_level("ERROR", logger="app.api.routes.condition_search"):
            api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert "SHOULD_NOT_LEAK" in caplog.text

    def test_rule_error_branch_is_unchanged(self, api_ctx, monkeypatch):
        """★400 갈래는 손대지 않았다★ 고객이 넣은 값을 짚어 주는 문장이다."""
        monkeypatch.setattr(
            condition_engine, "scan", _scan_raising(ValueError("universe 는 ['all'] 중 하나여야 합니다"))
        )
        r = api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert r.status_code == 400
        assert r.json()["detail"] == "universe 는 ['all'] 중 하나여야 합니다"
