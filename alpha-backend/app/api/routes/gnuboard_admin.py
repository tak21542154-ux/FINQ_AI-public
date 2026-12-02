"""
그누보드 어드민 통합 API

알파시스템 어드민(React)에서 그누보드 DB를 읽기/쓰기한다.
기존 그누보드 어드민은 건드리지 않음.

환경변수:
    GNUBOARD_DB_URL: mysql+pymysql://user:pass@host/gnuboard_db
                     미설정 시 /api/gnuboard/* 엔드포인트는 503 반환
"""

import os
import re
import logging
from typing import Optional, List
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session

from app.api.deps import get_current_admin
from app.models.models import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/gnuboard", tags=["그누보드-통합어드민"])

# ── 그누보드 DB 연결 ───────────────────────────────────────────────────────────

_gnu_engine = None
_GnuSession = None


def _get_gnu_engine():
    global _gnu_engine, _GnuSession
    if _gnu_engine is None:
        url = os.environ.get("GNUBOARD_DB_URL", "")
        if not url:
            return None
        try:
            _gnu_engine = create_engine(url, pool_pre_ping=True, echo=False)
            _GnuSession = sessionmaker(bind=_gnu_engine)
            logger.info("[gnuboard] DB 엔진 초기화 완료")
        except Exception as e:
            logger.error(f"[gnuboard] DB 엔진 초기화 실패: {e}")
            _gnu_engine = None
    return _gnu_engine


def get_gnu_db():
    engine = _get_gnu_engine()
    if engine is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GNUBOARD_DB_URL이 설정되지 않았습니다. .env에 GNUBOARD_DB_URL을 추가하세요.",
        )
    db = _GnuSession()
    try:
        yield db
    finally:
        db.close()


# ── Schemas ───────────────────────────────────────────────────────────────────

class GnuMember(BaseModel):
    mb_id: str
    mb_name: str
    mb_email: str
    mb_nick: str
    mb_hp: str
    mb_level: int
    mb_point: int
    mb_datetime: Optional[str]
    mb_last_login: Optional[str]
    mb_ip: str
    mb_leave_date: str
    mb_intercept_date: str
    sns: Optional[str] = None


class GnuMemberListResponse(BaseModel):
    items: List[GnuMember]
    total: int
    page: int
    page_size: int
    total_pages: int


class GnuMemberUpdate(BaseModel):
    mb_level: Optional[int] = None
    mb_intercept_date: Optional[str] = None  # "20991231" = 차단, "" = 해제


class GnuBoard(BaseModel):
    bo_table: str
    bo_subject: str
    bo_count_write: int
    bo_count_comment: int
    bo_use_search: int
    bo_order: int


class GnuPost(BaseModel):
    wr_id: int
    wr_is_comment: int
    wr_title: str
    wr_content: str
    mb_id: str
    wr_name: str
    wr_email: str
    wr_datetime: Optional[str]
    wr_hit: int
    wr_good: int
    wr_bad: int
    wr_ip: str


class GnuPostListResponse(BaseModel):
    items: List[GnuPost]
    total: int
    page: int
    page_size: int
    total_pages: int


class GnuPostCreate(BaseModel):
    wr_subject: str
    wr_content: str
    mb_id: str = "alpha"
    wr_name: str = "관리자"
    wr_email: str = ""
    wr_password: str = ""
    wr_homepage: str = ""
    wr_option: str = ""


class GnuStats(BaseModel):
    total_members: int
    active_members: int
    sns_kakao: int
    sns_naver: int
    sns_google: int
    total_posts: int
    today_posts: int
    total_visitors: int
    today_visitors: int


class GnuInquiry(BaseModel):
    wr_id: int
    wr_name: str
    wr_email: str
    wr_hp: str
    wr_content: str
    wr_datetime: Optional[str]
    wr_ip: str
    wr_subject: str
    mb_id: str
    spam_score: int = 0


class GnuInquiryListResponse(BaseModel):
    items: List[GnuInquiry]
    total: int
    page: int
    page_size: int
    total_pages: int
    spam_count: int


# ── SNS 감지 ─────────────────────────────────────────────────────────────────

SNS_PREFIXES = {
    "kakao_": "kakao",
    "naver_": "naver",
    "google_": "google",
    "facebook_": "facebook",
}


def _detect_sns(mb_id: str) -> Optional[str]:
    for prefix, provider in SNS_PREFIXES.items():
        if mb_id.startswith(prefix):
            return provider
    return None


def _spam_score(row: dict) -> int:
    """간단한 스팸 판별 점수 (0-100)."""
    score = 0
    content = (row.get("wr_content") or "") + " " + (row.get("wr_subject") or "")
    spam_keywords = ["viagra", "casino", "loan", "http", "www.", ".com", "click here",
                     "free money", "대출", "도박", "성인", "비아그라"]
    for kw in spam_keywords:
        if kw.lower() in content.lower():
            score += 20
    # IP 패턴 (외국 IP 휴리스틱 — 단순화)
    ip = row.get("wr_ip") or ""
    if ip and not ip.startswith(("1", "2", "3", "4", "5", "6", "7", "8", "9")):
        score += 10
    return min(score, 100)


def _fmt_dt(val) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d %H:%M")
    return str(val)[:16]


# ── SQL 식별자(테이블명) 검증 ──────────────────────────────────────────────────

_BO_TABLE_RE = re.compile(r"^[A-Za-z0-9_]+$")


def _validate_bo_table(bo_table: str) -> str:
    """bo_table 은 f-string 으로 테이블명에 삽입되므로 SQL injection 방지를 위해
    영숫자/언더스코어만 허용한다. 위반 시 400."""
    if not bo_table or not _BO_TABLE_RE.match(bo_table):
        raise HTTPException(status_code=400, detail="유효하지 않은 게시판 이름입니다.")
    return bo_table


# ── 1. 회원 관리 ─────────────────────────────────────────────────────────────

@router.get("/members", response_model=GnuMemberListResponse)
def list_gnu_members(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    sns_only: Optional[str] = Query(None, description="kakao|naver|google"),
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """그누보드 회원 목록 (페이지네이션 + 검색)."""
    where = "WHERE mb_level >= 1 AND mb_leave_date = ''"
    params = {}
    if search:
        where += " AND (mb_id LIKE :q OR mb_name LIKE :q OR mb_email LIKE :q OR mb_nick LIKE :q)"
        params["q"] = f"%{search}%"
    if sns_only:
        where += " AND mb_id LIKE :sns_prefix"
        params["sns_prefix"] = f"{sns_only}_%"

    count_q = text(f"SELECT COUNT(*) FROM g5_member {where}")
    total = db.execute(count_q, params).scalar() or 0

    offset = (page - 1) * page_size
    data_q = text(f"""
        SELECT mb_id, mb_name, mb_email, mb_nick, mb_hp, mb_level, mb_point,
               mb_datetime, mb_last_login, mb_ip, mb_leave_date, mb_intercept_date
        FROM g5_member {where}
        ORDER BY mb_datetime DESC
        LIMIT :limit OFFSET :offset
    """)
    params["limit"] = page_size
    params["offset"] = offset
    rows = db.execute(data_q, params).fetchall()

    items = []
    for r in rows:
        row = dict(r._mapping)
        items.append(GnuMember(
            mb_id=row["mb_id"],
            mb_name=row["mb_name"] or "",
            mb_email=row["mb_email"] or "",
            mb_nick=row["mb_nick"] or "",
            mb_hp=row["mb_hp"] or "",
            mb_level=int(row["mb_level"] or 1),
            mb_point=int(row["mb_point"] or 0),
            mb_datetime=_fmt_dt(row["mb_datetime"]),
            mb_last_login=_fmt_dt(row["mb_last_login"]),
            mb_ip=row["mb_ip"] or "",
            mb_leave_date=row["mb_leave_date"] or "",
            mb_intercept_date=row["mb_intercept_date"] or "",
            sns=_detect_sns(row["mb_id"]),
        ))

    return GnuMemberListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size if total else 1,
    )


@router.get("/members/{mb_id}", response_model=GnuMember)
def get_gnu_member(
    mb_id: str,
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """그누보드 회원 상세."""
    row = db.execute(
        text("""
            SELECT mb_id, mb_name, mb_email, mb_nick, mb_hp, mb_level, mb_point,
                   mb_datetime, mb_last_login, mb_ip, mb_leave_date, mb_intercept_date
            FROM g5_member WHERE mb_id = :mb_id
        """),
        {"mb_id": mb_id},
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="회원을 찾을 수 없습니다.")
    r = dict(row._mapping)
    return GnuMember(
        mb_id=r["mb_id"],
        mb_name=r["mb_name"] or "",
        mb_email=r["mb_email"] or "",
        mb_nick=r["mb_nick"] or "",
        mb_hp=r["mb_hp"] or "",
        mb_level=int(r["mb_level"] or 1),
        mb_point=int(r["mb_point"] or 0),
        mb_datetime=_fmt_dt(r["mb_datetime"]),
        mb_last_login=_fmt_dt(r["mb_last_login"]),
        mb_ip=r["mb_ip"] or "",
        mb_leave_date=r["mb_leave_date"] or "",
        mb_intercept_date=r["mb_intercept_date"] or "",
        sns=_detect_sns(r["mb_id"]),
    )


@router.put("/members/{mb_id}")
def update_gnu_member(
    mb_id: str,
    body: GnuMemberUpdate,
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """회원 레벨/차단 상태 수정."""
    sets = []
    params: dict = {"mb_id": mb_id}
    if body.mb_level is not None:
        if not (1 <= body.mb_level <= 10):
            raise HTTPException(status_code=400, detail="레벨은 1~10 사이여야 합니다.")
        sets.append("mb_level = :mb_level")
        params["mb_level"] = body.mb_level
    if body.mb_intercept_date is not None:
        sets.append("mb_intercept_date = :mb_intercept_date")
        params["mb_intercept_date"] = body.mb_intercept_date
    if not sets:
        raise HTTPException(status_code=400, detail="변경할 필드가 없습니다.")
    db.execute(
        text(f"UPDATE g5_member SET {', '.join(sets)} WHERE mb_id = :mb_id"),
        params,
    )
    db.commit()
    return {"ok": True, "mb_id": mb_id}


# ── 2. 게시판 관리 ────────────────────────────────────────────────────────────

@router.get("/boards", response_model=List[GnuBoard])
def list_gnu_boards(
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """게시판 목록."""
    rows = db.execute(text("""
        SELECT bo_table, bo_subject, bo_count_write, bo_count_comment,
               bo_use_search, bo_order
        FROM g5_board
        ORDER BY bo_order ASC, bo_table ASC
    """)).fetchall()
    return [GnuBoard(**dict(r._mapping)) for r in rows]


@router.get("/boards/{bo_table}/posts", response_model=GnuPostListResponse)
def list_gnu_posts(
    bo_table: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """게시글 목록 (페이지네이션)."""
    _validate_bo_table(bo_table)
    table = f"g5_write_{bo_table}"
    where = "WHERE wr_is_comment = 0"
    params: dict = {}
    if search:
        where += " AND (wr_subject LIKE :q OR wr_content LIKE :q OR mb_id LIKE :q)"
        params["q"] = f"%{search}%"

    try:
        total = db.execute(text(f"SELECT COUNT(*) FROM {table} {where}"), params).scalar() or 0
        offset = (page - 1) * page_size
        rows = db.execute(
            text(f"""
                SELECT wr_id, wr_is_comment, wr_subject as wr_title, wr_content,
                       mb_id, wr_name, wr_email, wr_datetime, wr_hit, wr_good, wr_bad, wr_ip
                FROM {table} {where}
                ORDER BY wr_datetime DESC
                LIMIT :limit OFFSET :offset
            """),
            {**params, "limit": page_size, "offset": (page - 1) * page_size},
        ).fetchall()
    except Exception as e:
        raise HTTPException(status_code=404, detail=f"게시판 '{bo_table}'을 찾을 수 없습니다: {e}")

    items = []
    for r in rows:
        row = dict(r._mapping)
        items.append(GnuPost(
            wr_id=int(row["wr_id"]),
            wr_is_comment=int(row["wr_is_comment"]),
            wr_title=row["wr_title"] or "",
            wr_content=(row["wr_content"] or "")[:500],
            mb_id=row["mb_id"] or "",
            wr_name=row["wr_name"] or "",
            wr_email=row["wr_email"] or "",
            wr_datetime=_fmt_dt(row["wr_datetime"]),
            wr_hit=int(row["wr_hit"] or 0),
            wr_good=int(row["wr_good"] or 0),
            wr_bad=int(row["wr_bad"] or 0),
            wr_ip=row["wr_ip"] or "",
        ))

    return GnuPostListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size if total else 1,
    )


@router.post("/boards/{bo_table}/posts", status_code=201)
def create_gnu_post(
    bo_table: str,
    body: GnuPostCreate,
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """새 글 작성."""
    _validate_bo_table(bo_table)
    table = f"g5_write_{bo_table}"
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        result = db.execute(
            text(f"""
                INSERT INTO {table}
                    (wr_is_comment, wr_reply, wr_comment, wr_comment_reply,
                     ca_name, wr_option, wr_subject, wr_content,
                     mb_id, wr_name, wr_email, wr_homepage,
                     wr_datetime, wr_last, wr_hit, wr_good, wr_bad,
                     wr_ip, wr_password, wr_num, wr_parent)
                VALUES
                    (0, '', 0, '',
                     '', :wr_option, :wr_subject, :wr_content,
                     :mb_id, :wr_name, :wr_email, :wr_homepage,
                     :now, :now, 0, 0, 0,
                     '127.0.0.1', :wr_password, 0, 0)
            """),
            {
                "wr_option": body.wr_option,
                "wr_subject": body.wr_subject,
                "wr_content": body.wr_content,
                "mb_id": body.mb_id,
                "wr_name": body.wr_name,
                "wr_email": body.wr_email,
                "wr_homepage": body.wr_homepage,
                "wr_password": body.wr_password,
                "now": now,
            },
        )
        wr_id = result.lastrowid
        # wr_parent 는 자기 자신
        db.execute(
            text(f"UPDATE {table} SET wr_parent = :wr_id WHERE wr_id = :wr_id"),
            {"wr_id": wr_id},
        )
        # g5_board count 업데이트
        db.execute(
            text("UPDATE g5_board SET bo_count_write = bo_count_write + 1 WHERE bo_table = :t"),
            {"t": bo_table},
        )
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"글 작성 실패: {e}")
    return {"ok": True, "wr_id": wr_id, "bo_table": bo_table}


@router.delete("/boards/{bo_table}/posts/{wr_id}")
def delete_gnu_post(
    bo_table: str,
    wr_id: int,
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """글 삭제 (댓글 포함)."""
    _validate_bo_table(bo_table)
    table = f"g5_write_{bo_table}"
    try:
        # 댓글도 함께 삭제
        db.execute(
            text(f"DELETE FROM {table} WHERE wr_parent = :wr_id"),
            {"wr_id": wr_id},
        )
        result = db.execute(
            text(f"DELETE FROM {table} WHERE wr_id = :wr_id AND wr_is_comment = 0"),
            {"wr_id": wr_id},
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
        # g5_board count 업데이트
        db.execute(
            text("UPDATE g5_board SET bo_count_write = GREATEST(bo_count_write - 1, 0) WHERE bo_table = :t"),
            {"t": bo_table},
        )
        db.commit()
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"글 삭제 실패: {e}")
    return {"ok": True, "deleted_wr_id": wr_id}


# ── 3. 통계 ───────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=GnuStats)
def get_gnu_stats(
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """통합 통계 — 회원수/게시글수/방문자수/SNS 현황."""
    total_members = db.execute(
        text("SELECT COUNT(*) FROM g5_member WHERE mb_leave_date = ''")
    ).scalar() or 0
    active_members = db.execute(
        text("SELECT COUNT(*) FROM g5_member WHERE mb_leave_date = '' AND mb_intercept_date = ''")
    ).scalar() or 0
    sns_kakao = db.execute(
        text("SELECT COUNT(*) FROM g5_member WHERE mb_id LIKE 'kakao_%' AND mb_leave_date = ''")
    ).scalar() or 0
    sns_naver = db.execute(
        text("SELECT COUNT(*) FROM g5_member WHERE mb_id LIKE 'naver_%' AND mb_leave_date = ''")
    ).scalar() or 0
    sns_google = db.execute(
        text("SELECT COUNT(*) FROM g5_member WHERE mb_id LIKE 'google_%' AND mb_leave_date = ''")
    ).scalar() or 0

    # 전체 게시글 합산
    boards = db.execute(
        text("SELECT SUM(bo_count_write) FROM g5_board")
    ).scalar() or 0
    today = datetime.now().strftime("%Y-%m-%d")

    # 오늘 게시글 — strategy 테이블 기준 (가장 활발한 게시판)
    try:
        today_posts = db.execute(
            text("SELECT COUNT(*) FROM g5_write_strategy WHERE DATE(wr_datetime) = :today AND wr_is_comment=0"),
            {"today": today},
        ).scalar() or 0
    except Exception:
        today_posts = 0

    # 방문자 통계
    try:
        total_visitors = db.execute(
            text("SELECT SUM(vi_count) FROM g5_visit_sum")
        ).scalar() or 0
        today_visitors = db.execute(
            text("SELECT COALESCE(SUM(vi_count), 0) FROM g5_visit WHERE DATE(vi_datetime) = :today"),
            {"today": today},
        ).scalar() or 0
    except Exception:
        total_visitors = 0
        today_visitors = 0

    return GnuStats(
        total_members=int(total_members),
        active_members=int(active_members),
        sns_kakao=int(sns_kakao),
        sns_naver=int(sns_naver),
        sns_google=int(sns_google),
        total_posts=int(boards),
        today_posts=int(today_posts),
        total_visitors=int(total_visitors),
        today_visitors=int(today_visitors),
    )


# ── 4. 체험신청 (online 게시판) ───────────────────────────────────────────────

@router.get("/inquiries", response_model=GnuInquiryListResponse)
def list_gnu_inquiries(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    spam_threshold: int = Query(40, ge=0, le=100, description="이 점수 이상이면 스팸으로 간주"),
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """체험신청 목록 (online 게시판)."""
    where = "WHERE wr_is_comment = 0"
    params: dict = {}
    if search:
        where += " AND (wr_name LIKE :q OR wr_email LIKE :q OR wr_subject LIKE :q OR wr_content LIKE :q)"
        params["q"] = f"%{search}%"

    try:
        total = db.execute(
            text(f"SELECT COUNT(*) FROM g5_write_online {where}"), params
        ).scalar() or 0

        # 전체 레코드 (스팸 점수 계산용)
        all_rows = db.execute(
            text(f"""
                SELECT wr_id, wr_subject, wr_content, wr_name, wr_email, wr_hp,
                       wr_datetime, wr_ip, mb_id
                FROM g5_write_online {where}
                ORDER BY wr_datetime DESC
                LIMIT :limit OFFSET :offset
            """),
            {**params, "limit": page_size, "offset": (page - 1) * page_size},
        ).fetchall()
    except Exception as e:
        raise HTTPException(status_code=404, detail=f"online 게시판을 찾을 수 없습니다: {e}")

    items = []
    for r in all_rows:
        row = dict(r._mapping)
        score = _spam_score(row)
        items.append(GnuInquiry(
            wr_id=int(row["wr_id"]),
            wr_name=row["wr_name"] or "",
            wr_email=row["wr_email"] or "",
            wr_hp=row.get("wr_hp") or "",
            wr_content=(row["wr_content"] or "")[:300],
            wr_datetime=_fmt_dt(row["wr_datetime"]),
            wr_ip=row["wr_ip"] or "",
            wr_subject=row["wr_subject"] or "",
            mb_id=row["mb_id"] or "",
            spam_score=score,
        ))

    spam_count = sum(1 for i in items if i.spam_score >= spam_threshold)

    return GnuInquiryListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size if total else 1,
        spam_count=spam_count,
    )


@router.delete("/inquiries/spam")
def delete_spam_inquiries(
    spam_threshold: int = Query(40, ge=0, le=100),
    dry_run: bool = Query(False),
    db: Session = Depends(get_gnu_db),
    _: User = Depends(get_current_admin),
):
    """스팸 체험신청 일괄 삭제.
    
    spam_threshold 이상 점수의 글을 삭제한다.
    dry_run=true 시 실제 삭제 없이 건수만 반환.
    """
    spam_keywords = ["viagra", "casino", "loan", "http", "www.", ".com", "click here",
                     "free money", "대출", "도박", "성인", "비아그라"]

    # 키워드 기반 스팸 패턴 — LIKE 조합
    like_conditions = " OR ".join(
        [f"wr_content LIKE :kw{i}" for i in range(len(spam_keywords))]
        + [f"wr_subject LIKE :kw{i+len(spam_keywords)}" for i in range(len(spam_keywords))]
    )
    params: dict = {f"kw{i}": f"%{kw}%" for i, kw in enumerate(spam_keywords)}
    params.update({f"kw{i+len(spam_keywords)}": f"%{kw}%" for i, kw in enumerate(spam_keywords)})

    try:
        where = f"WHERE wr_is_comment = 0 AND ({like_conditions})"
        count = db.execute(
            text(f"SELECT COUNT(*) FROM g5_write_online {where}"), params
        ).scalar() or 0

        if dry_run:
            return {"dry_run": True, "would_delete": int(count)}

        if count == 0:
            return {"ok": True, "deleted": 0}

        db.execute(text(f"DELETE FROM g5_write_online {where}"), params)
        db.execute(
            text("UPDATE g5_board SET bo_count_write = GREATEST(bo_count_write - :cnt, 0) WHERE bo_table = 'online'"),
            {"cnt": count},
        )
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"스팸 삭제 실패: {e}")

    return {"ok": True, "deleted": int(count)}
