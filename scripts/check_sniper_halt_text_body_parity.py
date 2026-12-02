#!/usr/bin/env python
"""Q-100(`check_instance_stop_result_parity.py`)이 "함수 이름·반환 지점 수가
달라 이번 회차의 literal-시퀀스 비교로는 못 다룬다"며 남겨 둔 다음 회차 후보
두 건을 닫는다(lane:dev 2026-10-26 — §178, 소스 직접 확인. 추측 아님):

★1) 웹 `sniperHaltText()` 다섯 갈래 전체 ↔ PC `instanceSniperHalt.sniperText()`★
  웹 `alpha-web-trading/src/lib/instanceStopResult.ts` 머리말(150행 부근)이
  스스로 "다섯 갈래의 문장은 PC `instanceSniperHalt.ts` 와 ⟪짚음 한 토막⟫만
  다르고 나머지는 한 글자도 같다"고 선언한다. 그 "짚음"은 못 찾아간 화면을
  대신 짚는 자리(웹=`SNIPER_APP_POINTER`, PC=`SNIPER_SCREEN_NAME`)뿐이라
  **대조 대상에서 일부러 뺀다** — 두 함수 이름(`sniperHaltText`/`sniperText`)·
  보조함수 이름(`sniperWhyText`/`whyText`·`sniperPositionsText`/`positionsText`)
  이 서로 달라 글자 그대로는 못 비교하므로, 두 함수 몸통에서 "고정 글자가
  어디에 어떤 모양으로 나오는가" 만 남기고 식별자·함수호출은 전부 `<X>` 로
  가린 뒤(Q-100 과 같은 literal-시퀀스 방식) 완전일치를 요구한다.

★2) `SCHEDULED_MAIN_TAB_LABEL`·`SNIPER_SCREEN_TAB_LABEL` ↔ PC 가 실제로
   그리는 탭 이름★
  두 상수(웹 `instanceStopResult.ts`, 대조 겸 PC 쪽 원본인
  `alpha-desktop/src/lib/scheduledResumeGuide.ts` 의 `SCHEDULED_MAIN_TAB_LABEL`·
  `alpha-desktop/src/lib/instanceSniperHalt.ts` 의 `SNIPER_SCREEN_NAME`)이
  가리키는 탭 이름이 `alpha-desktop/src/screens/TradingScreen.tsx` 의
  `MAIN_TABS`(id `scheduled`·`sniper`)가 **실제로 그리는 글자**와 같은지
  직접 대조한다 — PC `instanceSniperHalt.ts` 자신의 머리말이 "2026-09-23 에
  탭 이름을 잘못 짚은 전례(「실시간매매」)가 있다"고 적어 둔 바로 그 종류의
  결함을 다음에도 잡으려는 것이다. 이 칸이 비면 고객은 안내가 가리키는
  탭을 찾아도 그 화면이 없다.

갈라지면 무엇이 깨지는가: 코인 봇(WILD_SNIPER)이 거래소에 포지션을 남긴 채
멈췄다는 §178 성격의 안내가 PC·웹에서 다른 말이 되거나, 안내가 가리키는
탭이 화면에 없는 탭이 된다 — 실자금이 걸린 판정이다.

실행: python scripts/check_sniper_halt_text_body_parity.py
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

DESKTOP_SNIPER_HALT_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceSniperHalt.ts"
WEB_STOP_RESULT_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "instanceStopResult.ts"
DESKTOP_SCHEDULED_GUIDE_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "scheduledResumeGuide.ts"
DESKTOP_TRADING_SCREEN_FILE = ROOT / "alpha-desktop" / "src" / "screens" / "TradingScreen.tsx"

# 두 함수가 "못 찾아간 화면을 대신 짚는" 자리 — 머리말이 스스로 밝힌 유일한
# 의도된 차이라 literal-시퀀스에서 제외한다(식별자로 두면 자동으로 <X> 처리됨).
POINTER_IDENTIFIERS = {"SNIPER_APP_POINTER", "SNIPER_SCREEN_NAME"}


def strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    out = []
    for line in text.splitlines():
        idx = line.find("//")
        out.append(line[:idx] if idx != -1 else line)
    return "\n".join(out)


def extract_function_body(text: str, name: str) -> str:
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    paren_start = m.end() - 1
    depth = 0
    i = paren_start
    while i < len(text):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                break
        i += 1
    else:
        raise RuntimeError(f"함수 {name} 의 매개변수 괄호가 안 닫혔다")
    brace_start = text.index("{", i + 1)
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


# `return (`·`if (` 처럼 키워드 뒤에 괄호가 바로 오는 자리를 "함수호출"로 오판하면
# 그 뒤 괄호 전체(문자열이 들어있는 여러 줄짜리 식)가 통째로 `<X>` 하나에 삼켜진다
# — 키워드는 식별자로만 가리고, 뒤따르는 괄호는 평범한 구조 문자로 취급해 안쪽까지
# 계속 훑도록 제외한다.
_JS_KEYWORDS = {
    "if", "else", "return", "while", "for", "switch", "case", "catch",
    "function", "typeof", "do", "in", "of", "new", "throw",
}


def extract_literal_sequence(raw: str) -> str:
    """문자열 리터럴 글자는 그대로 두고, 식별자(함수호출 포함)는 전부 `<X>`
    하나로 가려 "고정 글자가 어디에 어떤 모양으로 나오는가" 만 남긴다.
    (Q-100 `check_instance_stop_result_parity.py` 의 같은 이름 함수를 이
    자리에 맞게 단순화한 것 — 알려진 문자열 상수 치환 없이 전부 `<X>` 로
    가리므로 `POINTER_IDENTIFIERS` 같은 의도된 차이는 자동으로 흡수된다.)"""
    out: list[str] = []
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if ch in ("'", '"', "`"):
            j = i + 1
            while j < n and raw[j] != ch:
                if raw[j] == "\\":
                    j += 2
                    continue
                j += 1
            content = raw[i + 1 : j]
            if ch == "`":
                # 템플릿 리터럴 — `${...}` 는 안쪽을 보지 않고 통째로 <X> 로.
                content = re.sub(r"\$\{[^}]*\}", "<X>", content)
            out.append(content)
            i = j + 1
        elif ch.isalpha() or ch == "_":
            j = i
            while j < n and (raw[j].isalnum() or raw[j] == "_"):
                j += 1
            name = raw[i:j]
            k = j
            while k < n and raw[k] in " \t\n":
                k += 1
            if name not in _JS_KEYWORDS and k < n and raw[k] == "(":
                depth = 0
                m = k
                while m < n:
                    if raw[m] == "(":
                        depth += 1
                    elif raw[m] == ")":
                        depth -= 1
                        if depth == 0:
                            m += 1
                            break
                    m += 1
                out.append("<X>")
                i = m
            else:
                out.append("<X>")
                i = j
        else:
            i += 1
    return re.sub(r"\s+", " ", "".join(out)).strip()


def check_body_parity() -> int:
    if not DESKTOP_SNIPER_HALT_FILE.exists() or not WEB_STOP_RESULT_FILE.exists():
        print("건너뜀 — instanceSniperHalt.ts 또는 웹 instanceStopResult.ts 가 없다")
        return 0

    desktop_text = strip_comments(DESKTOP_SNIPER_HALT_FILE.read_text(encoding="utf-8"))
    web_text = strip_comments(WEB_STOP_RESULT_FILE.read_text(encoding="utf-8"))

    desktop_body = extract_function_body(desktop_text, "sniperText")
    web_body = extract_function_body(web_text, "sniperHaltText")

    desktop_seq = extract_literal_sequence(desktop_body)
    web_seq = extract_literal_sequence(web_body)

    print("=== 코인 봇 정지 안내 본문 — PC `sniperText()` ↔ 웹 `sniperHaltText()` ===\n")
    if desktop_seq == web_seq:
        print("  ✅ 고정 글자 배열이 같다 (짚음 자리·함수/변수 이름 제외)")
        return 0
    print("  ❌ 갈라졌다")
    print(f"       PC(instanceSniperHalt.sniperText) ={desktop_seq!r}")
    print(f"       웹(instanceStopResult.sniperHaltText)={web_seq!r}")
    return 1


def extract_main_tabs(text: str) -> dict[str, str]:
    m = re.search(r"MAIN_TABS[^=]*=\s*\[(.*?)\]\s*$", text, flags=re.S | re.M)
    if not m:
        raise RuntimeError("MAIN_TABS 배열을 못 찾았다")
    body = m.group(1)
    out: dict[str, str] = {}
    for entry in re.finditer(
        r"id:\s*'([^']+)'\s*,\s*label:\s*'([^']+)'", body
    ):
        out[entry.group(1)] = entry.group(2)
    return out


def extract_const(text: str, name: str) -> str | None:
    m = re.search(
        r"export const " + re.escape(name) + r"\s*=\s*\n?\s*'([^']*)'", text
    )
    return m.group(1) if m else None


def extract_sniper_screen_tab_label(text: str) -> str | None:
    """`SNIPER_SCREEN_NAME` = '「<탭 이름>」 탭의 「WILD_SNIPER」 패널' 에서
    탭 이름만 뽑는다."""
    value = extract_const(text, "SNIPER_SCREEN_NAME")
    if value is None:
        return None
    m = re.match(r"「([^」]+)」", value)
    return m.group(1) if m else None


def check_tab_label_parity() -> int:
    files = {
        "PC scheduledResumeGuide.ts": DESKTOP_SCHEDULED_GUIDE_FILE,
        "PC instanceSniperHalt.ts": DESKTOP_SNIPER_HALT_FILE,
        "PC TradingScreen.tsx": DESKTOP_TRADING_SCREEN_FILE,
        "웹 instanceStopResult.ts": WEB_STOP_RESULT_FILE,
    }
    missing = [label for label, p in files.items() if not p.exists()]
    if missing:
        print(f"건너뜀 — 파일이 없다: {', '.join(missing)}")
        return 0

    screen_text = DESKTOP_TRADING_SCREEN_FILE.read_text(encoding="utf-8")
    tabs = extract_main_tabs(screen_text)

    desktop_scheduled_label = extract_const(
        DESKTOP_SCHEDULED_GUIDE_FILE.read_text(encoding="utf-8"), "SCHEDULED_MAIN_TAB_LABEL"
    )
    desktop_sniper_label = extract_sniper_screen_tab_label(
        DESKTOP_SNIPER_HALT_FILE.read_text(encoding="utf-8")
    )
    web_text = WEB_STOP_RESULT_FILE.read_text(encoding="utf-8")
    web_scheduled_label = extract_const(web_text, "SCHEDULED_MAIN_TAB_LABEL")
    web_sniper_label = extract_const(web_text, "SNIPER_SCREEN_TAB_LABEL")

    checks = [
        ("예약매매 탭 (id=scheduled)", tabs.get("scheduled"), {
            "PC scheduledResumeGuide.SCHEDULED_MAIN_TAB_LABEL": desktop_scheduled_label,
            "웹 instanceStopResult.SCHEDULED_MAIN_TAB_LABEL": web_scheduled_label,
        }),
        ("SNIPER 시그널 탭 (id=sniper)", tabs.get("sniper"), {
            "PC instanceSniperHalt.SNIPER_SCREEN_NAME 의 탭 이름": desktop_sniper_label,
            "웹 instanceStopResult.SNIPER_SCREEN_TAB_LABEL": web_sniper_label,
        }),
    ]

    print("=== 탭 이름표 — PC `TradingScreen.tsx` MAIN_TABS 실제 렌더 글자 대조 ===\n")
    bad = 0
    for tab_label, real_label, claims in checks:
        if real_label is None:
            bad += 1
            print(f"  ❌ {tab_label} 를 TradingScreen.tsx MAIN_TABS 에서 못 찾았다")
            continue
        for source, value in claims.items():
            if value is None:
                bad += 1
                print(f"  ❌ {source} 를 못 찾았다")
            elif value != real_label:
                bad += 1
                print(f"  ❌ {tab_label}: 실제 탭 글자={real_label!r} ↔ {source}={value!r}")
    if bad == 0:
        print("  ✅ 두 탭 모두 실제 렌더 글자와 같다 (예약매매·SNIPER 시그널)")
        return 0
    return 1


def main() -> int:
    bad = 0
    bad += check_body_parity()
    print()
    bad += check_tab_label_parity()
    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 — 위 항목을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
