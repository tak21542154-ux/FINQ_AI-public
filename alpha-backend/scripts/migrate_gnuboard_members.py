#!/usr/bin/env python3
"""
그누보드 → 알파시스템 회원 DB 마이그레이션 스크립트

Usage:
    python scripts/migrate_gnuboard_members.py [--dry-run] [--verbose]

환경변수:
    GNUBOARD_DB_URL  : mysql+pymysql://user:pass@host/gnuboard_db
    DATABASE_URL     : sqlite:///./alpha.db (기본값, 알파시스템 DB)
"""

import argparse
import hashlib
import json
import logging
import os
import sys
from datetime import datetime
from pathlib import Path

# 프로젝트 루트를 sys.path에 추가
sys.path.insert(0, str(Path(__file__).parent.parent))

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.security import get_password_hash
from app.db.database import Base
from app.models.models import User

# ─── 로깅 설정 ────────────────────────────────────────────────────────────────
LOG_DIR = Path(__file__).parent.parent / "logs"
LOG_DIR.mkdir(exist_ok=True)
LOG_FILE = LOG_DIR / f"migration_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_FILE, encoding="utf-8"),
        logging.StreamHandler(sys.stdout),
    ],
)
logger = logging.getLogger(__name__)


# ─── SNS 회원 타입 감지 ───────────────────────────────────────────────────────
SNS_PREFIXES = {
    "kakao_": "kakao",
    "naver_": "naver",
    "google_": "google",
    "facebook_": "facebook",
}


def detect_sns_provider(mb_id: str) -> str | None:
    """mb_id 접두사로 SNS 제공자를 판별한다."""
    for prefix, provider in SNS_PREFIXES.items():
        if mb_id.startswith(prefix):
            return provider
    return None


def make_unique_username(mb_id: str, existing_usernames: set) -> str:
    """그누보드 mb_id를 알파시스템 username으로 변환 (충돌 방지)."""
    base = mb_id.lower()[:45]
    candidate = base
    suffix = 1
    while candidate in existing_usernames:
        candidate = f"{base}_{suffix}"
        suffix += 1
    return candidate


def make_email_from_gnuboard(row: dict, existing_emails: set, idx: int) -> str:
    """이메일 없는 회원(SNS 등)에 대한 폴백 이메일 생성."""
    email = (row.get("mb_email") or "").strip()
    if email and email not in existing_emails:
        return email
    # 이메일 중복 또는 없는 경우 — 고유 폴백
    fallback = f"gnuboard_{row['mb_id']}@alpha-system.local"
    if fallback in existing_emails:
        fallback = f"gnuboard_{row['mb_id']}_{idx}@alpha-system.local"
    return fallback


# ─── 메인 마이그레이션 ────────────────────────────────────────────────────────
def run_migration(dry_run: bool = False, verbose: bool = False):
    gnuboard_db_url = os.environ.get("GNUBOARD_DB_URL")
    if not gnuboard_db_url:
        logger.error(
            "GNUBOARD_DB_URL 환경변수가 설정되지 않았습니다.\n"
            "예시: GNUBOARD_DB_URL=mysql+pymysql://user:pass@localhost/gnuboard5"
        )
        sys.exit(1)

    alpha_db_url = os.environ.get("DATABASE_URL", settings.DATABASE_URL)

    logger.info("=" * 60)
    logger.info("그누보드 → 알파시스템 회원 마이그레이션 시작")
    logger.info(f"Dry-run: {dry_run}")
    logger.info(f"그누보드 DB: {gnuboard_db_url.split('@')[-1]}")  # 비밀번호 숨김
    logger.info(f"알파시스템 DB: {alpha_db_url}")
    logger.info("=" * 60)

    # ── 그누보드 DB 연결 ──────────────────────────────────────────────────────
    try:
        gn_engine = create_engine(gnuboard_db_url, echo=False)
        with gn_engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        logger.info("[OK] 그누보드 DB 연결 성공")
    except Exception as e:
        logger.error(f"[FAIL] 그누보드 DB 연결 실패: {e}")
        sys.exit(1)

    # ── 알파시스템 DB 연결 ────────────────────────────────────────────────────
    alpha_engine = create_engine(alpha_db_url, echo=False)
    Base.metadata.create_all(bind=alpha_engine)
    AlphaSession = sessionmaker(bind=alpha_engine)
    alpha_db = AlphaSession()

    # ── 그누보드 회원 조회 ────────────────────────────────────────────────────
    with gn_engine.connect() as conn:
        result = conn.execute(text("""
            SELECT
                mb_id, mb_password, mb_name, mb_email,
                mb_nick, mb_hp, mb_level, mb_point,
                mb_memo, mb_datetime, mb_leave_date,
                mb_intercept_date
            FROM g5_member
            WHERE mb_leave_date = ''
              AND mb_intercept_date = ''
            ORDER BY mb_datetime ASC
        """))
        gnuboard_members = [dict(row._mapping) for row in result]

    total_gn = len(gnuboard_members)
    logger.info(f"그누보드 유효 회원 수: {total_gn}명")

    # ── 기존 알파시스템 회원 조회 (중복 체크용) ───────────────────────────────
    existing_users = {u.username for u in alpha_db.query(User.username).all()}
    existing_emails = {u.email for u in alpha_db.query(User.email).all()}
    # mb_id → gnuboard_mb_id 컬럼이 없으면 username으로 추적
    existing_usernames_from_gn = {
        u.username for u in alpha_db.query(User.username)
        .filter(User.username.in_([m["mb_id"].lower()[:50] for m in gnuboard_members]))
        .all()
    }

    stats = {
        "total": total_gn,
        "created": 0,
        "skipped_duplicate": 0,
        "skipped_sns": 0,
        "sns_created": 0,
        "errors": 0,
        "error_ids": [],
    }

    new_users = []

    for idx, row in enumerate(gnuboard_members, 1):
        mb_id = row["mb_id"]
        sns_provider = detect_sns_provider(mb_id)

        if verbose:
            logger.info(f"  처리 중 [{idx}/{total_gn}] mb_id={mb_id} sns={sns_provider or 'none'}")

        # 중복 체크: mb_id 기준 username
        username = make_unique_username(mb_id, existing_users | {u.username for u in new_users})
        if mb_id.lower()[:45] in existing_usernames_from_gn:
            logger.info(f"  [SKIP] 이미 존재: {mb_id}")
            stats["skipped_duplicate"] += 1
            continue

        email = make_email_from_gnuboard(row, existing_emails | {u.email for u in new_users}, idx)

        # 비밀번호 처리
        raw_pw = row.get("mb_password") or ""
        if sns_provider:
            # SNS 회원은 사용 불가 비밀번호 (로그인은 SNS OAuth 경로)
            hashed_pw = get_password_hash(f"sns_disabled_{mb_id}_{hashlib.md5(mb_id.encode()).hexdigest()}")
        elif raw_pw.startswith("$2"):
            # 이미 bcrypt 해시인 경우 (일부 그누보드 플러그인)
            hashed_pw = raw_pw
        elif len(raw_pw) == 64:
            # SHA-256 → 재해시 불가, 임시 비밀번호로 처리
            hashed_pw = get_password_hash(f"temp_{raw_pw[:16]}")
        elif len(raw_pw) == 32:
            # MD5 → 보안상 재해시 불가, 임시 처리
            hashed_pw = get_password_hash(f"temp_{raw_pw[:16]}")
        else:
            hashed_pw = get_password_hash(raw_pw or f"gnuboard_{mb_id}")

        full_name = (row.get("mb_name") or row.get("mb_nick") or mb_id)[:100]

        user = User(
            username=username,
            email=email,
            hashed_password=hashed_pw,
            full_name=full_name,
            is_active=True,
            is_admin=False,
            created_at=row.get("mb_datetime") or datetime.utcnow(),
        )
        new_users.append(user)

        if sns_provider:
            stats["sns_created"] += 1
        else:
            stats["created"] += 1

    # ── 배치 저장 ─────────────────────────────────────────────────────────────
    if not dry_run and new_users:
        try:
            alpha_db.bulk_save_objects(new_users)
            alpha_db.commit()
            logger.info(f"[OK] {len(new_users)}명 저장 완료")
        except Exception as e:
            alpha_db.rollback()
            logger.error(f"[FAIL] 저장 실패: {e}")
            stats["errors"] += 1
    elif dry_run:
        logger.info(f"[DRY-RUN] 실제 저장 생략. 대상 회원 {len(new_users)}명")

    alpha_db.close()

    # ── 마이그레이션 리포트 ───────────────────────────────────────────────────
    report = {
        "timestamp": datetime.now().isoformat(),
        "dry_run": dry_run,
        "gnuboard_total": stats["total"],
        "created": stats["created"],
        "sns_created": stats["sns_created"],
        "skipped_duplicate": stats["skipped_duplicate"],
        "errors": stats["errors"],
        "error_ids": stats["error_ids"],
        "log_file": str(LOG_FILE),
    }

    report_path = LOG_DIR / f"migration_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    logger.info("=" * 60)
    logger.info("마이그레이션 완료 요약")
    logger.info(f"  그누보드 전체: {stats['total']}명")
    logger.info(f"  일반 회원 생성: {stats['created']}명")
    logger.info(f"  SNS 회원 생성: {stats['sns_created']}명")
    logger.info(f"  중복 스킵: {stats['skipped_duplicate']}명")
    logger.info(f"  오류: {stats['errors']}건")
    logger.info(f"  리포트: {report_path}")
    logger.info("=" * 60)

    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="그누보드 → 알파시스템 회원 마이그레이션")
    parser.add_argument("--dry-run", action="store_true", help="실제 저장 없이 시뮬레이션")
    parser.add_argument("--verbose", "-v", action="store_true", help="상세 로그 출력")
    args = parser.parse_args()

    run_migration(dry_run=args.dry_run, verbose=args.verbose)
