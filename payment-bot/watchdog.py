"""
24/7 가계부 봇 watchdog — 봇 프로세스 감시 + 자동 재시작 + Telegram 알림.

사용:
    python3 watchdog.py
    nohup python3 watchdog.py > watchdog.log 2>&1 &

기능:
1. bot_enhanced.py 를 서브프로세스로 spawn
2. 죽으면 5s ~ 5분 exponential backoff 으로 재시작
3. 매 시작/사고 발생 시 Claude 봇으로 텔레그램 알림 (조용한 정상 가동은 알림 X)
4. 일일 요약: 매일 자정에 매출/등록 통계 발송
5. PID 파일 (/tmp/payment-bot.pid) 로 중복 실행 방지
"""

from __future__ import annotations

import os
import sys
import time
import signal
import sqlite3
import subprocess
import logging
import datetime as dt
from pathlib import Path

import httpx

ROOT = Path(__file__).parent
PID_FILE = Path("/tmp/payment-bot-watchdog.pid")
LOG_FILE = ROOT / "watchdog.log"
DB_FILE = ROOT / "payment.db"
ENV_FILE = ROOT / ".env"

# .env 로드
if ENV_FILE.exists():
    for line in ENV_FILE.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

# 알림용 (Claude 봇 사용 - 가계부 봇 자기 자신과 분리)
CLAUDE_BOT = os.environ.get("TELEGRAM_BOT_TOKEN_CLAUDE", "")
CLAUDE_CHAT = os.environ.get("TELEGRAM_CLAUDE_CHAT_ID", "") or os.environ.get("TONY_CHAT_ID", "")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.FileHandler(LOG_FILE), logging.StreamHandler()],
)
log = logging.getLogger("watchdog")


def notify(msg: str) -> None:
    if not CLAUDE_BOT or not CLAUDE_CHAT:
        log.info(f"[notify-skip] {msg}")
        return
    try:
        httpx.post(
            f"https://api.telegram.org/bot{CLAUDE_BOT}/sendMessage",
            json={"chat_id": CLAUDE_CHAT, "text": msg, "parse_mode": "HTML"},
            timeout=5,
        )
    except Exception as e:
        log.warning(f"[notify-fail] {e}")


def get_db_stats() -> dict:
    if not DB_FILE.exists():
        return {"count": 0, "total": 0, "last": None}
    conn = sqlite3.connect(DB_FILE)
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*), SUM(amount), MAX(payment_date) FROM payments WHERE cancelled=0")
        cnt, total, last = cur.fetchone()
        return {"count": cnt or 0, "total": float(total or 0), "last": last}
    finally:
        conn.close()


def write_pid() -> bool:
    if PID_FILE.exists():
        try:
            old = int(PID_FILE.read_text().strip())
            os.kill(old, 0)  # 살아있는지 확인
            log.error(f"이미 watchdog 가동 중 (PID {old}). 종료.")
            return False
        except (ProcessLookupError, ValueError):
            pass  # stale, overwrite
    PID_FILE.write_text(str(os.getpid()))
    return True


def cleanup_pid():
    try:
        PID_FILE.unlink()
    except FileNotFoundError:
        pass


def run_bot_once() -> int:
    """봇을 한 번 spawn 하고 종료 코드 반환."""
    bot_script = ROOT / "bot_enhanced.py"
    if not bot_script.exists():
        bot_script = ROOT / "bot.py"
    log.info(f"🚀 spawn: {bot_script}")
    proc = subprocess.Popen(
        [sys.executable, "-u", str(bot_script)],
        cwd=str(ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=os.environ.copy(),
    )
    # stdout 을 watchdog.log 에 forwarding
    try:
        for line in iter(proc.stdout.readline, b""):
            try:
                log.info(f"[bot] {line.decode('utf-8', errors='replace').rstrip()}")
            except Exception:
                pass
    except KeyboardInterrupt:
        proc.terminate()
        return -1
    proc.wait()
    return proc.returncode or 0


def daily_summary_if_needed(state: dict) -> None:
    """자정 직후 한 번 일일 요약 발송."""
    now = dt.datetime.now()
    last = state.get("last_summary_date")
    today = now.date().isoformat()
    if last == today:
        return
    if now.hour == 0 and now.minute < 5:  # 0:00 ~ 0:05 사이에 한 번
        stats = get_db_stats()
        msg = (
            f"📊 <b>가계부봇 일일 요약</b> ({today})\n"
            f"━━━━━━━━━━━━━━━━━━━━\n"
            f"• 총 등록: <b>{stats['count']:,}</b>건\n"
            f"• 누적 매출: <b>{stats['total']:,.1f}</b>만원\n"
            f"• 마지막 등록: {stats['last'] or '없음'}\n"
            f"• 봇 상태: 🟢 가동 중"
        )
        notify(msg)
        state["last_summary_date"] = today


def main():
    if not write_pid():
        sys.exit(1)
    signal.signal(signal.SIGTERM, lambda *_: (cleanup_pid(), sys.exit(0)))
    signal.signal(signal.SIGINT, lambda *_: (cleanup_pid(), sys.exit(0)))

    initial = get_db_stats()
    notify(
        f"🟢 <b>가계부봇 watchdog 가동</b>\n"
        f"━━━━━━━━━━━━━━━━━━━━\n"
        f"• 등록: {initial['count']}건 / {initial['total']:,.1f}만원\n"
        f"• 마지막: {initial['last']}\n"
        f"24시간 자동 가동, 사고 시 자동 재시작."
    )

    state = {"last_summary_date": None}
    backoff = 5  # 초
    crash_count = 0

    while True:
        started = time.time()
        try:
            code = run_bot_once()
        except Exception as e:
            log.error(f"run_bot_once 예외: {e}")
            code = 1
        uptime = time.time() - started

        # 5분 이상 안정 가동했으면 backoff/crash 카운터 리셋
        if uptime >= 300:
            backoff = 5
            crash_count = 0
        else:
            crash_count += 1

        if crash_count >= 3:
            notify(
                f"🚨 <b>가계부봇 반복 크래시</b>\n"
                f"━━━━━━━━━━━━━━━━━━━━\n"
                f"연속 {crash_count}회 빠른 종료. exit={code}\n"
                f"코드/토큰/네트워크 점검 필요."
            )
            crash_count = 0  # 알림 후 카운터 리셋

        log.info(f"💤 backoff {backoff}s 후 재시작 (uptime={uptime:.0f}s, exit={code})")

        # backoff 동안 일일 요약 체크
        deadline = time.time() + backoff
        while time.time() < deadline:
            daily_summary_if_needed(state)
            time.sleep(min(30, max(1, deadline - time.time())))

        backoff = min(backoff * 2, 300)  # 최대 5분


if __name__ == "__main__":
    try:
        main()
    finally:
        cleanup_pid()
