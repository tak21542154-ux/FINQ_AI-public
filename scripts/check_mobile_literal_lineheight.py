#!/usr/bin/env python3
"""폰 화면에 새로 들어오는 literal `lineHeight: <숫자>` 를 게이트로 잡는다.

★왜 필요한가★ 2026-09~10월 열세 차 디벨롭 회차가 `alpha-mobile` 의 literal
`lineHeight` 를 전부 쟀다 — 안드로이드 「글꼴 크기」(배율)를 올리면 ascent/descent
가 자라는데 줄상자(line box)는 그 숫자에 고정돼 있어 글자가 ⟪위아래로 샌다⟫.
마지막 회차(2026-10-15, 조각 `ᵈʳᵛ-ᵖʰⁿᶜᵛˡⁱᵐᵃⁱ` 계열)가 `app/`·`src/`·`components/`
를 **0건**으로 닫으며 적어 둔 것 — "다음 회차는 다시 세지 말 것. 새 화면이 literal
값을 들고 오면 그때 열어라. 그 셈을 자동으로 막는 게이트는 아직 0개다 — 게이트를
세우는 것은 별개 조각이다." 이 파일이 그 별개 조각이다.

★지금 상태(2026-10-23 · 이 회차가 실측·해소)★ 등록 당시 「0건」 은 사실이 아니었다 —
`src/ui/AIStockAnalysisModal.tsx` 에 literal `lineHeight` 4건이 들어와 있었다. 같은
날 뒤이은 회차가 글리프 잉크 하네스(`alpha-mobile/_measure_moblh4.cjs` — 현대 한글
음절 11,172자 전체 스캔 + 실제 렌더 문장)로 재서, 200%(`disclaimer` 는 145% 부터)
배율에서 실제로 아래쪽이 새는 것을 확인했다(§178 — 추측이 아니라 측정으로 닫았다).
넷 전부 `scaledLineHeight(...)` 로 옮기고 StyleSheet 의 literal 값은 지웠다 — 그래서
BASELINE 은 이제 **빈 집합**이다. 다음에 이 표에 새 자리를 등록할 때도 같은 순서
(비율 → 줄수 → 글리프 잉크)로 재고, 닫히면 바로 지워라 — 빈 채로 남겨 두면 이
게이트가 「새 자리 없음」을 BASELINE 때문이 아니라 실제로 0건이라서 보장한다.

판정 기준: `fontSize: 숫자 · lineHeight: 숫자` 처럼 ★주석 안의 예시★ 는 셈에서
뺀다(`check_price_parity.py` 의 `_is_comment_line` 과 같은 잣대) — 코드가 아니라
설명이라 화면에 안 그려진다. 시험 파일(`*.test.ts(x)`)도 뺀다 — 거기는 일부러
literal 값을 들고 기존 동작을 못박는 자리다.

새 자리를 메울 때(이미 있는 BASELINE 의 짝을 또 베끼지 말 것): 측정은
`.ai-team/measure-lineheight-ratio.py`(밑수) → `measure-wrap-lines.py`(100%에서
두 줄 이상인지) → 글리프 잉크 하네스(`_measure_moblh*.cjs` 류, 오프스크린
Chromium `TextMetrics`) 순으로 재고, 새는 게 확인되면 `glyphInkLineHeights.ts`
류의 한 벌에 값을 옮겨 `scaledLineHeight(...)` 로 태운다.

실행: python scripts/check_mobile_literal_lineheight.py
종료코드 0 = 새 자리 없음(BASELINE 뿐) / 1 = BASELINE 밖의 새 literal 발견
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001 — 파이프·리다이렉트 등 reconfigure 가 없는 스트림
    pass

ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / "alpha-mobile"
SCAN_DIRS = [MOBILE / "app", MOBILE / "src", MOBILE / "components"]

_LINEHEIGHT_RE = re.compile(r"lineHeight:\s*\d")
_COMMENT_PREFIXES = ("//", "*", "/*", "{/*")

# ⟪기존 채무⟫ — 측정 전인 자리를 등록해 두는 표. 지금은 빈 집합(2026-10-23 이
# 회차가 AIStockAnalysisModal.tsx 4건을 전부 글리프 잉크로 재고 닫았다).
# (상대경로, 그 줄을 strip() 한 글자 그대로) — 줄이 지워지거나 바뀌면 자동으로
# BASELINE 과 안 맞아 '해소됨' 으로 빠진다. 그때 이 표에서도 지울 것.
BASELINE: set[tuple[str, str]] = set()


def _is_comment_line(line: str) -> bool:
    s = line.strip()
    return s.startswith(_COMMENT_PREFIXES)


def find_literal_lineheights() -> list[tuple[str, int, str]]:
    """(상대경로, 줄번호, 줄 글자) — 주석·시험 파일 제외, 코드만."""
    hits: list[tuple[str, int, str]] = []
    for base in SCAN_DIRS:
        if not base.exists():
            continue
        for path in sorted(base.rglob("*.ts*")):
            name = path.name
            if name.endswith(".test.ts") or name.endswith(".test.tsx"):
                continue
            try:
                lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
            except Exception:  # noqa: BLE001
                continue
            rel = path.relative_to(ROOT).as_posix()
            for i, line in enumerate(lines, 1):
                if _is_comment_line(line):
                    continue
                if _LINEHEIGHT_RE.search(line):
                    hits.append((rel, i, line.strip()))
    return hits


def main() -> int:
    hits = find_literal_lineheights()
    found = {(rel, text) for rel, _lineno, text in hits}

    known = [h for h in hits if (h[0], h[2]) in BASELINE]
    new = [h for h in hits if (h[0], h[2]) not in BASELINE]
    resolved = BASELINE - found

    print(f"=== 폰 literal lineHeight 게이트 ({len(hits)}건 · BASELINE {len(BASELINE)}건) ===\n")

    if known:
        print(f"⚠️ 측정 대기(기존 채무, {len(known)}건) — 이 회차가 만든 결함이 아니다:")
        for rel, lineno, text in known:
            print(f"   {rel}:{lineno}: {text}")

    if resolved:
        print(f"\n✅ 해소됨({len(resolved)}건) — BASELINE 에서 빠진 자리, 이 표에서도 지울 것:")
        for rel, text in sorted(resolved):
            print(f"   {rel}: {text}")

    if new:
        print(f"\n❌ 새 literal lineHeight({len(new)}건) — BASELINE 밖의 새 자리다:")
        for rel, lineno, text in new:
            print(f"   {rel}:{lineno}: {text}")
        print("\n   측정 전에 커밋하지 말 것 — `.ai-team/measure-lineheight-ratio.py` →"
              " `measure-wrap-lines.py` → 글리프 잉크 하네스 순으로 재고,"
              " 새면 `glyphInkLineHeights.ts` 류로 옮겨라. 못 재서 지금 당장 못 고치면"
              " 이 파일의 BASELINE 에 추가해 다음 회차로 넘겨라(숨기지 말 것, §178).")
        return 1

    print("\n✅ BASELINE 밖의 새 자리 없음.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
