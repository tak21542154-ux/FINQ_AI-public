#!/usr/bin/env python3
""".ai-team 로그 회전 (Q-001·Q-043) — 디벨롭 루프가 18MB BACKLOG·17MB DEV_LOOP 를
통째로 읽다 컨텍스트가 터지는 것을 막는다.

- `DEV_LOOP.md`·`API_STATUS.md`: 단순 append 로그(과거가 위, 최신이 아래)다.
  1MB 넘으면 **최근 200KB만** 남기고 나머지(앞부분)를
  `.ai-team/_archive/<파일명>_<YYYYMMDD>.md` 로 옮긴다(해당 날짜 아카이브가
  이미 있으면 뒤에 이어 붙인다 — 시간순 유지).
- `BACKLOG.md`: 구조가 다르다 — `## P00`/`## P0`/`## P1` 의 `- [ ]` 미완료
  항목은 **절대 건드리지 않는다**(레인이 집어 갈 다음 조각이다). 1MB 넘으면
  `## 완료` 섹션 **본문만** 같은 방식으로 아카이브하고, 그 자리엔 아카이브
  경로를 가리키는 주석 한 줄만 남긴다. (이 파일은 구조상 완료 섹션을 비워도
  1MB 밑으로 안 내려갈 수 있다 — `## P00` 자체가 수 MB 라 정상이다.)
- `QUEUE.md`: `## DONE` 은 append 로그와 **반대 방향**이다(최신이 위, 과거가
  아래) — `### Q-NNN ...` 항목이 새 회차일수록 섹션 맨 위에 쌓인다. 파일이
  자체 프로토콜 상한(40KB) 을 넘으면 `## DONE` 본문의 **앞쪽(최근) 15KB만**
  남기고, 그 뒤(오래된 항목들)를 항목 경계(`\\n### `)에서 통째로 잘라
  아카이브한다 — 항목을 반으로 쪼개지 않는다. `## READY`/`BLOCKED`/
  `TECH_DEBT` 는 건드리지 않는다.

바이트 단위로만 자르고(개행 경계) 디코딩하지 않는다 — 과거 인코딩이 섞여
있어도(옛 커밋 일부가 깨진 한글을 담고 있다) 망가뜨리지 않기 위함.

멱등: 재실행 시 이미 기준 이하/이미 비운 상태면 변화 0.

실행: python scripts/rotate_ai_team_logs.py
"""
from __future__ import annotations

import datetime
import pathlib
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
AI_TEAM = ROOT / ".ai-team"
ARCHIVE = AI_TEAM / "_archive"

SIZE_LIMIT = 1024 * 1024  # 1MB
TAIL_KEEP = 200 * 1024  # 최근 200KB

APPEND_LOGS = ["DEV_LOOP.md", "API_STATUS.md"]
BACKLOG_NAME = "BACKLOG.md"
COMPLETE_MARKER = "\n## 완료".encode("utf-8")
ARCHIVE_NOTE_PREFIX = "<!-- 아카이브:".encode("utf-8")

QUEUE_NAME = "QUEUE.md"
QUEUE_SIZE_LIMIT = 40 * 1024  # QUEUE.md 자체 헤더가 선언한 프로토콜 상한
QUEUE_DONE_KEEP = 15 * 1024  # '## DONE' 본문 중 최신 쪽에 남겨 둘 바이트 수
DONE_MARKER = "\n## DONE".encode("utf-8")
NEXT_SECTION_MARKER = "\n## ".encode("utf-8")
ENTRY_MARKER = "\n### ".encode("utf-8")


def _archive_path(stem: str) -> pathlib.Path:
    stamp = datetime.date.today().strftime("%Y%m%d")
    return ARCHIVE / f"{stem}_{stamp}.md"


def _rel(p: pathlib.Path) -> str:
    return str(p.relative_to(ROOT)).replace("\\", "/")


def rotate_append_log(name: str) -> str:
    path = AI_TEAM / name
    if not path.exists():
        return f"{name}: 없음 — 건너뜀"
    data = path.read_bytes()
    size = len(data)
    if size <= SIZE_LIMIT:
        return f"{name}: {size:,}B ≤1MB — 회전 안 함"
    cutoff = size - TAIL_KEEP
    nl = data.find(b"\n", cutoff)
    split = nl + 1 if nl != -1 else cutoff
    head, tail = data[:split], data[split:]
    if not head:
        return f"{name}: {size:,}B — 회전 범위 없음"
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    apath = _archive_path(pathlib.Path(name).stem)
    with open(apath, "ab") as f:
        f.write(head)
    path.write_bytes(tail)
    return f"{name}: {size:,}B → {len(tail):,}B (아카이브 +{len(head):,}B → {_rel(apath)})"


def rotate_backlog() -> str:
    path = AI_TEAM / BACKLOG_NAME
    if not path.exists():
        return f"{BACKLOG_NAME}: 없음 — 건너뜀"
    data = path.read_bytes()
    size = len(data)
    if size <= SIZE_LIMIT:
        return f"{BACKLOG_NAME}: {size:,}B ≤1MB — 회전 안 함"
    idx = data.find(COMPLETE_MARKER)
    if idx == -1:
        return f"{BACKLOG_NAME}: {size:,}B — '## 완료' 섹션 없음, 회전 안 함"
    header_end = data.find(b"\n", idx + 1)
    if header_end == -1:
        return f"{BACKLOG_NAME}: {size:,}B — '## 완료' 다음 줄바꿈 없음, 회전 안 함"
    body_start = header_end + 1
    body = data[body_start:]
    if not body.strip() or body.lstrip(b"\r\n").startswith(ARCHIVE_NOTE_PREFIX):
        return f"{BACKLOG_NAME}: {size:,}B — '## 완료' 이미 아카이브됨, 변화 0"
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    apath = _archive_path(pathlib.Path(BACKLOG_NAME).stem)
    with open(apath, "ab") as f:
        f.write(body)
    note = f"<!-- 아카이브: {_rel(apath)} -->\r\n".encode("utf-8")
    path.write_bytes(data[:body_start] + note)
    return (
        f"{BACKLOG_NAME}: {size:,}B — '## 완료' 본문 {len(body):,}B 아카이브"
        f"(→ {_rel(apath)}, P00/P0/P1 '- [ ]' 항목은 그대로)"
    )


def rotate_queue_done() -> str:
    path = AI_TEAM / QUEUE_NAME
    if not path.exists():
        return f"{QUEUE_NAME}: 없음 — 건너뜀"
    data = path.read_bytes()
    size = len(data)
    if size <= QUEUE_SIZE_LIMIT:
        return f"{QUEUE_NAME}: {size:,}B ≤{QUEUE_SIZE_LIMIT:,}B — 회전 안 함"
    idx = data.find(DONE_MARKER)
    if idx == -1:
        return f"{QUEUE_NAME}: {size:,}B — '## DONE' 섹션 없음, 회전 안 함"
    header_end = data.find(b"\n", idx + 1)
    if header_end == -1:
        return f"{QUEUE_NAME}: {size:,}B — '## DONE' 다음 줄바꿈 없음, 회전 안 함"
    body_start = header_end + 1
    next_section = data.find(NEXT_SECTION_MARKER, body_start)
    body_end = next_section if next_section != -1 else size
    body = data[body_start:body_end]
    if len(body) <= QUEUE_DONE_KEEP:
        return f"{QUEUE_NAME}: {size:,}B — '## DONE' 본문 {len(body):,}B ≤유지폭, 회전 안 함"
    # DONE 은 최신이 위, 과거가 아래다 — 유지폭 안에서 항목을 반으로 안 쪼개려면
    # 그 경계 바로 '앞'(과거 쪽) 에 있는 항목 시작점을 찾는다.
    boundary = body.rfind(ENTRY_MARKER, 0, QUEUE_DONE_KEEP)
    if boundary == -1:
        # 첫 항목 하나가 유지폭보다 크다 — 적어도 그 항목은 통째로 남긴다.
        boundary = body.find(ENTRY_MARKER, 1)
    if boundary == -1:
        return f"{QUEUE_NAME}: {size:,}B — 항목 경계(### )를 못 찾음, 회전 안 함"
    keep, old = body[:boundary], body[boundary:]
    if not old.strip():
        return f"{QUEUE_NAME}: {size:,}B — 아카이브할 옛 DONE 항목 없음"
    ARCHIVE.mkdir(parents=True, exist_ok=True)
    apath = _archive_path(pathlib.Path(QUEUE_NAME).stem + "_DONE")
    with open(apath, "ab") as f:
        f.write(old)
    note = f"\n<!-- 아카이브: {_rel(apath)} ({len(old):,}B, 오래된 DONE 항목) -->\n".encode(
        "utf-8"
    )
    new_data = data[:body_start] + keep + note + data[body_end:]
    path.write_bytes(new_data)
    return (
        f"{QUEUE_NAME}: {size:,}B → {len(new_data):,}B "
        f"(DONE 오래된 항목 {len(old):,}B 아카이브 → {_rel(apath)})"
    )


def main() -> int:
    for name in APPEND_LOGS:
        print(rotate_append_log(name))
    print(rotate_backlog())
    print(rotate_queue_done())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
