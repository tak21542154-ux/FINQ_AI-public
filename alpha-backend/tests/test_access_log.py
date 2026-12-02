"""AccessLog 접속(로그인) 감사 로그 테스트 (2026-07).

커버리지(최소 10):
  - 로그인 성공 시 'login' 기록 / 로그인 실패 시 'login_fail'(시도 아이디) 기록
  - ★원문 IP 미저장★ — 저장은 ip_prefix(앞2옥텟)만, 원문/해시가 응답에 안 나온다
  - device_type 파싱(mobile/desktop)
  - X-Forwarded-For(프록시) 우선 IP prefix
  - 기록 실패(record_access 예외)가 로그인을 절대 깨지 않음(best-effort)
  - 본인 조회 / 어드민 필터(event) / 비관리자 403 / 응답에 ip_hash 없음
  - token_refresh 기록
"""
from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime, timezone

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from unittest.mock import patch

from fastapi.testclient import TestClient

import main  # noqa: E402
from app.db.database import SessionLocal, engine, Base  # noqa: E402
from app.models.access_log import AccessLog  # noqa: E402
from app.api.routes.access_logs import record_access, ip_prefix, hash_ip  # noqa: E402

# 신규 테이블 보장(TestClient lifespan 미실행 케이스 대비).
Base.metadata.create_all(bind=engine)

client = TestClient(main.app)

_UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605 Mobile/15E148"
_UA_DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"


def _uniq(prefix: str = "acc") -> str:
    return f"{prefix}{uuid.uuid4().hex[:10]}"


def _logs_for(user_id=None, username_tried=None):
    db = SessionLocal()
    try:
        q = db.query(AccessLog)
        if user_id is not None:
            q = q.filter(AccessLog.user_id == user_id)
        if username_tried is not None:
            q = q.filter(AccessLog.username_tried == username_tried)
        return q.order_by(AccessLog.id.desc()).all()
    finally:
        db.close()


def _register(username: str, password: str = "pw12345"):
    r = client.post("/api/auth/register", json={
        "username": username,
        "email": f"{username}@test.local",
        "password": password,
        "full_name": "테스트",
    })
    assert r.status_code == 200, r.text
    return r.json()


# ─────────────────────────────────────────────────────────────────────────────
# 기록 헬퍼 단위 — IP 원문 미저장 / device 파싱 / prefix
# ─────────────────────────────────────────────────────────────────────────────
class TestRecordAccess:
    def test_login_records_row(self):
        uid = 970001
        rid = record_access(event="login", user_id=uid, ip="10.20.30.40", user_agent=_UA_DESKTOP)
        assert rid is not None
        rows = _logs_for(user_id=uid)
        assert rows and rows[0].event == "login"
        assert rows[0].created_at is not None

    def test_login_fail_records_username_tried(self):
        tried = _uniq("try")
        record_access(event="login_fail", user_id=None, username_tried=tried,
                      ip="10.0.0.1", user_agent=_UA_DESKTOP)
        rows = _logs_for(username_tried=tried)
        assert len(rows) == 1
        assert rows[0].event == "login_fail"
        assert rows[0].user_id is None

    def test_raw_ip_not_stored_only_prefix(self):
        """★원문 IP 는 어떤 컬럼에도 저장되지 않는다 — prefix(앞2옥텟)만.★"""
        uid = 970002
        raw = "203.0.113.77"
        record_access(event="login", user_id=uid, ip=raw, user_agent=_UA_DESKTOP)
        r = _logs_for(user_id=uid)[0]
        assert r.ip_prefix == "203.0.x.x"
        # 원문 IP 가 어느 문자열 컬럼에도 남아있으면 안 된다.
        stored = " ".join(str(v) for v in (r.ip_prefix, r.ip_hash, r.user_agent) if v)
        assert raw not in stored
        # 해시는 존재하되 원문과 다르다.
        assert r.ip_hash and r.ip_hash != raw

    def test_ip_prefix_helper(self):
        assert ip_prefix("1.2.3.4") == "1.2.x.x"
        assert ip_prefix(None) is None
        assert ip_prefix("") is None
        # IPv6 → 앞 2그룹만
        assert ip_prefix("2001:db8:85a3::8a2e").startswith("2001:db8")

    def test_device_type_parsing(self):
        uid_m, uid_d = 970003, 970004
        record_access(event="login", user_id=uid_m, ip="1.1.1.1", user_agent=_UA_MOBILE)
        record_access(event="login", user_id=uid_d, ip="1.1.1.1", user_agent=_UA_DESKTOP)
        assert _logs_for(user_id=uid_m)[0].device_type == "mobile"
        assert _logs_for(user_id=uid_d)[0].device_type == "desktop"

    def test_record_swallows_error_returns_none(self):
        """세션 오류가 나도 예외를 던지지 않고 None 반환(로그인 흐름 보호)."""
        class _Boom:
            def add(self, o):
                raise RuntimeError("boom-add")
            def commit(self):
                pass
            def rollback(self):
                pass
            def close(self):
                pass

        rid = record_access(_Boom(), event="login", user_id=1, ip="1.2.3.4")
        assert rid is None


# ─────────────────────────────────────────────────────────────────────────────
# 로그인 라우트 배선 — 성공/실패 기록 + best-effort
# ─────────────────────────────────────────────────────────────────────────────
class TestLoginWiring:
    def test_login_success_records_login_event(self):
        username = _uniq("ok")
        info = _register(username)
        uid = info["user_id"]
        r = client.post("/api/auth/login", json={"username": username, "password": "pw12345"},
                        headers={"X-Forwarded-For": "198.51.100.9, 10.0.0.1"})
        assert r.status_code == 200, r.text
        rows = [x for x in _logs_for(user_id=uid) if x.event == "login"]
        assert rows, "login 이벤트 미기록"
        # X-Forwarded-For 맨 앞(원 클라이언트) 기준 prefix
        assert rows[0].ip_prefix == "198.51.x.x"

    def test_login_fail_records_login_fail_event(self):
        username = _uniq("bad")
        info = _register(username)
        uid = info["user_id"]
        r = client.post("/api/auth/login", json={"username": username, "password": "WRONGpw"})
        assert r.status_code == 401
        fails = [x for x in _logs_for(user_id=uid) if x.event == "login_fail"]
        assert fails, "login_fail 이벤트 미기록"
        assert fails[0].username_tried == username  # 시도된 아이디 기록

    def test_record_failure_does_not_break_login(self):
        """record_access 가 예외를 던져도 로그인은 200(기록은 best-effort)."""
        username = _uniq("safe")
        _register(username)
        with patch("app.api.routes.access_logs.record_access",
                   side_effect=RuntimeError("boom")):
            r = client.post("/api/auth/login",
                            json={"username": username, "password": "pw12345"})
        assert r.status_code == 200, "기록 실패가 로그인을 깨면 안 된다"

    def test_refresh_records_token_refresh_event(self):
        username = _uniq("rf")
        info = _register(username)
        uid = info["user_id"]
        r = client.post("/api/auth/refresh", json={"refresh_token": info["refresh_token"]})
        assert r.status_code == 200, r.text
        assert any(x.event == "token_refresh" for x in _logs_for(user_id=uid))


# ─────────────────────────────────────────────────────────────────────────────
# 조회 API — 본인 / 어드민 필터 / 403 / ip_hash 미노출
# ─────────────────────────────────────────────────────────────────────────────
class TestAccessLogAPI:
    def test_my_access_logs_returns_own(self):
        # override_auth fixture 가 current_user.id=1 로 통과시킨다.
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        r = client.get("/api/access-logs?limit=5")
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 1
        # 본인 조회 응답에는 ip_prefix 만(원문/해시 없음)
        it = data["items"][0]
        assert "ip_prefix" in it
        assert "ip_hash" not in it
        assert "user_id" not in it  # 본인 뷰는 최소 정보

    def test_my_access_logs_device_filter(self):
        """[기기] 로 좁히면 그 기기 줄만 남는다 — 보안 화면의 첫 질문."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_MOBILE)
        r = client.get("/api/access-logs?device_type=mobile&limit=1000")
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) >= 1
        assert all(it["device_type"] == "mobile" for it in items)

    def test_my_access_logs_device_types_lists_only_present(self):
        """`device_types` 는 실제로 있는 값만 — 없는 갈래를 고르게 두지 않는다(§178)."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_MOBILE)
        r = client.get("/api/access-logs?limit=1")
        assert r.status_code == 200
        dts = r.json()["device_types"]
        assert "desktop" in dts and "mobile" in dts
        assert dts == sorted(set(dts), key=lambda d: (["desktop", "mobile", "tablet", "bot", "unknown"].index(d)
                                                      if d in ["desktop", "mobile", "tablet", "bot", "unknown"] else 9, d))
        # 이 계정에 한 건도 없는 기기는 목록에 없다(있으면 고를 때마다 반드시 0건).
        for d in dts:
            rr = client.get(f"/api/access-logs?device_type={d}&limit=1")
            assert rr.json()["total"] >= 1, d

    def test_my_access_logs_device_types_ignores_active_filters(self):
        """좁힌 뒤에도 [기기] 목록은 안 줄어든다 — 되돌아갈 칸이 사라지면 안 된다."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login_fail", user_id=1, ip="1.2.3.4", user_agent=_UA_MOBILE)
        wide = client.get("/api/access-logs?limit=1").json()["device_types"]
        narrow = client.get("/api/access-logs?device_type=mobile&event=login_fail&limit=1").json()["device_types"]
        assert narrow == wide

    # ── [구분] 갈래도 «실제로 있는 것만» 내려준다 (조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ) ──────────
    def test_my_access_logs_events_lists_only_present(self):
        """`events` 는 실제로 있는 구분만 — 고를 수 있는데 반드시 0건인 갈래를 없앤다(§178)."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login_fail", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        evs = client.get("/api/access-logs?limit=1").json()["events"]
        assert "login" in evs and "login_fail" in evs
        # ★핵심★ 목록에 뜬 갈래는 **하나도 빠짐없이** 0건이 아니다.
        for e in evs:
            assert client.get(f"/api/access-logs?event={e}&limit=1").json()["total"] >= 1, e

    def test_my_access_logs_events_ignores_active_filters(self):
        """좁힌 뒤에도 [구분] 목록은 안 줄어든다 — 되돌아갈 칸이 사라지면 안 된다."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login_fail", user_id=1, ip="1.2.3.4", user_agent=_UA_MOBILE)
        wide = client.get("/api/access-logs?limit=1").json()["events"]
        narrow = client.get("/api/access-logs?event=login_fail&device_type=mobile&limit=1").json()["events"]
        assert narrow == wide

    def test_my_access_logs_events_display_order(self):
        """차례는 `_EVENT_ORDER` 고정 — 표에 없는 값(`unknown`)은 뒤로 간다."""
        from app.api.routes.access_logs import _EVENT_ORDER
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="token_refresh", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        # VALID_EVENTS 밖의 값은 record_access 가 'unknown' 으로 적는다.
        record_access(event="made_up_event", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        evs = client.get("/api/access-logs?limit=1").json()["events"]
        assert "unknown" in evs
        assert evs.index("login") < evs.index("token_refresh") < evs.index("unknown")
        assert evs == sorted(
            evs,
            key=lambda e: (_EVENT_ORDER.index(e) if e in _EVENT_ORDER else len(_EVENT_ORDER), e),
        )

    def test_my_access_logs_events_respects_days(self):
        """`events` 는 기간을 적용한 뒤 센다 — [기기] 와 같은 기준이다."""
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        r = client.get("/api/access-logs?days=1&limit=1").json()
        assert "login" in r["events"]
        # 기간 안에 있는 갈래만 — 그 기간으로 좁혀도 0건이 아니다.
        for e in r["events"]:
            assert client.get(f"/api/access-logs?days=1&event={e}&limit=1").json()["total"] >= 1, e

    def test_admin_access_logs_event_filter(self):
        tag = _uniq("evt")
        record_access(event="login", user_id=1, ip="1.2.3.4", user_agent=_UA_DESKTOP)
        record_access(event="login_fail", user_id=1, username_tried=tag,
                      ip="1.2.3.4", user_agent=_UA_DESKTOP)
        r = client.get("/api/admin/access-logs?event=login_fail&limit=2000")
        assert r.status_code == 200
        items = r.json()["items"]
        assert items
        assert all(it["event"] == "login_fail" for it in items)

    def test_admin_response_has_no_ip_hash_or_raw_ip(self):
        raw = "192.0.2.55"
        record_access(event="login", user_id=1, ip=raw, user_agent=_UA_DESKTOP)
        r = client.get("/api/admin/access-logs?user_id=1&limit=50")
        assert r.status_code == 200
        body = r.text
        assert "ip_hash" not in body        # 해시 노출 금지
        assert raw not in body              # 원문 IP 노출 금지
        for it in r.json()["items"]:
            assert "ip_hash" not in it
            assert "ip_prefix" in it

    def test_admin_access_logs_forbidden_for_non_admin(self):
        """비관리자는 어드민 접속 로그 조회 403."""
        from app.api.deps import get_current_user
        from app.models.models import User
        non_admin = User()
        non_admin.id = 2
        non_admin.username = "member"
        non_admin.is_active = True
        non_admin.is_admin = False
        main.app.dependency_overrides[get_current_user] = lambda: non_admin
        try:
            r = client.get("/api/admin/access-logs")
            assert r.status_code == 403
        finally:
            main.app.dependency_overrides.pop(get_current_user, None)


# ─────────────────────────────────────────────────────────────────────────────
# Q-204 — cursor 기반 "더 보기": 페이지 요청 사이에 새 행이 limit 개 이상 쌓여도
# offset 과 달리 유실·중복이 없다. `event` 를 유니크 태그로 써서 이 계정의
# 다른 테스트 행과 섞이지 않게 격리한다(VALID_EVENTS 밖 값도 필터 자체는 받는다).
# ─────────────────────────────────────────────────────────────────────────────
class TestAccessLogCursorPagination:
    def _insert(self, tag: str, prefixes: list[str], ts: datetime) -> None:
        """지정한 시각(`ts`)으로 각 `ip_prefix` 당 1행을 직접 insert — 동시 발생(burst)을 흉내 낸다.

        본인 뷰(`_serialize_self`)는 `id` 를 안 돌려주므로, 행마다 다른 `ip_prefix` 를
        박아 응답에서 어느 행인지 구분한다(없으면 같은 시각의 모든 행이 응답상 완전히
        같은 dict 라 겹침·유실을 가려낼 수 없다).
        """
        db = SessionLocal()
        try:
            for p in prefixes:
                db.add(AccessLog(user_id=1, event=tag, ip_prefix=p, created_at=ts))
                db.commit()
        finally:
            db.close()

    def test_cursor_page_has_no_overlap_or_gap_despite_burst_between_requests(self):
        tag = _uniq("curtag")
        t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
        older5 = [f"9.9.{i}.x" for i in range(5)]
        self._insert(tag, older5, t0)  # id 오름차순 = older5 순서

        page1 = client.get(f"/api/access-logs?event={tag}&limit=2").json()
        assert page1["count"] == 2
        assert page1["next_cursor"] is not None
        page1_prefixes = [it["ip_prefix"] for it in page1["items"]]
        assert page1_prefixes == ["9.9.4.x", "9.9.3.x"]  # created_at 동일 → id desc 로 최신 insert 먼저

        # 더 보기 사이에 새 행이 limit(2) 이상 쌓인다(burst) — id 는 더 커서 맨 위로 온다.
        self._insert(tag, ["9.9.5.x", "9.9.6.x"], t0)

        # 옛 방식(offset)은 밀린 창 때문에 1페이지와 똑같은 2건을 다시 돌려준다 — Q-204 증상 재현.
        offset_page2 = client.get(f"/api/access-logs?event={tag}&limit=2&offset=2").json()
        assert offset_page2["items"] == page1["items"], "offset 경로는 하위호환 유지 — 이 증상이 그대로 있어야 cursor 의 필요성이 증명된다"

        # cursor 방식은 "마지막으로 본 행 다음부터"를 그대로 추적해 burst 와 무관하게 겹침·유실이 없다.
        cursor_page2 = client.get(f"/api/access-logs?event={tag}&limit=2&cursor={page1['next_cursor']}").json()
        assert [it["ip_prefix"] for it in cursor_page2["items"]] == ["9.9.2.x", "9.9.1.x"]
        assert cursor_page2["next_cursor"] is not None

        cursor_page3 = client.get(f"/api/access-logs?event={tag}&limit=2&cursor={cursor_page2['next_cursor']}").json()
        assert [it["ip_prefix"] for it in cursor_page3["items"]] == ["9.9.0.x"]
        assert cursor_page3["next_cursor"] is None  # limit 미달 — 더 없음

        # 세 cursor 페이지를 합치면 burst 전 5건과 정확히 같다(중복 0·유실 0).
        seen = page1_prefixes + ["9.9.2.x", "9.9.1.x"] + ["9.9.0.x"]
        assert sorted(seen) == sorted(older5)

    def test_cursor_with_malformed_value_returns_400(self):
        r = client.get("/api/access-logs?cursor=not-a-valid-cursor")
        assert r.status_code == 400
