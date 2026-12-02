#!/usr/bin/env python
"""자산군 이름표 네 벌(백엔드·데스크톱·모바일·어드민웹)이 글자까지 같은지 대조한다
(lane:dev 2026-10-25, BACKLOG ᵈʳᵛ-ᵃⁱᵃᶜˡᵃᵇᵉˡ 계열 · Q-078 에서 어드민웹 추가).

★왜 이 넷은 「다른 목적」이 아니라 「같은 글자」가 기준인가★
`alpha-backend/app/services/asset_class_label.py` 머리말이 스스로 적어 두었다 ——
"새 어휘를 0글자 지었다. 일곱 이름은 PC·폰이 이미 쓰고 있는 그대로다 ... 같은
계좌를 서버와 화면이 다르게 부르면 안 되므로 글자까지 맞춘다." 어드민웹
`usePlatformHalt.ts` 도 똑같이 스스로 선언한다 —— "백엔드 7종과 동일한 키·이름
(ASSET_CLASS_NAMES) — 지어내지 않는다." `check_broker_label_parity.py`·
`check_grade_label_parity.py` 와 달리 이 넷은 **다른 화면용 사본이 아니라 하나의 표를
네 언어로 베낀 것**이라 WARN 이 아니라 FAIL 로 막는다(타임라인 부제처럼 화면이 못
고쳐 쓰는 자리에 백엔드 값이 그대로 나간다 — 글자가 갈리면 바로 고객이 본다).

  · `alpha-backend/app/services/asset_class_label.py`  `ASSET_CLASS_NAMES` (7칸)
  · `alpha-desktop/src/lib/assetClassLabel.ts`          `ASSET_CLASS_NAMES` (7칸)
  · `alpha-mobile/src/lib/assetClassLabel.ts`            `ASSET_CLASS_NAMES` (7칸)
  · `alpha-admin-web/src/hooks/usePlatformHalt.ts`       `ASSET_CLASS_OPTIONS` (7칸)

★어드민웹에서 뺀 것★ 같은 폴더의 `components/ui/AssetClassBadge.tsx`
(`ASSET_CLASS_CLASSES`/`META`)는 머리말이 "v10.2 — stock/us_stock/crypto/spot/futures"
라며 5칸만 스스로 밝혀 적어, 나머지 두 칸(`kr_futures`·`kr_options`)을 일부러 뺀
부분집합 배지라 이 FAIL 대조에 넣지 않는다(§178 — 추측 아님, 머리말 직접 확인).

네 표는 서로 import 하지 않는다 — 한쪽만 자산군을 늘리거나 이름을 고치면 같은
계좌를 서버·PC·폰·어드민웹이 다른 말로 부르게 된다.

실행: python scripts/check_asset_class_label_parity.py
종료코드 0 = 네 벌이 같다 / 1 = 갈라졌다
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

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "asset_class_label.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "assetClassLabel.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "assetClassLabel.ts"
ADMIN_FILE = ROOT / "alpha-admin-web" / "src" / "hooks" / "usePlatformHalt.ts"

_TS_KV_RE = re.compile(r"^([a-zA-Z_][a-zA-Z0-9_]*):\s*'([^']*)',?\s*$")
_ADMIN_OPT_RE = re.compile(r"\{\s*value:\s*'([^']*)',\s*label:\s*'([^']*)'\s*\}")


def backend_asset_class_names() -> dict[str, str]:
    """`ASSET_CLASS_NAMES: Dict[str, str] = {...}` 를 AST 로 읽는다(표기 방식에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    for node in ast.walk(tree):
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) \
                and node.target.id == "ASSET_CLASS_NAMES" and node.value is not None:
            return ast.literal_eval(node.value)
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id == "ASSET_CLASS_NAMES":
                return ast.literal_eval(node.value)
    raise RuntimeError(f"{BACKEND_FILE}: ASSET_CLASS_NAMES 를 못 찾았다")


def ts_asset_class_names(path: Path) -> dict[str, str]:
    """`export const ASSET_CLASS_NAMES: Record<..., string> = {...}` 딥(키 → 이름).

    ★타입 주석은 안 본다★ PC 는 `Record<AssetClass, string>`, 폰은
    `Record<string, string>` 으로 타입이 달라 글자 그대로 비교하면 값이 같아도
    다르다고 우긴다 — 그래서 키/값 쌍만 뽑는다(주석 줄은 건너뛴다).
    """
    text = path.read_text(encoding="utf-8")
    m = re.search(r"ASSET_CLASS_NAMES[^=]*=\s*\{(.*?)\n\s*\}", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{path}: ASSET_CLASS_NAMES 블록을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith(("//", "*", "/*")):
            continue
        km = _TS_KV_RE.match(s)
        if km:
            out[km.group(1)] = km.group(2)
    return out


def admin_asset_class_names() -> dict[str, str]:
    """`ASSET_CLASS_OPTIONS: {value,label}[] = [...]` 를 정규식으로 뽑는다(배열 모양이라
    `ts_asset_class_names` 의 `key: 'val'` dict 모양과 달라 별도 파서가 필요하다)."""
    text = ADMIN_FILE.read_text(encoding="utf-8")
    m = re.search(r"ASSET_CLASS_OPTIONS[^=]*=\s*\[(.*?)\n\s*\]", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{ADMIN_FILE}: ASSET_CLASS_OPTIONS 블록을 못 찾았다")
    return {k: v for k, v in _ADMIN_OPT_RE.findall(m.group(1))}


def main() -> int:
    tables = {
        "백엔드 asset_class_label.ASSET_CLASS_NAMES": backend_asset_class_names(),
        "데스크톱 assetClassLabel.ASSET_CLASS_NAMES": ts_asset_class_names(DESKTOP_FILE),
        "모바일 assetClassLabel.ASSET_CLASS_NAMES": ts_asset_class_names(MOBILE_FILE),
        "어드민웹 usePlatformHalt.ASSET_CLASS_OPTIONS": admin_asset_class_names(),
    }

    print("=== 자산군 이름표 네 벌 대조 ===\n")

    names = list(tables.items())
    base_label, base_table = names[0]
    bad = 0
    for label, table in names[1:]:
        if table == base_table:
            continue
        bad += 1
        all_keys = sorted(set(base_table) | set(table))
        print(f"  ❌ {base_label} vs {label} 가 갈라졌다")
        for key in all_keys:
            a, b = base_table.get(key), table.get(key)
            if a != b:
                print(f"       {key}: {base_label}=「{a}」 / {label}=「{b}」")

    if bad == 0:
        print(f"  ✅ 네 벌이 같다 ({len(base_table)}개 자산군)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 네 벌을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
