#!/usr/bin/env python
"""인스턴스 [시작] 결과를 고객 말로 옮기는 판정(`instanceStartResult.ts`)이
데스크톱·모바일 양쪽에서 "문구까지 같다"고 스스로 선언하는데 대조가 0곳이다
(lane:dev 2026-10-26 — Q-070~Q-096 과 같은 "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "문구까지 같다" 고 선언했다★
  · 폰 머리말: "★PC 와 같은 규칙 한 벌이다★ 데스크톱 `src/lib/
    instanceStartResult.ts` 와 문구까지 같다 — 같은 계좌를 PC 로 켜면
    「시작하지 못했습니다」, 폰으로 켜면 「시작 요청」이면 고객은 어느 쪽을
    믿어야 할지 알 수 없다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 형제 파일 `instancePauseResult.ts`
·`instanceStopResult.ts` 는 이 안에서 `instanceSniperHalt`·`scheduledResumeGuide`
를 다시 불러 쓰므로 이 사본과 다른 슬라이스다(다음 회차 후보로 남긴다) — 이
회차는 `instanceStartResult.ts` 하나만 본다. 어느 기존 스크립트에도 걸려
있지 않았다(scripts/ 전체 grep 으로 직접 확인).

대조 대상은 `instanceStartVerdict()` 가 네 분기(started·already_running·
error·unknown)마다 고객에게 보여주는 **본문(`text`) 문구**다. 두 기기는
반환 객체 모양이 다르다(폰만 `title` 을 더 갖는다) — 그래서 함수 전체를
바이트로 비교하지 않고, 각 분기가 짓는 `text:` 값만 뽑아 대조한다. 값 안의
`${...}` 보간식은 변수명이 달라도 되므로 고정 토큰으로 가린다.

갈라지면 무엇이 깨지는가: 같은 계좌를 PC 로 시작한 고객과 폰으로 시작한
고객이 "지금 매매가 되고 있는지" 를 다른 말로 듣는다 — 실자금이 걸린 판정이다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_instance_start_result_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceStartResult.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "instanceStartResult.ts"

FUNC_NAME = "instanceStartVerdict"
TEXT_FIELD_RE = re.compile(r"text:\s*([\s\S]*?),?\s*\}")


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
    """`export const NAME = '...'` 형태의 문자열 상수를 이름→리터럴 로 모은다.
    `INSTANCE_START_FAIL_LEAD`(PC)처럼 보간식 안에서 상수를 가리키는 자리를
    고정 토큰이 아니라 **실제 글자**로 풀어 보려고 — 상수명이 달라도 값이
    같으면 같다고 본다(이름 자체는 각 기기 관례를 따른다, §4 검증 범위 밖)."""
    text = path.read_text(encoding="utf-8")
    return {name: value for name, _, value in CONST_RE.findall(text)}


def mask_interpolations(body: str, consts: dict[str, str]) -> str:
    """템플릿 리터럴의 `${ ... }` 부분(중괄호 깊이 추적)을 처리한다 — 안쪽이
    **알려진 문자열 상수 하나**를 가리키면 그 리터럴 글자로 풀고, 그 외
    (변수·메서드 호출 등 실행 중에만 정해지는 값)는 고정 토큰 `<X>` 로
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
                # 이미 백틱 문자열 안이라 따로 인용부호를 두르지 않는다 —
                # normalize_value 가 백틱을 통째로 `"` 로 바꿔 맞춘다.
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


def read_text_branches(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    consts = read_string_consts(path)
    body = extract_function_body(text, FUNC_NAME)
    body = strip_comments(body)
    body = mask_interpolations(body, consts)
    matches = TEXT_FIELD_RE.findall(body)
    return [normalize_value(m) for m in matches]


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — instanceStartResult.ts 가 한쪽에 없다")
        return 0

    desktop = read_text_branches(DESKTOP_FILE)
    mobile = read_text_branches(MOBILE_FILE)

    print("=== 인스턴스 [시작] 결과 안내 문구 두 벌 대조"
          "(title·보간식·반환객체 모양 제외) ===\n")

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
