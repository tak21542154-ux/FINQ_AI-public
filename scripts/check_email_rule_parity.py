#!/usr/bin/env python
"""이메일 형식 규칙(`emailRule.ts`) 백엔드+데스크톱+모바일+웹트레이딩 네 벌이
정규식·자릿수·안내 문장까지 글자 그대로 같은지 대조한다 (lane:dev 2026-10-26
신규 발굴 — Q-087~Q-109 "사본" 계열 탐색의 다음 자리).

★왜 FAIL 인가 — 네 벌이 스스로 "같다" 고 선언했다★
데스크톱 `alpha-desktop/src/lib/emailRule.ts` 머리말: 「이 파일의 정규식·자릿수·
문장은 그것과 ★글자 하나까지 같고★, 어긋남 시험이 세 파일(백엔드·폰·웹)을 읽어
견주므로 갈라지는 날 깨진다」. 모바일·웹트레이딩 머리말도 각각 같은 말을 한다
(§178 — 추측 아님, 네 파일 소스 직접 확인).

실제로 그 "어긋남 시험"은 이미 **세 벌 존재**한다 —
  · `alpha-desktop/src/lib/emailRule.test.ts`      (vitest, 백엔드 소스 직접 읽어 대조)
  · `alpha-mobile/src/lib/emailRule.test.ts`        (vitest, 백엔드 소스 직접 읽어 대조)
  · `alpha-web-trading/__tests__/emailRule.contract.test.mjs`  (`node --test`, 백엔드 소스 직접 읽어 대조)
데스크톱·모바일 vitest 는 각 `npm test` 게이트에 물려 있지만, 웹트레이징의
`node --test` 는 **이 저장소의 어느 커밋 게이트에도 안 물려 있다**(CLAUDE.md
검증 게이트는 백엔드 pytest·프론트 tsc/build·데스크톱 vitest 뿐 — 웹은 없다).
그리고 세 시험은 전부 "자기 파일 ↔ 백엔드"만 보고 **서로를 보지 않는다** — 데스크톱과
웹트레이딩이 같은 `EMAIL_WHY_NOTICE`(마이페이지 이메일 변경 · 무료체험 신청서가
같은 문구를 쓴다고 각 머리말이 선언)인지 교차 대조하는 자리는 이 저장소 어디에도
없었다(`check_all.py` 기존 48개 포함 전부 grep — 0건).

갈라지면 무엇이 깨지는가: 백엔드가 정규식·자릿수·안내문을 고쳐도 데스크톱·모바일
vitest 는 각자 백엔드를 다시 읽어 금방 깨지지만, 웹트레이딩은 `node --test` 를 손으로
돌리지 않는 한 **조용히 낡은 채로** 남는다 — 무료체험 신청서가 서버와 다른 형식을
받아주거나(너무 느슨) 멀쩡한 주소를 막는(너무 엄격) 쪽으로 갈라질 수 있다. 또한
데스크톱·웹이 "같은 벌"이라 선언한 `EMAIL_WHY_NOTICE` 가 한쪽만 바뀌면, 같은 안내를
마이페이지 이메일 변경 창과 무료체험 신청서가 다른 말로 하게 된다.

  · 백엔드  `alpha-backend/app/services/lead_spam_guard.py`
            EMAIL_MAX_LEN · EMAIL_RE · EMAIL_FORMAT_NOTICE · EMAIL_TOO_LONG_NOTICE ·
            EMAIL_WHY_NOTICE · EMAIL_WHY_SIGNUP_NOTICE
  · 데스크톱 `alpha-desktop/src/lib/emailRule.ts`     (…· EMAIL_WHY_NOTICE)
  · 웹트레이딩 `alpha-web-trading/src/lib/emailRule.ts` (…· EMAIL_WHY_NOTICE)
  · 모바일  `alpha-mobile/src/lib/emailRule.ts`        (…· EMAIL_WHY_SIGNUP_NOTICE — 가입 전용,
            다르게 쓰기로 세 머리말이 합의한 자리라 대조에서 뺀다)

실행: python scripts/check_email_rule_parity.py
종료코드 0 = 네 벌이 같다(또는 건너뜀) / 1 = 갈라졌다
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

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "lead_spam_guard.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "emailRule.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "emailRule.ts"
WEB_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "emailRule.ts"


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _paren_block(text: str, anchor: str) -> str:
    """`anchor` 뒤 첫 '(' 부터 짝이 맞는 ')' 까지를 그대로 잘라낸다."""
    start = text.index(anchor)
    open_at = text.index("(", start)
    depth = 0
    for i in range(open_at, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return text[open_at : i + 1]
    raise RuntimeError(f"{anchor}: 짝 맞는 ')' 를 못 찾았다")


def _quoted_concat(block: str) -> str:
    """괄호 블록 안의 모든 `"..."` 조각을 순서대로 이어 붙인다 (python 암묵 결합 재현)."""
    return "".join(m.group(1) for m in re.finditer(r'"([^"]*)"', block))


def read_backend() -> dict[str, object]:
    text = read(BACKEND_FILE)

    m = re.search(r"^EMAIL_MAX_LEN = (\d+)$", text, re.M)
    if not m:
        raise RuntimeError("백엔드: EMAIL_MAX_LEN 을 못 찾았다")
    max_len = int(m.group(1))

    re_block = _paren_block(text, "EMAIL_RE = re.compile(")
    regex_source = "".join(m.group(1) for m in re.finditer(r'r"([^"]*)"', re_block))
    if not regex_source:
        raise RuntimeError("백엔드: EMAIL_RE 패턴을 못 찾았다")

    def pick(name: str) -> str:
        # EMAIL_WHY_NOTICE·EMAIL_WHY_SIGNUP_NOTICE 는 늘 `NAME = (\n "..." \n)` 꼴이다
        # (한 줄짜리든 암묵결합 두 줄짜리든) — 괄호 블록을 그대로 이어 붙인다.
        if f"{name} = (" in text:
            block = _paren_block(text, f"{name} = (")
            return _quoted_concat(block)
        mm = re.search(r"^" + re.escape(name) + r' = "([^"]*)"', text, re.M)
        if not mm:
            raise RuntimeError(f"백엔드: {name} 를 못 찾았다")
        return mm.group(1)

    too_long_m = re.search(r'^EMAIL_TOO_LONG_NOTICE = f"([^"]*)"$', text, re.M)
    if not too_long_m:
        raise RuntimeError("백엔드: EMAIL_TOO_LONG_NOTICE 를 못 찾았다")
    too_long = too_long_m.group(1).replace("{EMAIL_MAX_LEN}", str(max_len))

    return {
        "EMAIL_MAX_LEN": max_len,
        "EMAIL_RE": regex_source,
        "EMAIL_FORMAT_NOTICE": pick("EMAIL_FORMAT_NOTICE"),
        "EMAIL_TOO_LONG_NOTICE": too_long,
        "EMAIL_WHY_NOTICE": pick("EMAIL_WHY_NOTICE"),
        "EMAIL_WHY_SIGNUP_NOTICE": pick("EMAIL_WHY_SIGNUP_NOTICE"),
    }


def read_ts(path: Path, why_name: str) -> dict[str, object]:
    text = read(path)

    m = re.search(r"EMAIL_MAX_LEN\s*=\s*(\d+)", text)
    if not m:
        raise RuntimeError(f"{path.name}: EMAIL_MAX_LEN 을 못 찾았다")
    max_len = int(m.group(1))

    m = re.search(r"EMAIL_RE\s*=\s*\n?\s*/((?:\\.|[^/\\\n])*)/", text)
    if not m:
        raise RuntimeError(f"{path.name}: EMAIL_RE 패턴을 못 찾았다")
    regex_source = m.group(1)

    def pick_quoted(name: str) -> str:
        mm = re.search(name + r"\s*=\s*\n?\s*['\"]([^'\"]*)['\"]", text)
        if not mm:
            raise RuntimeError(f"{path.name}: {name} 를 못 찾았다")
        return mm.group(1)

    m = re.search(r"EMAIL_TOO_LONG_NOTICE\s*=\s*\n?\s*`([^`]*)`", text)
    if not m:
        raise RuntimeError(f"{path.name}: EMAIL_TOO_LONG_NOTICE 를 못 찾았다")
    too_long = m.group(1).replace("${EMAIL_MAX_LEN}", str(max_len))

    return {
        "EMAIL_MAX_LEN": max_len,
        "EMAIL_RE": regex_source,
        "EMAIL_FORMAT_NOTICE": pick_quoted("EMAIL_FORMAT_NOTICE"),
        "EMAIL_TOO_LONG_NOTICE": too_long,
        why_name: pick_quoted(why_name),
    }


def main() -> int:
    for path in (BACKEND_FILE, DESKTOP_FILE, MOBILE_FILE, WEB_FILE):
        if not path.exists():
            print(f"건너뜀 — {path} 가 없다")
            return 0

    backend = read_backend()
    desktop = read_ts(DESKTOP_FILE, "EMAIL_WHY_NOTICE")
    mobile = read_ts(MOBILE_FILE, "EMAIL_WHY_SIGNUP_NOTICE")
    web = read_ts(WEB_FILE, "EMAIL_WHY_NOTICE")

    print("=== 이메일 형식 규칙(emailRule) 네 벌 대조 ===\n")

    bad = 0

    # 네 벌이 전부 같아야 하는 칸 (가입용 두 번째 안내문은 제외).
    shared_fields = ("EMAIL_MAX_LEN", "EMAIL_RE", "EMAIL_FORMAT_NOTICE", "EMAIL_TOO_LONG_NOTICE")
    sources = {
        "백엔드 lead_spam_guard.py": backend,
        "데스크톱 emailRule.ts": desktop,
        "모바일 emailRule.ts": mobile,
        "웹트레이딩 emailRule.ts": web,
    }
    for field in shared_fields:
        values = {label: src[field] for label, src in sources.items()}
        base_label, base_val = next(iter(values.items()))
        for label, val in list(values.items())[1:]:
            if val != base_val:
                bad += 1
                print(f"  ❌ {field} 가 갈라졌다")
                print(f"       {base_label}={base_val!r}")
                print(f"       {label}={val!r}")

    # 「왜 필요한가」 둘째 문장 — 마이페이지(이메일 변경)·무료체험 신청서는 같은 벌,
    # 가입(signup)은 다르게 쓰기로 세 머리말이 합의한 자리라 따로 견준다.
    if backend["EMAIL_WHY_NOTICE"] != desktop["EMAIL_WHY_NOTICE"]:
        bad += 1
        print("  ❌ EMAIL_WHY_NOTICE 가 백엔드↔데스크톱에서 갈라졌다")
        print(f"       백엔드  ={backend['EMAIL_WHY_NOTICE']!r}")
        print(f"       데스크톱={desktop['EMAIL_WHY_NOTICE']!r}")
    if backend["EMAIL_WHY_NOTICE"] != web["EMAIL_WHY_NOTICE"]:
        bad += 1
        print("  ❌ EMAIL_WHY_NOTICE 가 백엔드↔웹트레이딩에서 갈라졌다")
        print(f"       백엔드    ={backend['EMAIL_WHY_NOTICE']!r}")
        print(f"       웹트레이딩={web['EMAIL_WHY_NOTICE']!r}")
    if backend["EMAIL_WHY_SIGNUP_NOTICE"] != mobile["EMAIL_WHY_SIGNUP_NOTICE"]:
        bad += 1
        print("  ❌ EMAIL_WHY_SIGNUP_NOTICE 가 백엔드↔모바일에서 갈라졌다")
        print(f"       백엔드={backend['EMAIL_WHY_SIGNUP_NOTICE']!r}")
        print(f"       모바일={mobile['EMAIL_WHY_SIGNUP_NOTICE']!r}")

    if bad == 0:
        print(
            "  ✅ 네 벌이 같다 (EMAIL_MAX_LEN·EMAIL_RE·EMAIL_FORMAT_NOTICE·"
            "EMAIL_TOO_LONG_NOTICE 공통 + EMAIL_WHY_NOTICE 백엔드/데스크톱/웹 + "
            "EMAIL_WHY_SIGNUP_NOTICE 백엔드/모바일)"
        )
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 관련된 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
