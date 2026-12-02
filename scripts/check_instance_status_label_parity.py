#!/usr/bin/env python
"""계좌(인스턴스) 상태 이름표(running/paused/stopped/error → 한글)가 백엔드·
데스크톱·모바일에 **일곱 벌**(서로 import 하지 않는 독립 사본)로 흩어져 있는데
대조 검사가 없었다 — `check_grade_label_parity.py`·`check_broker_label_parity.py`
와 같은 자리의 빈 칸이다(lane:dev 2026-10-25, Q-074).

★왜★ `INSTANCE_STATUS_LABEL`(또는 백엔드 `_INSTANCE_STATUS_LABEL`)이라는 같은
이름의 표가 :
  · `alpha-backend/app/api/routes/scheduled_strategy.py`     `_INSTANCE_STATUS_LABEL` (4칸)
  · `alpha-desktop/src/lib/instanceStatusReread.ts`           `INSTANCE_STATUS_LABEL`  (4칸)
  · `alpha-mobile/src/lib/instanceStatusReread.ts`            `INSTANCE_STATUS_LABEL`  (4칸)
  · `alpha-desktop/src/lib/instanceResumeStrategies.ts`       `INSTANCE_STATUS_LABEL`  (3칸)
  · `alpha-mobile/src/lib/instanceResumeStrategies.ts`        `INSTANCE_STATUS_LABEL`  (3칸)
  · `alpha-desktop/src/lib/singleResumeWhileStopped.ts`       `INSTANCE_STATUS_LABEL`  (3칸)
  · `alpha-mobile/src/lib/singleResumeWhileStopped.ts`        `INSTANCE_STATUS_LABEL`  (3칸)
에 각자 따로 적혀 있다. 실측(이 회차 소스 직접 확인) :: 백엔드는 `running`→「가동중」·
`stopped`→「정지됨」을 쓰는데 앱 네 벌은 같은 키를 「실행중」·「중지」로 쓴다 —
고객이 "지금 다시 읽었다" 토스트(앱 사본)와 예약매매 미가동 고지(백엔드가 문장에
박아 보내는 라벨)에서 **같은 계좌 상태를 다른 한글로** 본다.

★무엇을 실패로 치지 않나★ 등급·브로커 이름표와 같은 이유로 **WARN 만 남기고
실패시키지 않는다** — 어느 쪽 글자로 맞출지는 토니 결정 몫이다.

실행: python scripts/check_instance_status_label_parity.py
종료코드: 항상 0(진단 전용) — 불일치는 WARN 으로만 표시.
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "api" / "routes" / "scheduled_strategy.py"

TS_SOURCES = [
    ("데스크톱 instanceStatusReread.ts", ROOT / "alpha-desktop" / "src" / "lib" / "instanceStatusReread.ts"),
    ("모바일 instanceStatusReread.ts", ROOT / "alpha-mobile" / "src" / "lib" / "instanceStatusReread.ts"),
    ("데스크톱 instanceResumeStrategies.ts", ROOT / "alpha-desktop" / "src" / "lib" / "instanceResumeStrategies.ts"),
    ("모바일 instanceResumeStrategies.ts", ROOT / "alpha-mobile" / "src" / "lib" / "instanceResumeStrategies.ts"),
    ("데스크톱 singleResumeWhileStopped.ts", ROOT / "alpha-desktop" / "src" / "lib" / "singleResumeWhileStopped.ts"),
    ("모바일 singleResumeWhileStopped.ts", ROOT / "alpha-mobile" / "src" / "lib" / "singleResumeWhileStopped.ts"),
]

_KV_RE = re.compile(r"([a-zA-Z_][a-zA-Z0-9_]*):\s*'([^']*)'")


def backend_label() -> dict[str, str]:
    """`_INSTANCE_STATUS_LABEL = {...}` 딥을 AST 로 읽는다(주석·표기 방식에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id == "_INSTANCE_STATUS_LABEL":
                return ast.literal_eval(node.value)
    raise RuntimeError(f"{BACKEND_FILE}: _INSTANCE_STATUS_LABEL 를 못 찾았다")


def ts_label(path: Path) -> dict[str, str]:
    """`INSTANCE_STATUS_LABEL ... = {...}` 블록(키 → 이름). 한 줄·여러 줄 둘 다 받는다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"INSTANCE_STATUS_LABEL[^=]*=\s*\{(.*?)\n\}", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: INSTANCE_STATUS_LABEL 블록을 못 찾았다")
    return dict(_KV_RE.findall(m.group(1)))


def main() -> int:
    tables = {"백엔드 scheduled_strategy._INSTANCE_STATUS_LABEL": backend_label()}
    for label, path in TS_SOURCES:
        tables[label] = ts_label(path)

    print("=== 계좌 상태 이름표 일곱 벌 대조 ===\n")

    all_keys = sorted(set().union(*(t.keys() for t in tables.values())))
    warn = 0
    for key in all_keys:
        present = {src: t[key] for src, t in tables.items() if key in t}
        if len(present) < 2:
            continue
        names = set(present.values())
        if len(names) == 1:
            continue
        warn += 1
        print(f"  ⚠️ 키={key}")
        for src, name in present.items():
            print(f"       {src}: 「{name}」")
    if warn == 0:
        print("  ✅ 불일치 없음(겹치는 키 전부 같은 이름)")

    print(f"\n=== 요약: WARN {warn}건 (실패 처리 안 함 — 토니 결정 대기) ===")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
