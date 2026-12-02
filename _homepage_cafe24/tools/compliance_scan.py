#!/usr/bin/env python3
"""compliance_scan.py — 홈페이지 금지표현 회귀 스캐너 (9차 C2)

핀큐AI 절대 원칙: 수익보장·손실없음·'안전한 투자'·투자자문/일임·'자동매매' 표현 금지.
커밋 fcb58e6d 이후에도 공용 푸터·셀링카드에 '안전한 (주식) 투자'가 잔존했던 재발을
막기 위한 게이트. 편집/배포 전에 실행한다.

동작:
  - _homepage_cafe24 하위 .php/.html 를 전수 스캔(백업/복원 디렉터리 제외).
  - HTML 주석(<!-- -->)·블록 주석(/* */)은 제거 후 스캔(과거 제거 기록 주석은 위반 아님).
  - 올바른 면책 문구 라인("보장하지 않습니다", "발생할 수 있", "권유가 아닙니다" 등)은 제외.
  - 렌더링되는 본문에 금지표현이 있으면 목록 출력 후 exit 1, 없으면 exit 0.

사용:  python tools/compliance_scan.py        (게이트: 종료코드 0 = 통과)
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

# Windows 콘솔(cp949)에서도 한글/기호가 깨지지 않도록 UTF-8 강제.
try:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent  # _homepage_cafe24/
EXCLUDE_DIR_PARTS = {"_restore_initial"}
# 접두사로 매칭할 제외 디렉터리(백업 스냅샷은 날짜가 붙으므로 prefix로 전부 제외).
EXCLUDE_DIR_PREFIXES = ("_server_backup",)
SCAN_SUFFIXES = {".php", ".html", ".htm"}

# 렌더링 본문에 있으면 위반인 금지표현(정규식). 면책의 '…보장하지 않습니다'는 아래 화이트리스트로 제외.
BANNED = [
    r"안전한\s*투자",
    r"안전한\s*주식",
    r"안전한\s*수익",
    r"수익\s*보장",
    r"원금\s*보장",
    r"수익률?\s*보장(?!하지)",     # '보장' 뒤가 '하지'(=보장하지 않습니다)면 면책 → 제외
    r"무손실",
    r"손실\s*없이",
    r"손실\s*걱정\s*없",
    r"확정\s*수익",
    r"자동매매",
]
BANNED_RE = [re.compile(p) for p in BANNED]

# ── 검토 대상(REVIEW) — 막지 않고 «보이게만» 한다 ──────────────────────────
# ★게이트가 못 보는 자리에 살아 있는 페이지가 있었다★ 2026-08-28(91회차) 실측:
# `/doc/consultant.php` 가 **공개로 200** 을 주는데, 화면에 「수익공증」·「성공 투자 공식」·
# 「투자 성공시나리오」·「추천하는 전략종목」·「수익은 최대화, 손실은 최소화」 가 그대로 있다.
# 프로젝트의 절대 원칙(수익보장·투자자문·일임 표현 금지)이 겨냥하는 바로 그 말투인데,
# 기존 BANNED 목록에는 하나도 걸리지 않아 게이트는 계속 «통과» 였다.
#
# ★그래도 실패로 만들지 않는다★ 그 페이지는 **다른 사업부(ALPHA)의 마케팅 문구**다.
# 남의 페이지를 승인 없이 고쳐 쓰는 것도, 그것 때문에 모든 배포를 막는 것도 옳지 않다.
# 그래서 **경고로 드러내고 판단은 사람에게 넘긴다** — 보이지 않는 것이 가장 나쁘다.
REVIEW = [
    r"수익\s*공증",
    r"성공\s*투자\s*공식|투자\s*성공\s*시나리오",
    r"추천(하는)?\s*(전략)?종목|종목\s*추천",
    r"수익(은|을)?\s*(최대화|극대화)",
    r"손실(은|을)?\s*최소화",
    r"전담\s*투자\s*파트너",
    r"맞춤형\s*투자(가이드|관리)",
]
REVIEW_RE = [re.compile(p) for p in REVIEW]
# ★우리 스스로 «아니다» 라고 적은 줄까지 검토 대상으로 세면 안 된다★
# 랜딩은 「투자자문이나 **종목 추천**이 **아닌**, 도구 설정의 공유입니다」 라고 적는다 —
# 기존 면책 표지(「아니며」·「아닙니다」)로는 「아닌」 이 안 걸려 우리 문장이 목록에 올랐다.
# BANNED 의 기준은 건드리지 않고, **검토 목록에서만** 부정문을 한 겹 더 걸러 낸다.
REVIEW_SKIP = ("아닌", "아니라", "아니고", "지 않습니다", "하지 않")

# 이 표지가 들어간 라인은 올바른 면책/부정문 → 위반 아님.
DISCLAIMER_MARKERS = (
    "보장하지 않습니다",
    "발생할 수 있",
    "권유가 아닙니다",
    "책임은",
    "아니며",
)

_HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)


def _strip_comments_keep_lines(text: str) -> str:
    """주석을 같은 줄 수의 개행으로 치환 — 라인번호를 보존한 채 주석만 무력화."""
    def _blank(m: re.Match) -> str:
        return "\n" * m.group(0).count("\n")
    text = _HTML_COMMENT.sub(_blank, text)
    text = _BLOCK_COMMENT.sub(_blank, text)
    return text


def scan_file(path: Path) -> list[tuple[int, str, str]]:
    hits: list[tuple[int, str, str]] = []
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return hits
    cleaned = _strip_comments_keep_lines(raw)
    for i, line in enumerate(cleaned.splitlines(), start=1):
        if any(mark in line for mark in DISCLAIMER_MARKERS):
            continue
        for rx in BANNED_RE:
            m = rx.search(line)
            if m:
                hits.append((i, m.group(0).strip(), line.strip()[:120]))
    return hits


def review_file(path) -> list:
    """검토 대상 표현 — 막지 않고 목록만 만든다(면책 문장은 같은 기준으로 제외)."""
    out: list = []
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return out
    cleaned = _strip_comments_keep_lines(raw)
    for i, line in enumerate(cleaned.splitlines(), start=1):
        if any(mark in line for mark in DISCLAIMER_MARKERS):
            continue
        if any(mark in line for mark in REVIEW_SKIP):
            continue
        for rx in REVIEW_RE:
            m = rx.search(line)
            if m:
                out.append((i, m.group(0).strip(), line.strip()[:120]))
                break
    return out


def main() -> int:
    total = 0
    reviews: list = []
    for path in sorted(ROOT.rglob("*")):
        if path.suffix.lower() not in SCAN_SUFFIXES:
            continue
        if any(part in EXCLUDE_DIR_PARTS for part in path.parts):
            continue
        if any(part.startswith(EXCLUDE_DIR_PREFIXES) for part in path.parts):
            continue
        rel = path.relative_to(ROOT)
        for lineno, phrase, ctx in scan_file(path):
            print(f"[위반] {rel}:{lineno}  '{phrase}'  | {ctx}")
            total += 1
        for lineno, phrase, ctx in review_file(path):
            reviews.append(f"[검토] {rel}:{lineno}  '{phrase}'  | {ctx}")
    if reviews:
        print(f"\n※ 검토 대상 {len(reviews)}건 — 게이트를 막지는 않습니다(사람이 판단할 문구).")
        for r in reviews[:40]:
            print(" ", r)
        if len(reviews) > 40:
            print(f"  … 외 {len(reviews) - 40}건")
        print("")
    if total:
        print(f"\n✗ 금지표현 {total}건 발견 — 컴플라이언스 게이트 실패.")
        return 1
    print("✓ 금지표현 없음 — 컴플라이언스 게이트 통과.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
