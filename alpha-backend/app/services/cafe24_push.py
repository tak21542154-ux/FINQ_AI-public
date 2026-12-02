"""홈페이지(cafe24) 수익 push — 체결(청산) 내역을 alpha_trade_history 로 동기화 (2026-07, Fable5)

흐름(원웨이): ScheduledStrategy(status='exited')
  → POST alpha_license_api.php?action=push_trades (공유키 인증, ON DUPLICATE KEY 멱등 upsert)
  → 홈페이지 alpha_profit.php 가 회원별 순위/전략별 성과/일별 PnL 로 표시.

설정(환경변수 — .env.example 참고):
  CAFE24_API_URL            (기본: https://alphakai.cafe24.com/adm/alpha_license_api.php)
  CAFE24_API_KEY            (필수 — 미설정 시 push 스킵, 시크릿은 env 로만)
  CAFE24_PUSH_ENABLED       ('1'/'true' 일 때만 주기 루프 기동 — 기본 꺼짐)
  CAFE24_PUSH_INTERVAL_SEC  (기본 600)
"""
from __future__ import annotations

import asyncio
import logging
import os
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import ScheduledStrategy, User

logger = logging.getLogger(__name__)


def _api_url() -> str:
    return os.environ.get(
        "CAFE24_API_URL",
        "https://alphakai.cafe24.com/adm/alpha_license_api.php",
    )


def _api_key() -> str:
    return os.environ.get("CAFE24_API_KEY", "")


def collect_exited_trades(db: Session, limit: int = 500) -> list[dict]:
    """청산 완료 전략 → 홈페이지 push 페이로드. ext_id(ss-<id>) 로 멱등 dedupe."""
    rows = (
        db.query(ScheduledStrategy, User.username)
        .join(User, User.id == ScheduledStrategy.user_id)
        .filter(ScheduledStrategy.status == "exited")
        .order_by(ScheduledStrategy.id.desc())
        .limit(limit)
        .all()
    )
    trades = []
    for s, username in rows:
        ts = s.exit_filled_at or s.updated_at or s.created_at
        trades.append({
            "ext_id": f"ss-{s.id}",
            "mb_id": username or f"user{s.user_id}",
            "symbol": s.symbol or "",
            "strategy": s.entry_condition_type or "",
            "type": "sell",
            "price": float(s.exit_fill_price or 0.0),
            "quantity": int(s.entry_fill_qty or 0),
            "pnl": float(s.realized_pnl or 0.0),
            "pnl_rate": float(s.realized_pnl_pct or 0.0),
            "broker": s.asset_class or "",
            "status": "done",
            "created_at": ts.strftime("%Y-%m-%d %H:%M:%S") if ts else None,
        })
    return trades


async def push_trades_to_cafe24(db: Optional[Session] = None, limit: int = 500) -> dict:
    """청산 내역을 cafe24 로 push. 키 미설정이면 스킵(에러 아님)."""
    key = _api_key()
    if not key:
        return {"ok": False, "skipped": True, "reason": "CAFE24_API_KEY 미설정 — push 스킵"}

    own = db is None
    if own:
        db = SessionLocal()
    try:
        trades = collect_exited_trades(db, limit=limit)
    finally:
        if own:
            db.close()

    if not trades:
        return {"ok": True, "pushed": 0, "reason": "청산 내역 없음"}

    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post(
            _api_url(),
            params={"action": "push_trades", "key": key},
            json={"trades": trades},
        )
        r.raise_for_status()
        data = r.json()

    ok = bool(data.get("ok"))
    result = {"ok": ok, "pushed": len(trades), "upstream": data}
    if not ok:
        logger.warning("[cafe24-push] 업스트림 거부: %s", data)
    return result


async def cafe24_push_loop(interval_sec: int = 600):
    """주기 push 배치 — main.py lifespan 에서 CAFE24_PUSH_ENABLED=1 일 때만 기동."""
    while True:
        try:
            res = await push_trades_to_cafe24()
            if res.get("pushed"):
                logger.info("[cafe24-push] %d건 동기화 (upstream ok=%s)", res["pushed"], res["ok"])
        except Exception as e:  # noqa: BLE001
            logger.warning("[cafe24-push] 실패(다음 주기 재시도): %s", e)
        await asyncio.sleep(interval_sec)
