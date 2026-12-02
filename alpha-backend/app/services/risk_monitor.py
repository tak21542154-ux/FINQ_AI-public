"""실시간 리스크 모니터 (v10 — 2026-05-13)

사용자별 노출도 / 일일 손실 / 포지션 집중도를 계산하고 임계 도달 시 RiskAlert 생성.

규칙(MVP):
- daily_loss_threshold : 일일 실현손익 ≤ -임계% → critical
- exposure_ratio       : 보유종목 평가금액 / (잔고+평가) > 임계% → warning
- position_concentration: 단일 종목 비중 > 임계% → warning

후속: 주기 cron 으로 호출하여 RiskAlert 영속 + 텔레그램 발송 가능.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.models import Holding, Order, RiskAlert, User

logger = logging.getLogger(__name__)


# 기본 임계값 — 사용자/관리자가 추후 조정 가능
DEFAULT_DAILY_LOSS_PCT = -3.0          # -3% 이상 손실 → critical
DEFAULT_EXPOSURE_PCT = 80.0            # 노출도 80% 이상 → warning
DEFAULT_CONCENTRATION_PCT = 40.0       # 단일 종목 40% 이상 → warning


def compute_user_risk(db: Session, user_id: int) -> dict:
    """사용자 1명의 리스크 스냅샷 계산.

    Returns: {exposure_pct, concentration_pct, top_symbol, daily_pnl_pct, alerts}
    """
    holdings = db.query(Holding).filter(Holding.user_id == user_id).all()

    total_value = 0.0
    top_value = 0.0
    top_symbol = ""
    for h in holdings:
        qty = float(h.quantity or 0)
        price = float(getattr(h, "current_price", 0) or getattr(h, "avg_price", 0) or 0)
        v = qty * price
        total_value += v
        if v > top_value:
            top_value = v
            top_symbol = h.symbol if hasattr(h, "symbol") else (h.code if hasattr(h, "code") else "?")

    # 잔고 추정 — Order 의 cash_balance 같은 컬럼이 없으면 0
    # (실거래 모델이 풍부하지 않은 경우 단순화)
    user = db.query(User).filter(User.id == user_id).first()
    cash = float(getattr(user, "deposit", 0) or 0) if user else 0
    equity = total_value + cash
    exposure_pct = (total_value / equity * 100) if equity > 0 else 0
    concentration_pct = (top_value / total_value * 100) if total_value > 0 else 0

    # 오늘 실현손익 추정 — 오늘 체결된 매도 주문 합계
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    realized_today = (
        db.query(func.coalesce(func.sum(getattr(Order, "realized_pnl", None) or 0), 0))
        .filter(Order.user_id == user_id, Order.created_at >= today)
        .scalar()
        if hasattr(Order, "realized_pnl")
        else 0
    )
    daily_pnl_pct = (float(realized_today or 0) / equity * 100) if equity > 0 else 0

    alerts: list[dict] = []
    if daily_pnl_pct <= DEFAULT_DAILY_LOSS_PCT:
        alerts.append(
            {
                "severity": "critical",
                "rule": "daily_loss_threshold",
                "message": f"오늘 손실 {daily_pnl_pct:.2f}% (임계 {DEFAULT_DAILY_LOSS_PCT}%)",
                "value_observed": daily_pnl_pct,
                "threshold": DEFAULT_DAILY_LOSS_PCT,
            }
        )
    if exposure_pct >= DEFAULT_EXPOSURE_PCT:
        alerts.append(
            {
                "severity": "warning",
                "rule": "exposure_ratio",
                "message": f"노출도 {exposure_pct:.1f}% (임계 {DEFAULT_EXPOSURE_PCT}%)",
                "value_observed": exposure_pct,
                "threshold": DEFAULT_EXPOSURE_PCT,
            }
        )
    if concentration_pct >= DEFAULT_CONCENTRATION_PCT:
        alerts.append(
            {
                "severity": "warning",
                "rule": "position_concentration",
                "message": f"단일 종목 {top_symbol} 비중 {concentration_pct:.1f}% (임계 {DEFAULT_CONCENTRATION_PCT}%)",
                "value_observed": concentration_pct,
                "threshold": DEFAULT_CONCENTRATION_PCT,
            }
        )

    return {
        "user_id": user_id,
        "total_value": round(total_value, 2),
        "cash": round(cash, 2),
        "equity": round(equity, 2),
        "exposure_pct": round(exposure_pct, 2),
        "concentration_pct": round(concentration_pct, 2),
        "top_symbol": top_symbol,
        "daily_pnl_pct": round(daily_pnl_pct, 2),
        "alerts": alerts,
    }


def persist_alerts(db: Session, user_id: int, alerts: list[dict]) -> int:
    """동일 룰의 활성(미해소) 알림이 1시간 이내 이미 있으면 skip — 스팸 방지."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=1)
    inserted = 0
    for a in alerts:
        existing = (
            db.query(RiskAlert)
            .filter(
                RiskAlert.user_id == user_id,
                RiskAlert.rule == a["rule"],
                RiskAlert.resolved_at.is_(None),
                RiskAlert.created_at >= cutoff,
            )
            .first()
        )
        if existing:
            continue
        db.add(
            RiskAlert(
                user_id=user_id,
                severity=a["severity"],
                rule=a["rule"],
                message=a["message"][:255],
                value_observed=a.get("value_observed"),
                threshold=a.get("threshold"),
            )
        )
        inserted += 1
    if inserted:
        db.commit()
    return inserted


def list_alerts(
    db: Session,
    user_id: Optional[int] = None,
    severity: Optional[str] = None,
    resolved: Optional[bool] = None,
    limit: int = 200,
) -> list[RiskAlert]:
    q = db.query(RiskAlert)
    if user_id is not None:
        q = q.filter(RiskAlert.user_id == user_id)
    if severity:
        q = q.filter(RiskAlert.severity == severity)
    if resolved is True:
        q = q.filter(RiskAlert.resolved_at.isnot(None))
    elif resolved is False:
        q = q.filter(RiskAlert.resolved_at.is_(None))
    return q.order_by(RiskAlert.created_at.desc()).limit(min(limit, 1000)).all()
