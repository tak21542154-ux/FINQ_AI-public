"""
전략 마켓플레이스 API (C1) — 회원 설정 템플릿 공유/미리보기/복제
================================================================
  GET    /api/marketplace/templates            — 공개 템플릿 목록 (검색/정렬/페이징)
  GET    /api/marketplace/templates/{id}       — 상세 (payload 미리보기, 비공개는 소유자만)
  POST   /api/marketplace/templates            — 내 조건식/전략 설정을 템플릿으로 공유
  POST   /api/marketplace/templates/{id}/clone — 복제 (condition→내 조건식 복사 / strategy→폼 프리필 payload)
  POST   /api/marketplace/templates/{id}/rate  — 별점 1~5 (C2, upsert — 재평가 시 갱신)
  DELETE /api/marketplace/templates/{id}       — soft delete (is_public=False, 행 보존)

★ 컴플라이언스(절대규칙): 이것은 투자자문·추천·리딩이 아니라 회원 간 '설정 공유'다.
  - 복제는 주문/전략 실행을 절대 생성하지 않는다. condition 은 내 조건식 목록 복사,
    strategy 는 클라이언트 폼 프리필용 payload 반환까지만. 실주문 등록은 오직 기존
    ScheduledStrategy(사용자 사전동의) 경로로만.
  - title/description 금지 표현(자문·수익보장성 문구)은 서버측에서 422 거부.
  - 목록/상세/복제 응답에 notice(자문·추천 아님 고지) 포함.

★ 정직 원칙(§178):
  - 존재하지 않는 소스 id → 404, 남의 소스 공유 시도 → 403 (정확히 구분).
  - payload 직접 주입은 받지 않는다 — 내 UserCondition/ScheduledStrategy 스냅샷만
    (조작된 설정을 남의 것처럼 올리는 경로 차단, 신뢰성).
  - clone_count 는 타인 복제만 센다(본인 복제 제외 — 통계 부풀리기 금지).
  - 별점(C2): 본인 템플릿 평가 400, avg_rating/rating_count 는 template_ratings
    rows 실집계만 — 캐시·수동 보정 등 통계 조작 경로 없음.
"""
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import ScheduledStrategy, User
from app.models.condition_models import UserCondition
from app.models.marketplace import (  # ★ Base.metadata 등록 체인 (create_all 전 import 보장)
    StrategyTemplate,
    TemplateRating,
)

router = APIRouter(prefix="/api/marketplace", tags=["marketplace"])

# 컴플라이언스 고지 — 목록/상세/복제 응답에 항상 포함 (투자자문·추천 아님)
NOTICE = "회원이 공유한 설정 템플릿이며 투자자문·추천이 아닙니다. 과거 성과는 미래 수익을 보장하지 않습니다."

# 금지 표현 — title/description 서버측 검증(422). 용어규칙: '자동매매' ✗ → '시스템 트레이딩'.
BANNED_WORDS = (
    "자동매매",      # → '시스템 트레이딩'으로 표기
    "수익보장",
    "원금보장",
    "손실없",
    "일임",
    "투자자문",
    "수익률 보장",
    "리딩",
)

# ScheduledStrategy 에서 템플릿 payload 로 추출하는 '설정 필드' 화이트리스트.
# 런타임 필드(dca_current_tier/dca_last_fill_price/half_sold/cycle_count/status/
# split_*_done/consecutive_failures/체결·손익 필드 등)와 식별 필드(id/user_id/
# instance_id), 동의·만료(user_consent_*/expires_at)는 절대 포함하지 않는다.
STRATEGY_SETTING_FIELDS = (
    "entry_condition_type",
    "entry_value",
    "entry_size_type",
    "entry_size_value",
    "take_profit_pct",
    "stop_loss_pct",
    "trailing_arm_pct",
    "trailing_distance_pct",
    "use_market_exit",
    "dca_max_tiers",
    "dca_drop_pct",
    "dca_multiplier",
    "half_sell_pct",
    "recursive",
    "recursive_max_cycles",
    "hold_line_pct",
    # #8 자동보유선 — 활성 시 엔진이 매도를 전담한다(정규 TP/절반매도는 평가조차 안 함,
    # scheduled_strategy_engine.py:3002~3030). 이 넷이 빠져 있어서 자동보유선 전략을
    # 공유하면 게시본에 **실제 매도 규칙이 통째로 없었다** — 복제한 회원은 원본과
    # 다른 규칙으로 도는 전략을 받았다. ★auto_hold_level 은 넣지 않는다★ 그건
    # '지금까지 도달·매도한 레벨 수' 인 런타임 값이라 위 주석이 배제한 부류다.
    "auto_hold_enabled",
    "auto_hold_first_pct",
    "auto_hold_step_pct",
    "auto_hold_scale_pct",
    # 분할매수/매도(TWAP) — 진입·청산을 N회에 나눠 interval 초 간격으로 체결한다
    # (`scheduled_strategy_engine.py` 의 split_* 분기). 이 넷이 빠져 있어서
    # 3회 분할로 사고 2회 분할로 파는 전략을 공유하면 게시본은 **단발(1회)** 이었다 —
    # 복제한 회원은 시장충격을 나눠 받는 규칙 없이 전량을 한 번에 던지는 전략을 받았다.
    # 위 자동보유선 넷과 같은 부류의 누락이다. ★런타임은 넣지 않는다★
    # `split_buy_done`·`split_sell_done`·`split_next_at` 은 '지금까지 체결한 조각 수·
    # 다음 조각 시각' 이라 위 머리주석이 배제한 부류다.
    "split_buy_count",
    "split_buy_interval_sec",
    "split_sell_count",
    "split_sell_interval_sec",
    # 종가매수/종가매도 — 장 마감 시각(`close_time_kst`) 도달 시 시장가로 진입/청산한다
    # (국내주식만). 이 셋이 빠져 있어서 「마감에 전량 청산」이 규칙의 전부인
    # 데이트레이딩 전략을 공유하면 게시본에 **청산 규칙이 아예 없었다** — 복제한
    # 회원은 같은 전략을 밤새 들고 가는 전략으로 받았다. 시각까지 함께 담는다 —
    # 값 없이 플래그만 옮기면 KRX(15:20)와 NXT(20:00)가 섞인다.
    # 서버는 둘이 동시에 켜진 등록을 400 으로 거절하므로(`scheduled_strategy.py`)
    # 원본에 둘 다 참인 행은 없다.
    "sell_at_close",
    "buy_at_close",
    "close_time_kst",
    "asset_class",
    "symbol",
    "symbol_name",
)


# ── 스키마 ──────────────────────────────────────────────────────────────────
class TemplateSource(BaseModel):
    """공유 원본 — 내 UserCondition 또는 내 ScheduledStrategy (payload 직접 주입 ✗)."""
    kind: Literal["condition", "strategy"]
    id: int


class TemplateCreate(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=2000)
    source: TemplateSource


class RatingCreate(BaseModel):
    """별점 body — 1~5 정수, 범위 밖은 pydantic 422."""
    stars: int = Field(ge=1, le=5)


# ── 헬퍼 ────────────────────────────────────────────────────────────────────
def _reject_banned_words(title: str, description: Optional[str]) -> None:
    """금지 표현 서버측 검증 — 발견 시 422 (사유 명시).

    공백 삽입 우회('수익 보장' 등)도 잡기 위해 원문과 공백 제거본을 함께 검사한다.
    """
    text = f"{title} {description or ''}"
    collapsed = text.replace(" ", "")
    for word in BANNED_WORDS:
        if word in text or word.replace(" ", "") in collapsed:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"금지 표현 '{word}' 이(가) 제목/설명에 포함되어 있습니다. "
                    "마켓플레이스는 투자자문·추천이 아닌 '설정 공유' 공간이므로 "
                    "자문·수익보장성 표현은 사용할 수 없습니다."
                ),
            )


def _mask_owner_name(user: Optional[User]) -> str:
    """소유자 표시명 마스킹 — 앞 2자 + '***' (개인정보 최소 노출)."""
    name = (getattr(user, "username", None) or "").strip()
    if not name:
        return "***"
    return f"{name[:2]}***"


def _rating_stats(db: Session, template_ids: List[int], user_id: int) -> Dict[int, Dict[str, Any]]:
    """템플릿별 별점 통계 — ★§178: template_ratings rows 실집계만 (조작 경로 없음).

    반환: {template_id: {"avg_rating": float|None(소수1자리), "rating_count": int,
                         "my_stars": int|None}} — 평가 0건이면 avg None/count 0.
    """
    out: Dict[int, Dict[str, Any]] = {
        tid: {"avg_rating": None, "rating_count": 0, "my_stars": None} for tid in template_ids
    }
    if not template_ids:
        return out
    agg_rows = (
        db.query(
            TemplateRating.template_id,
            func.avg(TemplateRating.stars),
            func.count(TemplateRating.id),
        )
        .filter(TemplateRating.template_id.in_(template_ids))
        .group_by(TemplateRating.template_id)
        .all()
    )
    for tid, avg, cnt in agg_rows:
        out[tid]["avg_rating"] = round(float(avg), 1)
        out[tid]["rating_count"] = int(cnt)
    my_rows = (
        db.query(TemplateRating.template_id, TemplateRating.stars)
        .filter(
            TemplateRating.template_id.in_(template_ids),
            TemplateRating.user_id == user_id,
        )
        .all()
    )
    for tid, stars in my_rows:
        out[tid]["my_stars"] = int(stars)
    return out


def _template_summary(t: StrategyTemplate, current_user: User, rating: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "description": t.description,
        "template_type": t.template_type,
        "asset_class": t.asset_class,
        "owner_name": _mask_owner_name(t.owner),
        "clone_count": t.clone_count or 0,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "is_mine": t.owner_user_id == current_user.id,
        # C2 별점 — 실집계 값만 (하위호환: 기존 필드 불변, 추가만)
        "avg_rating": rating["avg_rating"],
        "rating_count": rating["rating_count"],
        "my_stars": rating["my_stars"],
    }


def _template_detail(
    t: StrategyTemplate, current_user: User, rating: Dict[str, Any]
) -> Dict[str, Any]:
    out = _template_summary(t, current_user, rating)
    out["payload"] = t.payload
    out["is_public"] = bool(t.is_public)
    return out


def _visible_template_or_404(db: Session, current_user: User, template_id: int) -> StrategyTemplate:
    """공개 템플릿 또는 내 템플릿 — 비공개(soft delete 포함)는 소유자 외 404."""
    t = db.query(StrategyTemplate).filter(StrategyTemplate.id == template_id).first()
    if t is None or (not t.is_public and t.owner_user_id != current_user.id):
        raise HTTPException(status_code=404, detail="템플릿을 찾을 수 없습니다")
    return t


def _condition_asset_class(universe: Optional[str]) -> str:
    """UserCondition.universe → 템플릿 asset_class ('stock'|'coin'|'all')."""
    return universe if universe in ("stock", "coin") else "all"


def _strategy_asset_class(asset_class: Optional[str]) -> str:
    """ScheduledStrategy.asset_class → 템플릿 asset_class (내부 'crypto' → 표시 'coin')."""
    if asset_class == "crypto":
        return "coin"
    return asset_class if asset_class in ("stock", "coin", "futures") else "all"


# ── API ─────────────────────────────────────────────────────────────────────
@router.get("/templates")
async def list_templates(
    type_: Optional[Literal["condition", "strategy"]] = Query(default=None, alias="type"),
    asset_class: Optional[Literal["stock", "coin", "futures", "all"]] = Query(default=None),
    q: Optional[str] = Query(default=None, max_length=100, description="제목 검색"),
    sort: Literal["recent", "popular", "rating"] = Query(default="recent"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """공개 템플릿 목록 — 검색/필터/정렬/페이징.

    asset_class 필터: 특정 자산군(stock/coin/futures) 지정 시 범용('all') 템플릿도
    함께 반환한다(해당 자산군에 적용 가능하므로). 'all' 지정 시 범용 템플릿만.
    """
    query = db.query(StrategyTemplate).filter(StrategyTemplate.is_public.is_(True))
    if type_:
        query = query.filter(StrategyTemplate.template_type == type_)
    if asset_class:
        if asset_class == "all":
            query = query.filter(StrategyTemplate.asset_class == "all")
        else:
            query = query.filter(StrategyTemplate.asset_class.in_([asset_class, "all"]))
    if q:
        query = query.filter(StrategyTemplate.title.ilike(f"%{q}%"))

    total = query.count()
    if sort == "popular":
        query = query.order_by(StrategyTemplate.clone_count.desc(), StrategyTemplate.id.desc())
    elif sort == "rating":
        # 별점순 — avg desc, 동률 시 rating_count desc, 그다음 recent.
        # 무평가(집계 없음)는 coalesce 로 최하위 (§178 — 실집계 subquery 만 사용).
        rating_sq = (
            db.query(
                TemplateRating.template_id.label("template_id"),
                func.avg(TemplateRating.stars).label("avg_stars"),
                func.count(TemplateRating.id).label("rating_count"),
            )
            .group_by(TemplateRating.template_id)
            .subquery()
        )
        query = query.outerjoin(
            rating_sq, rating_sq.c.template_id == StrategyTemplate.id
        ).order_by(
            func.coalesce(rating_sq.c.avg_stars, -1.0).desc(),
            func.coalesce(rating_sq.c.rating_count, 0).desc(),
            StrategyTemplate.created_at.desc(),
            StrategyTemplate.id.desc(),
        )
    else:  # recent
        query = query.order_by(StrategyTemplate.created_at.desc(), StrategyTemplate.id.desc())

    rows = query.offset((page - 1) * page_size).limit(page_size).all()
    stats = _rating_stats(db, [t.id for t in rows], current_user.id)
    return {
        "items": [_template_summary(t, current_user, stats[t.id]) for t in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "notice": NOTICE,
    }


@router.get("/templates/{template_id}")
async def get_template(
    template_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """템플릿 상세 — payload 포함 미리보기. 비공개는 소유자만."""
    t = _visible_template_or_404(db, current_user, template_id)
    out = _template_detail(t, current_user, _rating_stats(db, [t.id], current_user.id)[t.id])
    out["notice"] = NOTICE
    return out


@router.post("/templates")
async def create_template(
    data: TemplateCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """내 조건식/전략 설정을 템플릿으로 공유.

    payload 는 서버가 내 소유 원본에서 스냅샷으로 추출한다 — 직접 주입 ✗ (신뢰성).
    §178: 존재하지 않는 소스 404 / 남의 소스 403 을 정확히 구분한다.
    """
    _reject_banned_words(data.title, data.description)

    if data.source.kind == "condition":
        cond = db.query(UserCondition).filter(UserCondition.id == data.source.id).first()
        if cond is None:
            raise HTTPException(status_code=404, detail="조건식을 찾을 수 없습니다")
        if cond.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="본인 소유의 조건식만 공유할 수 있습니다")
        payload: Dict[str, Any] = {
            "rules": cond.rules,
            "universe": cond.universe or "all",
        }
        template_type = "condition"
        asset_class = _condition_asset_class(cond.universe)
    else:  # strategy
        strat = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == data.source.id).first()
        if strat is None:
            raise HTTPException(status_code=404, detail="전략을 찾을 수 없습니다")
        if strat.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="본인 소유의 전략만 공유할 수 있습니다")
        # 설정 필드만 추출 — 런타임/식별/동의 필드는 화이트리스트에 없어 절대 포함되지 않음
        payload = {f: getattr(strat, f) for f in STRATEGY_SETTING_FIELDS}
        template_type = "strategy"
        asset_class = _strategy_asset_class(strat.asset_class)

    t = StrategyTemplate(
        owner_user_id=current_user.id,
        title=data.title,
        description=data.description,
        template_type=template_type,
        asset_class=asset_class,
        payload=payload,
        is_public=True,
        clone_count=0,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    out = _template_detail(t, current_user, _rating_stats(db, [t.id], current_user.id)[t.id])
    out["notice"] = NOTICE
    return out


@router.post("/templates/{template_id}/clone")
async def clone_template(
    template_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """템플릿 복제 — ★주문/전략 실행 생성 ✗ (설정 공유일 뿐, 투자자문·추천 아님).

    - condition: 내 조건식(user_conditions)에 새 행 복사 → 이후 편집/스캔은 기존 경로.
    - strategy : payload 그대로 반환(클라이언트 폼 프리필용). 실주문 등록은 사용자가
                 폼에서 확인 후 기존 ScheduledStrategy(사전동의) 경로로만.
    clone_count 는 타인 복제만 +1 (본인 것 복제는 통계 제외 — §178).
    """
    t = _visible_template_or_404(db, current_user, template_id)

    if t.template_type == "condition":
        payload = t.payload or {}
        cloned = UserCondition(
            user_id=current_user.id,
            name=f"{t.title[:93]} (복제)",   # String(100) 초과 방지
            rules=payload.get("rules") or [],
            universe=payload.get("universe") or "all",
            source_preset=None,
        )
        db.add(cloned)
        result: Dict[str, Any] = {"cloned": True, "kind": "condition"}
    else:  # strategy — 폼 프리필용 payload 반환만 (주문/전략 행 생성 ✗)
        cloned = None
        result = {"cloned": True, "kind": "strategy", "payload": t.payload}

    if t.owner_user_id != current_user.id:
        t.clone_count = (t.clone_count or 0) + 1
    db.commit()

    if cloned is not None:
        db.refresh(cloned)
        result["condition_id"] = cloned.id
    result["notice"] = NOTICE
    return result


@router.post("/templates/{template_id}/rate")
async def rate_template(
    template_id: int,
    data: RatingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """별점 평가(C2) — 1~5, upsert(재평가 시 기존 행 갱신).

    - 본인 템플릿 평가 400 (자기 별점으로 통계 부풀리기 금지 — §178).
    - 비공개/없는 템플릿 404 (_visible_template_or_404 와 동일 규칙).
    - stars 범위 밖은 pydantic 422.
    - 응답 avg_rating/rating_count 는 template_ratings rows 실집계만.
    """
    t = _visible_template_or_404(db, current_user, template_id)
    if t.owner_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="본인 템플릿에는 별점을 남길 수 없습니다")

    existing = (
        db.query(TemplateRating)
        .filter(
            TemplateRating.template_id == template_id,
            TemplateRating.user_id == current_user.id,
        )
        .first()
    )
    if existing is not None:
        existing.stars = data.stars
    else:
        db.add(TemplateRating(template_id=template_id, user_id=current_user.id, stars=data.stars))
    try:
        db.commit()
    except IntegrityError:
        # 동시 INSERT 경합 → UNIQUE(template_id, user_id) 충돌 시 UPDATE 로 수렴(upsert)
        db.rollback()
        existing = (
            db.query(TemplateRating)
            .filter(
                TemplateRating.template_id == template_id,
                TemplateRating.user_id == current_user.id,
            )
            .first()
        )
        if existing is None:  # pragma: no cover — UNIQUE 충돌이면 반드시 존재
            raise
        existing.stars = data.stars
        db.commit()

    avg, cnt = (
        db.query(func.avg(TemplateRating.stars), func.count(TemplateRating.id))
        .filter(TemplateRating.template_id == template_id)
        .one()
    )
    return {
        "ok": True,
        "avg_rating": round(float(avg), 1),
        "rating_count": int(cnt),
        "my_stars": data.stars,
    }


@router.delete("/templates/{template_id}")
async def delete_template(
    template_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """soft delete — is_public=False (행 삭제 ✗, 복제 이력/감사 추적 보존). 소유자만."""
    t = db.query(StrategyTemplate).filter(StrategyTemplate.id == template_id).first()
    if t is None:
        raise HTTPException(status_code=404, detail="템플릿을 찾을 수 없습니다")
    if t.owner_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="본인 소유의 템플릿만 비공개할 수 있습니다")
    t.is_public = False
    db.commit()
    return {"ok": True, "id": t.id, "is_public": False}
