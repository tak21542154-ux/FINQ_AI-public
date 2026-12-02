#!/usr/bin/env python
"""「증권사 인스턴스 추가」 등급 제약 안내 — PC `instanceAddLicenseNotice` ↔ 모바일
`instanceAddLicenseNotice` — 의 **판정 구조**를 대조하는 스크립트 부재
(lane:dev 2026-10-27, 레인0 직접발굴 Q-141. Q-131(`d1355ea`)이 "`instanceLabel`/
`ASSET_LABELS` 쪽은 다음 레인이 필요하면 참고"로 넘긴 자리 재확인).

★왜 FAIL 인가 — 두 파일이 서로 "같은 갈래다"라고 스스로 선언한다★
  · PC `alpha-desktop/src/lib/instanceAddLicenseNotice.ts:20~26`:
    "★같은 사실을 이 앱은 이미 두 화면에서 적고 있었다★ … ⇒ 여기서 ★새 규칙을
    짓지 않는다★ 전부 `myLicenseView` 한 벌에 되묻는다."
  · 모바일 `alpha-mobile/src/lib/instanceAddLicenseNotice.ts:32~35`:
    "★PC 와 같은 갈래다★ 자산군 줄의 꼴(실계좌 먼저 · 모의 전용은 ` (모의)` 를
    달아 뒤에)은 PC `lib/instanceAddLicenseNotice`·`myLicenseView.
    licenseAssetClassLabels` 와 같다."
  그런데 이 둘의 **판정 구조**(자산군 순서 규칙·null 조건·instanceReached 판정)를
  대조하는 스크립트는 0곳이었다(`grep -rl instanceAddLicenseNotice scripts/` 0건).
  Q-131 이 이미 닫은 것은 이 함수가 호출하는 더 아래 단위(`licenseMockAssetsNote`/
  `mockOnlyAssetsNote`) 뿐이고, `instanceAddLicenseNotice()` 자체의 조립 로직은
  미대조 상태였다.

대조 대상(수용기준 그대로):
  ① 자산군 나열 순서 규칙 — 실계좌 먼저 → 모의 전용에 꼬리표를 달아 뒤에, 중복 제거.
  ② `mockAssetsNote`/`mockOnlyText` 가 `null` 이 되는 조건.
  ③ `instanceReached`/`instanceReachedText` 판정 — 한도·사용량 둘 다 알 때만 참,
     `무제한`이면 항상 거짓.

★이 검사가 부러 건너뛰는 것(§178 — 숨기지 않고 적는다)★
  · `instanceLabel`(PC "트레이딩 인스턴스" / 모바일 "동시 인스턴스")과 자산군
    사람이 읽는 글자(이모지 포함 여부 등)는 두 파일 머리말이 이미 "기기마다
    다른 것이 의도"라고 선언한 차이라 비교 제외 — `assetClassLabel`(PC)·
    `ASSET_LABELS`(모바일)를 **코드 자신을 반환하는 항등 매핑**으로 바꿔 끼워
    순서/중복제거 구조만 남긴다(`check_license_mock_asset_note_parity.py` 와
    같은 수법). `instanceReachedText` 의 정확한 글자도 `instanceLabel` 을 품고
    있어 제외 — 대신 "null 여부가 `instanceReached` 와 같은가"만 본다.
  · 모바일 `instanceAddLicenseNotice.ts` 자체가 정의하는 로컬 `countOrNull` 은
    PC `myLicenseView.countOrNull`(음수·소수 거부 + `Math.floor`)과 다르게
    `Number.isFinite` 만 본다(음수·소수를 그대로 통과시킨다) — 수용기준 ③에 그
    경계값 비교가 없어 이 검사는 **음이 아닌 정수 입력만** 쓴다(두 구현이 갈라
    지지 않는 입력 영역). 이 차이 자체는 발견했지만 이번 수용기준 밖이라 코드를
    바꾸지 않는다.
  · PC `licenseAssetClassLabels` 는 서버가 **준 `asset_classes` 배열의 순서**를
    그대로 쓰고, 모바일 `instanceAddAssetLabels` 는 **고정 카탈로그**
    (`LICENSE_ASSET_CLASSES`) 순서로 돈다 — 둘 다 "실계좌 먼저·모의 꼬리표
    뒤"라는 같은 **규칙**은 지키지만, 서버가 카탈로그 순서가 아닌 배열을 주면
    같은 자산군 조합에서도 두 플랫폼의 나열 **순서**가 달라질 수 있다(코드
    자체는 이미 그렇게 쓰여 있다 — 추측 아니라 소스로 확인). 이번 대조는 머리말이
    선언한 "실계좌 먼저·모의 꼬리표 뒤" 규칙만 보증하므로, 입력을 모바일의
    `LICENSE_ASSET_CLASSES` 순서와 같은 순서로 줘 이 경계를 건드리지 않는다.
    (실제 서버 응답 순서가 카탈로그 순서와 다른지는 백엔드 쪽 확인이 필요한
    별도 사안 — 새 큐잉 아님, 다음 레인이 필요하면 참고.)

실행: python scripts/check_instance_add_license_notice_parity.py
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

DESKTOP_LIB = ROOT / "alpha-desktop" / "src" / "lib" / "myLicenseView.ts"
DESKTOP_NOTICE = ROOT / "alpha-desktop" / "src" / "lib" / "instanceAddLicenseNotice.ts"
MOBILE_LIB = ROOT / "alpha-mobile" / "src" / "lib" / "licenseAssetAccess.ts"
MOBILE_NOTICE = ROOT / "alpha-mobile" / "src" / "lib" / "instanceAddLicenseNotice.ts"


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
    parts = [p.strip() for p in params.split(",") if p.strip()]
    out = []
    for p in parts:
        m = re.match(r"([A-Za-z_$][\w$]*)\s*:", p)
        out.append(m.group(1) if m else p)
    return ", ".join(out)


def _strip_inline_var_types(body: str) -> str:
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


def extract_template_literal_const_source(text: str, name: str) -> str:
    """`const NAME = \\`...${EXPR}...\\`` (한 줄 템플릿 리터럴) 원문 그대로."""
    m = re.search(r"const\s+" + re.escape(name) + r"\b[\s\S]*?=\s*(`(?:\\.|(?!`).)*`)", text)
    if not m:
        raise RuntimeError(f"const {name} (템플릿 리터럴) 를 못 찾았다")
    return f"const {name} = {m.group(1)};"


def extract_bracketed_const_source(text: str, name: str, open_ch: str, close_ch: str) -> str:
    """`const NAME: <여러줄 타입일 수 있음> = {...}` 또는 `= [...]` 원문 그대로."""
    m = re.search(r"const\s+" + re.escape(name) + r"\b[\s\S]*?=\s*", text)
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    start = m.end()
    if text[start] != open_ch:
        raise RuntimeError(f"const {name} 가 {open_ch!r} 리터럴이 아니다")
    end = _find_matching(text, start, open_ch, close_ch)
    return f"const {name} = {text[start:end + 1]};"


def run_node(script: str) -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return proc.stdout


def build_desktop_module(lib_text: str, notice_text: str) -> str:
    row_meta = extract_bracketed_const_source(lib_text, "ROW_META", "[", "]")
    reached_text = extract_string_literal_const(notice_text, "INSTANCE_LIMIT_REACHED_TEXT")
    mock_suffix = extract_string_literal_const(lib_text, "LICENSE_MOCK_ASSET_SUFFIX")
    return "\n".join(
        [
            "function assetClassLabel(ac) { return ac; }",  # §178 — 머리말 참조. 이름표 문구는 이 검사 밖.
            f"const LICENSE_MOCK_ASSET_SUFFIX = {json.dumps(mock_suffix)};",
            extract_function_source(lib_text, "assetCodeList"),
            extract_function_source(lib_text, "licenseMockOnlyAssetCodes"),
            extract_function_source(lib_text, "licenseAssetClassLabels"),
            extract_function_source(lib_text, "licenseUnknownTierGrade"),
            extract_function_source(lib_text, "licenseMockAssetsNote"),
            extract_function_source(lib_text, "licenseMockOnlyText"),
            extract_function_source(lib_text, "countOrNull"),
            row_meta,
            extract_function_source(lib_text, "licenseUsageRows"),
            f"const INSTANCE_LIMIT_REACHED_TEXT = {json.dumps(reached_text)};",
            extract_function_source(notice_text, "instanceAddLicenseNotice"),
        ]
    )


def build_mobile_module(lib_text: str, notice_text: str) -> str:
    asset_classes = extract_bracketed_const_source(notice_text, "LICENSE_ASSET_CLASSES", "[", "]")
    usage_label = extract_string_literal_const(notice_text, "INSTANCE_USAGE_LABEL")
    return "\n".join(
        [
            extract_bracketed_const_source(lib_text, "ASSET_ACCESS_BADGE", "{", "}"),
            extract_function_source(lib_text, "has"),
            extract_function_source(lib_text, "assetAccess"),
            extract_function_source(lib_text, "hasMockOnlyAssets"),
            extract_function_source(lib_text, "hasUnknownGradeTier"),
            extract_function_source(lib_text, "mockOnlyAssetsNote"),
            asset_classes,
            # ★항등 매핑★ — 이모지·사람이 읽는 이름은 이 검사 밖(머리말 참조).
            "const ASSET_LABELS = {}; for (const c of LICENSE_ASSET_CLASSES) ASSET_LABELS[c] = c;",
            f"const INSTANCE_USAGE_LABEL = {json.dumps(usage_label)};",
            extract_template_literal_const_source(notice_text, "MOCK_ASSET_SUFFIX"),
            extract_template_literal_const_source(notice_text, "INSTANCE_LIMIT_REACHED_TEXT"),
            extract_function_source(notice_text, "countOrNull"),
            extract_function_source(notice_text, "instanceAddAssetLabels"),
            extract_function_source(notice_text, "instanceAddMockOnlyText"),
            extract_function_source(notice_text, "instanceAddLicenseNotice"),
        ]
    )


# (라벨, dto — 두 플랫폼 공통 {limits, usage} 모양, 기대 설명)
SCENARIOS = [
    (
        "① 전부 live",
        {"limits": {"asset_classes": ["stock", "us_stock"], "mock_only": False, "unknown_grade": None}, "usage": {}},
        "assetLabels=['stock','us_stock'] · mockAssetsNote=null · mockOnlyText='실전 매매 가능'",
    ),
    (
        "② 일부 mock-only · 등급모름 아님",
        {
            "limits": {"asset_classes": ["stock"], "asset_classes_mock": ["stock", "us_stock"], "mock_only": False, "unknown_grade": None},
            "usage": {},
        },
        "assetLabels=['stock','us_stock (모의)'] · mockAssetsNote=머리말+둘째문장",
    ),
    (
        "②' 일부 mock-only · 등급모름(paid)",
        {
            "limits": {"asset_classes": ["stock"], "asset_classes_mock": ["stock", "us_stock"], "mock_only": False, "unknown_grade": "paid"},
            "usage": {},
        },
        "assetLabels=['stock','us_stock (모의)'] · mockAssetsNote=머리말만",
    ),
    (
        "③ 전부 모름 → 상자 전체 null",
        {"limits": {}, "usage": {}},
        "assetLabels=null · mockOnlyText=null · instanceText=null ⇒ 전체 null",
    ),
    (
        "④ 한도 없음(무제한, null 명시) + 사용량 모름",
        {"limits": {"asset_classes": ["stock"], "max_instances": None}, "usage": {}},
        "instanceText='무제한' · instanceReached=false",
    ),
    (
        "⑤ 한도 있음 + 사용량 모름",
        {"limits": {"asset_classes": ["stock"], "max_instances": 5}, "usage": {}},
        "instanceText='5개' · instanceReached=false",
    ),
    (
        "⑥ 한도·사용량 둘 다 알고 — 한도 다 씀",
        {"limits": {"asset_classes": ["stock"], "max_instances": 2}, "usage": {"instances_used": 2}},
        "instanceText='2개 / 2개' · instanceReached=true · instanceReachedText≠null",
    ),
    (
        "⑦ 한도·사용량 둘 다 알고 — 여유 있음",
        {"limits": {"asset_classes": ["stock"], "max_instances": 5}, "usage": {"instances_used": 2}},
        "instanceText='2개 / 5개' · instanceReached=false · instanceReachedText=null",
    ),
    (
        "⑧ 무제한 + 사용량 있어도 reached 는 항상 거짓",
        {"limits": {"asset_classes": ["stock"], "max_instances": None}, "usage": {"instances_used": 999}},
        "instanceText='무제한' · instanceReached=false(무제한은 항상 거짓)",
    ),
]


def main() -> int:
    files = [DESKTOP_LIB, DESKTOP_NOTICE, MOBILE_LIB, MOBILE_NOTICE]
    if not all(f.exists() for f in files):
        print("건너뜀 — myLicenseView.ts/licenseAssetAccess.ts/instanceAddLicenseNotice.ts 가 한쪽에 없다")
        return 0
    if not shutil.which("node"):
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_lib_text = DESKTOP_LIB.read_text(encoding="utf-8")
    desktop_notice_text = DESKTOP_NOTICE.read_text(encoding="utf-8")
    mobile_lib_text = MOBILE_LIB.read_text(encoding="utf-8")
    mobile_notice_text = MOBILE_NOTICE.read_text(encoding="utf-8")

    bad = 0
    print("=== 인스턴스 추가 등급 제약 안내(instanceAddLicenseNotice) 두 벌 — 판정 구조 대조 ===\n")

    try:
        desktop_module = build_desktop_module(desktop_lib_text, desktop_notice_text)
        mobile_module = build_mobile_module(mobile_lib_text, mobile_notice_text)
    except RuntimeError as exc:
        print(f"  ❌ 함수/상수 추출 중 오류: {exc}")
        return 1

    # ★데스크톱·모바일 두 `instanceAddLicenseNotice` 가 같은 이름이라 한 모듈 안에
    #   같이 두면 뒤에 정의된 쪽이 덮어쓴다★ — 그래서 각자 **독립된 node 실행**으로
    #   돌려 서로 가리지 않게 한다.
    cases_js = ",\n".join(json.dumps(dto) for _label, dto, _expect in SCENARIOS)
    try:
        pc_script = f"""
{desktop_module}
const cases = {cases_js and '[' + cases_js + ']'};
console.log(JSON.stringify(cases.map((dto) => instanceAddLicenseNotice(dto))));
"""
        mob_script = f"""
{mobile_module}
const cases = {cases_js and '[' + cases_js + ']'};
console.log(JSON.stringify(cases.map((dto) => instanceAddLicenseNotice(dto))));
"""
        pc_results = json.loads(run_node(pc_script))
        mob_results = json.loads(run_node(mob_script))
    except RuntimeError as exc:
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        return 1

    for (label, _dto, expect), pc, mob in zip(SCENARIOS, pc_results, mob_results):
        case_bad = 0
        if (pc is None) != (mob is None):
            case_bad += 1
            print(f"  ❌ {label}: 상자 전체 null 여부 갈라짐 — PC={pc!r} / 모바일={mob!r}")
        elif pc is None and mob is None:
            print(f"  ✅ {label} ({expect}): 둘 다 null(말할 것 없음)")
        else:
            if pc["assetLabels"] != mob["assetLabels"]:
                case_bad += 1
                print(f"  ❌ {label}: assetLabels 순서/구성 갈라짐 — PC={pc['assetLabels']!r} / 모바일={mob['assetLabels']!r}")
            if pc["mockAssetsNote"] != mob["mockAssetsNote"]:
                case_bad += 1
                print(f"  ❌ {label}: mockAssetsNote 갈라짐 — PC={pc['mockAssetsNote']!r} / 모바일={mob['mockAssetsNote']!r}")
            if pc["mockOnlyText"] != mob["mockOnlyText"]:
                case_bad += 1
                print(f"  ❌ {label}: mockOnlyText 갈라짐 — PC={pc['mockOnlyText']!r} / 모바일={mob['mockOnlyText']!r}")
            if pc["instanceText"] != mob["instanceText"]:
                case_bad += 1
                print(f"  ❌ {label}: instanceText 갈라짐 — PC={pc['instanceText']!r} / 모바일={mob['instanceText']!r}")
            if pc["instanceReached"] != mob["instanceReached"]:
                case_bad += 1
                print(f"  ❌ {label}: instanceReached 갈라짐 — PC={pc['instanceReached']!r} / 모바일={mob['instanceReached']!r}")
            if (pc["instanceReachedText"] is None) != (mob["instanceReachedText"] is None):
                case_bad += 1
                print(
                    f"  ❌ {label}: instanceReachedText null 여부 갈라짐 — "
                    f"PC={pc['instanceReachedText']!r} / 모바일={mob['instanceReachedText']!r}"
                )
            if case_bad == 0:
                print(f"  ✅ {label} ({expect}): 구조 일치")
        bad += case_bad

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
