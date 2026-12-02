#!/usr/bin/env python
"""고객센터 게시판 「답이 왔는가」 안 읽음 판정 — 데스크톱·모바일 `supportUnread.ts`가
서로 "같은 규칙 한 벌"이라고 스스로 선언하는데(§178 — 두 파일 소스 직접 확인) 대조
스크립트가 0곳이다 (lane:dev 2026-10-26 — Q-092~Q-115 와 같은 "사본" 계열을 더 훑다가
찾았다).

★왜 FAIL 인가 — 모바일 머리말이 스스로 "PC 와 같은 규칙 한 벌" 이라고 못 박았다★
모바일 `:3`: "★PC 와 같은 규칙 한 벌이다★ `alpha-desktop/src/lib/supportUnread.ts` 를
옮겼다. 판정이 두 벌로 갈리면 한쪽만 배지를 켜고 다른 쪽은 안 켜는 일이 생긴다 —
고객은 같은 계정으로 PC 와 폰을 오간다. 다른 것은 **읽음을 어디에 적는가** 하나뿐이다:
PC 는 localStorage, 폰은 AsyncStorage(비동기)다." 이 파일은 어느 기존 스크립트에도
걸려 있지 않았다(scripts/ 전체 grep 으로 직접 확인).

머리말이 스스로 밝힌 "하나만 다르다"는 선언을 뒤집지 않는 자리만 대조한다 — 저장소
접근(동기/비동기)·`SupportSeenLoad`(모바일 전용 `error` 칸)·`loadSupportSeen`/
`readSupportSeenResult` 의 async 래퍼 모양은 머리말이 선언한 차이이므로 제외한다.
대조 대상:
  · `SUPPORT_SEEN_KEY`·`SUPPORT_BADGE_MAX` — 값이 갈리면 두 기기가 같은 localStorage/
    AsyncStorage 키·배지 상한을 쓴다는 전제가 깨진다.
  · `staffCountOf`·`supportUnreadCount`·`supportUnreadBadgeText`·`staffReplySeenValue`·
    `withSeen`·`pruneSeen` — 판정 함수 본문(주석·세미콜론·따옴표·후행 쉼표 정규화 후).
  · 공유 문구 "운영자 답변이 새로 달린 글 ${n}개" — 데스크톱 `supportUnreadTitle`(base
    에 덧붙임)과 모바일 `supportUnreadNote`(단독 줄)가 서로 다른 모양으로 쓰지만, 두
    함수 모두 이 문구는 **글자까지 같다** — 모양이 다른 것은 머리말이 선언한 차이가
    아니라 호출부(도구줄 title vs 설정 화면 note)가 다르기 때문이라 문구만 뽑아 대조.

갈라지면 무엇이 깨지는가: 한쪽 기기만 배지가 늘어나거나(판정 함수 드리프트) 다른
키로 저장해(상수 드리프트) 다른 기기에서 읽은 운영자 답변을 영영 "새 답변"으로
반복해서 알리거나, 반대로 실제로 새로 온 답변을 조용히 감춘다.

  · `alpha-desktop/src/lib/supportUnread.ts`
  · `alpha-mobile/src/lib/supportUnread.ts`

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) — 한쪽만
고치면 나머지가 조용히 옛 로직으로 남는다.

실행: python scripts/check_support_unread_parity.py
종료코드 0 = 대조 대상 전부 같다 / 1 = 갈라졌다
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
DESKTOP = ROOT / "alpha-desktop" / "src" / "lib" / "supportUnread.ts"
MOBILE = ROOT / "alpha-mobile" / "src" / "lib" / "supportUnread.ts"

SHARED_PHRASE = "운영자 답변이 새로 달린 글 ${n}개"

_KEY_RE = re.compile(r"export const SUPPORT_SEEN_KEY\s*=\s*'([^']*)'")
_MAX_RE = re.compile(r"export const SUPPORT_BADGE_MAX\s*=\s*(\d+)")

_FUNCTIONS = [
    "staffCountOf",
    "supportUnreadCount",
    "supportUnreadBadgeText",
    "staffReplySeenValue",
    "withSeen",
    "pruneSeen",
]


def _match(pattern: re.Pattern[str], text: str, path: Path) -> str:
    m = pattern.search(text)
    if not m:
        raise RuntimeError(f"{path}: {pattern.pattern!r} 를 못 찾았다")
    return m.group(1)


def _function_body(text: str, name: str, path: Path) -> str:
    """`function {name}(` 의 매개변수·본문을 중첩 깊이로 추적해 본문만 뽑는다
    (`function`/`export function` 양쪽, 매개변수 안의 객체 타입 리터럴도 흡수)."""
    m = re.search(rf"function\s+{re.escape(name)}\s*\(", text)
    if not m:
        raise RuntimeError(f"{path}: function {name} 을 못 찾았다")
    i = m.end() - 1  # 매개변수 여는 '(' 위치
    depth = 0
    j = i
    while j < len(text):
        c = text[j]
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth == 0:
                break
        j += 1
    else:
        raise RuntimeError(f"{path}: {name} 매개변수 닫는 괄호를 못 찾았다")
    k = text.index("{", j + 1)
    depth = 0
    for p in range(k, len(text)):
        c = text[p]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return text[k + 1:p]
    raise RuntimeError(f"{path}: {name} 본문 닫는 괄호를 못 찾았다")


def _normalize(body: str) -> str:
    body = re.sub(r"/\*.*?\*/", "", body, flags=re.DOTALL)
    lines = []
    for line in body.splitlines():
        idx = line.find("//")
        lines.append(line[:idx] if idx != -1 else line)
    body = "\n".join(lines)
    body = body.replace("'", '"')
    body = body.replace(";", "")
    body = re.sub(r",(\s*[)\]}])", r"\1", body)
    body = re.sub(r"\s+", " ", body)
    body = re.sub(r"([(\[{])\s+", r"\1", body)
    body = re.sub(r"\s+([)\]}])", r"\1", body)
    return body.strip()


def main() -> int:
    if not DESKTOP.exists() or not MOBILE.exists():
        print("건너뜀 — supportUnread.ts 가 한쪽에 없다")
        return 0

    d_text = DESKTOP.read_text(encoding="utf-8")
    m_text = MOBILE.read_text(encoding="utf-8")

    print("=== 고객센터 안 읽음 판정(supportUnread.ts) 두 벌 대조 ===\n")
    bad = 0

    pairs = [
        ("SUPPORT_SEEN_KEY", _match(_KEY_RE, d_text, DESKTOP), _match(_KEY_RE, m_text, MOBILE)),
        ("SUPPORT_BADGE_MAX", _match(_MAX_RE, d_text, DESKTOP), _match(_MAX_RE, m_text, MOBILE)),
    ]
    for name, d_val, m_val in pairs:
        if d_val == m_val:
            print(f"  [OK] {name} 일치 ({d_val!r})")
        else:
            bad += 1
            print(f"  [FAIL] {name} 불일치 — 데스크톱={d_val!r} / 모바일={m_val!r}")

    for fn in _FUNCTIONS:
        d_body = _normalize(_function_body(d_text, fn, DESKTOP))
        m_body = _normalize(_function_body(m_text, fn, MOBILE))
        if d_body == m_body:
            print(f"  [OK] {fn}() 본문 일치(주석·세미콜론 제외)")
        else:
            bad += 1
            print(f"  [FAIL] {fn}() 본문 불일치(주석·세미콜론 제외)")
            print(f"       데스크톱: {d_body}")
            print(f"       모바일:   {m_body}")

    d_has_phrase = SHARED_PHRASE in d_text
    m_has_phrase = SHARED_PHRASE in m_text
    if d_has_phrase and m_has_phrase:
        print(f"  [OK] 공유 문구 {SHARED_PHRASE!r} 양쪽에 있다")
    else:
        bad += 1
        print(f"  [FAIL] 공유 문구 {SHARED_PHRASE!r} — 데스크톱={d_has_phrase} / 모바일={m_has_phrase}")

    if bad == 0:
        print("\n=== 전부 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 파일을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
