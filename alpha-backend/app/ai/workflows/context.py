"""워크플로우 실행 컨텍스트 수집 — 정의가 선언한 `inputs` 를 실제 데이터로 채운다.

★왜 필요한가(2026-11-15)★
정의 파일은 `inputs` 를 계약으로 선언하는데, 실행기는 `workflow·user_id·timestamp_kst`
세 키만 프롬프트에 넣고 있었다. 즉 정의가 "야간 선물·환율·수급을 참고하라"고 적어도
LLM 은 그 데이터를 **한 번도 본 적이 없고**, 본문만 읽고 그럴듯한 문장을 썼다.
§178 이 금지하는 위장 중 가장 조용한 형태다 — 틀린 값이 아니라 **없는 값을 있는
것처럼** 쓴다.

원칙 두 가지:
  ⑴ **없으면 없다고 말한다.** 못 채운 입력은 사유와 함께 `unavailable` 에 남고
     프롬프트에 그대로 실린다. 0 이나 빈 배열로 메우지 않는다 — 그건 "변동 없음"으로
     읽힌다.
  ⑵ **선언과 수집이 어긋나면 검증에서 걸린다.** `KNOWN_INPUTS` 가 어휘의 정본이고
     정의의 `inputs` 는 그 부분집합이어야 한다(`registry.validate_definition`).
     수집기가 없는 이름도 어휘에는 남긴다 — 선언은 하되 실행 시 "미수신"으로
     드러나야 워크플로우 본문이 그 부재를 전제로 쓸 수 있다.

수집기는 전부 지연 import + 예외 격리다. DB 가 없거나 테이블이 비어 있어도
워크플로우는 돌아야 하고(더미 fallback 경로), 그 사실은 사유로 남는다.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
from typing import Any, Callable, Optional

logger = logging.getLogger(__name__)

#: 프롬프트에 싣는 최대 행 수·블록 크기. 워크플로우 15개가 매시 도는 구조라
#: 컨텍스트를 무제한으로 넣으면 토큰 비용이 조용히 늘어난다.
MAX_ROWS = 20
MAX_BLOCK_CHARS = 3000

def _now_naive_utc() -> dt.datetime:
    """DB 의 `func.now()` 는 SQLite 기준 naive UTC — 비교도 같은 기준으로 한다."""
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


# ─── 수집기 ─────────────────────────────────────────────────────────────────
def _account(db, user_id: int):
    from app.models.models import Account
    return db.query(Account).filter(Account.user_id == user_id).first()


def _collect_user_holdings(db, user_id: int):
    from app.models.models import Holding
    acct = _account(db, user_id)
    if acct is None:
        return None, "계좌 정보 없음"
    rows = (
        db.query(Holding)
        .filter(Holding.account_id == acct.id, Holding.quantity > 0)
        .order_by(Holding.eval_amount.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "보유 종목 0건"
    return [
        {
            "code": r.stock_code, "name": r.stock_name, "qty": r.quantity,
            "avg_price": r.avg_price, "current_price": r.current_price,
            "eval_amount": r.eval_amount, "profit": r.profit, "profit_rate": r.profit_rate,
        }
        for r in rows
    ], None


def _collect_portfolio_snapshot(db, user_id: int):
    from app.models.models import Holding
    acct = _account(db, user_id)
    if acct is None:
        return None, "계좌 정보 없음"
    count = db.query(Holding).filter(Holding.account_id == acct.id, Holding.quantity > 0).count()
    return {
        "total_assets": acct.total_assets, "cash_balance": acct.cash_balance,
        "invested_amount": acct.invested_amount,
        "total_profit": acct.total_profit, "total_profit_rate": acct.total_profit_rate,
        "daily_profit": acct.daily_profit, "daily_profit_rate": acct.daily_profit_rate,
        "holdings_count": count,
        "as_of": str(acct.created_at) if acct.created_at else None,
    }, None


def _collect_holdings_weights(db, user_id: int):
    from app.models.models import Holding
    acct = _account(db, user_id)
    if acct is None:
        return None, "계좌 정보 없음"
    rows = db.query(Holding).filter(Holding.account_id == acct.id, Holding.quantity > 0).all()
    if not rows:
        return None, "보유 종목 0건"
    base = float(acct.total_assets or 0.0)
    if base <= 0:
        return None, "총자산 0원 — 비중 계산 불가"
    items = sorted(
        ({"name": r.stock_name, "code": r.stock_code,
          "weight_pct": round(float(r.eval_amount or 0.0) / base * 100, 2)} for r in rows),
        key=lambda x: x["weight_pct"], reverse=True,
    )
    return {
        "base": "총자산", "base_amount": base, "items": items[:MAX_ROWS],
        "cash_weight_pct": round(float(acct.cash_balance or 0.0) / base * 100, 2),
    }, None


def _collect_open_orders(db, user_id: int):
    from app.models.models import Order
    rows = (
        db.query(Order)
        .filter(Order.user_id == user_id, Order.status.in_(["PENDING", "PARTIAL"]))
        .order_by(Order.created_at.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "미체결 주문 0건"
    return [
        {"code": r.stock_code, "name": r.stock_name, "type": r.order_type,
         "price": r.order_price, "qty": r.order_quantity,
         "executed_qty": r.executed_quantity, "status": r.status,
         "created_at": str(r.created_at) if r.created_at else None}
        for r in rows
    ], None


def _collect_fills(db, user_id: int):
    from app.models.models import OrderExecution
    since = _now_naive_utc() - dt.timedelta(days=1)
    rows = (
        db.query(OrderExecution)
        .filter(OrderExecution.user_id == user_id, OrderExecution.created_at >= since)
        .order_by(OrderExecution.created_at.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "최근 24시간 체결 0건"
    return [
        {"action": r.action, "boundary": r.boundary, "qty": r.fill_qty,
         "price": r.fill_price, "status": r.status, "at": str(r.created_at)}
        for r in rows
    ], None


def _collect_scheduled_strategies(db, user_id: int):
    from app.models.models import ScheduledStrategy
    now = _now_naive_utc()
    rows = (
        db.query(ScheduledStrategy)
        .filter(ScheduledStrategy.user_id == user_id, ScheduledStrategy.expires_at > now)
        .order_by(ScheduledStrategy.created_at.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "유효한 예약 전략 0건"
    return [
        {"symbol": r.symbol, "name": r.symbol_name, "asset_class": r.asset_class,
         "status": r.status, "take_profit_pct": r.take_profit_pct,
         "stop_loss_pct": r.stop_loss_pct, "entry_fill_price": r.entry_fill_price,
         "realized_pnl": r.realized_pnl, "expires_at": str(r.expires_at)}
        for r in rows
    ], None


def _collect_disclosures(db, _user_id: int):
    from app.models.models import Disclosure
    since = _now_naive_utc() - dt.timedelta(days=7)
    rows = (
        db.query(Disclosure)
        .filter(Disclosure.submitted_at >= since)
        .order_by(Disclosure.submitted_at.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "최근 7일 공시 0건"
    return [
        {"code": r.stock_code, "name": r.stock_name, "title": r.title,
         "type": r.disclosure_type, "url": r.url,
         "submitted_at": str(r.submitted_at)}
        for r in rows
    ], None


def _collect_news(db, _user_id: int):
    from app.models.models import News
    since = _now_naive_utc() - dt.timedelta(days=3)
    rows = (
        db.query(News)
        .filter(News.published_at >= since)
        .order_by(News.published_at.desc())
        .limit(MAX_ROWS)
        .all()
    )
    if not rows:
        return None, "최근 3일 뉴스 0건"
    return [
        {"title": r.title, "summary": (r.summary or "")[:200], "source": r.source,
         "url": r.url, "stocks": r.related_stocks,
         "published_at": str(r.published_at)}
        for r in rows
    ], None


def _collect_champion_params(_db, _user_id: int):
    from app.ai.autoresearch.experiment_ledger import get_champion, seed_baseline
    champ = get_champion("kospi") or seed_baseline("kospi")
    if not champ:
        return None, "챔피언 파라미터 없음"
    return {
        "asset_class": "kospi",
        "branch": champ.get("branch"),
        "score": champ.get("score"),
        "num_trades": champ.get("num_trades"),
        "params": champ.get("params", {}),
    }, None


def _collect_min_votes_config(_db, _user_id: int):
    from app.ai.autoresearch.strategy_template import MIN_VOTES
    return {"min_votes": MIN_VOTES}, None


def _realized_pnl(days: int):
    def _collect(db, user_id: int):
        from app.models.models import ScheduledStrategy
        since = _now_naive_utc() - dt.timedelta(days=days)
        rows = (
            db.query(ScheduledStrategy)
            .filter(
                ScheduledStrategy.user_id == user_id,
                ScheduledStrategy.exit_filled_at.isnot(None),
                ScheduledStrategy.exit_filled_at >= since,
            )
            .all()
        )
        if not rows:
            return None, f"최근 {days}일 청산 0건"
        pnls = [float(r.realized_pnl or 0.0) for r in rows]
        wins = sum(1 for v in pnls if v > 0)
        return {
            "window_days": days,
            "closed_trades": len(pnls),
            "realized_pnl": round(sum(pnls), 2),
            "win_count": wins,
            "loss_count": len(pnls) - wins,
            "win_rate_pct": round(wins / len(pnls) * 100, 1),
            "avg_pnl": round(sum(pnls) / len(pnls), 2),
            "max_win": round(max(pnls), 2),
            "max_loss": round(min(pnls), 2),
        }, None
    return _collect


#: 수집기 어휘 — 정의의 `inputs` 는 이 집합의 부분집합이어야 한다.
COLLECTORS: dict[str, Callable[[Any, int], tuple[Any, Optional[str]]]] = {
    "user_holdings": _collect_user_holdings,
    "portfolio_snapshot": _collect_portfolio_snapshot,
    "holdings_weights": _collect_holdings_weights,
    "open_orders": _collect_open_orders,
    "fills": _collect_fills,
    "scheduled_strategies": _collect_scheduled_strategies,
    "kr_disclosures": _collect_disclosures,
    "news_headlines": _collect_news,
    "champion_params": _collect_champion_params,
    "min_votes_config": _collect_min_votes_config,
    "realized_pnl_today": _realized_pnl(1),
    "realized_pnl_week": _realized_pnl(7),
    "realized_pnl_month": _realized_pnl(30),
}

#: 선언은 허용하되 이 저장소에 수집기가 **없는** 입력. 실행하면 사유와 함께
#: "데이터 미수신"으로 프롬프트에 실린다 — 정의를 고치지 않고도 부재가 드러난다.
UNWIRED: dict[str, str] = {
    "global_market_close": "해외 지수 수집기 미배선",
    "night_futures": "야간 선물 수집기 미배선",
    "fx_rates": "환율 수집기 미배선",
    "investor_flows": "수급(투자자별 매매) 수집기 미배선",
    "macro_calendar": "경제 일정 수집기 미배선",
    "tomorrow_calendar": "경제 일정 수집기 미배선",
    "universe_quotes": "실시간 시세 조회는 signal_scanner 경로 — 워크플로우 컨텍스트에 미배선",
    "market_breadth": "시장 폭 지표 수집기 미배선",
}

KNOWN_INPUTS: frozenset[str] = frozenset(COLLECTORS) | frozenset(UNWIRED)

#: 사용자 ID 없이도(전체 공용 실행) 수집 가능한 입력.
GLOBAL_INPUTS: frozenset[str] = frozenset({"champion_params", "min_votes_config"})


def collect_inputs(wf: Any, user_id: Optional[int]) -> tuple[dict, dict[str, str]]:
    """정의가 선언한 입력을 수집한다 → (가용 값, 미가용 사유).

    `wf.inputs` 를 기준으로 돈다 — 컨텍스트 키를 넓게 잡으면 프롬프트가 무거워지고,
    무엇보다 "무엇이 필요한지 선언한다"는 계약이 무의미해진다.
    """
    available: dict[str, Any] = {}
    unavailable: dict[str, str] = {}
    declared = list(getattr(wf, "inputs", []) or [])

    db = None
    try:
        if declared and any(name in COLLECTORS for name in declared):
            from app.db.database import SessionLocal
            db = SessionLocal()
    except Exception as e:  # noqa: BLE001 — DB 없이도 워크플로우는 돌아야 한다
        logger.warning("[workflows] context DB open 실패: %s", e)
        db = None

    try:
        for name in declared:
            if name in UNWIRED:
                unavailable[name] = UNWIRED[name]
                continue
            fn = COLLECTORS.get(name)
            if fn is None:
                unavailable[name] = "알 수 없는 입력 이름"
                continue
            if db is None:
                unavailable[name] = "DB 연결 실패"
                continue
            if user_id is None and name not in GLOBAL_INPUTS:
                unavailable[name] = "사용자 컨텍스트 없음(전체 공용 실행)"
                continue
            try:
                value, reason = fn(db, user_id)  # type: ignore[arg-type]
            except Exception as e:  # noqa: BLE001 — 수집 실패는 사유로 남긴다
                logger.warning("[workflows] context %s 수집 실패: %s", name, e)
                unavailable[name] = f"조회 실패({type(e).__name__})"
                continue
            if value is None:
                unavailable[name] = reason or "데이터 없음"
            else:
                available[name] = value
    finally:
        if db is not None:
            try:
                db.close()
            except Exception:  # noqa: BLE001
                pass

    return available, unavailable


def render_context(available: dict, unavailable: dict[str, str]) -> str:
    """프롬프트에 실을 데이터 블록. **없는 것은 없다고 적는다.**"""
    if not available and not unavailable:
        return ""
    parts: list[str] = ["## 수집된 데이터"]
    for name, value in available.items():
        block = json.dumps(value, ensure_ascii=False, default=str, indent=1)
        if len(block) > MAX_BLOCK_CHARS:
            block = block[:MAX_BLOCK_CHARS] + "\n... (잘림)"
        parts.append(f"### {name}\n```json\n{block}\n```")
    for name, reason in unavailable.items():
        parts.append(f"### {name}\n(데이터 없음 — {reason})")
    parts.append(
        "\n위에서 '데이터 없음'으로 표시된 항목을 추정·창작하지 마세요. "
        "결과에는 해당 항목을 '데이터 미수신'으로 표기하고, 그 사실이 결론에 준 영향을 밝히세요."
    )
    return "\n\n".join(parts)
