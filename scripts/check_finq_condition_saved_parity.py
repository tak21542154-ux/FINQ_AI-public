#!/usr/bin/env python
"""조건검색식 진입 전략의 **저장된 라벨/고지** 판정 — 데스크톱·모바일 `finqConditionSaved.ts`
가 서로 "같은 한 벌"이라고 스스로 선언하는데(§178 — 두 파일 소스 직접 확인) 대조 스크립트가
0곳이다 (lane:dev 2026-10-26 — Q-115 가 "다음 회차 후보"로 남긴 형제 파일, Q-092~Q-116 과
같은 "사본" 계열을 이어 훑다가 찾았다).

★왜 FAIL 인가 — 양쪽 머리말이 스스로 "같은 한 벌" 이라고 못 박았다★
데스크톱 `:14`: "★이 파일은 폰(`alpha-mobile/src/lib/finqConditionSaved.ts`)과 **같은
한 벌**이다★ 같은 전략을 PC 와 폰으로 보는 고객이 다른 말을 읽으면 안 된다. 한쪽을 고치면
다른 쪽도 같이 고친다." 모바일 쪽도 동일 문장(파일 경로만 반대 방향)으로 선언한다.
`finqConditionSavedLabel()` 본문도 "라벨 표는 폰/PC 와 한 벌이라 여기서 손대면 같은 전략을
두 기기로 보는 고객이 다른 말을 읽는다"고 스스로 못 박는다. 이 파일은 어느 기존 스크립트에도
걸려 있지 않았다(scripts/ 전체 grep 으로 직접 확인).

머리말이 스스로 밝힌 차이만 빼고 대조한다 — 모바일에만 있는 `FinqConditionRetargetInput`/
`finqConditionRetargetApplies()` 는 머리말이 "PC(`StrategyRunList.canRetargetCondition`)와
한 벌"이라고 **다른 파일**을 짝으로 선언해(실측: `alpha-desktop/src/components/trading/
StrategyRunList.tsx` 의 `canRetargetCondition` 함수, lib 파일이 아님 — 직접 확인) 이 파일
대 파일 대조에서는 제외한다(추측으로 범위를 넓히지 않음, §178).
대조 대상:
  · `NAME_MAX` — 값이 갈리면 한쪽 화면만 조건식 이름을 더 길게/짧게 자른다.
  · `cleanName`·`finqConditionSavedVerdict`·`finqConditionSavedLabel`·
    `finqConditionSavedApplies`·`finqConditionSavedNote` — 판정·라벨·고지 함수 본문
    (주석·세미콜론 정규화 후).

갈라지면 무엇이 깨지는가: 한쪽 기기만 조건식 이름을 라벨에 끼워 넣거나(판정 드리프트) 서버
고지문을 못 띄워, 조건식이 지워진 전략을 한쪽 화면은 "감시중"이라 말하고 다른 화면은 침묵한다
— 고객은 같은 계정으로 PC 와 폰을 오간다.

  · `alpha-desktop/src/lib/finqConditionSaved.ts`
  · `alpha-mobile/src/lib/finqConditionSaved.ts`

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) — 한쪽만 고치면
나머지가 조용히 옛 로직으로 남는다.

실행: python scripts/check_finq_condition_saved_parity.py
종료코드 0 = 대조 대상 전부 같다 / 1 = 갈라졌다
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
DESKTOP = ROOT / "alpha-desktop" / "src" / "lib" / "finqConditionSaved.ts"
MOBILE = ROOT / "alpha-mobile" / "src" / "lib" / "finqConditionSaved.ts"

_MAX_RE = re.compile(r"const NAME_MAX\s*=\s*(\d+)")

_FUNCTIONS = [
    "cleanName",
    "finqConditionSavedVerdict",
    "finqConditionSavedLabel",
    "finqConditionSavedApplies",
    "finqConditionSavedNote",
]


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def _function_body(text: str, name: str, path: Path) -> str:
    """`function {name}(` 의 매개변수·본문을 중첩 깊이로 추적해 본문만 뽑는다
    (`function`/`export function` 양쪽, 매개변수 안의 객체 타입 리터럴도 흡수)."""
    m = re.search(rf"function\s+{re.escape(name)}\s*\(", text)
    if not m:
        raise RuntimeError(f"{path}: function {name} 을 못 찾았다")
    i = m.end() - 1  # 매개변수 여는 '(' 위치
    depth = 0
    j = i
    while j < len(text):
        c = text[j]
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth == 0:
                break
        j += 1
    else:
        raise RuntimeError(f"{path}: {name} 매개변수 닫는 괄호를 못 찾았다")
    k = text.index("{", j + 1)
    depth = 0
    for p in range(k, len(text)):
        c = text[p]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return text[k + 1:p]
    raise RuntimeError(f"{path}: {name} 본문 닫는 괄호를 못 찾았다")


def _normalize(body: str) -> str:
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.DOTALL)
    lines = []
    for line in body.splitlines():
        idx = line.find("//")
        lines.append(line[:idx] if idx != -1 else line)
    body = "\n".join(lines)
    body = body.replace("'", '"')
    body = body.replace(";", "")
    body = re.sub(r",(\s*[)\]}])", r"\1", body)
    body = re.sub(r"\s+", " ", body)
    body = re.sub(r"([(\[{])\s+", r"\1", body)
    body = re.sub(r"\s+([)\]}])", r"\1", body)
    return body.strip()


def main() -> int:
    if not DESKTOP.exists() or not MOBILE.exists():
        print("건너뜀 — finqConditionSaved.ts 가 한쪽에 없다")
        return 0

    d_text = DESKTOP.read_text(encoding="utf-8")
    m_text = MOBILE.read_text(encoding="utf-8")

    print("=== 조건검색식 저장 라벨/고지 판정(finqConditionSaved.ts) 두 벌 대조 ===\n")
    bad = 0

    d_max = _match(_MAX_RE, d_text, DESKTOP)
    m_max = _match(_MAX_RE, m_text, MOBILE)
    if d_max == m_max:
        print(f"  [OK] NAME_MAX 일치 ({d_max!r})")
    else:
        bad += 1
        print(f"  [FAIL] NAME_MAX 불일치 — 데스크톱={d_max!r} / 모바일={m_max!r}")

    for fn in _FUNCTIONS:
        d_body = _normalize(_function_body(d_text, fn, DESKTOP))
        m_body = _normalize(_function_body(m_text, fn, MOBILE))
        if d_body == m_body:
            print(f"  [OK] {fn}() 본문 일치(주석·세미콜론 제외)")
        else:
            bad += 1
            print(f"  [FAIL] {fn}() 본문 불일치(주석·세미콜론 제외)")
            print(f"       데스크톱: {d_body}")
            print(f"       모바일:   {m_body}")

    if bad == 0:
        print("\n=== 전부 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 파일을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
