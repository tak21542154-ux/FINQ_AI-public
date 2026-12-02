#!/usr/bin/env python
"""고객센터 대표번호(`SUPPORT_PHONE`)가 백엔드·데스크톱·모바일·웹트레이딩·카페24
다섯 군데에서 같은 번호인지 대조한다 (2026-10-25, lane:dev 신규 발굴).

★왜 필요한가★ 2026-10-18 토니 지시로 옛 대표번호(1533-3151·1833-2018)를
`010-4694-5203` 하나로 통일했다(`8959a8f47` 등 — `docs/orca_handover/20_홈페이지.md`
참조). 그런데 백엔드 `instance_manager.py` 머리말이 스스로 "이 회차는 alpha-backend
만 본다 — 프론트는 이 변경 범위 밖이다" 라고 적어 둘 만큼, 같은 번호가 **서로
import 하지 않는 다섯 벌**로 흩어져 있다 ::

  · 백엔드   `alpha-backend/app/services/instance_manager.py`      `SUPPORT_PHONE`
  · 데스크톱 `alpha-desktop/src/lib/accountDeleteNotice.ts`        `SUPPORT_PHONE`
  · 모바일   `alpha-mobile/src/lib/accountDeleteNotice.ts`         `SUPPORT_PHONE`
  · 웹트레이딩 `alpha-web-trading/src/lib/loginRecoveryGuide.ts`   `SUPPORT_PHONE`
  · 카페24   `_homepage_cafe24/finqai.php`                         리터럴 2곳
            (JSON-LD `telephone` · 바닥글 「대표전화」)
  · 카페24   `_homepage_cafe24/adm/alpha_expiry_manager.php`       리터럴 2곳
            (만료 안내 문자 `critical`·`dday` 톤)

지금은 전부 같은 번호지만(§178 — 추측 아님, 소스 직접 확인), 다음에 번호가 또
바뀌면 과거와 같은 모양으로 한쪽만 고쳐지고 나머지가 남을 수 있다 — 서로 import
하지 않는 사본이라 drift 위험은 (14)·(15)·(16)·(17) 과 같은 모양이다.

★무엇을 실패로 치지 않나★ 카페24 파일에 상담 안내용 다른 번호(네이버 톡톡 링크
등)가 섞여 있는 것은 정상이다 — 이 검사는 **대표번호 자리만** 정규식으로 좁혀서
본다.

실행: python scripts/check_support_phone_parity.py
종료코드: 0 = 전부 같음 / 1 = 하나라도 갈라짐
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

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "services" / "instance_manager.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "accountDeleteNotice.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "accountDeleteNotice.ts"
WEB_FILE = ROOT / "alpha-web-trading" / "src" / "lib" / "loginRecoveryGuide.ts"
CAFE24_FILE = ROOT / "_homepage_cafe24" / "finqai.php"
CAFE24_EXPIRY_FILE = ROOT / "_homepage_cafe24" / "adm" / "alpha_expiry_manager.php"

_PHONE_RE = r"\d{2,4}-\d{3,4}-\d{4}"


def _single_const(path: Path, var: str) -> str:
    text = path.read_text(encoding="utf-8")
    m = re.search(rf"{var}\s*=\s*['\"]({_PHONE_RE})['\"]", text)
    if not m:
        raise RuntimeError(f"{path}: {var} 를 못 찾았다")
    return m.group(1)


def backend_phone() -> str:
    return _single_const(BACKEND_FILE, "SUPPORT_PHONE")


def desktop_phone() -> str:
    return _single_const(DESKTOP_FILE, "SUPPORT_PHONE")


def mobile_phone() -> str:
    return _single_const(MOBILE_FILE, "SUPPORT_PHONE")


def web_phone() -> str:
    return _single_const(WEB_FILE, "SUPPORT_PHONE")


def cafe24_finqai_phones() -> list[str]:
    text = CAFE24_FILE.read_text(encoding="utf-8")
    found = re.findall(rf'"telephone":\s*"({_PHONE_RE})"', text)
    found += re.findall(rf"대표전화\s*<b>({_PHONE_RE})</b>", text)
    if not found:
        raise RuntimeError(f"{CAFE24_FILE}: 대표번호 자리를 못 찾았다")
    return found


def cafe24_expiry_phones() -> list[str]:
    text = CAFE24_EXPIRY_FILE.read_text(encoding="utf-8")
    found = re.findall(rf"(?:전화상담|즉시 연락):\s*({_PHONE_RE})", text)
    if not found:
        raise RuntimeError(f"{CAFE24_EXPIRY_FILE}: 대표번호 자리를 못 찾았다")
    return found


def main() -> int:
    tables: dict[str, str] = {"백엔드 instance_manager.SUPPORT_PHONE": backend_phone()}
    tables["데스크톱 accountDeleteNotice.SUPPORT_PHONE"] = desktop_phone()
    tables["모바일 accountDeleteNotice.SUPPORT_PHONE"] = mobile_phone()
    tables["웹트레이딩 loginRecoveryGuide.SUPPORT_PHONE"] = web_phone()
    for i, p in enumerate(cafe24_finqai_phones(), start=1):
        tables[f"카페24 finqai.php 대표번호 자리 {i}"] = p
    for i, p in enumerate(cafe24_expiry_phones(), start=1):
        tables[f"카페24 만료안내문자 대표번호 자리 {i}"] = p

    print("=== 고객센터 대표번호 다섯 벌 대조 ===\n")
    for label, phone in tables.items():
        print(f"  {label}: {phone}")

    distinct = sorted(set(tables.values()))
    if len(distinct) == 1:
        print(f"\n✅ 전부 일치({distinct[0]})")
        return 0

    print(f"\n❌ 불일치 {len(distinct)}종류:")
    for phone in distinct:
        who = [label for label, p in tables.items() if p == phone]
        print(f"  {phone}: {who}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
