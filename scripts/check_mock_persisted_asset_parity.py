#!/usr/bin/env python
"""멎은 모의투자 계좌의 "마지막으로 잰 평가금액" 판정(`mockPersistedAsset.ts`)이
데스크톱·모바일 두 벌 머리말에서 스스로 "같은 규칙 한 벌"이라고 선언하는데
(lane:dev 2026-10-26 — Q-107~Q-111 과 같은 "자기선언 대조 0건" 계열 탐색 중 발견),
그 선언을 실제로 대조하는 검사가 없었다:

  · `alpha-desktop/src/lib/mockPersistedAsset.ts` 머리말: 「★PC 와 같은 판정
    한 벌이다★ … 두 앱이 같은 계좌를 놓고 다른 금액을 적지 않도록 **규칙을
    베끼지 말고 같은 값으로** 맞춘다」
  · `alpha-mobile/src/lib/mockPersistedAsset.ts` 의 `mockPersistedAssetNote()`
    머리말: 「★PC 와 한 글자도 다르지 않다★ 같은 계좌를 두 앱에서 보는 고객이
    서로 다른 말을 읽지 않도록 … 같은 문장을 쓴다」

대조할 자리 둘(§178, 소스 직접 확인 — 추측 아님, 실측 결과 2026-10-26 현재
둘 다 일치):
  ⑴ `KRW_PAPER_ASSET_CLASSES` — 이 값을 읽어도 되는 자산군 목록(원화로
     정산하는 모의 계좌만). 한쪽만 자산군을 늘리면 다른 쪽은 그 자산군의
     평가금액을 계속 숨긴다(또는 반대로 통화가 다른 값을 조용히 읽는다).
  ⑵ `mockPersistedAssetNote()` 가 돌려주는 문장 — 같은 계좌를 PC·폰에서
     번갈아 보는 고객에게 다른 말을 하면 안 된다.

갈라지면 무엇이 깨지는가: 같은 고객이 PC 와 폰을 번갈아 켜는데, 멎은 모의
계좌의 "마지막으로 잰 평가금액" 칸이 한쪽 기기에서는 보이고 다른 쪽에서는
숨겨지거나, 보이는 문구가 기기마다 달라져 어느 쪽이 맞는 말인지 헷갈린다.

실행: python scripts/check_mock_persisted_asset_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "mockPersistedAsset.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "mockPersistedAsset.ts"

CLASSES_RE = re.compile(
    r"KRW_PAPER_ASSET_CLASSES\s*=\s*\[([^\]]*)\]"
)
NOTE_FN_RE = re.compile(
    r"export function mockPersistedAssetNote\([^)]*\)\s*:\s*string\s*\{(.*?)\n\}",
    re.DOTALL,
)
# 세미콜론 유무는 데스크톱·모바일의 코드 스타일 차이일 뿐 고객이 읽는 글자가
# 아니므로 판정에서 뗀다(세미콜론만 다르면 FAIL 로 잡히는 거짓 경보를 막는다).
TRAILING_SEMI_RE = re.compile(r";(\s*[)}])")


def _read_classes(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    m = CLASSES_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: KRW_PAPER_ASSET_CLASSES 를 못 찾았다")
    items = re.findall(r"'([^']*)'", m.group(1))
    return items


def _read_note_body(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    m = NOTE_FN_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: mockPersistedAssetNote() 본문을 못 찾았다")
    # 들여쓰기·줄바꿈·세미콜론 차이는 판정에 넣지 않는다 — 고객이 읽는 글자만 본다.
    body = m.group(1)
    body = re.sub(r"\s+", " ", body).strip()
    body = TRAILING_SEMI_RE.sub(r"\1", body)
    return body.rstrip(";").strip()


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — mockPersistedAsset.ts 가 한쪽에 없다")
        return 0

    bad = 0

    print("=== 멎은 모의계좌 평가금액 판정(mockPersistedAsset) 두 벌 대조 ===\n")

    d_classes = _read_classes(DESKTOP_FILE)
    m_classes = _read_classes(MOBILE_FILE)
    if d_classes != m_classes:
        bad += 1
        print("  ❌ KRW_PAPER_ASSET_CLASSES 가 갈라졌다")
        print(f"       데스크톱={d_classes!r}")
        print(f"       모바일 ={m_classes!r}")
    else:
        print(f"  ✅ KRW_PAPER_ASSET_CLASSES 가 같다 ({d_classes!r})")

    d_note = _read_note_body(DESKTOP_FILE)
    m_note = _read_note_body(MOBILE_FILE)
    if d_note != m_note:
        bad += 1
        print("  ❌ mockPersistedAssetNote() 문장이 갈라졌다")
        print(f"       데스크톱={d_note!r}")
        print(f"       모바일 ={m_note!r}")
    else:
        print("  ✅ mockPersistedAssetNote() 문장이 같다")

    if bad == 0:
        print("\n=== 두 벌 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
