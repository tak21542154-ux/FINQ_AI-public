#!/usr/bin/env python
"""청산 주문(시장가/지정가) 이름표·값·고지문이 데스크톱·모바일·웹트레이딩 세 벌로
흩어져 있는데 대조가 없다 (lane:dev 2026-10-26, Q-082 — check_indicator_entry_label_parity.py
와 같은 방식으로 "서로 import 하지 않는 사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 세 파일 모두 스스로 "한 글자도 같다" 고 선언했다★
  · `alpha-desktop/src/lib/exitOrderTypeSaved.ts` 머리말: 「행 이름(`EXIT_ORDER_TYPE_LABEL`)도
    그 표의 행 이름 그대로다」.
  · `alpha-mobile/src/lib/exitOrderTypeSaved.ts` 머리말: 「전략마켓 상세 표의 그 행 이름
    그대로 — PC `exitOrderTypeSaved.ts` 와 한 벌」.
  · `alpha-web-trading/src/lib/scheduledStrategyList.ts` 머리말: 「★PC·폰
    `exitOrderTypeSaved.ts` 와 한 글자도 같다★」· 「시험이 두 소스를 읽어 견준다」 —
    그런데 그 시험이 실제로는 없다(§178 — 소스 직접 확인, grep 0건).

갈라지면 무엇이 깨지는가: 같은 계좌의 같은 전략을 PC 전략 상세·폰 예약매매 카드·웹
전략 목록 세 화면에서 본다. 지정가 청산은 체결되지 않고 보유가 남을 수 있다는 경고를
이 세 벌이 각자 리터럴로 들고 있어, 한쪽만 고치면 같은 전략을 다른 화면에서 본 고객이
다른 말을 읽는다.

  · 이름표: `EXIT_ORDER_TYPE_LABEL`(데스크톱·모바일) ↔ `STRATEGY_EXIT_ORDER_TYPE_LABEL`(웹)
  · 값(지정가): `marketExitRowVerdict({useMarketExit:false}).value`(데스크톱·모바일)
    ↔ `STRATEGY_EXIT_ORDER_LIMIT_VALUE`(웹)
  · 고지문: `marketExitRowVerdict({useMarketExit:false}).note`(데스크톱·모바일)
    ↔ `STRATEGY_EXIT_ORDER_LIMIT_NOTE`(웹)

세 파일은 서로 import 하지 않는다(RN·Electron·Next.js 는 서로의 src 를 못 읽는다) —
한쪽만 문구를 고치면 나머지가 조용히 옛 글자로 남는다.

실행: python scripts/check_exit_order_type_label_parity.py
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

DESKTOP_LABEL_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "exitOrderTypeSaved.ts"
MOBILE_LABEL_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "exitOrderTypeSaved.ts"
DESKTOP_ROW_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "marketplaceMarketExitRow.ts"
MOBILE_ROW_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "marketplaceMarketExitRow.ts"
WEB_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "scheduledStrategyList.ts"

_LABEL_RE = re.compile(r"export const EXIT_ORDER_TYPE_LABEL\s*=\s*'([^']*)'")
_LIMIT_ROW_RE = re.compile(
    r"kind:\s*'limit',\s*\n\s*value:\s*'([^']*)',\s*\n\s*note:\s*'([^']*)',"
)
_WEB_LABEL_RE = re.compile(r"export const STRATEGY_EXIT_ORDER_TYPE_LABEL\s*=\s*\"([^\"]*)\"")
_WEB_VALUE_RE = re.compile(r"export const STRATEGY_EXIT_ORDER_LIMIT_VALUE\s*=\s*\"([^\"]*)\"")
_WEB_NOTE_RE = re.compile(
    r"export const STRATEGY_EXIT_ORDER_LIMIT_NOTE\s*=\s*\n?\s*\"([^\"]*)\""
)


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def label_value_note(label_file: Path, row_file: Path) -> tuple[str, str, str]:
    label = _match(_LABEL_RE, label_file.read_text(encoding="utf-8"), label_file)
    row_text = row_file.read_text(encoding="utf-8")
    m = _LIMIT_ROW_RE.search(row_text)
    if not m:
        raise RuntimeError(f"{row_file}: kind 'limit' 블록을 못 찾았다")
    return label, m.group(1), m.group(2)


def web_label_value_note() -> tuple[str, str, str]:
    text = WEB_FILE.read_text(encoding="utf-8")
    return (
        _match(_WEB_LABEL_RE, text, WEB_FILE),
        _match(_WEB_VALUE_RE, text, WEB_FILE),
        _match(_WEB_NOTE_RE, text, WEB_FILE),
    )


def main() -> int:
    tables = {
        "데스크톱 exitOrderTypeSaved/marketplaceMarketExitRow": label_value_note(
            DESKTOP_LABEL_FILE, DESKTOP_ROW_FILE
        ),
        "모바일 exitOrderTypeSaved/marketplaceMarketExitRow": label_value_note(
            MOBILE_LABEL_FILE, MOBILE_ROW_FILE
        ),
        "웹트레이딩 scheduledStrategyList.STRATEGY_EXIT_ORDER_*": web_label_value_note(),
    }

    print("=== 청산 주문(시장가/지정가) 이름표·값·고지문 세 벌 대조 ===\n")

    items = list(tables.items())
    base_label, base_tuple = items[0]
    fields = ("이름표", "지정가 값", "고지문")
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
        print("  ✅ 세 벌이 같다 (이름표·지정가 값·고지문)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
