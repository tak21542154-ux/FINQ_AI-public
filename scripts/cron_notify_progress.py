#!/usr/bin/env python3
"""크론 진척 알림 — .cron_status.md 에 새 진행 로그가 추가되면 텔레그램 발송.

매 15분 cron 으로 실행. 마지막 알림 이후 추가된 ### 헤더 블록만 추출하여 발송.
중복 방지: `.cron_last_notify_md5` 파일에 마지막 발송 헤더의 md5 저장.

사용법:
    python3 scripts/cron_notify_progress.py
환경변수:
    TELEGRAM_BOT_TOKEN_CLAUDE — Claude 진척 알림 봇 토큰
    TELEGRAM_CLAUDE_CHAT_ID   — 사용자 chat_id
또는 alpha-backend/.env 자동 로드.
"""
from __future__ import annotations

import hashlib
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUS_FILE = ROOT / ".cron_status.md"
NOTIFY_STATE = ROOT / ".cron_last_notify_md5"
ENV_FILE = ROOT / "alpha-backend" / ".env"


def load_env() -> None:
    """alpha-backend/.env 가 있으면 환경변수에 머지."""
    if not ENV_FILE.exists():
        return
    for line in ENV_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def latest_block(md: str) -> str | None:
    """## 진행 로그 섹션 아래의 가장 최신 ### 블록.

    .cron_status.md 에서 진행 로그가 아닌 ### (예: "다음 fire 1순위") 은 제외.
    """
    lines = md.splitlines()
    log_start = None
    for i, line in enumerate(lines):
        if line.strip().startswith("## ") and "진행 로그" in line:
            log_start = i
            break
    if log_start is None:
        # 안전판: ## 진행 로그 섹션 없으면 마지막 ### 블록
        log_start = 0

    start = None
    for i in range(log_start + 1, len(lines)):
        if lines[i].startswith("### "):
            start = i
            break
    if start is None:
        return None
    end = len(lines)
    for j in range(start + 1, len(lines)):
        if lines[j].startswith("### ") or lines[j].startswith("## "):
            end = j
            break
    block = "\n".join(lines[start:end]).strip()
    return block or None


def send_telegram(text: str) -> int:
    token = os.environ.get("TELEGRAM_BOT_TOKEN_CLAUDE") or os.environ.get("TELEGRAM_BOT_TOKEN")
    chat_id = os.environ.get("TELEGRAM_CLAUDE_CHAT_ID") or os.environ.get("TELEGRAM_ALERT_CHAT_ID")
    if not token or not chat_id:
        print("⚠ TELEGRAM_BOT_TOKEN_CLAUDE / TELEGRAM_CLAUDE_CHAT_ID 미설정", file=sys.stderr)
        return 1
    # 4096자 제한 → 자르기
    if len(text) > 3800:
        text = text[:3800] + "\n…(truncated)"
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode("utf-8")
    try:
        with urllib.request.urlopen(url, data=data, timeout=10) as resp:
            return 0 if resp.status == 200 else resp.status
    except Exception as exc:
        print(f"⚠ 텔레그램 발송 실패: {exc}", file=sys.stderr)
        return 1


def main() -> int:
    load_env()
    if not STATUS_FILE.exists():
        print("✗ .cron_status.md 없음")
        return 0
    md = STATUS_FILE.read_text(encoding="utf-8", errors="ignore")
    block = latest_block(md)
    if not block:
        print("✗ 진척 블록 없음")
        return 0

    # 마지막 발송 헤더 md5 비교 — 새 블록만 발송
    header = block.splitlines()[0]
    h = hashlib.md5(header.encode("utf-8")).hexdigest()
    last = NOTIFY_STATE.read_text(encoding="utf-8").strip() if NOTIFY_STATE.exists() else ""
    if h == last:
        print(f"= 이미 발송된 블록: {header[:60]}")
        return 0

    # 첫 줄(헤더) + 5줄 정도만 짧게 — 텔레그램 스팸 방지
    short = "\n".join(block.splitlines()[:10])
    msg = f"🤖 알파시스템 진척 알림\n\n{short}"
    rc = send_telegram(msg)
    if rc == 0:
        NOTIFY_STATE.write_text(h, encoding="utf-8")
        print(f"✓ 발송 완료: {header[:60]}")
    return rc


if __name__ == "__main__":
    sys.exit(main())
