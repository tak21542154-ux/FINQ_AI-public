#!/usr/bin/env python
"""신용융자 배지 문구(`CREDIT_STRATEGY_LABEL`·`CREDIT_STRATEGY_RISK`)가 데스크톱·
모바일 양쪽 `creditStrategyNote.ts` 머리말에서 스스로 "한 글자도 다르지 않다"고
선언하는데 대조가 0곳이다 (lane:dev 2026-10-26, Q-086 — "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일 모두 스스로 "문구는 한 글자도 다르지 않다" 고 선언했다★
  · `alpha-mobile/src/lib/creditStrategyNote.ts` 가 먼저 섰고(2026-09-27).
  · `alpha-desktop/src/lib/creditStrategyNote.ts` 머리말: 「★폰 짝을 그대로
    옮긴 것이다★ ... 문구는 한 글자도 다르지 않다.」· 「폰 짝과 한 글자도 다르지
    않다.」 — 그런데 그 대조를 실제로 거는 시험·검사는 없었다(§178 — 소스 직접
    확인, `check_qty_text_parity.py`·`check_all.py` 전수 grep 으로 미배선 확인).

갈라지면 무엇이 깨지는가: 같은 계좌의 같은 전략을 PC 전략 목록·폰 예약매매 카드
양쪽에서 본다. 신용융자(빌린 돈)로 산 전략이라는 사실과 그 위험(손실 확대·반대
매매)을 알리는 유일한 문구라, 한쪽만 고치면 같은 전략을 다른 기기에서 본 고객이
다른 경고를 읽거나 경고가 없다고 읽는다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 문구를 고치면 나머지가 조용히 옛 글자로 남는다.

실행: python scripts/check_credit_strategy_label_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "creditStrategyNote.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "creditStrategyNote.ts"

_LABEL_RE = re.compile(r"export const CREDIT_STRATEGY_LABEL\s*=\s*'([^']*)'")
_RISK_RE = re.compile(r"export const CREDIT_STRATEGY_RISK\s*=\s*\n?\s*'([^']*)'")


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def label_risk(path: Path) -> tuple[str, str]:
    text = path.read_text(encoding="utf-8")
    return _match(_LABEL_RE, text, path), _match(_RISK_RE, text, path)


def main() -> int:
    tables = {
        "데스크톱 creditStrategyNote.ts": label_risk(DESKTOP_FILE),
        "모바일 creditStrategyNote.ts": label_risk(MOBILE_FILE),
    }

    print("=== 신용융자 배지 문구(이름표·경고) 두 벌 대조 ===\n")

    items = list(tables.items())
    base_label, base_tuple = items[0]
    fields = ("이름표", "경고")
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
        print("  ✅ 두 벌이 같다 (이름표·경고)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
