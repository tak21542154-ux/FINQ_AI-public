#!/usr/bin/env python
"""「모의에서만 되는 자산군이 있다」 안내 한 줄 — PC `licenseMockAssetsNote` ↔
모바일 `mockOnlyAssetsNote` — 를 대조하는 스크립트 부재 (lane:dev 2026-10-27,
레인0 직접발굴. 패턴은 Q-126~Q-130 과 같다 — "자기선언 동일" 인데 대조 스크립트 0건).

★왜 FAIL 인가 — 두 파일이 서로 "같은 문장/같은 말"이라고 스스로 선언한다★
  · PC `alpha-desktop/src/lib/myLicenseView.ts:490~491`
    (`licenseMockAssetsNote` 머리말): "★폰과 **같은 문장**이다★
    (`alpha-mobile/src/lib/licenseAssetAccess.ts` · `mockOnlyAssetsNote`).
    같은 사실을 기기마다 다르게 말하지 않는다."
  · PC `myLicenseView.ts:432`
    (`LICENSE_MOCK_ASSET_SUFFIX` 머리말): "꼬리표 — 폰(`ASSET_ACCESS_BADGE`)과
    같은 말이다."
  · 모바일 `licenseAssetAccess.ts:137`
    (`mockOnlyAssetsNote` 안): "PC 는 같은 자리의 `licenseUnknownTierNote`"
    라며 둘째 문장을 빼는 규율이 PC 와 같다고 선언한다.
그런데 이 둘을 대조하는 스크립트는 0곳이었다
(`grep -rl licenseMockAssetsNote scripts/` · `grep -rl mockOnlyAssetsNote scripts/` 0건).

대조 대상:
  ① 꼬리표 리터럴 — PC `LICENSE_MOCK_ASSET_SUFFIX`(` (모의)`) == 모바일
     ` (${ASSET_ACCESS_BADGE['mock-only']})` (완전일치).
  ② 안내 문장 함수 — PC `licenseMockAssetsNote(dto)` ↔ 모바일
     `mockOnlyAssetsNote(limits, all)` 를 **실제 소스를 그대로 뽑아 node 로
     직접 실행**(재구현 비교 아님) 해, 네 시나리오(모의전용 자산군 없음 /
     있음+등급모름 아님 / 있음+등급모름 / `mock_only=true` 전체계정)에서
     글자까지 같은 문장(또는 둘 다 "없음")을 내는지 확인.

★이 검사가 부러 건너뛰는 것(§178 — 숨기지 않고 적는다)★ PC
`licenseAssetClassLabels` 가 안쪽에서 부르는 `assetClassLabel(code)`(실제
자산군 "이름표" 문구, `assetClassLabel.ts`)는 **이 검사의 관심사가 아니다**
— `licenseMockAssetsNote` 는 그 리턴값의 "있다/없다(null)"만 보고 글자 내용은
안내 문장에 섞지 않는다. 그래서 이 스크립트는 `assetClassLabel` 을 항등함수
(입력 그대로 반환)로 바꿔 끼운다 — 이름표 문구 자체의 정확성은
`check_asset_class_label_parity.py` 가 이미 맡고 있다. 인스턴스 라벨 자체
("트레이딩 인스턴스" PC / "동시 인스턴스" 폰)이 기기마다 다른 것은 두 파일
머리말이 이미 "이 조각이 만든 차이가 아니다"라고 선언한 의도된 차이라 이 검사
밖이다.

실행: python scripts/check_license_mock_asset_note_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "myLicenseView.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "licenseAssetAccess.ts"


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
    return f"function {name}({params}) {body}"


def extract_string_literal_const(text: str, name: str) -> str:
    m = re.search(r"const\s+" + re.escape(name) + r"\b[^=\n]*=\s*(['\"])((?:\\.|(?!\1).)*)\1", text)
    if not m:
        raise RuntimeError(f"const {name} (문자열 리터럴) 를 못 찾았다")
    return m.group(2)


def extract_object_literal_const_source(text: str, name: str) -> str:
    """`const NAME: Type = { ... }` → `const NAME = { ... };` (타입 표기 제거, 원문 유지)."""
    m = re.search(r"const\s+" + re.escape(name) + r"\b[^=\n]*=\s*", text)
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    brace_start = m.end()
    if text[brace_start] != "{":
        raise RuntimeError(f"const {name} 가 객체 리터럴이 아니다")
    brace_end = _find_matching(text, brace_start, "{", "}")
    return f"const {name} = {text[brace_start:brace_end + 1]};"


def run_node(script: str) -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return proc.stdout


# (라벨, PC dto.limits, 모바일 limits, 모바일 all, 기대: "없음" 또는 "있음")
SCENARIOS = [
    (
        "모의전용 자산군 없음",
        {"asset_classes": ["stock"], "asset_classes_mock": ["stock"], "mock_only": False, "unknown_grade": None},
        ["stock"],
        "없음",
    ),
    (
        "모의전용 있음·등급모름 아님",
        {"asset_classes": ["stock"], "asset_classes_mock": ["stock", "us_stock"], "mock_only": False, "unknown_grade": None},
        ["stock", "us_stock"],
        "있음+둘째문장",
    ),
    (
        "모의전용 있음·등급모름",
        {"asset_classes": ["stock"], "asset_classes_mock": ["stock", "us_stock"], "mock_only": False, "unknown_grade": "paid"},
        ["stock", "us_stock"],
        "있음+머리말만",
    ),
    (
        "mock_only=true 전체계정",
        {"asset_classes": ["stock"], "asset_classes_mock": ["stock"], "mock_only": True, "unknown_grade": None},
        ["stock"],
        "있음+둘째문장",
    ),
]


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — myLicenseView.ts/licenseAssetAccess.ts 가 한쪽에 없다")
        return 0
    if not shutil.which("node"):
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    bad = 0
    print("=== 모의전용 자산군 안내 문장(licenseMockAssetsNote ↔ mockOnlyAssetsNote) 대조 ===\n")

    try:
        desktop_suffix = extract_string_literal_const(desktop_text, "LICENSE_MOCK_ASSET_SUFFIX")
        badge_obj = extract_object_literal_const_source(mobile_text, "ASSET_ACCESS_BADGE")
        mobile_suffix = json.loads(
            run_node(f"{badge_obj}\nconsole.log(JSON.stringify(' (' + ASSET_ACCESS_BADGE['mock-only'] + ')'));")
        )
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 꼬리표 리터럴 추출/실행 중 오류: {exc}")
        desktop_suffix = mobile_suffix = None

    if desktop_suffix is not None and mobile_suffix is not None:
        if desktop_suffix == mobile_suffix:
            print(f"  ✅ 모의전용 꼬리표 일치: {desktop_suffix!r}")
        else:
            bad += 1
            print(f"  ❌ 모의전용 꼬리표 갈라짐 — PC {desktop_suffix!r} / 모바일 {mobile_suffix!r}")

    try:
        desktop_fn = "\n".join(
            [
                "function assetClassLabel(ac) { return ac; }",  # §178 — 머리말 참조. 이름표 문구는 이 검사 밖.
                extract_function_source(desktop_text, "assetCodeList"),
                f"const LICENSE_MOCK_ASSET_SUFFIX = {json.dumps(desktop_suffix)};",
                extract_function_source(desktop_text, "licenseMockOnlyAssetCodes"),
                extract_function_source(desktop_text, "licenseAssetClassLabels"),
                extract_function_source(desktop_text, "licenseUnknownTierGrade"),
                extract_function_source(desktop_text, "licenseMockAssetsNote"),
            ]
        )
        mobile_fn = "\n".join(
            [
                extract_object_literal_const_source(mobile_text, "ASSET_ACCESS_BADGE"),
                extract_function_source(mobile_text, "has"),
                extract_function_source(mobile_text, "assetAccess"),
                extract_function_source(mobile_text, "hasMockOnlyAssets"),
                extract_function_source(mobile_text, "hasUnknownGradeTier"),
                extract_function_source(mobile_text, "mockOnlyAssetsNote"),
            ]
        )
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 함수 추출 중 오류: {exc}")
        desktop_fn = mobile_fn = None

    if desktop_fn is not None and mobile_fn is not None:
        cases_js = ",\n".join(
            "  [{}, {}, {}]".format(
                json.dumps({"limits": pc_limits}),
                json.dumps(pc_limits),
                json.dumps(mobile_all),
            )
            for _label, pc_limits, mobile_all, _expect in SCENARIOS
        )
        script = f"""
{desktop_fn}
{mobile_fn}
const cases = [
{cases_js}
];
const out = [];
for (const [pcDto, mobileLimits, mobileAll] of cases) {{
  const pc = licenseMockAssetsNote(pcDto);
  const mob = mockOnlyAssetsNote(mobileLimits, mobileAll);
  out.push({{ pc: pc, mob: mob === '' ? null : mob }});
}}
console.log(JSON.stringify(out));
"""
        try:
            results = json.loads(run_node(script))
        except RuntimeError as exc:
            bad += 1
            print(f"  ❌ 함수 실행 중 오류: {exc}")
            results = None

        if results is not None:
            for (label, _pc_limits, _mobile_all, expect), r in zip(SCENARIOS, results):
                pc_note, mob_note = r["pc"], r["mob"]
                if pc_note == mob_note:
                    shown = "없음" if pc_note is None else repr(pc_note)
                    print(f"  ✅ {label} ({expect}): PC·모바일 동일 — {shown}")
                else:
                    bad += 1
                    print(f"  ❌ {label} ({expect}): PC={pc_note!r} / 모바일={mob_note!r}")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
