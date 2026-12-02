"""cafe24 그누보드 통합 회원 프록시 (v17.4 — 2026-05-21).

alpha-admin-web 에서 cafe24 의 alpha_member_full 통합 회원 데이터를 SPA 로 표시하기 위한
프록시 엔드포인트. cafe24 alpha_license_api.php 의 `members_list` / `monthly_stats` 호출.

엔드포인트:
    GET  /api/admin/cafe24/members       — 통합 회원 목록 (페이징/검색/필터)
    GET  /api/admin/cafe24/stats         — 통합 통계 (KPI + 등급 분포)
    POST /api/admin/cafe24/push-trades   — 청산 내역 → 홈페이지 수익통계 push (수동 트리거)

설정 (환경변수 — 시크릿은 env 로만, 코드 하드코딩 금지):
    CAFE24_API_URL  (기본: https://alphakai.cafe24.com/adm/alpha_license_api.php)
    CAFE24_API_KEY  (필수 — 미설정 시 503)
"""
from __future__ import annotations

import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
import httpx

from app.api.deps import get_current_admin

router = APIRouter(prefix="/api/admin/cafe24", tags=["어드민-cafe24 통합회원"])

TIMEOUT_SEC = 15


def _api_url() -> str:
    return os.environ.get(
        "CAFE24_API_URL",
        "https://alphakai.cafe24.com/adm/alpha_license_api.php",
    )


def _api_key() -> str:
    # 2026-07 보안 리팩터: 하드코딩 폴백 제거 — env 미설정이면 명시적 503.
    key = os.environ.get("CAFE24_API_KEY", "")
    if not key:
        raise HTTPException(
            status_code=503,
            detail="CAFE24_API_KEY 환경변수 미설정 — cafe24 연동을 사용하려면 백엔드 env 에 설정하세요.",
        )
    return key


async def _cafe24_get(action: str, params: dict) -> dict:
    """cafe24 PHP API GET 프록시."""
    qs = {"action": action, "key": _api_key(), **params}
    async with httpx.AsyncClient(timeout=TIMEOUT_SEC) as client:
        try:
            r = await client.get(_api_url(), params=qs)
            r.raise_for_status()
            return r.json()
        except httpx.HTTPError as e:
            raise HTTPException(status_code=502, detail=f"cafe24 upstream error: {e}")


@router.get("/members")
async def list_members(
    admin=Depends(get_current_admin),
    page: int = Query(1, ge=1),
    limit: int = Query(30, ge=1, le=200),
    q: Optional[str] = None,
    grade: Optional[str] = None,
    source: Optional[str] = None,
    paid_only: int = Query(0, ge=0, le=1),
    sort: str = Query("paid", pattern="^(paid|recent|name|expires)$"),
):
    """통합 회원 목록 (cafe24 프록시)."""
    params = {
        "page": page, "limit": limit, "paid_only": paid_only, "sort": sort,
    }
    if q: params["q"] = q
    if grade: params["grade"] = grade
    if source: params["source"] = source
    data = await _cafe24_get("members_list", params)
    if not data.get("ok"):
        raise HTTPException(status_code=500, detail=data.get("error", "unknown"))
    return data


@router.get("/stats")
async def stats(admin=Depends(get_current_admin), month: Optional[str] = None):
    """통합 통계 (cafe24 monthly_stats 프록시)."""
    params = {}
    if month: params["month"] = month
    data = await _cafe24_get("monthly_stats", params)
    if not data.get("ok"):
        raise HTTPException(status_code=500, detail=data.get("error", "unknown"))
    return data


@router.post("/push-trades")
async def push_trades(admin=Depends(get_current_admin), limit: int = Query(500, ge=1, le=2000)):
    """청산(체결) 내역을 홈페이지 alpha_trade_history 로 push (수동 트리거).

    주기 배치는 CAFE24_PUSH_ENABLED=1 로 별도 기동 — 이 엔드포인트는 즉시 1회 실행.
    """
    _api_key()  # env 미설정이면 여기서 503
    from app.services.cafe24_push import push_trades_to_cafe24
    try:
        return await push_trades_to_cafe24(limit=limit)
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"cafe24 upstream error: {e}")
