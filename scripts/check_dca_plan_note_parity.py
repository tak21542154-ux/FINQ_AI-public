#!/usr/bin/env python
"""차수 물타기 등록·마켓플레이스 템플릿이 공유하는 "최대 얼마가 들어가는가"
한 줄(`dcaPlanNote`)이 데스크톱·모바일 양쪽에서 "한 글자도 같다"고 스스로
선언하는데 대조가 0곳이다 (lane:dev 2026-10-26 — Q-087~Q-110 과 같은 "사본"
계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "한 글자도 같다" 고 선언했다★
  · 데스크톱 `src/lib/dcaPreviewText.ts` 의 `dcaPlanNote` 머리말: "★문장을
    새로 짓지 않았다★ 폰 `src/lib/dcaPlan.ts` 의 `dcaPlanNote` 와 **한 글자도
    같다**(같은 템플릿을 두 기기가 다르게 말하면 안 된다)."
  · 모바일 `src/lib/dcaPlan.ts` 의 `dcaCapOverrunNote` 머리말도 같은 짝을
    여러 번 가리킨다("`dcaPlanNote` 와 같은 갈래").
(§178 — 추측 아님, 두 파일 소스 직접 확인). 어느 기존 스크립트에도 걸려 있지
않았다(`scripts/` 전체 grep 으로 직접 확인 — `dcaPlanNote` 를 아는 체크는
0개였다). 두 파일의 테스트(`dcaPreviewText.test.ts`·`dcaPlan.test.ts`)는
각자 자기 파일만 보고 서로를 읽지 않는다.

대조 대상은 `dcaPlanNote` 가 반환하는 **본문 템플릿**의 고정 글자 조각과,
그 안에서 쓰는 `multText` 갈림(차수마다 ×N / 차수마다 같은 금액)의 고정
글자다. 두 함수는 총액·1차 투입금 표기에 서로 다른 보조 함수
(`scheduledSizeText` 대 `planMoneyText`)를 쓴다(데스크톱은 `src/lib` 밖의
앱 공용 모듈을 부르고, 모바일은 `src/lib` 가 import 0개 규약이라 같은 규약을
다시 쓴다 — 머리말이 이미 그 사유를 밝힌다) — 그래서 함수 전체를 바이트로
비교하지 않고, `${...}` 보간식을 고정 토큰으로 가린 뒤 고정 글자 조각만
대조한다.

갈라지면 무엇이 깨지는가: 같은 차수 물타기 전략을 PC 로 등록 폼에서 보는
고객과 폰으로 보는 고객이 "최대 얼마가 들어가는지" 를 다른 문장으로 듣는다
— 실제 매수가 걸린 금액 안내다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_dca_plan_note_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "dcaPreviewText.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "dcaPlan.ts"

FUNC_NAME = "dcaPlanNote"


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
    괄호 깊이로만 건너뛰고(그 안의 인라인 객체 타입 `{...}` 는 중괄호라
    괄호 깊이에 영향을 주지 않는다), 그 뒤 첫 `{` 부터 짝이 맞는 `}` 까지
    (중괄호 깊이 추적)가 함수 본문이다."""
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


def mask_interpolations(s: str) -> str:
    """템플릿 리터럴의 `${ ... }` 부분(중괄호 깊이 추적)을 고정 토큰 `<X>`
    로 바꾼다 — 안의 변수명·메서드 호출이 달라도 되므로 '여기에 어떤 값이
    들어가는가'만 본다."""
    out = []
    i = 0
    while i < len(s):
        if s[i : i + 2] == "${":
            depth = 1
            j = i + 2
            while j < len(s) and depth > 0:
                if s[j] == "{":
                    depth += 1
                elif s[j] == "}":
                    depth -= 1
                j += 1
            out.append("<X>")
            i = j
        else:
            out.append(s[i])
            i += 1
    return "".join(out)


def normalize(value: str) -> str:
    value = value.replace("'", '"').replace("`", '"')
    value = re.sub(r"\s+", " ", value).strip()
    return value


MULT_TEXT_RE = re.compile(
    r"multText\s*=\s*mult > 1\s*\?\s*(`[^`]*`)\s*:\s*('[^']*'|\"[^\"]*\")",
    re.DOTALL,
)
RETURN_TEMPLATE_RE = re.compile(r"return\s*(`[^`]*`)\s*;?\s*\}\s*$")


def read_fixed_fragments(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    body = extract_function_body(text, FUNC_NAME)
    body = strip_comments(body)

    mult_m = MULT_TEXT_RE.search(body)
    if not mult_m:
        raise RuntimeError(f"{path.name}: multText 갈림을 못 찾았다")
    mult_many, mult_one = mult_m.group(1), mult_m.group(2)

    ret_m = RETURN_TEMPLATE_RE.search(body.rstrip())
    if not ret_m:
        raise RuntimeError(f"{path.name}: 마지막 return 템플릿을 못 찾았다")
    final_template = ret_m.group(1)

    return {
        "multText(차수마다 ×N)": normalize(mask_interpolations(mult_many)),
        "multText(차수마다 같은 금액)": normalize(mask_interpolations(mult_one)),
        "최종 본문 템플릿": normalize(mask_interpolations(final_template)),
    }


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — dcaPreviewText.ts/dcaPlan.ts 가 한쪽에 없다")
        return 0

    desktop = read_fixed_fragments(DESKTOP_FILE)
    mobile = read_fixed_fragments(MOBILE_FILE)

    print("=== 차수 물타기 「최대 얼마가 들어가는가」(dcaPlanNote) 두 벌 대조"
          "(보간식 제외) ===\n")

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
