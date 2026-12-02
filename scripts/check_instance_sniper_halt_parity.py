#!/usr/bin/env python
"""계좌를 멈출 때(정지/일시정지) 코인 봇(WILD_SNIPER)에게 무슨 일이 있었는지를
고객 말로 옮기는 `instanceSniperHalt.ts`가 데스크톱·모바일 양쪽 머리말에서
스스로 "문구가 같다"고 선언하는데 대조가 0곳이다 (lane:dev 2026-10-26 —
Q-082~Q-095 와 같은 "사본" 계열을 더 훑다가 찾았다. §178 — 추측 아님, 소스
직접 확인).

★왜 FAIL 인가 — 두 파일 모두 스스로 "문구가 같다" 고 선언했다★
  · 데스크톱 머리말(15행): "★폰과 같은 말 한 벌이다★ … 문구가 같다."
  · 모바일 머리말(15행):   "★PC 와 같은 말 한 벌이다★ … 문구가 같다."
  대조 대상은 `SNIPER_STILL_RUNNING_LEAD`(아직 도는 갈래에서 반드시 앞세우는
  문장)와 `sniperText`·`positionsText`·`whyText` 세 함수가 고르는 문장
  전체다 — 이 문구들은 ⑴ 실자금 포지션이 거래소에 그대로 남아 있는지
  ⑵ 다시 [시작] 해도 봇은 안 켜진다는 것을 고객에게 말하는 §178 성격의
  자리다. 한쪽만 갈리면 같은 사고를 PC 로 보는 고객과 폰으로 보는 고객이
  다른 말을 듣는다.

  `SNIPER_SCREEN_NAME` 은 **대조 대상에서 뺀다** — 두 파일 모두 "«같은 말»이
  아니라 «각 기기에 실재하는 이름»" 이라고 스스로 밝혀 둔 자리다(PC는
  「SNIPER 시그널」 탭의 패널, 폰은 「시스템」 탭의 화면 — 실제 탭 구조가
  다르다). 그 차이는 버그가 아니라 설계다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) —
한쪽만 문구를 고치면 나머지가 조용히 옛 글자로 남는다. 주석·세미콜론·따옴표
스타일은 두 프로젝트가 원래 다르게 쓰므로(데스크톱은 세미콜론 없음) 비교
전에 걷어낸다 — 스타일 차이를 갈라짐으로 오판하지 않는다.

실행: python scripts/check_instance_sniper_halt_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceSniperHalt.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "instanceSniperHalt.ts"

CONST_FIELDS = ("SNIPER_STILL_RUNNING_LEAD",)
FUNCS = ("positionsText", "whyText", "sniperText")


def _const_re(name: str) -> re.Pattern[str]:
    return re.compile(
        r"export const " + re.escape(name) + r"\s*=\s*\n?\s*'([^']*)'"
    )


def read_consts(text: str, path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for name in CONST_FIELDS:
        m = _const_re(name).search(text)
        if not m:
            raise RuntimeError(f"{path}: {name} 를 못 찾았다")
        out[name] = m.group(1)
    return out


def extract_func(text: str, name: str, path: Path) -> str:
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\([^)]*\)[^{]*\{", text)
    if not m:
        raise RuntimeError(f"{path}: {name}() 함수를 못 찾았다")
    start = m.end() - 1  # '{' 위치
    depth = 0
    end = start
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                end = i
                break
    return text[start : end + 1]


def normalize(body: str) -> str:
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.S)  # 블록 주석
    body = re.sub(r"//.*", "", body)  # 줄 주석
    body = body.replace(";", "")  # 세미콜론 스타일 차이
    body = re.sub(r"\s+", " ", body).strip()
    return body


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — instanceSniperHalt.ts 가 한쪽에 없다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    desktop_consts = read_consts(desktop_text, DESKTOP_FILE)
    mobile_consts = read_consts(mobile_text, MOBILE_FILE)

    print("=== 계좌 정지시 코인 봇 안내 문구 두 벌 대조 (SNIPER_SCREEN_NAME 제외) ===\n")

    bad = 0
    for name in CONST_FIELDS:
        a, b = desktop_consts[name], mobile_consts[name]
        if a != b:
            bad += 1
            print(f"  ❌ {name} 가 갈라졌다")
            print(f"       데스크톱={a!r}")
            print(f"       모바일 ={b!r}")

    for fn in FUNCS:
        a = normalize(extract_func(desktop_text, fn, DESKTOP_FILE))
        b = normalize(extract_func(mobile_text, fn, MOBILE_FILE))
        if a != b:
            bad += 1
            print(f"  ❌ {fn}() 가 갈라졌다")
            print(f"       데스크톱={a!r}")
            print(f"       모바일 ={b!r}")

    if bad == 0:
        print(
            "  ✅ 두 벌이 같다 ("
            + ", ".join(CONST_FIELDS)
            + ", "
            + ", ".join(f"{f}()" for f in FUNCS)
            + ")"
        )
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
