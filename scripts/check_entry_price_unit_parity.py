#!/usr/bin/env python
"""예약매매 등록 폼 「진입가」 입력칸 단위 — 모바일 `entryPriceUnit` 과 데스크톱
`dcaPriceUnit` 이 같은 판정·같은 문구인지 대조한다 (lane:dev 2026-10-26 신규 발굴).

★왜 FAIL 인가 — 두 벌이 스스로 "같다" 고 선언했다★
`alpha-mobile/src/lib/entryPriceUnit.ts` 머리말: 「★데스크톱
`alpha-desktop/src/lib/dcaPreviewText.ts` 의 `dcaPriceUnit` 과 같은 판정·같은
문구다★ 같은 전략을 PC 와 폰이 다르게 말하면 안 된다. 통화 판정 자체는 백엔드
`fx_rate.detect_currency` 와 같은 구분이다 — 미국주식=USD · 글로벌 현물/선물=USDT ·
국내주식·코인 원화마켓=원.」(§178 — 추측 아님, 두 파일 + 데스크톱 `api/backend.ts`
`scheduledCurrency` 소스 직접 확인). 다른 34개 parity 류 검사처럼 이 쌍을 python 으로
대조하는 자리가 0건이었다.

갈라지면 무엇이 깨지는가: 같은 전략을 PC 에서 등록할 때와 폰에서 등록할 때 진입가
칸 옆 단위가 달라진다 — 예를 들어 해외주식 1차매수가 칸에 폰이 'USDT' 를 찍으면
185.32 가 달러가 아니라 USDT 처럼 보여, 실제로는 가격 밴드 밖인 조건을 "정상"으로
오인하고 등록하게 된다.

  · `alpha-mobile/src/lib/entryPriceUnit.ts`         `isKrDerivative` + `isUsdSettled` + `entryPriceUnit`
  · `alpha-desktop/src/lib/dcaPreviewText.ts`        `isKrDerivative` + `foreignUnit` + `dcaPriceUnit`
  · `alpha-desktop/src/api/backend.ts`               `scheduledCurrency` (데스크톱이 KRW/USD 판정에 쓰는 원본)

세 자리는 서로 import 하지 않는다(모바일은 조건을 자체 로컬 함수로 다시 적었다) —
한쪽만 자산군을 늘리거나 조건을 바꾸면 같은 전략을 PC·폰이 다른 단위로 말하게 된다.

실행: python scripts/check_entry_price_unit_parity.py
종료코드 0 = 같다 / 1 = 갈라졌다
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

MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "entryPriceUnit.ts"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "dcaPreviewText.ts"
BACKEND_API_FILE = ROOT / "alpha-desktop" / "src" / "api" / "backend.ts"

# 국내 지수 파생(선물·옵션) 판정 — 두 벌이 같은 글자로 선언해야 한다.
KR_DERIV_COND = "ac === 'kr_futures' || ac === 'kr_options'"
# USD 정산 자산군 판정 — 모바일 isUsdSettled 와 데스크톱 scheduledCurrency 가 같은 글자.
USD_SET_COND = "ac === 'us_stock' || ac === 'spot' || ac === 'futures'"
# 미국주식만 'USD($)', 그 외 USD 정산은 'USDT' — 두 벌의 삼항식 문구.
FOREIGN_UNIT_TERNARY = "=== 'us_stock' ? 'USD($)' : 'USDT'"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def function_body(text: str, name: str, label: str) -> str:
    m = re.search(rf"function\s+{re.escape(name)}\s*\(.*?\n\}}", text, re.S)
    if not m:
        raise RuntimeError(f"{label}: 함수 {name} 를 못 찾았다")
    return m.group(0)


def main() -> int:
    mobile = read(MOBILE_FILE)
    desktop = read(DESKTOP_FILE)
    backend_api = read(BACKEND_API_FILE)

    print("=== 진입가 입력칸 단위(entryPriceUnit ↔ dcaPriceUnit) 대조 ===\n")

    bad = 0

    mobile_kr = function_body(mobile, "isKrDerivative", "모바일 entryPriceUnit.ts")
    desktop_kr = function_body(desktop, "isKrDerivative", "데스크톱 dcaPreviewText.ts")
    for label, body in (("모바일 isKrDerivative", mobile_kr), ("데스크톱 isKrDerivative", desktop_kr)):
        if KR_DERIV_COND not in body:
            bad += 1
            print(f"  ❌ {label} 에 '{KR_DERIV_COND}' 조건이 없다 — 국내 파생 판정이 갈라졌다")

    mobile_usd = function_body(mobile, "isUsdSettled", "모바일 entryPriceUnit.ts")
    if USD_SET_COND not in mobile_usd:
        bad += 1
        print(f"  ❌ 모바일 isUsdSettled 에 '{USD_SET_COND}' 조건이 없다")
    scheduled_currency_m = re.search(r"export function scheduledCurrency.*?\n\}", backend_api, re.S)
    if not scheduled_currency_m:
        raise RuntimeError("데스크톱 api/backend.ts: scheduledCurrency 를 못 찾았다")
    if USD_SET_COND not in scheduled_currency_m.group(0):
        bad += 1
        print(f"  ❌ 데스크톱 scheduledCurrency 에 '{USD_SET_COND}' 조건이 없다 — USD 정산 자산군 집합이 갈라졌다")

    mobile_entry = function_body(mobile, "entryPriceUnit", "모바일 entryPriceUnit.ts")
    desktop_foreign = function_body(desktop, "foreignUnit", "데스크톱 dcaPreviewText.ts")
    for label, body in (("모바일 entryPriceUnit", mobile_entry), ("데스크톱 foreignUnit", desktop_foreign)):
        if FOREIGN_UNIT_TERNARY not in body:
            bad += 1
            print(f"  ❌ {label} 에 \"{FOREIGN_UNIT_TERNARY}\" 삼항식이 없다 — USD($)/USDT 갈림이 바뀌었다")

    # 국내주식·코인 원화마켓('원') · 지수 포인트('pt') 리터럴 — 양쪽 다 있어야 한다.
    for lit, where in (("'원'", "원화 표기"), ("'pt'", "지수 포인트 표기")):
        if lit not in mobile_entry:
            bad += 1
            print(f"  ❌ 모바일 entryPriceUnit 에 {lit}({where}) 리터럴이 없다")
    desktop_price_unit = function_body(desktop, "dcaPriceUnit", "데스크톱 dcaPreviewText.ts")
    for lit, where in (("'원'", "원화 표기"), ("'pt'", "지수 포인트 표기")):
        if lit not in desktop_price_unit:
            bad += 1
            print(f"  ❌ 데스크톱 dcaPriceUnit 에 {lit}({where}) 리터럴이 없다")

    if bad == 0:
        print("  ✅ 두 벌이 같다 (국내파생→pt · USD정산 집합·USD($)/USDT 갈림 · 그 외→원)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
