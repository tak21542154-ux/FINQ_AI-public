#!/usr/bin/env python
"""국내 선물·옵션(`kr_futures`·`kr_options`)은 `_LIVE_ORDER_ENABLED=False` 라
주문이 증권사로 전송되지 않는다 — 그 사실을 고객에게 말하는 `liveOrderBlockedNotice.ts`
가 데스크톱·모바일 두 벌인데 대조가 없었다(lane:dev 2026-10-26 신규 발굴 — "사본"
계열 추가 탐색, check_qty_text_parity.py·기존 instance* 계열 어디에도 이 파일 이름이
걸려 있지 않음을 grep 으로 직접 확인).

★왜 FAIL 인가 — 두 파일이 스스로 "같은 말" 이라고 선언했다★
  · 데스크톱 머리말(`strategyCreatedText` 주석): "폰 쪽 같은 규약 … `scheduledCreatedText`"
  · 데스크톱 머리말(`marketplaceLiveOrderBlockedNotice` 주석): "문구는 폰과 같은 말이다"
  · 데스크톱 머리말(최상단): "판정을 두 벌로 만들지 않는다 … (폰 쪽 같은 규약:
    `alpha-mobile/src/lib/liveOrderBlockedNotice.ts`)"
(§178 — 추측 아님, 두 파일 소스 직접 확인). 실자금 주문이 실제로 나가는지 아닌지를
말하는 문장이라 (18)·(22)·(23)·(26)과 같은 모양이다.

대조 대상 — 두 기기가 "같다" 고 스스로 선언한 세 자리만, 함수 전체를 바이트로
비교하지 않는다(반환 객체 모양·함수 시그니처·`LIVE_ORDER_BLOCKED_MARK` 는 두 파일이
"일부러 다르다" 고 선언해 뺐다 — 데스크톱은 `⊘`/`⛔`, 모바일은 `⚠`/`⛔` 로 가른다):
  1. `LIVE_ORDER_BLOCKED` 집합(자산군 키) — 판정을 가르는 그 집합 자체.
  2. `liveOrderBlockedNotice()` 가 짓는 `text:` 본문(계좌 목록 고지).
  3. `marketplaceLiveOrderBlockedNotice()` 가 짓는 `text:` 본문(전략마켓 상세 고지).
  4. 등록 성공 토스트/알림의 "다만 국내 선물·옵션은 …" 공통 사실 문장 — 데스크톱
     `strategyCreatedText` 와 모바일 `scheduledCreatedText` 는 접두(토스트 한 줄 /
     알림 두 줄)가 서로 다르게 생겨도 된다고 스스로 적어 두었으나, "다만" 이후
     사실 문장은 두 파일이 같은 말이라고 선언한 공용 조각이다.

갈라지면 무엇이 깨지는가: 같은 국내 선물·옵션 계좌를 PC 로 보는 고객과 폰으로 보는
고객이 "지금 주문이 실제로 나가는지" 를 다른 말로 듣는다 — 실자금이 걸린 판정이다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_live_order_blocked_notice_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "liveOrderBlockedNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "liveOrderBlockedNotice.ts"

STRING_LITERAL_RE = re.compile(
    r"'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\"|`((?:\\.|[^`\\])*)`"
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
    """`function NAME(` 뒤 매개변수 목록(괄호 깊이 추적 — 인라인 객체 타입
    `{ asset_class?: string | null }` 처럼 매개변수 **안에** `{`가 있어도
    속지 않는다)을 지나, 반환형 표기 뒤 실제 함수 몸통 `{` 부터 짝이 맞는 `}`
    까지(중괄호 깊이 추적)."""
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


def mask_interpolations(body: str) -> str:
    """템플릿 리터럴의 `${ ... }` 부분(중괄호 깊이 추적)을 고정 토큰 `<X>` 로
    바꾼다 — 보간식 안쪽 변수명이 아니라 '여기에 어떤 값이 들어가는가'만 본다."""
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


def concat_literals(raw: str) -> str:
    """`'...' + '...' + \\`...\\`` 처럼 이어 붙인 문자열 리터럴을 순서대로
    찾아 글자만 이어 붙인다(연산자·줄바꿈·공백은 버리고, 각 리터럴 안의 공백은
    그대로 둔다 — 소스가 이미 필요한 공백을 리터럴 안에 넣어 두었다)."""
    parts = []
    for m in STRING_LITERAL_RE.finditer(raw):
        parts.append(m.group(1) or m.group(2) or m.group(3) or "")
    return "".join(parts)


def normalize(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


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
        elif ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        elif depth == 0 and ch in ",}":
            return body[start:i]
        i += 1
    return body[start:i]


def read_notice_text(path: Path, func_name: str) -> str:
    """`func_name()` 본문에서 `text:` 필드 값을 뽑아 글자만 이어 붙인다."""
    text = strip_comments(path.read_text(encoding="utf-8"))
    body = extract_function_body(text, func_name)
    m = re.search(r"text:\s*", body)
    if not m:
        raise RuntimeError(f"{func_name} 에 text: 필드가 없다")
    raw = scan_field_value(body, m.end())
    return normalize(concat_literals(mask_interpolations(raw)))


def read_blocked_set(path: Path) -> set[str]:
    text = strip_comments(path.read_text(encoding="utf-8"))
    m = re.search(r"LIVE_ORDER_BLOCKED\s*=\s*new Set\(\[([^\]]*)\]\)", text)
    if not m:
        raise RuntimeError("LIVE_ORDER_BLOCKED 집합을 못 찾았다")
    return {g for g in re.findall(r"['\"]([^'\"]*)['\"]", m.group(1))}


def read_blocked_fact_sentence(path: Path, func_name: str) -> str:
    """등록 성공 토스트/알림 함수의 **마지막** return(= 막힌 자산군 분기)에서
    "다만" 이후 공용 사실 문장만 뽑는다. 그 앞 접두(토스트 한 줄 vs 알림 두 줄)는
    두 파일이 "일부러 다르게" 적는다고 선언한 자리라 대조에서 뺀다."""
    text = strip_comments(path.read_text(encoding="utf-8"))
    body = extract_function_body(text, func_name)
    last_return = None
    for m in re.finditer(r"\breturn\b", body):
        last_return = m
    if last_return is None:
        raise RuntimeError(f"{func_name} 에 return 이 없다")
    tail = concat_literals(mask_interpolations(body[last_return.end() :]))
    idx = tail.find("다만")
    if idx == -1:
        raise RuntimeError(f"{func_name} 의 막힌 분기에서 '다만' 사실 문장을 못 찾았다")
    return normalize(tail[idx:])


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — liveOrderBlockedNotice.ts 가 한쪽에 없다")
        return 0

    print("=== 국내 선물·옵션 주문 미전송 고지(liveOrderBlockedNotice.ts) 두 벌 대조"
          "(LIVE_ORDER_BLOCKED_MARK·반환객체 모양·함수 시그니처 제외) ===\n")

    bad = 0

    desktop_set = read_blocked_set(DESKTOP_FILE)
    mobile_set = read_blocked_set(MOBILE_FILE)
    if desktop_set != mobile_set:
        bad += 1
        print("  ❌ LIVE_ORDER_BLOCKED 집합이 다르다")
        print(f"       데스크톱={sorted(desktop_set)!r}")
        print(f"       모바일 ={sorted(mobile_set)!r}")
    else:
        print(f"  ✅ LIVE_ORDER_BLOCKED 집합이 같다 ({sorted(desktop_set)!r})")

    checks = [
        ("계좌 목록 고지(liveOrderBlockedNotice)", "liveOrderBlockedNotice"),
        ("전략마켓 상세 고지(marketplaceLiveOrderBlockedNotice)", "marketplaceLiveOrderBlockedNotice"),
    ]
    for label, func_name in checks:
        d = read_notice_text(DESKTOP_FILE, func_name)
        m = read_notice_text(MOBILE_FILE, func_name)
        if d != m:
            bad += 1
            print(f"  ❌ {label} text 가 갈라졌다")
            print(f"       데스크톱={d!r}")
            print(f"       모바일 ={m!r}")
        else:
            print(f"  ✅ {label} text 가 같다")

    d_fact = read_blocked_fact_sentence(DESKTOP_FILE, "strategyCreatedText")
    m_fact = read_blocked_fact_sentence(MOBILE_FILE, "scheduledCreatedText")
    if d_fact != m_fact:
        bad += 1
        print("  ❌ 등록 성공 고지의 '다만 …' 공용 사실 문장이 갈라졌다")
        print(f"       데스크톱(strategyCreatedText)={d_fact!r}")
        print(f"       모바일 (scheduledCreatedText)={m_fact!r}")
    else:
        print("  ✅ 등록 성공 고지의 '다만 …' 공용 사실 문장이 같다")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
