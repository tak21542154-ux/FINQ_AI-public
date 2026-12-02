#!/usr/bin/env python
"""앱 «안»에서 결제가 일어나지 않는지 본다 (2026-09-17).

── 왜 이 검사가 생겼나 ────────────────────────────────────────────────────
원스토어 등록 문구(`alpha-mobile/assets/onestore/00_입력문구.md`)에 **인앱결제
「없음」**이라고 적어서 낸다. 원스토어는 앱 안에서 결제가 일어나면 인앱결제 SDK 를
요구하므로 이 칸이 틀리면 **반려 사유**다. 반대로 「포함」이라고 적으면 없는 의무를
스스로 걸어 놓는다(옛 문구가 실제로 그렇게 적혀 있었고 2026-09-17 에 고쳤다).

★그 선언의 근거는 «실측» 이지 설계가 아니다★ 지금은 0곳이지만, 누군가 결제 버튼
하나를 붙이는 순간 제출한 문구가 거짓이 된다. 그때 아무도 모른다 — 문구는 코드와
달리 아무도 안 돌려 본다. 그 자리를 이 검사가 막는다.

── 2026-09-17 실측(이 검사를 만들 때의 상태) ─────────────────────────────
  · 인앱결제·PG SDK 의존성 — 폰·PC **0건**
  · 결제를 «일으키는» 호출(POST/PUT) — 폰·PC **0곳**
  · PC 「증권사 추가」 결제창(`PaymentModal.tsx`)은 **네트워크 호출이 한 줄도 없다**
    (과거의 「결제하기(모의)」 가짜 성공 버튼은 이미 제거돼 있었다)
  · 폰이 부르는 결제 라우트는 **읽기 둘뿐** — `GET /api/payment/prices`·`/plans`
    (요금을 «보여 주는» 것은 결제가 아니다)

── 무엇을 재나 ───────────────────────────────────────────────────────────
심사 대상인 **폰·PC 만** 본다. 어드민(`alpha-admin-web`)은 운영자 도구라 대상이
아니다 — 거기 있는 `POST /api/payment/manual-extend` 는 **운영자 수기 연장**이지
고객 인앱결제가 아니다. 백엔드도 대상이 아니다(앱 «안» 이 아니다).

★인용·기록은 막지 않는다★ 「예전에 이런 버튼이 있었다」를 적는 주석까지 막으면
경위를 못 남긴다. 주석은 애초에 훑지 않고, 부득이한 코드 자리는 줄 끝에
   // 인앱결제-허용: <이유>
표식을 달면 지나간다. ★표식은 «명시» 여야 한다★ 눈치 규칙은 다음 사람이 모른 채
통과시킨다.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # 파이프·리다이렉트 등
    pass

ROOT = Path(__file__).resolve().parents[1]

#: 원스토어에 내는 앱 둘. 어드민·백엔드는 「앱 안」이 아니다.
TARGETS = [
    ROOT / "alpha-mobile" / "src",
    ROOT / "alpha-mobile" / "app",
    ROOT / "alpha-desktop" / "src",
]
MANIFESTS = [
    ROOT / "alpha-mobile" / "package.json",
    ROOT / "alpha-desktop" / "package.json",
]

#: 인앱결제·PG 결제 SDK. 하나라도 들어오면 「없음」 선언이 깨진다.
BANNED_DEPS = (
    "react-native-iap", "expo-in-app-purchases", "react-native-billing",
    "cordova-plugin-purchase", "@tosspayments", "tosspayments",
    "iamport", "portone", "nicepay", "inicis", "kcp-",
)

#: 결제를 «일으키는» 호출. 읽기(GET prices/plans)는 결제가 아니라 안내다.
PAY_CALL = re.compile(
    r"""\.(post|put)\s*[<(][^)]*?(payment|billing|checkout|virtual-account)""",
    re.I | re.S,
)

EXEMPT = re.compile(r"//\s*인앱결제-허용(?::[^\n]*)?")


def _strip_comments(src: str) -> str:
    """주석은 훑지 않는다 — 「예전에 이랬다」는 기록을 막으면 경위를 못 남긴다."""
    src = re.sub(r"/\*[\s\S]*?\*/", "", src)
    return re.sub(r"^\s*//.*$", "", src, flags=re.M)


def _files() -> list[Path]:
    out: list[Path] = []
    for d in TARGETS:
        if not d.exists():
            continue
        for p in d.rglob("*"):
            if p.suffix in (".ts", ".tsx") and ".test." not in p.name:
                out.append(p)
    return sorted(out)


def main() -> int:
    files = _files()
    # ★「0건」을 말하기 전에 «읽었는가» 를 먼저 못질한다★
    if len(files) < 100:
        print(f"\n  ★앱 소스를 못 읽었다★ 훑은 파일 {len(files)}개 — 경로가 바뀌었나?")
        print(f"  대상: {', '.join(str(d.relative_to(ROOT)) for d in TARGETS)}")
        return 1

    hits: list[str] = []
    exempted = 0

    for m in MANIFESTS:
        if not m.exists():
            print(f"\n  ★{m.relative_to(ROOT)} 가 없다★")
            return 1
        text = m.read_text(encoding="utf-8").lower()
        for dep in BANNED_DEPS:
            if dep in text:
                hits.append(f"  {m.relative_to(ROOT)}  결제 SDK 의존성 「{dep}」")

    for f in files:
        live = _strip_comments(f.read_text(encoding="utf-8", errors="replace"))
        for line_no, raw in enumerate(live.split("\n"), 1):
            if not PAY_CALL.search(raw):
                continue
            if EXEMPT.search(raw):
                exempted += 1
                continue
            hits.append(f"  {f.relative_to(ROOT)}:{line_no}  {raw.strip()[:90]}")

    print(f"  앱 소스 {len(files)}개 · manifest {len(MANIFESTS)}개 검사 "
          f"· 표식으로 넘어간 것 {exempted}건")

    if hits:
        print("\n  ★앱 «안» 에서 결제가 일어날 수 있다 — 원스토어 「인앱결제 없음」 선언이 깨진다★")
        for h in hits:
            print(h)
        print(
            "\n  원스토어는 앱 안 결제에 인앱결제 SDK 를 요구한다. 결제는 앱 밖"
            "(상담·계좌이체)에서 이뤄지는 것이 지금의 구성이다.\n"
            "  정말로 앱 안 결제를 넣는 것이라면 `store_metadata/onestore.md` 와"
            " `assets/onestore/00_입력문구.md` 의 「인앱결제」 칸을 함께 고쳐라.\n"
            "  결제가 아닌데 걸린 것이라면 줄 끝에 `// 인앱결제-허용: 이유` 를 달아라."
        )
        return 1

    print("  앱 안 결제 호출 없음 — 원스토어 「인앱결제 없음」 선언과 일치")
    return 0


if __name__ == "__main__":
    sys.exit(main())
