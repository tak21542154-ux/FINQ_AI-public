"""서버 재시작(배포 포함) 뒤 고객이 켜 둔 코인 전략을 **이중주문 없이** 다시 켠다.

★왜(2026-11-06)★ 코인 러너는 `CoinStrategyManager._runners` 메모리에만 살고, 되살리는
자리가 시작 라우트 하나뿐이었다 — 배포할 때마다 고객의 코인 봇이 전부 멈췄다(화면은
`engine_lost` 로 정직하게 말했지만 봇은 죽은 채). 그런데 러너를 그냥 다시 만들면
`on_start()` 가 메모리 상태를 비워 실자금 이중주문이 난다:
  · 그리드 — 주문표가 비어 새 그리드를 통째로 다시 깐다(거래소의 옛 주문 + 새 주문).
  · DCA    — 「오늘 이미 샀다」가 사라져 같은 날 또 산다.
  · 돌파·모멘텀 — 보유를 잊어 또 사고, 기존 보유분의 익절·손절은 영영 안 한다.

그래서 **영구 기록에서 상태를 복원할 수 있을 때만** 다시 켠다:
  · 보유 여부·진입가·마지막 매수일 → 매매일지(`TradeLog`, source='coin') 의 마지막 체결.
    엔진이 주문 직후 동기로 커밋하는 기록이라 스냅숏보다 믿을 만하다.
  · 그리드 주문표 → 틱 루프가 바뀔 때마다 저장하는 `settings["runner_internal"]`.
복원할 근거가 없으면 켜지 않고 `settings["resume_note"]` 에 사유를 남긴다(§178).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import tempfile
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple

logger = logging.getLogger(__name__)

TYPE_MAP = {
    "COIN_GRID": "grid",
    "COIN_DCA": "dca",
    "COIN_VB": "volatility_breakout",
    "COIN_MOMENTUM": "momentum_coin",
}

#: 틱 루프가 DB 에 저장하는 내부 상태 — 매매일지로 복원할 수 없는 것만.
SNAPSHOT_KEYS: Dict[str, Tuple[str, ...]] = {
    "grid": ("grid_orders", "grid_levels", "initialized"),
    "dca": ("last_buy_date",),
    # held_qty — 이 전략이 산 수량(매도는 이 이하로만). 매매일지 BUY 줄의 qty 가 1순위.
    "volatility_breakout": ("target_price", "last_calc_date", "held_qty", "held_qty_source"),
    "momentum_coin": ("held_qty", "held_qty_source"),
}

NOTE_RESUMED = "서버 재시작 뒤 자동으로 다시 켰습니다."
NOTE_GRID_NO_SNAPSHOT = (
    "서버 재시작 뒤 자동으로 다시 켜지 않았습니다 — 그리드 주문표를 저장해 둔 기록이 없어 "
    "다시 켜면 주문이 겹칠 수 있습니다. 거래소 미체결 주문을 확인한 뒤 다시 시작해 주세요."
)
NOTE_NO_ENTRY_PRICE = (
    "서버 재시작 뒤 자동으로 다시 켜지 않았습니다 — 보유 중인 것으로 기록돼 있는데 진입가를 "
    "알 수 없어 익절·손절을 계산할 수 없습니다. 보유 내역을 확인한 뒤 다시 시작해 주세요."
)
NOTE_NO_KEY = "서버 재시작 뒤 자동으로 다시 켜지 않았습니다 — 거래소 API 키를 읽지 못했습니다."

_LOCK_HANDLE = None


def snapshot_internal(strategy_type: str, internal: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    keys = SNAPSHOT_KEYS.get(strategy_type, ())
    if not keys:
        return None
    return {k: internal.get(k) for k in keys if k in internal}


def snapshot_signature(snap: Optional[Dict[str, Any]]) -> Optional[str]:
    if snap is None:
        return None
    return json.dumps(snap, sort_keys=True, ensure_ascii=False, default=str)


def _utc_date(ts: Optional[datetime]) -> Optional[str]:
    if ts is None:
        return None
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return ts.astimezone(timezone.utc).strftime("%Y-%m-%d")


def plan_restore(
    strategy_type: str,
    snapshot: Optional[Dict[str, Any]],
    last_fill: Optional[Dict[str, Any]],
    last_buy: Optional[Dict[str, Any]],
) -> Tuple[Optional[Dict[str, Any]], str]:
    """(복원할 내부상태 | None, 켜지 않는 사유). 순수 함수 — DB·네트워크 없음.

    last_fill / last_buy: {"side": "BUY"|"SELL", "price": float|None, "date": "YYYY-MM-DD"}
    """
    snapshot = snapshot or {}
    if strategy_type == "grid":
        if snapshot.get("initialized") and snapshot.get("grid_orders"):
            return {
                "grid_orders": dict(snapshot["grid_orders"]),
                "grid_levels": list(snapshot.get("grid_levels") or []),
                "grid_fills": [],
                "initialized": True,
            }, ""
        return None, NOTE_GRID_NO_SNAPSHOT

    if strategy_type == "dca":
        dates = [d for d in (snapshot.get("last_buy_date"), (last_buy or {}).get("date")) if d]
        return {"last_buy_date": max(dates) if dates else None}, ""

    if strategy_type in ("volatility_breakout", "momentum_coin"):
        holding = bool(last_fill and str(last_fill.get("side", "")).upper() == "BUY")
        out: Dict[str, Any] = {"position": holding, "entry_price": 0}
        if holding:
            entry = last_fill.get("price")
            if not entry or float(entry) <= 0:
                return None, NOTE_NO_ENTRY_PRICE
            out["entry_price"] = float(entry)
            # 이 전략이 산 수량 — 매매일지(실측)가 먼저, 없으면 스냅샷. 둘 다 없으면 두지 않는다
            # (= 종전대로 잔고 기준). 스냅샷 값은 같은 매수의 것일 때만 쓴다.
            qty = last_fill.get("qty")
            if isinstance(qty, (int, float)) and qty > 0:
                out["held_qty"] = float(qty)
                out["held_qty_source"] = "journal"
            else:
                sq = snapshot.get("held_qty")
                if isinstance(sq, (int, float)) and not isinstance(sq, bool) and sq > 0:
                    out["held_qty"] = float(sq)
                    out["held_qty_source"] = snapshot.get("held_qty_source") or "snapshot"
        if strategy_type == "volatility_breakout":
            if holding:
                # 연속 가동과 같게 — 그 매수가 난 날의 목표가 계산을 이미 마친 것으로 둔다.
                # (다른 날이면 연속 가동 때처럼 다음 틱이 새 날로 다시 계산한다.)
                out["last_calc_date"] = last_fill.get("date")
                out["target_price"] = float(snapshot.get("target_price") or 0)
            elif snapshot.get("last_calc_date"):
                out["last_calc_date"] = snapshot["last_calc_date"]
                out["target_price"] = float(snapshot.get("target_price") or 0)
        return out, ""

    return None, f"자동 재개를 지원하지 않는 전략 종류입니다({strategy_type})."


def _acquire_process_lock() -> bool:
    """한 호스트에서 워커가 여럿이어도 한 프로세스만 재개한다 — 같은 봇이 둘 살면 이중주문이다.
    잠금은 프로세스가 끝날 때까지 쥔다(재시작하면 OS 가 풀어 준다)."""
    global _LOCK_HANDLE
    if _LOCK_HANDLE is not None:
        return True
    path = os.getenv("ALPHA_COIN_RESUME_LOCK") or os.path.join(tempfile.gettempdir(), "finq_coin_runner.lock")
    f = open(path, "a+")  # noqa: SIM115 — 프로세스 수명 동안 쥔다
    try:
        if os.name == "nt":
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return False
    _LOCK_HANDLE = f
    return True


def _fill_row(row) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    price = row.filled_price if row.filled_price else row.price
    qty = row.filled_qty if row.filled_qty else row.qty
    return {"side": (row.side or "").upper(), "price": float(price) if price else None,
            "qty": float(qty) if qty else None,
            "date": _utc_date(row.created_at)}


def _load_targets() -> list:
    from app.db.database import SessionLocal
    from app.models.models import Strategy
    from app.models.trade_log import TradeLog

    db = SessionLocal()
    try:
        rows = db.query(Strategy).filter(Strategy.asset_type == "coin", Strategy.is_active == True).all()  # noqa: E712
        out = []
        for s in rows:
            settings = dict(s.settings or {})
            if settings.get("status") != "running":
                continue
            stype = TYPE_MAP.get(s.strategy_type, settings.get("coin_strategy", "dca"))
            base = (db.query(TradeLog)
                    .filter(TradeLog.strategy_id == s.id, TradeLog.source == "coin",
                            TradeLog.event == "fill", TradeLog.side.in_(("BUY", "SELL")))
                    .order_by(TradeLog.created_at.desc(), TradeLog.id.desc()))
            last_fill = _fill_row(base.first())
            last_buy = _fill_row(base.filter(TradeLog.side == "BUY").first())
            snap = (settings.get("runner_internal") or {}).get("data")
            out.append({
                "id": s.id, "user_id": s.user_id, "name": s.name, "type": stype,
                "exchange": settings.get("coinExchange", "upbit"),
                "market": settings.get("coinMarket", "KRW-BTC"),
                "settings": settings, "snapshot": snap,
                "last_fill": last_fill, "last_buy": last_buy,
            })
        return out
    finally:
        db.close()


def _keys_and_gate(user_id: int, exchange: str) -> Tuple[Optional[Tuple[str, str]], Optional[str]]:
    """(키 | None, 막힌 사유 | None) — 시작 라우트와 같은 키 조회·실자금 문지기."""
    from app.api.routes.crypto import _decrypt_exchange_keys, _get_user_exchange_cred
    from app.db.database import SessionLocal
    from app.services.real_order_gate import RealOrderBlocked, check_real_order

    db = SessionLocal()
    try:
        cred = _get_user_exchange_cred(db, user_id, exchange)
        if not cred:
            return None, NOTE_NO_KEY
        try:
            check_real_order(db, user_id=user_id, is_mock=False, side="buy",
                             amount_krw=None, label="코인 전략 자동 재개")
        except RealOrderBlocked as blocked:
            return None, f"서버 재시작 뒤 자동으로 다시 켜지 않았습니다 — {blocked.detail}"
        try:
            keys = _decrypt_exchange_keys(cred, exchange)
        except Exception:  # noqa: BLE001 — 복호화 실패(HTTPException 포함)는 «키를 못 읽었다»
            return None, NOTE_NO_KEY
        if not keys or not keys[0] or not keys[1]:
            return None, NOTE_NO_KEY
        return (keys[0], keys[1]), None
    finally:
        db.close()


def _write_note(strategy_id: int, note: str, resumed: bool) -> None:
    from app.db.database import SessionLocal
    from app.models.models import Strategy

    db = SessionLocal()
    try:
        row = db.query(Strategy).filter(Strategy.id == strategy_id).first()
        if row is None:
            return
        settings = dict(row.settings or {})
        settings["resume_note"] = note
        settings["resume_checked_at"] = datetime.now(timezone.utc).isoformat()
        if resumed:
            settings["resumed_at"] = settings["resume_checked_at"]
        row.settings = settings
        db.commit()
    except Exception as e:  # noqa: BLE001
        logger.warning("[coin-resume] 안내 기록 실패 sid=%s: %s", strategy_id, e)
    finally:
        db.close()


async def resume_coin_strategies(delay_sec: float = 8.0) -> dict:
    """lifespan 시작 뒤 1회. 끄려면 ALPHA_COIN_RESUME=0."""
    await asyncio.sleep(delay_sec)
    stats = {"resumed": 0, "not_resumed": 0, "errors": 0}
    if os.getenv("ALPHA_COIN_RESUME", "1") == "0":
        logger.info("[coin-resume] 비활성(ALPHA_COIN_RESUME=0)")
        return stats
    if not _acquire_process_lock():
        logger.info("[coin-resume] 다른 워커가 재개를 맡았다 — 이 프로세스는 건너뜀")
        return stats

    from app.services.coin_strategy_engine import coin_strategy_manager

    try:
        targets = await asyncio.to_thread(_load_targets)
    except Exception as e:  # noqa: BLE001
        logger.warning("[coin-resume] 대상 조회 실패: %s", e)
        return stats
    logger.info("[coin-resume] 켜져 있던 코인 전략 %d건 확인", len(targets))

    for t in targets:
        sid = t["id"]
        if sid in coin_strategy_manager._runners:
            continue
        try:
            restore, reason = plan_restore(t["type"], t["snapshot"], t["last_fill"], t["last_buy"])
            keys = None
            if restore is not None:
                keys, reason = await asyncio.to_thread(_keys_and_gate, t["user_id"], t["exchange"])
            if restore is None or keys is None:
                stats["not_resumed"] += 1
                await asyncio.to_thread(_write_note, sid, reason, False)
                logger.info("[coin-resume] sid=%s 재개 안 함 — %s", sid, reason)
                continue
            state = await coin_strategy_manager.start_strategy(
                strategy_id=sid, user_id=t["user_id"], exchange=t["exchange"], market=t["market"],
                strategy_type=t["type"], config=t["settings"],
                access_key=keys[0], secret_key=keys[1], restore_internal=restore,
            )
            stats["resumed"] += 1
            await asyncio.to_thread(_write_note, sid, NOTE_RESUMED, True)
            runner = coin_strategy_manager._runners.get(sid)
            if runner is not None:
                await asyncio.to_thread(
                    runner._record_order, event="recover", status="RESUMED", message=NOTE_RESUMED,
                    meta={"reason": "server_restart_resume",
                          "position": state.internal.get("position"),
                          "grid_orders": len(state.internal.get("grid_orders") or {})},
                )
            logger.info("[coin-resume] sid=%s (%s) 재개", sid, t["type"])
        except Exception as e:  # noqa: BLE001
            stats["errors"] += 1
            logger.warning("[coin-resume] sid=%s 재개 실패: %s", sid, e)
            await asyncio.to_thread(_write_note, sid, f"서버 재시작 뒤 자동으로 다시 켜지 못했습니다({type(e).__name__}).", False)

    logger.info("[coin-resume] 완료 — resumed=%d not_resumed=%d errors=%d",
                stats["resumed"], stats["not_resumed"], stats["errors"])
    return stats
