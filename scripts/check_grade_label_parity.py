#!/usr/bin/env python
"""등급 이름표 네 벌(백엔드·데스크톱·모바일·어드민웹)이 같은 키에 같은 한글 이름을 쓰는지
대조한다 (lane:dev 2026-10-25, BACKLOG P00 ᵈʳᵛ-ᵃⁱᵃᶜˡᵃᵇᵉˡ¹ 계열이 가리키는 「등급 이름」
축 — `check_broker_label_parity.py`·`check_price_parity.py` 와 같은 자리에 있던
빈 칸이다).

★왜★ `alpha-backend/app/services/grade_names.py` 가 등급 한글 이름의 단일 정본이라고
적어 두었지만(`deposit_telegram_bot`·`weekly_report` 는 이미 거기서 import 한다),
데스크톱·모바일의 `licensePriceNotice.ts` 는 **같은 세 등급(gold/platinum/diamond)을
각자 다시 적어 둔 사본**이다(서로 import 하지 않는다) — 빗썸·코인원이 한쪽만
고쳐져 갈린 선례(`check_broker_label_parity.py` 머리말)와 같은 모양이다.

★2026-10-25 추가 — 어드민웹 네 번째 사본★ `alpha-admin-web/.../LicenseExtendModal.tsx`
의 `GRADES` 배열도 머리말에서 스스로 "등급 → 백엔드 GRADE_TO_LICENSE_TYPE /
LICENSE_PRICES 와 같은 어휘"라고 선언하는데(`:18`), 이 대조에는 0건이었다 — 세 벌만
보고 있었다. 지금은 세 벌 모두 「다이아」로 일치하지만, 사본인 이상 다음에 한쪽만
고쳐지면 갈린다(WARN 전용인 이유도 같다).

  · `alpha-backend/app/services/grade_names.py`         `GRADE_NAMES`  (키 → 이름, 7+1칸)
  · `alpha-desktop/src/lib/licensePriceNotice.ts`        `GRADE_LABEL`  (키 → 이름, 3칸)
  · `alpha-mobile/src/lib/licensePriceNotice.ts`         `GRADE_LABEL`  (키 → 이름, 3칸)
  · `alpha-admin-web/src/components/LicenseExtendModal.tsx` `GRADES`   (키 → 이름, 3칸)

백엔드는 체험·스타터·프로·VIP·`paid` 도 들고 있지만 앱 두 벌은 **판매 등급 셋**
(gold/platinum/diamond)만 든다 — 서로 안 겹치는 키는 "불일치"가 아니라 애초에
다른 목적이다. 그래서 **둘 이상의 표에 키가 같이 있을 때만** 이름을 대조한다.

★무엇을 실패로 치지 않나★ 이 검사는 **WARN 만 남기고 실패시키지 않는다** — 토니가
「어느 쪽을 맞출지」 결정할 몫이다(이름을 바꾸면 고객이 읽는 등급명이 바뀐다).

실행: python scripts/check_grade_label_parity.py
종료코드: 항상 0(진단 전용) — 불일치는 WARN 으로만 표시.
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "grade_names.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "licensePriceNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "licensePriceNotice.ts"
ADMIN_FILE = ROOT / "alpha-admin-web" / "src" / "components" / "LicenseExtendModal.tsx"

_TS_KV_RE = re.compile(r"^([a-zA-Z_][a-zA-Z0-9_]*):\s*'([^']*)',?\s*$")
_ADMIN_GRADE_RE = re.compile(r"grade:\s*'([^']*)'.*?label:\s*'([^']*)'")


def backend_grade_names() -> dict[str, str]:
    """`GRADE_NAMES = {...}` 딥을 AST 로 읽는다(주석·표기 방식에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    for node in ast.walk(tree):
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) \
                and node.target.id == "GRADE_NAMES" and node.value is not None:
            return ast.literal_eval(node.value)
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id == "GRADE_NAMES":
                return ast.literal_eval(node.value)
    raise RuntimeError(f"{BACKEND_FILE}: GRADE_NAMES 를 못 찾았다")


def ts_grade_label(path: Path) -> dict[str, str]:
    """`GRADE_LABEL: Record<string, string> = {...}` 딥(키 → 이름)."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"GRADE_LABEL[^=]*=\s*\{(.*?)\n\}", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: GRADE_LABEL 블록을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith(("//", "*", "/*")):
            continue
        km = _TS_KV_RE.match(s)
        if km:
            out[km.group(1)] = km.group(2)
    return out


def admin_grade_label(path: Path) -> dict[str, str]:
    """`GRADES = [{ grade: 'gold', label: '골드', ... }, ...]` 배열(키 → 이름)."""
    text = path.read_text(encoding="utf-8")
    m = re.search(r"const GRADES\s*=\s*\[(.*?)\]\s*as const", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: GRADES 배열을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        gm = _ADMIN_GRADE_RE.search(line)
        if gm:
            out[gm.group(1)] = gm.group(2)
    return out


def main() -> int:
    tables = {
        "백엔드 grade_names.GRADE_NAMES": backend_grade_names(),
        "데스크톱 licensePriceNotice.GRADE_LABEL": ts_grade_label(DESKTOP_FILE),
        "모바일 licensePriceNotice.GRADE_LABEL": ts_grade_label(MOBILE_FILE),
        "어드민웹 LicenseExtendModal.GRADES": admin_grade_label(ADMIN_FILE),
    }

    print("=== 등급 이름표 네 벌 대조 ===\n")

    all_keys = sorted(set().union(*(t.keys() for t in tables.values())))
    warn = 0
    hit = 0
    for key in all_keys:
        present = {src: t[key] for src, t in tables.items() if key in t}
        if len(present) < 2:
            continue
        names = set(present.values())
        if len(names) == 1:
            continue
        hit += 1
        warn += 1
        print(f"  ⚠️ 키={key}")
        for src, name in present.items():
            print(f"       {src}: 「{name}」")
    if hit == 0:
        print("  ✅ 불일치 없음(겹치는 키 전부 같은 이름)")

    print(f"\n=== 요약: WARN {warn}건 (실패 처리 안 함 — 토니 결정 대기) ===")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
