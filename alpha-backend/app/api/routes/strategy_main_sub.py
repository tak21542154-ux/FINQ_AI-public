"""
알파시스템 메인 전략 + 서브 전략 API 라우트
STRATEGY_SPEC.md 섹션 5 구현

메인 전략: /api/strategy/main — CRUD + start/stop + status
서브 전략: /api/strategy/sub  — CRUD + backtest + start/stop
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Strategy

logger = logging.getLogger(__name__)
router = APIRouter(tags=["전략 v2"])

# ─────────────────────────────────────────────────────────────
# ★[실행]·[정지] 는 ⟪실행 표시⟫ 만 저장한다 — 주문은 한 건도 나가지 않는다(§178)★
#
# 근거는 전부 소스다(2026-10-17 에 셌다 · 추측 0건) ::
#  ⑴ `grep -rln "SUB_STRATEGY|MAIN_STRATEGY" app --include=*.py` ⇒ ★이 파일 하나★.
#    `app/engine`·`app/services` 안에서는 0건이다 — 즉 ⟪이 두 전략 종류를 받아
#    주문을 내는 엔진⟫ 이 백엔드 전수에 0곳이다.
#  ⑵ `start_main_strategy`·`start_sub_strategy` 가 하는 일은 `settings["status"]`·
#    `started_at`·`is_active` 를 쓰는 것뿐이다 — 주문 전송이 0줄이다.
#  ⑶ 타입을 안 보고 `is_active` 만 보는 두 자리도 주문을 내지 않는다
#    (`ai/ai_scheduler.py` 파라미터 최적화 ⟪제안⟫ · `api/routes/strategy.py`
#     「실행 중인 전략 목록」 ⟪조회⟫).
#
# ⇒ 그러므로 이 네 라우트의 응답은 ⟪실행 시작⟫ 이라 말하지 않는다. 같은 파일의
#   `backtest_sub_strategy` 가 이미 세운 꼴(`available:false` + `reason`)을 그대로
#   따라 `engine_connected:false` + `reason` 을 싣는다 — ★구버전 웹·직접 호출·
#   데스크톱 타입(`{ok,status,message}`)도 같은 사실을 읽는다★.
#
# ★엔진이 붙는 날★ 이 상수와 `tests/test_strategy_main_sub.py` 의 정직성 시험이
#   먼저 깨지고, 그때 이 문장을 거두게 된다(거짓이 되므로).
# ─────────────────────────────────────────────────────────────

#: 이 두 전략 종류를 받아 주문을 내는 엔진이 붙어 있는가. 지금은 0곳이다(위 ⑴).
RUN_FLAG_ENGINE_CONNECTED = False

#: 왜 주문이 나가지 않는가 — 한 문장. 웹 `lib/strategyRunEngineNotice.ts` 의
#: `RUN_ENGINE_MISSING_REASON` 과 ★같은 말★ 이다(화면과 서버가 갈라지지 않게).
RUN_FLAG_MISSING_REASON = (
    "이 전략을 받아 주문을 내는 엔진이 아직 연동되지 않았습니다 — "
    "주문은 한 건도 나가지 않습니다."
)

#: 세 자리가 ⟪같은 말⟫ 을 쓰도록 둔다 — ⟪무엇이 저장되었나⟫ 만 적는다.
RUN_FLAG_NOTE = "저장된 것은 ⟪실행 표시⟫ 뿐입니다(§178)."

# ─────────────────────────────────────────────────────────────
# Pydantic 모델
# ─────────────────────────────────────────────────────────────

class StepStgItem(BaseModel):
    step: int = 1
    target: float = 5.0
    target_gravity: int = 50
    holdv: float = -3.0
    cut: float = -7.0
    ssec: int = 10
    scnt: int = 5

class MainStrategyCreate(BaseModel):
    shcode: str = "005930"
    hname: str = ""
    pd_amt: int = 500000
    dgap: float = 5.0
    multi: int = 1
    limit_step: int = 3
    bsec: int = 10
    bcnt: int = 10
    step_stg: Optional[List[StepStgItem]] = None
    ai_mode: bool = False
    no_consecutive_buy: bool = False

class MainStrategyUpdate(BaseModel):
    hname: Optional[str] = None
    pd_amt: Optional[int] = None
    dgap: Optional[float] = None
    multi: Optional[int] = None
    limit_step: Optional[int] = None
    bsec: Optional[int] = None
    bcnt: Optional[int] = None
    step_stg: Optional[List[StepStgItem]] = None

class SubStrategyCreate(BaseModel):
    name: str
    type: str  # momentum / trailing / grid / dca
    shcode: Optional[str] = None
    hname: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    invest_amount: int = 1000000

class SubStrategyUpdate(BaseModel):
    name: Optional[str] = None
    # ★종목코드·종목명은 수정 본문에 0칸이었다★ 그래서 고객이 「보조전략」 편집에서
    #   종목을 고쳐 [저장] 해도 ⟪전략명·설정·투자금만⟫ 바뀌고 종목은 그대로였다
    #   (화면은 「✅ 저장 완료」 를 띄웠다). 이미 비워 저장한 전략의 종목명을
    #   되찾아 적는 길도 여기서 막혀 있었다.
    shcode: Optional[str] = None
    hname: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    invest_amount: Optional[int] = None

class BacktestRequest(BaseModel):
    type: Optional[str] = None
    shcode: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    invest_amount: Optional[int] = 1000000


# ─────────────────────────────────────────────────────────────
# 유틸
# ─────────────────────────────────────────────────────────────

def _resolve_stock_name(code: str) -> str:
    """종목코드 -> 종목명. 모르면 빈 문자열(§178 — 지어내지 않는다).

    `backtest.py:_stock_name` 과 같은 자리 — KRX 상장목록 조회가 실패해도
    서브 전략 저장을 막지 않는다.
    """
    try:
        from app.services.kr_stock_search import resolve_name
        return resolve_name(code) or ""
    except Exception:  # noqa: BLE001 - 이름을 못 구한 것이 저장을 막으면 안 된다
        return ""


def _strategy_to_main_dict(s: Strategy) -> dict:
    """Strategy DB 레코드를 메인 전략 응답 형식으로 변환"""
    settings = s.settings or {}
    step_data = settings.get("step_data", [])
    step_stg = settings.get("step_stg", [])

    # 보유현황 계산
    total_qty = sum(d.get("qty", 0) for d in step_data)
    total_amt = sum(d.get("amount", 0) for d in step_data)
    avg_price = total_amt / total_qty if total_qty > 0 else 0

    return {
        "id": s.id,
        "shcode": settings.get("shcode", ""),
        "hname": settings.get("hname", s.name),
        "pd_amt": settings.get("pd_amt", 500000),
        "dgap": settings.get("dgap", 5.0),
        "multi": settings.get("multi", 1),
        "limit_step": settings.get("limit_step", 3),
        "bsec": settings.get("bsec", 10),
        "bcnt": settings.get("bcnt", 10),
        "step": settings.get("step", 0),
        "step_data": step_data,
        "step_stg": step_stg,
        "status": settings.get("status", "ready"),
        "created_at": s.created_at.isoformat() if hasattr(s, "created_at") and s.created_at else None,
    }


def _strategy_to_sub_dict(s: Strategy) -> dict:
    """Strategy DB 레코드를 서브 전략 응답 형식으로 변환"""
    settings = s.settings or {}
    return {
        "id": s.id,
        "name": s.name,
        "type": settings.get("sub_type", "momentum"),
        "shcode": settings.get("shcode", ""),
        "hname": settings.get("hname", ""),
        "config": settings.get("config", {}),
        "invest_amount": settings.get("invest_amount", 1000000),
        "status": settings.get("status", "ready"),
        "created_at": s.created_at.isoformat() if hasattr(s, "created_at") and s.created_at else None,
    }


# ═════════════════════════════════════════════════════════════
# 메인 전략 API — /api/strategy/main
# ═════════════════════════════════════════════════════════════

@router.post("/api/strategy/main", summary="메인 전략 생성")
def create_main_strategy(
    data: MainStrategyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        step_stg = [s.model_dump() for s in data.step_stg] if data.step_stg else [
            {"step": i, "target": 5.0 if i <= 2 else 3.0, "target_gravity": 50,
             "holdv": -3.0, "cut": -7.0, "ssec": 10, "scnt": 5}
            for i in range(1, 11)
        ]

        strategy = Strategy(
            user_id=current_user.id,
            name=f"{data.hname}({data.shcode})",
            strategy_type="MAIN_STRATEGY",
            settings={
                "shcode": data.shcode,
                "hname": data.hname,
                "pd_amt": data.pd_amt,
                "dgap": data.dgap,
                "multi": data.multi,
                "limit_step": data.limit_step,
                "bsec": data.bsec,
                "bcnt": data.bcnt,
                "step": 0,
                "step_data": [],
                "step_stg": step_stg,
                "ai_mode": data.ai_mode,
                "no_consecutive_buy": data.no_consecutive_buy,
                "status": "ready",
            },
            performance={"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0},
        )
        db.add(strategy)
        db.commit()
        db.refresh(strategy)

        logger.info(f"[MainStrategy] CREATE id={strategy.id} user={current_user.id} stock={data.shcode}")
        return {"ok": True, "id": strategy.id, "strategy": _strategy_to_main_dict(strategy)}
    except Exception as e:
        db.rollback()
        logger.error(f"[MainStrategy] CREATE 실패: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="메인 전략 생성 실패")


@router.get("/api/strategy/main", summary="메인 전략 목록")
def list_main_strategies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        strategies = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.strategy_type == "MAIN_STRATEGY",
        ).order_by(Strategy.id.desc()).all()

        return {
            "ok": True,
            "total": len(strategies),
            "strategies": [_strategy_to_main_dict(s) for s in strategies],
        }
    except Exception as e:
        logger.error(f"[MainStrategy] LIST 실패: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="메인 전략 목록 조회 실패")


@router.get("/api/strategy/main/{strategy_id}", summary="메인 전략 상세")
def get_main_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "MAIN_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="메인 전략을 찾을 수 없습니다.")

    main_dict = _strategy_to_main_dict(strategy)
    settings = strategy.settings or {}
    step_data = settings.get("step_data", [])

    # 보유현황 계산
    total_qty = sum(d.get("qty", 0) for d in step_data)
    total_amt = sum(d.get("amount", 0) for d in step_data)
    avg_price = round(total_amt / total_qty) if total_qty > 0 else 0
    current_step = settings.get("step", 0)
    limit_step = settings.get("limit_step", 3)

    holding = {
        "qty": total_qty,
        "avgPrice": avg_price,
        "pnl": 0,
        "pnlRate": 0,
        "currentStep": current_step,
        "maxStep": limit_step,
    }

    return {"ok": True, "strategy": main_dict, "holding": holding}


@router.put("/api/strategy/main/{strategy_id}", summary="메인 전략 수정")
def update_main_strategy(
    strategy_id: int,
    data: MainStrategyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "MAIN_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="메인 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})
    update_data = data.model_dump(exclude_none=True)

    if "step_stg" in update_data:
        update_data["step_stg"] = [s.model_dump() if hasattr(s, 'model_dump') else s for s in update_data["step_stg"]]

    settings.update(update_data)
    strategy.settings = settings
    if data.hname:
        strategy.name = f"{data.hname}({settings.get('shcode', '')})"

    db.commit()
    db.refresh(strategy)
    return {"ok": True, "strategy": _strategy_to_main_dict(strategy)}


@router.post("/api/strategy/main/{strategy_id}/start", summary="메인 전략 실행")
def start_main_strategy(
    strategy_id: int,
    data: Optional[MainStrategyCreate] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "MAIN_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="메인 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})

    # 전달된 데이터가 있으면 업데이트
    if data:
        update_fields = data.model_dump(exclude_none=True)
        if "step_stg" in update_fields and update_fields["step_stg"]:
            update_fields["step_stg"] = [s.model_dump() if hasattr(s, 'model_dump') else s for s in update_fields["step_stg"]]
        settings.update(update_fields)

    settings["status"] = "running"
    settings["started_at"] = datetime.now(timezone.utc).isoformat()
    strategy.settings = settings
    strategy.is_active = True

    db.commit()
    logger.info(f"[MainStrategy] START(표시만) id={strategy_id} user={current_user.id}")
    return {
        "ok": True,
        "status": "running",
        "message": "메인 전략 ⟪실행 표시⟫ 를 저장했습니다 — " + RUN_FLAG_MISSING_REASON,
        "engine_connected": RUN_FLAG_ENGINE_CONNECTED,
        "reason": RUN_FLAG_MISSING_REASON,
        "note": RUN_FLAG_NOTE,
    }


@router.post("/api/strategy/main/{strategy_id}/stop", summary="메인 전략 정지")
def stop_main_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "MAIN_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="메인 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})
    settings["status"] = "stopped"
    settings["stopped_at"] = datetime.now(timezone.utc).isoformat()
    strategy.settings = settings
    strategy.is_active = False

    db.commit()
    logger.info(f"[MainStrategy] STOP(표시만) id={strategy_id} user={current_user.id}")
    return {
        "ok": True,
        "status": "stopped",
        "message": (
            "메인 전략 ⟪실행 표시⟫ 를 내렸습니다 — "
            "이 전략으로는 애초에 주문이 나가지 않았습니다."
        ),
        "engine_connected": RUN_FLAG_ENGINE_CONNECTED,
        "reason": RUN_FLAG_MISSING_REASON,
        "note": RUN_FLAG_NOTE,
    }


@router.get("/api/strategy/main/{strategy_id}/status", summary="메인 전략 차수별 현황")
def main_strategy_status(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "MAIN_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="메인 전략을 찾을 수 없습니다.")

    settings = strategy.settings or {}
    step_data = settings.get("step_data", [])
    step = settings.get("step", 0)
    limit_step = settings.get("limit_step", 3)

    total_qty = sum(d.get("qty", 0) for d in step_data)
    total_amt = sum(d.get("amount", 0) for d in step_data)
    avg_price = round(total_amt / total_qty) if total_qty > 0 else 0

    return {
        "ok": True,
        "strategy_id": strategy_id,
        "status": settings.get("status", "ready"),
        "current_step": step,
        "limit_step": limit_step,
        "step_data": step_data,
        "holding": {
            "qty": total_qty,
            "avgPrice": avg_price,
            "totalAmount": total_amt,
        },
    }


# ═════════════════════════════════════════════════════════════
# 서브 전략 API — /api/strategy/sub
# ═════════════════════════════════════════════════════════════

@router.post("/api/strategy/sub", summary="서브 전략 생성")
def create_sub_strategy(
    data: SubStrategyCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        shcode = (data.shcode or "").strip()
        hname = (data.hname or "").strip()
        # ★서버가 이름을 메워 준다★ 고객이 코드만 치고 이름을 안 적으면(또는 클라이언트가
        # 이름 조회를 거치지 않는 직접 호출이면) 코드로 되찾는다 — 적어 둔 이름은 덮지
        # 않는다(§178, `resolve_name` 모르는 코드엔 빈 문자열).
        if not hname and shcode:
            hname = _resolve_stock_name(shcode)
        strategy = Strategy(
            user_id=current_user.id,
            name=data.name or f"서브 전략 ({data.type})",
            strategy_type="SUB_STRATEGY",
            settings={
                "sub_type": data.type,
                "shcode": shcode,
                "hname": hname,
                "config": data.config or {},
                "invest_amount": data.invest_amount,
                "status": "ready",
            },
            performance={"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0},
        )
        db.add(strategy)
        db.commit()
        db.refresh(strategy)

        logger.info(f"[SubStrategy] CREATE id={strategy.id} type={data.type} user={current_user.id}")
        return {"ok": True, "id": strategy.id, "strategy": _strategy_to_sub_dict(strategy)}
    except Exception as e:
        db.rollback()
        logger.error(f"[SubStrategy] CREATE 실패: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="서브 전략 생성 실패")


@router.get("/api/strategy/sub", summary="서브 전략 목록")
def list_sub_strategies(
    type: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        query = db.query(Strategy).filter(
            Strategy.user_id == current_user.id,
            Strategy.strategy_type == "SUB_STRATEGY",
        )
        strategies = query.order_by(Strategy.id.desc()).all()

        result = [_strategy_to_sub_dict(s) for s in strategies]
        if type:
            result = [r for r in result if r.get("type") == type]

        return {"ok": True, "total": len(result), "strategies": result}
    except Exception as e:
        logger.error(f"[SubStrategy] LIST 실패: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="서브 전략 목록 조회 실패")


@router.put("/api/strategy/sub/{strategy_id}", summary="서브 전략 수정")
def update_sub_strategy(
    strategy_id: int,
    data: SubStrategyUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "SUB_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="서브 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})
    if data.name is not None:
        strategy.name = data.name
    # ★종목을 고쳐 저장하면 ⟪실제로⟫ 바뀐다★ 보낸 칸만 쓴다(안 보낸 칸은 그대로).
    if data.shcode is not None:
        code = (data.shcode or "").strip()
        if not code and (settings.get("shcode") or ""):
            # ⟪지우기⟫ 는 받지 않는다 — 종목 없는 전략은 돌 수 없다. 사유를 말한다(§178).
            raise HTTPException(
                status_code=400,
                detail="종목코드는 비울 수 없습니다. 바꿀 종목코드를 입력해 주세요.",
            )
        settings["shcode"] = code
    if data.hname is not None:
        hname = (data.hname or "").strip()
        # ★서버가 이름을 메워 준다★ — 위와 같은 자리(create_sub_strategy 참고).
        # 코드를 바꾸며 이름 칸을 비워 보내면(또는 이름 없이 저장된 옛 전략을 코드만
        # 다시 쳐서 되찾으면) 서버가 상장목록에서 찾아 채운다. 적어 둔 이름은 덮지 않는다.
        if not hname and settings.get("shcode"):
            hname = _resolve_stock_name(settings["shcode"])
        settings["hname"] = hname
    if data.config is not None:
        settings["config"] = data.config
    if data.invest_amount is not None:
        settings["invest_amount"] = data.invest_amount

    strategy.settings = settings
    db.commit()
    db.refresh(strategy)
    return {"ok": True, "strategy": _strategy_to_sub_dict(strategy)}


@router.post("/api/strategy/sub/{strategy_id}/backtest", summary="서브 전략 백테스트")
def backtest_sub_strategy(
    strategy_id: int,
    data: BacktestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """서브 전략 백테스트 — **미구현**(§178).

    ⚠️ 과거에는 전략 유형별로 승률·수익률을 **하드코딩**해두고
       (`momentum`=55%, `trailing`=52%, `grid`=60%, `dca`=65%)
       거기에 `random.gauss(base_return, 2.0)` 로 30건의 가상 매매를 만들어
       승률·총수익률·MDD·샤프지수를 계산해 `ok: true` 로 반환했다. 종목코드는
       난수 시드로만 쓰여 실제 그 종목의 과거와 무관했고, "DCA 전략 승률 65%"
       같은 **근거 없는 성과 수치**가 고객에게 보이는 구조였다.

       모멘텀·트레일링·그리드·DCA 각 유형의 백테스트 엔진은 아직 없다
       (`app.engine.backtester` 는 분할매수 전용). 엔진이 붙기 전까지는
       숫자를 만들어내지 않고 미구현을 명시한다.
    """
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "SUB_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="서브 전략을 찾을 수 없습니다.")

    sub_type = data.type or "momentum"
    logger.info(
        "[SubStrategy] BACKTEST 미구현 응답 type=%s user=%s", sub_type, current_user.id
    )
    return {
        "ok": True,
        "available": False,
        "reason": (
            f"'{sub_type}' 유형 백테스트 엔진이 아직 연동되지 않았습니다. "
            "추정치로 대체하지 않습니다."
        ),
        "win_rate": None,
        "total_return": None,
        "max_drawdown": None,
        "sharpe_ratio": None,
        "trade_count": 0,
        "note": "성과 수치를 산출할 수 없어 표시하지 않습니다(§178).",
    }


@router.post("/api/strategy/sub/{strategy_id}/start", summary="서브 전략 실행")
def start_sub_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "SUB_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="서브 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})
    settings["status"] = "running"
    settings["started_at"] = datetime.now(timezone.utc).isoformat()
    strategy.settings = settings
    strategy.is_active = True

    db.commit()
    logger.info(f"[SubStrategy] START(표시만) id={strategy_id} user={current_user.id}")
    return {
        "ok": True,
        "status": "running",
        "message": "서브 전략 ⟪실행 표시⟫ 를 저장했습니다 — " + RUN_FLAG_MISSING_REASON,
        "engine_connected": RUN_FLAG_ENGINE_CONNECTED,
        "reason": RUN_FLAG_MISSING_REASON,
        "note": RUN_FLAG_NOTE,
    }


@router.post("/api/strategy/sub/{strategy_id}/stop", summary="서브 전략 정지")
def stop_sub_strategy(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """서브 전략 ⟪실행 표시⟫ 를 내린다.

    ★왜 생겼나 — 2026-10-17 에 셌다(§178)★ 메인 전략에는 `/stop` 이 있는데
    (`stop_main_strategy`) ★서브 전략에는 라우트도 단추도 0개★ 였다. 그래서 고객이
    「서브 전략」 화면에서 [실행] 을 한 번 누르면 그 전략의 `settings["status"]` 가
    `running` · `is_active=True` 로 ★영구히 남고, 내릴 길이 없었다★ —
    「서브 전략」 화면의 단추는 [백테스트]·[저장]·[실행] 셋뿐이었고, `is_active`
    를 읽는 두 자리(`api/routes/strategy.py` 「실행 중인 전략 목록」 조회 ·
    `ai/ai_scheduler.py` 파라미터 최적화 제안)가 그 전략을 계속 집었다.

    ⚠ 지금은 이 표시로 주문이 나가지 않는다(`RUN_FLAG_ENGINE_CONNECTED`) —
    그래서 ★돈이 걸린 결함은 아니었다★. 그러나 고객이 제 손으로 켠 것을 끌 수
    없다는 것 자체가 결함이고, 엔진이 붙는 날에는 ★돈이 걸린다★.

    `stop_main_strategy` 와 ⟪한 벌로⟫ 움직인다 — 쓰는 키(`status`·`stopped_at`·
    `is_active`)도, 응답의 꼴도 같다.
    """
    strategy = db.query(Strategy).filter(
        Strategy.id == strategy_id,
        Strategy.user_id == current_user.id,
        Strategy.strategy_type == "SUB_STRATEGY",
    ).first()
    if not strategy:
        raise HTTPException(status_code=404, detail="서브 전략을 찾을 수 없습니다.")

    settings = dict(strategy.settings or {})
    settings["status"] = "stopped"
    settings["stopped_at"] = datetime.now(timezone.utc).isoformat()
    strategy.settings = settings
    strategy.is_active = False

    db.commit()
    logger.info(f"[SubStrategy] STOP(표시만) id={strategy_id} user={current_user.id}")
    return {
        "ok": True,
        "status": "stopped",
        "message": (
            "서브 전략 ⟪실행 표시⟫ 를 내렸습니다 — "
            "이 전략으로는 애초에 주문이 나가지 않았습니다."
        ),
        "engine_connected": RUN_FLAG_ENGINE_CONNECTED,
        "reason": RUN_FLAG_MISSING_REASON,
        "note": RUN_FLAG_NOTE,
    }
