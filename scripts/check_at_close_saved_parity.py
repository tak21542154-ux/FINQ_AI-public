#!/usr/bin/env python
"""종가매수·매도 예약 상수(`BUY_AT_CLOSE_SAVED_WINDOW_MIN`·`_DEFAULT_TIME`·
`_FIXED_TIME_NOTE`, `SELL_AT_CLOSE_SAVED_DEFAULT_TIME`·`_FIXED_TIME_NOTE`)가
데스크톱·모바일 양쪽 `buyAtCloseSaved.ts`·`sellAtCloseSaved.ts` 머리말에서 스스로
"폰 파일과 같은 값이다"라고 선언한 사본인데 대조 검사가 0곳이다(lane:dev 2026-10-26,
Q-087 — "사본" 계열을 더 훑다가 찾았다. 기존 `check_qty_text_parity.py` 는 같은
가족의 `marketplaceBuyAtCloseRow.ts`·`marketplaceSellAtCloseRow.ts` 만 보고 이 두
파일은 안 본다).

★왜 FAIL 인가 — 네 파일 모두 스스로 "같은 값" 이라고 선언했다★
  · `buyAtCloseSaved.ts`(데스크톱·모바일) 머리말: 「폰 파일과 같은 값이다」·
    「★판정은 폰과 같은 한 벌이다★ ... 창 길이 · 기본 시각 · 침묵 조건 · 시제를
    폰 파일에서 그대로 옮겼다. 시험이 두 파일을 함께 읽어 어긋나면 빨개진다.」
  · `sellAtCloseSaved.ts`(데스크톱) 머리말: 「폰 파일과 같은 값이다」.
    모바일 쪽은 「★PC 와 한 글자도 같다★ ... 시험이 PC 소스를 읽어 맞댄다.」
  그런데 그 "시험" 은 실제로 없었다(§178 — 소스 직접 확인, `check_qty_text_parity.py`·
  `check_all.py` 전수 grep 으로 미배선 확인).

갈라지면 무엇이 깨지는가: 같은 계좌의 같은 전략을 PC 전략 목록·폰 예약매매 카드
양쪽에서 본다. 종가매수·종가매도가 **몇 시부터 몇 분 안에** 시장가로 도는지를
알리는 유일한 문구라, 한쪽만 고치면 같은 전략을 다른 기기에서 본 고객이 다른
시각·창 길이를 읽는다.

네 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 상수를 고치면 나머지가 조용히 옛 값으로 남는다.

실행: python scripts/check_at_close_saved_parity.py
종료코드 0 = 네 벌이 같다 / 1 = 갈라졌다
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

DESKTOP_BUY = ROOT / "alpha-desktop" / "src" / "lib" / "buyAtCloseSaved.ts"
MOBILE_BUY = ROOT / "alpha-mobile" / "src" / "lib" / "buyAtCloseSaved.ts"
DESKTOP_SELL = ROOT / "alpha-desktop" / "src" / "lib" / "sellAtCloseSaved.ts"
MOBILE_SELL = ROOT / "alpha-mobile" / "src" / "lib" / "sellAtCloseSaved.ts"

_WINDOW_RE = re.compile(r"export const BUY_AT_CLOSE_SAVED_WINDOW_MIN\s*=\s*(\d+)")
_BUY_TIME_RE = re.compile(r"export const BUY_AT_CLOSE_SAVED_DEFAULT_TIME\s*=\s*'([^']*)'")
_BUY_NOTE_RE = re.compile(r"export const BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE\s*=\s*\n?\s*'([^']*)'")
_SELL_TIME_RE = re.compile(r"export const SELL_AT_CLOSE_SAVED_DEFAULT_TIME\s*=\s*'([^']*)'")
_SELL_NOTE_RE = re.compile(r"export const SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE\s*=\s*\n?\s*'([^']*)'")


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def buy_values(path: Path) -> tuple[str, str, str]:
    text = path.read_text(encoding="utf-8")
    return (
        _match(_WINDOW_RE, text, path),
        _match(_BUY_TIME_RE, text, path),
        _match(_BUY_NOTE_RE, text, path),
    )


def sell_values(path: Path) -> tuple[str, str]:
    text = path.read_text(encoding="utf-8")
    return (
        _match(_SELL_TIME_RE, text, path),
        _match(_SELL_NOTE_RE, text, path),
    )


def _diff(label: str, fields: tuple[str, ...], tables: dict[str, tuple[str, ...]]) -> int:
    items = list(tables.items())
    base_label, base_tuple = items[0]
    bad = 0
    for other_label, tup in items[1:]:
        if tup == base_tuple:
            continue
        bad += 1
        print(f"  ❌ [{label}] {base_label} vs {other_label} 가 갈라졌다")
        for field, a, b in zip(fields, base_tuple, tup):
            if a != b:
                print(f"       {field}: {base_label}={a!r} / {other_label}={b!r}")
    if bad == 0:
        print(f"  ✅ [{label}] 전부 같다 ({', '.join(fields)})")
    return bad


def main() -> int:
    print("=== 종가매수·매도 예약 상수 네 벌 대조 ===\n")

    buy_tables = {
        "데스크톱 buyAtCloseSaved.ts": buy_values(DESKTOP_BUY),
        "모바일 buyAtCloseSaved.ts": buy_values(MOBILE_BUY),
    }
    sell_tables = {
        "데스크톱 sellAtCloseSaved.ts": sell_values(DESKTOP_SELL),
        "모바일 sellAtCloseSaved.ts": sell_values(MOBILE_SELL),
    }

    bad = 0
    bad += _diff("종가매수", ("창 길이", "기본 시각", "고지문"), buy_tables)
    bad += _diff("종가매도", ("기본 시각", "고지문"), sell_tables)

    if bad == 0:
        print("\n=== 네 벌 모두 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 네 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
