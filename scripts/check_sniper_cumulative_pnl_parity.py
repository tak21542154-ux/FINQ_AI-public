#!/usr/bin/env python
"""SNIPER 「누적 PnL」 칸(`sniperCumulativePnl.ts`)이 데스크톱·모바일 양쪽 머리말에서
스스로 "PC 와 같은 한 벌이다"(폰) / "폰과 같은 한 벌이다"(PC) 라고 선언하는데
대조 스크립트가 0곳이다(lane:dev 2026-10-27, lane:dev READY 0건 재확인 후 직접발굴 —
기존 66개 체크와 겹치지 않는 자리, 레인0 직전 회차가 이미 alpha-backend 쪽을 전수
확인해 못 찾았다고 기록한 바로 다음 자리).

★왜 FAIL 인가 — 두 파일 모두 스스로 "같은 규칙" 이라고 선언했다★
  데스크톱: "폰(`alpha-mobile/src/lib/sniperCumulativePnl.ts`)과 **같은 한 벌**이다."
  모바일  : "판정은 PC(`alpha-desktop/src/lib/sniperCumulativePnl.ts`)와 **같은 한 벌**이다."
  실측 결과 세 개의 export 함수(`sniperCumulativePnl`·`sniperCumulativePnlSub`·
  `sniperCumulativePnlTile`) 본문은 현재 바이트까지 같다(주석만 다름) — 하지만
  두 앱은 서로의 src 를 import 하지 않는 사본이라(RN·Electron 구조상 공유 불가),
  한쪽만 고치면 같은 SNIPER 계좌를 PC 에서는 실제 누적 손익으로, 폰에서는
  "이번 가동"(또는 반대)으로 보여주는 사고가 날 수 있다 — 실자금 손익 표기다.

대조 대상 — 세 함수를 실제로 호출해 반환값이 같은지(소스를 뽑아 node 로 직접
실행 — 재구현해 비교하면 추출 오류를 놓친다):
  ① `sniperCumulativePnl(recorded, recordedMeasured, sessionTotal)` — 출처 판정.
  ② `sniperCumulativePnlSub(pnl, quote)` — 밑줄 문구.
  ③ `sniperCumulativePnlTile(pnl, quote)` — 값·밑줄·색 전체.

실행: python scripts/check_sniper_cumulative_pnl_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "sniperCumulativePnl.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "sniperCumulativePnl.ts"

FUNCS = ["finite", "sniperCumulativePnl", "sniperCumulativePnlSub", "sniperCumulativePnlTile"]

# (표시용 라벨, node 에 넘길 인자 JS 식 3개 — pnl 호출용) / sub·tile 은 pnl 객체를 직접 구성
PNL_CASES = [
    ("recorded 유효", "123.45", "true", "999"),
    ("recorded 무효→session 폴백", "null", "true", "50"),
    ("recordedMeasured=false→session", "123.45", "false", "50"),
    ("recorded=0(유효)", "0", "true", "999"),
    ("전부 못 잼→null", "null", "false", "undefined"),
    ("sessionTotal 도 숫자 아님", "'NaN문자열'", "false", "'abc'"),
]

SUB_TILE_CASES = [
    ("session+quote", "{ value: 10.5, source: 'session' }", "'USD'"),
    ("session+quote없음", "{ value: 10.5, source: 'session' }", "null"),
    ("recorded+quote", "{ value: -5, source: 'recorded' }", "'USD'"),
    ("recorded+quote없음", "{ value: -5, source: 'recorded' }", "null"),
    ("quote공백만", "{ value: 0, source: 'recorded' }", "'   '"),
    ("pnl=null(타일만)", "null", "null"),
]


def extract_function_source(text: str, name: str) -> str:
    """`function NAME(...)` 또는 `export function NAME(...)` 전체를 타입 표기 없이 뽑는다."""
    m = re.search(r"(?:export\s+)?function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    paren_start = text.index("(", m.start())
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

    sig = text[m.start() : paren_end + 1]
    # 타입 표기(`v: unknown`, `: number | null` 등) 제거 — 매개변수명만 남긴다.
    sig = re.sub(r"export\s+function\s+", "function ", sig)
    sig = re.sub(r"(\w+)\s*:\s*[^,()]+(?=[,)])", r"\1", sig)
    return f"{sig} {body}"


def run_node_cases(text: str) -> dict:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")

    func_defs = "\n".join(extract_function_source(text, name) for name in FUNCS)

    pnl_cases_js = ",\n".join(
        f"  [{recorded}, {measured}, {session}, {label!r}]"
        for label, recorded, measured, session in PNL_CASES
    )
    sub_tile_cases_js = ",\n".join(
        f"  [{pnl}, {quote}, {label!r}]" for label, pnl, quote in SUB_TILE_CASES
    )

    script = f"""
{func_defs}

const out = {{ pnl: {{}}, sub: {{}}, tile: {{}} }};

const pnlCases = [
{pnl_cases_js}
];
for (const [recorded, measured, session, label] of pnlCases) {{
  out.pnl[label] = sniperCumulativePnl(recorded, measured, session);
}}

const subTileCases = [
{sub_tile_cases_js}
];
for (const [pnl, quote, label] of subTileCases) {{
  out.tile[label] = sniperCumulativePnlTile(pnl, quote);
  if (pnl) out.sub[label] = sniperCumulativePnlSub(pnl, quote);
}}

console.log(JSON.stringify(out));
"""
    proc = subprocess.run(
        [node, "-e", script], capture_output=True, text=True, encoding="utf-8"
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}\n--- script ---\n{script}")
    return json.loads(proc.stdout)


def _compare(bad: int, section: str, desktop: dict, mobile: dict) -> int:
    print(f"\n-- {section} --")
    for label in desktop:
        d = desktop.get(label)
        m = mobile.get(label)
        if d == m:
            print(f"  OK {label}: 일치 ({json.dumps(d, ensure_ascii=False)})")
        else:
            bad += 1
            print(f"  FAIL {label}: 갈라졌다")
            print(f"       데스크톱={json.dumps(d, ensure_ascii=False)}")
            print(f"       모바일 ={json.dumps(m, ensure_ascii=False)}")
    return bad


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — sniperCumulativePnl.ts 가 한쪽에 없다")
        return 0

    if not shutil.which("node"):
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    print("=== SNIPER 누적 PnL(sniperCumulativePnl) 두 벌 대조 ===")

    bad = 0
    try:
        desktop_out = run_node_cases(desktop_text)
        mobile_out = run_node_cases(mobile_text)
    except RuntimeError as exc:
        print(f"  FAIL 함수 실행 중 오류: {exc}")
        return 1

    bad = _compare(bad, "sniperCumulativePnl(recorded, recordedMeasured, sessionTotal)", desktop_out["pnl"], mobile_out["pnl"])
    bad = _compare(bad, "sniperCumulativePnlSub(pnl, quote)", desktop_out["sub"], mobile_out["sub"])
    bad = _compare(bad, "sniperCumulativePnlTile(pnl, quote)", desktop_out["tile"], mobile_out["tile"])

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
