"""모의투자 전략매매 REST API — /api/paper-trading/strategy/*

실전 예약매매(`app/api/routes/scheduled_strategy.py`)와 **최대한 같은 응답
모양**을 유지한다 — Phase 2 에서 데스크톱 `StrategyForm.tsx`(실전 전략 등록
폼)를 재사용하기 위해서다(토니 지시). 다른 점:

  · 요청의 `instance_id`(증권사 계좌) 대신 `market`(모의투자 자산군 키 —
    kr_stock/crypto/us_stock/spot/futures)을 받는다. `asset_class`·`venue`는
    받지 않는다 — 모의투자는 venue 라우팅(KRX/NXT)이 없고, asset_class 는
    `market` 에서 서버가 유도한다(클라이언트가 둘을 따로 보내 서로 어긋나는
    상태를 만들 수 없게 한다).
  · 사전 동의(`consent_accepted`/`consent_signature`)가 **필수가 아니다** —
    실전 동의 문구는 실자금이 자동매매된다는 사실에 대한 자본시장법 §6(무인가
    일임매매) 대비용이고, 모의투자는 실자금이 움직이지 않아 그 근거가 적용되지
    않는다(판단 근거는 `app/models/paper_strategy.py` 머리말).
  · 체결 확인(`entry_fill_confirmed` 등)은 항상 `True`/`"paper"` 로 고정한다 —
    모의투자 체결은 브로커 접수-대기(ack-only) 상태가 없이 즉시 확정된다.

Phase 1 은 진입·물타기(DCA)·절반매도·전량청산(익절/손절/트레일링/보유선)·
반복매매만 평가한다. 자동보유선·분할매수/매도·종가매수/매도·신용거래는 등록은
받되(Phase 2 폼 호환) 아직 효과가 없다 — 그 사실을 `unevaluated_fields` 로
고지한다(§178: 조용한 미지원 금지).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.models.paper_strategy import ACTIVE_STATUSES, PAPER_MARKETS, PaperScheduledStrategy

# ★엔진·실전과 같은 한 벌★ 고객이 읽는 상태·사유 이름을 여기서 다시 적으면
#   엔진이 쓰는 것과 화면이 말하는 것이 갈린다(실전 라우트와 같은 이유).
from app.engine.scheduled_strategy_engine import _exit_reason_label, _strategy_status_label

router = APIRouter(prefix="/api/paper-trading/strategy", tags=["모의투자 전략매매"])

#: Phase 1 에서 등록은 받되 평가하지 않는 필드 — 응답에 그대로 실어 조용한
#: 미지원을 없앤다(§178). 값을 바꿔도 효과가 없다는 사실을 프론트가 보여줄 수 있다.
UNEVALUATED_FIELDS = (
    "auto_hold_enabled", "sell_at_close", "buy_at_close",
    "split_buy_count", "split_sell_count", "use_credit",
)


class PaperStrategyCreate(BaseModel):
    market: str = Field(..., pattern="^(kr_stock|crypto|us_stock|spot|futures)$")
    symbol: str = Field(..., min_length=1)
    symbol_name: str = ""

    entry_condition_type: str = Field(
        default="price_below",
        pattern="^(price_below|price_above|rsi_below|macd_cross_up|ma_cross_up|bb_lower|market|finq_condition)$",
    )
    entry_value: float = 0.0
    entry_size_type: str = Field(default="krw", pattern="^(usdt|krw|shares|percent_balance)$")
    entry_size_value: float = Field(..., gt=0)

    take_profit_pct: float = 2.0
    stop_loss_pct: float = 1.5
    trailing_arm_pct: Optional[float] = None
    trailing_distance_pct: Optional[float] = None
    use_market_exit: bool = True

    dca_max_tiers: int = Field(default=1, ge=1, le=10)
    dca_drop_pct: float = Field(default=0.0, ge=0, le=50)
    dca_multiplier: float = Field(default=1.0, ge=1, le=10)
    half_sell_pct: Optional[float] = Field(default=None, ge=0.1, le=100)

    recursive: bool = False
    recursive_max_cycles: int = Field(default=0, ge=0, le=100)
    hold_line_pct: Optional[float] = Field(default=None, ge=0.1, le=90)

    # Phase 1 미평가(등록만 가능 — 효과 없음). 데스크톱 StrategyForm.tsx 가 이미
    # 이 이름으로 보내는 값을 422 로 거절하지 않기 위해 받아 둔다.
    auto_hold_enabled: bool = False
    auto_hold_first_pct: float = Field(default=3.0, ge=0.1, le=100)
    auto_hold_step_pct: float = Field(default=3.0, ge=0.1, le=100)
    auto_hold_scale_pct: float = Field(default=30.0, ge=1, le=100)
    sell_at_close: bool = False
    buy_at_close: bool = False
    close_time_kst: str = Field(default="15:20", pattern="^([01]?[0-9]|2[0-3]):[0-5][0-9]$")
    split_buy_count: int = Field(default=1, ge=1, le=20)
    split_buy_interval_sec: int = Field(default=30, ge=0, le=3600)
    split_sell_count: int = Field(default=1, ge=1, le=20)
    split_sell_interval_sec: int = Field(default=30, ge=0, le=3600)
    use_credit: bool = False

    expires_in_days: int = Field(default=5, ge=1, le=30)

    consent_accepted: bool = False
    consent_signature: str = ""
    note: str = ""


def _to_out(s: PaperScheduledStrategy) -> dict:
    return {
        "id": s.id,
        "user_id": s.user_id,
        "market": s.market,
        "symbol": s.symbol,
        "symbol_name": s.symbol_name or "",
        "entry_condition_type": s.entry_condition_type,
        "entry_value": s.entry_value or 0.0,
        "entry_size_type": s.entry_size_type,
        "entry_size_value": s.entry_size_value or 0.0,
        "take_profit_pct": s.take_profit_pct,
        "stop_loss_pct": s.stop_loss_pct,
        "trailing_arm_pct": s.trailing_arm_pct,
        "trailing_distance_pct": s.trailing_distance_pct,
        "use_market_exit": s.use_market_exit,
        "dca_max_tiers": s.dca_max_tiers,
        "dca_drop_pct": s.dca_drop_pct,
        "dca_multiplier": s.dca_multiplier,
        "dca_current_tier": s.dca_current_tier or 0,
        "half_sell_pct": s.half_sell_pct,
        "half_sold": bool(s.half_sold),
        "recursive": bool(s.recursive),
        "recursive_max_cycles": s.recursive_max_cycles or 0,
        "cycle_count": s.cycle_count or 0,
        "hold_line_pct": s.hold_line_pct,
        "status": s.status,
        "status_label": _strategy_status_label(s.status),
        "entry_filled_at": s.entry_filled_at.isoformat() if s.entry_filled_at else None,
        "entry_fill_price": s.entry_fill_price or 0.0,
        "entry_fill_qty": s.entry_fill_qty or 0.0,
        "exit_filled_at": s.exit_filled_at.isoformat() if s.exit_filled_at else None,
        "exit_fill_price": s.exit_fill_price or 0.0,
        "exit_fill_qty": s.exit_fill_qty,
        "exit_reason": s.exit_reason or "",
        "exit_reason_label": _exit_reason_label(s.exit_reason or ""),
        "realized_pnl": s.realized_pnl or 0.0,
        "realized_pnl_pct": s.realized_pnl_pct or 0.0,
        "last_check_at": s.last_check_at.isoformat() if s.last_check_at else None,
        "last_check_note": s.last_check_note or "",
        "last_fail_reason": s.last_fail_reason or "",
        "expires_at": s.expires_at.isoformat() if s.expires_at else None,
        "note": s.note or "",
        # 모의투자 체결은 항상 즉시 확정 — 실전 응답 모양과 맞춘 고정값.
        "entry_fill_confirmed": True,
        "exit_fill_confirmed": True,
        "entry_fill_source": "paper",
        "exit_fill_source": "paper",
        "live_order_supported": True,
        "live_order_notice": "",
        # Phase 1 에서 등록만 되고 아직 평가하지 않는 필드 — 조용한 미지원 금지(§178).
        "unevaluated_fields": list(UNEVALUATED_FIELDS),
    }


@router.post("/register", summary="모의투자 전략매매 등록")
async def register(
    req: PaperStrategyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    s = PaperScheduledStrategy(
        user_id=current_user.id,
        market=req.market,
        symbol=req.symbol.strip(),
        symbol_name=req.symbol_name or "",
        entry_condition_type=req.entry_condition_type,
        entry_value=req.entry_value,
        entry_size_type=req.entry_size_type,
        entry_size_value=req.entry_size_value,
        take_profit_pct=req.take_profit_pct,
        stop_loss_pct=req.stop_loss_pct,
        trailing_arm_pct=req.trailing_arm_pct,
        trailing_distance_pct=req.trailing_distance_pct,
        use_market_exit=req.use_market_exit,
        dca_max_tiers=req.dca_max_tiers,
        dca_drop_pct=req.dca_drop_pct,
        dca_multiplier=req.dca_multiplier,
        dca_current_tier=0,
        half_sell_pct=req.half_sell_pct,
        half_sold=False,
        recursive=req.recursive,
        recursive_max_cycles=req.recursive_max_cycles,
        cycle_count=0,
        hold_line_pct=req.hold_line_pct,
        auto_hold_enabled=req.auto_hold_enabled,
        auto_hold_first_pct=req.auto_hold_first_pct,
        auto_hold_step_pct=req.auto_hold_step_pct,
        auto_hold_scale_pct=req.auto_hold_scale_pct,
        sell_at_close=req.sell_at_close,
        buy_at_close=req.buy_at_close,
        close_time_kst=req.close_time_kst,
        split_buy_count=req.split_buy_count,
        split_buy_interval_sec=req.split_buy_interval_sec,
        split_sell_count=req.split_sell_count,
        split_sell_interval_sec=req.split_sell_interval_sec,
        use_credit=req.use_credit,
        status="pending_entry",
        expires_at=now + timedelta(days=req.expires_in_days),
        consent_accepted=(req.consent_accepted or None),
        consent_signature=(req.consent_signature or None),
        user_consent_at=(now if req.consent_accepted else None),
        note=req.note or "",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return _to_out(s)


@router.get("/list", summary="내 모의투자 전략 목록")
async def list_strategies(
    market: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(PaperScheduledStrategy).filter(PaperScheduledStrategy.user_id == current_user.id)
    if market:
        q = q.filter(PaperScheduledStrategy.market == market)
    rows = q.order_by(PaperScheduledStrategy.id.desc()).all()
    return {"strategies": [_to_out(s) for s in rows]}


@router.get("/{strategy_id}", summary="모의투자 전략 상세")
async def get_one(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = (
        db.query(PaperScheduledStrategy)
        .filter(PaperScheduledStrategy.id == strategy_id, PaperScheduledStrategy.user_id == current_user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
    return _to_out(s)


@router.delete("/{strategy_id}", summary="모의투자 전략 취소")
async def cancel(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """상태만 `cancelled` 로 바꾼다 — 보유 중인 포지션을 대신 매도하지 않는다
    (실전 `DELETE /api/strategies/scheduled/{id}` 와 같은 규약: 취소는 '감시를
    멈춘다'는 뜻이고, 이미 보유한 것은 사용자가 모의투자 화면에서 직접 정리한다)."""
    s = (
        db.query(PaperScheduledStrategy)
        .filter(PaperScheduledStrategy.id == strategy_id, PaperScheduledStrategy.user_id == current_user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다.")
    if s.status in ACTIVE_STATUSES:
        s.status = "cancelled"
        db.commit()
        db.refresh(s)
    return _to_out(s)
