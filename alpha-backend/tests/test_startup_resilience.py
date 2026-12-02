"""기동 내구성 회귀 고정 — 2026-08-09 백엔드 전면 무응답 사후조치.

★증상★
    밖에서 보면 DNS·TCP·TLS 는 전부 붙고 요청도 나가는데 **응답이 0바이트**.
    3분을 기다려도 한 바이트도 오지 않았다. keepalive 크론은 "실패" 메일만
    반복했고, 로그에는 아무것도 남지 않았다(로그를 남길 기회조차 없이 멈춰 있었다).

★원인 — 기동(lifespan)이 서비스를 열기 전에 죽거나 멈추는 경로 3개★

  ① Postgres 접속에 타임아웃이 없었다.
     psycopg2 는 `connect_timeout` 을 주지 않으면 **무한정 기다린다.**
     lifespan 이 서비스를 열기 전에 `Base.metadata.create_all(bind=engine)` 로
     DB 에 붙으므로, DB 호스트가 응답하지 않으면(무료 Postgres 만료·삭제·네트워크
     단절) 기동이 그 자리에서 영원히 멈추고 포트조차 열리지 않는다.

  ② `main.py` 가 `logger` 를 정의하지 않고 썼다.
     소유자 계정 승격 부트스트랩의
         except Exception as _e:
             logger.warning(...)        ← NameError
     는 "실패해도 무해하게 넘기려던" 핸들러가 스스로 터지는 구조였다.
     DB 조회가 실패하는 순간 lifespan 이 NameError 로 죽어 앱이 뜨지 않는다.

  ③ DB 초기화 실패가 곧 기동 실패였다.
     DB 가 없으면 앱이 아예 안 뜨니 **무엇이 문제인지 밖에서 알 수 없었다.**

★수정★ 접속에 상한을 두고, DB 초기화 실패를 잡아 기동은 계속하며,
       `/health` 가 degraded + 사유를 말한다. 죽더라도 **빨리, 이유를 남기고**.
"""

import logging

import pytest


# ── ① 접속 타임아웃 ────────────────────────────────────────────────────────

class TestDbConnectTimeout:
    def test_default_timeout_is_bounded(self):
        from app.db.database import DB_CONNECT_TIMEOUT_SEC

        assert 0 < DB_CONNECT_TIMEOUT_SEC <= 60, "접속 대기에 상한이 있어야 한다"

    @pytest.mark.parametrize(
        "url",
        ["postgresql://u:p@dead-host:5432/db",
         "postgresql+psycopg2://u:p@h/db",
         "postgres://u:p@h/db"],
    )
    def test_postgres_always_gets_connect_timeout(self, url):
        """★핵심★ Postgres 로 붙을 때 connect_timeout 이 반드시 실려야 한다."""
        from app.db.database import build_engine_kwargs

        kw = build_engine_kwargs(url)
        assert kw["connect_args"]["connect_timeout"] > 0
        assert kw["pool_pre_ping"] is True

    def test_sqlite_keeps_check_same_thread(self):
        """SQLite 경로는 그대로 — connect_timeout 은 psycopg2 전용 인자다."""
        from app.db.database import build_engine_kwargs

        kw = build_engine_kwargs("sqlite:///./alpha.db")
        assert kw["connect_args"]["check_same_thread"] is False
        assert "connect_timeout" not in kw["connect_args"], "SQLite 에 넘기면 TypeError"

    def test_timeout_is_overridable(self):
        from app.db.database import build_engine_kwargs

        kw = build_engine_kwargs("postgresql://u:p@h/db", connect_timeout=3)
        assert kw["connect_args"]["connect_timeout"] == 3

    def test_live_engine_has_the_guard(self):
        """실제로 만들어진 엔진 인자에도 적용됐는지."""
        from app.db.database import _engine_kwargs, _is_sqlite

        if not _is_sqlite:
            assert _engine_kwargs["connect_args"]["connect_timeout"] > 0


# ── ② logger 미정의 ────────────────────────────────────────────────────────

class TestMainLoggerDefined:
    def test_logger_exists(self):
        """★핵심★ except 핸들러가 NameError 로 터지면 기동이 죽는다."""
        import main

        assert hasattr(main, "logger"), "main.logger 가 없으면 lifespan 이 NameError 로 죽는다"
        assert isinstance(main.logger, logging.Logger)

    def test_logger_calls_do_not_raise(self):
        import main

        main.logger.warning("[test] 기동 경로에서 쓰이는 호출 형태 %s", "확인")
        main.logger.critical("[test] %s", "확인")


# ── ③ /health 가 사유를 말한다 ─────────────────────────────────────────────

class TestHealthReportsHonestly:
    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient

        import main

        with TestClient(main.app) as c:
            yield c

    def test_ok_when_db_ready(self, client):
        import main

        main.app.state.db_ready = True
        body = client.get("/health").json()
        assert body["status"] == "ok"
        assert body["db"] == "ok"

    def test_degraded_when_startup_init_failed(self, client):
        """기동 초기화가 실패한 판은 표가 모자랄 수 있다 — 닿아도 'ok' 가 아니다.

        ★단 「DB 가 죽었다」고는 말하지 않는다(§178)★ 지금 닿고 있으면 `db` 는
        `ok` 다. 종전에는 이 갈래가 `db:"error"` 로 굳어, DB 가 살아난 뒤에도
        재배포 전까지 들어올 수 있는 고객에게 「못 들어온다」고 말했다.
        """
        import main

        main.app.state.db_ready = False
        main.app.state.db_error = "OperationalError: could not connect"
        try:
            body = client.get("/health").json()
            assert body["status"] == "degraded"
            assert body["db_init"] == "error"
            assert body["db"] == "ok"          # 시험 DB 는 실제로 닿는다
            assert "could not connect" in body["reason"]
            assert "재배포" in body["reason"]   # 무엇을 하면 되는지까지 말한다
        finally:
            main.app.state.db_ready = True

    def test_reason_absent_when_healthy(self, client):
        import main

        main.app.state.db_ready = True
        assert "reason" not in client.get("/health").json()

    def test_health_is_public(self, client):
        """keepalive 크론이 토큰 없이 부를 수 있어야 한다."""
        assert client.get("/health").status_code == 200


# ── ④ ★핵심★ `db` 칸은 «기동 때 한 번» 이 아니다 (2026-09-24 · 조각 ᵈʳᵛ-ʰᵐᵗʳ) ──
#
# 종전 `/health` 는 `app.state.db_ready` 만 읽었고, 그 값을 쓰는 자리는 기동 갈래
# 둘뿐이었다 — **갱신하는 자리가 0곳**이다. 그래서 DB 가 기동 «뒤에» 죽으면
# `status:"ok"`·`db:"ok"` 를 계속 냈고, 정확히 그 두 칸을 보는 30분 감시가
# **고객이 로그인을 못 하는 사흘 동안 초록이었다**(2026-09-22 Neon 쿼터 초과).

class TestHealthProbesDbEveryCall:
    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient

        import main

        with TestClient(main.app) as c:
            yield c

    @pytest.fixture
    def dead_db(self, monkeypatch):
        """기동은 성공했고, 그 «뒤에» DB 가 죽은 판."""
        import main
        from app.services.db_probe import DbProbe

        reason = "OperationalError: (psycopg2.OperationalError) 쿼터 초과"
        main.app.state.db_ready = True
        monkeypatch.setattr(main, "probe_db", lambda *a, **k: DbProbe(False, reason))
        return reason

    def test_late_death_is_reported(self, client, dead_db):
        body = client.get("/health").json()
        assert body["status"] == "degraded"
        assert body["db"] == "error"

    def test_late_death_carries_the_reason(self, client, dead_db):
        """사유를 버리면 관제에 남는 것은 참·거짓뿐이다 — 무엇을 해야 할지 모른다."""
        assert dead_db in client.get("/health").json()["reason"]

    def test_startup_flag_alone_cannot_claim_ok(self, client, dead_db):
        """기동 판정이 `True` 여도 지금 못 닿으면 'ok' 가 아니다 — 이것이 핵심이다."""
        import main

        assert main.app.state.db_ready is True
        assert client.get("/health").json()["status"] != "ok"

    def test_healthy_call_says_both_facts(self, client):
        """닿고 있고 초기화도 끝난 판 — 두 칸이 다 ok 이고 사유는 없다."""
        import main

        main.app.state.db_ready = True
        body = client.get("/health").json()
        assert body["db"] == "ok" and body["db_init"] == "ok"
        assert body["status"] == "ok"
        assert "reason" not in body


class TestDbProbe:
    def test_ok_on_live_engine(self):
        from app.db.database import engine
        from app.services.db_probe import probe_db

        probe = probe_db(engine)
        assert probe.ok is True
        assert probe.error == ""

    def test_does_not_raise_when_db_is_dead(self):
        """★던지면 응답이 사라진다★ `/health` 가 부르는 자리라 예외는 사유가 된다."""
        from app.services.db_probe import probe_db

        class _DeadEngine:
            def connect(self):
                raise RuntimeError("connection to server failed: 쿼터 초과")

        probe = probe_db(_DeadEngine())
        assert probe.ok is False
        assert "RuntimeError" in probe.error      # 무엇이 났는지
        assert "쿼터 초과" in probe.error          # 원문을 버리지 않는다
