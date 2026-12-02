#!/usr/bin/env python
"""고객 게시판 열기 쪽지(supportOpenRequest)의 글 번호 판정·유효기간이 데스크톱·
모바일 두 벌인데 대조가 0곳이었다 (lane:dev 2026-10-26, Q-127 · 레인0 직접발굴).

★왜 FAIL 인가 — 모바일 머리말이 스스로 "PC 와 같은 규칙" 이라고 선언했다★
  · 모바일 `supportOpenPostId` 머리말(`alpha-mobile/src/lib/supportOpenRequest.ts:42-44`):
    "★PC 와 같은 규칙이다★ `alpha-desktop/src/lib/supportOpenRequest.supportOpenPostId`
    와 **글자까지 같다**. 두 앱이 같은 서버(`POST /api/support/posts`)의 `id` 를
    받으므로 판정이 갈리면 한쪽에서만 글이 펴진다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 그런데 이 선언을 대조하는 스크립트가
0곳이었다(`grep -rl supportOpenRequest scripts/` 0건 — `check_crash_report_submit_parity.py`
는 `crashReportSubmit.ts` 가 `supportOpenPostId` 를 *부르는지*만 보고, 그 함수 자체의
본문은 안 본다).

대조 대상 — Q-127 수용기준 그대로:
  ① `supportOpenPostId()` 함수 바디(정수·양수 판정 로직) 완전일치.
  ② `SUPPORT_OPEN_REQUEST_MAX_AGE_MS` 상수값(3*60*1000) 일치.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_support_open_request_parity.py
종료코드 0 = 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "supportOpenRequest.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "supportOpenRequest.ts"


def extract_function_body(text: str, name: str) -> str:
    """`export function NAME(` 뒤 첫 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이 추적)."""
    m = re.search(r"export function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    brace_start = text.index("{", m.end())
    depth = 0
    i = brace_start
    while i < len(text):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[brace_start : i + 1]
        i += 1
    raise RuntimeError(f"함수 {name} 의 짝 맞는 중괄호를 못 찾았다")


def normalize(body: str) -> str:
    """세미콜론·공백만 정규화 — PC 는 세미콜론을 안 쓰고 폰은 쓴다."""
    lines = [line.strip().rstrip(";") for line in body.splitlines()]
    return re.sub(r"\s+", " ", " ".join(line for line in lines if line))


def read_max_age_ms(text: str) -> int:
    m = re.search(
        r"(?:export\s+)?const\s+SUPPORT_OPEN_REQUEST_MAX_AGE_MS\s*=\s*([0-9*+\-\s]+?)\s*;?\s*$",
        text,
        re.M,
    )
    if not m:
        raise RuntimeError("SUPPORT_OPEN_REQUEST_MAX_AGE_MS 를 못 찾았다")
    expr = m.group(1).strip()
    if not re.fullmatch(r"[0-9*+\-\s]+", expr):
        raise RuntimeError(
            f"SUPPORT_OPEN_REQUEST_MAX_AGE_MS 식이 숫자·연산자뿐이 아니다: {expr!r}"
        )
    return eval(expr, {"__builtins__": {}})  # noqa: S307 — 위에서 숫자·+-* 뿐임을 확인했다


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — supportOpenRequest.ts 가 한쪽에 없다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    bad = 0
    print("=== 고객 게시판 열기 쪽지(supportOpenRequest) 두 벌 대조 ===\n")

    d_body = normalize(extract_function_body(desktop_text, "supportOpenPostId"))
    m_body = normalize(extract_function_body(mobile_text, "supportOpenPostId"))
    if d_body == m_body:
        print("  ✅ supportOpenPostId: 함수 본문 일치")
    else:
        bad += 1
        print("  ❌ supportOpenPostId: 함수 본문이 갈라졌다")
        print(f"       데스크톱={d_body!r}")
        print(f"       모바일 ={m_body!r}")

    d_age = read_max_age_ms(desktop_text)
    m_age = read_max_age_ms(mobile_text)
    if d_age == m_age:
        print(f"  ✅ SUPPORT_OPEN_REQUEST_MAX_AGE_MS: 값 일치 ({d_age}ms)")
    else:
        bad += 1
        print(
            f"  ❌ SUPPORT_OPEN_REQUEST_MAX_AGE_MS 갈라짐 — "
            f"데스크톱={d_age}ms / 모바일={m_age}ms"
        )

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
