#!/usr/bin/env python
"""국내주식 호가단위(tick) 순수함수 7종 — 데스크톱·모바일 — 대조 스크립트 부재
(lane:dev 2026-10-26, Q-130 · 레인0 직접발굴).

★이미 있는 것과 새로 더하는 것★
  `check_krx_tick_table_parity.py` 가 이미 세 벌(백엔드·데스크톱·모바일)의
  `KRX_TICK_TABLE`/`KRX_TICK_ABOVE` **표 값**을 대조한다. 그런데 그 표를 쓰는
  **순수함수 7종**(`krxTickSize`·`isOnKrxTick`·`floorToKrxTick`·`ceilToKrxTick`·
  `stepKrxPrice`·`krxTickHintText`·`krxOffTickWarningText`)을 실제로 호출해
  데스크톱·모바일 결과가 같은지 대조하는 검사는 0곳이었다(`grep -rl krxTickSize
  scripts/` 는 표 대조 스크립트 1곳만 나온다 — 함수 호출 대조 아님). 표 값이
  같아도 경계 처리·소수 처리 로직이 한쪽만 고쳐지면(예: `stepKrxPrice` 의
  "먼저 floor 했다가 한 칸 더 내려가는" 과거 버그, 머리말에 적힌 전례) 겉보기
  표는 같은데 실제 안내·스텝 동작이 갈라질 수 있다.

대조 대상 — Q-130 수용기준 그대로:
  ① `KRX_TICK_TABLE`/`KRX_TICK_ABOVE`(데스크톱·모바일) 완전일치(표 자체).
  ② 순수함수 7종을 두 플랫폼 소스 그대로 node 로 실행(재구현 비교 아님)해
     대역경계 포함 대표 가격 샘플(소수 포함)에서 결과 전부 일치 확인.

두 TS 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_krx_tick_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "krxTick.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "krxTick.ts"

FUNCTIONS = [
    "krxTickSize",
    "isOnKrxTick",
    "floorToKrxTick",
    "ceilToKrxTick",
    "stepKrxPrice",
    "krxTickHintText",
    "krxPriceLabel",  # private — krxOffTickWarningText 가 호출한다
    "krxOffTickWarningText",
]

# 대역경계 + 소수 포함 대표 가격 샘플(Q-130 수용기준 그대로).
PRICE_SAMPLES = [
    1, 999, 1000, 1999, 2000, 4999, 5000, 19999, 20000,
    49999, 50000, 199999, 200000, 499999, 500000, 999999,
    1500.7,
]


def extract_const_block(text: str, name: str) -> str:
    """`(export )?const NAME(: Type)? = [ ... ][;,]?` 전체(배열 리터럴 포함)."""
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*(?::[^=]+)?=\s*\[",
        text,
    )
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    start = m.end() - 1  # 정규식이 이미 끝에서 배열 시작 '[' 를 집어먹었다
    depth = 0
    i = start
    while i < len(text):
        if text[i] == "[":
            depth += 1
        elif text[i] == "]":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
        i += 1
    raise RuntimeError(f"const {name} 의 배열 괄호 짝을 못 찾았다")


def extract_const_scalar(text: str, name: str) -> str:
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*(?::[^=]+)?=\s*(.+?);?\s*$",
        text,
        re.M,
    )
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    return m.group(1).strip()


def extract_function_source(text: str, name: str) -> str:
    """`(export )?function NAME(...)` 전체(시그니처+본문)를 타입 표기 없이 뽑는다."""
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

    sig = text[paren_start + 1 : paren_end]
    args = [a.split(":")[0].strip() for a in sig.split(",") if a.strip()]
    return f"function {name}({', '.join(args)}) {body}"


def build_module(text: str) -> str:
    table = extract_const_block(text, "KRX_TICK_TABLE")
    above = extract_const_scalar(text, "KRX_TICK_ABOVE")
    funcs = "\n".join(extract_function_source(text, f) for f in FUNCTIONS)
    return f"const KRX_TICK_TABLE = {table};\nconst KRX_TICK_ABOVE = {above};\n{funcs}"


def run_node_cases(module_src: str) -> dict:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")

    samples_js = json.dumps(PRICE_SAMPLES)
    script = f"""
{module_src}
const samples = {samples_js};
const out = {{}};
for (const p of samples) {{
  out[String(p)] = {{
    tickSize: krxTickSize(p),
    onTick: isOnKrxTick(p),
    floor: floorToKrxTick(p),
    ceil: ceilToKrxTick(p),
    stepUp: stepKrxPrice(p, 1),
    stepDown: stepKrxPrice(p, -1),
    hint: krxTickHintText(p),
    warn: krxOffTickWarningText(p),
  }};
}}
console.log(JSON.stringify(out));
"""
    proc = subprocess.run(
        [node, "-e", script], capture_output=True, text=True, encoding="utf-8"
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return json.loads(proc.stdout)


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — krxTick.ts 가 한쪽에 없다")
        return 0

    node = shutil.which("node")
    if not node:
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    bad = 0
    print("=== 국내주식 호가단위(tick) 순수함수 7종 대조 ===\n")

    # ① 표 값 완전일치 (이 파일 범위에서는 데스크톱↔모바일만 — 백엔드 3벌 대조는
    #    check_krx_tick_table_parity.py 가 이미 전담한다)
    desktop_table = extract_const_block(desktop_text, "KRX_TICK_TABLE")
    mobile_table = extract_const_block(mobile_text, "KRX_TICK_TABLE")
    desktop_above = extract_const_scalar(desktop_text, "KRX_TICK_ABOVE")
    mobile_above = extract_const_scalar(mobile_text, "KRX_TICK_ABOVE")

    def _normalize(js_array_literal: str) -> list:
        return json.loads(
            re.sub(r",\s*\]", "]", js_array_literal.replace("_", "")).replace("'", '"')
        )

    if _normalize(desktop_table) == _normalize(mobile_table) and desktop_above.replace(
        "_", ""
    ) == mobile_above.replace("_", ""):
        print("  ✅ KRX_TICK_TABLE·KRX_TICK_ABOVE 데스크톱·모바일 일치")
    else:
        bad += 1
        print("  ❌ KRX_TICK_TABLE/KRX_TICK_ABOVE 가 갈라졌다")
        print(f"       데스크톱: {desktop_table} / above={desktop_above}")
        print(f"       모바일 : {mobile_table} / above={mobile_above}")

    # ② 순수함수 7종 — 두 플랫폼 소스 그대로 node 실행 비교
    try:
        desktop_results = run_node_cases(build_module(desktop_text))
        mobile_results = run_node_cases(build_module(mobile_text))
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        desktop_results = mobile_results = None

    if desktop_results is not None and mobile_results is not None:
        for p in PRICE_SAMPLES:
            key = str(p)
            d = desktop_results.get(key)
            m = mobile_results.get(key)
            if d == m:
                print(f"  ✅ price={key}: 7종 결과 일치")
            else:
                bad += 1
                print(f"  ❌ price={key}: 갈라짐 — 데스크톱={d} / 모바일={m}")

    if bad == 0:
        print(f"\n=== 전부 일치 ({len(PRICE_SAMPLES)}개 가격 샘플 × 7종 함수) ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
