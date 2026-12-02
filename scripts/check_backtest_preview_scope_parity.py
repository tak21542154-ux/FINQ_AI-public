#!/usr/bin/env python
"""과거 성과 미리보기 가능 자산군 판정(`backtestPreviewScope.ts`)이 데스크톱·모바일
머리말에서 스스로 "PC 와 같은 사실, 같은 문구" · "PC 문구와 한 글자도 다르면 안 된다"고
선언하는데 대조 스크립트가 0곳이다(lane:dev 2026-10-27, 레인0 직접발굴 — Q-139 가
"다음 회차로 넘김" 후보로 남긴 세 파일 중 하나).

★왜 FAIL 인가 — 두 파일 모두 스스로 "같은 판단" 이라고 선언했다★
  데스크톱 머리말: "폰 사본은 alpha-mobile/src/lib/backtestPreviewScope.ts — 문구가 같아야 한다."
  모바일   머리말: "★PC 와 같은 사실, 같은 문구다★ ... ★PC 문구와 한 글자도 다르면 안 된다★"
  그런데 `check_all.py` 기존 69개 체크 어디에도 `backtestPreviewAvailable`·
  `backtestPreviewBlockNote`·`BACKTEST_UNSUPPORTED_ASSET_CLASSES` 를 보는 자리가 없다
  (grep 으로 확인).

대조 대상 — 두 TS 파일이 서로 import 하지 않는(RN·Electron 은 서로의 src 를 못 읽는다)
사본이라, 한쪽만 고치면 "국내 선물·옵션은 미리보기가 안 됩니다" 안내를 PC 고객은
보고 폰 고객은 못 보는(또는 반대) 사고가 날 수 있다:
  ① `BACKTEST_UNSUPPORTED_ASSET_CLASSES` 집합(일봉 소스가 없어 미리보기를 못 내는
     자산군 목록).
  ② `ASSET_CLASS_LABEL` 이름표(목록에 없는 코드는 그대로 돌려주는 것까지 같아야 한다).
  ③ `backtestPreviewAvailable()` · `backtestPreviewBlockNote()` 두 함수를 실제로
     호출해 7가지 입력(undefined·빈문자열·stock·crypto·kr_futures·kr_options·모르는값)
     에서 반환값이 같은지(소스를 뽑아 node 로 직접 실행 — 재구현해 비교하면 추출
     오류를 놓친다). `backtestPreviewBlockNote` 는 `isLiveOrderBlockedAssetClass`
     (이미 `check_live_order_blocked_notice_parity.py` 가 따로 대조하는 함수)에
     의존하므로, 각 플랫폼 **자신의** `liveOrderBlockedNotice.ts` 사본에서 그대로
     뽑아 와 실제 런타임과 같은 조합으로 실행한다.

실행: python scripts/check_backtest_preview_scope_parity.py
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

DESKTOP_SCOPE = ROOT / "alpha-desktop" / "src" / "lib" / "backtestPreviewScope.ts"
MOBILE_SCOPE = ROOT / "alpha-mobile" / "src" / "lib" / "backtestPreviewScope.ts"
DESKTOP_BLOCKED = ROOT / "alpha-desktop" / "src" / "lib" / "liveOrderBlockedNotice.ts"
MOBILE_BLOCKED = ROOT / "alpha-mobile" / "src" / "lib" / "liveOrderBlockedNotice.ts"

TEST_CASES = [
    ("undefined", "undefined"),
    ("빈문자열", "''"),
    ("주식(stock)", "'stock'"),
    ("코인(crypto)", "'crypto'"),
    ("국내선물(kr_futures)", "'kr_futures'"),
    ("국내옵션(kr_options)", "'kr_options'"),
    ("모르는값", "'weird_class'"),
]


def strip_ts_casts(src: str) -> str:
    """`as Type` · `as readonly Type[]` 캐스트를 지운다(node 는 TS 구문을 모른다)."""
    return re.sub(r"\s+as\s+(?:readonly\s+)?[A-Za-z_][A-Za-z0-9_]*(?:<[^>]*>)?(?:\[\])?", "", src)


def extract_const(text: str, name: str) -> str:
    """`(export )?const NAME = <식>` — 끝은 다음 줄바꿈+빈줄/export/파일끝으로 본다."""
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*(?::[^=]+)?=\s*(.+?);?\s*(?:\n\n|\nexport|\Z)",
        text,
        re.S,
    )
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    rhs = m.group(1).strip()
    if rhs.endswith(";"):
        rhs = rhs[:-1].strip()
    return strip_ts_casts(rhs)


def extract_function_source(text: str, name: str) -> str:
    """`(export )?function NAME(...)` 전체(실제 파라미터 이름 + 본문)를 타입 표기 없이 뽑는다."""
    m = re.search(r"(?:export\s+)?function\s+" + re.escape(name) + r"\s*\(", text)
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

    params_text = text[paren_start + 1 : paren_end]
    params = []
    depth = 0
    current = ""
    for ch in params_text:
        if ch in "([{<":
            depth += 1
        elif ch in ")]}>":
            depth -= 1
        if ch == "," and depth == 0:
            params.append(current)
            current = ""
        else:
            current += ch
    if current.strip():
        params.append(current)
    param_names = ", ".join(
        p.strip().split(":")[0].strip().rstrip("?").strip() for p in params if p.strip()
    )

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

    return f"function {name}({param_names}) {strip_ts_casts(body)}"


def build_prelude(scope_text: str, blocked_text: str) -> str:
    """이 플랫폼 소스에서 뽑은 의존 조각들을 실제 호출 순서대로 이어 붙인다."""
    live_order_blocked_set = extract_const(blocked_text, "LIVE_ORDER_BLOCKED")
    norm_fn = extract_function_source(blocked_text, "norm")  # export 없는 내부 헬퍼
    is_blocked_fn = extract_function_source(blocked_text, "isLiveOrderBlockedAssetClass")

    unsupported = extract_const(scope_text, "BACKTEST_UNSUPPORTED_ASSET_CLASSES")
    label_map = extract_const(scope_text, "ASSET_CLASS_LABEL")
    available_fn = extract_function_source(scope_text, "backtestPreviewAvailable")
    block_note_fn = extract_function_source(scope_text, "backtestPreviewBlockNote")

    return "\n".join(
        [
            f"const LIVE_ORDER_BLOCKED = {live_order_blocked_set};",
            norm_fn,
            is_blocked_fn,
            f"const BACKTEST_UNSUPPORTED_ASSET_CLASSES = {unsupported};",
            f"const ASSET_CLASS_LABEL = {label_map};",
            available_fn,
            block_note_fn,
        ]
    )


def run_node_cases(scope_text: str, blocked_text: str) -> dict:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")

    prelude = build_prelude(scope_text, blocked_text)
    cases_js = ",\n".join(f"  [{raw}, {label!r}]" for label, raw in TEST_CASES)
    script = f"""
{prelude}
const cases = [
{cases_js}
];
const out = {{
  __unsupported__: BACKTEST_UNSUPPORTED_ASSET_CLASSES,
  __label__: ASSET_CLASS_LABEL,
}};
for (const [assetClass, label] of cases) {{
  out[label] = {{
    available: backtestPreviewAvailable(assetClass),
    note: backtestPreviewBlockNote(assetClass),
  }};
}}
console.log(JSON.stringify(out));
"""
    proc = subprocess.run(
        [node, "-e", script], capture_output=True, text=True, encoding="utf-8"
    )
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}\n--- script ---\n{script}")
    return json.loads(proc.stdout)


def main() -> int:
    for f in (DESKTOP_SCOPE, MOBILE_SCOPE, DESKTOP_BLOCKED, MOBILE_BLOCKED):
        if not f.exists():
            print(f"건너뜀 — {f.relative_to(ROOT)} 가 없다")
            return 0

    node = shutil.which("node")
    if not node:
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_scope = DESKTOP_SCOPE.read_text(encoding="utf-8")
    mobile_scope = MOBILE_SCOPE.read_text(encoding="utf-8")
    desktop_blocked = DESKTOP_BLOCKED.read_text(encoding="utf-8")
    mobile_blocked = MOBILE_BLOCKED.read_text(encoding="utf-8")

    bad = 0
    print("=== 과거 성과 미리보기 가능 자산군(backtestPreviewScope) 두 벌 대조 ===\n")

    # node 가 두 플랫폼 소스를 각자 실제로 실행한 결과 — JS 리터럴(홑따옴표·따옴표 없는
    # 키) 파싱을 파이썬이 재구현하면 추출 오류를 놓치므로 node 의 JSON.stringify 결과만 쓴다.
    try:
        desktop_results = run_node_cases(desktop_scope, desktop_blocked)
        mobile_results = run_node_cases(mobile_scope, mobile_blocked)
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        desktop_results = mobile_results = None

    # ① BACKTEST_UNSUPPORTED_ASSET_CLASSES 집합 일치
    if desktop_results is not None and mobile_results is not None:
        d_set = set(desktop_results.pop("__unsupported__"))
        m_set = set(mobile_results.pop("__unsupported__"))
        if d_set == m_set:
            print(f"  ✅ BACKTEST_UNSUPPORTED_ASSET_CLASSES 일치 ({sorted(d_set)})")
        else:
            bad += 1
            print("  ❌ BACKTEST_UNSUPPORTED_ASSET_CLASSES 가 갈라졌다")
            print(f"       데스크톱={sorted(d_set)}")
            print(f"       모바일 ={sorted(m_set)}")

        # ② ASSET_CLASS_LABEL 이름표 일치
        d_label = desktop_results.pop("__label__")
        m_label = mobile_results.pop("__label__")
        if d_label == m_label:
            print(f"  ✅ ASSET_CLASS_LABEL 일치 ({json.dumps(d_label, ensure_ascii=False)})")
        else:
            bad += 1
            print("  ❌ ASSET_CLASS_LABEL 이 갈라졌다")
            print(f"       데스크톱={json.dumps(d_label, ensure_ascii=False)}")
            print(f"       모바일 ={json.dumps(m_label, ensure_ascii=False)}")

    # ③ 함수 실제 동작 — 7가지 입력에서 두 함수 반환값이 같은지
    if desktop_results is not None and mobile_results is not None:
        for label, _raw in TEST_CASES:
            d = desktop_results.get(label)
            m = mobile_results.get(label)
            if d == m:
                print(f"  ✅ {label}: 데스크톱·모바일 동일 ({json.dumps(d, ensure_ascii=False)})")
            else:
                bad += 1
                print(f"  ❌ {label}: 갈라졌다")
                print(f"       데스크톱={json.dumps(d, ensure_ascii=False)}")
                print(f"       모바일 ={json.dumps(m, ensure_ascii=False)}")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
