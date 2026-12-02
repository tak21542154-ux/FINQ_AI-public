#!/usr/bin/env python
"""실시간 WS 재연결 시 토큰을 재발급할지 판정하는 `shouldReauthWs`
(`wsReauth.ts`)가 데스크톱·모바일 양쪽에서 로직까지 같은 한 벌인데 대조가
0곳이다 (lane:dev 2026-10-26 — Q-082~Q-093 과 같은 "사본" 계열을 더 훑다가
찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "로직이 같다" 고 선언했다★
모바일 머리말: "★새 판정을 짓지 않았다★ 갈래도 규칙도 PC 의 한 벌과 글자까지
같다. 폰이 제 사본을 따로 정하면 두 앱의 답이 갈린다(이 제품이 여러 번
겪은 «판정이 두 벌» 부류)." (§178 — 추측 아님, 두 파일 소스 직접 확인).
이 파일은 어느 기존 스크립트에도 걸려 있지 않았다(소스 전체 grep 으로 직접
확인).

머리말 주석은 기기마다 다른 말(PC/폰·배터리/저사양 등 비유)을 써도 되지만,
**타입(`WsAuthState`)·인터페이스(`WsConnectedMsg`)·판정 함수
(`shouldReauthWs`) 의 코드 자체는 두 벌이 글자까지 같다고 선언**했으므로,
주석을 걷어낸 코드만 비교한다(주석 차이는 의도된 것 — 오탐 금지).

갈라지면 무엇이 깨지는가: 한쪽 기기만 `token_rejected` 를 놓치거나 재시도
조건이 달라지면, 그 기기에서만 재연결 뒤 **영영 익명 연결**로 남아 체결·
댓글 알림이 조용히 끊긴다.

  · `alpha-desktop/src/lib/wsReauth.ts`   WsAuthState · WsConnectedMsg · shouldReauthWs
  · `alpha-mobile/src/lib/wsReauth.ts`    WsAuthState · WsConnectedMsg · shouldReauthWs

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 고치면 나머지가 조용히 옛 로직으로 남는다.

실행: python scripts/check_ws_reauth_parity.py
종료코드 0 = 코드가 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import difflib
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "wsReauth.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "wsReauth.ts"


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
        print("건너뜀 — wsReauth.ts 가 한쪽에 없다")
        return 0

    desktop = code_lines(DESKTOP_FILE)
    mobile = code_lines(MOBILE_FILE)

    print("=== WS 재발급 판정(shouldReauthWs) 코드 두 벌 대조(주석 제외) ===\n")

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
