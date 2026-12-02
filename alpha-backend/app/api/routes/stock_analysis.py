"""주식 분석 API 라우터"""
from fastapi import APIRouter, HTTPException, Request
from datetime import datetime, timezone, timedelta
from typing import Dict, Any
import asyncio
import time

from app.services.stock_analysis_service import (
    analyze_stock,
    MarketDataUnavailable,
    SAMPLE_STOCKS,
)

# 인증 필요 라우터 (앱용)
router = APIRouter(prefix="/api/stocks", tags=["stock-analysis"])

# 퍼블릭 라우터 (홈페이지용)
public_router = APIRouter(prefix="/api/public/stocks", tags=["stock-analysis-public"])

# 캐시 (in-memory)
_cache: Dict[str, Any] = {}
_CACHE_TTL = 900  # 15분

# IP 제한
_ip_counter: Dict[str, Dict] = {}
_DAILY_LIMIT = 5

def _get_cached(code: str):
    if code in _cache:
        entry = _cache[code]
        age = time.time() - entry["time"]
        if age < _CACHE_TTL:
            return entry["data"], True, int(age)
    return None, False, 0

def _set_cache(code: str, data: dict):
    _cache[code] = {"data": data, "time": time.time()}

def _check_rate_limit(ip: str) -> bool:
    today = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")
    if ip not in _ip_counter or _ip_counter[ip]["date"] != today:
        _ip_counter[ip] = {"date": today, "count": 0}
    if _ip_counter[ip]["count"] >= _DAILY_LIMIT:
        return False
    _ip_counter[ip]["count"] += 1
    return True

async def _analyze(code: str) -> Dict[str, Any]:
    """분석 실행 — 404(미지원 종목) / 503(실데이터 미확보) 구분.

    ★§178★ 실데이터가 없을 때 "찾을 수 없음"으로 뭉뚱그리거나 추정치로 채우지
    않는다. `analyze_stock` 은 FDR 네트워크 호출을 하므로 워커 스레드로 뺀다
    (이벤트 루프 블로킹 방지).
    """
    try:
        result = await asyncio.to_thread(analyze_stock, code)
    except MarketDataUnavailable as e:
        raise HTTPException(503, str(e))
    if not result:
        raise HTTPException(404, f"종목코드 {code}를 찾을 수 없습니다")
    return result


@router.get("/{code}/analysis")
async def get_stock_analysis(code: str):
    """앱용 — 인증 필요, 실시간"""
    return await _analyze(code)

@router.get("/list")
async def list_available_stocks():
    """분석 가능 종목 목록"""
    return [{"code": k, "name": v["name"]} for k, v in SAMPLE_STOCKS.items()]

@public_router.get("/{code}/analysis")
async def get_public_stock_analysis(code: str, request: Request):
    """홈페이지용 — 인증 불필요, 15분 캐시, IP당 5회/일"""
    ip = request.client.host if request.client else "unknown"
    if not _check_rate_limit(ip):
        raise HTTPException(429, "일일 분석 한도(5회)를 초과했습니다. 더 많은 분석은 핀큐AI 앱에서 이용하세요.")
    
    cached, is_cached, age = _get_cached(code)
    if is_cached:
        cached["cached"] = True
        cached["cache_age_seconds"] = age
        return cached
    
    result = await _analyze(code)

    _set_cache(code, result)
    result["cached"] = False
    result["cache_age_seconds"] = 0
    return result

@public_router.get("/list")
async def list_public_stocks():
    return [{"code": k, "name": v["name"]} for k, v in SAMPLE_STOCKS.items()]
