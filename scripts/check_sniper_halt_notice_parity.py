#!/usr/bin/env python
"""스나이퍼(WILD_SNIPER)가 스스로 멈췄을 때 뜨는 정지 사유 화면 문구
(`sniperHaltNotice.ts`)가 데스크톱·모바일 양쪽에서 글자 하나 다르지 않은
완전한 사본인데 대조가 0곳이다 (lane:dev 2026-10-26 — Q-082~Q-092 과 같은
"사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 파일이 스스로 "글자까지 같은 한 벌" 이라고 선언했다★
데스크톱 쪽 머리말(파일 중간, `RESTART_NOTE` 바로 위)이 명시한다:
"이 파일은 두 기기가 **글자까지 같은 한 벌**이다(없는 이름을 가리키지 않는다)."
`sniperPositionTag.ts`(이 파일이 import 하는 `sniperPriceText.ts` 와는 다른
옆 파일)는 이미 `check_qty_text_parity.py` PAIRS 가 대조하지만, 이 파일
(`sniperHaltNotice.ts`) 은 어느 기존 스크립트에도 걸려 있지 않았다(소스
전체 grep 으로 직접 확인, §178 — 추측 아님).

이 파일은 상수 몇 개가 아니라 **정지 사유 9가지(daily_loss_limit·
daily_max_trades·start_error·start_aborted·user_stopped·instance_stopped/
paused·account_locked·account_deleted·server_restarted·그 외)마다 다른
제목·안내·포지션 청산 여부 설명을 고르는 함수 전체**다. 한쪽만 갈리면
PC 로 스나이퍼를 보는 고객과 폰으로 보는 고객이 "내 포지션이 거래소에
남아 있는지" 를 다른 말로 안내받는다 — 실자금 봇이 멈춘 뒤 가장 먼저
확인해야 하는 정보다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 고치면 나머지가 조용히 옛 글자로 남는다. 상수 추출 방식(정규식)이
아니라 **파일 전체 텍스트를 바이트 그대로 비교**한다 — 이 파일은 상수가
아니라 분기 로직 전체가 "한 벌" 이라고 선언했기 때문이다.

실행: python scripts/check_sniper_halt_notice_parity.py
종료코드 0 = 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import difflib
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "sniperHaltNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "sniperHaltNotice.ts"


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — sniperHaltNotice.ts 가 한쪽에 없다")
        return 0

    desktop = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile = MOBILE_FILE.read_text(encoding="utf-8")

    print("=== 스나이퍼 정지 사유 문구 두 벌 대조 ===\n")

    if desktop == mobile:
        print("  ✅ 두 벌이 글자까지 같다 (sniperHaltNotice.ts)")
        return 0

    diff = difflib.unified_diff(
        desktop.splitlines(keepends=True),
        mobile.splitlines(keepends=True),
        fromfile=str(DESKTOP_FILE),
        tofile=str(MOBILE_FILE),
    )
    print("  ❌ 두 벌이 갈라졌다\n")
    sys.stdout.writelines(diff)
    print("\n=== 갈라짐 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
