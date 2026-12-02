#!/usr/bin/env python
"""인스턴스 [정지] 결과를 고객 말로 옮기는 `instanceStopResult.ts`가 데스크톱·
모바일·`alpha-web-trading` **세 벌**인데(Q-098 이 `instancePauseResult.ts` 를
본 뒤 "분량이 더 크다"며 남겨 둔 다음 회차 후보) 대조가 0곳이다
(lane:dev 2026-10-26 — scripts/ 전체 grep 으로 직접 확인, §178 추측 아님).

★왜 FAIL 인가 — 세 파일 모두 스스로 "같은 말" 이라고 선언했다★
  · 데스크톱 머리말: "폰과 같은 말 한 벌이다" (`instancePauseResult` 자매 선언과
    같은 자리, `pausedText` 주석 "폰도 같은 회차에 같은 한 벌로 맞췄다")
  · 모바일 머리말: "★PC 와 같은 규칙 한 벌이다★ … 본문 문구가 같다"
  · 웹 머리말: "★글자를 새로 짓지 않았다★ 아래 네 상수는 PC `instanceStopResult.ts`
    와 ★한 글자도 같다★ — ★시험이 PC 소스를 읽어 견준다★(사본이 아니라 못질이다)."
    + `SNIPER_STILL_RUNNING_LEAD`: "PC `SNIPER_STILL_RUNNING_LEAD` 와 한 글자도
    같다."

대조 대상 — `instanceStopVerdict()` 가 세 분기(stopped·stop_failed·unknown)
마다 짓는 `text:` 값에서 "고정 글자" 만 순서대로 뽑아 세 파일을 견준다:
  · 문자열/템플릿 리터럴의 글자 그대로(템플릿의 `${...}` 는 **알려진 문자열
    상수**(각 파일의 `export const NAME = '...'`)를 가리키면 그 글자로 풀고,
    아니면 `<X>`).
  · 알려진 문자열 상수를 가리키는 바로(bare) 식별자(웹이 `INSTANCE_STOP_OK_TEXT`
    처럼 `+` 로 이어 붙이는 자리) 도 그 글자로 푼다.
  · 함수 호출(`pausedText(res)`·`sniperText(res)`·`sniperHaltText(res, {…})` 등,
    괄호 깊이를 추적해 안쪽은 보지 않는다)과 그 외 변수(`res`·`status`·`paused`
    같은 실행 중에만 정해지는 값)는 `<X>` 하나로 가린다 — 세 파일이 부르는
    함수·변수 이름이 달라도(웹만 `sniperHaltText`, 반환 객체 모양도 다르다)
    "여기에 어떤 고정 문장이 들어가는가" 만 보겠다는 뜻이다.
이렇게 해야 데스크톱·모바일의 템플릿 리터럴(`${pausedText(res)}`)과 웹의
`+` 이어붙이기(`INSTANCE_STOP_FAIL_TAIL`)가 **같은 글자를 말하는지**를 구조
차이에 상관없이 견줄 수 있다.

`SNIPER_STILL_RUNNING_LEAD` 는 추가로 데스크톱 `instanceSniperHalt.ts`(PC·폰이
이미 공유하는 한 벌 — Q-096 이 대조해 둔 자리)와 웹의 로컬 사본을 직접 비교한다
— 웹만 그 문장을 통째로 다시 적어 둔 자리라 Q-096 의 대조망 밖이다.

★이번 회차가 다루지 않는 것(다음 회차 후보로 남긴다)★
  · 웹 `sniperHaltText()` 의 다섯 갈래 전체와 PC `instanceSniperHalt.sniperText()`
    의 본문 대조("짚음 한 토막만 다르고 나머지는 한 글자도 같다"는 웹 머리말의
    주장) — 함수 이름·반환 지점 수가 달라 단순 literal-시퀀스 비교를 못 쓴다.
  · `SCHEDULED_MAIN_TAB_LABEL`·`SNIPER_SCREEN_TAB_LABEL` 이 PC 가 실제로 그리는
    탭 이름(`TradingScreen.tsx`)과 같은지.

갈라지면 무엇이 깨지는가: 같은 실계좌를 PC·폰·웹 중 어느 화면으로 정지하든
"매매 엔진·코인 봇이 실제로 멈췄는지" 를 다른 말로 들으면 안 된다 — 실자금이
걸린 판정이다.

세 파일은 서로 import 하지 않는다(RN·Electron·웹은 서로의 src 를 못 읽는다).

실행: python scripts/check_instance_stop_result_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceStopResult.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "instanceStopResult.ts"
WEB_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "instanceStopResult.ts"
DESKTOP_SNIPER_HALT_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceSniperHalt.ts"

FUNC_NAME = "instanceStopVerdict"
TEXT_KEY_RE = re.compile(r"\btext:\s*")

CONST_RE = re.compile(r"export const ([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(['\"])((?:\\.|(?!\2).)*)\2")


def strip_comments(text: str) -> str:
    """`/* ... */` 블록 주석과 `//` 줄 주석을 지운다(문자열 안에 `//`가 없는
    이 파일들에만 쓰는 단순 규칙 — 범용 파서가 아니다)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    out = []
    for line in text.splitlines():
        idx = line.find("//")
        out.append(line[:idx] if idx != -1 else line)
    return "\n".join(out)


def read_string_consts(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    return {name: value for name, _, value in CONST_RE.findall(text)}


def extract_function_body(text: str, name: str) -> str:
    """`function NAME(` 뒤 매개변수 목록(괄호 깊이 추적)을 지나, 그 다음
    실제 함수 몸통 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이 추적)."""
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


def scan_field_value(body: str, start: int) -> str:
    """`text:` 뒤(`start`)부터 그 칸의 값만 잘라낸다 — 값 자체가 끝나는 지점
    (깊이 0 에서 만나는 `,` 또는 `}`, 문자열·괄호 안쪽은 건너뜀)을 추적한다."""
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
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            if depth == 0:
                return body[start:i]
            depth -= 1
        elif depth == 0 and ch == ",":
            return body[start:i]
        i += 1
    return body[start:i]


def resolve_template(content: str, consts: dict[str, str]) -> str:
    """템플릿 리터럴 내용에서 `${ ... }` (중괄호 깊이 추적)를 **알려진 문자열
    상수** 면 그 글자로 풀고, 아니면 고정 토큰 `<X>` 로 바꾼다."""
    out = []
    i = 0
    n = len(content)
    while i < n:
        if content[i : i + 2] == "${":
            depth = 1
            j = i + 2
            start = j
            while j < n and depth > 0:
                if content[j] == "{":
                    depth += 1
                elif content[j] == "}":
                    depth -= 1
                j += 1
            inner = content[start : j - 1].strip()
            out.append(consts.get(inner, "<X>"))
            i = j
        else:
            out.append(content[i])
            i += 1
    return "".join(out)


def extract_literal_sequence(raw: str, consts: dict[str, str]) -> str:
    """식 전체에서 "이 자리에 어떤 고정 글자가 들어가는가" 만 순서대로 뽑아
    이어 붙인다. 문자열/템플릿 리터럴은 그대로(템플릿은 `resolve_template`),
    알려진 문자열 상수를 가리키는 바로(bare) 식별자도 그 글자로 푼다.
    함수 호출(`name(...)`, 괄호 깊이 추적 — 안쪽은 보지 않는다)과 그 외
    식별자(변수)는 `<X>` 하나로 가린다. 연산자·공백·쉼표·물음표·콜론은
    버린다(순회 중 그냥 한 글자씩 지나간다)."""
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
            out.append(resolve_template(content, consts) if ch == "`" else content)
            i = j + 1
        elif ch.isalpha() or ch == "_":
            j = i
            while j < n and (raw[j].isalnum() or raw[j] == "_"):
                j += 1
            name = raw[i:j]
            k = j
            while k < n and raw[k] == " ":
                k += 1
            if k < n and raw[k] == "(":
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
            elif name in consts:
                out.append(consts[name])
                i = j
            else:
                out.append("<X>")
                i = j
        else:
            i += 1
    return re.sub(r"\s+", " ", "".join(out)).strip()


def read_text_branches(path: Path) -> list[str]:
    raw_text = path.read_text(encoding="utf-8")
    consts = read_string_consts(path)
    body = strip_comments(extract_function_body(raw_text, FUNC_NAME))
    branches = []
    for m in TEXT_KEY_RE.finditer(body):
        branches.append(extract_literal_sequence(scan_field_value(body, m.end()), consts))
    return branches


def main() -> int:
    files = {"데스크톱": DESKTOP_FILE, "모바일": MOBILE_FILE, "웹(alpha-web-trading)": WEB_FILE}
    missing = [label for label, p in files.items() if not p.exists()]
    if missing:
        print(f"건너뜀 — instanceStopResult.ts 가 없다: {', '.join(missing)}")
        return 0

    print("=== 인스턴스 [정지] 결과 안내 문구 세 벌 대조"
          "(함수 호출·변수·반환객체 모양 제외, 고정 문장만) ===\n")

    bad = 0

    branches = {label: read_text_branches(p) for label, p in files.items()}
    lengths = {label: len(v) for label, v in branches.items()}
    if len(set(lengths.values())) != 1:
        bad += 1
        print(f"  ❌ text 분기 수가 다르다: {lengths}")
    else:
        n = next(iter(lengths.values()))
        labels = list(branches.keys())
        for idx in range(n):
            values = {label: branches[label][idx] for label in labels}
            if len(set(values.values())) == 1:
                continue
            bad += 1
            print(f"  ❌ 분기 {idx + 1}번째 text 가 갈라졌다")
            for label, v in values.items():
                print(f"       {label}={v!r}")
        if bad == 0:
            print(f"  ✅ 세 벌이 같다 ({n}개 분기)")

    desktop_sniper_consts = read_string_consts(DESKTOP_SNIPER_HALT_FILE)
    web_consts = read_string_consts(WEB_FILE)
    name = "SNIPER_STILL_RUNNING_LEAD"
    d_lead = desktop_sniper_consts.get(name)
    w_lead = web_consts.get(name)
    if d_lead is None or w_lead is None:
        bad += 1
        print(f"  ❌ {name} 를 한쪽에서 못 찾았다 (데스크톱={d_lead!r} / 웹={w_lead!r})")
    elif d_lead != w_lead:
        bad += 1
        print(f"  ❌ {name} 가 갈라졌다")
        print(f"       데스크톱(instanceSniperHalt.ts)={d_lead!r}")
        print(f"       웹(instanceStopResult.ts)       ={w_lead!r}")
    else:
        print(f"  ✅ {name} 가 같다 (데스크톱 instanceSniperHalt.ts ↔ 웹 로컬 사본)")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
