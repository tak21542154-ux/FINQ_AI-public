#!/usr/bin/env python
"""전략 등록·미리보기 실패 안내 — 로그인 문구·칸 이름표·검증 문장·종목대조 고지가
데스크톱·모바일 양쪽 `strategySubmitFail.ts` 머리말/함수 주석에서 스스로 "같은 한 벌"·
"글자까지 같다"고 선언하는데(§178 — 두 파일 소스 직접 확인) 대조 검사가 0곳이다
(lane:dev 2026-10-26, Q-103 — "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 다섯 자리 모두 스스로 "같은 값/같은 한 벌" 이라고 선언했다★
  · `STRATEGY_SUBMIT_LOGIN_NOTE` — 401 로그인 안내, 두 파일 공통 한 벌
    (머리말 "공통으로 묶는 것은 401 하나뿐").
  · `SUBMIT_FIELD_LABEL` — 422 검증 칸 이름표, "표를 짓는 표
    (`SUBMIT_FIELD_LABEL`·`validationSentence`)는 양쪽이 여전히 같은 한 벌이다"
    (데스크톱 :179, 폰도 동일 선언).
  · `validationSentence()` — 위 표로 문장을 짓는 판정 함수, 같은 선언 대상.
  · `SCHEDULED_SYMBOL_CHECK_ROUTE`·`SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD` — 데스크톱
    머리말 "★폰과 한 벌이다★ 문장·라우트 한 줄이 폰과 글자까지 같다"(:256~259),
    폰도 "PC 파일과의 '한 벌' 은 위 두 개에 대한 약속이다"(:250~253)로 동일 선언.

갈라지면 무엇이 깨지는가: 같은 전략을 PC·폰으로 등록하는 고객이 같은 서버 거절(422
검증 실패·종목대조 실패)에 다른 칸 이름·다른 문장을 읽는다 — 어느 칸을 고쳐야 하는지
기기마다 다르게 안내받는 셈이다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) — 한쪽만
고치면 나머지가 조용히 옛 값으로 남는다. (`strategySubmitFailNote()` 본문 자체는
의도적으로 다르다 — 폰은 `attachedDetailOf` 분기가 하나 더 있다. 그 차이는 양쪽
머리말이 §178 근거로 직접 선언한 것이라 대조 대상에서 뺀다.)

실행: python scripts/check_strategy_submit_fail_parity.py
종료코드 0 = 다섯 자리가 같다 / 1 = 갈라졌다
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
DESKTOP = ROOT / "alpha-desktop" / "src" / "lib" / "strategySubmitFail.ts"
MOBILE = ROOT / "alpha-mobile" / "src" / "lib" / "strategySubmitFail.ts"

_LOGIN_NOTE_RE = re.compile(r"export const STRATEGY_SUBMIT_LOGIN_NOTE\s*=\s*\n?\s*'([^']*)'")
_ROUTE_RE = re.compile(r"export const SCHEDULED_SYMBOL_CHECK_ROUTE\s*=\s*\n?\s*'([^']*)'")
_UNKNOWN_HEAD_RE = re.compile(r"export const SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD\s*=\s*\n?\s*'([^']*)'")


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


def _strip_comments(block: str) -> str:
    lines = []
    for line in block.splitlines():
        stripped = re.sub(r"\s*//.*$", "", line)
        if stripped.strip():
            lines.append(stripped.strip())
    return "\n".join(lines)


def field_label_map(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    block = _brace_block(text, "const SUBMIT_FIELD_LABEL: Record<string, string> = {", path)
    return dict(re.findall(r"(\w+):\s*'([^']*)'", block))


def validation_sentence_body(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    block = _brace_block(
        text, "function validationSentence(item: ValidationItem): string | null {", path
    )
    return _strip_comments(block)


def main() -> int:
    print("=== 전략 등록 실패 안내(strategySubmitFail.ts) 두 벌 대조 ===\n")
    bad = 0

    d_text = DESKTOP.read_text(encoding="utf-8")
    m_text = MOBILE.read_text(encoding="utf-8")

    pairs = [
        ("STRATEGY_SUBMIT_LOGIN_NOTE", _match(_LOGIN_NOTE_RE, d_text, DESKTOP),
         _match(_LOGIN_NOTE_RE, m_text, MOBILE)),
        ("SCHEDULED_SYMBOL_CHECK_ROUTE", _match(_ROUTE_RE, d_text, DESKTOP),
         _match(_ROUTE_RE, m_text, MOBILE)),
        ("SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD", _match(_UNKNOWN_HEAD_RE, d_text, DESKTOP),
         _match(_UNKNOWN_HEAD_RE, m_text, MOBILE)),
    ]
    for name, d_val, m_val in pairs:
        if d_val == m_val:
            print(f"  [OK] {name} 일치")
        else:
            bad += 1
            print(f"  [FAIL] {name} 불일치 — 데스크톱={d_val!r} / 모바일={m_val!r}")

    d_map = field_label_map(DESKTOP)
    m_map = field_label_map(MOBILE)
    if d_map == m_map:
        print(f"  [OK] SUBMIT_FIELD_LABEL 일치 ({len(d_map)}건)")
    else:
        bad += 1
        print(f"  [FAIL] SUBMIT_FIELD_LABEL 불일치 — 데스크톱={d_map!r} / 모바일={m_map!r}")

    d_fn = validation_sentence_body(DESKTOP)
    m_fn = validation_sentence_body(MOBILE)
    if d_fn == m_fn:
        print("  [OK] validationSentence() 본문 일치(주석 제외)")
    else:
        bad += 1
        print("  [FAIL] validationSentence() 본문 불일치(주석 제외)")
        print(f"       데스크톱:\n{d_fn}\n       모바일:\n{m_fn}")

    if bad == 0:
        print("\n=== 다섯 자리 모두 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 파일을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
