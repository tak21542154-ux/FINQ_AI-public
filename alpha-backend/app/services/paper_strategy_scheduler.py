"""모의투자 전략매매(`PaperScheduledStrategy`) 평가를 **주기적으로** 돌리는 루프.

★왜 필요해졌나★ 지금까지 전략 평가는 `GET /api/paper-trading/portfolio` 를
호출한 시점에만 일어났다 — `app/services/paper_trading_service.py::get_portfolio`
안에서 `evaluate_for_portfolio(db, user_id, market)` 를 부르고
(`app/engine/paper_strategy_engine.py:475`), 그 함수가 다시
`evaluate_active_strategies()` 를 불러 진입·DCA·익절·손절·트레일링을 판정한다.
**사용자가 화면을 열어야만** 판정이 일어난다는 뜻이다. 화면을 닫아 두면 전략이
걸어 둔 진입가·목표가·손절가를 값이 스쳐 지나가도 아무 일도 안 일어나다가,
다음에 화면을 열 때 몰아서(혹은 이미 늦게) 처리된다. ALPHA-LABEL(경쟁사) 류는
플랫폼이 상시 처리하는데 핀큐는 그렇지 않다는 게 지적의 핵심이었다.

★완전히 같은 문제를 이미 풀어놓은 형제 모듈★ `paper_pending_scheduler.py`
(예약주문 체결·강제청산)가 겪은 문제와 구조가 동일하다 — 그 파일의
`_accounts_with_pending` / `sweep_once` / `run_paper_pending_loop` 패턴을
그대로 따른다. 다른 점은 ⑴ 평가 자체(시세 조회·진입/청산 판단·주문 실행)를
중복 구현하지 않고 `evaluate_for_portfolio()` 를 그대로 재사용한다는 것,
⑵ 그래서 시세를 자산군별로 한 번에 모아 받는 최적화가 이 파일에는 없다는 것 —
`evaluate_active_strategies()` 가 이미 (user_id, market) 안에서 종목별로 한
번씩만 조회하므로, 그 경계를 넘어 또 합치려 하면 재사용 함수의 책임을
이 파일이 다시 떠안게 된다(§178: 모르는 세부를 다시 지어내지 않는다).

★한계를 분명히 적는다(§178)★
  · **주기가 곧 정밀도다.** 아래 간격마다만 평가하므로, 그 사이 스쳐 지나간
    가격은 다음 평가 때 '이미 지나친' 가격으로만 보인다. 실거래소라면 체결가에
    더 가까운 값을 받았을 자리다.
  · **간격은 예약주문 루프와 같게 둔다.** 전략 평가도 내부에서 시세를
    조회한다(`evaluate_active_strategies` → `price_map`) — 더 짧게 잡으면
    거래소 API 호출이 그만큼 늘어난다. 1단계(코인 호가 429, 커밋 3455595/
    13f910c)에서 막 캐시와 요청 합치기를 넣은 이유와 같은 맥락이라 더 좁히지
    않았다. 같은 초에 `paper_pending_scheduler` 와 겹쳐 호출돼도 1단계의 짧은
    TTL 캐시가 중복 조회를 흡수한다.
  · **서비스가 자고 있으면 돌지 않는다.** 무료 플랜은 요청이 없으면 내려간다 —
    그 동안은 전략도 멈춰 있다.
  · 그래서 `get_portfolio()` 안의 lazy 호출은 **그대로 둔다** — 이 루프가
    놓쳤을 때(막 기동했거나 콜드스타트 등) 화면을 열면 그때라도 평가되는
    편이 낫다. 둘은 중복이 아니라 이중 안전망이다(형제 모듈과 같은 설계 철학,
    `paper_pending_scheduler.py` 12~18행 참고).
"""
from __future__ import annotations

import asyncio
import logging
from typing import List, Tuple

logger = logging.getLogger(__name__)

#: 장중 점검 주기. `paper_pending_scheduler.INTERVAL_OPEN_SEC` 과 같다 — 근거는
#: 모듈 docstring 참고.
INTERVAL_OPEN_SEC = 60
#: 전 자산군이 닫혀 있을 때의 대기. 코인(crypto/spot/futures)이 24시간이라
#: 실제로는 거의 쓰이지 않는다(형제 모듈과 동일).
INTERVAL_CLOSED_SEC = 300


def _accounts_with_active_strategies() -> List[Tuple[int, str]]:
    """활성 전략(`ACTIVE_STATUSES` = pending_entry/entered)이 있는
    (user_id, market) 목록. DISTINCT.

    ★DB 에서 걸러낸다★ 활성 전략이 아예 없는 계좌는 담지 않는다. 매 분 도는
    루프라 회원이 늘수록 전량 스캔이 그대로 비용이 된다 — 형제 모듈
    `_accounts_with_pending` 과 같은 이유다.
    """
    from app.db.database import SessionLocal
    from app.models.paper_strategy import ACTIVE_STATUSES, PaperScheduledStrategy

    out: List[Tuple[int, str]] = []
    db = SessionLocal()
    try:
        rows = (
            db.query(PaperScheduledStrategy.user_id, PaperScheduledStrategy.market)
            .filter(PaperScheduledStrategy.status.in_(ACTIVE_STATUSES))
            .distinct()
            .all()
        )
        out = [(row[0], row[1]) for row in rows]
    except Exception:  # noqa: BLE001
        logger.exception("[paper_strategy] 계좌 조회 실패")
    finally:
        db.close()
    return out


async def sweep_once() -> int:
    """활성 전략이 있는 (user_id, market) 을 한 바퀴 평가한다.

    평가를 마친 (user_id, market) 건수를 돌려준다(평가 내부에서 실제로 주문이
    났는지는 세지 않는다 — `evaluate_for_portfolio` 가 그 결과를 돌려주지
    않는다, 그 함수의 설계를 바꾸지 않는다).
    """
    from app.db.database import SessionLocal
    from app.engine import paper_strategy_engine as pse
    from app.services import market_hours

    targets = await asyncio.to_thread(_accounts_with_active_strategies)
    if not targets:
        return 0

    # 닫혀 있는 자산군은 건너뛴다 — 열어 봐도 주문이 나갈 수 없는데 시세
    # 조회만 발생시킬 이유가 없다(형제 모듈과 같은 판단).
    targets = [t for t in targets if market_hours.is_open(t[1])]
    if not targets:
        return 0

    done = 0
    for user_id, market in targets:
        db = SessionLocal()
        try:
            # evaluate_for_portfolio 는 내부 평가 실패를 이미 삼키고 로그로
            # 남긴다(app/engine/paper_strategy_engine.py). 그래도 DB 세션
            # 생성 자체가 실패하는 경우까지 대비해 여기서도 감싼다 — 한
            # 계좌가 터져도 나머지 계좌 평가를 막지 않는다(형제 모듈과 동일).
            await pse.evaluate_for_portfolio(db, user_id, market)
            done += 1
        except Exception:  # noqa: BLE001
            logger.exception(
                "[paper_strategy] user=%s market=%s 평가 실패", user_id, market)
        finally:
            db.close()
    return done


async def run_paper_strategy_loop() -> None:
    """main.py lifespan 에서 `_spawn` 으로 띄우는 루프."""
    from app.services import market_hours

    logger.info("[paper_strategy] 전략매매 평가 루프 시작 — 장중 %d초 주기",
                INTERVAL_OPEN_SEC)
    while True:
        try:
            await sweep_once()
        except Exception:  # noqa: BLE001
            logger.exception("[paper_strategy] 루프 오류")

        any_open = any(market_hours.is_open(m)
                       for m in ("kr_stock", "us_stock", "crypto"))
        await asyncio.sleep(INTERVAL_OPEN_SEC if any_open else INTERVAL_CLOSED_SEC)
