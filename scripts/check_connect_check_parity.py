#!/usr/bin/env python
"""거래소 연결 판정(connectCheck) 문구가 데스크톱·모바일에서 글자까지 같은지 대조한다
(lane:dev 2026-10-26, Q-126 · 레인0 직접발굴 — "사본" 계열 추가 탐색, Q-120/121/124 와 같은 패턴).

★왜 FAIL 인가 — 두 파일이 스스로 "같은 벌" 이라고 선언했다★
  · 데스크톱 머리말(`alpha-desktop/src/lib/connectCheck.ts:165-166`):
    "등록 직후와 «다시 확인» 이 같은 갈래를 쓴다 — 문장만 다르다
    (폰 `alpha-mobile/src/lib/connectCheck.balanceReasonBranch` 와 같은 벌)."
  · 데스크톱 `authBlockedVerdict` 바로 위(:470): "PC `lib/connectCheck.authBlockedVerdict`
    와 **글자까지 같다**." (이 문장은 모바일 파일에 있다 — 서로가 서로를 가리킨다.)
(§178 — 추측 아님, 두 파일 소스 직접 확인). 그런데 이 선언을 대조하는 스크립트가
0곳이었다(`grep -rl connectCheck scripts/` 0건).

대조 대상 — Q-126 수용기준 그대로:
  ① `verdictFromCryptoBalance`·`recheckVerdictFromCryptoBalance`·`authBlockedVerdict`
     세 함수가 분기(8갈래 + 인증차단)별로 돌려주는 `title`/`detail` **완전일치**.
     `detail` 은 소스 그대로 비교하지 않는다 — 템플릿 리터럴의 `${...}`와
     `rejectedDetail(...)` 호출을 두 파일이 각자 참조하는 상수(예: 데스크톱
     `COIN_SAID_LABEL`·모바일 인라인 "거래소가 알려 온 사유: ")까지 풀어서
     **실제로 고객이 읽는 글자**로 바꾼 뒤 비교한다. 호출부 함수 이름(예:
     `balanceReadLine`)은 두 파일 다 같은 이름이면 같다고 보고 인자 차이는
     보지 않는다 — 그 함수 자체의 일치는 이 스크립트의 범위 밖이다.
  ② `balanceReasonBranch` 의 `reason → branch` 매핑(조건문 순서까지) 대조.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다).

실행: python scripts/check_connect_check_parity.py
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

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "connectCheck.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "connectCheck.ts"
DESKTOP_SERVER_ERROR_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "serverErrorReason.ts"
DESKTOP_API_ERROR_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "apiErrorText.ts"
MOBILE_API_ERROR_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "apiErrorText.ts"

STRING_RE = r"'((?:\\.|[^'\\])*)'"
TEMPLATE_RE = re.compile(r"`((?:\\.|[^`\\])*)`", re.DOTALL)
INTERP_RE = re.compile(r"\$\{([^{}]*)\}")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def concat_literals(expr: str) -> str:
    return "".join(re.findall(STRING_RE, expr))


def read_top_level_const(text: str, name: str) -> str:
    """`(export )?const NAME = <문자열 리터럴 연결식>` 을 찾아 합쳐서 돌려준다."""
    m = re.search(
        r"(?:export\s+)?const\s+" + re.escape(name) + r"\s*=\s*"
        r"((?:'(?:\\.|[^'\\])*'\s*\+?\s*\n?\s*)+)",
        text,
    )
    if not m:
        raise RuntimeError(f"상수 {name} 를 못 찾았다")
    return concat_literals(m.group(1))


def build_consts(file_text: str, extra: dict[str, str]) -> dict[str, str]:
    """이 파일의 모든 캡스-케이스 최상위 상수 + 다른 파일에서 끌어온 상수(extra)."""
    consts = dict(extra)
    for name in re.findall(r"(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*=", file_text):
        if name in consts:
            continue
        try:
            consts[name] = read_top_level_const(file_text, name)
        except RuntimeError:
            pass
    return consts


def extract_function_body(text: str, name: str) -> str:
    """`export function NAME(` 뒤 첫 `{` 부터 짝이 맞는 `}` 까지(중괄호 깊이 추적)."""
    m = re.search(r"export function\s+" + re.escape(name) + r"\s*\(", text)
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


def _scan_balanced(s: str, open_ch: str, close_ch: str, start: int) -> int:
    """`s[start]`(=open_ch)와 짝이 맞는 close_ch 의 인덱스."""
    depth = 0
    i = start
    while i < len(s):
        if s[i] == open_ch:
            depth += 1
        elif s[i] == close_ch:
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise RuntimeError("짝 맞는 괄호를 못 찾았다")


def extract_cases(func_body: str) -> list[tuple[str, str]]:
    """switch 본문에서 (분기 이름, return 객체 안쪽 텍스트) 쌍을 순서대로 뽑는다."""
    out: list[tuple[str, str]] = []
    for m in re.finditer(r"case\s*'([a-zA-Z_]+)'\s*:|default\s*:", func_body):
        label = m.group(1) or "default"
        rest = func_body[m.end():]
        ret_m = re.search(r"return\s*\{", rest)
        if not ret_m:
            continue
        brace_start = rest.index("{", ret_m.start())
        end = _scan_balanced(rest, "{", "}", brace_start)
        out.append((label, rest[brace_start + 1 : end]))
    return out


def extract_field(obj_text: str, field: str, next_fields: list[str]) -> str:
    """`field:` 뒤부터 다음 최상위 필드 이름(또는 끝)까지를 값으로 본다."""
    m = re.search(field + r"\s*:\s*", obj_text)
    if not m:
        return ""
    rest = obj_text[m.end():]
    end = len(rest)
    for nf in next_fields:
        nm = re.search(r",\s*" + nf + r"\s*:", rest)
        if nm and nm.start() < end:
            end = nm.start()
    value = rest[:end].strip()
    if value.endswith(","):
        value = value[:-1].strip()
    return value


def split_top_level(s: str, sep: str) -> list[str]:
    """괄호·중괄호·따옴표 깊이를 보며 최상위 `sep` 문자로만 가른다."""
    parts: list[str] = []
    depth = 0
    cur: list[str] = []
    in_str: str | None = None
    i = 0
    while i < len(s):
        ch = s[i]
        if in_str:
            cur.append(ch)
            if ch == "\\":
                i += 1
                if i < len(s):
                    cur.append(s[i])
            elif ch == in_str:
                in_str = None
        elif ch in "'\"`":
            in_str = ch
            cur.append(ch)
        elif ch in "([{":
            depth += 1
            cur.append(ch)
        elif ch in ")]}":
            depth -= 1
            cur.append(ch)
        elif ch == sep and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
        i += 1
    if cur:
        parts.append("".join(cur))
    return [p.strip() for p in parts if p.strip()]


def resolve_concat_expr(expr: str, consts: dict[str, str]) -> str:
    """`'a' + IDENT + 'b'` 식을 문자열 하나로 푼다. 모르는 식별자/호출은
    `<expr:…>`/`<call:…>` 꼬리표로 남겨 — 두 파일이 같은 이름을 쓰면 같다고 본다."""
    out = []
    for token in split_top_level(expr, "+"):
        lit = re.fullmatch(STRING_RE, token)
        if lit:
            out.append(lit.group(1))
            continue
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", token):
            out.append(consts.get(token, f"<expr:{token}>"))
            continue
        call = re.match(r"([A-Za-z_][A-Za-z0-9_]*)\s*\(", token)
        if call:
            out.append(f"<call:{call.group(1)}>")
            continue
        out.append(f"<expr:{token}>")
    return "".join(out)


def resolve_template(raw: str, consts: dict[str, str]) -> str | None:
    """백틱 템플릿 리터럴이면 `${...}` 를 상수/호출 꼬리표로 바꿔 합친다."""
    tm = TEMPLATE_RE.fullmatch(raw.strip())
    if not tm:
        return None
    body = tm.group(1)

    def sub(m: re.Match) -> str:
        return resolve_concat_expr(m.group(1).strip(), consts)

    return INTERP_RE.sub(sub, body)


def find_rejected_said_label(file_text: str, consts: dict[str, str]) -> str:
    """`rejectedDetail` 함수 몸 안의, `${said}` 앞에 서는 라벨 문장을 푼다."""
    fm = re.search(
        r"function\s+rejectedDetail\s*\([^)]*\)\s*:\s*string\s*\{(.*?)\n\}",
        file_text,
        re.DOTALL,
    )
    if not fm:
        raise RuntimeError("rejectedDetail 함수 본문을 못 찾았다")
    tm = TEMPLATE_RE.search(fm.group(1))
    if not tm:
        raise RuntimeError("rejectedDetail 안의 said 템플릿을 못 찾았다")
    before_said = tm.group(1).split("${said}")[0]
    return INTERP_RE.sub(lambda m: resolve_concat_expr(m.group(1).strip(), consts), before_said)


def resolve_rejected_call(
    call_expr: str, file_text: str, consts: dict[str, str]
) -> str | None:
    """`rejectedDetail(...)` 호출이면 (said 라벨 + 점검표) 를 한 문장으로 합친다."""
    m = re.match(r"rejectedDetail\s*\((.*)\)\s*$", call_expr.strip(), re.DOTALL)
    if not m:
        return None
    args = split_top_level(m.group(1), ",")
    if len(args) >= 2:
        checklist_expr = args[1]
    else:
        dm = re.search(
            r"function\s+rejectedDetail\s*\([^)]*checklist[^=]*=\s*"
            r"([A-Za-z_][A-Za-z0-9_]*)",
            file_text,
        )
        if not dm:
            raise RuntimeError("rejectedDetail 기본 checklist 를 못 찾았다")
        checklist_expr = dm.group(1)
    checklist = resolve_concat_expr(checklist_expr, consts)
    said_label = find_rejected_said_label(file_text, consts)
    return f"[said-label]{said_label}[/said-label]<SAID> {checklist}"


def normalize_detail(expr: str, file_text: str, consts: dict[str, str]) -> str:
    templ = resolve_template(expr, consts)
    if templ is not None:
        return templ
    if re.match(r"rejectedDetail\s*\(", expr.strip()):
        rej = resolve_rejected_call(expr, file_text, consts)
        if rej is not None:
            return rej
    return resolve_concat_expr(expr, consts)


def read_branches(
    path: Path, func_name: str, consts: dict[str, str]
) -> list[tuple[str, str, str]]:
    text = read(path)
    body = extract_function_body(text, func_name)
    out = []
    for label, obj_text in extract_cases(body):
        title_raw = extract_field(obj_text, "title", ["detail"])
        detail_raw = extract_field(obj_text, "detail", [])
        title = resolve_concat_expr(title_raw, consts)
        detail = normalize_detail(detail_raw, text, consts)
        out.append((label, title, detail))
    return out


def read_auth_blocked(path: Path, consts: dict[str, str]) -> tuple[str, str]:
    text = read(path)
    body = extract_function_body(text, "authBlockedVerdict")
    ret_m = re.search(r"return\s*\{", body)
    if not ret_m:
        raise RuntimeError("authBlockedVerdict 의 return 객체를 못 찾았다")
    brace_start = body.index("{", ret_m.start())
    end = _scan_balanced(body, "{", "}", brace_start)
    obj_text = body[brace_start + 1 : end]
    title_raw = extract_field(obj_text, "title", ["detail"])
    detail_raw = extract_field(obj_text, "detail", [])
    title = resolve_concat_expr(title_raw, consts)
    detail = normalize_detail(detail_raw, text, consts)
    return title, detail


def read_balance_reason_branch(path: Path) -> tuple[list[tuple[str, str]], str | None]:
    text = read(path)
    body = extract_function_body(text, "balanceReasonBranch")
    rules: list[tuple[str, str]] = []
    default: str | None = None
    for line in (ln.strip() for ln in body.splitlines()):
        m = re.match(r"if\s*\((.*)\)\s*return\s*'([a-z_]+)'", line)
        if m:
            cond = re.sub(r"\s+", " ", m.group(1).strip())
            rules.append((cond, m.group(2)))
            continue
        m2 = re.match(r"return\s*'([a-z_]+)'\s*;?\s*$", line)
        if m2 and default is None:
            default = m2.group(1)
    return rules, default


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists():
        print("건너뜀 — connectCheck.ts 가 한쪽에 없다")
        return 0

    desktop_text = read(DESKTOP_FILE)
    mobile_text = read(MOBILE_FILE)

    desktop_consts = build_consts(
        desktop_text,
        {
            "COIN_SAID_LABEL": read_top_level_const(
                read(DESKTOP_SERVER_ERROR_FILE), "COIN_SAID_LABEL"
            ),
            "NOT_LOGGED_IN_ACTION_TEXT": read_top_level_const(
                read(DESKTOP_API_ERROR_FILE), "NOT_LOGGED_IN_ACTION_TEXT"
            ),
        },
    )
    mobile_consts = build_consts(
        mobile_text,
        {
            "NOT_LOGGED_IN_ACTION_TEXT": read_top_level_const(
                read(MOBILE_API_ERROR_FILE), "NOT_LOGGED_IN_ACTION_TEXT"
            ),
        },
    )

    bad = 0

    print("=== 거래소 연결 판정(connectCheck) 두 벌 대조 ===\n")

    for func in ("verdictFromCryptoBalance", "recheckVerdictFromCryptoBalance"):
        d = read_branches(DESKTOP_FILE, func, desktop_consts)
        m = read_branches(MOBILE_FILE, func, mobile_consts)
        if len(d) != len(m):
            bad += 1
            print(f"  ❌ {func}: 분기 수가 다르다 — 데스크톱 {len(d)}개 / 모바일 {len(m)}개")
            continue
        func_bad = 0
        for (dl, dt, dd), (ml, mt, md) in zip(d, m):
            if dl != ml:
                func_bad += 1
                print(f"  ❌ {func}: 분기 이름 순서가 갈라졌다 — {dl!r} vs {ml!r}")
                continue
            if dt != mt:
                func_bad += 1
                print(f"  ❌ {func}[{dl}] title 갈라짐")
                print(f"       데스크톱={dt!r}")
                print(f"       모바일 ={mt!r}")
            if dd != md:
                func_bad += 1
                print(f"  ❌ {func}[{dl}] detail 갈라짐")
                print(f"       데스크톱={dd!r}")
                print(f"       모바일 ={md!r}")
        if func_bad == 0:
            print(f"  ✅ {func}: {len(d)}개 분기 전부 일치")
        bad += func_bad

    dt, dd = read_auth_blocked(DESKTOP_FILE, desktop_consts)
    mt, md = read_auth_blocked(MOBILE_FILE, mobile_consts)
    if (dt, dd) == (mt, md):
        print("  ✅ authBlockedVerdict: title/detail 일치")
    else:
        bad += 1
        print("  ❌ authBlockedVerdict 갈라짐")
        if dt != mt:
            print(f"       title 데스크톱={dt!r} / 모바일={mt!r}")
        if dd != md:
            print(f"       detail 데스크톱={dd!r} / 모바일={md!r}")

    d_rules, d_default = read_balance_reason_branch(DESKTOP_FILE)
    m_rules, m_default = read_balance_reason_branch(MOBILE_FILE)
    if d_rules == m_rules and d_default == m_default:
        print(f"  ✅ balanceReasonBranch: 매핑 {len(d_rules)}건 + 기본값 일치")
    else:
        bad += 1
        print("  ❌ balanceReasonBranch 매핑 갈라짐")
        print(f"       데스크톱 rules={d_rules!r} default={d_default!r}")
        print(f"       모바일  rules={m_rules!r} default={m_default!r}")

    if bad == 0:
        print("\n=== 전부 일치 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
