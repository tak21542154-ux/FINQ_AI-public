#!/usr/bin/env python
"""탈퇴 응답 안내문(`accountDeleteNotice.ts`)이 데스크톱·모바일 양쪽 머리말에서 스스로
"같은 파일이 반대쪽 lib 에도 있다"고 선언하는데 대조 스크립트가 0곳이다
(lane:dev 2026-10-27, Q-137 · 레인0 직접발굴 — 기존 43개 체크와 겹치지 않는 자리).

★왜 FAIL 인가 — 두 파일 모두 스스로 "같은 파일이다" 라고 선언했다★
  데스크톱 1행: "PC·폰 공통 규칙(같은 파일이 alpha-mobile/src/lib 에도 있다)."
  모바일   1행: "PC·폰 공통 규칙(같은 파일이 alpha-desktop/src/lib 에도 있다)."
  실측 결과 현재 두 파일은 1행(반대쪽 경로를 가리키는 문구)만 다르고 나머지는
  바이트까지 같다(`diff` 확인) — 그런데 `check_support_phone_parity.py`는 이 두
  파일에서 `SUPPORT_PHONE` **상수 한 칸만** 보고(12~13행), `HALT_FAILED_FALLBACK`
  본문·`accountDeleteNotice()` 함수의 세 분기(§178 — 끊었다/못 끊었다/모른다)는
  아무 체크도 보지 않는다.

대조 대상 — 두 TS 파일이 서로 import 하지 않는(RN·Electron 은 서로의 src 를
못 읽는다) 사본이라, 한쪽만 고치면 "탈퇴는 됐지만 매매가 계속될 수 있습니다"
경고를 PC 고객은 보고 폰 고객은 못 보는(또는 반대) 사고가 날 수 있다:
  ① `HALT_FAILED_FALLBACK` 리터럴(서버가 사유를 안 줬을 때 쓰는 고정 문구).
  ② `accountDeleteNotice()` 함수를 실제로 호출해 7가지 응답 모양
     (끊음 실패+서버문구 / 끊음 실패+문구없음 / 끊음 실패+공백만 / 끊었음 /
     필드없음(구버전) / deleted:false / res:null)에서 반환하는
     level·title·message·mustAcknowledge·contact 전부가 같은지(소스를 뽑아
     node 로 직접 실행 — 재구현해 비교하면 추출 오류를 놓친다).

실행: python scripts/check_account_delete_notice_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "accountDeleteNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "accountDeleteNotice.ts"

# (표시용 라벨, node 에 넘길 res 리터럴 JS 식)
TEST_CASES = [
    ("끊음 실패+서버문구", "{ deleted: true, trading_halted: false, warning: '거래소 응답 지연으로 2건 못 끊음' }"),
    ("끊음 실패+문구없음", "{ deleted: true, trading_halted: false }"),
    ("끊음 실패+공백만", "{ deleted: true, trading_halted: false, warning: '   ' }"),
    ("끊었음", "{ deleted: true, trading_halted: true }"),
    ("필드없음(구버전)", "{ deleted: true }"),
    ("deleted:false", "{ deleted: false }"),
    ("res:null", "null"),
    ("res:undefined", "undefined"),
]


def extract_string_const(text: str, name: str) -> str:
    """`(export )?const NAME = '...' (+ '...')*` — 문자열 이어붙임까지 그대로 뽑는다."""
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*=\s*(.+?);?\s*(?:\n\n|\nexport|\Z)",
        text,
        re.S,
    )
    if not m:
        raise RuntimeError(f"const {name} 를 못 찾았다")
    rhs = m.group(1).strip()
    if rhs.endswith(";"):
        rhs = rhs[:-1].strip()
    return rhs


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

    # 반환형 표기(`: AccountDeleteNotice | null`)는 함수 시그니처 쪽에 없으므로
    # 본문 그대로 써도 TS 타입 구문이 섞이지 않는다(res: unknown 캐스팅은 본문 안 `as` 로 처리됨).
    return f"function {name}(res) {body}".replace(" as Partial<AccountDeleteResponse>", "")


def run_node_cases(text: str) -> dict:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")

    # 둘 다 추출한 RHS 는 **이미 유효한 JS 식**(문자열 리터럴·이어붙임)이다 —
    # json.dumps 로 다시 감싸면 식이 아니라 "소스 텍스트 그 자체"를 문자열로
    # 만들어 버려 실제 평가값(연결된 한글 문장)을 잃는다. 그대로 삽입한다.
    support_phone_rhs = extract_string_const(text, "SUPPORT_PHONE")
    halt_fallback_rhs = extract_string_const(text, "HALT_FAILED_FALLBACK")
    func_source = extract_function_source(text, "accountDeleteNotice")

    # SUPPORT_CONTACT 는 템플릿 리터럴로 SUPPORT_PHONE 을 참조하는 객체 — 함수가
    # 그대로 돌려주므로 node 안에서 같은 모양으로 재구성해 둔다(원본 그대로 실행).
    contact_const = (
        f"const SUPPORT_PHONE = {support_phone_rhs};\n"
        "const SUPPORT_CONTACT = {\n"
        "  label: `고객센터 ${SUPPORT_PHONE}`,\n"
        "  phone: SUPPORT_PHONE,\n"
        "  telHref: `tel:${SUPPORT_PHONE}`,\n"
        "  note: '탈퇴하면 앱에 로그인할 수 없어 앱 안의 문의 게시판을 쓸 수 없습니다 — 전화로 알려 주세요.',\n"
        "};\n"
    )
    halt_const = f"const HALT_FAILED_FALLBACK = {halt_fallback_rhs};\n"

    cases_js = ",\n".join(f"  [{raw}, {label!r}]" for label, raw in TEST_CASES)
    script = f"""
{contact_const}
{halt_const}
{func_source}
const cases = [
{cases_js}
];
const out = {{}};
for (const [res, label] of cases) {{
  out[label] = accountDeleteNotice(res);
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
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — accountDeleteNotice.ts 가 한쪽에 없다")
        return 0

    node = shutil.which("node")
    if not node:
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_text = DESKTOP_FILE.read_text(encoding="utf-8")
    mobile_text = MOBILE_FILE.read_text(encoding="utf-8")

    bad = 0
    print("=== 탈퇴 응답 안내문(accountDeleteNotice) 두 벌 대조 ===\n")

    # ① HALT_FAILED_FALLBACK 리터럴 완전일치
    desktop_fallback = extract_string_const(desktop_text, "HALT_FAILED_FALLBACK")
    mobile_fallback = extract_string_const(mobile_text, "HALT_FAILED_FALLBACK")
    if desktop_fallback == mobile_fallback:
        print("  ✅ HALT_FAILED_FALLBACK 일치")
    else:
        bad += 1
        print("  ❌ HALT_FAILED_FALLBACK 이 갈라졌다")
        print(f"       데스크톱={desktop_fallback!r}")
        print(f"       모바일 ={mobile_fallback!r}")

    # ② 함수 실제 동작 — 7+1가지 응답 모양에서 반환 객체가 같은지
    try:
        desktop_results = run_node_cases(desktop_text)
        mobile_results = run_node_cases(mobile_text)
    except RuntimeError as exc:
        bad += 1
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        desktop_results = mobile_results = None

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
