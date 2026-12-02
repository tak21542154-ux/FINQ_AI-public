"""
콘텐츠 동기화 API — 그누보드 DB 직접 읽기 (읽기 전용)

그누보드 게시판 데이터를 알파시스템 API로 노출한다.
- 전략 게시판 (strategy)
- 공지사항 (notice)
- 이용후기 (review)
- 수익공증 (profit)

환경변수:
    GNUBOARD_DB_URL : mysql+pymysql://user:pass@host/gnuboard_db
"""

import logging
import os
from typing import List, Optional

from fastapi import APIRouter, Query, HTTPException
from pydantic import BaseModel
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/content", tags=["Content"])


# ─── DB 엔진 (지연 초기화, 싱글턴) ──────────────────────────────────────────
_gn_engine: Optional[Engine] = None


def _get_gnuboard_engine() -> Engine:
    global _gn_engine
    if _gn_engine is None:
        db_url = os.environ.get("GNUBOARD_DB_URL")
        if not db_url:
            raise HTTPException(
                status_code=503,
                detail="GNUBOARD_DB_URL 환경변수가 설정되지 않았습니다.",
            )
        _gn_engine = create_engine(db_url, echo=False, pool_pre_ping=True, pool_size=5)
    return _gn_engine


# ─── 스키마 ───────────────────────────────────────────────────────────────────
class BoardPost(BaseModel):
    id: int
    subject: str
    content: Optional[str] = None
    author: Optional[str] = None
    views: int = 0
    created_at: Optional[str] = None
    category: Optional[str] = None
    thumbnail: Optional[str] = None
    extra: Optional[dict] = None


class BoardListResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: List[BoardPost]


# ─── 공통 게시글 조회 함수 ───────────────────────────────────────────────────
def _fetch_board(
    table_name: str,
    page: int = 1,
    limit: int = 20,
    search: Optional[str] = None,
    category: Optional[str] = None,
) -> BoardListResponse:
    """그누보드 게시판 테이블에서 페이징 + 검색 조회."""
    engine = _get_gnuboard_engine()

    offset = (page - 1) * limit

    # 파라미터 바인딩으로 SQL 인젝션 방지 (table_name은 서버 코드에서만 결정)
    base_where = "WHERE bo_table = :table AND wr_is_comment = 0"
    params: dict = {"table": table_name, "limit": limit, "offset": offset}

    if search:
        base_where += " AND (wr_subject LIKE :search OR wr_content LIKE :search)"
        params["search"] = f"%{search}%"

    if category:
        base_where += " AND ca_name = :category"
        params["category"] = category

    count_sql = f"SELECT COUNT(*) FROM g5_write_{table_name} {base_where.replace('bo_table = :table AND ', '')}"
    count_params = {k: v for k, v in params.items() if k not in ("limit", "offset", "table")}

    data_sql = f"""
        SELECT
            wr_id        AS id,
            wr_subject   AS subject,
            wr_content   AS content,
            wr_name      AS author,
            wr_hit       AS views,
            wr_datetime  AS created_at,
            ca_name      AS category
        FROM g5_write_{table_name}
        WHERE wr_is_comment = 0
        {('AND (wr_subject LIKE :search OR wr_content LIKE :search)') if search else ''}
        {('AND ca_name = :category') if category else ''}
        ORDER BY wr_datetime DESC
        LIMIT :limit OFFSET :offset
    """

    try:
        with engine.connect() as conn:
            total_row = conn.execute(text(count_sql), count_params).fetchone()
            total = total_row[0] if total_row else 0

            rows = conn.execute(text(data_sql), {k: v for k, v in params.items() if k != "table"}).fetchall()

        items = []
        for row in rows:
            r = dict(row._mapping)
            items.append(BoardPost(
                id=r["id"],
                subject=r["subject"] or "",
                content=r.get("content"),
                author=r.get("author"),
                views=r.get("views") or 0,
                created_at=str(r["created_at"]) if r.get("created_at") else None,
                category=r.get("category"),
            ))

        return BoardListResponse(total=total, page=page, limit=limit, items=items)

    except Exception as e:
        logger.error(f"[content_sync] 게시판 조회 실패 ({table_name}): {e}")
        raise HTTPException(status_code=500, detail=f"DB 조회 실패: {str(e)}")


# ─── 엔드포인트 ───────────────────────────────────────────────────────────────
@router.get("/strategies", response_model=BoardListResponse, summary="전략 게시판 (1,924건)")
async def get_strategies(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
):
    """
    그누보드 strategy 게시판 글 조회.
    전체 1,924건 기준 페이징 지원.
    """
    return _fetch_board("strategy", page=page, limit=limit, search=search, category=category)


@router.get("/notices", response_model=BoardListResponse, summary="공지사항 조회")
async def get_notices(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
):
    """그누보드 공지사항 게시판 조회."""
    return _fetch_board("notice", page=page, limit=limit, search=search)


@router.get("/reviews", response_model=BoardListResponse, summary="이용후기 조회")
async def get_reviews(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
):
    """그누보드 이용후기 게시판 조회."""
    return _fetch_board("review", page=page, limit=limit, search=search)


@router.get("/profits", response_model=BoardListResponse, summary="수익공증 조회")
async def get_profits(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
):
    """그누보드 수익공증 게시판 조회."""
    return _fetch_board("profit", page=page, limit=limit, search=search, category=category)


@router.get("/health", summary="그누보드 DB 연결 상태")
async def content_health():
    """그누보드 DB 연결 헬스체크."""
    try:
        engine = _get_gnuboard_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ok", "gnuboard_db": "connected"}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"그누보드 DB 연결 실패: {str(e)}")
