#!/usr/bin/env python3
"""모의투자 계좌 A/B/C 예수금 대조 — 어느 계좌로 주문 검증을 돌릴지 고르기 위한 도구.

★왜 필요한가★ 모의계좌라도 예수금이 0 이면 장중에도 매수가 안 된다. 장 열리고 나서
"영업일이 아닙니다" 가 아닌 "잔고 부족" 으로 실패하면 원인 파악에 시간을 버린다.
미리 어느 계좌가 쓸 수 있는지 확정해 둔다.

★KIS 토큰 발급은 1분에 1회 제한★ 계좌마다 새 토큰을 받아야 하므로 사이에 간격을 둔다.
간격 없이 연달아 호출하면 두 번째부터 '앱키/시크릿 확인 필요' 로 실패한다 —
키가 틀린 게 아니라 rate-limit 인데 메시지가 그렇게 보여서 오진하기 쉽다.

실행: python scripts/check_mock_accounts.py
"""
from __future__ import annotations

import asyncio
import io
import os
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

GAP_SEC = 70   # KIS 토큰 rate-limit(1분) 회피


def load_env() -> dict:
    env = {}
    p = ROOT / ".env"
    if p.exists():
        for line in io.open(p, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


async def check(suffix: str, env: dict) -> dict:
    key = env.get(f"KIS_MOCK_APP_KEY_{suffix}", "")
    sec = env.get(f"KIS_MOCK_APP_SECRET_{suffix}", "")
    acc = env.get(f"KIS_MOCK_ACCOUNT_{suffix}", "")
    if not (key and sec and acc):
        return {"계좌": suffix, "상태": "키 미설정"}

    from app.adapters.hantu_broker import HantuBroker
    b = HantuBroker(is_mock=True)
    try:
        ok = await b.connect(key, sec, acc)
        if not ok or not b.token:
            return {"계좌": suffix, "번호": acc, "상태": "토큰 발급 실패(rate-limit 의심)"}
        bal = await b.get_balance()
        return {
            "계좌": suffix, "번호": acc, "상태": "OK",
            "예수금": bal.available_cash, "총평가": bal.total_asset,
            "주문가능": bal.available_cash > 0,
        }
    except Exception as e:  # noqa: BLE001
        return {"계좌": suffix, "번호": acc, "상태": f"{type(e).__name__}: {str(e)[:60]}"}


async def main() -> int:
    env = load_env()
    print("=== 모의투자 계좌 예수금 대조 (토큰 제한 회피로 계좌당 70초 간격) ===")
    rows = []
    for i, s in enumerate(["A", "B", "C"]):
        if i:
            print(f"  … 토큰 rate-limit 회피 대기 {GAP_SEC}초")
            await asyncio.sleep(GAP_SEC)
        r = await check(s, env)
        rows.append(r)
        if r["상태"] == "OK":
            print(f"  계좌 {r['계좌']} ({r['번호']}) : 예수금 {r['예수금']:>15,.0f}원 "
                  f"/ 총평가 {r['총평가']:>15,.0f}원 → {'주문가능' if r['주문가능'] else '예수금 0 — 매수 불가'}")
        else:
            print(f"  계좌 {r['계좌']} ({r.get('번호','?')}) : {r['상태']}")

    usable = [r for r in rows if r.get("주문가능")]
    print()
    if usable:
        best = max(usable, key=lambda r: r["예수금"])
        print(f"  → 주문 검증에 쓸 계좌: {best['계좌']} ({best['번호']}), 예수금 {best['예수금']:,.0f}원")
        print(f"     KIS_MOCK_APP_KEY_{best['계좌']} / _SECRET_{best['계좌']} / _ACCOUNT_{best['계좌']}")
        return 0
    print("  → 주문 가능한 계좌가 없다. 모의투자 예수금 재신청이 필요하다"
          " (KIS 모의투자는 기간 만료 시 잔고가 0 이 된다).")
    return 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
