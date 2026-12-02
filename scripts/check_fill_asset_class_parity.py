#!/usr/bin/env python
"""체결 알림 토스트·계좌 「체결」 탭이 쓰는 **자산군 판정**(`fillAssetClass.ts`)이
데스크톱·모바일 두 벌 머리말에서 스스로 "같은 규칙 한 벌"이라고 선언하는데
(lane:dev 2026-10-26 — Q-092~Q-113 과 같은 "자기선언 대조 0건" 계열 탐색 중 발견),
그 선언을 실제로 대조하는 검사가 없었다:

  · `alpha-desktop/src/lib/fillAssetClass.ts` 머리말: 「체결 알림 토스트가 쓸
    **자산군 판정** 한 벌」
  · `alpha-mobile/src/lib/fillAssetClass.ts` 머리말: 「★PC 의 사본이다★ …
    **같은 규칙·같은 갈래**다. 같은 체결을 PC 는 「0.003개」, 폰은
    「0.003주」로 부르면 안 된다」

대조할 자리 둘(§178, 소스 직접 확인 — 추측 아님, 두 파일 diff 로 실측 완료):
  ⑴ `KNOWN` 집합 — 서버가 실어 보내는 `asset_class` 값 중 그대로 믿을 것들.
     한쪽만 자산군을 늘리면 다른 쪽은 새 자산군을 심볼 추측 경로로 흘려
     잘못된 단위를 찍을 수 있다.
  ⑵ `fillAssetClass()` 함수 본문(심볼로 갈래를 추측하는 순서·조건) — 세미콜론
     유무만 다르고 로직은 완전히 같아야 한다.

갈라지면 무엇이 깨지는가: 같은 체결(같은 DB 행)을 PC 에서는 '0.003 BTC',
폰에서는 '0.003주' 로 — 틀린 단위를 찍거나 한쪽만 자산군을 못 알아봐
단위 없는 숫자만 찍는다.

실행: python scripts/check_fill_asset_class_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "fillAssetClass.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "fillAssetClass.ts"

KNOWN_RE = re.compile(r"KNOWN\s*=\s*new Set\(\[([^\]]*)\]\)")
FN_RE = re.compile(
    r"export function fillAssetClass\([^)]*\)\s*:\s*string \| null\s*\{(.*?)\n\}",
    re.DOTALL,
)


def _read_known(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    m = KNOWN_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: KNOWN 집합을 못 찾았다")
    return re.findall(r"'([^']*)'", m.group(1))


def _read_fn_body(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    m = FN_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: fillAssetClass() 본문을 못 찾았다")
    # 세미콜론·들여쓰기·줄바꿈 차이는 코드 스타일일 뿐 판단 로직이 아니다.
    body = m.group(1)
    body = body.replace(";", "")
    body = re.sub(r"\s+", " ", body).strip()
    return body


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — fillAssetClass.ts 가 한쪽에 없다")
        return 0

    bad = 0

    print("=== 체결 자산군 판정(fillAssetClass) 두 벌 대조 ===\n")

    d_known = _read_known(DESKTOP_FILE)
    m_known = _read_known(MOBILE_FILE)
    if d_known != m_known:
        bad += 1
        print("  ❌ KNOWN 집합이 갈라졌다")
        print(f"       데스크톱={d_known!r}")
        print(f"       모바일 ={m_known!r}")
    else:
        print(f"  ✅ KNOWN 집합이 같다 ({d_known!r})")

    d_fn = _read_fn_body(DESKTOP_FILE)
    m_fn = _read_fn_body(MOBILE_FILE)
    if d_fn != m_fn:
        bad += 1
        print("  ❌ fillAssetClass() 본문이 갈라졌다")
        print(f"       데스크톱={d_fn!r}")
        print(f"       모바일 ={m_fn!r}")
    else:
        print("  ✅ fillAssetClass() 본문이 같다")

    if bad == 0:
        print("\n=== 두 벌 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
