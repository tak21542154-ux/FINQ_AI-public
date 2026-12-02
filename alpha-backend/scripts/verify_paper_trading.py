#!/usr/bin/env python3
"""자체 모의투자 왕복 검증 — 발급→매수→체결→평가→매도→손익까지.

★왜 필요한가★ 체험 고객은 KIS 모의투자를 신청하지 않는다. 신청 절차도 번거롭고
기간이 만료되면 잔고가 0 이 되어 갑자기 매매가 막힌다(실제로 우리 모의계좌 A·C 가
예수금 0 이다). 그래서 **우리 프로그램이 자체 발급하는 모의계좌**로 실제와 같은
매매를 체험할 수 있어야 하고, 그 경로가 진짜로 도는지 확인해야 한다.

코인 원화마켓으로 검증한다 — 24시간 열려 있어 언제든 실시세로 왕복이 가능하다.
국내주식은 평일 장중에만 체결되므로 `--market kr_stock` 으로 따로 돌린다.

★실DB를 건드리지 않는다★ 임시 sqlite 파일을 만들어 쓰고 끝나면 지운다.

실행: python scripts/verify_paper_trading.py
      python scripts/verify_paper_trading.py --market kr_stock --code 005930  (장중)
      python scripts/verify_paper_trading.py --seed 464553659   (특정 예수금으로)
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# .env 를 읽는다 — 앱을 기동하지 않는 스크립트라 자동으로 로드되지 않는다.
# override=False 라 호출자가 넘긴 환경변수가 이긴다.
try:
    from scripts._env import load as _load_env
    _load_env()
except Exception:  # noqa: BLE001
    pass

_DB = ROOT / "_verify_paper.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.as_posix()}"
os.environ["ALPHA_SKIP_SCHEDULERS"] = "1"

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

TEST_USER_ID = 999_001
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, ok, detail))
    print(f"  [{'OK  ' if ok else '실패'}] {step:<22} {detail}")


async def run(market: str, code: str, seed: float, budget_ratio: float) -> int:
    from app.db.database import Base, engine, SessionLocal
    from app.services import paper_trading_service as pts

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # 1. 계좌 자동 발급 — 체험 고객이 별도 신청 없이 바로 쓰는 경로
        pts.reset_account(db, TEST_USER_ID, seed_cash=seed, market=market)
        db.commit()
        acc = pts.load_account(db, TEST_USER_ID, market)
        cfg0 = pts.market_config(market)
        record("1.계좌 자동 발급", acc.cash == seed,
               f"예수금 {acc.cash:,.{int(cfg0.get('amount_decimals', 0))}f} {cfg0.get('currency', 'KRW')}")

        # 2. 실시세 조회 — 없으면 이후 단계는 의미가 없다
        snap = await pts.snapshot(code, market=market)
        px = getattr(snap, "last_price", 0) or 0
        if px <= 0:
            record("2.실시세 조회", False, f"{code} 시세 없음 — 장외이거나 종목코드 오류")
            record("3~6.매매 검증", False, "실시세가 없어 진행 불가 (체결을 지어내지 않는다)")
            return 1
        depth = "실호가" if getattr(snap, "has_depth", False) else "호가 미연동"
        record("2.실시세 조회", True,
               f"{code} {px:,.2f} ({getattr(snap, 'source', '?')}, {depth})")

        # 3. 시장가 매수 — 예수금의 일부만 쓴다
        cfg = pts.market_config(market)
        raw_qty = (seed * budget_ratio) / px
        qty = max(1, int(raw_qty)) if cfg["integer_qty"] else round(raw_qty, 8)
        r = await pts.place_order(db, TEST_USER_ID, code, "buy", qty,
                                  order_type="시장가", market=market)
        db.commit()
        if not r.get("ok"):
            record("3.시장가 매수", False, str(r.get("reason") or r)[:70])
            return 1
        # ★수수료가 실제로 붙었는지 본다★ '왕복 후 예수금이 줄었다' 만 보면 수수료가
        # 0 이어도 통과한다. 실제로 달러 계좌에서 $0.35 가 정수 반올림으로 사라져
        # 비용이 전혀 안 빠진 적이 있다. 요율이 있으면 금액도 0 보다 커야 한다.
        dec = int(cfg.get("amount_decimals", 0))
        cur = cfg.get("currency", "KRW")
        buy_fee = float(r.get("commission") or 0)
        fee_ok = buy_fee > 0 if cfg["commission_rate"] > 0 else True
        record("3.시장가 매수", fee_ok,
               f"{qty} @ {float(r.get('avg_price') or 0):,.2f} (수수료 {buy_fee:,.{dec}f} {cur})"
               + ("" if fee_ok else "  ← 요율이 있는데 수수료가 0"))
        if not fee_ok:
            return 1

        # 4. 보유 반영 — 매수했는데 포트폴리오에 안 잡히면 화면이 거짓말을 한다
        pf = await pts.get_portfolio(db, TEST_USER_ID, market)
        holdings = pf.get("holdings") or []
        held = next((h for h in holdings if str(h.get("code")) == code), None)
        record("4.보유 반영", held is not None,
               f"{held.get('qty')} 주/개, 평가 {held.get('eval_amount', 0):,.{dec}f} {cur}" if held
               else "보유목록에 없음")
        if held is None:
            return 1

        # 4b. 레버리지 자산군은 증거금·청산가까지 확인한다.
        #     배율만 설정해 두고 증거금이 명목 전액이면 레버리지가 동작하지 않은 것이고,
        #     청산가가 없으면 고객이 자기 위험을 모른 채 들어가게 된다.
        lev = float(held.get("leverage") or 1.0)
        if float(cfg.get("leverage", 1.0)) > 1.0:
            notional = float(held.get("qty") or 0) * float(r.get("avg_price") or px)
            margin = float(held.get("margin") or 0)
            liq = held.get("liquidation_price")
            gap = held.get("liquidation_gap_pct")
            ok = (lev > 1.0 and 0 < margin < notional and liq and liq < px)
            record("4b.레버리지·청산가", bool(ok),
                   f"{lev:g}배 · 명목 {notional:,.{dec}f} / 증거금 {margin:,.{dec}f} "
                   f"· 청산가 {liq:,.{dec}f} (현재가 대비 {gap:+.2f}%)" if ok
                   else f"{lev:g}배 · 증거금 {margin} / 명목 {notional} / 청산가 {liq}"
                        "  ← 레버리지가 동작하지 않았다")
            if not ok:
                return 1

        # 5. 전량 매도 — 청산 경로
        sell_qty = float(held.get("qty") or qty)
        r2 = await pts.place_order(db, TEST_USER_ID, code, "sell", sell_qty,
                                   order_type="시장가", market=market)
        db.commit()
        if not r2.get("ok"):
            record("5.시장가 매도", False, str(r2.get("reason") or r2)[:70])
            return 1
        record("5.시장가 매도", True,
               f"{sell_qty} @ {float(r2.get('avg_price') or 0):,.2f} "
               f"(수수료 {float(r2.get('commission') or 0):,.{dec}f} / "
               f"세금 {float(r2.get('tax') or 0):,.{dec}f} {cur})")

        # 6. 손익 정합 — 왕복 후 예수금은 수수료·세금만큼 줄어야 한다.
        #    늘어났다면 비용을 안 떼고 있다는 뜻이라 연습이 되지 않는다.
        acc2 = pts.load_account(db, TEST_USER_ID, market)
        diff = acc2.cash - seed
        # 예수금 변화 = (매도 체결금액 − 매도 비용) − (매수 체결금액 + 매수 수수료).
        #
        # ★매수·매도 체결금액이 같다고 가정하면 안 된다★ 실호가가 연동된 자산군은
        # 매수가 매도호가를, 매도가 매수호가를 소진하므로 **스프레드만큼 차이가 난다.**
        # 그건 버그가 아니라 실제 거래비용이다 — 오히려 그게 없으면 연습이 헐렁해진다.
        # (국내주식·해외주식은 무료 소스에 호가가 없어 양쪽 다 현재가라 차이가 0 이다.)
        buy_net = float(r.get("net_amount") or 0)      # 매수: 체결금액 + 수수료
        sell_net = float(r2.get("net_amount") or 0)    # 매도: 체결금액 − 수수료 − 세금
        expect = sell_net - buy_net
        tol = 10 ** -dec if dec else 1.0        # 통화 최소단위만큼의 오차 허용
        cost_ok = abs(diff - expect) <= tol
        sell_fee = float(r2.get("commission") or 0)
        tax = float(r2.get("tax") or 0)
        spread = expect + (buy_fee + sell_fee + tax)   # 수수료·세금을 뺀 나머지 = 스프레드 손실
        record("6.비용 반영", cost_ok,
               f"예수금 {acc2.cash:,.{dec}f} {cur} · 변화 {diff:+,.{dec}f} "
               f"(수수료·세금 {-(buy_fee + sell_fee + tax):+,.{dec}f}, "
               f"스프레드 {spread:+,.{dec}f})"
               + ("" if cost_ok else "  ← 체결금액과 예수금 변화가 안 맞는다"))

        # 7. 거래내역 — 체결이 기록으로 남아야 고객이 확인할 수 있다
        trades = pts.get_trades(db, TEST_USER_ID, limit=10, market=market)
        record("7.거래내역 기록", len(trades) >= 2, f"{len(trades)}건")
        return 0 if all(ok for _, ok, _ in results) else 1
    finally:
        db.close()
        try:
            from app.adapters.public_market import close_all
            await close_all()
        except Exception:  # noqa: BLE001
            pass


def run_all(ratio: float) -> int:
    """5자산군 순차 검증. 장외로 시세가 없는 자산군은 실패가 아니라 '건너뜀' 이다.

    국내주식은 평일 09:00~15:30, 해외주식은 미장(23:30~06:00 KST)에만 시세가 온다.
    코인 3종(원화·글로벌현물·글로벌선물)은 24시간이라 언제든 왕복이 된다.
    """
    from app.services.paper_trading_service import market_config

    plan = [
        ("crypto", "KRW-BTC"), ("spot", "BTC/USDT"), ("futures", "BTC/USDT:USDT"),
        ("kr_stock", "005930"), ("us_stock", "AAPL"),
    ]
    summary = []
    for market, code in plan:
        results.clear()
        cfg = market_config(market)
        seed = float(cfg["seed_cash"])
        cur = cfg.get("currency", "KRW")
        print(f"\n─── {cfg['label']} ({market} / {code} / 시드 {seed:,.0f} {cur}) ───")
        # ★장 마감은 결함이 아니다★ 시세는 오는데 주문만 거부되는 자산군이 있다
        #   (해외주식은 한국시간 밤에만 열린다). 그걸 '실패' 로 세면 고쳐야 할
        #   것이 있는 것처럼 보인다 — 실제로 5자산군 요약이 4/5 로 찍혔다.
        from app.services import market_hours
        sess = market_hours.session(market)
        rc = asyncio.run(run(market, code, seed, ratio))
        no_quote = any(("실시세 조회" in s and not ok) for s, ok, _ in results)
        if no_quote:
            verdict = "건너뜀(시세 없음)"
        elif rc != 0 and not sess.is_open:
            verdict = f"건너뜀(장외 · {sess.label})"
        else:
            verdict = "통과" if rc == 0 else "실패"
        summary.append((cfg["label"], verdict))
    print("\n=== 5자산군 요약 ===")
    for label, verdict in summary:
        print(f"  {label:<16} {verdict}")
    failed = [s for s in summary if s[1] == "실패"]
    skipped = [s for s in summary if s[1].startswith("건너뜀")]
    ran = len(summary) - len(skipped)
    # ★분모를 '돌린 것' 으로 잡는다★ 장외라 못 돌린 자산군을 분모에 넣으면
    #   통과율이 실제보다 낮아 보이고 무엇이 문제인지도 흐려진다.
    passed = sum(1 for s in summary if s[1] == "통과")
    print(f"\n  통과 {passed}/{ran} 검증"
          f" · 건너뜀 {len(skipped)} · 실패 {len(failed)}")
    return 1 if failed else 0


def _enable_fallback_log() -> None:
    """시세가 폴백으로 내려간 **사유**를 화면에 보여준다.

    ★왜★ KIS 가 안 되면 국내는 FDR 일봉, 해외는 Yahoo 로 조용히 내려간다. 출처만
    보면 '키가 없나?' 인지 '토큰 1분 제한인가?' 인지 알 수 없어 실제로 여러 번
    혼동했다. 이제 조달 계층이 사유를 INFO 로 남기므로 그것만 띄운다.
    """
    import logging

    class _Only(logging.Filter):
        def filter(self, record):  # noqa: D401
            return "미사용" in record.getMessage()

    h = logging.StreamHandler(sys.stdout)
    h.setLevel(logging.INFO)
    h.addFilter(_Only())
    h.setFormatter(logging.Formatter("       ↳ %(message)s"))
    for name in ("app.services.paper_market", "app.services.paper_market_global"):
        lg = logging.getLogger(name)
        lg.setLevel(logging.INFO)
        lg.addHandler(h)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", default="crypto",
                    choices=["crypto", "kr_stock", "us_stock", "spot", "futures"])
    ap.add_argument("--code", default=None, help="기본: 자산군별 대표 종목")
    ap.add_argument("--seed", type=float, default=None,
                    help="기본: 자산군 설정의 시드(원화 1천만 / 달러 7천)")
    ap.add_argument("--ratio", type=float, default=0.05, help="예수금 중 매수에 쓸 비율")
    ap.add_argument("--all", action="store_true", help="5자산군 전부 순차 검증")
    a = ap.parse_args()
    _enable_fallback_log()

    DEFAULT_CODE = {
        "crypto": "KRW-BTC", "kr_stock": "005930", "us_stock": "AAPL",
        "spot": "BTC/USDT", "futures": "BTC/USDT:USDT",
    }
    if a.all:
        return run_all(a.ratio)
    code = a.code or DEFAULT_CODE[a.market]

    from app.services.paper_trading_service import market_config
    cfg = market_config(a.market)
    seed = a.seed if a.seed is not None else float(cfg["seed_cash"])
    cur = cfg.get("currency", "KRW")
    print(f"=== 자체 모의투자 왕복 검증 ({cfg['label']} / {code} / 시드 {seed:,.0f} {cur}) ===")
    # ★장 마감은 결함이 아니다★ --all 에만 있던 구분을 단일 실행에도 둔다.
    #   국내 09:00~15:30, 미국 밤 — 그 밖에는 주문이 거부되는 것이 정상이다.
    from app.services import market_hours
    sess = market_hours.session(a.market)
    rc = asyncio.run(run(a.market, code, seed, a.ratio))
    ok = sum(1 for _, o, _ in results if o)
    if rc != 0 and not sess.is_open:
        print(f"\n  RESULT: {ok}/{len(results)} — 장외라 주문 경로는 검증하지 못했다"
              f" ({sess.label})")
        return 0
    print(f"\n  RESULT: {ok}/{len(results)} PASS")
    try:
        _DB.unlink(missing_ok=True)
    except Exception:  # noqa: BLE001
        pass
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
