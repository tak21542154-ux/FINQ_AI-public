#!/usr/bin/env python
"""스토어 등록 문구에 **컴플라이언스 금지 표현**이 들어 있는지 본다 (2026-09-17).

── 왜 이 검사가 생겼나(실측) ────────────────────────────────────────────────
`store_metadata/` 를 열어 보니 CLAUDE.md 의 **절대 원칙**을 정면으로 어기고 있었다.

  · 「자동매매」 **23곳** — 원칙: 「'자동매매' 금지 → '시스템 트레이딩'」
  · 앱 이름이 「알파시스템 - AI 주식 자동매매」 (제품 이름은 핀큐AI 다)
  · 「전략 설정 한 번으로 24시간 자동 운용」 — 일임으로 읽히는 말
  · 「인앱결제 포함」·「있음 (구독형 플랜)」 — **실측하면 앱 안 결제 호출부는 0곳**이다.
    그대로 냈으면 없는 의무(원스토어 인앱결제 SDK)를 스스로 걸어 놓을 뻔했다.

문구는 코드와 달리 **아무도 안 돌려 본다.** 그래서 한 번 고쳐도 다음에 누가
새 문안을 쓰면서 같은 말을 다시 적기 쉽다 — 그 자리를 이 검사가 막는다.

── 무엇을 재나 ────────────────────────────────────────────────────────────
`store_metadata/**.md` 와 **실제 제출 정본**(`alpha-mobile/assets/onestore/00_입력문구.md`)
의 각 줄에서 금지 표현을 찾는다.

★「인용」은 막지 않는다★ 이 원칙을 «설명하는» 글은 그 낱말을 적을 수밖에 없다
(정정 안내·「무인가 일임매매가 **아닙니다**」 같은 법적 문구). 그래서 줄 끝에
   <!--금지어-인용-->      또는   <!--금지어-인용: 이유-->
표식이 있으면 넘어간다. ★표식은 «명시» 여야 한다★ 「아니다」가 들어 있으면 봐 주는
식의 눈치 규칙은 다음 사람이 모른 채 통과시킨다 — 적어 둬야 지나간다.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

# 윈도우 콘솔 기본 코드페이지(cp949)는 «—»·«★» 를 못 찍는다. 그대로 두면 이 검사는
# **위반을 찾았을 때만** UnicodeEncodeError 로 죽는다 — 즉 0건일 때만 동작하는
# 검사였다(2026-09-17 실측). 잡았을 때 죽는 검사는 없는 것만 못하다.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # 파이프·리다이렉트 등 reconfigure 가 없는 스트림
    pass

ROOT = Path(__file__).resolve().parents[1]

#: 문구가 들어 있는 곳 **전부**. 한 곳만 보면 검사가 헛돈다 — 아래 주석 참고.
TARGET_DIRS = [
    ROOT / "store_metadata",
    ROOT / "alpha-mobile" / "assets" / "onestore",
]

#: ★이 파일이 «실제로 원스토어에 붙여 넣는» 정본이다★
#: 2026-09-17 실측 — 검사는 `store_metadata/` 만 보고 있었고 이 파일은 «한 번도»
#: 읽힌 적이 없었다. 그러고도 「금지 표현 없음」이라고 말했다. 안 보는 파일을
#: 검사하고 0건을 보고하는 것은 검사가 아니라 거짓말이다(§178).
#: 그래서 «이 파일을 읽었다» 를 검사가 스스로 확인한다 — 경로가 바뀌거나
#: 대상 목록에서 빠지면 통과가 아니라 **실패**다.
MUST_SCAN = ROOT / "alpha-mobile" / "assets" / "onestore" / "00_입력문구.md"

#: CLAUDE.md 「절대 원칙」에서 온다. 한쪽만 바꾸지 마라.
BANNED = [
    ("자동매매", "'자동매매' 금지 → '시스템 트레이딩'"),
    ("자동 매매", "'자동매매' 금지 → '시스템 트레이딩'"),
    ("자동투자", "자동매매의 다른 표현"),
    ("주식봇", "자동매매의 다른 표현"),
    ("자동 운용", "일임으로 읽힌다"),
    ("자동운용", "일임으로 읽힌다"),
    ("일임", "무인가 일임매매 오인"),
    ("수익보장", "수익보장 표현 금지"),
    ("수익 보장", "수익보장 표현 금지"),
    ("원금보장", "수익보장 표현 금지"),
    ("투자자문", "투자자문 표현 금지"),
    # 사실이 아닌 선언 — 실측: 앱 안 결제 호출부 0곳(2026-09-16).
    ("인앱결제 포함", "앱 안 결제는 0곳이다 — 없는 의무를 스스로 건다"),
]

EXEMPT = re.compile(r"<!--\s*금지어-인용(?::[^>]*)?-->")


def main() -> int:
    files: list[Path] = []
    for d in TARGET_DIRS:
        if d.exists():
            files.extend(d.rglob("*.md"))
    files = sorted(set(files))

    # ★「0건」을 말하기 전에 «읽었는가» 를 먼저 못질한다★
    if MUST_SCAN not in files:
        print("\n  ★제출 정본을 읽지 못했다★")
        print(f"  {MUST_SCAN.relative_to(ROOT)} 가 검사 대상에 없다.")
        print(
            "  이 파일이 원스토어에 실제로 붙여 넣는 문구다. 옮겼다면 "
            "`MUST_SCAN` 과 `TARGET_DIRS` 를 같이 고쳐라 —"
        )
        print("  안 보는 파일을 검사하고 「금지 표현 없음」이라 말하면 안 된다.")
        return 1

    if not files:
        print("  검사할 .md 가 없다")
        return 1

    hits: list[str] = []
    exempted = 0
    for f in files:
        for n, line in enumerate(f.read_text(encoding="utf-8").split("\n"), 1):
            found = [(w, why) for w, why in BANNED if w in line]
            if not found:
                continue
            if EXEMPT.search(line):
                exempted += len(found)
                continue
            for w, why in found:
                hits.append(f"  {f.relative_to(ROOT)}:{n}  「{w}」 — {why}")

    # ★검사가 헛돌지 않는지 스스로 잰다★ 대상 파일을 못 읽었으면 "0건" 은 거짓이다.
    print(f"  스토어 문구 {len(files)}개 파일 검사 · 인용 표식으로 넘어간 것 {exempted}건")

    if hits:
        print("\n  ★스토어 문구에 컴플라이언스 금지 표현이 있다★")
        for h in hits:
            print(h)
        print(
            "\n  고칠 때: 「자동매매」 → 「시스템 트레이딩」, "
            "「자동 운용」 → 「설정한 조건대로 실행」.\n"
            "  이 원칙을 «설명하려고» 그 낱말을 적는 줄이라면 줄 끝에 "
            "<!--금지어-인용: 이유--> 를 달아라."
        )
        return 1

    print("  금지 표현 없음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
