#!/usr/bin/env python
"""앱 전체가 멈췄을 때 뜨는 오류 화면 문구(`appCrashNotice.ts`)가 데스크톱·모바일
양쪽 머리말에서 스스로 "글자가 같다"고 선언하는데 대조가 0곳이다
(lane:dev 2026-10-26 — Q-082·Q-086·Q-087 과 같은 "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일 모두 스스로 "글자가 같다" 고 선언했다★
  · `CRASH_TITLE` — 두 파일 모두 같은 함수(`crashLogEntry`)가 「${CRASH_TITLE} — 사유」
    를 짓는 머리글자라 적어 두었고, 폰 머리말은 「PC 와 한 벌 … 같은 사고를 기기마다
    다르게 설명하지 않는다」고 선언한다.
  · `CRASH_TRADING_NOTE` — 매매는 서버에서 돈다는, 고객 안심 여부를 가르는 문장.
  · `CRASH_STATUS_ONLY_REASON` — 폰 쪽 주석이 명시: 「PC 와 한 벌 … 같은 이름 상수와
    **글자가 같다** — 같은 실패를 두 기기가 다르게 말하지 않는다.」
  (버튼 이름(`CRASH_BOARD_BUTTON`)·안내문(`CRASH_REPORT_NOTE`·`CRASH_KEPT_NOTE`·
  `CRASH_RESTART_FAILED_NOTE`)은 두 앱에 실재하는 버튼·메뉴 이름이 달라 **일부러
  다르게** 적는다고 각 파일이 스스로 밝혀 둔 자리라 대조 대상에서 뺀다 — 그 차이는
  버그가 아니라 설계다.)

갈라지면 무엇이 깨지는가: 렌더러·화면이 통째로 죽어 아무것도 못 하는 고객이 보는
마지막 화면이다. 제목·"매매는 멈추지 않는다"는 안심 문장·서버 오류 대체 문구가
한쪽만 갈리면, 같은 사고를 PC 로 보는 고객과 폰으로 보는 고객이 다른 말을 듣는다
(§178 — 두 파일 모두 "같은 사고를 두 기기가 다르게 말하지 않는다"고 스스로 약속한
자리다).

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 문구를 고치면 나머지가 조용히 옛 글자로 남는다.

실행: python scripts/check_crash_notice_parity.py
종료코드 0 = 같다(또는 건너뜀) / 1 = 갈라졌다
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "appCrashNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "appCrashNotice.ts"

FIELDS = ("CRASH_TITLE", "CRASH_TRADING_NOTE", "CRASH_STATUS_ONLY_REASON")


def _const_re(name: str) -> re.Pattern[str]:
    return re.compile(
        r"export const " + re.escape(name) + r"\s*=\s*\n?\s*'([^']*)'"
    )


def read_consts(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    out: dict[str, str] = {}
    for name in FIELDS:
        m = _const_re(name).search(text)
        if not m:
            raise RuntimeError(f"{path}: {name} 를 못 찾았다")
        out[name] = m.group(1)
    return out


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — appCrashNotice.ts 가 한쪽에 없다")
        return 0

    desktop = read_consts(DESKTOP_FILE)
    mobile = read_consts(MOBILE_FILE)

    print("=== 앱 오류 화면 문구 두 벌 대조 ===\n")

    bad = 0
    for name in FIELDS:
        a, b = desktop[name], mobile[name]
        if a == b:
            continue
        bad += 1
        print(f"  ❌ {name} 가 갈라졌다")
        print(f"       데스크톱={a!r}")
        print(f"       모바일 ={b!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({', '.join(FIELDS)})")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
