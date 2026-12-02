#!/usr/bin/env python
"""모의투자 주문 «수량 입력» 판정(`paperQtyInput`)이 데스크톱·모바일 양쪽에서
로직까지 같은 한 벌인데 대조가 0곳이다 (lane:dev 2026-10-27 — Q-139~Q-142 와
같은 "사본" 계열을 더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "한 벌" 이라고 선언했다★
두 머리말이 똑같이 적는다: "모의투자 주문 «수량 입력» 판정 — ★PC·폰이 한 벌을
쓴다★ ... 같은 판정이 두 앱에 손으로 적혀 있었고, **갈려 있었다**" — 과거에
PC `parseInt`(소수 말없이 자름) vs 폰 `Number`(자르지도 막지도 않음)로 갈라져
있던 것을 이 한 벌로 합쳤다는 선언이다(§178 — 두 파일 소스 직접 확인, 추측
아님). 이 파일은 어느 기존 스크립트에도 걸려 있지 않았다(소스 전체 grep 으로
직접 확인).

머리말 주석은 기기마다 다른 말을 써도 되지만, 타입(`PaperQtyInput`)·상수
(`PAPER_QTY_EMPTY_INT`·`PAPER_QTY_EMPTY_FRAC`·`PAPER_QTY_NOT_WHOLE`)·판정 함수
(`paperQtyInput`) 의 코드 자체는 두 벌이 글자까지 같다고 선언했으므로, 주석을
걷어낸 코드만 비교한다(주석 차이는 의도된 것 — 오탐 금지).

갈라지면 무엇이 깨지는가: 한쪽 기기만 소수점 수량을 막거나 다른 문구로 막으면,
그 기기에서만 실전 증권사가 받지 않는 수량(예: 1.9주)이 모의투자에 그대로
나가 모의로 익힌 수량 감각과 성과가 실전과 어긋난다(이 파일이 막으려는 원래
결함 그대로).

  · `alpha-desktop/src/lib/paperQtyInput.ts`   PaperQtyInput · PAPER_QTY_* · paperQtyInput
  · `alpha-mobile/src/lib/paperQtyInput.ts`    PaperQtyInput · PAPER_QTY_* · paperQtyInput

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 고치면 나머지가 조용히 옛 로직으로 남는다.

실행: python scripts/check_paper_qty_input_parity.py
종료코드 0 = 코드가 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import re
import sys
import difflib
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "paperQtyInput.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "paperQtyInput.ts"


def strip_comments(text: str) -> str:
    """`/* ... */` 블록 주석과 `//` 줄 주석을 지운다(문자열 안에 `//`가 없는 이 두
    파일에만 쓰는 단순 규칙 — 범용 파서가 아니다)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    out = []
    for line in text.splitlines():
        idx = line.find("//")
        out.append(line[:idx] if idx != -1 else line)
    return "\n".join(out)


def code_lines(path: Path) -> list[str]:
    """주석을 걷어낸 뒤, 세미콜론·인용부호·공백을 정규화한 코드 줄 목록."""
    text = strip_comments(path.read_text(encoding="utf-8"))
    out = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        s = s.rstrip(";")
        s = s.replace("'", '"')
        s = re.sub(r"\s+", " ", s)
        out.append(s)
    return out


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — paperQtyInput.ts 가 한쪽에 없다")
        return 0

    desktop = code_lines(DESKTOP_FILE)
    mobile = code_lines(MOBILE_FILE)

    print("=== 모의투자 수량 입력 판정(paperQtyInput) 코드 두 벌 대조(주석 제외) ===\n")

    if desktop == mobile:
        print(f"  ✅ 두 벌이 코드까지 같다 ({len(desktop)}줄, 주석 제외)")
        return 0

    diff = difflib.unified_diff(
        [l + "\n" for l in desktop],
        [l + "\n" for l in mobile],
        fromfile=str(DESKTOP_FILE) + " (코드만)",
        tofile=str(MOBILE_FILE) + " (코드만)",
    )
    print("  ❌ 두 벌이 갈라졌다\n")
    sys.stdout.writelines(diff)
    print("\n=== 갈라짐 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
