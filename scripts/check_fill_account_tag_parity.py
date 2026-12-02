#!/usr/bin/env python
"""체결 토스트/알림의 "모의·실계좌" 배지 설명문구(`fillAccountTag`)가
데스크톱·모바일에서 글자까지 같은지 대조한다(lane:dev 2026-10-26, Q-121 ·
fork 조사 — "사본" 계열 추가 탐색).

★왜 FAIL 인가 — 모바일이 스스로 "PC 와 같은 글자" 라고 선언했다★
  · 모바일 머리말(`alpha-mobile/src/lib/fillAccountTag.ts:16-17`):
    "설명 문장은 PC 의 `alpha-desktop/src/lib/fillAccountTag.ts` 와
    **같은 글자**다 — 같은 체결을 PC 와 폰이 다르게 부르면 안 된다."
  · 같은 파일 `:62`: "PC(`alpha-desktop/src/lib/fillAccountTag.ts`)와
    같은 문장을 쓴다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 그런데 이 선언을 대조하는
스크립트가 0곳이었다(`grep -r fillAccountTag scripts/` 0건).

대조 대상은 `fillAccountTag()` 가 참(모의)/거짓(실계좌) 두 분기마다 돌려주는
배지 라벨(`label`)과 설명 문장(PC `title` / 폰 `note` — 모바일은
`FILL_ACCOUNT_PAPER_NOTE`/`FILL_ACCOUNT_LIVE_NOTE` 상수로 뽑아 둔 값이다)이다.

갈라지면 무엇이 깨지는가: 같은 체결을 PC 로 보는 고객과 폰으로 보는 고객이
"실제로 돈이 나갔는지" 를 다른 말로 듣는다 — 실자금이 걸린 판정이다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_fill_account_tag_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "fillAccountTag.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "fillAccountTag.ts"

FUNC_NAME = "fillAccountTag"

STRING_RE = r"'((?:\\.|[^'\\])*)'"
CONST_RE = re.compile(r"export const ([A-Z_][A-Z0-9_]*)\s*=\s*" + STRING_RE)


def strip_comments(text: str) -> str:
    """`/* ... */` 블록 주석을 지운다(문자열 안에 `/*` 가 없는 이 두 파일에만
    쓰는 단순 규칙 — 범용 파서가 아니다)."""
    return re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)


def extract_function_body(text: str, name: str) -> str:
    """`function NAME(` 뒤 첫 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이 추적)."""
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\(", text)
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


def read_string_consts(path: Path) -> dict[str, str]:
    """모바일의 `export const FILL_ACCOUNT_*_NOTE = '...'` 같은 문자열 상수를
    이름→리터럴 로 모은다(§4 검증 범위 밖인 이름 자체는 보지 않는다)."""
    text = path.read_text(encoding="utf-8")
    return dict(CONST_RE.findall(text))


def resolve_refs(value: str, consts: dict[str, str]) -> str:
    """값이 상수 식별자(`FILL_ACCOUNT_PAPER_NOTE` 등)를 그대로 가리키면 그
    리터럴 글자로 푼다."""
    return consts.get(value, value)


LABEL_RE = re.compile(r"label:\s*" + STRING_RE)
TEXT_FIELD_RE = re.compile(r"(?:title|note):\s*(" + STRING_RE + r"|[A-Z_][A-Z0-9_]*)")


def read_branches(path: Path) -> list[tuple[str, str]]:
    """반환 `{ label: '...', title/note: ... }` 리터럴에서 (label, 설명문장)
    쌍을 분기 순서대로 뽑는다. `live` 필드는 색상 근거일 뿐 고객이 읽는 말이
    아니라 대조 대상에서 뺀다."""
    text = path.read_text(encoding="utf-8")
    consts = read_string_consts(path)
    body = strip_comments(extract_function_body(text, FUNC_NAME))

    out: list[tuple[str, str]] = []
    for stmt in re.findall(r"return\s*\{[^}]*\}", body):
        label_m = LABEL_RE.search(stmt)
        text_m = TEXT_FIELD_RE.search(stmt)
        label = label_m.group(1) if label_m else "null"
        if text_m:
            raw = text_m.group(1)
            value = raw[1:-1] if raw.startswith("'") else resolve_refs(raw, consts)
        else:
            value = "null"
        out.append((label, value))
    return out


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — fillAccountTag.ts 가 한쪽에 없다")
        return 0

    desktop = read_branches(DESKTOP_FILE)
    mobile = read_branches(MOBILE_FILE)

    print("=== 체결 계좌 배지 라벨·설명문구 두 벌 대조 ===\n")

    if len(desktop) != len(mobile):
        print(f"  ❌ 분기 수가 다르다 — 데스크톱 {len(desktop)}개 / 모바일 {len(mobile)}개")
        print(f"       데스크톱={desktop!r}")
        print(f"       모바일 ={mobile!r}")
        print("\n=== 갈라짐 1건 — 두 벌을 같이 고쳐라 ===")
        return 1

    bad = 0
    for idx, (a, b) in enumerate(zip(desktop, mobile)):
        if a == b:
            continue
        bad += 1
        print(f"  ❌ 분기 {idx + 1}번째가 갈라졌다")
        print(f"       데스크톱 label={a[0]!r} 문구={a[1]!r}")
        print(f"       모바일  label={b[0]!r} 문구={b[1]!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({len(desktop)}개 분기)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
