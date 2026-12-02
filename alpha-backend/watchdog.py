"""
24/7 alpha-backend (FastAPI) watchdog.
Railway 없이도 로컬에서 안정 가동 + 자동 재시작 + 사고 알림.

사용:
    python3 watchdog.py
    nohup python3 watchdog.py > watchdog.log 2>&1 &

WSL 부팅 시 자동 가동: ~/.bashrc 에 start_24x7.sh 추가
"""

from __future__ import annotations

import os
import sys
import time
import signal
import subprocess
import logging
from pathlib import Path

import httpx

ROOT = Path(__file__).parent
PID_FILE = Path("/tmp/alpha-backend-watchdog.pid")
LOG_FILE = ROOT / "watchdog.log"
ENV_FILE = ROOT / ".env"
HEALTH_URL = "http://127.0.0.1:8000/api/health"

# .env 로드
if ENV_FILE.exists():
    for line in ENV_FILE.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

# Claude 봇으로 사고/가동 알림
CLAUDE_BOT = os.environ.get("TELEGRAM_BOT_TOKEN_CLAUDE", "")
CLAUDE_CHAT = os.environ.get("TELEGRAM_CLAUDE_CHAT_ID", "") or os.environ.get("TONY_CHAT_ID", "")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.FileHandler(LOG_FILE), logging.StreamHandler()],
)
log = logging.getLogger("backend-watchdog")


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


def check_health() -> bool:
    try:
        r = httpx.get(HEALTH_URL, timeout=3)
        return r.status_code == 200
    except Exception:
        return False


def write_pid() -> bool:
    if PID_FILE.exists():
        try:
            old = int(PID_FILE.read_text().strip())
            os.kill(old, 0)
            log.error(f"이미 watchdog 가동 중 (PID {old})")
            return False
        except (ProcessLookupError, ValueError):
            pass
    PID_FILE.write_text(str(os.getpid()))
    return True


def cleanup_pid():
    try:
        PID_FILE.unlink()
    except FileNotFoundError:
        pass


def kill_existing_uvicorn():
    """포트 8000 점유한 기존 uvicorn 종료."""
    try:
        subprocess.run(
            ["pkill", "-f", "uvicorn.*main:app.*8000"],
            check=False, capture_output=True,
        )
        time.sleep(1)
    except Exception:
        pass


def run_backend_once() -> int:
    """uvicorn 한 번 spawn 후 종료 코드 반환."""
    log.info("🚀 uvicorn spawn (main:app, port 8000, --reload)")
    
    # alpha-backend 전용 venv python 사용 (hermes venv 아님!)
    venv_python = ROOT / ".venv" / "bin" / "python3"
    if not venv_python.exists():
        log.error(f"❌ venv python not found: {venv_python}")
        return 1
    
    proc = subprocess.Popen(
        [str(venv_python), "-u", "-m", "uvicorn", "main:app",
         "--host", "127.0.0.1", "--port", "8000", "--reload"],
        cwd=str(ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=os.environ.copy(),
    )
    try:
        for line in iter(proc.stdout.readline, b""):
            try:
                text = line.decode("utf-8", errors="replace").rstrip()
                if text:
                    log.info(f"[backend] {text}")
            except Exception:
                pass
    except KeyboardInterrupt:
        proc.terminate()
        return -1
    proc.wait()
    return proc.returncode or 0


def main():
    if not write_pid():
        sys.exit(1)
    signal.signal(signal.SIGTERM, lambda *_: (cleanup_pid(), sys.exit(0)))
    signal.signal(signal.SIGINT, lambda *_: (cleanup_pid(), sys.exit(0)))

    notify(
        "🟢 <b>alpha-backend watchdog 가동</b>\n"
        "━━━━━━━━━━━━━━━━━━━━\n"
        "• 포트: 8000 (FastAPI uvicorn)\n"
        "• 자동 재시작: 죽으면 5초~5분 backoff\n"
        "• Railway 미사용 — 로컬 24/7"
    )

    backoff = 5
    crash_count = 0

    # 기존 가동 중인 uvicorn 정리 (충돌 방지)
    kill_existing_uvicorn()

    while True:
        started = time.time()
        try:
            code = run_backend_once()
        except Exception as e:
            log.error(f"run_backend_once 예외: {e}")
            code = 1
        uptime = time.time() - started

        if uptime >= 300:
            backoff = 5
            crash_count = 0
        else:
            crash_count += 1

        if crash_count >= 3:
            notify(
                "🚨 <b>alpha-backend 반복 크래시</b>\n"
                "━━━━━━━━━━━━━━━━━━━━\n"
                f"연속 {crash_count}회 빠른 종료. exit={code}\n"
                "코드/포트 충돌 / 의존성 점검 필요"
            )
            crash_count = 0

        log.info(f"💤 backoff {backoff}s 후 재시작 (uptime={uptime:.0f}s, exit={code})")
        time.sleep(backoff)
        backoff = min(backoff * 2, 300)


if __name__ == "__main__":
    try:
        main()
    finally:
        cleanup_pid()
