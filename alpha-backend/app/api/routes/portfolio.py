"""포트폴리오 종합 API (v10.4 — 2026-05-14)

- GET /api/portfolio/summary       사용자 본인 통합 포트폴리오
- GET /api/portfolio/fx             현재 환율 (공개)
- GET /api/admin/portfolio/global   전체 사용자 합산 (관리자)
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.fx_rate import get_usd_krw
from app.services.portfolio_aggregator import aggregate_all_users, build_user_portfolio

router = APIRouter(prefix="/api/portfolio", tags=["포트폴리오 종합"])
admin_router = APIRouter(prefix="/api/admin/portfolio", tags=["포트폴리오 관리자"])
public_router = APIRouter(prefix="/api/fx", tags=["환율 (공개)"])


@public_router.get("", summary="환율 (공개) — USD/KRW")
def get_fx():
    return {"usd_krw": round(get_usd_krw(), 2)}


@router.get("/summary", summary="내 포트폴리오 통합 — 5자산군 KRW 환산")
def my_portfolio(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """5자산군 모든 인스턴스를 KRW 기준으로 합산.

    응답:
    - summary: 총평가/가용현금/오늘PnL/인스턴스 수
    - by_asset_class: stock/us_stock/crypto/spot/futures 별 합계 + 비중%
    - instances: 인스턴스별 상세 (raw amount + KRW 환산)
    - scheduled: 진행 중/대기/오늘 청산
    - fx: 사용한 환율
    """
    return build_user_portfolio(db, current_user)


@admin_router.get("/global", summary="[관리자] 전체 사용자 포트폴리오 합산")
def admin_global_portfolio(
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return aggregate_all_users(db)
