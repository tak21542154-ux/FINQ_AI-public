#!/usr/bin/env python
"""카페24 신청서 폼 계약 테스트를 커밋 게이트에 배선한다 (Q-065, 2026-10-26).

── 왜 이 검사가 생겼나 ────────────────────────────────────────────────────
`_homepage_cafe24/js/__tests__/*.contract.test.mjs`(5파일, 전화번호 포맷·
브로커 가이드 동기화·무료체험 폼 로딩·허니팟 등 약 92건)는 **사람이
`node --test` 를 손수 돌려야만** 실행됐다 — `check_all.py` 에 배선돼 있지
않았다. 서버 쪽 검증 규칙이 바뀌어도 아무도 손으로 안 돌리면 조용히 갈린다.

★node 가 없으면 막지 않는다★ (3)과 같은 이유 — 판정 근거가 없으므로
'건너뜀' 이다.

실행: python scripts/check_contract_tests.py
"""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]
TEST_DIR = ROOT / "_homepage_cafe24" / "js" / "__tests__"

SUMMARY = re.compile(r"^ℹ (tests|pass|fail) (\d+)$", re.M)


def main() -> int:
    if shutil.which("node") is None:
        print("  node 를 못 찾았다 — 검사 못 함(막지 않는다)")
        return 0

    files = sorted(TEST_DIR.glob("*.contract.test.mjs"))
    if not files:
        print(f"  ★{TEST_DIR.relative_to(ROOT)} 에 *.contract.test.mjs 가 없다★ "
              "경로가 바뀌었나?")
        return 1

    # node --test 에 디렉터리를 그대로 주면(이 node 버전) 디렉터리를 모듈로
    # require 하려다 MODULE_NOT_FOUND 로 죽는다 — 파일을 직접 나열해서 넘긴다.
    p = subprocess.run(
        ["node", "--test", *[str(f) for f in files]],
        cwd=ROOT, text=True, capture_output=True,
        encoding="utf-8", errors="replace",
    )
    out = (p.stdout or "") + (p.stderr or "")
    counts = {k: int(v) for k, v in SUMMARY.findall(out)}

    print(f"  파일 {len(files)}개 검사")
    if not counts:
        print("  ★테스트 결과를 파싱 못 했다★ node --test 출력 형식이 바뀌었나?")
        print(out[-2000:])
        return 1

    tests = counts.get("tests", 0)
    passed = counts.get("pass", 0)
    failed = counts.get("fail", 0)
    print(f"  tests {tests} · pass {passed} · fail {failed}")

    if failed or p.returncode != 0:
        print("\n  ★카페24 신청서 폼 계약 테스트 실패★")
        print(out[-3000:])
        return 1

    print("  카페24 신청서 폼 계약 테스트 전부 통과")
    return 0


if __name__ == "__main__":
    sys.exit(main())
