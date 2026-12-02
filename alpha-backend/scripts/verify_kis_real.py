"""KIS 실전투자 실주문 경로 검증 (2026-07, Fable5 · 2026-11-06 가격·종목·휴장 판정 수정)

⚠️ 실계좌 — 기본은 '체결 없는' 검증만 한다:
    휴장 확인 → 토큰 → 현재가 → 잔고 → 지정가 매수(하한가 근처, 1주) 접수 → 정정 → 취소
    (현재가보다 한참 낮은 지정가라 체결되지 않고, 마지막에 전량 취소되므로 돈이 나가지 않음)

KIS_REAL_FILL=1 을 주면 마지막에 시장가 1주 매수→매도 실체결 왕복까지 수행
(예수금이 현재가의 1.1배 이상일 때만 — 수수료/세금 소액 발생).

종료 코드: 0 전부 통과 · 1 실패 · 2 키 없음 · 3 휴장(검증하지 않음 — 실패가 아니다)

2026-11-06 고친 것 (09-21~10-26 5회 연속 실패의 원인):
  ① 휴장일 확인이 없었다 — 10-05(개천절 대체공휴일)에 주문을 내 「장운영일자가
     주문일과 상이합니다」로 실패했다. `market_holidays` 표로 먼저 거른다.
  ② 테스트 가격이 `현재가×0.7` 이었다 — 하한가는 **전일종가**×0.7 이라 주가가 내린
     날엔 하한가 아래가 되어 「주문가격이 하한가 미만입니다」로 접수조차 안 됐다(3회).
     전일종가로 하한가를 계산하고 그 위 2틱에 낸다.
  ③ 예수금(약 20만원)으로 삼성전자 1주(21~28만원)를 못 산다 — 정정에서 「주문가능
     금액을 초과」(09-21)했고, 2단계(실체결)는 조건(예수금 ≥ 현재가×1.1)을 한 번도 못
     넘겨 **시도조차 된 적이 없다.** 후보 종목 중 예수금으로 실체결까지 가능한 첫
     종목을 고른다(`KIS_VERIFY_SYMBOL` 에 쉼표로 후보를 줄 수 있다).

사용법:
    KIS_APP_KEY=... KIS_APP_SECRET=... KIS_ACCOUNT_NO=... [KIS_REAL_FILL=1] \
        .venv/bin/python scripts/verify_kis_real.py
"""
import asyncio
import math
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# 삼성전자 · KODEX 200 · 카카오 · KODEX 인버스 — 거래가 많아 호가가 촘촘한 종목.
DEFAULT_CANDIDATES = "005930,069500,035720,114800"
EXIT_HOLIDAY = 3
KST = timezone(timedelta(hours=9))
results: list[tuple[str, bool, str]] = []


def tick_size(price: float) -> int:
    """KRX 호가단위 (2023-01 개편 기준)."""
    for limit, tick in ((2000, 1), (5000, 5), (20000, 10), (50000, 50),
                        (200000, 100), (500000, 500)):
        if price < limit:
            return tick
    return 1000


def round_tick(price: float) -> int:
    """호가단위로 내림."""
    t = tick_size(price)
    return int(price // t * t)


def ceil_tick(price: float) -> int:
    """호가단위로 올림 — KRX 하한가는 기준가×0.7 을 호가단위로 올린 값이다."""
    t = tick_size(price)
    return int(math.ceil(price / t) * t)


def lower_limit(prev_close: float) -> int:
    return ceil_tick(prev_close * 0.7)


def prev_close_candidates(price: float, change: float) -> list[float]:
    """KIS `prdy_vrss` 의 부호 표기를 단정하지 않는다 — 두 경우를 다 만든다."""
    out = {price - change, price + change}
    return [p for p in out if p > 0]


def plan_no_fill_prices(price: float, change: float) -> tuple[int, int] | None:
    """체결되지 않는 접수가·정정가. 하한가 위 2틱 / 3틱.

    전일종가를 두 갈래로 추정해 **더 높은 하한가**를 쓴다 — 실제 하한가보다 낮게
    내는 일이 없다. 그 가격이 현재가의 95% 를 넘으면(하한가 근처에서 거래 중)
    체결될 위험이 있어 None — 주문 단계를 건너뛴다.
    """
    prevs = prev_close_candidates(price, change)
    if not prevs or price <= 0:
        return None
    floor = max(lower_limit(p) for p in prevs)
    # 호가단위 경계를 넘으면(199,900+200 → 200,100 은 500원 단위라 무효) 다시 올림한다.
    low = ceil_tick(floor + 2 * tick_size(floor))
    low2 = ceil_tick(low + tick_size(low))
    if low2 > price * 0.95:
        return None
    return low, low2


def pick_symbol(quotes: dict[str, tuple[float, float]], cash: float) -> tuple[str, str]:
    """후보 순서대로 (1) 실체결까지 가능(예수금 ≥ 현재가×1.1) (2) 체결 없는 검증만 가능
    한 첫 종목. 반환 (종목, 사유). 아무것도 안 되면 ("", 사유)."""
    for code, (price, change) in quotes.items():
        if price > 0 and cash >= price * 1.1:
            return code, "실체결 가능"
    for code, (price, change) in quotes.items():
        plan = plan_no_fill_prices(price, change)
        if plan and cash >= plan[1]:
            return code, "체결 없는 검증만 가능(예수금이 1주 실체결에 모자람)"
    return "", "예수금으로 1주 지정가도 낼 수 있는 후보가 없다"


def is_holiday_rejection(message: str) -> bool:
    return "장운영일자" in (message or "")


def record(step: str, ok: bool, detail: str = ""):
    print(("✅ PASS" if ok else "❌ FAIL"), "-", step, detail)
    results.append((step, ok, detail))


def today_closed_reason(now: datetime) -> str | None:
    from app.services.market_holidays import holiday_name
    if now.weekday() >= 5:
        return "주말"
    return holiday_name("kr_stock", now.date())


async def main() -> int:
    app_key = os.environ.get("KIS_APP_KEY", "")
    app_secret = os.environ.get("KIS_APP_SECRET", "")
    account_no = os.environ.get("KIS_ACCOUNT_NO", "").replace("-", "")
    do_fill = os.environ.get("KIS_REAL_FILL", "") == "1"
    if not (app_key and app_secret and account_no):
        print("KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO 환경변수를 설정하세요.")
        return 2

    closed = today_closed_reason(datetime.now(KST))
    if closed:
        print(f"⏸ SKIP - 오늘은 휴장({closed}) — 주문 경로를 검증하지 않았다")
        return EXIT_HOLIDAY

    from app.adapters.hantu_broker import HantuBroker

    broker = HantuBroker(is_mock=False)  # 실전
    print(f"서버: {broker.base} (⚠️ 실전투자) — 체결 테스트: {'ON(1주)' if do_fill else 'OFF(접수/취소만)'}")

    ok = await broker.connect(app_key, app_secret, account_no)
    record("1.토큰 발급", ok, broker.token[:12] + "..." if ok else "앱키/시크릿 확인 필요")
    if not ok:
        return 1

    await asyncio.sleep(1.2)
    cash = 0.0
    try:
        bal = await broker.get_balance()
        cash = bal.available_cash
        record("2.잔고 조회", bal.total_asset >= 0, f"평가 {bal.total_asset:,.0f}원 / 예수금 {cash:,.0f}원")
    except Exception as e:  # noqa: BLE001
        record("2.잔고 조회", False, str(e)[:80])
        await broker.disconnect()
        return 1

    candidates = [c.strip() for c in os.getenv("KIS_VERIFY_SYMBOL", DEFAULT_CANDIDATES).split(",") if c.strip()]
    quotes: dict[str, tuple[float, float]] = {}
    names: dict[str, str] = {}
    for code in candidates:
        await asyncio.sleep(1.2)
        try:
            q = await broker.get_quote(code)
            if q.price > 0:
                quotes[code] = (q.price, q.change)
                names[code] = q.name
        except Exception:  # noqa: BLE001
            continue
    symbol, why = pick_symbol(quotes, cash)
    if not symbol:
        record("3.현재가 조회·종목 선정", False, f"{why} (예수금 {cash:,.0f}원, 시세 {len(quotes)}/{len(candidates)})")
        await broker.disconnect()
        return 1
    cur, chg = quotes[symbol]
    record("3.현재가 조회·종목 선정", True, f"{symbol} {names.get(symbol, '')} {cur:,.0f}원 — {why}")

    plan = plan_no_fill_prices(cur, chg)
    if plan is None:
        record("4.지정가 매수 접수", False, "하한가 근처에서 거래 중 — 체결 위험이 있어 내지 않았다")
        await broker.disconnect()
        return 1
    low, low2 = plan

    await asyncio.sleep(1.2)
    r = await broker.buy(symbol, 1, low, order_type="지정가")
    if not r.success and is_holiday_rejection(r.message):
        print(f"⏸ SKIP - 증권사가 휴장으로 거절: {r.message}")
        await broker.disconnect()
        return EXIT_HOLIDAY
    record("4.지정가 매수 접수", r.success, f"{low:,}원 주문번호 {r.order_no}" if r.success else r.message)
    order_no = r.order_no if r.success else ""

    if order_no:
        await asyncio.sleep(1.2)
        r2 = await broker.modify_order(order_no, 1, low2)
        record("5.정정", r2.success, f"→ {low2:,}원" if r2.success else r2.message)
        if r2.success and r2.order_no:
            order_no = r2.order_no
        await asyncio.sleep(1.2)
        r3 = await broker.cancel_order(order_no)
        record("6.취소(전량)", r3.success, "" if r3.success else r3.message)

    if do_fill:
        if cash < cur * 1.1:
            record("7.시장가 체결", False, f"예수금 부족 ({cash:,.0f}원 < 필요 {cur * 1.1:,.0f}원) — 후보 중 살 수 있는 종목이 없다")
        else:
            await asyncio.sleep(1.2)
            r4 = await broker.buy(symbol, 1, 0, order_type="시장가")
            record("7.시장가 매수 1주", r4.success, f"주문번호 {r4.order_no}" if r4.success else r4.message)
            if r4.success:
                await asyncio.sleep(3)
                r5 = await broker.sell(symbol, 1, 0, order_type="시장가")
                record("8.시장가 매도 원복", r5.success,
                       "" if r5.success else f"{r5.message} — ★{symbol} 1주가 계좌에 남아 있다★")

    await broker.disconnect()
    passed = sum(1 for _, ok, _ in results if ok)
    print()
    print(f"RESULT: {passed}/{len(results)} PASS")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
