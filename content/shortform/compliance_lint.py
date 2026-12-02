#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""핀큐AI 숏폼 컴플라이언스 게이트.

사람이 검수하기 전에 기계가 먼저 막는다. 자동화의 위험은 속도가 아니라
'틀린 말이 빠르게 퍼지는 것'이라, 렌더 파이프라인은 이 검사를 통과해야만 진행한다.

사용:
    python compliance_lint.py                    # 기본 대상(대본·scripts.json) 검사
    python compliance_lint.py <파일...>           # 지정 파일 검사
    python compliance_lint.py --json <파일...>    # 기계 판독용 출력

종료코드: 0 통과 / 1 위반 / 2 사용 오류

예외 처리:
    <!-- lint:ignore-start --> ... <!-- lint:ignore-end -->  블록 제외
    줄 끝에 `lint:ignore`                                     그 줄 제외
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

# Windows 콘솔(cp949)에서도 깨지지 않게 UTF-8로 고정한다.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except Exception:
        pass

HERE = Path(__file__).resolve().parent

# (정규식, 위반 사유, 대체 표현 또는 None)
BANNED: list[tuple[str, str, str | None]] = [
    (r"자동\s*매매",                     "금지어 '자동매매'",              "시스템 트레이딩 / 규칙대로 실행"),
    (r"수익\s*(?:을|를)?\s*보장",         "수익 보장 표현",                 "수익을 보장하지 않습니다"),
    (r"원금\s*보장",                     "원금 보장 표현",                 None),
    (r"확정\s*수익|보장형\s*수익",        "확정 수익 표현",                 None),
    (r"손실\s*(?:이|은)?\s*없|무손실",    "무손실 암시",                    None),
    (r"무조건|반드시\s*(?:수익|번|법니다)", "단정 표현",                      None),
    (r"부수입|두\s*번째\s*월급|패시브\s*인컴", "부수입 프레이밍(수익 암시)",   None),
    (r"돈복사|따박따박|월세처럼",          "수익 암시 은어",                 None),
    (r"(?:벌었|벌고\s*있|벌어\s*줍|벌어\s*드립)", "수익 발생 주장",             None),
    (r"통장\s*(?:잔고|캡처|인증)",         "수익 인증",                      None),
    (r"수익률\s*\+?\d",                   "수익률 수치 노출",               None),
    (r"\d+\s*만\s*원\s*(?:벌|수익|입금)",  "수익금 수치 노출",               None),
    (r"자는\s*동안.{0,12}(?:수익|돈|버|벌)", "'자면서 번다' 프레이밍",         None),
    (r"종목\s*추천|추천\s*종목",           "종목 추천",                      "종목 추천이 아닙니다"),
    (r"(?:사세요|매수하세요|담으세요|지금\s*사야|들어가세요)", "매수 권유",       None),
    (r"일임|알아서\s*(?:굴려|불려)|맡기면\s*(?:됩니다|끝)|대신\s*투자", "투자일임 뉘앙스", None),
    (r"투자\s*자문(?!\s*(?:·|이|가)?\s*(?:일임)?\s*(?:이|가)?\s*아)", "투자자문 표방", None),
    (r"리딩방|리딩\s*서비스",              "리딩 표현",                      None),
    (r"대박|떡상|존버|풀매수|영끌",         "투기 조장 은어",                 None),
    (r"실패\s*없|절대\s*안\s*(?:잃|터지)",  "위험 부인",                      None),
    (r"월\s*(?:29,?000|79,?000|149,?000)\s*원", "폐기된 구(舊) 가격표(현재 「문의」)", None),
]

# 공개 대본에 반드시 들어가야 하는 것
REQUIRED = [
    (r"투자\s*권유가\s*아닙니다",  "필수 고지 '투자 권유가 아닙니다' 누락"),
    (r"원금\s*손실",              "필수 고지 '원금 손실' 누락"),
    (r"시스템\s*트레이딩|규칙",    "핵심 표현('시스템 트레이딩'/'규칙') 누락"),
]

# 부정형은 위반이 아니다. "수익을 보장하지 않습니다", "투자자문·일임이 아니며",
# "종목 추천 아님" 처럼 매치 직후에 부정어가 오면 통과시킨다.
NEGATION = re.compile(
    r"(?:하지\s*않|지\s*않|않으|않습|아닙니다|아니며|아니라|아닌|아님|"
    r"없습니다|없으며|없음|없다|금지|쓰지\s*않|넣지\s*않|말|제외)"
)
NEGATION_WINDOW = 24

IGNORE_START = "lint:ignore-start"
IGNORE_END = "lint:ignore-end"
IGNORE_LINE = "lint:ignore"

DEFAULT_TARGETS = ["01_대본_12편.md", "scripts.json"]


def scan(path: Path) -> tuple[list[dict], list[dict]]:
    """(위반, 누락) 반환."""
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()

    violations: list[dict] = []
    skipping = False
    for no, line in enumerate(lines, 1):
        if IGNORE_START in line:
            skipping = True
            continue
        if IGNORE_END in line:
            skipping = False
            continue
        if skipping or IGNORE_LINE in line:
            continue
        for pattern, reason, fix in BANNED:
            for m in re.finditer(pattern, line):
                tail = line[m.end():m.end() + NEGATION_WINDOW]
                if NEGATION.search(tail):
                    continue
                violations.append({
                    "file": str(path),
                    "line": no,
                    "match": m.group(0),
                    "reason": reason,
                    "fix": fix,
                    "excerpt": line.strip()[:110],
                })

    missing = [{"file": str(path), "reason": reason}
               for pattern, reason in REQUIRED
               if not re.search(pattern, text)]
    return violations, missing


def main(argv: list[str]) -> int:
    as_json = "--json" in argv
    args = [a for a in argv if not a.startswith("--")]

    if args:
        targets = [Path(a) for a in args]
    else:
        targets = [HERE / name for name in DEFAULT_TARGETS]

    targets = [t for t in targets if t.exists()]
    if not targets:
        print("검사할 파일이 없습니다.", file=sys.stderr)
        return 2

    all_v: list[dict] = []
    all_m: list[dict] = []
    for t in targets:
        v, m = scan(t)
        all_v += v
        all_m += m

    if as_json:
        print(json.dumps({"violations": all_v, "missing": all_m,
                          "passed": not (all_v or all_m)},
                         ensure_ascii=False, indent=2))
        return 1 if (all_v or all_m) else 0

    print(f"검사 대상 {len(targets)}개")
    for t in targets:
        print(f"  · {t}")
    print()

    if all_v:
        print(f"❌ 금지 표현 {len(all_v)}건")
        for x in all_v:
            fix = f"  → {x['fix']}" if x["fix"] else ""
            print(f"  {Path(x['file']).name}:{x['line']}  «{x['match']}»  {x['reason']}{fix}")
            print(f"      {x['excerpt']}")
        print()

    if all_m:
        print(f"❌ 필수 요소 누락 {len(all_m)}건")
        for x in all_m:
            print(f"  {Path(x['file']).name}  {x['reason']}")
        print()

    if not all_v and not all_m:
        print("✅ 통과 — 렌더 진행 가능")
        return 0

    print("⛔ 게이트 차단 — 대본을 고치기 전에는 렌더하지 않는다.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
