#!/usr/bin/env python
"""커뮤니티 글쓰기 카테고리 표(`COMMUNITY_CATEGORIES`)가 데스크톱·모바일 두 벌로
있는데 대조가 없었다(레인0 2026-10-26 신규 발굴, lane:dev).

★왜 「같은 글자」가 기준인가★ 데스크톱·모바일 `communityCategories.ts` 머리말이
둘 다 스스로 적어 두었다 —— "이 표가 두 앱 네 화면에 지역 사본 넷으로 들어앉아
있었고, PC 가 `기능요청` 을 늘렸을 때 폰 두 사본은 따라오지 않았다 … 폰 고객은
기능요청 글을 쓸 수도, 그 칸으로 목록을 좁힐 수도 없었다." 그리고 각 파일의
`COMMUNITY_CATEGORIES` export 바로 위 주석이 "PC/폰 `communityCategories.ts` 와
같아야 한다" 고 상호 못박는다(§178 — 추측 아님, 두 파일 소스 직접 확인).

백엔드 `alpha-backend/app/api/routes/community.py` 는 `category` 를 자유
문자열로 받아 `CommunityPost.category == category` 로 **정확히 일치**만 본다
(`:189`) — 한 글자만 갈려도 그 글은 필터 칸에서 사라진다. 두 파일은 서로
import 하지 않는 독립 사본이라, 한쪽만 칸을 늘리면 다른 쪽 고객은 새 칸으로
글을 쓸 수도, 그 칸으로 목록을 좁힐 수도 없게 된다 — `asset_class_label`·
`support_phone` 류와 같은 모양(같은 표를 두 언어로 베낀 것)이라 WARN 이 아니라
FAIL 로 막는다.

머리말이 스스로 밝히듯, 기존 `.ai-team/pair-sentences.py` 의 두 갈래(export
비교·쌍둥이)는 "이름이 지역"이라서 이 파일을 보지 못했다(`--locals` 로
메웠다는 것은 그 보조 스크립트 얘기고, `check_all.py` 게이트에는 안 걸려
있었다) — 그래서 여기 새 전용 체크를 둔다.

  · `alpha-desktop/src/lib/communityCategories.ts`  `COMMUNITY_CATEGORIES` (5칸)
  · `alpha-mobile/src/lib/communityCategories.ts`    `COMMUNITY_CATEGORIES` (5칸)

실행: python scripts/check_community_category_parity.py
종료코드 0 = 두 벌이 같다 / 1 = 갈라졌다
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "communityCategories.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "communityCategories.ts"

_STR_RE = re.compile(r"'([^']*)'")


def community_categories(path: Path) -> list[str]:
    """`export const COMMUNITY_CATEGORIES = ['자유', ...] as const` 를 정규식으로 뽑는다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"COMMUNITY_CATEGORIES\s*=\s*\[(.*?)\]\s*as const", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: COMMUNITY_CATEGORIES 를 못 찾았다")
    return _STR_RE.findall(m.group(1))


def main() -> int:
    desktop = community_categories(DESKTOP_FILE)
    mobile = community_categories(MOBILE_FILE)

    print("=== 커뮤니티 카테고리 두 벌 대조 ===\n")

    if desktop == mobile:
        print(f"  OK 두 벌이 같다 ({len(desktop)}개 칸: {', '.join(desktop)})")
        return 0

    print("  FAIL 데스크톱 vs 모바일이 갈라졌다")
    print(f"       데스크톱: {desktop}")
    print(f"       모바일:   {mobile}")
    only_desktop = [c for c in desktop if c not in mobile]
    only_mobile = [c for c in mobile if c not in desktop]
    if only_desktop:
        print(f"       데스크톱에만 있음: {only_desktop}")
    if only_mobile:
        print(f"       모바일에만 있음:   {only_mobile}")
    print("\n=== 갈라짐 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
