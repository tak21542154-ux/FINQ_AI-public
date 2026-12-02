"""
헬스 API 라우터
GET /api/health         — 간단 OK
GET /api/health/detailed — 상세 상태 (각 서비스)
"""
from fastapi import APIRouter, Depends
from datetime import datetime, timezone

from app.api.deps import get_current_admin
from app.models.models import User
from app.services.healthcheck import get_health_state
from app.services.db_probe import probe_db

router = APIRouter(prefix="/api/health", tags=["Health"])


@router.get("", summary="간단 헬스체크")
def health_simple():
    """서버 생존 여부만 확인하는 경량 엔드포인트"""
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


@router.get("/detailed", summary="상세 헬스체크 (어드민 전용)")
def health_detailed(_admin: User = Depends(get_current_admin)):
    """
    각 서비스 상태를 반환합니다.
    - overall: OK / DEGRADED / CRITICAL / UNKNOWN
    - brokers: 9개 증권사별 연결 상태
    - database: DB 연결 상태 및 응답 지연
    - websocket: WS 연결 상태
    - order_queue: 주문 큐 상태 (pending / executing / failed 건수)

    브로커·DB·WS·주문큐 상태를 그대로 드러내 무인증 노출은 정찰에 쓰일 수 있어(Q-189)
    `/api/admin/*` 와 동일한 get_current_admin 의존성을 부착. 배포 플랫폼이 보는
    `/health`·`/ready`·`/live` 는 그대로 공개.
    """
    state = get_health_state()
    return state


@router.get("/ready", summary="Readiness probe (k8s/Fly.io)")
def readiness():
    """서비스가 트래픽 받을 준비됐는지 — DB + 핵심 모듈 확인.

    배포 플랫폼(Fly.io, k8s)의 readiness probe 가 이 엔드포인트를 폴링.
    - 200: 트래픽 받기 OK
    - 503: 아직 부팅 중 또는 의존 서비스 다운

    ★DB 핑은 이 자리의 사본이 아니다★ `app/services/db_probe.probe_db` 한 벌을
    쓴다(조각 `ᵈʳᵛ-ʰᵐᵗʳ¹` — 같은 질의가 두 파일에 따로 있었다). 이 라우트는
    PC·폰 로그인 배너(`backendReadyNote`)가 읽으므로 `checks.database` 글자는
    종전 그대로 `"ok"` / `"fail: <예외 클래스 이름>"` 다 — 접속 호스트 등이 섞인
    원문(`probe.error`)은 여기로 내보내지 않는다(그건 루트 `/health` 전용).
    """
    from fastapi.responses import JSONResponse

    checks: dict = {}
    healthy = True

    # DB 핑
    probe = probe_db()
    if probe.ok:
        checks["database"] = "ok"
    else:
        checks["database"] = f"fail: {probe.error_type}"
        healthy = False

    # 핵심 모듈 import 확인 (lifespan 이 정상 부팅했는지 간접 확인)
    try:
        from app.ai.autoresearch import get_champion  # noqa: F401
        from app.ai.workflows import list_workflows
        wf_count = len(list_workflows())
        checks["ai_modules"] = f"ok ({wf_count} workflows)"
    except Exception as e:
        checks["ai_modules"] = f"fail: {type(e).__name__}"
        healthy = False

    body = {
        "ready": healthy,
        "checks": checks,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(content=body, status_code=200 if healthy else 503)


@router.get("/live", summary="Liveness probe (k8s/Fly.io)")
def liveness():
    """프로세스 살아있는지만 확인 (no deps). 컨테이너 재시작 트리거용."""
    return {"alive": True, "timestamp": datetime.now(timezone.utc).isoformat()}
