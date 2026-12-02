"""포트폴리오 종합 — 5자산군 통합 KRW 환산 (v10.4 — 2026-05-14)

사용자의 모든 인스턴스를 합산하여:
- 자산군별 합계 (KRW 환산)
- 전체 평가금액 + 가용현금 + 누적 손익
- 진행 중 예약매매 / 청산 완료 손익

화면별 응답 표준화.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.models import ScheduledStrategy, TradingInstance, User
from app.models.paper_account import PaperAccountState
from app.services.fx_rate import detect_currency, get_usd_krw, to_krw
from app.services.portfolio_pnl_text import today_pnl_unconfirmed_note
from app.services.portfolio_mock_valuation import (
    REASON_LIVE,
    REASON_NOT_OPENED,
    REASON_SHARED,
    REASON_UNPRICED,
    amounts_from_paper_state,
    paper_market_for,
)

logger = logging.getLogger(__name__)


ASSET_CLASSES = ("stock", "us_stock", "crypto", "spot", "futures")


def _valuation_notice(inst_rows: list[dict[str, Any]]) -> str:
    """금액을 못 읽은 계좌가 있으면 **몇 개인지** 적는다 — 없으면 0글자다.

    ★왜 수를 적나★ 「일부 계좌」 같은 말은 고객이 어느 화면을 열어야 할지 모른다.
    문장 꼴은 같은 저장소의 `PaperAccount.valuation` 의 `notice` 와 맞춘다.
    """
    missing = [r for r in inst_rows if not r["valuation_available"]]
    if not missing:
        return ""
    return (
        f"금액을 가져오지 못한 {len(missing)}개 계좌는 합계에서 제외했습니다 "
        f"— 총자산은 실제와 다를 수 있습니다."
    )


def build_user_portfolio(db: Session, user: User) -> dict[str, Any]:
    """단일 사용자의 통합 포트폴리오 스냅샷.

    Returns:
        {
          summary: { total_krw, asset_krw, cash_krw, today_pnl_krw, today_pnl_pct, today_pnl_pct_known },
          by_asset_class: { stock: {...}, us_stock: {...}, crypto: {...}, spot: {...}, futures: {...} },
          instances: [{id, name, asset_class, broker, total_krw, ...}],
          scheduled: { pending, entered, exited_today, realized_pnl_krw_today },
          fx: { usd_krw, ts },
        }
    """
    usd_krw = get_usd_krw()

    instances = (
        db.query(TradingInstance)
        .filter(TradingInstance.user_id == user.id)
        .all()
    )

    by_class: dict[str, dict[str, Any]] = {
        c: {
            "asset_krw": 0.0,
            "cash_krw": 0.0,
            "count": 0,
            "running": 0,
            #: ★이 자산군의 금액을 ⟪단정했는가⟫ (2026-10-08)★ False 면 위의
            #: `asset_krw`·`cash_krw` 0 은 「없다」가 아니라 「못 읽었다」다 —
            #: 화면·봇은 그 0 과 `pct` 를 그리지 말고 못 읽었다고 적는다(§178).
            "asset_known": False,
            "cash_known": False,
        }
        for c in ASSET_CLASSES
    }
    inst_rows: list[dict[str, Any]] = []

    total_asset = 0.0
    total_cash = 0.0

    # ── 모의계좌 금액을 ⟪실제로 있는 자리⟫ 에서 읽는다 (2026-10-08) ─────────
    # ★종전★ `getattr(inst, "total_asset", 0)`·`getattr(inst, "available_cash", 0)`
    #   — **그 두 칸은 `TradingInstance` 에 없다.** 그래서 기본값 0 이 늘 돌아왔고
    #   모든 고객의 통합 포트폴리오가 「총자산 0원」 이었다
    #   (같은 함수의 `is_running` 이 같은 사유로 늘 False 였다 — `9442d5ee9`).
    # ★모의계좌는 ⟪회원 1인당 자산군별 1행⟫ 이다★ `PaperAccountState` — 인스턴스별이
    #   아니다. 그래서 금액은 **자산군마다 한 번만** 더한다(인스턴스마다 더하면
    #   같은 돈을 두 번 세어 총자산이 부풀려진다).
    mock_markets: dict[str, str] = {}      # asset_class → paper market
    mock_inst_ids: dict[str, list[int]] = {}  # asset_class → 모의 인스턴스 id
    for inst in instances:
        if not bool(getattr(inst, "is_mock", True)):
            continue
        ac0 = (inst.asset_class or "stock").lower()
        mk = paper_market_for(ac0)
        if not mk:
            continue
        mock_markets[ac0] = mk
        mock_inst_ids.setdefault(ac0, []).append(inst.id)

    paper_by_ac: dict[str, dict[str, Any] | None] = {}
    if mock_markets:
        # ★읽기만 한다★ `paper_trading_service.load_account` 는 없는 행을 만들고
        #   `flush` 한다(`_row`). 통합 포트폴리오는 조회 화면이고 관리자 합산
        #   (`aggregate_all_users`)은 전 회원을 돈다 — 조회가 계좌를 열어 버리면
        #   「아직 안 열었다」와 「열어서 본전이다」가 구별되지 않는다(§178).
        rows = (
            db.query(PaperAccountState)
            .filter(
                PaperAccountState.user_id == user.id,
                PaperAccountState.market.in_(sorted(set(mock_markets.values()))),
            )
            .all()
        )
        state_by_market = {r.market: r.state for r in rows}
        for ac0, mk in mock_markets.items():
            paper_by_ac[ac0] = amounts_from_paper_state(state_by_market.get(mk))

    #: 평가금액을 단정하지 못한 자산군 — 화면이 「총자산」을 단정하지 않게 한다.
    unvalued_classes: list[str] = []

    for inst in instances:
        ac = (inst.asset_class or "stock").lower()
        if ac not in by_class:
            by_class[ac] = {
                "asset_krw": 0.0,
                "cash_krw": 0.0,
                "count": 0,
                "running": 0,
                "asset_known": False,
                "cash_known": False,
            }

        cur = detect_currency(ac)
        is_mock = bool(getattr(inst, "is_mock", True))

        # ★이 계좌의 금액을 적을 수 있는 회인가★ 모의계좌는 자산군별 1개라,
        #   그 자산군에 모의 인스턴스가 **하나뿐인 회에만** 계좌별 금액으로
        #   적을 수 있다. 둘 이상이면 쪼갤 근거가 없어 ⟪모른다⟫ 고 말한다(§178).
        paper = paper_by_ac.get(ac) if is_mock else None
        sole = is_mock and len(mock_inst_ids.get(ac, ())) == 1
        raw_asset = 0.0
        raw_cash = 0.0
        valuation_available = False
        valuation_reason = ""
        if not is_mock:
            valuation_reason = REASON_LIVE
        elif paper is None:
            valuation_reason = REASON_NOT_OPENED
        elif not sole:
            valuation_reason = REASON_SHARED
        else:
            raw_cash = float(paper["cash"])
            if paper["valued"]:
                raw_asset = float(paper["stock_value"])
                valuation_available = True
            else:
                valuation_reason = REASON_UNPRICED
        asset_krw = to_krw(raw_asset, cur)
        cash_krw = to_krw(raw_cash, cur)

        # ★`is_running` 이라는 칸은 `TradingInstance` 에 없다(2026-10-08)★
        # 종전 `bool(getattr(inst, "is_running", False))` 는 모델·런타임 마이그레이션
        # (`db/runtime_migrations.py`) 어디에도 없는 이름을 물어, **모든 고객의
        # 모든 계좌에서 언제나 `False`** 였다. 그래서 폰 「통합 포트폴리오」는
        # 돌고 있는 계좌를 「가동 0」·회색 점으로 그렸다(`app/portfolio.tsx` 의
        # `s.running_count`·`v.running`·`i.is_running`).
        # 실제 칸은 `status` 다(`running / paused / stopped / error`) — 이 저장소가
        # 이미 같은 이름을 같은 식으로 셈한다(`routes/admin_monitor.py:188`
        # `"is_running": inst.status == "running"`). 그 한 벌과 글자까지 맞춘다.
        running = (getattr(inst, "status", None) or "").lower() == "running"

        # ★금액은 여기서 더하지 않는다★ 모의계좌가 자산군별 1개라, 인스턴스마다
        #   더하면 같은 자산군에 모의 인스턴스가 둘인 고객의 총자산이 **두 배**로
        #   적힌다. 금액은 이 고리가 끝난 뒤 자산군마다 한 번 더한다.
        by_class[ac]["count"] += 1
        if running:
            by_class[ac]["running"] += 1

        inst_rows.append(
            {
                "id": inst.id,
                "name": inst.name,
                "broker_type": inst.broker_type,
                "asset_class": ac,
                "currency": cur,
                "raw_asset": raw_asset,
                "raw_cash": raw_cash,
                "asset_krw": round(asset_krw, 2),
                "cash_krw": round(cash_krw, 2),
                "is_running": running,
                "is_mock": is_mock,
                #: ★금액을 단정했는가★ False 면 `raw_*`·`*_krw` 는 0 이고 그 0 은
                #: 「없다」가 아니라 「못 읽었다」다 — 화면이 사유를 적는다(§178).
                "valuation_available": valuation_available,
                "valuation_reason": valuation_reason,
            }
        )

    # ── 금액은 자산군마다 한 번 더한다 (모의계좌는 자산군별 1개다) ──────────
    for ac0, amounts in paper_by_ac.items():
        if amounts is None or ac0 not in by_class:
            continue
        cur0 = detect_currency(ac0)
        by_class[ac0]["cash_krw"] += to_krw(float(amounts["cash"]), cur0)
        total_cash += to_krw(float(amounts["cash"]), cur0)
        # ★현금은 시세가 필요 없다 — 모의계좌 상태가 있으면 그 값은 확정이다★
        by_class[ac0]["cash_known"] = True
        if amounts["valued"]:
            by_class[ac0]["asset_krw"] += to_krw(float(amounts["stock_value"]), cur0)
            total_asset += to_krw(float(amounts["stock_value"]), cur0)
            # ★보유 0종목이라 평가금액 0 이 ⟪확정⟫ 인 회에만 켠다★
            by_class[ac0]["asset_known"] = True
        else:
            # ★현재가 없이 보유 평가금액을 단정하지 않는다★ 0 으로 대신 적으면
            #   그것이 바로 이 결함이었다 — 못 읽었다고 말한다.
            unvalued_classes.append(ac0)

    # 오늘 청산된 예약매매 손익 (KRW 환산은 자산군별로)
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    exited_rows = (
        db.query(ScheduledStrategy)
        .filter(
            ScheduledStrategy.user_id == user.id,
            ScheduledStrategy.status == "exited",
            ScheduledStrategy.exit_filled_at >= today,
        )
        .all()
    )
    realized_today_krw = 0.0
    for s in exited_rows:
        cur = detect_currency(s.asset_class)
        realized_today_krw += to_krw(float(s.realized_pnl or 0), cur)

    # ★이 합이 ⟪확정된 실현손익인가⟫ 를 세어 둔다 (2026-10-08)★
    #  실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
    #  `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다
    #  (`scheduled_strategy_engine:2701~2732` · `exit_fill_source='assumed_ack'`).
    #  재폴링·대사가 **진짜 체결가로 되쓰면**(`_sync_strategy_fill:958~963`) 그
    #  수가 말없이 바뀐다 — 그래서 전략 한 줄은 PC·폰 둘 다 2026-09-26 부터
    #  「청산 체결 확인 중 — 확정되면 이 실현손익이 바뀔 수 있습니다.」 를 적는다
    #  (`lib/scheduledExitPending.ts`). 그런데 **그 줄들을 더한 이 수**는 그 칸을
    #  한 번도 보지 않아, 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI
    #  컨텍스트가 합계를 **확정된 수처럼** 내보냈다(§178).
    #  ★판정은 전략 한 줄과 같은 잣대다★ 라우트 `_to_dict` 가 싣는
    #  `bool(getattr(s, "exit_fill_confirmed", False))` 그대로다 — 다른 잣대를
    #  쓰면 같은 매매를 두고 목록과 합계가 서로 다른 말을 한다.
    #  ★합은 한 원도 바꾸지 않는다★ 이 조각은 ⟪확정이 아닌 것을 확정이라고
    #  적지 않게⟫ 만 한다.
    unconfirmed_exits = sum(
        1 for s in exited_rows
        if not bool(getattr(s, "exit_fill_confirmed", False))
    )

    pending = (
        db.query(func.count(ScheduledStrategy.id))
        .filter(
            ScheduledStrategy.user_id == user.id,
            ScheduledStrategy.status == "pending_entry",
        )
        .scalar()
        or 0
    )
    entered = (
        db.query(func.count(ScheduledStrategy.id))
        .filter(
            ScheduledStrategy.user_id == user.id,
            ScheduledStrategy.status == "entered",
        )
        .scalar()
        or 0
    )

    # ★오늘 손익률의 분모를 ⟪가졌는가⟫ 를 따로 말한다 (2026-10-08)★
    #  이 비율의 분모는 `total_asset`(보유 평가금액 합)인데, 그 값이 늘어나는
    #  자리는 위 고리의 `if amounts["valued"]` 한 곳뿐이고 — 그 갈래의
    #  `stock_value` 는 **언제나 `0.0`** 이다(`amounts_from_paper_state` 는
    #  보유 0종목인 회에만 `valued=True` 로 두고 그때 `stock_value=0.0` 이다).
    #  ⟹ `total_asset` 은 **어느 고객에게도 0 보다 커지지 않는다** → 아래 식은
    #  늘 `else 0.0` 로 떨어져 **모든 고객의 오늘 손익률이 언제나 `0.00%`** 였다.
    #  그 0 이 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 컨텍스트에
    #  **확정된 수**로 나가, 오늘 50만원을 번 고객이 「▲ 500,000 (+0.00%)」 를
    #  읽었다 — 그 0 은 「안 벌었다」가 아니라 「비율을 낼 분모가 없다」다(§178).
    #  ★분모를 새로 정하지 않았다★ 「오늘 손익률의 분모는 보유 평가금액인가
    #  총평가인가」는 제품이 정할 몫이다 — 이 조각은 ⟪못 낸 비율을 0 이라고
    #  적지 않게⟫ 만 한다(식은 0줄 바뀐다).
    pnl_pct_known = total_asset > 0
    pnl_pct = (realized_today_krw / total_asset * 100) if pnl_pct_known else 0.0

    # by_class 반올림
    for c in by_class:
        by_class[c]["asset_krw"] = round(by_class[c]["asset_krw"], 2)
        by_class[c]["cash_krw"] = round(by_class[c]["cash_krw"], 2)
        by_class[c]["pct"] = round(
            (by_class[c]["asset_krw"] / total_asset * 100) if total_asset > 0 else 0,
            2,
        )

    return {
        "summary": {
            "total_krw": round(total_asset + total_cash, 2),
            "asset_krw": round(total_asset, 2),
            "cash_krw": round(total_cash, 2),
            "today_pnl_krw": round(realized_today_krw, 2),
            "today_pnl_pct": round(pnl_pct, 4),
            #: ★위 비율이 ⟪낸 값인가⟫★ False 면 `today_pnl_pct` 0 은 「0%」가
            #: 아니라 「분모가 없어 못 냈다」다 — 화면·봇은 그 수를 그리지 말고
            #: 못 냈다고 적는다(§178). `today_pnl_krw` 는 영향이 없다(확정값이다).
            "today_pnl_pct_known": pnl_pct_known,
            #: ★위 금액이 ⟪확정된 실현손익인가⟫★ False 면 접수(ack)까지만 확인된
            #: 청산이 섞여 있다 — 화면·봇은 그 합을 확정된 수처럼 그리지 말고
            #: 아래 `today_pnl_notice` 를 함께 적는다(§178).
            "today_pnl_confirmed": unconfirmed_exits == 0,
            #: 그중 확인 전인 건수 — 0 이면 위가 True 이고 아래는 0글자다.
            "unconfirmed_exits": unconfirmed_exits,
            #: 그 사실을 적은 한 문장(한 벌: `portfolio_pnl_text`). 0건이면 "".
            "today_pnl_notice": today_pnl_unconfirmed_note(unconfirmed_exits),
            "instance_count": len(instances),
            "running_count": sum(1 for r in inst_rows if r["is_running"]),
            #: ★총자산을 단정할 수 있는가★ 금액을 못 읽은 계좌가 하나라도 있으면
            #: False 다 — 화면이 「총자산」 을 확정된 수처럼 그리지 않게 한다(§178).
            "valuation_complete": bool(inst_rows) and all(
                r["valuation_available"] for r in inst_rows
            ),
            #: 금액을 못 읽은 계좌 수 — 0 이면 위가 True 다.
            "unvalued_instances": sum(
                1 for r in inst_rows if not r["valuation_available"]
            ),
            #: 보유 종목 현재가를 못 가져와 평가금액을 비운 자산군.
            "unvalued_asset_classes": sorted(set(unvalued_classes)),
            "notice": _valuation_notice(inst_rows),
        },
        "by_asset_class": by_class,
        "instances": inst_rows,
        "scheduled": {
            "pending": int(pending),
            "entered": int(entered),
            "exited_today": len(exited_rows),
            "realized_pnl_krw_today": round(realized_today_krw, 2),
            #: 그 합에 섞인 ⟪체결 확인 전⟫ 청산 건수 — `summary` 와 같은 수다.
            "unconfirmed_exits": unconfirmed_exits,
        },
        "fx": {
            "usd_krw": round(usd_krw, 2),
            "ts": datetime.now(timezone.utc).isoformat(),
        },
    }


def aggregate_all_users(db: Session) -> dict[str, Any]:
    """관리자용 — 전체 사용자 합산."""
    users = db.query(User).filter(User.is_active == True).all()
    grand_total_krw = 0.0
    by_class_total: dict[str, float] = {c: 0.0 for c in ASSET_CLASSES}
    user_count = 0

    for u in users:
        snap = build_user_portfolio(db, u)
        grand_total_krw += snap["summary"]["total_krw"]
        for c, v in snap["by_asset_class"].items():
            by_class_total[c] = by_class_total.get(c, 0) + v["asset_krw"]
        if snap["summary"]["total_krw"] > 0:
            user_count += 1

    return {
        "grand_total_krw": round(grand_total_krw, 2),
        "by_asset_class_krw": {c: round(v, 2) for c, v in by_class_total.items()},
        "active_users": user_count,
        "total_users": len(users),
    }
