#!/usr/bin/env python
"""매매일지 [구분] 필터 표(`TRADE_EVENT_FILTERS`)가 데스크톱·모바일 두 벌인데
대조가 0곳이다(lane:dev 2026-10-26 — `check_trade_log_event_label_parity.py`
머리말이 "필터 표·빈 상태 문구 등은 이 스크립트 범위 밖 — 다음 회차 후보로
남긴다"고 적어 둔 것을 이어 받았다).

★왜 FAIL 인가 — 열네 칸은 서로 import 없이 두 벌로 손으로 적혀 있다★
  · 데스크톱 `src/lib/tradeLogView.TRADE_EVENT_FILTERS` (열다섯 칸, 첫 칸은
    `{ value: '', label: '구분 전체' }`)
  · 모바일 `src/lib/tradeLogView.TRADE_EVENT_FILTERS` (열다섯 칸, 첫 칸은
    `{ value: '', label: '전체' }`)
  두 파일 모두 "표가 한 벌" 이라고 스스로 선언한다 — 모바일 머리말: "★PC 와
  같은 글자다★ … 규칙이 한 벌이다(차례·이름표·`undefined`/`[]` 갈래 전부).
  다른 것은 첫 칩의 이름표뿐이다 — 폰은 앞에 「구분:」 라벨이 서므로 `전체`,
  PC 는 라벨이 없어 `구분 전체`다."(§178 — 추측 아님, 두 파일 소스 직접
  확인). 즉 **첫 칸(`value: ''`)의 `label` 만** 기기마다 다른 것이 설계다 —
  나머지 열네 칸은 `value`·`label` 모두 같아야 한다.

갈라지면 무엇이 깨지는가: [구분] 칸에서 같은 값을 PC 는 「거절」, 폰은 다른
말로 적으면 고객이 매매일지를 오가며 같은 사건을 다른 이름으로 읽는다 —
`check_trade_log_event_label_parity.py` 가 이미 지키는 `tradeEventLabel` 과
같은 손해 갈래다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_trade_log_filters_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "tradeLogView.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "tradeLogView.ts"

Entry = tuple[str, str]

_ENTRY_RE = re.compile(r"\{\s*value:\s*'([^']*)'\s*,\s*label:\s*'([^']*)'\s*\}")


def read_table(path: Path) -> tuple[Entry, ...]:
    """`TRADE_EVENT_FILTERS: ... = [ {value, label}, ... ]` 를 정규식으로 읽는다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"TRADE_EVENT_FILTERS[^=]*=\s*\[(.*?)\n\][;,]?", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: TRADE_EVENT_FILTERS 블록을 못 찾았다")
    entries = tuple(_ENTRY_RE.findall(m.group(1)))
    if not entries:
        raise RuntimeError(f"{path}: TRADE_EVENT_FILTERS 안에서 칸을 못 찾았다")
    return entries


def main() -> int:
    desktop = read_table(DESKTOP_FILE)
    mobile = read_table(MOBILE_FILE)

    print("=== 매매일지 [구분] 필터 표 두 벌 대조 ===\n")

    if len(desktop) != len(mobile):
        print(f"  ❌ 칸 수가 다르다 — 데스크톱 {len(desktop)}칸 / 모바일 {len(mobile)}칸")
        return 1

    bad = 0
    for i, (d, m) in enumerate(zip(desktop, mobile)):
        d_value, d_label = d
        m_value, m_label = m
        if d_value != m_value:
            bad += 1
            print(f"  ❌ [{i}] value 가 갈라졌다 — 데스크톱={d_value!r} / 모바일={m_value!r}")
            continue
        if i == 0:
            # ★첫 칸의 label 만 기기마다 다른 것이 설계다(§178 — 소스로 확인했다)★
            # 폰은 앞에 「구분:」 라벨이 서므로 '전체', PC 는 라벨이 없어 '구분 전체'다.
            continue
        if d_label != m_label:
            bad += 1
            print(f"  ❌ [{i}] value={d_value!r} 의 label 이 갈라졌다 — "
                  f"데스크톱={d_label!r} / 모바일={m_label!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({len(desktop)}칸, 첫 칸 label 은 설계상 예외)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
