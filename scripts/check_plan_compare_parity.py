#!/usr/bin/env python
"""등급 비교표(planCompare) 데스크톱·모바일 두 벌이 같은 말을 쓰는지 대조한다
(2026-10-26, lane:dev 신규 발굴).

★왜★ `alpha-desktop/src/lib/planCompare.ts`·`alpha-mobile/src/lib/planCompare.ts`
는 `GET /api/payment/plans` 응답을 「등급별로 무엇이 다른가」 표로 옮기는 규칙이다.
모바일 머리말이 스스로 "PC `alpha-desktop/src/lib/planCompare.ts` 와 **같은 규칙
한 벌**"이라고 선언하고, `liveUpgradeHint`·`LIVE_UPGRADE_NONE_TEXT` 자리의 주석도
"PC 와 **한 벌**"이라고 못박는다(§178 — 두 파일 소스 직접 확인, 추측 아님). 서로
import 하지 않는 사본이라 `check_grade_label_parity.py`(`licensePriceNotice.ts`의
등급 이름)와 같은 drift 모양인데, 이 표(`planCompare.ts`)는 그 대조 대상이 아니었고
scripts/ 전체 grep 으로도 대조가 0곳이었다.

고객이 월요금 등급(골드·플래티넘·다이아)을 올릴지 결정할 때 보는 표라, 한쪽만
갈리면 PC 로 보는 고객과 폰으로 보는 고객이 **같은 결제를 다른 혜택으로** 읽는다
— CLAUDE.md 가 "가격·상품 표기가 어긋나면 과금 사고" 라고 명시한 축과 같은 성격.

대조 대상(값이 아니라 **문구·순서**):
  · `ROW_META` — 5줄(인스턴스/AI/백테스트/실전 매매/자산군)의 key·한글 label, 순서까지.
  · `GRADE_ORDER` — 등급 표기 순서(gold → platinum → diamond).
  · `limitCell` 호출부의 단위 접미사(개월·회·개)와 '무제한' 리터럴.
  · `liveCell`의 두 리터럴('모의투자만'/'가능') — 순서(ternary 분기)까지.
  · `LIVE_OK_CELL`(두 번째 `liveCell` 리터럴과 같은 값이어야 `liveUpgradeHint` 가
    실전 매매 가능 등급을 실제로 골라낸다).
  · `planCompareFailText`의 머리글과 기본 사유 문구.

★무엇을 대조하지 않나★ `PLAN_COMPARE_SECTION_NAME`(PC "등급별로 무엇이
다른가" / 폰 "🏆 등급 비교")과 `LIVE_UPGRADE_*_TEXT`의 문의 경로 문구(PC
"🛟 오류신고·건의" / 폰 "설정 › 고객 지원")는 두 파일 머리말이 스스로 "기기마다
실재하는 이름을 쓰는 것이 의도"라고 선언한 자리라 범위에서 뺀다
(`nxtVenueNote.ts`·`instanceSniperHalt.ts` 류와 같은 예외).

실행: python scripts/check_plan_compare_parity.py
종료코드: 0 = 전부 같음 / 1 = 하나라도 갈라짐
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "planCompare.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "planCompare.ts"


def row_meta(text: str, path: Path) -> list[tuple[str, str]]:
    m = re.search(r"const ROW_META[^=]*=\s*\[(.*?)\n\s*\]", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: ROW_META 를 못 찾았다")
    rows = re.findall(r"\{\s*key:\s*'([^']+)'\s*,\s*label:\s*'([^']+)'\s*\}", m.group(1))
    if len(rows) != 5:
        raise RuntimeError(f"{path}: ROW_META 칸 수 {len(rows)} (5 기대)")
    return rows


def grade_order(text: str, path: Path) -> list[str]:
    m = re.search(r"const GRADE_ORDER\s*=\s*\[([^\]]+)\]", text)
    if not m:
        raise RuntimeError(f"{path}: GRADE_ORDER 를 못 찾았다")
    out = re.findall(r"'([^']+)'", m.group(1))
    if not out:
        raise RuntimeError(f"{path}: GRADE_ORDER 가 비었다")
    return out


def limit_units(text: str, path: Path) -> list[tuple[str, str]]:
    out = re.findall(r"limitCell\(limits,\s*'([a-z_]+)'\s*,\s*'([^']+)'\)", text)
    if len(out) != 3:
        raise RuntimeError(f"{path}: limitCell 호출 {len(out)}건 (3 기대)")
    return out


def unlimited_literal(text: str, path: Path) -> str:
    m = re.search(r"if \(raw === null\) return '([^']+)'", text)
    if not m:
        raise RuntimeError(f"{path}: '무제한' 리터럴을 못 찾았다")
    return m.group(1)


def live_cell_pair(text: str, path: Path) -> tuple[str, str]:
    m = re.search(r"return raw \? '([^']+)' : '([^']+)'", text)
    if not m:
        raise RuntimeError(f"{path}: liveCell 리터럴을 못 찾았다")
    return m.group(1), m.group(2)


def live_ok_cell(text: str, path: Path) -> str:
    m = re.search(r"const LIVE_OK_CELL\s*=\s*'([^']+)'", text)
    if not m:
        raise RuntimeError(f"{path}: LIVE_OK_CELL 을 못 찾았다")
    return m.group(1)


def fail_text(text: str, path: Path) -> tuple[str, str]:
    m = re.search(r"return `([^$`]*)\$\{apiErrorText\(err,\s*'([^']+)'\)\}", text)
    if not m:
        raise RuntimeError(f"{path}: planCompareFailText 문구를 못 찾았다")
    return m.group(1), m.group(2)


def extract(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    return {
        "ROW_META": row_meta(text, path),
        "GRADE_ORDER": grade_order(text, path),
        "limitCell 단위": limit_units(text, path),
        "'무제한' 리터럴": unlimited_literal(text, path),
        "liveCell 리터럴(모의투자만/가능)": live_cell_pair(text, path),
        "LIVE_OK_CELL": live_ok_cell(text, path),
        "실패 문구": fail_text(text, path),
    }


def main() -> int:
    desktop = extract(DESKTOP_FILE)
    mobile = extract(MOBILE_FILE)

    print("=== 등급 비교표(planCompare) 데스크톱·모바일 두 벌 대조 ===\n")

    bad = 0
    for label in desktop:
        d, m = desktop[label], mobile[label]
        if d == m:
            print(f"  ✅ {label}: {d}")
            continue
        bad += 1
        print(f"  ❌ {label}: 불일치 — 데스크톱={d} / 모바일={m}")

    if bad:
        print(f"\n❌ {bad}개 항목 불일치")
        return 1
    print("\n✅ 전부 일치")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
