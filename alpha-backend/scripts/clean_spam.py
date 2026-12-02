#!/usr/bin/env python3
"""
clean_spam.py — 알파시스템 홈페이지 스팸 자동 정리 크론 스크립트
카페24 FTP 접속 → online 게시판 스팸 행 삭제 → 텔레그램 알림

크론 등록 (매일 06:00 KST):
  0 6 * * * /usr/bin/python3 /path/to/alpha-backend/scripts/clean_spam.py >> /var/log/clean_spam.log 2>&1

환경변수:
  FTP_HOST, FTP_USER, FTP_PASS       — 카페24 FTP 접속 정보
  GNUBOARD_DB_URL                    — MySQL (mysql+pymysql://user:pass@host/db)
  TELEGRAM_BOT_TOKEN                 — 텔레그램 봇 토큰
  TELEGRAM_CHAT_ID                   — 알림 수신 Chat ID (기본: 545308521)
"""

import os
import sys
import re
import logging
import ftplib
import io
import datetime
from typing import Optional

import httpx

# ─── 로깅 설정 ──────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("clean_spam")

# ─── 환경변수 ────────────────────────────────────────────────────────────────
FTP_HOST = os.getenv("FTP_HOST", "")
FTP_USER = os.getenv("FTP_USER", "")
FTP_PASS = os.getenv("FTP_PASS", "")
FTP_PORT = int(os.getenv("FTP_PORT", "21"))
FTP_BOARD_PATH = os.getenv("FTP_BOARD_PATH", "/www/bbs/board.php")  # 게시판 디렉토리

GNUBOARD_DB_URL = os.getenv("GNUBOARD_DB_URL", "")

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "545308521")

# ─── 스팸 탐지 규칙 ──────────────────────────────────────────────────────────

# IP 블랙리스트 (CIDR 미지원, 정확한 IP)
IP_BLACKLIST: set[str] = {
    ip.strip()
    for ip in os.getenv("SPAM_IP_BLACKLIST", "").split(",")
    if ip.strip()
}

# SQL 인젝션 키워드 패턴
SQL_PATTERNS = re.compile(
    r"(select\s+|insert\s+into|update\s+|delete\s+from|drop\s+table|union\s+select"
    r"|exec\s*\(|xp_cmdshell|information_schema|--\s*$|;\s*--)",
    re.IGNORECASE,
)

# 스팸 키워드 패턴 (URL 어뷰징, 광고성)
SPAM_KEYWORD_PATTERN = re.compile(
    r"(https?://(?!alphasystem\.kr)[^\s]{30,}"  # 외부 긴 URL
    r"|카지노|바카라|토토|먹튀|대출|비아그라|시알리스"
    r"|porn|xxx|casino|gambling|loan|payday)",
    re.IGNORECASE,
)

_DIVIDER = "─" * 30

# ─── 텔레그램 알림 ───────────────────────────────────────────────────────────

def send_telegram(message: str) -> bool:
    """텔레그램 메시지 발송"""
    if not TELEGRAM_BOT_TOKEN:
        logger.warning("[Telegram] BOT_TOKEN 미설정 — 알림 스킵")
        return False
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        resp = httpx.post(
            url,
            json={
                "chat_id": TELEGRAM_CHAT_ID,
                "text": message,
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
            },
            timeout=10,
        )
        resp.raise_for_status()
        return True
    except Exception as e:
        logger.error(f"[Telegram] 발송 실패: {e}")
        return False


# ─── 스팸 판별 ───────────────────────────────────────────────────────────────

def is_spam_row(row: dict) -> tuple[bool, str]:
    """
    게시판 행(dict) 이 스팸인지 판별.
    Returns: (is_spam, reason)
    """
    wr_ip = row.get("wr_ip", "").strip()
    wr_subject = row.get("wr_subject", "").strip()
    wr_content = row.get("wr_content", "").strip()
    wr_name = row.get("wr_name", "").strip()

    # 1. IP 블랙리스트
    if wr_ip and wr_ip in IP_BLACKLIST:
        return True, f"IP 블랙리스트 [{wr_ip}]"

    # 2. 빈 제목 + 빈 내용
    if not wr_subject and not wr_content:
        return True, "빈 제목/내용"

    # 3. 이름이 비어있고 내용도 없는 경우
    if not wr_name and not wr_content:
        return True, "빈 이름/내용"

    # 4. SQL 인젝션 패턴
    combined = f"{wr_subject} {wr_content}"
    if SQL_PATTERNS.search(combined):
        return True, "SQL 인젝션 패턴"

    # 5. 스팸 키워드
    if SPAM_KEYWORD_PATTERN.search(combined):
        return True, "스팸 키워드"

    return False, ""


# ─── DB 기반 스팸 정리 (GNUBOARD_DB_URL 설정 시) ──────────────────────────────

def clean_via_db(board_table: str = "g5_write_online") -> dict:
    """
    MySQL 직접 접속하여 그누보드 게시판 스팸 삭제.
    board_table: 게시판 테이블명 (그누보드 기본: g5_write_{board_id})
    """
    result = {"checked": 0, "deleted": 0, "errors": 0, "reasons": {}}

    try:
        import pymysql
        from urllib.parse import urlparse

        parsed = urlparse(GNUBOARD_DB_URL.replace("mysql+pymysql://", "mysql://"))
        conn = pymysql.connect(
            host=parsed.hostname,
            port=parsed.port or 3306,
            user=parsed.username,
            password=parsed.password,
            database=parsed.path.lstrip("/"),
            charset="utf8mb4",
            cursorclass=pymysql.cursors.DictCursor,
        )

        with conn:
            with conn.cursor() as cur:
                # 최근 7일 게시글 조회 (삭제 표시 제외)
                cur.execute(
                    f"""
                    SELECT wr_id, wr_ip, wr_subject, wr_content, wr_name
                    FROM `{board_table}`
                    WHERE wr_datetime >= DATE_SUB(NOW(), INTERVAL 7 DAY)
                      AND wr_is_comment = 0
                    ORDER BY wr_id DESC
                    LIMIT 500
                    """
                )
                rows = cur.fetchall()
                result["checked"] = len(rows)

                delete_ids = []
                for row in rows:
                    spam, reason = is_spam_row(row)
                    if spam:
                        delete_ids.append(row["wr_id"])
                        result["reasons"][reason] = result["reasons"].get(reason, 0) + 1

                if delete_ids:
                    placeholders = ",".join(["%s"] * len(delete_ids))
                    cur.execute(
                        f"DELETE FROM `{board_table}` WHERE wr_id IN ({placeholders})",
                        delete_ids,
                    )
                    conn.commit()
                    result["deleted"] = len(delete_ids)

        logger.info(f"[DB] 확인: {result['checked']}건, 삭제: {result['deleted']}건")

    except ImportError:
        logger.warning("[DB] pymysql 미설치 — pip install pymysql")
        result["errors"] += 1
    except Exception as e:
        logger.error(f"[DB] 오류: {e}")
        result["errors"] += 1

    return result


# ─── FTP 기반 스팸 정리 (DB 미설정 시 fallback) ──────────────────────────────

def clean_via_ftp() -> dict:
    """
    FTP로 접속하여 그누보드 업로드 디렉토리의 스팸 파일 정리.
    (DB 없이 FTP만 있는 경우 간이 정리)
    """
    result = {"checked": 0, "deleted": 0, "errors": 0, "reasons": {}}

    if not all([FTP_HOST, FTP_USER, FTP_PASS]):
        logger.warning("[FTP] FTP 접속 정보 미설정")
        result["errors"] += 1
        return result

    try:
        with ftplib.FTP() as ftp:
            ftp.connect(FTP_HOST, FTP_PORT, timeout=30)
            ftp.login(FTP_USER, FTP_PASS)
            ftp.encoding = "utf-8"

            # 게시판 첨부파일 디렉토리 탐색
            upload_dirs = [
                "/www/data/file/online",
                "/www/data/file/bbs",
                "/www/data/tmp",
            ]

            suspicious_exts = {".php", ".exe", ".sh", ".bat", ".asp", ".aspx", ".cgi"}

            for upload_dir in upload_dirs:
                try:
                    ftp.cwd(upload_dir)
                    items = []
                    ftp.retrlines("LIST", items.append)

                    for item in items:
                        parts = item.split()
                        if len(parts) < 9:
                            continue
                        filename = parts[-1]
                        ext = os.path.splitext(filename)[1].lower()
                        result["checked"] += 1

                        if ext in suspicious_exts:
                            try:
                                ftp.delete(filename)
                                result["deleted"] += 1
                                reason = f"의심 확장자 [{ext}]"
                                result["reasons"][reason] = result["reasons"].get(reason, 0) + 1
                                logger.info(f"[FTP] 삭제: {upload_dir}/{filename}")
                            except Exception as del_err:
                                logger.warning(f"[FTP] 삭제 실패 {filename}: {del_err}")
                                result["errors"] += 1

                except ftplib.error_perm:
                    logger.debug(f"[FTP] 디렉토리 없음 (skip): {upload_dir}")

        logger.info(f"[FTP] 확인: {result['checked']}건, 삭제: {result['deleted']}건")

    except Exception as e:
        logger.error(f"[FTP] 연결 오류: {e}")
        result["errors"] += 1

    return result


# ─── 크론 자동 등록 헬퍼 ────────────────────────────────────────────────────

def register_cron(script_path: Optional[str] = None) -> bool:
    """
    현재 스크립트를 매일 06:00 KST 크론에 등록 (중복 방지).
    script_path 미지정 시 현재 파일 절대 경로 사용.
    """
    import subprocess

    python_bin = sys.executable
    target = script_path or os.path.abspath(__file__)
    cron_line = f"0 21 * * * {python_bin} {target} >> /var/log/clean_spam.log 2>&1"
    # 21:00 UTC = 06:00 KST

    try:
        # 기존 크론 목록 확인
        current = subprocess.run(["crontab", "-l"], capture_output=True, text=True)
        existing = current.stdout if current.returncode == 0 else ""

        if target in existing:
            logger.info("[Cron] 이미 등록되어 있습니다.")
            return True

        new_cron = existing.rstrip("\n") + "\n" + cron_line + "\n"
        proc = subprocess.run(
            ["crontab", "-"],
            input=new_cron,
            text=True,
            capture_output=True,
        )
        if proc.returncode == 0:
            logger.info(f"[Cron] 등록 완료: {cron_line}")
            return True
        else:
            logger.error(f"[Cron] 등록 실패: {proc.stderr}")
            return False
    except Exception as e:
        logger.error(f"[Cron] 오류: {e}")
        return False


# ─── 메인 실행 ───────────────────────────────────────────────────────────────

def main():
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    logger.info(f"=== 스팸 자동 정리 시작: {now} ===")

    # DB 우선, 없으면 FTP fallback
    if GNUBOARD_DB_URL:
        result = clean_via_db()
        method = "DB(MySQL)"
    elif all([FTP_HOST, FTP_USER, FTP_PASS]):
        result = clean_via_ftp()
        method = "FTP"
    else:
        logger.error("FTP 또는 DB 접속 정보가 없습니다. 환경변수를 확인하세요.")
        send_telegram(
            f"❌ <b>[스팸 정리 실패]</b>\n"
            f"{_DIVIDER}\n"
            f"⚠️ FTP/DB 접속 정보 미설정\n"
            f"🕐 {now}"
        )
        sys.exit(1)

    # 결과 요약
    reasons_text = "\n".join(
        f"  • {reason}: {count}건"
        for reason, count in result["reasons"].items()
    ) or "  • 없음"

    status_icon = "✅" if result["errors"] == 0 else "⚠️"
    msg = (
        f"{status_icon} <b>[알파시스템 스팸 자동 정리]</b>\n"
        f"{_DIVIDER}\n"
        f"📅 실행 시각: {now}\n"
        f"🔧 방식: {method}\n"
        f"{_DIVIDER}\n"
        f"🔍 검사: {result['checked']}건\n"
        f"🗑 삭제: {result['deleted']}건\n"
        f"❌ 오류: {result['errors']}건\n"
        f"{_DIVIDER}\n"
        f"📋 삭제 사유:\n{reasons_text}\n"
        f"{_DIVIDER}\n"
        f"⚡ 알파시스템 자동화 완료"
    )

    send_telegram(msg)
    logger.info(f"=== 완료: 삭제 {result['deleted']}건 ===")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="알파시스템 스팸 자동 정리")
    parser.add_argument("--register-cron", action="store_true", help="크론 자동 등록")
    parser.add_argument(
        "--board-table",
        default="g5_write_online",
        help="그누보드 게시판 테이블명 (기본: g5_write_online)",
    )
    args = parser.parse_args()

    if args.register_cron:
        ok = register_cron()
        sys.exit(0 if ok else 1)

    main()
