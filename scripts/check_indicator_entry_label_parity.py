#!/usr/bin/env python
"""지표 진입 조건 이름표 세 벌(백엔드·데스크톱·모바일)이 네 키 모두 같은 글자인지
대조한다 (lane:dev 2026-10-25, 레인0 신규 발굴 — check_krx_tick_table_parity.py 와
같은 방식으로 "서로 import 하지 않는 사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 이 셋은 "다른 화면용 사본"이 아니라 스스로 "같은 글자" 라고 선언했다★
`alpha-desktop/src/lib/scheduledIndicatorEntryScope.ts` 머리말: 「사유문에 적을 지표
이름 — 서버 `_INDICATOR_ENTRY_LABEL` 과 같은 글자」. 모바일 같은 파일도 같은 선언이다.
백엔드 `scheduled_strategy.py` 의 `_INDICATOR_ENTRY_LABEL` 머리말도 「PC·폰 카드
(`scheduledEntryLabel`)도 같은 말로 적는다」 고 적어 둔다 — 세 파일 모두 이 네 칸이
하나라고 스스로 적어 두었는데 대조하는 검사가 없었다(§178 — 추측 아님, 세 파일
소스 직접 확인).

갈라지면 무엇이 깨지는가: 국내 선물·옵션 계좌에 지표 조건(RSI·MACD·이동평균·볼린저)을
걸면 서버가 400 으로 거절하며 이 이름표로 사유문을 쓰는데(`scheduled_strategy.py:1337`),
PC·폰은 **등록 버튼을 누르기 전** 같은 이름표로 먼저 안내한다
(`scheduledIndicatorEntryScope.ts` 의 `scheduledIndicatorEntryBlockedReason` 류). 한쪽만
고치면 서버 토스트와 화면 사전 안내가 같은 조건을 다른 이름으로 불러 고객이 같은
제품으로 읽지 못한다.

  · `alpha-backend/app/api/routes/scheduled_strategy.py`        `_INDICATOR_ENTRY_LABEL`
  · `alpha-desktop/src/lib/scheduledIndicatorEntryScope.ts`      `INDICATOR_LABEL`
  · `alpha-mobile/src/lib/scheduledIndicatorEntryScope.ts`       `INDICATOR_LABEL`

세 표는 서로 import 하지 않는다 — 한쪽만 지표 이름을 고치면 나머지가 조용히 옛 글자로
남는다.

실행: python scripts/check_indicator_entry_label_parity.py
종료코드 0 = 세 벌이 같다 / 1 = 갈라졌다
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "api" / "routes" / "scheduled_strategy.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "scheduledIndicatorEntryScope.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "scheduledIndicatorEntryScope.ts"

_TS_KV_RE = re.compile(r"^(\w+):\s*'([^']*)',?\s*$")


def backend_indicator_label() -> dict[str, str]:
    """`_INDICATOR_ENTRY_LABEL = {...}` 딕을 AST 로 읽는다(주석·표기 방식에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id == "_INDICATOR_ENTRY_LABEL":
                return ast.literal_eval(node.value)
    raise RuntimeError(f"{BACKEND_FILE}: _INDICATOR_ENTRY_LABEL 을 못 찾았다")


def ts_indicator_label(path: Path) -> dict[str, str]:
    """`INDICATOR_LABEL: Record<string, string> = {...}` 딕(키 → 이름)."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"INDICATOR_LABEL[^=]*=\s*\{(.*?)\n\}", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: INDICATOR_LABEL 블록을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith(("//", "*", "/*")):
            continue
        km = _TS_KV_RE.match(s)
        if km:
            out[km.group(1)] = km.group(2)
    return out


def main() -> int:
    tables = {
        "백엔드 scheduled_strategy._INDICATOR_ENTRY_LABEL": backend_indicator_label(),
        "데스크톱 scheduledIndicatorEntryScope.INDICATOR_LABEL": ts_indicator_label(DESKTOP_FILE),
        "모바일 scheduledIndicatorEntryScope.INDICATOR_LABEL": ts_indicator_label(MOBILE_FILE),
    }

    print("=== 지표 진입 조건 이름표 세 벌 대조 ===\n")

    items = list(tables.items())
    base_label, base_table = items[0]
    bad = 0
    for label, table in items[1:]:
        if table == base_table:
            continue
        bad += 1
        print(f"  ❌ {base_label} vs {label} 가 갈라졌다")
        all_keys = sorted(set(base_table) | set(table))
        for key in all_keys:
            a, b = base_table.get(key), table.get(key)
            if a != b:
                print(f"       키={key}: {base_label}={a!r} / {label}={b!r}")

    if bad == 0:
        print(f"  ✅ 세 벌이 같다 ({len(base_table)}개 지표)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
