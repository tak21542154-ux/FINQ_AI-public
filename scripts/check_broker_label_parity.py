#!/usr/bin/env python
"""브로커 이름표 다섯 벌(폰·카페24 신청폼·브로커 로고 매니페스트·백엔드 주문거부
안내문·데스크톱)이 같은 id에 같은 이름을 쓰는지 대조한다 (Q-062, 2026-10-25, BACKLOG
㋐-2ᵃ¹ᵃᵛ¹ᵃᵛ¹ᵃ · 네 번째 표는 Q-083, 2026-10-26 · 다섯 번째(데스크톱)는 Q-084, 2026-10-26).

★왜★ 빗썸·코인원이 09-16 에 한쪽만 고쳐져 조용히 갈린 선례가 있다. 다섯 표는
서로 import 하지 않는다 — 한쪽만 고치면 고객이 보는 이름이 화면마다 달라진다.

  · `alpha-mobile/src/lib/brokerLabel.ts`           `EXTRA_BROKER_NAMES`  (id → 이름)
  · `_homepage_cafe24/trial.php`                    `SUPPORTED_ALIAS`     (id → [이름…])
    (`GUIDE_URL` 과 같은 함수 안, 바로 위 블록 — 이 표만 id/이름 쌍을 들고 있다.
    `GUIDE_URL` 자체는 id → 발급 URL 이라 이름이 없다.)
  · `_homepage_cafe24/images/brokers/brokers.manifest.json`  이름 → {key: id, ...}
  · `alpha-backend/app/services/order_adapter_reason.py`     `BROKER_DISPLAY_NAMES`
    (id → 이름 — 주문이 「어댑터가 없어」 막힐 때 고객 화면에 그대로 뜨는 문장에
    쓴다. 앞 세 표와 목적은 다르지만 **같은 id 공간**(samsung/samsungpop 등)을
    따로 들고 있어 같은 드리프트 위험이다.)
  · `alpha-desktop/src/lib/brokerBrand.ts`  `BUILTIN_BROKER_NAMES`·`NXT_MEMBER_BROKER_NAMES`
    (id → 이름, 두 상수를 합친 것 — 그 파일 머리말이 스스로 "폰 `brokerLabel.ts` 의
    `EXTRA_BROKER_NAMES` 가 적는 아홉을 그대로 옮겼다" / "백엔드가 이미 쓰는 표기를
    그대로 옮겼다" 라고 선언하는데도 이 대조에 빠져 있었다.)

대조 축 둘:
  1) **같은 id, 다른 이름** — 네 표 중 둘 이상에 같은 id가 있는데 이름이 다르다.
  2) **같은 이름, 다른 id** — 네 표 중 둘 이상에 같은 이름이 있는데 id(키)가 다르다.
     (예: 삼성증권 — 폰은 `samsungpop`, 매니페스트·랜딩은 `samsung`.)

★무엇을 실패로 치지 않나★ 네 표는 애초에 **다른 목적**이다(폰 표시용 · 신청폼
연동 확인용 · 홈페이지 로고 자산 키 · 백엔드 주문거부 문장용). id 네임스페이스가
겹치지 않는 경우(해외 증권사 등)는 정상이다. 그래서 이 검사는 **WARN 만 남기고
실패시키지 않는다** — 토니가 「어느 쪽을 맞출지」 결정할 몫이다.

실행: python scripts/check_broker_label_parity.py
종료코드: 항상 0(진단 전용) — 불일치는 WARN 으로만 표시.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "brokerLabel.ts"
TRIAL_FILE = ROOT / "_homepage_cafe24" / "trial.php"
MANIFEST_FILE = ROOT / "_homepage_cafe24" / "images" / "brokers" / "brokers.manifest.json"
BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "order_adapter_reason.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "brokerBrand.ts"

_KV_RE = re.compile(r"^([a-zA-Z_][a-zA-Z0-9_]*):\s*'([^']*)',?\s*$")


def mobile_extra_broker_names() -> dict[str, str]:
    """`EXTRA_BROKER_NAMES` 딥(id → 이름) — 주석 줄은 건너뛴다."""
    text = MOBILE_FILE.read_text(encoding="utf-8")
    m = re.search(
        r"EXTRA_BROKER_NAMES[^=]*=\s*\{(.*?)\n\};", text, re.DOTALL
    )
    if not m:
        raise RuntimeError(f"{MOBILE_FILE}: EXTRA_BROKER_NAMES 블록을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith(("//", "*", "/*")):
            continue
        km = _KV_RE.match(s)
        if km:
            out[km.group(1)] = km.group(2)
    return out


def trial_supported_alias() -> dict[str, list[str]]:
    """`SUPPORTED_ALIAS` 딥(id → [이름…]) — `GUIDE_URL` 바로 위, id/이름 쌍을 든 표."""
    text = TRIAL_FILE.read_text(encoding="utf-8")
    m = re.search(r"SUPPORTED_ALIAS\s*=\s*\{(.*?)\n\s*\};", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{TRIAL_FILE}: SUPPORTED_ALIAS 블록을 못 찾았다")
    block = re.sub(r"/\*.*?\*/", "", m.group(1), flags=re.DOTALL)  # 블록 주석 제거
    out: dict[str, list[str]] = {}
    for key, names_raw in re.findall(r"([a-zA-Z_][a-zA-Z0-9_]*):\s*\[([^\]]*)\]", block):
        names = [n.strip().strip("'\"") for n in names_raw.split(",") if n.strip()]
        out[key] = names
    return out


def manifest_name_to_id() -> dict[str, str]:
    """브로커 로고 매니페스트 — 이름(키) → `key`(id). `_` 로 시작하는 메모 항목은 제외."""
    data = json.loads(MANIFEST_FILE.read_text(encoding="utf-8"))
    return {
        name: entry["key"]
        for name, entry in data.items()
        if not name.startswith("_") and isinstance(entry, dict) and "key" in entry
    }


def backend_display_names() -> dict[str, str]:
    """`BROKER_DISPLAY_NAMES` 딥(id → 이름) — 백엔드 주문거부 안내문용."""
    text = BACKEND_FILE.read_text(encoding="utf-8")
    m = re.search(r"BROKER_DISPLAY_NAMES\s*=\s*\{(.*?)\n\}", text, re.DOTALL)
    if not m:
        raise RuntimeError(f"{BACKEND_FILE}: BROKER_DISPLAY_NAMES 블록을 못 찾았다")
    out: dict[str, str] = {}
    for key, name in re.findall(r'"([a-zA-Z_][a-zA-Z0-9_]*)":\s*"([^"]*)"', m.group(1)):
        out[key] = name
    return out


def desktop_builtin_broker_names() -> dict[str, str]:
    """데스크톱 `BUILTIN_BROKER_NAMES`·`NXT_MEMBER_BROKER_NAMES` 딥(id → 이름)을
    합친다 — 두 상수 모두 "다른 표를 그대로 옮겼다" 라고 스스로 선언한 사본."""
    text = DESKTOP_FILE.read_text(encoding="utf-8")
    out: dict[str, str] = {}
    for const_name in ("BUILTIN_BROKER_NAMES", "NXT_MEMBER_BROKER_NAMES"):
        m = re.search(rf"{const_name}[^=]*=\s*\{{(.*?)\n\}}", text, re.DOTALL)
        if not m:
            raise RuntimeError(f"{DESKTOP_FILE}: {const_name} 블록을 못 찾았다")
        for line in m.group(1).splitlines():
            s = line.strip()
            if not s or s.startswith(("//", "*", "/*")):
                continue
            km = _KV_RE.match(s)
            if km:
                out[km.group(1)] = km.group(2)
    return out


def main() -> int:
    mobile = mobile_extra_broker_names()
    trial = trial_supported_alias()
    manifest_by_name = manifest_name_to_id()
    manifest_by_id: dict[str, list[str]] = {}
    for name, bid in manifest_by_name.items():
        manifest_by_id.setdefault(bid, []).append(name)
    backend = backend_display_names()
    desktop = desktop_builtin_broker_names()

    print("=== 브로커 이름표 다섯 벌 대조 (Q-062·Q-083·Q-084) ===\n")

    def names_for(table: dict, bid: str) -> list[str] | None:
        v = table.get(bid)
        if v is None:
            return None
        return v if isinstance(v, list) else [v]

    warn = 0

    print("-- 1) 같은 id, 다른 이름 --")
    all_ids = sorted(
        set(mobile) | set(trial) | set(manifest_by_id) | set(backend) | set(desktop)
    )
    hit1 = 0
    for bid in all_ids:
        present = {
            "폰": names_for(mobile, bid),
            "카페24 신청폼": names_for(trial, bid),
            "로고 매니페스트": names_for(manifest_by_id, bid),
            "백엔드 주문거부 안내문": names_for(backend, bid),
            "데스크톱": names_for(desktop, bid),
        }
        have = {k: v for k, v in present.items() if v is not None}
        if len(have) < 2:
            continue
        # 한 표라도 다른 표의 이름 중 하나와 겹치면 "같은 이름" 으로 본다(별칭 허용).
        all_names_sets = list(have.values())
        base = set(all_names_sets[0])
        if all(base & set(s) for s in all_names_sets[1:]):
            continue
        hit1 += 1
        warn += 1
        print(f"  ⚠️ id={bid}")
        for src, names in have.items():
            print(f"       {src}: {names}")
    if hit1 == 0:
        print("  ✅ 불일치 없음")

    print("\n-- 2) 같은 이름, 다른 id --")
    name_to_ids: dict[str, dict[str, str]] = {}
    for bid, names in mobile.items():
        name_to_ids.setdefault(names, {})["폰"] = bid
    for bid, names in trial.items():
        for n in names:
            name_to_ids.setdefault(n, {})["카페24 신청폼"] = bid
    for name, bid in manifest_by_name.items():
        name_to_ids.setdefault(name, {})["로고 매니페스트"] = bid
    for bid, name in backend.items():
        name_to_ids.setdefault(name, {})["백엔드 주문거부 안내문"] = bid
    for bid, name in desktop.items():
        name_to_ids.setdefault(name, {})["데스크톱"] = bid

    hit2 = 0
    for name in sorted(name_to_ids):
        ids = name_to_ids[name]
        if len(ids) < 2 or len(set(ids.values())) < 2:
            continue
        hit2 += 1
        warn += 1
        print(f"  ⚠️ 이름={name}")
        for src, bid in ids.items():
            print(f"       {src}: id={bid}")
    if hit2 == 0:
        print("  ✅ 불일치 없음")

    print(f"\n=== 요약: WARN {warn}건 (실패 처리 안 함 — 토니 결정 대기) ===")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
