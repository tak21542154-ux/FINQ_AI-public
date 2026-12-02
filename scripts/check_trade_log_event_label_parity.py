#!/usr/bin/env python
"""매매일지 이벤트·경로 이름표(`tradeLogView.ts`)가 데스크톱·모바일 두 벌인데
대조가 0곳이다(lane:dev 2026-10-26 — Q-070~Q-101 과 같은 "사본" 계열을
더 훑다가 찾았다).

★왜 FAIL 인가 — 두 파일이 스스로 "같은 표다" 고 선언했다★
  · 폰 머리말(`tradeEventLabel` 위): "★PC 와 같은 표를 쓴다(지어내지 않는다)★
    이름표는 PC `alpha-desktop/src/lib/tradeLogView.ts` 가 실측으로 못박아
    둔 것을 그대로 옮겼다 … 두 앱이 같은 사건을 다른 말로 부르면 고객이
    PC 와 폰을 오갈 때 같은 줄을 다른 것으로 읽는다."
  · 폰 머리말(`tradeSourceLabelOrNull` 위): "★새 어휘를 0글자 지었다 — PC 와
    같은 이름·같은 표★ 이 함수는 데스크톱 `src/lib/tradeLogView.ts` 의
    `tradeSourceLabelOrNull` 과 **글자까지 같은 열 벌**이다 … 두 기기가 한
    말을 한다."
(§178 — 추측 아님, 두 파일 소스 직접 확인). 어느 기존 check_*.py 에도 걸려
있지 않았다(scripts/ 전체 grep 으로 직접 확인 — `check_qty_text_parity.py`
PAIRS·`check_instance_*` 류 모두 이 파일을 다루지 않는다).

대조 대상 둘:
  · `tradeEventLabel(ev)` — switch 14 case + default. 매매일지 [구분] 칼럼에
    매번 찍히는 이름표(진입·청산·체결·거절 등).
  · `tradeSourceLabelOrNull(src)` — switch 10 case + default. 그 줄을
    "누가 냈는가"(수동 주문/예약매매/물타기 등) — 실자금 경로를 가리키는 말.

갈라지면 무엇이 깨지는가: 같은 계좌의 매매일지를 PC 로 열면 「거절」, 폰으로
열면 다른 말이 뜨는 식으로 고객이 같은 줄을 다른 사건으로 읽는다 — 거절·
실패 같은 손해 갈래에서 특히 위험하다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).
`tradeEventCls`/`tradeEventTone`(색·강조 갈래, 반환형이 서로 다르다)와
`default` 뒤의 다른 함수들(필터 표·빈 상태 문구 등)은 이 스크립트 범위
밖이다 — 다음 회차 후보로 남긴다.

실행: python scripts/check_trade_log_event_label_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "tradeLogView.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "tradeLogView.ts"

FUNCTIONS = ["tradeEventLabel", "tradeSourceLabelOrNull"]

CASE_RE = re.compile(
    r"case\s+(['\"])((?:\\.|(?!\1).)*)\1\s*:\s*return\s+(['\"])((?:\\.|(?!\3).)*)\3"
)
DEFAULT_RE = re.compile(r"default\s*:\s*return\s+([^;\n]+)")


def strip_comments(text: str) -> str:
    """`/* ... */` 블록 주석과 `//` 줄 주석을 지운다(문자열 안에 `//`가 없는
    이 두 파일에만 쓰는 단순 규칙 — 범용 파서가 아니다)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    out = []
    for line in text.splitlines():
        idx = line.find("//")
        out.append(line[:idx] if idx != -1 else line)
    return "\n".join(out)


def extract_function_body(text: str, name: str) -> str:
    """`function NAME(` 뒤 첫 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이 추적)."""
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    brace_start = text.index("{", m.end())
    depth = 0
    i = brace_start
    while i < len(text):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[brace_start : i + 1]
        i += 1
    raise RuntimeError(f"함수 {name} 의 짝 맞는 중괄호를 못 찾았다")


def normalize_default(value: str) -> str:
    value = value.strip().rstrip(";").strip()
    value = value.replace("'", '"').replace("`", '"')
    return re.sub(r"\s+", " ", value)


def read_switch(path: Path, func_name: str) -> tuple[list[tuple[str, str]], str]:
    text = strip_comments(path.read_text(encoding="utf-8"))
    body = extract_function_body(text, func_name)
    cases = [(key, val) for _, key, _, val in CASE_RE.findall(body)]
    m = DEFAULT_RE.search(body)
    default = normalize_default(m.group(1)) if m else "<없음>"
    return cases, default


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — tradeLogView.ts 가 한쪽에 없다")
        return 0

    print("=== 매매일지 이벤트·경로 이름표 두 벌 대조 ===\n")

    bad = 0
    for func_name in FUNCTIONS:
        try:
            d_cases, d_default = read_switch(DESKTOP_FILE, func_name)
            m_cases, m_default = read_switch(MOBILE_FILE, func_name)
        except RuntimeError as exc:
            print(f"  ❌ {func_name}: {exc}")
            bad += 1
            continue

        d_map = dict(d_cases)
        m_map = dict(m_cases)
        print(f"-- {func_name} (데스크톱 {len(d_cases)}건 / 모바일 {len(m_cases)}건) --")

        if len(d_map) != len(d_cases) or len(m_map) != len(m_cases):
            print(f"  ❌ {func_name}: 같은 case 가 중복으로 찍혀 있다")
            bad += 1

        keys = sorted(set(d_map) | set(m_map))
        for key in keys:
            d_val = d_map.get(key)
            m_val = m_map.get(key)
            if d_val is None:
                print(f"  ❌ case '{key}' 가 데스크톱에만 없다(모바일={m_val!r})")
                bad += 1
            elif m_val is None:
                print(f"  ❌ case '{key}' 가 모바일에만 없다(데스크톱={d_val!r})")
                bad += 1
            elif d_val != m_val:
                print(f"  ❌ case '{key}' 이름표가 갈라졌다 — 데스크톱={d_val!r} / 모바일={m_val!r}")
                bad += 1

        if d_default != m_default:
            print(f"  ❌ default 가 갈라졌다 — 데스크톱={d_default!r} / 모바일={m_default!r}")
            bad += 1

        print()

    if bad == 0:
        print("  ✅ 두 벌 전부 일치")
        return 0
    print(f"=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
