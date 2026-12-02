#!/usr/bin/env python
"""엔진 생존 표기(「엔진이 지금 살아 있는가」) 세 벌(데스크톱·모바일·웹트레이딩)이
임계값·문장까지 글자 그대로 같은지 대조한다 (lane:dev 2026-10-26 신규 발굴).

★왜 FAIL 인가 — 세 벌이 스스로 "같다" 고 선언했다★
`alpha-mobile/src/lib/enginePulse.ts` 머리말: 「★PC(`alpha-desktop/src/lib/
enginePulse.ts`)와 같은 규칙 한 벌★ 임계값도 문장도 글자까지 같아야 한다 — 같은
계좌를 PC 와 폰에서 번갈아 보는 고객이 서로 다른 판정을 보면 그것이 새 혼란이다.」
`alpha-web-trading/src/lib/scheduledStrategyList.ts` 의 `strategyEnginePulse` 머리말도
「★글자를 새로 짓지 않았다★ 세 문장꼴 … 이 PC·폰 `enginePulseText` 와 ★한 글자도
같다★」라고 선언한다(§178 — 추측 아님, 세 파일 소스 직접 확인). 웹트레이딩에는 이것을
PC·폰 소스와 대조하는 `node --test` 계약 시험(`scheduledStrategyEnginePulse.
contract.test.mjs`)이 이미 있지만, 그 시험은 `check_all.py`(plain python) 게이트에
배선되어 있지 않다 — 다른 34개 parity 류 검사처럼 python 으로도 재대조하는 자리가
0건이었다.

갈라지면 무엇이 깨지는가: 같은 계좌의 전략 목록을 PC·폰·웹 중 어느 화면으로 보느냐에
따라 "엔진이 몇 초 전에 확인됐는지"·"언제부터 응답이 없는지" 판정이 달라진다. 고객은
엔진이 멈춘 줄 알고 멀쩩히 도는 전략을 껐다 켜거나, 반대로 실제로 멈춘 엔진을 정상으로
오인한다(§178 — throttle 과 무관한 "나이" 판정이라 혼선의 체감이 더 크다).

  · `alpha-desktop/src/lib/enginePulse.ts`                         `ENGINE_STALE_SEC` + `enginePulseText`
  · `alpha-mobile/src/lib/enginePulse.ts`                          `ENGINE_STALE_SEC` + `enginePulseText`
  · `alpha-web-trading/src/lib/scheduledStrategyList.ts`           `ENGINE_STALE_SEC` + `strategyEnginePulse`

세 파일은 서로 import 하지 않는다(별개 패키지) — 한쪽만 고치면 나머지가 조용히 옛
임계값·문장으로 남는다.

실행: python scripts/check_engine_pulse_parity.py
종료코드 0 = 세 벌이 같다 / 1 = 갈라졌다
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "enginePulse.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "enginePulse.ts"
WEB_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "scheduledStrategyList.ts"

STALE_SEC_RE = re.compile(r"ENGINE_STALE_SEC\s*=\s*(\d+)")

# 세 문장꼴 — 변수 이름(age·min)까지 글자 그대로 같아야 한다.
SHAPES = (
    "`엔진 정상 ${age}초 전 확인`",
    "`엔진 응답 없음 ${min}분째`",
    "`엔진 응답 없음 ${age}초째`",
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def stale_sec(text: str, label: str) -> int:
    m = STALE_SEC_RE.search(text)
    if not m:
        raise RuntimeError(f"{label}: ENGINE_STALE_SEC 를 못 찾았다")
    return int(m.group(1))


def main() -> int:
    desktop = read(DESKTOP_FILE)
    mobile = read(MOBILE_FILE)
    web = read(WEB_FILE)

    sources = {
        "데스크톱 enginePulse.ts": desktop,
        "모바일 enginePulse.ts": mobile,
        "웹트레이딩 scheduledStrategyList.ts": web,
    }

    print("=== 엔진 생존 표기(임계값·문장) 세 벌 대조 ===\n")

    bad = 0

    stale = {label: stale_sec(text, label) for label, text in sources.items()}
    base_label, base_val = next(iter(stale.items()))
    for label, val in list(stale.items())[1:]:
        if val != base_val:
            bad += 1
            print(f"  ❌ ENGINE_STALE_SEC: {base_label}={base_val} / {label}={val}")

    for shape in SHAPES:
        missing = [label for label, text in sources.items() if shape not in text]
        if missing:
            bad += 1
            print(f"  ❌ {shape} 가 없는 벌: {', '.join(missing)}")

    if bad == 0:
        print(f"  ✅ 세 벌이 같다 (ENGINE_STALE_SEC={base_val}초 + 문장꼴 {len(SHAPES)}개)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
