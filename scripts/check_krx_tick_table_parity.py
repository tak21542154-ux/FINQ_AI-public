#!/usr/bin/env python
"""국내주식 호가단위(tick) 표 세 벌(백엔드·데스크톱·모바일)이 숫자까지 같은지 대조한다
(lane:dev 2026-10-25, BACKLOG ⓡ-1ᵇ¹ 계열).

★왜 FAIL 인가 — 이 셋은 "다른 목적의 사본"이 아니라 스스로 "같은 표" 라고 선언했다★
`alpha-mobile/src/lib/krxTick.ts` 머리말: 「표를 새로 만들지 않았다 — PC
`alpha-desktop/src/lib/krxTick.ts` 와 같은 표·같은 문장이고, 그 표는 백엔드 모의체결이
쓰는 것과 같은 사실 표다(`alpha-backend/app/engine/paper_fill.py:55 TICK_TABLE` —
KRX 2023-01 개편). 세 곳이 다른 호가 단위를 말하면 모의와 실전이, 그리고 기기끼리
어긋난다.」 — 세 파일 모두 이 표가 하나라고 스스로 적어 두었는데 대조하는 검사가 없었다
(§178 — 추측 아님, 세 파일 소스 직접 확인).

갈라지면 무엇이 깨지는가: 백엔드 모의체결(`paper_fill.tick_size`)이 쓰는 호가단위와
PC·폰이 정정 입력창에 보여주는 호가단위 힌트·[-]/[+] 스텝(`krxTickSize`)이 달라져
①모의투자 체결가가 실제로 쓰일 호가단위와 다르게 계산되거나 ②PC·폰이 서로 다른
호가로 "맞다"고 안내해 고객이 증권사에서 반려될 지정가를 내게 된다.

  · `alpha-backend/app/engine/paper_fill.py`   `TICK_TABLE` + `TICK_ABOVE`
  · `alpha-desktop/src/lib/krxTick.ts`         `KRX_TICK_TABLE` + `KRX_TICK_ABOVE`
  · `alpha-mobile/src/lib/krxTick.ts`          `KRX_TICK_TABLE` + `KRX_TICK_ABOVE`

세 표는 서로 import 하지 않는다 — 한쪽만 KRX 호가단위 개편을 반영하면 나머지가
조용히 옛 표로 남는다.

실행: python scripts/check_krx_tick_table_parity.py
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

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "engine" / "paper_fill.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "krxTick.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "krxTick.ts"

Table = tuple[tuple[int, int], ...]


def backend_tick_table() -> tuple[Table, int]:
    """`TICK_TABLE = ((상한, 단위), ...)` · `TICK_ABOVE = N` 을 AST 로 읽는다."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    table: Table | None = None
    above: int | None = None
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 \
                and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
            if name == "TICK_TABLE":
                table = ast.literal_eval(node.value)
            elif name == "TICK_ABOVE":
                above = ast.literal_eval(node.value)
    if table is None or above is None:
        raise RuntimeError(f"{BACKEND_FILE}: TICK_TABLE/TICK_ABOVE 를 못 찾았다")
    return table, above


_ROW_RE = re.compile(r"\[\s*([\d_]+)\s*,\s*([\d_]+)\s*\]")
_ABOVE_RE = re.compile(r"KRX_TICK_ABOVE\s*(?::\s*[^=\n]+)?\s*=\s*([\d_]+)")


def ts_tick_table(path: Path) -> tuple[Table, int]:
    """`KRX_TICK_TABLE = [[상한, 단위], ...]` · `KRX_TICK_ABOVE = N` 을 정규식으로 읽는다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"KRX_TICK_TABLE[^=]*=\s*\[(.*?)\n\s*\][;,]?", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: KRX_TICK_TABLE 블록을 못 찾았다")
    rows = tuple(
        (int(a.replace("_", "")), int(b.replace("_", "")))
        for a, b in _ROW_RE.findall(m.group(1))
    )
    am = _ABOVE_RE.search(text)
    if not am:
        raise RuntimeError(f"{path}: KRX_TICK_ABOVE 를 못 찾았다")
    return rows, int(am.group(1).replace("_", ""))


def main() -> int:
    sources = {
        "백엔드 paper_fill.TICK_TABLE": backend_tick_table(),
        "데스크톱 krxTick.KRX_TICK_TABLE": ts_tick_table(DESKTOP_FILE),
        "모바일 krxTick.KRX_TICK_TABLE": ts_tick_table(MOBILE_FILE),
    }

    print("=== 국내주식 호가단위 표 세 벌 대조 ===\n")

    items = list(sources.items())
    base_label, (base_table, base_above) = items[0]
    bad = 0
    for label, (table, above) in items[1:]:
        if table == base_table and above == base_above:
            continue
        bad += 1
        print(f"  ❌ {base_label} vs {label} 가 갈라졌다")
        if table != base_table:
            print(f"       TICK_TABLE: {base_label}={base_table} / {label}={table}")
        if above != base_above:
            print(f"       TICK_ABOVE: {base_label}={base_above} / {label}={above}")

    if bad == 0:
        print(f"  ✅ 세 벌이 같다 ({len(base_table)}개 구간 + 상한값 {base_above}원)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
