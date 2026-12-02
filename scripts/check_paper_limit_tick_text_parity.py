#!/usr/bin/env python
"""내장 모의투자 지정가 호가 안내(`paperLimitTick.ts`)가 데스크톱·모바일 양쪽
머리말에서 스스로 "한 글자도 다르지 않다"고 선언하는데 대조가 0곳이다
(lane:dev 2026-10-26 — Q-070~Q-094 와 같은 "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "글자까지 같다" 고 선언했다★
  · PC 머리말: "여기 문장은 폰과 **한 글자도 다르지 않게** 맞춘다."
  · 폰 `paperPendingTickNote` 머리말: "★PC 와 한 글자도 다르지 않다★ 문장은
    `alpha-desktop/src/lib/paperLimitTick.ts` 의 같은 이름 함수와 한 벌이다."
  · PC `paperPendingTickNote` 머리말: "★폰과 한 글자도 다르지 않다★ 문장은
    `alpha-mobile/src/lib/paperLimitTick.ts` 의 같은 이름 함수와 한 벌이다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 이 파일은 어느 기존 스크립트에도
걸려 있지 않았다(scripts/ 전체 grep 으로 직접 확인) — 표(krxTick·cryptoKrwTick)
는 이미 각자 parity 체크가 있지만, 이 파일이 **그 표를 써서 짓는 안내 문장
자체**는 아무도 대조하지 않는다.

대조 대상은 안내 문장을 짓는 네 함수다 — `paperTickHint` · `paperOffTickWarning`
· `krwCryptoRealTickWarning` · `paperPendingTickNote`. 함수 시그니처의 타입
표기(PC 는 `PaperMarket | string`, 폰은 `string`)·세미콜론·인용부호 스타일은
기기마다 다를 수 있어 코드 전체가 아니라, 반환 문자열의 **고정 글자 부분**만
뽑아 대조한다(변수로 끼워 넣는 숫자·방향 등 보간식은 둘 다 같은 자리에 같은
식이 있는지만 본다).

갈라지면 무엇이 깨지는가: 같은 모의투자 지정가 주문을 PC 로 내는 고객과 폰으로
내는 고객이 "호가가 안 맞으면 무슨 일이 생기는지"를 다르게 듣는다 — 한쪽만
문구를 고치면 나머지가 조용히 옛 글자로 남는다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_paper_limit_tick_text_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "paperLimitTick.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "paperLimitTick.ts"

FUNCS = (
    "paperTickHint",
    "paperOffTickWarning",
    "krwCryptoRealTickWarning",
    "paperPendingTickNote",
)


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


def mask_interpolations(body: str) -> str:
    """템플릿 리터럴의 `${ ... }` 부분(중괄호 깊이 추적)을 고정 토큰 `<X>` 로
    바꾼다 — 보간식의 변수명·코드 스타일이 아니라 '여기에 값이 들어간다'는
    자리만 맞는지 본다."""
    out = []
    i = 0
    while i < len(body):
        if body[i : i + 2] == "${":
            depth = 1
            j = i + 2
            while j < len(body) and depth > 0:
                if body[j] == "{":
                    depth += 1
                elif body[j] == "}":
                    depth -= 1
                j += 1
            out.append("<X>")
            i = j
        else:
            out.append(body[i])
            i += 1
    return "".join(out)


def normalize(body: str) -> str:
    body = strip_comments(body)
    body = mask_interpolations(body)
    body = body.replace("'", '"')
    body = re.sub(r";", "", body)
    body = re.sub(r"\s+", " ", body).strip()
    return body


def read_normalized_funcs(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    out: dict[str, str] = {}
    for name in FUNCS:
        out[name] = normalize(extract_function_body(text, name))
    return out


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — paperLimitTick.ts 가 한쪽에 없다")
        return 0

    desktop = read_normalized_funcs(DESKTOP_FILE)
    mobile = read_normalized_funcs(MOBILE_FILE)

    print("=== 모의투자 지정가 호가 안내 문장 두 벌 대조(보간식·타입표기·"
          "세미콜론 제외) ===\n")

    bad = 0
    for name in FUNCS:
        a, b = desktop[name], mobile[name]
        if a == b:
            continue
        bad += 1
        print(f"  ❌ {name} 가 갈라졌다")
        print(f"       데스크톱={a!r}")
        print(f"       모바일 ={b!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({', '.join(FUNCS)})")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
