#!/usr/bin/env python3
"""ai-team 로그 ≤1MB (Q-001·Q-043) — DEV_LOOP·API_STATUS 는 단순 append 로그라
실제로 1MB 밑으로 유지할 수 있다. BACKLOG 는 `## P00`/`P0`/`P1` 의
`- [ ]` 미완료 항목을 지우지 않는 한 1MB 밑으로 안 내려간다(정상 — 레인이
집어 갈 다음 조각이다, §178 허수 금지). 그래서 BACKLOG 는 파일 전체
크기가 아니라 **`## 완료` 섹션이 아카이브됐는지**만 본다. QUEUE 는 자체
헤더가 선언한 프로토콜 상한(40KB) 을 그대로 본다 — `## DONE` 이 쌓이며
그 상한을 넘기면 실패.

실패하면 `python scripts/rotate_ai_team_logs.py` 를 돌리라고 안내한다.
"""
from __future__ import annotations

import pathlib
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
AI_TEAM = ROOT / ".ai-team"

SIZE_LIMIT = 1024 * 1024  # 1MB
APPEND_LOGS = ["DEV_LOOP.md", "API_STATUS.md"]
BACKLOG_NAME = "BACKLOG.md"
COMPLETE_MARKER = "\n## 완료".encode("utf-8")
ARCHIVE_NOTE_PREFIX = "<!-- 아카이브:".encode("utf-8")

QUEUE_NAME = "QUEUE.md"
QUEUE_SIZE_LIMIT = 40 * 1024

HINT = "scripts/rotate_ai_team_logs.py 를 돌릴 것"


def main() -> int:
    bad = []

    for name in APPEND_LOGS:
        path = AI_TEAM / name
        if not path.exists():
            continue
        size = path.stat().st_size
        ok = size <= SIZE_LIMIT
        print(f"  [{'OK  ' if ok else '실패'}] {name}: {size:,}B")
        if not ok:
            bad.append(f"{name} {size:,}B > 1MB — {HINT}")

    path = AI_TEAM / BACKLOG_NAME
    if path.exists():
        data = path.read_bytes()
        size = len(data)
        idx = data.find(COMPLETE_MARKER)
        archived = True
        if idx != -1:
            header_end = data.find(b"\n", idx + 1)
            body = data[header_end + 1:] if header_end != -1 else b""
            archived = not body.strip() or body.lstrip(b"\r\n").startswith(ARCHIVE_NOTE_PREFIX)
        print(f"  [{'OK  ' if archived else '실패'}] {BACKLOG_NAME}: {size:,}B (전체 크기는 안 봄 — '## 완료' 아카이브 여부만)")
        if not archived:
            bad.append(f"{BACKLOG_NAME} '## 완료' 섹션 미아카이브 — {HINT}")

    path = AI_TEAM / QUEUE_NAME
    if path.exists():
        size = path.stat().st_size
        ok = size <= QUEUE_SIZE_LIMIT
        print(f"  [{'OK  ' if ok else '실패'}] {QUEUE_NAME}: {size:,}B (상한 {QUEUE_SIZE_LIMIT:,}B)")
        if not ok:
            bad.append(f"{QUEUE_NAME} {size:,}B > {QUEUE_SIZE_LIMIT:,}B — {HINT}")

    if bad:
        for line in bad:
            print(f"  → {line}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
