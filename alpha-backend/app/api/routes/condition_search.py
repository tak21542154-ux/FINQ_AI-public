"""
조건검색식 API (S12) — 핀큐AI 자체 조건 빌더 + 프리셋
====================================================
  GET    /api/condition          — 프리셋(읽기전용) + 내 조건식 목록
  POST   /api/condition          — 조건식 생성 (프리셋 복제 포함)
  PUT    /api/condition/{id}     — 내 조건식 수정
  DELETE /api/condition/{id}     — 내 조건식 삭제
  POST   /api/condition/scan     — 조건식 실행(스캔) — READ-ONLY, 주문 없음

소유권: 전부 get_current_user 필터(broker_auth.py 패턴) — 타인 조건식 접근 불가.
프리셋: 코드 상수(condition_engine.PRESETS) = 수정 불가 원본. DB 행이 아니므로
        PUT/DELETE 대상이 될 수 없다(복제 후 편집만 가능).

법적(절대규칙 1): 조건 충족 → 자동 주문 경로 없음. 스캔은 감시(READ-ONLY)이며,
등록은 사용자가 [예]를 눌러 기존 ScheduledStrategy(사전동의) 경로로만 이뤄진다.
§178: 응답에 "조건검색 결과는 매수추천이 아닙니다" 고지 포함. 실데이터만 사용.
"""
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.models.condition_models import UserCondition  # ★ Base.metadata 등록 체인 (create_all 전 import 보장)
from app.ai import condition_engine
from app.services.upstream_error_text import data_source_error_message

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/condition", tags=["condition-search"])


# ── 스키마 ──────────────────────────────────────────────────────────────────
class RuleIn(BaseModel):
    indicator: str
    op: str
    value: float
    params: Dict[str, float] = Field(default_factory=dict)


class ConditionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    rules: List[RuleIn]
    universe: str = "all"
    source_preset: Optional[str] = None  # 프리셋 복제본이면 원본 key


class ConditionUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    rules: Optional[List[RuleIn]] = None
    universe: Optional[str] = None


class ScanSymbolIn(BaseModel):
    """고객이 직접 고른 스캔 대상 1종목(관심종목·보유종목)."""
    code: str = Field(min_length=1, max_length=30)
    name: Optional[str] = Field(default=None, max_length=60)


class ScanRequest(BaseModel):
    """스캔 대상 — condition_id(내 조건식) / preset_key / rules(임시) 중 하나."""
    condition_id: Optional[int] = None
    preset_key: Optional[str] = None
    rules: Optional[List[RuleIn]] = None
    universe: Optional[str] = None   # 미지정 시 조건식/프리셋의 universe, 임시 rules 는 'all'
    force: bool = False              # 캔들 60초 캐시 무시
    # 주면 유니버스(거래대금 상위 200) 대신 **이 종목만** 훑는다. 관심종목은 기기
    # 로컬 저장이라 서버가 모르므로 요청이 목록을 실어 보낸다.
    symbols: Optional[List[ScanSymbolIn]] = None


# ── 헬퍼 ────────────────────────────────────────────────────────────────────
def _validate_or_400(rules: List[Dict[str, Any]], universe: str) -> None:
    errors = condition_engine.validate_rules(rules)
    if universe not in condition_engine.VALID_UNIVERSES:
        errors.append(f"universe 는 {sorted(condition_engine.VALID_UNIVERSES)} 중 하나여야 합니다")
    if errors:
        raise HTTPException(status_code=400, detail="; ".join(errors))


def _own_condition_or_404(db: Session, user: User, cond_id: int) -> UserCondition:
    cond = db.query(UserCondition).filter(
        UserCondition.id == cond_id,
        UserCondition.user_id == user.id,   # 소유권 필터 — 타인 조건식 404
    ).first()
    if not cond:
        raise HTTPException(status_code=404, detail="조건식을 찾을 수 없습니다")
    return cond


def _cond_out(c: UserCondition) -> Dict[str, Any]:
    return {
        "id": c.id,
        "name": c.name,
        "rules": c.rules,
        "universe": c.universe,
        "source_preset": c.source_preset,
        "is_preset": False,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


def _preset_out(p: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "key": p["key"],
        "name": p["name"],
        "description": p.get("description", ""),
        "rules": p["rules"],
        "universe": p.get("universe", "all"),
        "is_preset": True,  # 읽기전용 — 복제 후 편집
    }


# ── CRUD ────────────────────────────────────────────────────────────────────
@router.get("")
async def list_conditions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """프리셋(읽기전용 원본) + 내 조건식 목록."""
    mine = (
        db.query(UserCondition)
        .filter(UserCondition.user_id == current_user.id)
        .order_by(UserCondition.id.desc())
        .all()
    )
    return {
        "presets": [_preset_out(p) for p in condition_engine.PRESETS],
        "items": [_cond_out(c) for c in mine],
        "notice": condition_engine.DISCLAIMER,
    }


@router.post("")
async def create_condition(
    data: ConditionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """조건식 생성. 프리셋 복제는 source_preset 에 원본 key 를 담아 생성한다."""
    rules = [r.model_dump() for r in data.rules]
    _validate_or_400(rules, data.universe)
    if data.source_preset and condition_engine.get_preset(data.source_preset) is None:
        raise HTTPException(status_code=400, detail=f"존재하지 않는 프리셋: {data.source_preset}")
    cond = UserCondition(
        user_id=current_user.id,
        name=data.name,
        rules=rules,
        universe=data.universe,
        source_preset=data.source_preset,
    )
    db.add(cond)
    db.commit()
    db.refresh(cond)
    return _cond_out(cond)


@router.put("/{cond_id}")
async def update_condition(
    cond_id: int,
    data: ConditionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """내 조건식 수정 (프리셋 원본은 DB 에 없으므로 수정 불가 — 복제본만 편집)."""
    cond = _own_condition_or_404(db, current_user, cond_id)
    new_rules = [r.model_dump() for r in data.rules] if data.rules is not None else cond.rules
    new_universe = data.universe if data.universe is not None else cond.universe
    _validate_or_400(new_rules, new_universe)
    if data.name is not None:
        cond.name = data.name
    cond.rules = new_rules
    cond.universe = new_universe
    db.commit()
    db.refresh(cond)
    return _cond_out(cond)


@router.delete("/{cond_id}")
async def delete_condition(
    cond_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """내 조건식 삭제."""
    cond = _own_condition_or_404(db, current_user, cond_id)
    db.delete(cond)
    db.commit()
    return {"ok": True}


# ── 스캔 (READ-ONLY — 주문 코드 없음) ───────────────────────────────────────
@router.post("/scan")
async def scan_condition(
    req: ScanRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """조건식 실행 — 충족 종목 리스트(근거값 포함).

    ⚠️ §178: 결과는 매수추천이 아니며(응답 notice), 자동 주문하지 않는다.
       등록은 사용자가 결과 행에서 [예]를 눌러 ScheduledStrategy(사전동의)로만.
    """
    # 스캔 대상 규칙 결정: 내 조건식 → 프리셋 → 임시 rules 순
    if req.condition_id is not None:
        cond = _own_condition_or_404(db, current_user, req.condition_id)
        rules: List[Dict[str, Any]] = cond.rules
        universe = req.universe or cond.universe or "all"
        source = {"type": "user", "id": cond.id, "name": cond.name}
    elif req.preset_key:
        preset = condition_engine.get_preset(req.preset_key)
        if preset is None:
            raise HTTPException(status_code=404, detail=f"존재하지 않는 프리셋: {req.preset_key}")
        rules = preset["rules"]
        universe = req.universe or preset.get("universe", "all")
        source = {"type": "preset", "key": preset["key"], "name": preset["name"]}
    elif req.rules:
        rules = [r.model_dump() for r in req.rules]
        universe = req.universe or "all"
        source = {"type": "adhoc", "name": "임시 조건식"}
    else:
        raise HTTPException(status_code=400, detail="condition_id / preset_key / rules 중 하나가 필요합니다")

    # 지정 종목 스캔이면 유니버스 값은 쓰지 않는다 — 엔진이 'custom' 으로 돌려준다.
    picked = [s.model_dump() for s in req.symbols] if req.symbols is not None else None
    if picked is not None:
        if not picked:
            raise HTTPException(status_code=400, detail="symbols 가 비어 있습니다")
        if len(picked) > condition_engine.CUSTOM_SCAN_MAX * 5:
            raise HTTPException(
                status_code=400,
                detail=f"symbols 는 한 번에 {condition_engine.CUSTOM_SCAN_MAX * 5}개까지 보낼 수 있습니다",
            )
        _validate_or_400(rules, "all")   # 규칙만 검증(유니버스는 대상이 아니다)
    else:
        _validate_or_400(rules, universe)
    try:
        result = await condition_engine.scan(
            rules, universe=universe, force=req.force, symbols=picked,
        )
    except ValueError as e:
        # 규칙·유니버스가 어긋난 갈래다. 이 문장은 **고객이 넣은 값을 짚어 준다** —
        # 걷어내면 되레 나빠지므로 종전 그대로 둔다.
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:  # noqa: BLE001 — 외부 데이터 장애는 정직하게 503
        # ★예외 원문은 서버 로그의 것이지 고객 화면의 것이 아니다★ 종전에는 이 자리에
        #   로그가 **한 줄도 없어서** 원문이 오직 고객 화면에만 나갔다(운영자는 못 봤다).
        #   원문은 여기로 옮기고, 화면에는 갈래와 다음에 할 일만 내보낸다.
        logger.error("조건검색 스캔 실패 (universe=%s, source=%s): %s", universe, source, e, exc_info=True)
        raise HTTPException(
            status_code=503,
            detail=data_source_error_message(
                "조건검색을 실행하지 못했습니다.",
                e,
                # ★고객이 제 조건식을 의심하지 않게 한다★ 규칙은 바로 위
                #   `_validate_or_400`(=`validate_rules`)를 이미 통과했고, 규칙이 어긋난
                #   갈래는 위의 `ValueError` 400 으로 빠진다. 여기까지 온 것은 **시세를
                #   못 받은 것**이다 — 우리가 아는 만큼만 말한다.
                tail="조건식 검증은 통과했습니다 — 잠시 후 다시 시도해 주세요.",
            ),
        )
    result["source"] = source
    return result
