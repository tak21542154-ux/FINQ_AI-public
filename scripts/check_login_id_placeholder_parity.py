#!/usr/bin/env python
"""로그인 칸의 흐린 글씨(`LOGIN_ID_PLACEHOLDER`)가 PC·폰 두 파일 머리말에서
스스로 "글자까지 같다"고 선언하는데, 실제 값은 갈라져 있었다(lane:dev
2026-10-26 — Q-099~Q-103 과 같은 "사본" 계열 탐색 중 발견. §178, 소스 직접
확인 — 추측 아님):

  · PC `alpha-desktop/src/lib/loginIdInput.ts`    `LOGIN_ID_PLACEHOLDER = '아이디 또는 이메일 입력'`
  · 폰 `alpha-mobile/src/lib/loginIdInput.ts`      `LOGIN_ID_PLACEHOLDER = '아이디 또는 이메일'`      ← "입력" 이 빠져 있었다

폰 파일 머리말이 직접 적어 둔 약속: 「★PC 와 같은 말을 쓴다★ 값은
`alpha-desktop/src/lib/loginIdInput.ts` 와 글자까지 같다 … 폰의 「비워 두고
누른 회」 문구(`LOGIN_ID_BLANK_NOTE`)만 폰이 종전부터 쓰던 맺음을 지킨다」 —
`LOGIN_ID_BLANK_NOTE` 는 맺음만 다르다고 스스로 예외를 뺐지만 `LOGIN_ID_PLACEHOLDER`
는 예외가 아니다. 이번 회차에 폰 쪽을 PC 와 같은 글자로 고쳤다(`'아이디 또는
이메일 입력'`) — 이 스크립트는 다음에 다시 갈리는 것을 막는다.

(재설정 화면의 같은 성격 상수 `RESET_ID_PLACEHOLDER`는 이미
`alpha-mobile/src/lib/loginIdInput.test.ts` 가 PC 와 글자까지 대조하는 vitest
가 있어 여기서 다루지 않는다 — 로그인 화면 몫만 비어 있었다.)

갈라지면 무엇이 깨지는가: 같은 고객이 PC 와 폰을 번갈아 쓰는데 로그인 칸의
흐린 글씨가 "아이디 또는 이메일"과 "아이디 또는 이메일 입력"으로 갈려,
한쪽 화면만 "뭘 넣으라는 건지" 안내가 한 글자 짧아진다.

실행: python scripts/check_login_id_placeholder_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "loginIdInput.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "loginIdInput.ts"

FIELDS = ("LOGIN_ID_PLACEHOLDER",)


def _const_re(name: str) -> re.Pattern[str]:
    return re.compile(
        r"export const " + re.escape(name) + r"\s*=\s*\n?\s*'([^']*)'"
    )


def read_consts(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    out: dict[str, str] = {}
    for name in FIELDS:
        m = _const_re(name).search(text)
        if not m:
            raise RuntimeError(f"{path}: {name} 를 못 찾았다")
        out[name] = m.group(1)
    return out


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — loginIdInput.ts 가 한쪽에 없다")
        return 0

    desktop = read_consts(DESKTOP_FILE)
    mobile = read_consts(MOBILE_FILE)

    print("=== 로그인 칸 흐린 글씨(LOGIN_ID_PLACEHOLDER) 두 벌 대조 ===\n")

    bad = 0
    for name in FIELDS:
        a, b = desktop[name], mobile[name]
        if a == b:
            continue
        bad += 1
        print(f"  ❌ {name} 가 갈라졌다")
        print(f"       데스크톱={a!r}")
        print(f"       모바일 ={b!r}")

    if bad == 0:
        print(f"  ✅ 두 벌이 같다 ({', '.join(FIELDS)})")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
