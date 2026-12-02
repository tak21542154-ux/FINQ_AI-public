"""어드민 설정·운영 API — 그누보드 admin PHP가 호출하는 엔드포인트.

이 모듈은 `_homepage_cafe24/adm/alpha_*.php` 가 curl로 부르는 다음 엔드포인트를 제공합니다:

  GET  /api/admin/config           — 글로벌 설정 조회
  POST /api/admin/config/save      — 글로벌 설정 저장
  GET  /api/admin/brokers/status   — 증권사 연결 상태 (한투/키움/이베스트…)
  GET  /api/admin/nexttrade/status — NEXTTRADE 어댑터 상태
  GET  /api/admin/server/info      — 서버 리소스 (cpu/mem/disk/uptime)
  GET  /api/admin/logs/errors      — 최근 오류 로그

인증:
  - 환경변수 `ALPHA_ADMIN_SERVER_TOKEN` 설정 시: 요청 헤더 X-Admin-Server-Token 일치 필요
  - 미설정 시: 무인증 허용 (개발/단일 호스트 환경)
  - 또는 일반 admin JWT (Authorization: Bearer ...) 도 허용
"""

import json
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.security import decode_token
from app.db.database import get_db
from app.models.models import OrderLog, User

router = APIRouter(prefix="/api/admin", tags=["어드민-운영설정"])


# ─── 인증 헬퍼 ─────────────────────────────────────────────────────────────────

ADMIN_SERVER_TOKEN = os.getenv("ALPHA_ADMIN_SERVER_TOKEN", "").strip()
CONFIG_FILE_PATH = Path(os.getenv("ALPHA_CONFIG_PATH", "/tmp/alpha_admin_config.json"))


def require_server_or_admin(
    request: Request,
    x_admin_server_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> None:
    """서버-서버 공유 토큰 또는 admin JWT 둘 중 하나로 접근 허용.

    fail-closed: `ALPHA_ADMIN_SERVER_TOKEN` 미설정 시 서버토큰 경로는 비활성화되며,
    반드시 admin JWT(is_admin=True, DB 확인)로만 접근 가능하다.
    """
    # 1. 서버-서버 공유 토큰 확인 (설정된 경우에만)
    if ADMIN_SERVER_TOKEN and x_admin_server_token == ADMIN_SERVER_TOKEN:
        return

    # 2. JWT (Bearer admin) 확인 — is_admin 을 DB 에서 검증
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token_str = auth.split(" ", 1)[1].strip()
        payload = decode_token(token_str)
        if payload and payload.get("type") == "access":
            sub = payload.get("sub")
            if sub is not None:
                try:
                    uid = int(sub)
                except (TypeError, ValueError):
                    uid = None
                if uid is not None:
                    user = db.query(User).filter(
                        User.id == uid, User.is_active == True
                    ).first()
                    if user and user.is_admin:
                        return

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="관리자 인증 필요 (X-Admin-Server-Token 또는 admin Bearer)",
    )


# ─── 글로벌 설정 ─────────────────────────────────────────────────────────────

DEFAULT_CONFIG: Dict[str, Any] = {
    "api_server_url": "",
    "trade_start": "09:05",
    "trade_end": "15:20",
    "tg_bot_token": "",
    "tg_chat_id": "",
    "ai_mode": 1,
    "maintenance": 0,
    "nexttrade_enabled": 0,
    "nexttrade_start": "08:00",
    "nexttrade_end": "20:00",
}


def _load_config_file() -> Dict[str, Any]:
    if not CONFIG_FILE_PATH.exists():
        return dict(DEFAULT_CONFIG)
    try:
        loaded = json.loads(CONFIG_FILE_PATH.read_text(encoding="utf-8"))
        # 누락된 키는 기본값으로 보강
        merged = dict(DEFAULT_CONFIG)
        merged.update(loaded if isinstance(loaded, dict) else {})
        return merged
    except Exception:
        return dict(DEFAULT_CONFIG)


def _save_config_file(cfg: Dict[str, Any]) -> bool:
    try:
        CONFIG_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CONFIG_FILE_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
        return True
    except Exception:
        return False


@router.get("/config", summary="알파시스템 글로벌 설정 조회")
def get_admin_config(_: None = Depends(require_server_or_admin)) -> Dict[str, Any]:
    return _load_config_file()


@router.post("/config/save", summary="알파시스템 글로벌 설정 저장")
def save_admin_config(
    payload: Dict[str, Any],
    _: None = Depends(require_server_or_admin),
) -> Dict[str, Any]:
    cfg = _load_config_file()
    # 허용 키만 받음 (확장 키 차단)
    for key in DEFAULT_CONFIG:
        if key in payload:
            cfg[key] = payload[key]
    if not _save_config_file(cfg):
        raise HTTPException(status_code=500, detail="설정 저장 실패")
    return {"ok": True, "config": cfg}


# ─── 증권사 연결 상태 (그누보드용 별칭) ─────────────────────────────────────────

@router.get("/brokers/status", summary="증권사 연결 상태 (gnuboard 호환)")
def get_brokers_status(
    _: None = Depends(require_server_or_admin),
) -> Dict[str, Any]:
    """그누보드 alpha_config.php가 기대하는 응답 구조: {brokers: [{name, status, latency}]}.

    실제 어댑터 ping은 broker_registry에서 가져오는 것이 이상적이나,
    현재는 구성된 어댑터 목록을 base로 정적 상태를 반환한다.
    """
    broker_list = [
        {"name": "한국투자증권", "key": "hantu"},
        {"name": "키움증권", "key": "kiwoom"},
        {"name": "이베스트투자증권", "key": "ebest"},
        {"name": "대신증권", "key": "daishin"},
        {"name": "NH투자증권", "key": "nh"},
        {"name": "삼성증권", "key": "samsung"},
        {"name": "미래에셋증권", "key": "mirae"},
        {"name": "토스증권", "key": "toss"},
        {"name": "DB증권", "key": "db"},
        {"name": "모의투자(Mock)", "key": "mock"},
    ]
    brokers_out = []
    for b in broker_list:
        brokers_out.append({
            "name": b["name"],
            "key": b["key"],
            "status": "connected" if b["key"] == "mock" else "unknown",
            "latency": None,
        })
    return {"brokers": brokers_out, "checked_at": datetime.now(timezone.utc).isoformat()}


# ─── NEXTTRADE 어댑터 상태 ───────────────────────────────────────────────────

@router.get("/nexttrade/status", summary="NEXTTRADE 어댑터 상태")
def get_nexttrade_status(
    _: None = Depends(require_server_or_admin),
) -> Dict[str, Any]:
    """NEXTTRADE 어댑터 상태 — 구엔진(_legacy/alpha-trading-engine) 파일 존재 여부 확인 (2026-07 폴더정리 반영)."""
    nexttrade_path = Path(__file__).resolve().parents[4] / "_legacy" / "alpha-trading-engine" / "app" / "adapters" / "nexttrade.py"
    exists = nexttrade_path.exists()
    return {
        "status": "ok" if exists else "missing",
        "message": "NEXTTRADE 어댑터 로드됨" if exists else "어댑터 파일을 찾을 수 없음",
        "path": str(nexttrade_path) if exists else None,
    }


# ─── 서버 리소스 정보 ────────────────────────────────────────────────────────

@router.get("/server/info", summary="서버 리소스 정보 (cpu/memory/disk/uptime)")
def get_server_info(
    _: None = Depends(require_server_or_admin),
) -> Dict[str, Any]:
    """서버 시스템 리소스 정보 — psutil 가용 시 실제값, 미가용 시 None."""
    info: Dict[str, Any] = {
        "cpu_percent": None,
        "memory_percent": None,
        "disk_percent": None,
        "uptime": None,
        "active_websockets": None,
        "active_users": None,
        "now": datetime.now(timezone.utc).isoformat(),
    }
    try:
        import psutil
        info["cpu_percent"] = psutil.cpu_percent(interval=0.1)
        info["memory_percent"] = psutil.virtual_memory().percent
        info["disk_percent"] = psutil.disk_usage("/").percent
        boot_time = psutil.boot_time()
        info["uptime"] = int(time.time() - boot_time)
    except ImportError:
        # psutil 미설치 시 OS 기본 통계 시도
        try:
            with open("/proc/uptime", "r") as f:
                info["uptime"] = int(float(f.read().split()[0]))
        except Exception:
            pass

    # WebSocket / 접속 사용자 수
    try:
        from app.ws.broker_hub import hub
        info["active_websockets"] = len(hub.ui_connections)
    except Exception:
        pass

    return info


# ─── 오류 로그 (그누보드용 별칭) ─────────────────────────────────────────────

@router.get("/logs/errors", summary="오류 로그 (gnuboard 호환)")
def get_error_logs_alias(
    limit: int = Query(50, ge=1, le=500),
    _: None = Depends(require_server_or_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """그누보드 alpha_config.php가 기대하는 응답 구조: {logs: [{time, level, msg}]}.

    DB 의 OrderLog 에서 최근 오류성 액션을 추려 반환한다.
    """
    since = datetime.now(timezone.utc) - timedelta(hours=72)
    rows = (
        db.query(OrderLog)
        .filter(
            OrderLog.action.in_(["execute_failed", "execute_retry", "validate_failed"]),
            OrderLog.created_at >= since,
        )
        .order_by(desc(OrderLog.created_at))
        .limit(limit)
        .all()
    )
    logs: List[Dict[str, Any]] = []
    for log in rows:
        # 액션을 그누보드용 level로 매핑
        action = (log.action or "").lower()
        if "failed" in action:
            level = "ERROR"
        elif "retry" in action:
            level = "WARN"
        else:
            level = "INFO"
        logs.append({
            "time": log.created_at.strftime("%Y-%m-%d %H:%M:%S") if log.created_at else "",
            "level": level,
            "msg": log.message or log.action,
        })
    return {"logs": logs, "count": len(logs)}
