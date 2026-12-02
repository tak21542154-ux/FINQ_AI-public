"""`GET /api/health/ready` 의 DB 핑이 `db_probe.probe_db` 한 벌로 묶였는지 (조각 `ᵈʳᵛ-ʰᵐᵗʳ¹`).

★지어낸 문제가 아니다★ 이 라우트는 전에 자기 안에 `engine.connect()` + `SELECT 1`
사본을 따로 들고 있었다(루트 `/health` 가 쓰는 `probe_db`와 같은 질의를 두 번
적어 둔 것). PC·폰 로그인 배너(`backendReadyNote`)는 `checks.database` 가
정확히 `"ok"` 인지만 보므로, 이 시험은 그 글자 모양이 **한 글자도 안 바뀌었음**을
못 박는다.
"""
from fastapi.testclient import TestClient

import main
from app.services.db_probe import DbProbe


class TestHealthReadyUsesSharedDbProbe:
    def _client(self):
        return TestClient(main.app)

    def test_db_ok_reports_plain_ok(self, monkeypatch):
        import app.api.routes.health as health_route

        monkeypatch.setattr(health_route, "probe_db", lambda: DbProbe(True, "", ""))
        res = self._client().get("/api/health/ready")
        body = res.json()
        assert body["checks"]["database"] == "ok"
        assert res.status_code == 200

    def test_db_down_reports_class_name_only(self, monkeypatch):
        """★원문을 밖으로 내보내지 않는다★ 접속 호스트·요금제 문구가 든 `error` 는
        고객 화면으로 가는 이 라우트에 실리면 안 된다 — `error_type`(클래스 이름)만."""
        import app.api.routes.health as health_route

        reason = (
            "OperationalError: (psycopg2.OperationalError) FATAL: quota exceeded "
            "host=ep-xyz.aws.neon.tech"
        )
        monkeypatch.setattr(
            health_route, "probe_db",
            lambda: DbProbe(False, reason, "OperationalError"),
        )
        res = self._client().get("/api/health/ready")
        body = res.json()
        assert body["checks"]["database"] == "fail: OperationalError"
        assert "quota exceeded" not in body["checks"]["database"]
        assert "neon.tech" not in body["checks"]["database"]
        assert res.status_code == 503

    def test_no_duplicate_select_1(self):
        """★사본이 돌아오지 않게 한다★ 이 라우트는 더는 제 안에 `SELECT 1` 을
        직접 들고 있지 않는다 — `db_probe.probe_db` 를 부른다."""
        import inspect

        import app.api.routes.health as health_route

        src = inspect.getsource(health_route.readiness)
        assert "SELECT 1" not in src
        assert "probe_db(" in src
