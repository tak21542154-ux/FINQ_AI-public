#!/usr/bin/env python
"""aiModeHalt(「AI 모드」 정지 판정) 세 벌 — 데스크톱·모바일·백엔드 — 대조 스크립트
부재 (lane:dev 2026-10-26, Q-128 · 레인0 직접발굴).

★왜 FAIL 인가 — 모바일 머리말이 스스로 "PC 와 같은 두 말이다" 라고 선언했다★
  모바일 `aiModeHalt.ts:38`: "고객이 고를 수 있는 값 — ★PC 와 같은 두 말이다★
  (`EnvSettingsModal.tsx` 「포착/정지」)." 그리고 백엔드 `settings.py:34` 가
  같은 칸의 기본값을 `aiMode: Optional[str] = "정지"` 로 들고 있다(§178 — 추측
  아님, 세 파일 직접 확인). 그런데 이 세 벌을 대조하는 스크립트가 0곳이었다
  (`grep -rl aiModeHalt scripts/` 0건).

대조 대상 — Q-128 수용기준 그대로:
  ① 데스크톱 `HALT_VALUE` ↔ 모바일 `AI_MODE_HALT` ↔ 백엔드 `settings.py` 의
     `aiMode` 기본값 "정지" — 문자열 그대로 완전일치(공백·번역 변형 없이).
  ② 두 플랫폼의 `aiModeHalt()` 함수를 실제로 호출해, 트리거 값이 정확히
     '정지' 한 글자일 때만 `halted:true` 이고 그 외(빈칸·undefined·null·
     '중지'·모르는 값·앞뒤 공백)는 전부 `RUNNING` 인지 함수 동작으로 확인.
     (소스 텍스트를 뽑아 node 로 직접 실행 — 재구현해 비교하면 추출 오류를
     놓친다.)

두 TS 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_ai_mode_halt_parity.py
종료코드 0 = 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "aiModeHalt.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "aiModeHalt.ts"
BACKEND_FILE = ROOT / "alpha-backend" / "app" / "api" / "routes" / "settings.py"

# node 에 넘길 트리거 값 — ('표시용 라벨', 실제 raw, halted 기대값)
TEST_CASES = [
    ("'정지'", "정지", True),
    ("' 정지 '(앞뒤 공백)", " 정지 ", True),
    ("빈칸", "", False),
    ("undefined", None, False),  # JS 쪽에서 undefined 로 변환
    ("null", "__NULL__", False),  # JS 쪽에서 null 로 변환
    ("'중지'(폰 옛 기본값)", "중지", False),
    ("'포착'(정상 작동값)", "포착", False),
    ("모르는 값", "unknown", False),
]


def extract_const(text: str, name: str) -> str:
    """`(export )?const NAME(: Type)? = <식>;?` 의 RHS 식 그대로(타입 표기 제외).

    데스크톱은 세미콜론을 안 쓰고 모바일은 쓴다 — 둘 다 받게 줄 끝(`$`)까지 매치.
    """
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*(?::[^=]+)?=\s*(.+?);?\s*$",
        text,
        re.M,
    )
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    return m.group(1).strip()


def extract_string_literal_const(text: str, name: str) -> str:
    rhs = extract_const(text, name)
    m = re.fullmatch(r"['\"](.*)['\"]", rhs)
    if not m:
        raise RuntimeError(f"const {name} 가 문자열 리터럴이 아니다: {rhs!r}")
    return m.group(1)


def extract_function_source(text: str, name: str) -> str:
    """`export function NAME(...)` 전체(시그니처+본문)를 타입 표기 없이 뽑는다."""
    m = re.search(r"export function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    paren_start = m.end() - 1
    depth = 0
    i = paren_start
    while i < len(text):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                paren_end = i
                break
        i += 1
    else:
        raise RuntimeError(f"함수 {name} 의 괄호 짝을 못 찾았다")

    brace_start = text.index("{", paren_end)
    depth = 0
    i = brace_start
    while i < len(text):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                body = text[brace_start : i + 1]
                break
        i += 1
    else:
        raise RuntimeError(f"함수 {name} 의 중괄호 짝을 못 찾았다")

    return f"function {name}(raw) {body}"


def read_backend_default(text: str) -> str:
    m = re.search(r'aiMode:\s*Optional\[str\]\s*=\s*"([^"]*)"', text)
    if not m:
        raise RuntimeError("백엔드 settings.py 에서 aiMode 기본값을 못 찾았다")
    return m.group(1)


def run_node_cases(const_line: str, func_source: str) -> dict:
    """`{ raw_json: halted_bool }` — raw 는 TEST_CASES 의 node 리터럴 표기."""
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")

    cases_js = ",\n".join(
        f"  [{_node_raw_literal(raw)}, {label!r}]" for label, raw, _expected in TEST_CASES
    )
    script = f"""
{const_line}
{func_source}
const cases = [
{cases_js}
];
const out = {{}};
for (const [raw, label] of cases) {{
  out[label] = aiModeHalt(raw).halted;
}}
console.log(JSON.stringify(out));
"""
    proc = subprocess.run(
        [node, "-e", script], capture_output=True, text=True, encoding="utf-8"
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return json.loads(proc.stdout)


def _node_raw_literal(raw: str | None) -> str:
    if raw is None:
        return "undefined"
    if raw == "__NULL__":
        return "null"
    return json.dumps(raw)


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists() or not BACKEND_FILE.exists():
        print("건너뜀 — aiModeHalt.ts/settings.py 가 한쪽에 없다")
        return 0

    node = shutil.which("node")
    if not node:
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")
    backend_text = BACKEND_FILE.read_text(encoding="utf-8")

    bad = 0
    print("=== aiModeHalt(「AI 모드」 정지 판정) 세 벌 대조 ===\n")

    # ① 리터럴 "정지" 세 벌 완전일치
    desktop_halt = extract_string_literal_const(desktop_text, "HALT_VALUE")
    mobile_halt = extract_string_literal_const(mobile_text, "AI_MODE_HALT")
    backend_halt = read_backend_default(backend_text)

    if desktop_halt == mobile_halt == backend_halt:
        print(f"  ✅ 정지 트리거 값 세 벌 일치: {desktop_halt!r}")
    else:
        bad += 1
        print("  ❌ 정지 트리거 값이 갈라졌다")
        print(f"       데스크톱 HALT_VALUE={desktop_halt!r}")
        print(f"       모바일  AI_MODE_HALT={mobile_halt!r}")
        print(f"       백엔드  settings.py aiMode 기본값={backend_halt!r}")

    # 참고: 모바일 AI_MODE_RUN 이 HALT 값과 같은 문자열로 겹치면 토글 자체가 고장난다
    mobile_run = extract_string_literal_const(mobile_text, "AI_MODE_RUN")
    if mobile_run == mobile_halt:
        bad += 1
        print(f"  ❌ 모바일 AI_MODE_RUN·AI_MODE_HALT 가 같은 값이다: {mobile_run!r}")
    else:
        print(f"  ✅ 모바일 AI_MODE_RUN({mobile_run!r}) ≠ AI_MODE_HALT({mobile_halt!r})")

    # ② 함수 실제 동작 — 데스크톱·모바일 각각 node 로 호출해 halted 여부 확인
    desktop_running = extract_const(desktop_text, "RUNNING")
    mobile_running = extract_const(mobile_text, "RUNNING")
    desktop_const = (
        f"const HALT_VALUE = {json.dumps(desktop_halt)};\n"
        f"const RUNNING = {desktop_running};"
    )
    mobile_const = (
        f"const AI_MODE_HALT = {json.dumps(mobile_halt)};\n"
        f"const RUNNING = {mobile_running};"
    )

    try:
        desktop_func = extract_function_source(desktop_text, "aiModeHalt")
        mobile_func = extract_function_source(mobile_text, "aiModeHalt")
        desktop_results = run_node_cases(desktop_const, desktop_func)
        mobile_results = run_node_cases(mobile_const, mobile_func)
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        desktop_results = mobile_results = None

    if desktop_results is not None and mobile_results is not None:
        for label, _raw, expected in TEST_CASES:
            d_halted = desktop_results.get(label)
            m_halted = mobile_results.get(label)
            if d_halted == expected and m_halted == expected:
                print(f"  ✅ {label}: halted={expected} (데스크톱·모바일 동일)")
            else:
                bad += 1
                print(
                    f"  ❌ {label}: 기대 halted={expected} — "
                    f"데스크톱={d_halted} / 모바일={m_halted}"
                )

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 세 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
