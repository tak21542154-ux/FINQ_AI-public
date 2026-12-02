"""KIS 해외주식(미국) 어댑터 실검증 (2026-07, Fable5)

시세/잔고는 24시간 검증 가능. 주문 접수/취소는 미국 장중(서머 22:30~05:00 KST)에
KIS_US_ORDER=1 로 실행 — 현재가 -30% 지정가 접수 후 즉시 취소(체결 없음).

사용법:
    KIS_APP_KEY=... KIS_APP_SECRET=... KIS_ACCOUNT_NO=... [KIS_MOCK=1] [KIS_US_ORDER=1] \
        .venv/bin/python scripts/verify_kis_overseas.py
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# .env 를 읽는다 — 앱을 기동하지 않는 스크립트라 자동으로 로드되지 않는다.
# override=False 라 호출자가 넘긴 환경변수가 이긴다.
try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass

from app.adapters.kis_overseas_broker import KisOverseasBroker  # noqa: E402

results = []


def record(step, ok, detail=""):
    print(("✅ PASS" if ok else "❌ FAIL"), "-", step, detail)
    results.append(ok)


async def main() -> int:
    key = os.environ.get("KIS_APP_KEY", "")
    secret = os.environ.get("KIS_APP_SECRET", "")
    acct = os.environ.get("KIS_ACCOUNT_NO", "").replace("-", "")
    is_mock = os.environ.get("KIS_MOCK", "") == "1"
    do_order = os.environ.get("KIS_US_ORDER", "") == "1"
    if not (key and secret and acct):
        print("KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO 를 설정하세요.")
        return 2

    b = KisOverseasBroker(is_mock=is_mock)
    print(f"서버: {b.base} ({'모의' if is_mock else '⚠️ 실전'}) — 주문 테스트: {'ON' if do_order else 'OFF'}")
    record("1.토큰", await b.connect(key, secret, acct))

    q = await b.get_quote("AAPL")
    record("2.AAPL 시세", q.price > 0, f"${q.price:,.2f}")
    await asyncio.sleep(1.2)

    bal = await b.get_balance()
    record("3.잔고", bal is not None, f"평가 ${bal.total_asset:,.2f} / 현금 ${bal.available_cash:,.2f}")

    if do_order and q.price > 0:
        await asyncio.sleep(1.2)
        low = round(q.price * 0.7, 2)
        r = await b.buy("AAPL", 1, low, order_type="지정가")
        record("4.지정가 매수 접수", r.success, f"${low} 주문 {r.order_no}" if r.success else r.message)
        if r.success:
            await asyncio.sleep(1.5)
            r2 = await b.cancel_order(r.order_no, code="AAPL")
            record("5.취소", r2.success, "" if r2.success else r2.message)

    await b.disconnect()
    passed = sum(results)
    print(f"\nRESULT: {passed}/{len(results)} PASS")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
