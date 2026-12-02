#!/usr/bin/env python
"""거래소(NXT/KRX) 주문 접수 시간대 경고 — PC `nxtVenueNote` ↔ 모바일 `nxtVenueNote` —
를 대조하는 스크립트 부재 (lane:dev 2026-10-27, 레인0 직접발굴).

★왜 손댈 자리로 보였나 — 두 파일이 서로 "같은 판정" 이라고 스스로 선언한다★
  · PC `alpha-desktop/src/lib/nxtVenueNote.ts:3`: "폰의
    `alpha-mobile/src/lib/nxtVenueNote.ts` 와 같은 판정이다."
  · 모바일 `alpha-mobile/src/lib/nxtVenueNote.ts:79`: "PC
    `alpha-desktop/src/lib/nxtVenueNote.ts` 와 같은 판정이다."
그런데 실제 문구가 두 자리에서 갈라져 있다(실측) ::
  ① auto 갈래 안내 — PC 「자동 라우팅(SOR)」 ↔ 폰 「자동 (SOR)」
  ② KRX 로 바꾸라는 안내 — PC 「한국거래소(KRX)」 ↔ 폰 「KRX」
처음에는 이것을 "통일해야 할 발산"으로 보고 폰 쪽을 PC 글자로 맞췄더니
`alpha-mobile` vitest 가 **즉시 깨졌다**(`scheduledVenue.test.ts`
「버튼 이름은 nxtVenueNote 의 경고가 가리키는 그 글자다」 외 5건, `nxtVenueNote.test.ts`
2건) — 그래서 멈추고 다시 쟀다.

★실제로는 발산이 아니라 ⟪각 플랫폼이 제 화면의 진짜 버튼 글자를 가리키는⟫ 설계다
(§178 — 가짜 수정으로 닫지 않는다)★
  · 모바일 등록 폼 버튼은 **짧은 이름**이다 — `alpha-mobile/src/lib/scheduledVenue.ts`
    `FORM_LABEL`(`auto: '자동 (SOR)'`, `krx: 'KRX'`) 가 `scheduledVenueFormChoices()`
    로 등록 화면 버튼에 그대로 박힌다. 그 사실은 폰 자신의 회귀 시험이 못박아
    둔다 — `scheduledVenue.test.ts`
    「버튼 이름은 nxtVenueNote 의 경고가 가리키는 그 글자다」
    (`expect(note).toContain(`「${{krx.label}}」`)`, `krx.label` = 폰 자신의
    `FORM_LABEL.krx` = `'KRX'`) · `nxtVenueNote.test.ts:61,143`
    (`expect(n?.text).toContain('자동 (SOR)')`).
  · PC 등록 폼 셀렉트는 **긴 이름**이다 — `alpha-desktop/src/lib/scheduledVenue.ts`
    `VENUE`(`auto: '자동 라우팅(SOR)'`, `krx: '한국거래소(KRX)'`) 를
    `scheduledVenueChoiceLabel()` 이 그대로 쓴다. PC 자신의 시험도 같은 것을
    못박는다 — `nxtVenueNote.test.ts:100`
    「경고문이 가리키는 「한국거래소(KRX)」 는 셀렉트에 실제로 적혀 있는 글자다」
    (`expect(scheduledVenueChoiceLabel('krx')).toContain('한국거래소(KRX)')`).
  · 즉 PC 글자로 통일하면 **폰 화면에 없는 버튼 이름**을 경고가 가리키게 되는
    새 결함을 만든다(그 반대도 마찬가지). 두 머리말의 "같은 판정" 은 **판정
    알고리즘**(member/unlisted/unknown 분기·3연속 서킷브레이커 설명·membersFailed
    처리)이 같다는 뜻이지, 버튼 글자까지 한 글자여야 한다는 뜻이 아니다.

**이번 회차 결론**: `nxtVenueNote.ts` 는 **0줄도 고치지 않는다**(양쪽 모두 원본
그대로 — 실제로는 결함이 아니다). 대신 이 스크립트가 **판정 골격**(verdict·tone·
3연속 서킷브레이커 문장·membersFailed 처리·회원목록 꼬리글)은 정말 같은 말을
하는지 실제 소스를 node 로 실행해 대조하고, **플랫폼 고유 버튼 글자**(auto·krx
표시명)만 알고 치환해 비교에서 제외한다 — 이 자리는 「갈라도 되는 자리」로
명시적으로 표시해 다음 레인이 또 "통일" 하려다 같은 실수를 반복하지 않게 한다.

대조 대상: `nxtMemberVerdict()`·`nxtVenueNote()` 두 플랫폼 소스(+ 각자가 부르는
`nxtMemberChips`/`nxtMemberMoreText`/`nxtMemberListText`/`NXT_MEMBER_CHIP_CAP`)를
**실제 소스를 그대로 뽑아 node 로 직접 실행**(재구현 비교 아님)해, 모든 분기
(member/unlisted/unknown × krx/nxt/auto × membersFailed 유무)에서 — 각자의 버튼
글자를 중립 토큰으로 바꾼 뒤 — text·tone 전부 일치하는지 확인.

실행: python scripts/check_nxt_venue_note_parity.py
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

DESKTOP_NOTE_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "nxtVenueNote.ts"
DESKTOP_CHIPS_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "nxtMemberChips.ts"
MOBILE_NOTE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "nxtVenueNote.ts"
MOBILE_CHIPS_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "venuesState.ts"

# ★플랫폼 고유 버튼 글자 — 갈라도 되는 자리(위 docstring 근거)★
# PC `scheduledVenueChoiceLabel`/모바일 `FORM_LABEL` 이 실제 화면 버튼에 박는 이름.
# 이 토큰으로 치환한 뒤에만 두 플랫폼의 text 를 비교한다.
OWN_LABELS = {
    "pc": {"auto": "자동 라우팅(SOR)", "krx": "한국거래소(KRX)"},
    "mobile": {"auto": "자동 (SOR)", "krx": "KRX"},
}


def _normalize_own_labels(text: str | None, platform: str) -> str | None:
    if text is None:
        return None
    for token, literal in OWN_LABELS[platform].items():
        text = text.replace(literal, f"{{{{{token.upper()}_BUTTON}}}}")
    return text


def _strip_comments(text: str) -> str:
    """`/* ... */`·`// ...` 주석 제거 — 주석 속 한글 문장의 쉼표가 파라미터 split 을
    깨뜨리는 것을 막는다(이 파일들은 문서화 주석이 유난히 길다). 코드에 `//`·`/*` 를
    문자열로 쓰는 자리는 0곳임을 확인했다(grep)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"//[^\n]*", "", text)
    return text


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
    body = re.sub(r"\b(const|let)\s+([A-Za-z_$][\w$]*)\s*:\s*[^=\n]+=", r"\1 \2 =", body)
    # `new Set<string>()` → `new Set()` (제네릭 타입인자 제거)
    body = re.sub(r"\bnew\s+([A-Za-z_$][\w$]*)<[^>]*>\s*\(", r"new \1(", body)
    return body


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


def extract_numeric_const(text: str, name: str) -> str:
    m = re.search(r"const\s+" + re.escape(name) + r"\b[^=\n]*=\s*([0-9.]+)", text)
    if not m:
        raise RuntimeError(f"const {name} (숫자 리터럴) 를 못 찾았다")
    return f"const {name} = {m.group(1)};"


def run_node(script: str) -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행파일을 못 찾았다(PATH)")
    proc = subprocess.run([node, "-e", script], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0:
        raise RuntimeError(f"node 실행 실패:\n{proc.stderr}")
    return proc.stdout


MEMBER_IDS = ["kis", "ls", "toss"]


def _scenarios():
    cases = []
    for verdict_label, members, broker in [
        ("member", MEMBER_IDS, "kis"),
        ("unlisted", MEMBER_IDS, "kiwoom"),
        ("unknown", None, "kis"),
    ]:
        for venue in ("krx", "nxt", "auto"):
            for members_failed in (False, True):
                label = f"{verdict_label}·{venue}·membersFailed={members_failed}"
                cases.append((label, "stock", venue, broker, members, members_failed))
    # 경계: 국내주식이 아니면 항상 null / mock 계좌는 항상 null
    cases.append(("assetClass!=stock → null", "us_stock", "auto", "kis", MEMBER_IDS, True))
    cases.append(("brokerType=mock → null", "stock", "auto", "mock", MEMBER_IDS, True))
    return cases


SCENARIOS = _scenarios()


def main() -> int:
    required = [DESKTOP_NOTE_FILE, DESKTOP_CHIPS_FILE, MOBILE_NOTE_FILE, MOBILE_CHIPS_FILE]
    if not all(p.exists() for p in required):
        print("건너뜀 — nxtVenueNote.ts/nxtMemberChips.ts/venuesState.ts 가 한쪽에 없다")
        return 0
    if not shutil.which("node"):
        print("건너뜀 — node 를 PATH 에서 못 찾았다")
        return 0

    desktop_note = _strip_comments(DESKTOP_NOTE_FILE.read_text(encoding="utf-8"))
    desktop_chips = _strip_comments(DESKTOP_CHIPS_FILE.read_text(encoding="utf-8"))
    mobile_note = _strip_comments(MOBILE_NOTE_FILE.read_text(encoding="utf-8"))
    mobile_chips = _strip_comments(MOBILE_CHIPS_FILE.read_text(encoding="utf-8"))

    print("=== 거래소 주문 접수 시간대 경고(nxtVenueNote) 두 벌 대조 ===\n")
    print(
        "  ℹ auto·krx 버튼 글자는 플랫폼마다 다르게 둔다 — 모바일 등록 폼은 짧은 이름"
        "(FORM_LABEL), PC 셀렉트는 긴 이름(VENUE)을 쓰고 각자 회귀 시험이 그것을"
        " 못박는다(스크립트 머리말 참조). 비교 전 서로의 버튼 글자를 중립 토큰으로"
        " 바꾼다.\n"
    )

    try:
        desktop_fn = "\n".join(
            [
                extract_numeric_const(desktop_chips, "NXT_MEMBER_CHIP_CAP"),
                extract_function_source(desktop_chips, "nxtMemberChips"),
                extract_function_source(desktop_chips, "nxtMemberMoreText"),
                extract_function_source(desktop_chips, "nxtMemberListText"),
                extract_function_source(desktop_note, "nxtMemberVerdict"),
                extract_function_source(desktop_note, "nxtVenueNote"),
            ]
        )
        mobile_fn = "\n".join(
            [
                extract_numeric_const(mobile_chips, "NXT_MEMBER_CHIP_CAP"),
                extract_function_source(mobile_chips, "nxtMemberChips"),
                extract_function_source(mobile_chips, "nxtMemberMoreText"),
                extract_function_source(mobile_chips, "nxtMemberListText"),
                extract_function_source(mobile_note, "nxtMemberVerdict"),
                extract_function_source(mobile_note, "nxtVenueNote"),
            ]
        )
    except RuntimeError as exc:
        print(f"  ❌ 함수 추출 중 오류: {exc}")
        return 1

    cases_js = ",\n".join(
        "  [{}, {}]".format(
            json.dumps(
                {
                    "assetClass": asset_class,
                    "venue": venue,
                    "brokerType": broker,
                    "members": members,
                    "membersFailed": members_failed,
                }
            ),
            "id => id",
        )
        for _label, asset_class, venue, broker, members, members_failed in SCENARIOS
    )
    # ★두 플랫폼이 같은 함수 이름(nxtVenueNote 등)을 쓴다★ 한 스코프에 그냥 이어 붙이면
    # 나중에 정의된 쪽(모바일)이 먼저 정의된 쪽(PC)의 내부 호출까지 덮어써 버린다
    # (함수 선언은 호출 시점에 그 스코프의 바인딩을 찾기 때문). 그래서 각자 IIFE 로
    # 스코프를 가둬 서로 안 보이게 한다.
    script = f"""
const pcVenueNote = (function() {{
{desktop_fn}
  return nxtVenueNote;
}})();
const mobVenueNote = (function() {{
{mobile_fn}
  return nxtVenueNote;
}})();
const cases = [
{cases_js}
];
const out = [];
for (const [args, labelSrc] of cases) {{
  const label = eval(labelSrc);
  const pc = pcVenueNote({{ ...args, label }});
  const mob = mobVenueNote({{ ...args, label }});
  out.push({{ pc: pc, mob: mob }});
}}
console.log(JSON.stringify(out));
"""
    try:
        results = json.loads(run_node(script))
    except RuntimeError as exc:
        print(f"  ❌ 함수 실행 중 오류: {exc}")
        return 1

    bad = 0
    for (label, *_rest), r in zip(SCENARIOS, results):
        pc_note, mob_note = r["pc"], r["mob"]
        pc_norm = None if pc_note is None else {
            "tone": pc_note["tone"],
            "text": _normalize_own_labels(pc_note["text"], "pc"),
        }
        mob_norm = None if mob_note is None else {
            "tone": mob_note["tone"],
            "text": _normalize_own_labels(mob_note["text"], "mobile"),
        }
        if pc_norm == mob_norm:
            shown = "null" if pc_norm is None else f"{pc_norm['tone']}: {pc_norm['text']!r}"
            print(f"  ✅ {label}: PC·모바일 동일(버튼 글자 제외) — {shown}")
        else:
            bad += 1
            print(f"  ❌ {label}: PC={pc_norm!r} / 모바일={mob_norm!r}")

    if bad == 0:
        print("\n=== 전부 일치(버튼 글자는 플랫폼별로 둔 채) ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
