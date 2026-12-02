#!/usr/bin/env python
"""조건검색식 종목대조 — 로그인 안내·요청 실패 안내·적용범위 고지
(`finqConditionSymbolCheck.ts`)가 데스크톱·모바일 양쪽 머리말/함수 주석에서 스스로
"PC 와 한 글자도 다르면 안 된다"·"PC/폰 한 글자도 다르면 안 된다"고 선언하는데
(§178 — 두 파일 소스 직접 확인) 대조 검사가 0곳이다(lane:dev 2026-10-26, Q-115 —
"사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 세 자리 모두 스스로 "한 글자도 다르면 안 된다" 라고 선언했다★
  · `FINQ_CONDITION_LOGIN_NOTE` — 모바일 머리말 "★PC 와 한 글자도 다르면 안
    된다★"(:153).
  · `finqConditionRequestFailNote()` — 모바일 머리말 "★PC/폰 한 글자도 다르면 안
    된다★"(:172), 401/503/404/400/기본 다섯 갈래의 판정 조건과 반환 문장.
  · `finqConditionSymbolScopeNote()` — 데스크톱 머리말 "★폰과 한 글자도 다르면
    안 된다★"(:148).

갈라지면 무엇이 깨지는가: 조건검색식 전략을 PC·폰으로 등록하는 고객이 같은 서버
거절(401/503/404/400)이나 같은 적용범위 고지에 다른 문장을 읽는다 — 어느 기기로
등록하느냐에 따라 "조건식이 잡는 다른 종목도 대신 사 준다"는 오해가 한쪽에서만
안 풀릴 수 있다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) — 한쪽만
고치면 나머지가 조용히 옛 값으로 남는다. (`finqConditionSymbolVerdict()`·
`finqConditionCheckGate()`·`finqConditionSymbolCheckBlock()` 은 머리말이 "같아야
한다"고 선언하지 않은 자리라 대조 대상에서 뺐다 — 추측으로 범위를 넓히지 않는다.
형제 파일 `finqConditionSaved.ts` 도 같은 "한 벌" 선언을 갖고 있으나 이번 회차는
다루지 않는다(다음 회차 후보).)

실행: python scripts/check_finq_condition_symbol_check_parity.py
종료코드 0 = 세 자리가 같다 / 1 = 갈라졌다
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
DESKTOP = ROOT / "alpha-desktop" / "src" / "lib" / "finqConditionSymbolCheck.ts"
MOBILE = ROOT / "alpha-mobile" / "src" / "lib" / "finqConditionSymbolCheck.ts"

_LOGIN_NOTE_RE = re.compile(r"export const FINQ_CONDITION_LOGIN_NOTE\s*=\s*\n?\s*'([^']*)'")


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def _brace_block(text: str, header: str, path: Path) -> str:
    idx = text.find(header)
    if idx < 0:
        raise RuntimeError(f"{path}: {header!r} 를 못 찾았다")
    start = text.index("{", idx)
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
    raise RuntimeError(f"{path}: {header!r} 의 닫는 괄호를 못 찾았다")


def _normalize(block: str) -> str:
    lines = []
    for line in block.splitlines():
        stripped = re.sub(r"\s*//.*$", "", line)
        stripped = stripped.strip().rstrip(";")
        if stripped:
            lines.append(stripped)
    return "\n".join(lines)


def scope_note_body(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    block = _brace_block(text, "export function finqConditionSymbolScopeNote(): string {", path)
    return _normalize(block)


def fail_note_body(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    block = _brace_block(
        text, "export function finqConditionRequestFailNote(err: unknown): string {", path
    )
    return _normalize(block)


def main() -> int:
    print("=== 조건검색식 종목대조(finqConditionSymbolCheck.ts) 두 벌 대조 ===\n")
    bad = 0

    d_text = DESKTOP.read_text(encoding="utf-8")
    m_text = MOBILE.read_text(encoding="utf-8")

    d_login = _match(_LOGIN_NOTE_RE, d_text, DESKTOP)
    m_login = _match(_LOGIN_NOTE_RE, m_text, MOBILE)
    if d_login == m_login:
        print("  [OK] FINQ_CONDITION_LOGIN_NOTE 일치")
    else:
        bad += 1
        print(f"  [FAIL] FINQ_CONDITION_LOGIN_NOTE 불일치 — 데스크톱={d_login!r} / 모바일={m_login!r}")

    d_scope = scope_note_body(DESKTOP)
    m_scope = scope_note_body(MOBILE)
    if d_scope == m_scope:
        print("  [OK] finqConditionSymbolScopeNote() 본문 일치(주석·세미콜론 제외)")
    else:
        bad += 1
        print("  [FAIL] finqConditionSymbolScopeNote() 본문 불일치(주석·세미콜론 제외)")
        print(f"       데스크톱:\n{d_scope}\n       모바일:\n{m_scope}")

    d_fail = fail_note_body(DESKTOP)
    m_fail = fail_note_body(MOBILE)
    if d_fail == m_fail:
        print("  [OK] finqConditionRequestFailNote() 본문 일치(주석·세미콜론 제외)")
    else:
        bad += 1
        print("  [FAIL] finqConditionRequestFailNote() 본문 불일치(주석·세미콜론 제외)")
        print(f"       데스크톱:\n{d_fail}\n       모바일:\n{m_fail}")

    if bad == 0:
        print("\n=== 세 자리 모두 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 파일을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
