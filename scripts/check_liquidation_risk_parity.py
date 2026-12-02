#!/usr/bin/env python
"""레버리지 포지션 **강제청산 위험 경고**(`LIQUIDATION_DANGER_PCT`·청산 임박/도달
문구)가 데스크톱·모바일 양쪽 `liquidationRisk.ts` 머리말에서 스스로 "같은 규칙"이라고
선언하는데 대조가 0곳이다 (lane:dev 2026-10-26 — "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일 모두 스스로 "같은 규칙" 이라고 선언했다★
  · `alpha-desktop/src/lib/liquidationRisk.ts` 머리말: 롱·숏 청산 위험 계산을
    "롱·숏 한 곳에서 만든다."
  · `alpha-mobile/src/lib/liquidationRisk.ts` 머리말: 「★데스크톱
    `alpha-desktop/src/lib/liquidationRisk.ts` 와 같은 규칙이다★ ... 규칙을 바꿀 일이
    생기면 **두 파일을 함께** 고친다.」 — 실제로 숏의 여유 계산이 롱 식 하나뿐이던
    동안 갓 진입해 33% 여유가 있는 숏이 0.5% 남은 숏과 똑같이 빨갛게 칠해진 전례
    (커밋 `74167b4c`)까지 스스로 적어 뒀다. 그런데 그 대조를 실제로 거는 시험·검사는
    없었다(§178 — 소스 직접 확인, `check_all.py` 전수 grep 으로 미배선 확인).

갈라지면 무엇이 깨지는가: 같은 계좌의 같은 레버리지 포지션을 PC 모의투자 패널
(`PaperTradingPanel.tsx`)·폰 모의투자 화면(`app/paper-account.tsx`) 양쪽에서 본다.
증거금 전액을 잃는 강제청산이 **몇 %** 남았을 때 위험으로 칠하는지, 청산가를 이미
지났을 때 무슨 문구를 보여주는지가 갈라지면, 같은 포지션을 PC로 보는 고객과 폰으로
보는 고객이 다른 위험 수준·다른 경고를 읽는다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 임계값·문구를 고치면 나머지가 조용히 옛 규칙으로 남는다.

실행: python scripts/check_liquidation_risk_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "liquidationRisk.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "liquidationRisk.ts"

_DANGER_PCT_RE = re.compile(r"export const LIQUIDATION_DANGER_PCT\s*=\s*(\d+)")
_UNKNOWN_TITLE_RE = re.compile(r"gapText:\s*'',\s*\n\s*title:\s*'([^']*)'")
_BREACHED_GAP_TEXT_RE = re.compile(r"gapText:\s*'\s*\(([^)]+)\)'")
_BREACHED_TERNARY_RE = re.compile(
    r"isShort\s*\n?\s*\?\s*'([^']*)'\s*\n?\s*:\s*'([^']*)'"
)
_NORMAL_TERNARY_RE = re.compile(
    r"isShort\s*\n?\s*\?\s*`([^`]*)`\s*\n?\s*:\s*`([^`]*)`"
)
_SIGN_RE = re.compile(r"const sign = isShort \? '([^']*)' : '([^']*)'")


def _match(pattern: re.Pattern[str], text: str, path: Path) -> re.Match[str]:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m


def extract(path: Path) -> tuple[str, str, str, str, str, str, str, str]:
    text = path.read_text(encoding="utf-8")
    danger_pct = _match(_DANGER_PCT_RE, text, path).group(1)
    unknown_title = _match(_UNKNOWN_TITLE_RE, text, path).group(1)
    breached_gap_text = _match(_BREACHED_GAP_TEXT_RE, text, path).group(1)
    breached_short, breached_long = _match(_BREACHED_TERNARY_RE, text, path).groups()
    normal_short, normal_long = _match(_NORMAL_TERNARY_RE, text, path).groups()
    sign_short, sign_long = _match(_SIGN_RE, text, path).groups()
    return (
        danger_pct,
        unknown_title,
        breached_gap_text,
        breached_short,
        breached_long,
        normal_short,
        normal_long,
        f"{sign_short}/{sign_long}",
    )


def main() -> int:
    tables = {
        "데스크톱 liquidationRisk.ts": extract(DESKTOP_FILE),
        "모바일 liquidationRisk.ts": extract(MOBILE_FILE),
    }

    print("=== 강제청산 위험 경고(임계값·문구) 두 벌 대조 ===\n")

    fields = (
        "위험 임계값(%)",
        "여유 모름 문구",
        "청산가 도달 괄호문구",
        "청산가 도달·숏 문구",
        "청산가 도달·롱 문구",
        "임박·숏 문구",
        "임박·롱 문구",
        "부호(숏/롱)",
    )

    items = list(tables.items())
    base_label, base_tuple = items[0]
    bad = 0
    for label, tup in items[1:]:
        if tup == base_tuple:
            continue
        bad += 1
        print(f"  ❌ {base_label} vs {label} 가 갈라졌다")
        for field, a, b in zip(fields, base_tuple, tup):
            if a != b:
                print(f"       {field}: {base_label}={a!r} / {label}={b!r}")

    if bad == 0:
        print("  ✅ 두 벌이 같다 (위험 임계값, 여유 모름·청산가 도달·임박 문구, 부호)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
