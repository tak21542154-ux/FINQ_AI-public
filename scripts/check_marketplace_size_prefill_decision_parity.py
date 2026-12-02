#!/usr/bin/env python
"""전략마켓 복제가 넘긴 1회 투입금을 등록 폼에 "넣을지/안 넣을지" 판정하는
`marketplaceSizePrefill()` — PC `alpha-desktop/src/lib/marketplaceSizePrefill.ts`
↔ 폰 `alpha-mobile/src/lib/marketplaceSizePrefill.ts` — 를 대조하는 스크립트 부재
(lane:dev 2026-10-27, 레인0 직접발굴. Q-139(`f9e96f4`)가 "다음 후보"로 넘긴 3건 중
유일하게 교차검증이 없던 자리).

★왜 FAIL 인가 — 두 파일이 서로 "같은 판단"이라고 스스로 선언한다★
  · 모바일 머리말: "★데스크톱 `alpha-desktop/src/lib/marketplaceSizePrefill.ts`
    와 같은 판단이다★ 같은 전략을 PC 와 폰이 다르게 다루면 안 된다."
  · PC 머리말: "이 모듈은 **단위가 같으면 넣고, 다르면 무엇이 달라서 안 넣었는지
    말한다**"
그런데 이 함수 자체(판정 로직)를 대조하는 스크립트는 0곳이었다
(`grep -rl marketplaceSizePrefill scripts/` 0건). 기존 vitest 교차검증은 더 아래
단위인 `sizeTypeForAsset()`(모바일 테스트 33행)·`scheduledFormSizeValue()`
(모바일 테스트 271행, PC 짝은 `scheduledAssetSwitch.ts`)만 다루고
`marketplaceSizePrefill()` 자체는 PC·폰 각자 독립 테스트뿐이다.

대조 대상: **판정 자체**(값을 넣는다/안 넣는다 · 사유를 낸다/안 낸다)다. 단위
이름 문구(PC `scheduledSizeText`/`dcaSizeUnit`, 폰 `sizeUnitText` — "USD($)" 대
"USDT" 표기차)는 두 머리말이 이미 "기기마다 다른 것이 의도"로 선언해 비교
대상에서 뺀다 — 그래서 이 세 헬퍼는 중립 스텁으로 바꿔 끼운다(판정 결과인
`value`/`note` 의 **null 여부**만 본다, 글자 내용은 안 본다).

★이 검사가 부러 건너뛰는 것(§178)★ `sizeTypeForAsset`·`scheduledFormSizeValue`
(PC 짝 `strategyFormSizeValue`)는 기존 vitest가 이미 덮어 중복 배선하지 않는다 —
단, `marketplaceSizePrefill` 이 내부에서 부르는 `sizeTypeForAsset`(자산군 유도)
자체는 판정 흐름의 일부라 **실제 소스를 그대로 실행**한다(재구현 비교 아님).

실행: python scripts/check_marketplace_size_prefill_decision_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "marketplaceSizePrefill.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "marketplaceSizePrefill.ts"


def _find_matching(text: str, open_idx: int, open_ch: str, close_ch: str) -> int:
    depth = 0
    i = open_idx
    while i < len(text):
        if text[i] == open_ch:
            depth += 1
        elif text[i] == close_ch:
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise RuntimeError(f"{open_ch!r} 짝을 못 찾았다 (idx={open_idx})")


def _strip_param_types(params: str) -> str:
    """`dto: Foo | null, all: readonly string[]` → `dto, all` (콤마는 이 자리 전부 최상위)."""
    parts = [p.strip() for p in params.split(",") if p.strip()]
    out = []
    for p in parts:
        m = re.match(r"([A-Za-z_$][\w$]*)\s*:", p)
        out.append(m.group(1) if m else p)
    return ", ".join(out)


def _strip_inline_var_types(body: str) -> str:
    """`const out: string[] = []` → `const out = []` (타입에 `=`/개행이 없다고 가정)."""
    return re.sub(r"\b(const|let)\s+([A-Za-z_$][\w$]*)\s*:\s*[^=\n]+=", r"\1 \2 =", body)


def _strip_as_casts(body: str) -> str:
    """`(st as DcaSizeType)` / `(FORM_SIZE_TYPES as string[])` → 괄호 안 캐스트만 지운다."""
    return re.sub(r"\s+as\s+[A-Za-z_$][\w$]*(?:\[\])?", "", body)


def extract_function_source(text: str, name: str) -> str:
    m = re.search(r"(?:export\s+)?function\s+" + re.escape(name) + r"\s*\(", text)
    if not m:
        raise RuntimeError(f"함수 {name} 를 못 찾았다")
    paren_start = m.end() - 1
    paren_end = _find_matching(text, paren_start, "(", ")")
    params = _strip_param_types(text[paren_start + 1 : paren_end])
    brace_start = text.index("{", paren_end)
    brace_end = _find_matching(text, brace_start, "{", "}")
    body = _strip_inline_var_types(text[brace_start : brace_end + 1])
    body = _strip_as_casts(body)
    return f"function {name}({params}) {body}"


def extract_object_literal_const_source(text: str, name: str) -> str:
    """`const NAME: Type = { ... }` → `const NAME = { ... };` (타입 표기 제거, 원문 유지)."""
    m = re.search(r"const\s+" + re.escape(name) + r"\b[^=\n]*=\s*", text)
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    brace_start = m.end()
    if text[brace_start] != "{":
        raise RuntimeError(f"const {name} 가 객체 리터럴이 아니다")
    brace_end = _find_matching(text, brace_start, "{", "}")
    return f"const {name} = {text[brace_start : brace_end + 1]};"


def extract_array_const_source(text: str, name: str) -> str:
    m = re.search(r"const\s+" + re.escape(name) + r"\b[^=\n]*=\s*", text)
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    i = m.end()
    if text[i] != "[":
        raise RuntimeError(f"const {name} 가 배열 리터럴이 아니다")
    j = _find_matching(text, i, "[", "]")
    return f"const {name} = {text[i : j + 1]};"


def run_node(script: str) -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return proc.stdout


# (라벨, input, 기대 설명 — value/note null 여부는 두 플랫폼이 서로 일치해야 한다)
SCENARIOS = [
    (
        "단위일치",
        {
            "templateSizeType": "krw",
            "templateAssetClass": "stock",
            "templateSizeValue": 100000,
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 채움·note 없음",
    ),
    (
        "단위불일치",
        {
            "templateSizeType": "krw",
            "templateAssetClass": "stock",
            "templateSizeValue": 100000,
            "formSizeType": "usdt",
            "formAssetClass": "us_stock",
        },
        "value 없음·note 있음",
    ),
    (
        "잔고비율",
        {
            "templateSizeType": "percent_balance",
            "templateAssetClass": "stock",
            "templateSizeValue": 10,
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 없음·note 있음",
    ),
    (
        "타입모름+자산군모름",
        {
            "templateSizeType": None,
            "templateAssetClass": None,
            "templateSizeValue": 100000,
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 없음·note 있음",
    ),
    (
        "타입모름+자산군있음",
        {
            "templateSizeType": None,
            "templateAssetClass": "crypto",
            "templateSizeValue": 100000,
            "formSizeType": "usdt",
            "formAssetClass": "us_stock",
        },
        "value 없음·note 있음(유도된 krw ≠ 폼 usdt)",
    ),
    (
        "빈값",
        {
            "templateSizeType": "krw",
            "templateAssetClass": "stock",
            "templateSizeValue": None,
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 없음·note 없음(없는 것을 '못 옮겼다' 하지 않는다)",
    ),
    (
        "문자열숫자",
        {
            "templateSizeType": "krw",
            "templateAssetClass": "stock",
            "templateSizeValue": "100000",
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 채움·note 없음",
    ),
    (
        "0이하",
        {
            "templateSizeType": "krw",
            "templateAssetClass": "stock",
            "templateSizeValue": 0,
            "formSizeType": "krw",
            "formAssetClass": "stock",
        },
        "value 없음·note 없음",
    ),
]


def build_desktop_js(text: str) -> str:
    size_type_for_asset = extract_function_source(text, "sizeTypeForAsset")
    not_applied = extract_object_literal_const_source(text, "NOT_APPLIED")
    form_size_types = extract_array_const_source(text, "FORM_SIZE_TYPES")
    prefill = extract_function_source(text, "marketplaceSizePrefill")
    return "\n".join(
        [
            "function pcPrefill() {",
            "function scheduledSizeText(type, n, assetClass) { return 'STUB_FROM'; }",
            "function dcaSizeUnit(type, assetClass) { return 'STUB_UNIT'; }",
            size_type_for_asset,
            not_applied,
            form_size_types,
            prefill,
            "return marketplaceSizePrefill;",
            "}",
            "const pcPrefill_ = pcPrefill();",
        ]
    )


def build_mobile_js(text: str) -> str:
    size_type_for_asset = extract_function_source(text, "sizeTypeForAsset")
    not_applied = extract_object_literal_const_source(text, "NOT_APPLIED")
    form_size_types = extract_array_const_source(text, "FORM_SIZE_TYPES")
    prefill = extract_function_source(text, "marketplaceSizePrefill")
    return "\n".join(
        [
            "function mobilePrefill() {",
            "function sizeUnitText(type, assetClass) { return 'STUB_UNIT'; }",
            size_type_for_asset,
            not_applied,
            form_size_types,
            prefill,
            "return marketplaceSizePrefill;",
            "}",
            "const mobilePrefill_ = mobilePrefill();",
        ]
    )


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — marketplaceSizePrefill.ts 가 한쪽에 없다")
        return 0
    if not shutil.which("node"):
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    print("=== 마켓 복제 1회 투입금 프리필 판정(marketplaceSizePrefill) 두 벌 대조 ===\n")

    bad = 0
    try:
        desktop_js = build_desktop_js(desktop_text)
        mobile_js = build_mobile_js(mobile_text)
    except RuntimeError as exc:
        print(f"  ❌ 함수 추출 중 오류: {exc}")
        return 1

    cases_js = ",\n".join(json.dumps(inp) for _label, inp, _expect in SCENARIOS)
    script = f"""
{desktop_js}
{mobile_js}
const cases = [
{cases_js}
];
const out = [];
for (const input of cases) {{
  const pc = pcPrefill_(input);
  const mob = mobilePrefill_(input);
  out.push({{ pc: pc, mob: mob }});
}}
console.log(JSON.stringify(out));
"""
    try:
        results = json.loads(run_node(script))
    except RuntimeError as exc:
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        return 1

    for (label, _inp, expect), r in zip(SCENARIOS, results):
        pc, mob = r["pc"], r["mob"]
        pc_value_null, mob_value_null = pc["value"] is None, mob["value"] is None
        pc_note_null, mob_note_null = pc["note"] is None, mob["note"] is None

        if pc_value_null != mob_value_null or pc_note_null != mob_note_null:
            bad += 1
            print(f"  ❌ {label} ({expect}): PC={pc!r} / 모바일={mob!r}")
            continue

        if not pc_value_null and pc["value"] != mob["value"]:
            bad += 1
            print(f"  ❌ {label} ({expect}): value 내용 갈라짐 — PC={pc['value']!r} / 모바일={mob['value']!r}")
            continue

        print(f"  ✅ {label} ({expect}): PC·모바일 일치 — value={pc['value']!r} note{'없음' if pc_note_null else '있음'}")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
