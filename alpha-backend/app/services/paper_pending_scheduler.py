"""예약(대기) 주문 체결과 강제청산을 **주기적으로** 판정하는 루프.

★왜 필요해졌나★ 거래시간 게이트를 넣으면서 장외 지정가를 '예약주문'으로 받게
했다. 그런데 대기 주문 체결은 `get_portfolio` 안에서만 돌았다 — **사용자가 화면을
열어야** 체결된다. 저녁에 예약을 걸고 자면 다음날 앱을 여는 순간에 체결 판정이
일어난다. 그 사이 가격이 지정가를 스쳤다가 되돌아갔다면 **체결됐어야 할 주문이
영영 체결되지 않는다.** 고객은 실전이면 받았을 체결을 못 받는다.

즉 예약주문을 만들면서 그 예약이 제때 처리되지 않는 구멍을 같이 만들었다.
이 루프가 그 구멍을 메운다.

★한계를 분명히 적는다(§178)★
  · **주기가 곧 정밀도다.** 60초마다 보므로 그 사이 스쳐 지나간 가격은 놓친다.
    실거래소는 호가창에 주문이 올라가 있어 스치는 순간 체결된다. 여기는 아니다.
  · **서비스가 자고 있으면 돌지 않는다.** 무료 플랜은 요청이 없으면 내려간다.
    개장 시각에 인스턴스가 떠 있지 않으면 이 루프도 없다.
  · 그래서 `get_portfolio` 안의 체결 시도는 **그대로 둔다** — 이 루프가 놓쳤을 때
    화면을 열면 그때라도 처리되는 편이 낫다. 둘은 중복이 아니라 이중 안전망이다.

★강제청산도 같은 문제였다★ 청산 판정 역시 `get_portfolio` 안에서만 돌았다.
새벽에 코인 선물이 청산가를 지나가도 앱을 열 때까지 청산되지 않고, 그 사이 가격이
돌아오면 청산을 면한다 — 실거래소에서는 이미 증거금이 날아갔다. 모의가 실전보다
관대해지는 지점이라 같이 판정한다. 코인은 24시간이라 밤에 특히 중요하다.
"""
from __future__ import annotations

import asyncio
import logging
from typing import List, Set, Tuple

logger = logging.getLogger(__name__)

#: 장중 점검 주기. 짧을수록 정밀하지만 시세 조회가 그만큼 늘어난다.
INTERVAL_OPEN_SEC = 60
#: 전 자산군이 닫혀 있을 때의 대기. 코인이 24시간이라 실제로는 거의 안 쓰인다.
INTERVAL_CLOSED_SEC = 300


def _accounts_with_pending() -> List[Tuple[int, str, Set[str], Set[str]]]:
    """손볼 것이 있는 (user_id, market, 예약종목, 레버리지종목) 목록.

    ★종목코드까지 같이 가져오는 이유★ 시세를 계좌마다 따로 받지 않기 위해서다.
    100명이 삼성전자에 예약을 걸어 두면 같은 시세를 분당 100번 가져오게 된다.
    미리 어떤 종목이 필요한지 알면 자산군당 한 번씩만 받으면 된다.

    ★DB 에서 걸러낸다★ 예약도 레버리지 포지션도 없는 계좌는 아예 담지 않는다.
    매 분 도는 루프라 회원이 늘수록 전량 조회가 그대로 비용이 된다.
    """
    from app.db.database import SessionLocal
    from app.models.paper_account import PaperAccountState

    out: List[Tuple[int, str, Set[str], Set[str]]] = []
    db = SessionLocal()
    try:
        for row in db.query(PaperAccountState).all():
            state = row.state or {}
            pend = {o["code"] for o in (state.get("pending_orders") or [])
                    if o.get("code")}
            # 레버리지 1배는 청산이 없다 — 판정 대상에서 뺀다.
            lev = {code for code, h in (state.get("holdings") or {}).items()
                   if float((h or {}).get("leverage") or 1.0) > 1.0}
            if pend or lev:
                out.append((row.user_id, row.market, pend, lev))
    except Exception:  # noqa: BLE001
        logger.exception("[paper_pending] 계좌 조회 실패")
    finally:
        db.close()
    return out


async def sweep_once() -> int:
    """열려 있는 자산군의 대기 주문을 한 바퀴 체결 시도. 체결 건수를 돌려준다."""
    from app.db.database import SessionLocal
    from app.services import market_hours, paper_trading_service as pts

    targets = await asyncio.to_thread(_accounts_with_pending)
    if not targets:
        return 0

    # ★만료는 장이 닫혀 있어도 처리한다★ 국내주식 지정가는 15:30 마감과 동시에
    #   취소되는 것이 실전이다. 장중만 돌면 잡아둔 예수금이 밤새 묶여 있다.
    expired_total = await asyncio.to_thread(_expire_all, targets)

    # 체결·청산은 열려 있는 자산군만. 여기서 걸러야 쓸모없는 DB 세션과 시세
    # 조회가 아예 안 생긴다.
    targets = [t for t in targets if t[2] or t[3]]
    targets = [t for t in targets if market_hours.is_open(t[1])]
    if not targets:
        return expired_total

    # ── 시세를 자산군별로 **한 번씩만** 받는다 ──────────────────────────
    #   계좌마다 받으면 같은 종목을 회원 수만큼 조회한다. 매 분 도는 루프라
    #   그대로 두면 회원이 늘수록 외부 API 호출이 선형으로 늘어난다.
    need: dict = {}
    for _, market, pend, lev in targets:
        need.setdefault(market, set()).update(pend)
        need[market].update(lev)

    quotes: dict = {}
    for market, codes in need.items():
        codes = sorted(codes)
        got = await asyncio.gather(
            *[pts.snapshot(c, market=market) for c in codes],
            return_exceptions=True,
        )
        # 조회에 실패한 종목은 담지 않는다 — 없으면 그 주문은 이번 회차에
        # 판정하지 않고 넘어간다(§178: 못 가져온 것을 값으로 메우지 않는다).
        quotes[market] = {
            c: g for c, g in zip(codes, got)
            if g is not None and not isinstance(g, BaseException)
        }

    done_total = expired_total
    for user_id, market, pend, lev in targets:
        snaps = quotes.get(market, {})
        db = SessionLocal()
        try:
            # ★청산을 먼저 판정한다★ 증거금이 이미 날아간 자리에 예약주문을
            #   체결시키면, 없는 돈으로 산 것이 된다.
            if lev:
                prices = {c: s.last_price for c, s in snaps.items()
                          if c in lev and s is not None and s.last_price > 0}
                closed = await asyncio.to_thread(
                    _liquidate, db, user_id, market, prices)
                if closed:
                    done_total += closed
            if pend:
                filled = await pts.match_pending(db, user_id, market, snaps=snaps)
                if filled:
                    db.commit()
                    done_total += len(filled)
                    logger.info("[paper_pending] user=%s market=%s 예약주문 %d건 체결",
                                user_id, market, len(filled))
        except Exception:  # noqa: BLE001
            # 한 계좌가 실패해도 나머지는 계속 처리한다.
            logger.exception("[paper_pending] user=%s market=%s 처리 실패",
                             user_id, market)
        finally:
            db.close()
    return done_total


def _expire_all(targets) -> int:
    """유효 거래일이 지난 예약주문을 전부 취소한다. 취소 건수를 돌려준다."""
    from app.db.database import SessionLocal
    from app.services import paper_trading_service as pts

    n = 0
    for user_id, market, pend, _lev in targets:
        if not pend:
            continue
        db = SessionLocal()
        try:
            gone = pts.expire_pending(db, user_id, market)
            if gone:
                db.commit()
                n += len(gone)
        except Exception:  # noqa: BLE001
            logger.exception("[paper_pending] user=%s market=%s 만료 처리 실패",
                             user_id, market)
        finally:
            db.close()
    return n


def _liquidate(db, user_id: int, market: str, prices: dict) -> int:
    """청산가에 닿은 레버리지 포지션을 닫는다. 닫은 건수를 돌려준다.

    ★시세를 다시 받지 않는다★ 루프가 이미 받아 둔 것을 쓴다. 못 받은 종목은
    prices 에 없으므로 판정하지 않는다 — 값을 지어내 청산시키지 않는다(§178).
    """
    from app.services import paper_trading_service as pts

    if not prices:
        return 0
    acc = pts.load_account(db, user_id, market)
    done = acc.check_liquidations(prices)
    if not done:
        return 0
    pts.save_account(db, user_id, acc, market)
    db.commit()
    logger.info("[paper_pending] user=%s market=%s 강제청산 %d건",
                user_id, market, len(done))
    return len(done)


async def run_paper_pending_loop() -> None:
    """main.py lifespan 에서 create_task 로 띄우는 루프."""
    from app.services import market_hours

    logger.info("[paper_pending] 예약주문 체결 루프 시작 — 장중 %d초 주기",
                INTERVAL_OPEN_SEC)
    while True:
        try:
            await sweep_once()
        except Exception:  # noqa: BLE001
            logger.exception("[paper_pending] 루프 오류")

        any_open = any(market_hours.is_open(m)
                       for m in ("kr_stock", "us_stock", "crypto"))
        await asyncio.sleep(INTERVAL_OPEN_SEC if any_open else INTERVAL_CLOSED_SEC)
