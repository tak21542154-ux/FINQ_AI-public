"""AI Workflows API (v9.2 — 2026-05-12)

엔드포인트:
  GET    /api/ai/workflows                       — 사용 가능 워크플로우 목록
  GET    /api/ai/workflows/enabled               — 사용자가 활성화한 워크플로우
  POST   /api/ai/workflows/{name}/enable         — 활성화
  POST   /api/ai/workflows/{name}/disable        — 비활성화
  POST   /api/ai/workflows/{name}/run            — 즉시 실행
  GET    /api/ai/workflows/{name}/logs           — 최근 실행 로그(본인 + 켜 둔 것의 공용 실행)
  POST   /api/admin/ai/workflows/reload          — definitions/ 재로드 (어드민)
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import User
from app.ai.workflows import (
    list_workflows, get_workflow,
    list_enabled_for_user, enable_for_user, disable_for_user,
    list_definition_errors, validate_all,
    run_workflow, list_runs,
)

router = APIRouter(prefix="/api/ai/workflows", tags=["AI 워크플로우"])
admin_router = APIRouter(prefix="/api/admin/ai/workflows", tags=["AI 워크플로우(어드민)"])


@router.get("", summary="사용 가능 워크플로우 목록")
def list_all():
    """정의 목록 + 읽지 못한 정의.

    `errors` 는 「정의 파일이 있는데 파싱이 안 된다」는 뜻이다 — 종전에는 stdout 에
    한 줄 찍고 그 워크플로우가 **조용히 사라졌다**. 화면에서 안 보이는 이유를
    서버 로그까지 뒤져 찾게 만들지 않기 위해 응답에 같이 싣는다.
    계약 위반(필수 필드 누락 등)은 어드민 reload 가 `problems` 로 보고한다.
    """
    return {
        "items": [wf.to_dict() for wf in list_workflows()],
        "errors": list_definition_errors(),
    }


@router.get("/enabled", summary="사용자 활성화 목록")
def enabled(current_user: User = Depends(get_current_user)):
    return {"enabled": list_enabled_for_user(current_user.id)}


@router.post("/{name}/enable", summary="활성화")
def enable(name: str, current_user: User = Depends(get_current_user)):
    if get_workflow(name) is None:
        raise HTTPException(404, f"워크플로우 '{name}' 미존재")
    return {"enabled": enable_for_user(current_user.id, name)}


@router.post("/{name}/disable", summary="비활성화")
def disable(name: str, current_user: User = Depends(get_current_user)):
    return {"enabled": disable_for_user(current_user.id, name)}


@router.post("/{name}/run", summary="즉시 실행")
def run(name: str, current_user: User = Depends(get_current_user)):
    try:
        return run_workflow(name, user_id=current_user.id)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.get("/{name}/logs", summary="실행 로그")
def logs(
    name: str,
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
):
    """최근 실행 기록 — ★본인 실행 + 「정의된 시각」 공용 실행 중 **켜 둔 것**만★.

    ★종전에 무엇이었나(2026-10-02)★ 이 자리는 인증도 소유자 판정도 없어서,
    이름만 알면 **남의 실행 결과(`output_md`)와 `user_id`** 를 그대로 받아 갔다.
    `/run` 기록은 `user_id` 를 박아 저장한다(`executor.run_workflow`) — 즉 다른
    고객이 돌린 결과가 보였다. 판정 규칙은 `executor.is_run_visible_to` 에 있다.

    ★같은 날 한 칸 더 — 스위치가 **아무 일도 하지 않던 것**을 여기서 잇는다★
    `/{name}/enable`·`/disable` 이 쌓아 둔 상태(`registry.list_enabled_for_user`)를
    ★읽는 코드가 이 저장소에 0곳이었다★ — 스케줄러도 안 읽고(전부 돌린다) 이
    라우트도 안 읽어서, 공용 실행은 **끈 고객 화면에도** 날마다 쌓였다.
    이제 이 라우트가 그 목록을 끼워 넣는다 :: 켜 둔 워크플로우의 「정의된 시각」
    결과만 내려간다. ★본인이 「지금 실행」 으로 받은 결과는 토글과 무관하게 늘 내려간다★
    (서버가 그 워크플로우를 여전히 돌린다는 것은 바뀌지 않았다 — 스케줄러 0줄).
    """
    if get_workflow(name) is None:
        raise HTTPException(404, f"워크플로우 '{name}' 미존재")
    return {"runs": list_runs(
        workflow_name=name,
        limit=limit,
        viewer_id=current_user.id,
        viewer_enabled=list_enabled_for_user(current_user.id),
    )}


@admin_router.post("/reload", summary="definitions/ 재로드 (어드민)")
def admin_reload(_: User = Depends(get_current_admin)):
    items = list_workflows()
    return {
        "reloaded": len(items),
        "names": [wf.name for wf in items],
        "problems": validate_all(),
    }
