#!/usr/bin/env python3
"""reset_admin_password.py — 관리자 계정 생성/비밀번호 재설정 (DB 복구 후 실행)

비밀번호는 DB의 관리자 계정(users.hashed_password)에 bcrypt 해시로 저장된다.
이 스크립트는 지정한 관리자 계정을 찾아 새 비밀번호로 재설정하고 is_admin 을 보장한다.
※ 평문 비밀번호를 파일에 남기지 않는다(인자/환경변수로만 받음). 화면에도 값을 출력하지 않는다.

사용법 (alpha-backend/ 에서, DATABASE_URL 이 살아있는 환경에서 실행):
  python scripts/reset_admin_password.py --user admin --password 'admin1234'
  python scripts/reset_admin_password.py --user admin@alphasystem.kr --password 'admin1234'
  # 또는 환경변수로:  RESET_USER=admin RESET_PW='admin1234' python scripts/reset_admin_password.py

Render 셸(Shell)에서 백엔드 서비스에 접속해 위 명령을 실행하면 프로덕션 DB에 반영된다.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import SessionLocal            # noqa: E402
from app.models.models import User                  # noqa: E402
from app.core.security import get_password_hash, verify_password  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description="관리자 비밀번호 재설정")
    ap.add_argument("--user", default=os.getenv("RESET_USER", "admin"),
                    help="username 또는 email (기본: admin, 없으면 admin@alphasystem.kr 도 시도)")
    ap.add_argument("--password", default=os.getenv("RESET_PW", ""),
                    help="새 비밀번호(미지정 시 환경변수 RESET_PW)")
    ap.add_argument("--create", action="store_true",
                    help="계정이 없으면 새로 만든다(빈 DB 복구 직후용). 기본은 생성하지 않음 — "
                         "오타로 엉뚱한 관리자 계정이 생기는 것을 막기 위함.")
    ap.add_argument("--email", default=os.getenv("RESET_EMAIL", ""),
                    help="--create 시 사용할 이메일(미지정 시 <user>@alphasystem.kr)")
    args = ap.parse_args()

    if not args.password:
        print("ERROR: 새 비밀번호를 --password 또는 RESET_PW 로 지정하세요. (값은 출력/커밋되지 않음)")
        return 2
    if len(args.password) < 8:
        print("경고: 비밀번호가 8자 미만입니다. 실자금 트레이딩 어드민에는 더 강한 값을 권장합니다.")

    db = SessionLocal()
    try:
        ident = args.user.strip()
        user = (
            db.query(User).filter(User.username == ident).first()
            or db.query(User).filter(User.email == ident).first()
        )
        # 기본 'admin' 미존재 시 seed 기본 이메일도 시도
        if user is None and ident == "admin":
            user = db.query(User).filter(User.email == "admin@alphasystem.kr").first()

        if user is None and args.create:
            # 빈 DB 복구 직후 — 관리자 계정을 새로 만든다.
            email = args.email or f"{ident}@alphasystem.kr"
            user = User(
                username=ident,
                email=email,
                hashed_password=get_password_hash(args.password),
                is_active=True,
                is_admin=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            print(f"✅ 관리자 계정 생성: username={user.username!r} email={user.email!r}")

        if user is None:
            print(f"ERROR: 계정을 찾지 못했습니다: '{ident}'. "
                  f"새로 만들려면 --create 를 붙이세요.")
            # 참고: 존재하는 관리자 계정 목록(아이디/이메일만) 안내
            admins = db.query(User).filter(User.is_admin == True).all()  # noqa: E712
            if admins:
                print("현재 관리자 계정(참고):")
                for a in admins:
                    print(f"  - username={a.username!r}  email={a.email!r}")
            return 1

        user.hashed_password = get_password_hash(args.password)
        if not user.is_admin:
            user.is_admin = True
            print(f"참고: {user.username} 의 is_admin 을 True 로 설정했습니다.")
        db.commit()

        # 검증(값 미출력): 방금 설정한 해시가 새 비밀번호와 일치하는지 확인
        db.refresh(user)
        ok = verify_password(args.password, user.hashed_password)
        print(f"✅ 재설정 완료: username={user.username!r} email={user.email!r} is_admin={user.is_admin} "
              f"검증={'통과' if ok else '실패(확인필요)'}")
        return 0 if ok else 3
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
