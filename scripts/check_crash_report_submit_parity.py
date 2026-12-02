#!/usr/bin/env python
"""앱이 멈춘 화면의 "오류 바로 접수" 규칙(`crashReportSubmit.ts`)이 데스크톱·
모바일 두 벌인데 대조가 0곳이었다 (lane:dev — BACKLOG.md ⓐ-3″ᵇ, 2026-09-16
회차가 열어 두고 간 항목).

★왜 FAIL 인가 — 두 파일이 스스로 "PC 와 같은 규칙 한 벌" 이라고 선언했다★
  · 모바일 머리말: "★PC 와 같은 규칙 한 벌이다★ 이 파일은
    `alpha-desktop/src/lib/crashReportSubmit.ts` 와 같은 함수·같은 판정을
    쓴다(두 앱이 같은 서버를 쓰므로 규칙이 갈리면 한쪽에서 통과한 글이 다른
    쪽에서 400 이 된다)."
  · BACKLOG.md ⓐ-3″ᵇ: "규칙이 이제 파일 «두 벌»인데 아무도 대조하지 않는다
    … 판정부(제목 자르기·`supportComposeCheck` 게이트·번호 처리) 대조를
    한 줄 더 놓는 것이 그 조각이다. 문구·플랫폼 값은 **일부러 다르므로**
    대조에서 빼야 한다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 두 파일은 서로 import 하지
않는다(RN·Electron 은 서로의 src 를 못 읽는다).

★이 회차가 실제로 찾은 드리프트(고쳤다)★ `crashSubmittedText` 가 적는
번호와, `AppErrorBoundary.tsx` 가 그 번호로 "접수한 글을 펼쳐서 연다"를
결정하는 `supportOpenPostId` 판정이 **같은 값**이어야 한다(PC 가 2026-09-17
조각 ⓐ-3‴ 에서 이미 못박은 규칙). 모바일은 그 자리를 직접
`typeof postId === 'number' ? postId : Number(postId)` + `Number.isFinite
&& > 0` 로 다시 짓고 있어 — `supportOpenPostId` 의 정수 요구가 빠져 있었다.
비정수 값(예: `1.5`)에서 문장은 "1.5번 글로 남았습니다" 라고 적지만
`supportOpenPostId(1.5)` 는 `null` 이라 버튼은 번호 없이 목록만 연다 —
적은 번호와 열리는 번호가 갈리는 그 사고가 다시 나는 자리였다. 모바일이
`supportOpenPostId` 를 직접 쓰도록 고쳤다.

대조하는 판정부 셋(문구·플랫폼 값은 일부러 다르므로 제외):
  1) `crashReportTitle` — 제목 자르기. 서버 한도(`SUPPORT_TITLE_MAX`)를
     넘기면 자르는 로직까지 **두 파일이 한 글자도 다르지 않다**(함수 전체
     바이트 비교, 주석 제외).
  2) `crashReportPost` 의 `supportComposeCheck` 게이트 — 거절될 글을
     먼저 막는 조건문 한 줄(`kind: 'bug'` 리터럴 포함)이 같은지.
  3) `crashSubmittedText` 의 번호 게이트 — `supportOpenPostId(postId)` 를
     불러 그 결과가 `null` 인지로 가르는지(제 손으로 숫자를 다시 파싱하지
     않는지).

갈라지면 무엇이 깨지는가: 두 앱이 같은 서버(`POST /api/support/posts`)를
쓰므로, 제목 자르기나 게시글 게이트가 갈리면 한쪽에서 통과한 글이 다른
쪽에서는 400 으로 거절되거나, 번호 게이트가 갈리면 "N번 글로 남았습니다"
라고 적어 놓고 실제로는 그 글이 열리지 않는다.

실행: python scripts/check_crash_report_submit_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "crashReportSubmit.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "crashReportSubmit.ts"


def strip_comments(text: str) -> str:
    """`/* ... */` 블록 주석과 `//` 줄 주석을 지운다(문자열 안에 `//`가 없는 이
    두 파일에만 쓰는 단순 규칙 — 범용 파서가 아니다)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    out = []
    for line in text.splitlines():
        idx = line.find("//")
        out.append(line[:idx] if idx != -1 else line)
    return "\n".join(out)


def extract_function_body(text: str, name: str) -> str:
    """`export function NAME(` 뒤 — 매개변수 괄호의 짝이 맞는 `)` 까지는
    괄호 깊이로만 건너뛰고, 그 뒤 첫 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이
    추적)가 함수 본문이다."""
    m = re.search(r"export function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    i = m.end()
    depth = 1  # 이미 연 '(' 하나
    while i < len(text) and depth > 0:
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
        i += 1
    brace_start = text.index("{", i)
    depth = 0
    j = brace_start
    while j < len(text):
        if text[j] == "{":
            depth += 1
        elif text[j] == "}":
            depth -= 1
            if depth == 0:
                return text[brace_start : j + 1]
        j += 1
    raise RuntimeError(f"함수 {name} 의 짝 맞는 중괄호를 못 찾았다")


def normalize(value: str) -> str:
    value = value.replace("'", '"').replace("`", '"')
    value = re.sub(r"\s+", " ", value).strip()
    value = value.rstrip(";")
    return value


COMPOSE_GATE_RE = re.compile(
    r"if\s*\(\s*!\s*supportComposeCheck\(\s*\{[^}]*\}\s*\)\.ok\s*\)\s*return\s+null",
    re.DOTALL,
)


def read_fixed_fragments(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")

    title_body = strip_comments(extract_function_body(text, "crashReportTitle"))

    post_body = strip_comments(extract_function_body(text, "crashReportPost"))
    gate_m = COMPOSE_GATE_RE.search(post_body)
    if not gate_m:
        raise RuntimeError(f"{path.name}: supportComposeCheck 게이트를 못 찾았다")

    submitted_body = strip_comments(extract_function_body(text, "crashSubmittedText"))
    if "supportOpenPostId(postId)" not in submitted_body:
        raise RuntimeError(
            f"{path.name}: crashSubmittedText 가 supportOpenPostId(postId) 를 안 쓴다"
            " — 제 손으로 번호를 다시 파싱하고 있을 수 있다"
        )
    id_null_check = "id !== null" in submitted_body or "id === null" in submitted_body

    return {
        "crashReportTitle(제목 자르기, 함수 전체)": normalize(title_body),
        "crashReportPost 의 supportComposeCheck 게이트": normalize(gate_m.group(0)),
        "crashSubmittedText 가 supportOpenPostId 로 번호를 가르는가": id_null_check,
    }


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — crashReportSubmit.ts 가 한쪽에 없다")
        return 0

    desktop = read_fixed_fragments(DESKTOP_FILE)
    mobile = read_fixed_fragments(MOBILE_FILE)

    print("=== 「오류 바로 접수」(crashReportSubmit) 판정부 세 자리 대조"
          "(문구·플랫폼 값 제외) ===\n")

    bad = 0
    for key in desktop:
        a, b = desktop[key], mobile.get(key)
        if a == b:
            continue
        bad += 1
        print(f"  ❌ {key} 가 갈라졌다")
        print(f"       데스크톱={a!r}")
        print(f"       모바일 ={b!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({len(desktop)}개 조각)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
