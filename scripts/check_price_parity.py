#!/usr/bin/env python
"""가격 불일치(과금 사고)를 자동 검출한다 (Q-003, 2026-10-23).

── 왜 이 검사가 생겼나 ──────────────────────────────────────────────────────
요금을 아는 곳은 적어도 넷이다 — 백엔드 `LICENSE_PRICES`(결제 실제 금액),
카페24 내부 어드민(`adm/alpha_revenue.php` — 결제 등록 화면에 등급·금액을
**손으로** 적어 둔 선택지), 공개 랜딩(`finqai.php` 요금표), 데스크톱·모바일
앱. 한쪽을 고치고 다른 쪽을 잊으면 **과금 사고**다 — 고객에게 보여준 금액과
실제로 받는 금액이 달라진다.

★실측(2026-10-23)★
  · 백엔드 `LICENSE_PRICES` 는 gold/platinum/diamond 세 등급에 숫자가 있다.
  · `adm/alpha_revenue.php` 는 그 세 등급·금액을 **손으로** 다시 적어 놓았다
    (`<option value="gold">🥇 골드 (500만원)</option>` 식) — 백엔드를 참조하지
    않는다. 지금은 값이 같지만 한쪽만 바뀌면 조용히 갈라진다.
  · 공개 랜딩(`finqai.php` `.plans`)은 **등급 이름도, 숫자도 다르다** — 무료체험
    /스탠다드/프리미엄이고 유료 두 단은 금액 자체가 없다(「문의」). 이건 설계상
    의도(월정액 대신 상담 유도)이므로 "불일치"로 틀리다고 보기보다, **대조할
    숫자가 없다**는 사실을 그대로 보여준다.
  · 데스크톱·모바일은 가격을 하드코딩하지 않는다 — `GET /api/payment/prices`
    를 그대로 읽어 그린다(`licensePriceNotice.ts` 양쪽). 그래서 앱 쪼에서
    생기는 가격 불일치는 **구조적으로 없다** — 이 검사가 확인하는 것은
    "그 사실이 아직도 맞는지"(하드코딩이 새로 생기지 않았는지) 다.

★무엇을 실패로 치지 않나★ 공개 랜딩이 금액을 안 보여주는 것은 설계고,
어드민 손으로 적은 값이 지금 맞는 것도 사실이다. 그래서 이 검사는 **표를
출력하고 WARN 만 남긴다** — 실패(종료코드 1)로 커밋을 막지 않는다. 최종
판단(통일할지, 그대로 둘지)은 토니 몫이다(`.ai-team/QUEUE.md` B-1 류).

실행: python scripts/check_price_parity.py
종료코드: 항상 0(진단 전용) — 불일치는 WARN 으로만 표시.
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001 — 파이프·리다이렉트 등 reconfigure 가 없는 스트림
    pass

ROOT = Path(__file__).resolve().parents[1]

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "virtual_account.py"
ADMIN_REVENUE_FILE = ROOT / "_homepage_cafe24" / "adm" / "alpha_revenue.php"
LANDING_FILE = ROOT / "_homepage_cafe24" / "finqai.php"

# 데스크톱·모바일은 가격을 하드코딩하지 않는다(실측) — 그래도 새로 생기는지
# 매 회차 확인한다. 테스트 파일은 백엔드 값을 고정값으로 쓰므로 대상에서 뺀다.
APP_SRC_DIRS = [
    ROOT / "alpha-desktop" / "src",
    ROOT / "alpha-mobile" / "src",
    ROOT / "alpha-mobile" / "app",
]


def backend_prices() -> dict[str, int]:
    """`LICENSE_PRICES = {...}` 딥을 AST 로 읽는다(주석·표기 방식에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id == "LICENSE_PRICES":
                return ast.literal_eval(node.value)
    raise RuntimeError(f"{BACKEND_FILE}: LICENSE_PRICES 를 못 찾았다")


def admin_revenue_prices() -> dict[str, int]:
    """카페24 어드민 결제등록 화면의 손으로 적은 등급·금액 선택지."""
    text = ADMIN_REVENUE_FILE.read_text(encoding="utf-8", errors="replace")
    out: dict[str, int] = {}
    for grade, man in re.findall(
        r'<option value="(\w+)">[^<(]*\(([\d,]+)\s*만원\)</option>', text
    ):
        out[grade] = int(man.replace(",", "")) * 10_000
    return out


def landing_plan_prices() -> list[tuple[str, str]]:
    """공개 랜딩 `.plan` 카드의 (요금제명, 가격문구) — 숫자 없으면 그 문구 그대로."""
    text = LANDING_FILE.read_text(encoding="utf-8", errors="replace")
    rows = []
    for name, price_html in re.findall(
        r'<div class="plan[^"]*">.*?<h3>([^<]+)</h3><div class="price">([^<]+)', text
    ):
        rows.append((name.strip(), price_html.strip()))
    return rows


_COMMENT_PREFIXES = ("//", "*", "/*", "{/*")


def _is_comment_line(line: str) -> bool:
    s = line.strip()
    return s.startswith(_COMMENT_PREFIXES)


def app_hardcoded_amount_hits(amounts: set[int]) -> list[tuple[Path, int, str]]:
    """데스크톱·모바일 **프로덕션** 소스에 금액이 글자로 박혀 있는지(주석·시험 제외)."""
    needles = {f"{a:,}" for a in amounts}
    hits: list[tuple[Path, int, str]] = []
    for base in APP_SRC_DIRS:
        if not base.exists():
            continue
        for path in base.rglob("*.ts*"):
            if path.name.endswith(".test.ts") or path.name.endswith(".test.tsx"):
                continue
            try:
                lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
            except Exception:  # noqa: BLE001
                continue
            for i, line in enumerate(lines, 1):
                if _is_comment_line(line):
                    continue
                if any(n in line for n in needles):
                    hits.append((path, i, line.strip()))
    return hits


def main() -> int:
    backend = backend_prices()
    admin = admin_revenue_prices()
    landing = landing_plan_prices()
    app_hits = app_hardcoded_amount_hits(set(backend.values()))

    print("=== 가격 불일치 대조 (Q-003) ===\n")

    print("-- 1) 백엔드 LICENSE_PRICES ↔ 카페24 어드민 결제등록 선택지 --")
    warn = 0
    grades = sorted(set(backend) | set(admin))
    print(f"{'등급':<10}{'백엔드':>14}{'어드민(손입력)':>18}  판정")
    for g in grades:
        b = backend.get(g)
        a = admin.get(g)
        if b is None:
            verdict = "⚠️ 백엔드에 없는 등급 — 어드민이 지어낸 값"
            warn += 1
        elif a is None:
            verdict = "⚠️ 어드민 선택지에 없음 — 해당 등급 결제등록 불가"
            warn += 1
        elif b == a:
            verdict = "✅ 일치"
        else:
            verdict = f"❌ 불일치({b:,} ≠ {a:,})"
            warn += 1
        print(f"{g:<10}{(f'{b:,}' if b is not None else '—'):>14}"
              f"{(f'{a:,}' if a is not None else '—'):>18}  {verdict}")

    print("\n-- 2) 공개 랜딩 요금표(.plans) — 등급명·숫자가 백엔드와 다른 체계다 --")
    if not landing:
        print("⚠️ 요금 카드를 못 찾았다 — finqai.php 의 `.plan` 마크업이 바뀌었는지 확인.")
        warn += 1
    for name, price_text in landing:
        has_number = bool(re.search(r"[\d,]+\s*원", price_text))
        tag = "숫자 표기" if has_number else "숫자 없음(상담 유도) — 대조 불가"
        print(f"  · {name}: 「{price_text}」 — {tag}")
    print("  ※ 백엔드 등급(gold/platinum/diamond)과 랜딩 요금제명(무료체험/스탠다드/"
          "프리미엄)이 다른 체계다 — 이름을 맞출지는 코드가 결정할 일이 아니다.")

    print("\n-- 3) 데스크톱·모바일 — 가격 하드코딩 여부 --")
    if app_hits:
        print(f"⚠️ 프로덕션 코드에 백엔드 금액이 글자로 박혀 있다({len(app_hits)}건) — "
              "API 응답과 갈라질 수 있다.")
        for path, lineno, line in app_hits[:20]:
            print(f"   {path.relative_to(ROOT)}:{lineno}: {line}")
        warn += 1
    else:
        print("✅ 하드코딩 없음 — 양쪽 다 `GET /api/payment/prices` 를 그대로 그린다"
              "(licensePriceNotice.ts).")

    print(f"\n=== 요약: WARN {warn}건 (실패 처리 안 함 — 토니 결정 대기) ===")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
