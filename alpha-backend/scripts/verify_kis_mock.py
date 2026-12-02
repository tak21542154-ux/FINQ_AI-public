"""KIS 모의투자 실주문 왕복 검증 (2026-07, Fable5)

사장님이 발급한 모의투자 앱키로 주문 전 경로를 실검증한다.
⚠️ 모의투자 서버(VTS) 전용 — is_mock=True 강제. 실전 키를 넣어도 실서버로 가지 않는다.

사용법 (WSL, alpha-backend 디렉터리에서):
    KIS_APP_KEY=발급앱키 KIS_APP_SECRET=발급시크릿 KIS_ACCOUNT_NO=계좌번호10자리 \
        .venv/bin/python scripts/verify_kis_mock.py

검증 순서:
    1. 토큰 발급 (OAuth2)            → 연결 확인
    2. 현재가 조회 (삼성전자 005930)  → 시세 수신 확인
    3. 잔고 조회                     → 계좌 확인
    4. 지정가 매수 (현재가 -30%, 1주) → 접수 확인 (체결 안 되는 가격)
    5. 정정 (가격 -25%로)            → order-rvsecncl 정정 경로
    6. 취소 (잔량 전부)              → order-rvsecncl 취소 경로
    7. 시장가 매수 1주               → 실제 체결 경로
    8. 시장가 매도 1주               → 청산 경로 (포지션 원복)

참고: 모의투자 서버는 평일 장시간(대략 09:00~15:30 KST)에만 주문을 받는다.
장외 시간이면 4번부터는 '장운영시간 아님' 류 거부가 정상 — 1~3번 통과만으로도
연결/인증 경로는 검증된 것이며, 주문 경로는 장중 재실행으로 확인한다.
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

from app.adapters.hantu_broker import HantuBroker  # noqa: E402

SYMBOL = "005930"  # 삼성전자
results: list[tuple[str, bool, str]] = []


def round_tick(price: float) -> int:
    """KRX 호가단위 절사 (2023~ 기준)."""
    for limit, tick in ((2000, 1), (5000, 5), (20000, 10), (50000, 50),
                        (200000, 100), (500000, 500)):
        if price < limit:
            return int(price // tick * tick)
    return int(price // 1000 * 1000)


def record(step: str, ok: bool, detail: str = ""):
    print(("✅ PASS" if ok else "❌ FAIL"), "-", step, detail)
    results.append((step, ok, detail))


async def main() -> int:
    app_key = os.environ.get("KIS_APP_KEY", "")
    app_secret = os.environ.get("KIS_APP_SECRET", "")
    account_no = os.environ.get("KIS_ACCOUNT_NO", "").replace("-", "")
    if not (app_key and app_secret and account_no):
        print("KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO 환경변수를 설정하세요.")
        return 2

    broker = HantuBroker(is_mock=True)  # ⚠️ 모의서버 고정
    print(f"서버: {broker.base} (모의투자)")

    # 1. 토큰
    ok = await broker.connect(app_key, app_secret, account_no)
    record("1.토큰 발급", ok, broker.token[:12] + "..." if ok else "앱키/시크릿 확인 필요")
    if not ok:
        return 1

    # 2. 현재가 (모의서버가 0 반환 시 FDR 전일종가 폴백 — 지정가 기준가 확보용)
    cur = 0.0
    q = None
    try:
        q = await broker.get_quote(SYMBOL)
        cur = q.price
        record("2.현재가 조회", cur > 0, f"{q.name} {cur:,.0f}원" if cur > 0 else "모의서버 0원 → FDR 폴백")
    except Exception as e:  # noqa: BLE001
        record("2.현재가 조회", False, str(e)[:80])
    if cur <= 0:
        try:
            import FinanceDataReader as fdr
            df = fdr.DataReader(SYMBOL)
            cur = float(df["Close"].iloc[-1])
            record("2b.FDR 전일종가 폴백", cur > 0, f"{cur:,.0f}원")
        except Exception as e:  # noqa: BLE001
            record("2b.FDR 전일종가 폴백", False, str(e)[:80])
            return 1

    # 3. 잔고
    #   ★`total_asset >= 0` 은 판정이 아니었다★ 조회가 실패해 0원이 와도 0 >= 0 이라
    #     통과로 셌다. 실제로 예수금 4억 6,455만원 계좌를 '0원' 으로 보고하고도
    #     PASS 가 찍혔다(2026-08-24). 이제 get_balance 가 실패를 예외로 알린다.
    #   ★간격을 둔다★ 바로 앞에 현재가를 조회했다. 모의서버는 초당 건수 제한이
    #     있어 연달아 부르면 거절되고, 그 거절이 '0원' 으로 둔갑했다.
    await asyncio.sleep(1.2)
    bal = None
    try:
        bal = await broker.get_balance()
        record("3.잔고 조회", True,
               f"평가 {bal.total_asset:,.0f}원 / 예수금 {bal.available_cash:,.0f}원")
    except Exception as e:  # noqa: BLE001
        record("3.잔고 조회", False, str(e)[:90])

    # 4. 지정가 매수 (체결 안 되는 낮은 가격 — 접수만 확인). 모의서버 초당 건수 제한 → 간격 1.2초
    #   ★하한가는 '전일 종가' 기준이다★ 예전에는 현재가 -30% 를 썼는데, 종목이
    #     이미 하락 중이면 그 값이 하한가 아래로 떨어져 '모의투자 상/하한가 오류'
    #     로 거부된다. 2026-08-24 실측: 전일 281,500원(하한 197,050) · 현재
    #     264,500원 → 현재가 -30% = 185,150원 < 하한가 → 거부.
    #     전일 종가 -28% 를 쓴다 — 하한가 안쪽이면서 체결될 일은 없다.
    prev_close = cur - float(getattr(q, "change", 0.0) or 0.0) if cur > 0 else cur
    base = prev_close if prev_close > 0 else cur
    low = round_tick(base * 0.72)
    await asyncio.sleep(1.2)
    r = await broker.buy(SYMBOL, 1, low, order_type="지정가")
    record("4.지정가 매수 접수", r.success, f"{low:,}원 주문번호 {r.order_no}" if r.success else r.message)
    order_no = r.order_no if r.success else ""

    # 5. 정정
    if order_no:
        low2 = round_tick(base * 0.77)
        await asyncio.sleep(1.2)
        r2 = await broker.modify_order(order_no, 1, low2)
        record("5.정정", r2.success, f"→ {low2:,}원" if r2.success else r2.message)
        if r2.success and r2.order_no:
            order_no = r2.order_no

    # 6. 취소
    if order_no:
        await asyncio.sleep(1.2)
        r3 = await broker.cancel_order(order_no)
        record("6.취소", r3.success, "" if r3.success else r3.message)

    # 7. 시장가 매수 1주 (실체결)
    await asyncio.sleep(1.2)
    r4 = await broker.buy(SYMBOL, 1, 0, order_type="시장가")
    record("7.시장가 매수 체결", r4.success, f"주문번호 {r4.order_no}" if r4.success else r4.message)

    # 8. 시장가 매도 1주 (원복)
    if r4.success:
        await asyncio.sleep(2)
        r5 = await broker.sell(SYMBOL, 1, 0, order_type="시장가")
        record("8.시장가 매도 원복", r5.success, "" if r5.success else r5.message)

    await broker.disconnect()

    passed = sum(1 for _, ok, _ in results if ok)
    print()
    print(f"RESULT: {passed}/{len(results)} PASS")
    if passed >= 3 and passed < len(results):
        print("※ 1~3만 통과 + 주문 거부 사유가 '장운영시간'이면 정상 — 평일 09:00~15:30 재실행 요망.")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
