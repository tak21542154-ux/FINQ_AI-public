#!/usr/bin/env python
"""코인 원화(KRW) 마켓 호가단위(tick) 표 두 벌(데스크톱·모바일)이 숫자까지 같은지 대조한다
(lane:dev 2026-10-26 신규 발굴).

★왜 FAIL 인가 — 두 벌이 스스로 "같은 표" 라고 선언했다★
`alpha-mobile/src/lib/cryptoKrwTick.ts` 머리말: 「`alpha-desktop/src/lib/cryptoKrwTick.ts`
의 표를 **글자 그대로** 옮겨 왔다(업비트 원화 마켓 기준)… 옮기면서 값을 손보면 잰 적
없는 것을 바꾸는 셈이고, 같은 사실을 기기마다 다르게 말하게 된다.」 — 두 파일 모두 이
표가 하나라고 스스로 적어 두었는데(§178 — 추측 아님, 두 파일 소스 직접 확인) 대조하는
검사가 없었다. (`krxTick.ts`·국내주식 표는 이미 `check_krx_tick_table_parity.py` 가
대조한다 — 이 표는 코인 원화 마켓 전용으로 별개다.)

갈라지면 무엇이 깨지는가: 두 머리말이 스스로 밝히듯 이 값은 **그대로 거래소로 나간다**
(백엔드 코인 어댑터에 호가 정렬이 0건). PC·폰이 서로 다른 호가단위를 "맞다"고 안내하면
한쪽 기기에서만 지정가가 거래소에서 반려된다.

  · `alpha-desktop/src/lib/cryptoKrwTick.ts`   `CRYPTO_KRW_TICK_TABLE` + `CRYPTO_KRW_TICK_ABOVE`
  · `alpha-mobile/src/lib/cryptoKrwTick.ts`    `CRYPTO_KRW_TICK_TABLE` + `CRYPTO_KRW_TICK_ABOVE`

두 표는 서로 import 하지 않는다 — 한쪽만 고치면 나머지가 조용히 옛 표로 남는다.

실행: python scripts/check_crypto_krw_tick_table_parity.py
종료코드 0 = 두 벌이 같다 / 1 = 갈라졌다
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "cryptoKrwTick.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "cryptoKrwTick.ts"

Table = tuple[tuple[float, float], ...]

_ROW_RE = re.compile(r"\[\s*([\d_.]+)\s*,\s*([\d_.]+)\s*\]")
_ABOVE_RE = re.compile(r"CRYPTO_KRW_TICK_ABOVE\s*(?::\s*[^=\n]+)?\s*=\s*([\d_.]+)")


def _num(raw: str) -> float:
    raw = raw.replace("_", "")
    return float(raw) if "." in raw else int(raw)


def ts_tick_table(path: Path) -> tuple[Table, float]:
    """`CRYPTO_KRW_TICK_TABLE = [[상한, 단위], ...]` · `CRYPTO_KRW_TICK_ABOVE = N` 을 정규식으로 읽는다."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"CRYPTO_KRW_TICK_TABLE[^=]*=\s*\[(.*?)\n\s*\][;,]?", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: CRYPTO_KRW_TICK_TABLE 블록을 못 찾았다")
    rows = tuple((_num(a), _num(b)) for a, b in _ROW_RE.findall(m.group(1)))
    am = _ABOVE_RE.search(text)
    if not am:
        raise RuntimeError(f"{path}: CRYPTO_KRW_TICK_ABOVE 를 못 찾았다")
    return rows, _num(am.group(1))


def main() -> int:
    sources = {
        "데스크톱 cryptoKrwTick.CRYPTO_KRW_TICK_TABLE": ts_tick_table(DESKTOP_FILE),
        "모바일 cryptoKrwTick.CRYPTO_KRW_TICK_TABLE": ts_tick_table(MOBILE_FILE),
    }

    print("=== 코인 원화(KRW) 마켓 호가단위 표 두 벌 대조 ===\n")

    items = list(sources.items())
    base_label, (base_table, base_above) = items[0]
    bad = 0
    for label, (table, above) in items[1:]:
        if table == base_table and above == base_above:
            continue
        bad += 1
        print(f"  ❌ {base_label} vs {label} 가 갈라졌다")
        if table != base_table:
            print(f"       CRYPTO_KRW_TICK_TABLE: {base_label}={base_table} / {label}={table}")
        if above != base_above:
            print(f"       CRYPTO_KRW_TICK_ABOVE: {base_label}={base_above} / {label}={above}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({len(base_table)}개 구간 + 상한값 {base_above}원)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
