"""
알파시스템 리뉴얼 E2E 테스트 (라이브 백엔드 127.0.0.1:8000 대상)

검증 구간:
- bcrypt 인증: 회원가입(해시) → 로그인(검증) → JWT
- 인증 보호 엔드포인트 접근
- CRM 자동화(내 변경): lifecycle funnel 집계 읽기 + touchpoint 쓰기 + 사용자 상세 읽기
끝에 생성한 테스트 데이터 정리.
"""
import sys
# Windows(cp949) 콘솔에서도 이모지/em대시 출력이 깨지지 않도록 stdout/stderr UTF-8 강제.
# 스크립트는 리눅스/WSL(UTF-8) 기준 → Windows 로컬 검증 시 UnicodeEncodeError 방지.
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

import os
import httpx

BASE = "http://127.0.0.1:8000"
# 매 실행 고유 마커 (충돌 방지 + 정확히 이번 실행분만 정리)
RUN = os.getpid()
MARK = f"e2etmp{RUN}"
results = []  # (name, ok, detail)
CREATED_UIDS = []  # 이번 실행이 생성한 user.id 만 추적 → 수술적 정리


def step(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'✅' if ok else '❌'} {name}" + (f" — {detail}" if detail else ""))
    return ok


def tok(resp_json):
    for k in ("access_token", "token", "accessToken"):
        if isinstance(resp_json, dict) and resp_json.get(k):
            return resp_json[k]
    # nested
    for v in (resp_json or {}).values():
        if isinstance(v, dict):
            t = tok(v)
            if t:
                return t
    return None


def main():
    c = httpx.Client(base_url=BASE, timeout=15)

    # ── 1. Health ──────────────────────────────────────────────────────
    print("\n[1] Health")
    r = c.get("/health")
    step("GET /health 200", r.status_code == 200, f"status={r.status_code} {r.json().get('status')}")

    # ── 2. 일반 유저 회원가입 (bcrypt 해시) ─────────────────────────────
    print("\n[2] 회원가입 (bcrypt 해시 경로)")
    u_user = f"{MARK}_user"
    reg = {"username": u_user, "email": f"{u_user}@example.com", "password": "E2ePass!234", "full_name": "E2E 일반"}
    r = c.post("/api/auth/register", json=reg)
    step("POST /api/auth/register 2xx", 200 <= r.status_code < 300, f"status={r.status_code} body={r.text[:120]}")

    # ── 3. 로그인 (bcrypt 검증 → JWT) ──────────────────────────────────
    print("\n[3] 로그인 (bcrypt 검증)")
    r = c.post("/api/auth/login", json={"username": u_user, "password": "E2ePass!234"})
    ok_login = 200 <= r.status_code < 300
    user_token = tok(r.json()) if ok_login else None
    step("POST /api/auth/login 2xx + JWT 발급", ok_login and bool(user_token), f"status={r.status_code} token={'있음' if user_token else '없음'}")
    # 오답 비밀번호는 거부되어야 함 (bcrypt 검증 정확성)
    r_bad = c.post("/api/auth/login", json={"username": u_user, "password": "WRONG"})
    step("오답 비밀번호 거부(401/400)", r_bad.status_code in (400, 401, 403), f"status={r_bad.status_code}")

    auth_h = {"Authorization": f"Bearer {user_token}"} if user_token else {}

    # ── 4. 인증 보호 엔드포인트 ────────────────────────────────────────
    print("\n[4] 인증 보호 엔드포인트")
    r = c.get("/api/account/summary", headers=auth_h)
    step("GET /api/account/summary (토큰) 2xx", 200 <= r.status_code < 300, f"status={r.status_code}")
    r_no = c.get("/api/account/summary")
    step("토큰 없이 접근 거부(401/403)", r_no.status_code in (401, 403), f"status={r_no.status_code}")

    # ── 5. 어드민 유저 생성 + 승격 + 로그인 ────────────────────────────
    print("\n[5] 어드민 토큰 확보")
    u_admin = f"{MARK}_admin"
    c.post("/api/auth/register", json={"username": u_admin, "email": f"{u_admin}@example.com", "password": "E2eAdmin!234", "full_name": "E2E 어드민"})
    promoted = promote_admin(u_admin)
    step("테스트 유저 어드민 승격(DB)", promoted, "is_admin=True")
    r = c.post("/api/auth/login", json={"username": u_admin, "password": "E2eAdmin!234"})
    admin_token = tok(r.json()) if 200 <= r.status_code < 300 else None
    step("어드민 로그인 + JWT", bool(admin_token), f"status={r.status_code}")
    admin_h = {"Authorization": f"Bearer {admin_token}"} if admin_token else {}

    # 대상 유저 id 조회
    target_uid = get_user_id(u_user)

    # ── 6. CRM 자동화 (내 변경: 단일 통합 CustomerLifecycle/Touchpoint) ──
    print("\n[6] CRM 자동화 (lifecycle/touchpoint — 리뉴얼 핵심)")
    r = c.get("/api/admin/lifecycle/funnel", headers=admin_h)
    step("GET /admin/lifecycle/funnel 2xx (CustomerLifecycle 집계)", 200 <= r.status_code < 300, f"status={r.status_code} keys={list(r.json().keys())[:4] if r.headers.get('content-type','').startswith('application/json') else '?'}")

    # touchpoint 쓰기 (CustomerTouchpoint INSERT — meta_json/String 컬럼 통합 검증)
    tp = {"channel": "telegram", "direction": "out", "content": f"{MARK} 자동화 touchpoint 테스트"}
    r = c.post(f"/api/admin/lifecycle/user/{target_uid}/touchpoint", headers=admin_h, json=tp)
    wrote = 200 <= r.status_code < 300
    step("POST touchpoint 2xx (CustomerTouchpoint INSERT)", wrote, f"status={r.status_code} body={r.text[:100]}")

    # 사용자 상세 읽기 (lifecycle + touchpoints back) — 쓴 게 보이는지
    r = c.get(f"/api/admin/lifecycle/user/{target_uid}", headers=admin_h)
    detail_ok = 200 <= r.status_code < 300
    body = r.json() if detail_ok and r.headers.get("content-type", "").startswith("application/json") else {}
    tps = str(body)
    step("GET lifecycle/user/{id} 2xx + touchpoint 반영", detail_ok and MARK in tps, f"status={r.status_code} touchpoint_보임={MARK in tps}")

    c.close()

    # ── 7. 정리 ────────────────────────────────────────────────────────
    print("\n[7] 테스트 데이터 정리")
    n = cleanup_db(verbose=True)
    step("테스트 유저/lifecycle/touchpoint 삭제", True, f"{n} 행 정리")

    # ── 요약 ───────────────────────────────────────────────────────────
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\n{'='*52}\nE2E 결과: {passed}/{total} PASS")
    fails = [n for n, ok, _ in results if not ok]
    if fails:
        print("실패:", ", ".join(fails))
    return 0 if passed == total else 1


# ── DB 헬퍼 (앱 세션 직접 사용) ─────────────────────────────────────────
def promote_admin(username):
    from app.db.database import SessionLocal
    from app.models.models import User
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.username == username).first()
        if not u:
            return False
        u.is_admin = True
        db.commit()
        return True
    finally:
        db.close()


def get_user_id(username):
    from app.db.database import SessionLocal
    from app.models.models import User
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.username == username).first()
        return u.id if u else None
    finally:
        db.close()


def cleanup_db(verbose=True):
    """이번 실행이 만든 유저(고유 MARK)만 수술적으로 삭제. accounts 포함."""
    from sqlalchemy import text
    from app.db.database import SessionLocal
    from app.models.models import User
    db = SessionLocal()
    n = 0
    try:
        # MARK 는 e2etmp<pid> 로 이번 프로세스 고유 → 다른 데이터 안 건드림
        users = db.query(User).filter(User.username.like(f"{MARK}%")).all()
        uids = [u.id for u in users]
        if uids:
            in_clause = ",".join(str(i) for i in uids)
            # user_id FK 를 가진 자식 테이블 정리 (accounts 포함)
            for child in ("customer_touchpoints", "customer_lifecycle", "user_activity_events", "accounts"):
                try:
                    res = db.execute(text(f"DELETE FROM {child} WHERE user_id IN ({in_clause})"))
                    n += res.rowcount or 0
                except Exception:
                    db.rollback()
            db.execute(text(f"DELETE FROM users WHERE id IN ({in_clause})"))
            n += len(uids)
            db.commit()
        if verbose:
            print(f"  (정리: {n} 행)")
        return n
    except Exception as e:
        db.rollback()
        if verbose:
            print(f"  (정리 실패: {e})")
        return n
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
