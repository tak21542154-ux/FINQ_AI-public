#!/usr/bin/env python
"""인스턴스 [일시정지] 결과를 고객 말로 옮기는 판정(`instancePauseResult.ts`)이
데스크톱·모바일 양쪽에서 "같은 말 한 벌"이라고 스스로 선언하는데 대조가
0곳이다(lane:dev 2026-10-26 — Q-097 이 `instanceStartResult.ts` 를 본 뒤
형제 파일로 남겨 둔 "다음 회차 후보" 둘 중 하나).

★왜 FAIL 인가 — 두 파일이 스스로 "같은 말" 이라고 선언했다★
  · 데스크톱 머리말: "★폰과 같은 말 한 벌이다★ 규칙·문구는 `alpha-mobile/
    src/lib/instancePauseResult.ts` 와 같다. 같은 서버 응답을 PC 와 폰이
    다르게 말하면 고객이 둘 중 어느 쪽을 믿어야 할지 모른다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 형제 파일 `instanceStopResult.ts`
는 데스크톱·모바일 외에 `alpha-web-trading` 까지 세 벌이라 분량이 더 크다 —
이번 회차는 다루지 않는다(다음 회차 후보로 남긴다). 어느 기존 스크립트에도
걸려 있지 않았다(scripts/ 전체 grep 으로 직접 확인).

대조 대상은 `instancePauseVerdict()` 가 세 분기(paused·pause_failed·unknown)
마다 고객에게 보여주는 **본문(`text`) 문구**다. 두 기기는 반환 객체 모양이
다르다(폰만 `title`·`resumeAction` 을 더 갖는다) — 그래서 함수 전체를 바이트로
비교하지 않고, 각 분기가 짓는 `text:` 값만 뽑아 대조한다(`check_instance_
start_result_parity.py` 와 같은 방법 — 값 안의 `${...}` 보간식은 변수명이
달라도 되므로 고정 토큰으로 가린다).

갈라지면 무엇이 깨지는가: 같은 실계좌를 PC 로 일시정지한 고객과 폰으로
일시정지한 고객이 "매매 엔진이 실제로 멈췄는지" 를 다른 말로 듣는다 — 실자금이
걸린 판정이다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_instance_pause_result_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instancePauseResult.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "instancePauseResult.ts"

FUNC_NAME = "instancePauseVerdict"
TEXT_KEY_RE = re.compile(r"text:\s*")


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


CONST_RE = re.compile(r"export const ([A-Z_][A-Z0-9_]*)\s*=\s*(['\"])((?:\\.|(?!\2).)*)\2")


def read_string_consts(path: Path) -> dict[str, str]:
    """`export const NAME = '...'` 형태의 문자열 상수를 이름→리터럴 로 모은다
    (이 두 파일엔 없을 수 있다 — 있으면 보간식을 실제 글자로 풀어 비교한다)."""
    text = path.read_text(encoding="utf-8")
    return {name: value for name, _, value in CONST_RE.findall(text)}


def mask_interpolations(body: str, consts: dict[str, str]) -> str:
    """템플릿 리터럴의 `${ ... }` 부분(중괄호 깊이 추적)을 처리한다 — 안쪽이
    **알려진 문자열 상수 하나**를 가리키면 그 리터럴 글자로 풀고, 그 외
    (변수·메서드/함수 호출 등 실행 중에만 정해지는 값)는 고정 토큰 `<X>` 로
    바꾼다. 보간식의 변수명이 아니라 '여기에 어떤 값이 들어가는가'만 본다."""
    out = []
    i = 0
    while i < len(body):
        if body[i : i + 2] == "${":
            depth = 1
            j = i + 2
            start = j
            while j < len(body) and depth > 0:
                if body[j] == "{":
                    depth += 1
                elif body[j] == "}":
                    depth -= 1
                j += 1
            inner = body[start : j - 1].strip()
            if inner in consts:
                out.append(consts[inner])
            else:
                out.append("<X>")
            i = j
        else:
            out.append(body[i])
            i += 1
    return "".join(out)


def normalize_value(value: str) -> str:
    value = value.replace("'", '"').replace("`", '"')
    value = re.sub(r"\s+", " ", value).strip()
    return value


def scan_field_value(body: str, start: int) -> str:
    """`text:` 뒤(`start`)부터 그 칸의 값만 잘라낸다. 두 기기의 필드 순서가
    다르다(폰만 `text` 뒤에 `resumeAction` 을 더 둔다) — 그래서 "다음 키까지"가
    아니라 **값 자체가 끝나는 지점**(깊이 0 에서 만나는 `,` 또는 `}`, 문자열·
    괄호 안쪽은 건너뜀)을 직접 추적한다. `${...}` 는 `mask_interpolations` 가
    이미 걷어내 중괄호가 안 남는다."""
    depth = 0
    quote: str | None = None
    i = start
    while i < len(body):
        ch = body[i]
        if quote is not None:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in ("'", '"', "`"):
            quote = ch
        elif ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        elif depth == 0 and ch in ",}":
            return body[start:i]
        i += 1
    return body[start:i]


def read_text_branches(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    consts = read_string_consts(path)
    body = extract_function_body(text, FUNC_NAME)
    body = strip_comments(body)
    body = mask_interpolations(body, consts)
    values = []
    for m in TEXT_KEY_RE.finditer(body):
        values.append(normalize_value(scan_field_value(body, m.end())))
    return values


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — instancePauseResult.ts 가 한쪽에 없다")
        return 0

    desktop = read_text_branches(DESKTOP_FILE)
    mobile = read_text_branches(MOBILE_FILE)

    print("=== 인스턴스 [일시정지] 결과 안내 문구 두 벌 대조"
          "(title·resumeAction·보간식·반환객체 모양 제외) ===\n")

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
        print(f"  ❌ 분기 {idx + 1}번째 text 가 갈라졌다")
        print(f"       데스크톱={a!r}")
        print(f"       모바일 ={b!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({len(desktop)}개 분기)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
