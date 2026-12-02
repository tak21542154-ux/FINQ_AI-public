#!/usr/bin/env python3
"""backup_db.py — PostgreSQL 정기 백업 (pg_dump)

이번 DB 손실 사고의 근본원인은 '앱 DB 자동 백업 부재'였다. 이 스크립트로 주기 백업을
남겨 재발 시에도 데이터를 복원할 수 있게 한다.

동작:
  - DATABASE_URL 로 pg_dump 실행 → backups/alpha_db_YYYYMMDD_HHMMSS.sql.gz (gzip)
  - 오래된 백업은 --keep 개수만 남기고 정리(기본 14개)
  - 비밀번호/URL 값은 화면에 출력하지 않는다.

사전 요구: pg_dump 바이너리(postgresql-client). Render Postgres 환경엔 보통 존재.
          없으면 설치 안내를 출력하고 종료한다.

사용 (alpha-backend/ 에서, DATABASE_URL 이 살아있는 환경):
  python scripts/backup_db.py
  python scripts/backup_db.py --out /var/backups --keep 30

권장 운용: Render Cron Job(예: 매일 03:00)으로 이 스크립트를 실행하고,
          backups/ 를 외부 저장소(S3 등)에 동기화하면 완전한 오프사이트 백업이 된다.
"""
import argparse
import gzip
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "")
    if not url:
        # settings 로도 시도(로컬 .env 등)
        try:
            sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            from app.core.config import settings  # noqa: E402
            url = settings.DATABASE_URL
        except Exception:
            pass
    return url


def main() -> int:
    ap = argparse.ArgumentParser(description="PostgreSQL 백업(pg_dump → gzip)")
    ap.add_argument("--out", default=os.getenv("BACKUP_DIR", "backups"),
                    help="백업 저장 폴더(기본: backups)")
    ap.add_argument("--keep", type=int, default=int(os.getenv("BACKUP_KEEP", "14")),
                    help="보관 개수(기본 14). 초과분은 오래된 것부터 삭제")
    args = ap.parse_args()

    url = _database_url()
    if not url:
        print("ERROR: DATABASE_URL 이 없습니다. 환경변수/.env 를 확인하세요.")
        return 2
    if url.startswith("sqlite"):
        print("SKIP: SQLite 는 파일 자체가 백업 대상입니다(pg_dump 불필요).")
        return 0
    if shutil.which("pg_dump") is None:
        print("ERROR: pg_dump 가 없습니다. postgresql-client 를 설치하세요.")
        print("  (Debian/Ubuntu) apt-get install -y postgresql-client")
        return 3

    os.makedirs(args.out, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out_path = os.path.join(args.out, f"alpha_db_{ts}.sql.gz")

    # pg_dump 는 URL 을 직접 받는다. 출력은 stdout → gzip 으로 압축 저장.
    print(f"백업 시작 → {out_path}")
    try:
        with gzip.open(out_path, "wb") as gz:
            proc = subprocess.Popen(
                ["pg_dump", "--no-owner", "--no-privileges", url],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            assert proc.stdout is not None
            for chunk in iter(lambda: proc.stdout.read(65536), b""):
                gz.write(chunk)
            _, err = proc.communicate()
        if proc.returncode != 0:
            # 실패 시 불완전 파일 삭제
            try:
                os.remove(out_path)
            except OSError:
                pass
            msg = (err or b"").decode("utf-8", "replace").strip()
            print(f"ERROR: pg_dump 실패(rc={proc.returncode}). {msg[:300]}")
            return 4
    except Exception as e:
        print(f"ERROR: 백업 중 예외: {e.__class__.__name__}: {e}")
        return 5

    size = os.path.getsize(out_path)
    print(f"✅ 백업 완료: {out_path} ({size:,} bytes)")

    # 보관 정책: 오래된 것부터 삭제
    backups = sorted(
        f for f in os.listdir(args.out)
        if f.startswith("alpha_db_") and f.endswith(".sql.gz")
    )
    excess = len(backups) - args.keep
    for f in backups[:max(0, excess)]:
        try:
            os.remove(os.path.join(args.out, f))
            print(f"  정리: {f}")
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
