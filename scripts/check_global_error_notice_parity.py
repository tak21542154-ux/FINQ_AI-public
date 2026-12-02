#!/usr/bin/env python
"""화면 밖에서 샌 오류를 고객에게 알리는 문구(`globalErrorNotice.ts`)가 데스크톱·모바일
두 벌인데 대조가 0곳이다(lane:dev 2026-10-26 — Q-074~Q-103 과 같은 "사본" 계열을
더 훑다가 찾았다).

★왜 FAIL 인가 — 모바일 머리말이 스스로 "글자가 같다"고 선언했다★
  모바일 `globalErrorNotice.ts` 머리말: 「★PC 와 한 벌★ `alpha-desktop/src/lib/
  globalErrorNotice.ts` 와 같은 규칙이다. 제목은 **글자까지 같다** — 같은 사고를
  기기마다 다르게 설명하지 않는다. 갈리는 것 하나: 게시판으로 가는 길 이름이
  폰에서는 「설정 › 고객 지원 › 오류신고·건의」다.」

  · `GLOBAL_ERROR_TITLE` — 위 선언대로 **완전일치**를 요구한다(두 파일 모두 토스트
    제목이자 `globalErrorNotice()` 가 짓는 머리글자).
  · `GLOBAL_ERROR_REPORT_NOTE` — 안내문 앞부분("이 오류는 자동으로 접수되지
    않습니다 — 같은 일이 되풀이되면 ")은 두 벌이 같아야 한다. 그 뒤
    게시판 경로 이름(데스크톱은 `SUPPORT_BOARD_NAME` 보간, 모바일은
    「설정 › 고객 지원 › 오류신고·건의」 고정 문자열)은 머리말이 스스로 "다르다"고
    밝힌 설계상 예외라 대조하지 않는다.
  (`ignoreGlobalErrorReason` 의 ResizeObserver 거르기는 모바일 머리말이 "폰에는
  그 API 자체가 없다"고 밝혀 둔 PC 전용 가지라 대조 대상에서 뺀다 — 그 차이는
  버그가 아니라 설계다.)

갈라지면 무엇이 깨지는가: 화면 밖에서 샌 오류를 보는 마지막 토스트다. 제목·
안내문 앞부분이 한쪽만 갈리면, 같은 사고를 PC 로 보는 고객과 폰으로 보는 고객이
다른 말을 듣는다(§178 — 모바일 파일이 스스로 "같은 사고를 두 기기가 다르게
설명하지 않는다"고 약속한 자리다).

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 문구를 고치면 나머지가 조용히 옛 글자로 남는다.

실행: python scripts/check_global_error_notice_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "globalErrorNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "globalErrorNotice.ts"

# ★설계상 공유 구간★ 게시판 경로 이름(기기마다 다른 자리) 앞까지만 같아야 한다.
REPORT_NOTE_SHARED_PREFIX = "이 오류는 자동으로 접수되지 않습니다 — 같은 일이 되풀이되면 "

_TITLE_RE = re.compile(r"export const GLOBAL_ERROR_TITLE\s*=\s*\n?\s*'([^']*)'")
_NOTE_RE = re.compile(
    r"export const GLOBAL_ERROR_REPORT_NOTE\s*=\s*\n?\s*(?P<q>[`'\"])(?P<val>.*?)(?P=q)",
    re.DOTALL,
)


def read_title(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    m = _TITLE_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: GLOBAL_ERROR_TITLE 를 못 찾았다")
    return m.group(1)


def read_note(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    m = _NOTE_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: GLOBAL_ERROR_REPORT_NOTE 를 못 찾았다")
    return m.group("val")


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — globalErrorNotice.ts 가 한쪽에 없다")
        return 0

    desktop_title = read_title(DESKTOP_FILE)
    mobile_title = read_title(MOBILE_FILE)
    desktop_note = read_note(DESKTOP_FILE)
    mobile_note = read_note(MOBILE_FILE)

    print("=== 화면 밖 오류 토스트 문구 두 벌 대조 ===\n")

    bad = 0

    if desktop_title != mobile_title:
        bad += 1
        print("  ❌ GLOBAL_ERROR_TITLE 이 갈라졌다")
        print(f"       데스크톱={desktop_title!r}")
        print(f"       모바일 ={mobile_title!r}")

    if not (
        desktop_note.startswith(REPORT_NOTE_SHARED_PREFIX)
        and mobile_note.startswith(REPORT_NOTE_SHARED_PREFIX)
    ):
        bad += 1
        print("  ❌ GLOBAL_ERROR_REPORT_NOTE 의 공유 앞부분이 갈라졌다"
              f"(기대 접두사={REPORT_NOTE_SHARED_PREFIX!r})")
        print(f"       데스크톱={desktop_note!r}")
        print(f"       모바일 ={mobile_note!r}")

    if bad == 0:
        print("  ✅ 두 벌이 같다 (GLOBAL_ERROR_TITLE 완전일치 ·"
              " GLOBAL_ERROR_REPORT_NOTE 공유 앞부분 일치, 게시판 경로 이름은 설계상 예외)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
