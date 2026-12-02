"""`alpha-web-trading` 의 계약 테스트 전수(`__tests__/*.contract.test.mjs`)가 조용히
새지 않는지 검사한다.

★왜 따로 있나(2026-10-27 · Q-146)★ 이 2247건은 tsc·build·vitest 어디에도 걸리지
않는다 — `alpha-web-trading` 은 vitest 를 안 쓰고, 설치된 `node`(24+) 로 `.ts` 를
그대로 불러와 돈다(별도 러너 설정이 없다). 그래서 지금까지 **아무도 CI 처럼
전수를 돌리지 않았고**, ccxt 가 4.5.64→4.5.89 로 올라가며 바이낸스·OKX 파서의
`omit_zero` 리팩터(이슈 #29244)로 두 건이 조용히 깨진 채 묻혀 있었다(Q-146).
같은 전수에서 백엔드 422 안내 문구 드리프트(Q-147)·`core.autocrlf=true` 체크아웃이
깬 CRLF 리터럴 매칭 7건도 함께 나왔다 — 전부 시험 쪽만 고쳤다(production 코드 0줄).

실행: python scripts/check_web_trading_contracts.py
종료코드 0 = 2247건 전부 통과(또는 `node`·테스트 폴더 없어 건너뜀) / 1 = 하나라도 실패
"""
from __future__ import annotations

import pathlib
import shutil
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB = ROOT / "alpha-web-trading"
TESTS_DIR = WEB / "__tests__"


def main() -> int:
    if shutil.which("node") is None:
        print("⚠️  node 가 없다 — 건너뜀(판정 근거 없음)")
        return 0
    tests = sorted(TESTS_DIR.glob("*.contract.test.mjs")) if TESTS_DIR.exists() else []
    if not tests:
        print("⚠️  __tests__/*.contract.test.mjs 가 없다 — 건너뜀")
        return 0

    p = subprocess.run(
        ["node", "--test", *[str(t.relative_to(WEB)) for t in tests]],
        cwd=str(WEB), text=True, encoding="utf-8", errors="replace",
        capture_output=True,
    )
    out = (p.stdout or "") + (p.stderr or "")
    lines = [ln for ln in out.splitlines() if ln.startswith("ℹ ") or ln.startswith("test at")]
    for ln in lines:
        print(ln)

    if p.returncode == 0:
        print(f"✅ 계약 테스트 {len(tests)}개 파일 전부 통과")
        return 0

    print(f"❌ 계약 테스트 실패 — {len(tests)}개 파일 중 일부가 FAIL(위 'test at' 줄 참고)")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
