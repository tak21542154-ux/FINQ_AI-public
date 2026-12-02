"""AI팀 레지스트리 어드민 API — 홈페이지 어드민 · 프로그램 어드민 공통 SSOT.

★두 어드민이 이 한 엔드포인트를 읽으므로 항상 싱크된다.★ 정본 = app/data/ai_team_registry.json.
인증(둘 중 하나): X-Admin-Server-Token(홈페이지 PHP 서버간) 또는 admin JWT(프로그램 어드민 alpha-admin-web).
§178: 레지스트리의 status(active/planned/blocked)를 그대로 서빙 — 허수를 실재처럼 만들지 않는다.
"""
import json
import os
import secrets
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.core.security import decode_token
from app.models.models import User

router = APIRouter(prefix="/api/admin/ai-team", tags=["어드민-AI팀"])
REGISTRY = Path(__file__).resolve().parents[2] / "data" / "ai_team_registry.json"


def _require_admin_or_token(
    x_admin_server_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> str:
    """서버토큰(홈페이지) 또는 admin JWT(프로그램 어드민) 중 하나면 통과. 둘 다 없으면 401."""
    expected = os.getenv("ALPHA_ADMIN_SERVER_TOKEN", "")
    if expected and x_admin_server_token and secrets.compare_digest(x_admin_server_token, expected):
        return "server-token"
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1]
        try:
            payload = decode_token(token)
            uid = payload.get("sub") or payload.get("user_id")
            user = db.query(User).filter(User.id == int(uid)).first() if uid else None
            if user and getattr(user, "is_admin", False):
                return f"admin:{user.id}"
        except Exception:  # noqa: BLE001
            pass
    raise HTTPException(status_code=401, detail="관리자 인증 필요 (admin JWT 또는 X-Admin-Server-Token)")


def _load() -> dict:
    if not REGISTRY.exists():
        return {"version": None, "agents": [], "crons": [], "units": [],
                "_error": f"레지스트리 파일 없음: {REGISTRY}"}
    try:
        return json.loads(REGISTRY.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        return {"version": None, "agents": [], "crons": [], "units": [], "_error": str(e)}


@router.get("", summary="AI팀 레지스트리(SSOT) — 두 어드민 공통")
def get_ai_team(_auth: str = Depends(_require_admin_or_token)):
    reg = _load()
    agents = reg.get("agents", []) or []
    summary = {
        "total": len(agents),
        "active": sum(1 for a in agents if a.get("status") == "active"),
        "planned": sum(1 for a in agents if a.get("status") == "planned"),
        "blocked": sum(1 for a in agents if a.get("status") == "blocked"),
        "crons": len(reg.get("crons", []) or []),
        "units": len(reg.get("units", []) or []),
    }
    return {
        "version": reg.get("version"),
        "summary": summary,
        "teams": reg.get("teams", {}),
        "agents": agents,
        "crons": reg.get("crons", []),
        "units": reg.get("units", []),
        "error": reg.get("_error"),
    }
