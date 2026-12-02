"""WILD_SNIPER 시스템 트레이딩 봇 REST API (v9 — 2026-05-11)

엔드포인트:
  GET    /api/sniper/{instance_id}/config        — 설정 조회 (없으면 기본값)
  PUT    /api/sniper/{instance_id}/config        — 설정 저장 (upsert)
  POST   /api/sniper/{instance_id}/start         — 봇 시작
  POST   /api/sniper/{instance_id}/stop          — 봇 정지 (liquidate 옵션)
  GET    /api/sniper/{instance_id}/status        — 실시간 상태 (포지션/통계/추적 종목)
  GET    /api/sniper/{instance_id}/trades        — 거래 히스토리 페이징
  GET    /api/sniper/active                      — 가동 중인 모든 봇 + 소유자·계좌 상태 (어드민)

ccxt 의존성은 봇 start 시점에서만 로드 — import 시 미설치여도 다른 API 미영향.
"""
from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import (
    User,
    TradingInstance,
    SniperBotConfig as SniperBotConfigModel,
    SniperBotTrade,
)
from app.db.database import SessionLocal
from app.engine import wild_sniper as _wild_sniper
from app.engine.wild_sniper import SniperConfig, sniper_registry, start_fail_detail
from app.services.instance_manager import _decrypt, clear_sniper_stop_failure
from app.services.sniper_admin_view import annotate_bots, count_inactive_instance_bots
from app.services.sniper_recorded_stats import ledger_pnl_total

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sniper", tags=["WILD_SNIPER 시스템 트레이딩"])


# ── Pydantic 스키마 ────────────────────────────────────────────────────────

class SniperConfigBody(BaseModel):
    is_testnet: Optional[bool] = None
    quote_currency: Optional[str] = None
    scan_top_n: Optional[int] = None
    min_24h_volume_usdt: Optional[float] = None
    min_volatility_pct: Optional[float] = None
    min_volume_ratio: Optional[float] = None
    rsi_min: Optional[float] = None
    rsi_max: Optional[float] = None
    entry_price_offset_pct: Optional[float] = None
    fill_timeout_sec: Optional[float] = None
    initial_position_usdt: Optional[float] = None
    max_position_usdt: Optional[float] = None
    min_position_usdt: Optional[float] = None
    compounding_after_trades: Optional[int] = None
    compounding_ratio_pct: Optional[float] = None
    take_profit_pct: Optional[float] = None
    stop_loss_pct: Optional[float] = None
    trailing_arm_pct: Optional[float] = None
    trailing_distance_pct: Optional[float] = None
    position_timeout_sec: Optional[float] = None
    daily_loss_limit_usdt: Optional[float] = None
    daily_max_trades: Optional[int] = None
    poll_interval_sec: Optional[float] = None
    scan_interval_sec: Optional[float] = None
    extra_settings: Optional[Dict[str, Any]] = None


def _check_ownership(db: Session, instance_id: int, user: User) -> TradingInstance:
    inst = db.query(TradingInstance).filter(
        TradingInstance.id == instance_id,
        TradingInstance.user_id == user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")
    ac = getattr(inst, "asset_class", None) or "stock"
    if ac not in ("crypto", "futures", "spot"):
        raise HTTPException(400, f"WILD_SNIPER 는 코인 자산군 전용입니다 (현재: {ac}).")
    return inst


def _model_to_config(row: SniperBotConfigModel, inst: TradingInstance) -> SniperConfig:
    """DB 모델 → SniperConfig (API 키는 인스턴스 enc 에서 복호화)."""
    return SniperConfig(
        api_key=_decrypt(inst.api_key_enc) if inst.api_key_enc else "",
        api_secret=_decrypt(inst.api_secret_enc) if inst.api_secret_enc else "",
        is_testnet=row.is_testnet,
        quote_currency=row.quote_currency,
        scan_top_n=row.scan_top_n,
        min_24h_volume_usdt=row.min_24h_volume_usdt,
        min_volatility_pct=row.min_volatility_pct,
        min_volume_ratio=row.min_volume_ratio,
        rsi_min=row.rsi_min,
        rsi_max=row.rsi_max,
        entry_price_offset_pct=row.entry_price_offset_pct,
        fill_timeout_sec=row.fill_timeout_sec,
        initial_position_usdt=row.initial_position_usdt,
        max_position_usdt=row.max_position_usdt,
        min_position_usdt=row.min_position_usdt,
        compounding_after_trades=row.compounding_after_trades,
        compounding_ratio_pct=row.compounding_ratio_pct,
        take_profit_pct=row.take_profit_pct,
        stop_loss_pct=row.stop_loss_pct,
        trailing_arm_pct=row.trailing_arm_pct,
        trailing_distance_pct=row.trailing_distance_pct,
        position_timeout_sec=row.position_timeout_sec,
        daily_loss_limit_usdt=row.daily_loss_limit_usdt,
        daily_max_trades=row.daily_max_trades,
        poll_interval_sec=row.poll_interval_sec,
        scan_interval_sec=row.scan_interval_sec,
    )


def _row_dict(row: SniperBotConfigModel) -> dict:
    return {
        "instance_id": row.instance_id,
        "is_testnet": row.is_testnet,
        "quote_currency": row.quote_currency,
        "scan_top_n": row.scan_top_n,
        "min_24h_volume_usdt": row.min_24h_volume_usdt,
        "min_volatility_pct": row.min_volatility_pct,
        "min_volume_ratio": row.min_volume_ratio,
        "rsi_min": row.rsi_min,
        "rsi_max": row.rsi_max,
        "entry_price_offset_pct": row.entry_price_offset_pct,
        "fill_timeout_sec": row.fill_timeout_sec,
        "initial_position_usdt": row.initial_position_usdt,
        "max_position_usdt": row.max_position_usdt,
        "min_position_usdt": row.min_position_usdt,
        "compounding_after_trades": row.compounding_after_trades,
        "compounding_ratio_pct": row.compounding_ratio_pct,
        "take_profit_pct": row.take_profit_pct,
        "stop_loss_pct": row.stop_loss_pct,
        "trailing_arm_pct": row.trailing_arm_pct,
        "trailing_distance_pct": row.trailing_distance_pct,
        "position_timeout_sec": row.position_timeout_sec,
        "daily_loss_limit_usdt": row.daily_loss_limit_usdt,
        "daily_max_trades": row.daily_max_trades,
        "poll_interval_sec": row.poll_interval_sec,
        "scan_interval_sec": row.scan_interval_sec,
        "extra_settings": row.extra_settings or {},
    }


# ── 정지 사유 영속 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹) ──────────────────────────────────────
# 봇이 «스스로» 멈춘 사유는 `WildSniperBot._halted_reason` — 프로세스 메모리다.
# `sniper_registry` 도 메모리라, 서버가 재시작되면(Render 슬립·배포·크래시)
# `GET /status` 가 `snapshot: null` 을 주고 **정지 사유가 함께 사라졌다.**
# 고객은 일일 손실 한도에 닿아 멈춘 봇을 아무 사유 없이 다시 켠다 —
# 재시작은 오늘 집계를 0 으로 되돌리므로 한도도 그만큼 다시 열린다.
#
# 사유를 `SniperBotConfig.extra_settings["last_halt"]` 에 남긴다.
# ★스키마를 늘리지 않는다★ `extra_settings` 는 이미 있는 JSON 칸이라 마이그레이션이
# 필요 없다(운영 DB 를 건드리지 않고 오늘 배포할 수 있어야 한다).
_LAST_HALT_KEY = "last_halt"

# ── 돌던 중에 서버가 내려간 것도 말한다 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ 남은 조각 ⓐ) ─────────
# 위 두 기록(자기정지·사람이 직접 끔)은 **정지가 일어나는 자리에서** 남긴다.
# 그런데 봇이 «돌던 중» 에 프로세스가 죽으면(Render 슬립·배포·크래시) 남길 기회가
# 없다 — 그래서 재시작 뒤 화면에서 「돌다가 내려갔다」와 「한 번도 안 켰다」가
# 똑같이 **아무 말 없음** 이었다. 봇이 내려가는 순간 청산은 일어나지 않으므로,
# 그때 열려 있던 포지션은 거래소에 실자금으로 남는다.
#
# 정지 쪽에 표식을 «지우는» 코드를 흩뿌리면 멀쩡히 도는 봇을 죽었다고 말하게 된다.
# 그래서 **지우지 않고 판정한다** — 시작할 때 「이 프로세스가 띄웠다」를 남기고,
# 읽을 때 그 프로세스가 «지금 이 프로세스가 아니면» 서버가 바뀐 것이다.
# 레지스트리에 봇이 없는 갈래에서만 읽으므로(`status_bot`), 도는 봇을 두고
# 이 말을 할 길이 없다.
_RUNNING_KEY = "running_since"
_SERVER_RESTART_REASON = "server_restarted"

# ★시작 도중 끊겨 반쪽으로 남은 봇★ 서버가 죽은 것도(`server_restarted`), 봇이
# 판단해서 멈춘 것도, 사람이 [정지] 를 누른 것도 아니다 — `start()` 가 데몬 task
# 를 만들기 전에 끊긴 자리다. 다음에 할 일이 다르므로(그냥 다시 [시작]) 따로 적는다.
_START_ABORTED_REASON = "start_aborted"

# 이 서버 프로세스의 표식. import 시 한 번 만든다 — 재시작하면 반드시 달라진다.
_PROCESS_TOKEN = uuid.uuid4().hex


def _store_last_halt(
    db: Session, row: SniperBotConfigModel, reason: str, detail: Dict[str, Any]
) -> None:
    """지난 정지 기록을 설정 행에 «한 벌의 모양» 으로 남긴다.

    자기정지(엔진 훅)와 사람이 직접 끈 것(정지 라우트) 둘 다 이 함수를 쓴다 —
    모양이 갈리면 화면이 한쪽만 읽고 다른 쪽은 조용히 버린다(조각 27 이 폰에서 겪은 병).
    """
    extra = dict(row.extra_settings or {})
    extra[_LAST_HALT_KEY] = {
        "halted_reason": reason,
        "at": detail.get("at"),
        "pnl_today": detail.get("pnl_today"),
        "trades_total": detail.get("trades_total"),
        "open_positions": detail.get("open_positions") or [],
        # 화면이 한도 수치를 적으려면 «그때» 봇이 돌던 값이어야 한다.
        # 지금 저장된 설정을 읽어 적으면 그 사이 바뀐 값을 사실인 척 적게 된다.
        "config": {
            "quote_currency": detail.get("quote_currency"),
            "daily_loss_limit_usdt": detail.get("daily_loss_limit_usdt"),
            "daily_max_trades": detail.get("daily_max_trades"),
            "is_testnet": detail.get("is_testnet"),
        },
    }
    # 정지 사유를 아는 회차다 — 「돌던 중 내려갔다」로 덧말하지 않는다.
    extra.pop(_RUNNING_KEY, None)
    row.extra_settings = extra  # JSON 칸은 «재대입» 해야 변경으로 잡힌다
    db.commit()


def _record_halt_to_db(instance_id: int, reason: str, detail: Dict[str, Any]) -> None:
    """엔진 훅 — 봇이 스스로 멈추면 그 사유를 설정 행에 남긴다.

    ★행이 없으면 만들지 않는다★ 설정 행은 시작(`start_bot`)이 반드시 먼저 만든다.
    없다면 시작을 거치지 않은 경로이므로 조용히 넘어간다(FK 를 추측해 쓰지 않는다).
    """
    db = SessionLocal()
    try:
        row = db.query(SniperBotConfigModel).filter(
            SniperBotConfigModel.instance_id == instance_id
        ).first()
        if row is None:
            return
        _store_last_halt(db, row, reason, detail)
    except Exception:  # noqa: BLE001
        db.rollback()
        raise
    finally:
        db.close()


# ── 사람이 «직접» 끈 것도 기록한다 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ) ────────────────────
# 위 훅은 봇이 «스스로» 멈춘 것만 남긴다. 그래서 서버가 재시작되면 화면에서
# 「내가 껐다」와 「한 번도 안 켰다」가 똑같이 **아무 말 없음** 이었다.
# 특히 정지하면서 청산하지 못하고 남은 포지션은 정지 응답(502) 한 번으로만 알려
# 주고 그 뒤 사라졌다 — 실자금이 거래소에 열린 채로.
_USER_STOP_REASON = "user_stopped"


def _record_user_stop(
    db: Session, instance_id: int, bot: Any, open_positions: List[str],
    reason: str = _USER_STOP_REASON,
) -> None:
    """사람이 직접 정지시킨 사실을 설정 행에 남긴다.

    ★`reason` 을 받는 이유★ 계좌 [정지]/[일시정지] 와 함께 멈추는 갈래
    (`instance_manager.halt_sniper_for_instance`)도 이 함수를 쓴다. 기록의 «모양» 은
    한 벌이어야 하지만(화면이 한쪽만 읽는 것을 막는다) **사유는 갈래마다 다르다** —
    스나이퍼 화면에서 직접 끈 것과 계좌를 멈춰서 함께 꺼진 것을 같은 말로 적으면
    고객이 «내가 그 봇을 껐던가» 를 되짚을 수 없다.

    ★기록에 실패해도 정지는 정지다★ 여기서 예외를 밖으로 내면 「봇은 멈췄는데
    화면은 정지 실패」라는 거짓말이 된다(§178). 기록은 정지보다 우선할 일이 아니다.
    ★모르는 값은 지어내지 않는다★ 통계·설정을 읽지 못하면 그 칸을 비운 채 남긴다 —
    화면은 값이 있는 칸만 적는다.
    """
    try:
        row = db.query(SniperBotConfigModel).filter(
            SniperBotConfigModel.instance_id == instance_id
        ).first()
        if row is None:
            return
        stats = getattr(bot, "stats", None)
        cfg = getattr(bot, "config", None)
        _store_last_halt(db, row, reason, {
            "at": datetime.now(timezone.utc).isoformat(),
            "pnl_today": getattr(stats, "pnl_today", None),
            "trades_total": getattr(stats, "trades_total", None),
            "open_positions": list(open_positions),
            "quote_currency": getattr(cfg, "quote_currency", None),
            "daily_loss_limit_usdt": getattr(cfg, "daily_loss_limit_usdt", None),
            "daily_max_trades": getattr(cfg, "daily_max_trades", None),
            "is_testnet": (
                bool(cfg.is_testnet) if cfg is not None and hasattr(cfg, "is_testnet") else None
            ),
        })
    except Exception as exc:  # noqa: BLE001
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        logger.warning("[Sniper#%s] 사용자 정지 기록 실패: %s", instance_id, exc)


# 엔진에 훅을 꽂는다. 엔진은 여전히 DB 를 모른다.
_wild_sniper.halt_recorder = _record_halt_to_db


# ── 「이 시각까지는 살아 있었다」 (BACKLOG 조각 30 남은 조각 ⓐ-3) ──────────────
# `running_since.at` 은 «켜진 시각» 이지 «마지막으로 살아 있던 시각» 이 아니다.
# 봇이 사흘 전에 켜졌고 어제 서버가 내려갔다면, 화면은 「사흘 전부터 켜져
# 있었습니다 — 거래소에서 그 시각 뒤를 확인하세요」라고 말한다. 실제로 봐야 할
# 구간은 마지막 몇 분인데 고객은 사흘치를 훑는다.
#
# ★DB 부하★ 엔진은 스캐너 한 바퀴(`scan_interval_sec`, 기본 60초)마다 부른다.
# 주기를 더 짧게 잡은 봇이 있어도 여기서 **인스턴스당 최소 간격**으로 조인다 —
# 도는 봇 하나당 분당 UPDATE 1건을 넘지 않는다(칸 하나짜리 JSON 갱신).
# 새 표·새 칸을 만들지 않는다(이미 있는 `extra_settings` 안이다 — 운영 DB
# 마이그레이션 0건).
_ALIVE_MIN_INTERVAL_SEC = 30.0
_ALIVE_SEEN_KEY = "seen_at"
_alive_last_write: Dict[int, float] = {}


def _record_alive_to_db(instance_id: int, now: Optional[float] = None) -> bool:
    """엔진 훅 — 도는 봇이 「지금 살아 있다」를 가동 표식에 덧쓴다.

    돌려주는 값은 «실제로 썼는가» 다(테스트가 조임을 확인한다).

    ★가동 표식이 없으면 만들지 않는다★ 표식을 지우는 자리는 정지 기록
    (`_store_last_halt`)이다. 여기서 없는 표식을 새로 만들면 이미 「멈췄다」고
    적어 둔 봇을 «돌던 중 내려갔다» 로 되살리게 된다 — 사유를 덮는 거짓말이다(§178).
    ★남의 프로세스 표식은 건드리지 않는다★ 토큰이 이 프로세스가 아니면 그것은
    지난 서버가 남긴 «내려간 흔적» 이다. 지금 서버의 시각을 거기에 적으면
    「그때까지 살아 있었다」가 통째로 틀린 값이 된다.
    """
    stamp = time.monotonic() if now is None else now
    prev = _alive_last_write.get(instance_id)
    if prev is not None and stamp - prev < _ALIVE_MIN_INTERVAL_SEC:
        return False
    db = SessionLocal()
    try:
        row = db.query(SniperBotConfigModel).filter(
            SniperBotConfigModel.instance_id == instance_id
        ).first()
        if row is None:
            return False
        extra = getattr(row, "extra_settings", None)
        extra = dict(extra) if isinstance(extra, dict) else {}
        mark = extra.get(_RUNNING_KEY)
        if not isinstance(mark, dict) or mark.get("process") != _PROCESS_TOKEN:
            return False
        mark = dict(mark)
        mark[_ALIVE_SEEN_KEY] = datetime.now(timezone.utc).isoformat()
        extra[_RUNNING_KEY] = mark
        row.extra_settings = extra  # JSON 칸은 «재대입» 해야 변경으로 잡힌다
        db.commit()
        _alive_last_write[instance_id] = stamp
        return True
    except Exception as exc:  # noqa: BLE001
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        # ★기록 실패로 매매를 멈추지 않는다★ 엔진 쪽도 삼키지만 여기서도 삼킨다.
        logger.warning("[Sniper#%s] 생존 표식 기록 실패: %s", instance_id, exc)
        return False
    finally:
        db.close()


_wild_sniper.alive_recorder = _record_alive_to_db


def _mark_running(db: Session, row: SniperBotConfigModel) -> None:
    """봇이 실제로 떴다 — 「이 프로세스가 띄웠다」를 남기고 지난 정지 사유는 지운다.

    ★남기기에 실패해도 시작은 성공이다★ 이 시점에 봇은 이미 떠 있다(`is_running`
    확인 뒤에만 부른다). 여기서 예외를 밖으로 내면 «봇은 도는데 화면은 시작 실패»
    라는 거짓말이 된다(§178).
    """
    try:
        extra = getattr(row, "extra_settings", None)
        extra = dict(extra) if isinstance(extra, dict) else {}
        extra.pop(_LAST_HALT_KEY, None)  # 다시 떴으면 지난 사유는 «지금» 상태가 아니다
        extra[_RUNNING_KEY] = {
            "at": datetime.now(timezone.utc).isoformat(),
            "process": _PROCESS_TOKEN,
        }
        row.extra_settings = extra
        db.commit()
        # 지난 가동의 조임 기록은 «지금» 것이 아니다. 남겨 두면 방금 뜬 봇의
        # 첫 생존 표식이 최대 한 주기 밀린다(그만큼 고객이 훑을 구간이 넓어진다).
        _alive_last_write.pop(getattr(row, "instance_id", None), None)
    except Exception as exc:  # noqa: BLE001
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        logger.warning("[Sniper#%s] 가동 표식 기록 실패: %s", getattr(row, "instance_id", "?"), exc)


def _read_lost_run(extra: Dict[str, Any]) -> Optional[dict]:
    """정지 기록은 없는데 「가동 중」 표식만 남은 경우 — 돌던 중에 서버가 내려갔다.

    ★같은 프로세스면 아무 말도 하지 않는다★ 표식을 남긴 프로세스가 지금 이 프로세스면
    서버는 재시작되지 않았다. 봇이 레지스트리에서 사라진 다른 사정을 재시작이라고
    부르면 지어내는 것이다(§178).
    ★언제 내려갔는지는 모른다★ `at` 을 채우지 않는다 — 화면은 시각을 적지 않는다.
    """
    mark = extra.get(_RUNNING_KEY)
    if not isinstance(mark, dict):
        return None
    token = mark.get("process")
    if not isinstance(token, str) or not token.strip():
        return None  # 누가 띄웠는지 모르면 «바뀌었다» 고도 말하지 않는다
    if token == _PROCESS_TOKEN:
        return None
    started = mark.get("at")
    # ★「마지막으로 살아 있던 시각」은 「멈춘 시각」이 아니다★ 그 뒤 언제 내려갔는지는
    # 여전히 모르므로 `at` 은 그대로 null 이다. 아는 것은 «적어도 이때까지는
    # 돌고 있었다» 하나뿐이라, 화면이 섞어 적지 않도록 칸을 따로 낸다.
    seen = mark.get(_ALIVE_SEEN_KEY)
    return {
        "halted_reason": _SERVER_RESTART_REASON,
        "at": None,
        "started_at": started if isinstance(started, str) and started.strip() else None,
        "last_seen_at": seen if isinstance(seen, str) and seen.strip() else None,
        # 내려가는 순간의 집계·설정은 프로세스와 함께 사라졌다 — 지어내지 않는다.
        "pnl_today": None,
        "trades_total": None,
        # 0건과 «미상» 을 섞지 않는다. 남아 있던 포지션은 알 길이 없다.
        "open_positions": None,
        "config": None,
    }


def _read_last_halt(row: Optional[SniperBotConfigModel]) -> Optional[dict]:
    """설정 행에 남은 지난 정지 사유. 없으면 `None` — 화면은 아무 말도 하지 않는다."""
    if row is None:
        return None
    extra = row.extra_settings or {}
    if not isinstance(extra, dict):
        return None
    rec = extra.get(_LAST_HALT_KEY)
    if isinstance(rec, dict):
        reason = rec.get("halted_reason")
        # 사유가 문자열이면 그것이 이긴다 — 정지 자리에서 실제로 남긴 기록이다.
        if isinstance(reason, str) and reason.strip():
            return rec
    # 사유가 아예 없거나 «무엇이 있었다»고도 말할 수 없는 모양이면,
    # 돌던 중에 서버가 내려간 것인지만 따로 본다(§178 — 여기서도 지어내지 않는다).
    return _read_lost_run(extra)


# ── 엔드포인트 ─────────────────────────────────────────────────────────────

@router.get("/{instance_id}/config", summary="WILD_SNIPER 설정 조회")
def get_config(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_ownership(db, instance_id, current_user)
    row = db.query(SniperBotConfigModel).filter(
        SniperBotConfigModel.instance_id == instance_id
    ).first()
    if not row:
        # 기본값 반환 (DB 저장 X)
        default = SniperConfig()
        return {
            "instance_id": instance_id,
            "exists": False,
            **{k: v for k, v in default.__dict__.items() if k not in ("api_key", "api_secret")},
        }
    return {"exists": True, **_row_dict(row)}


@router.put("/{instance_id}/config", summary="WILD_SNIPER 설정 저장 (upsert)")
def put_config(
    instance_id: int,
    body: SniperConfigBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_ownership(db, instance_id, current_user)
    row = db.query(SniperBotConfigModel).filter(
        SniperBotConfigModel.instance_id == instance_id
    ).first()
    if not row:
        row = SniperBotConfigModel(instance_id=instance_id)
        db.add(row)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return _row_dict(row)


@router.post("/{instance_id}/start", summary="WILD_SNIPER 봇 시작")
async def start_bot(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = _check_ownership(db, instance_id, current_user)
    if not inst.api_key_enc or not inst.api_secret_enc:
        raise HTTPException(400, "거래소 API 키가 등록되지 않았습니다. 인스턴스 설정에서 먼저 등록하세요.")
    row = db.query(SniperBotConfigModel).filter(
        SniperBotConfigModel.instance_id == instance_id
    ).first()
    if not row:
        # 기본 설정으로 자동 생성
        row = SniperBotConfigModel(instance_id=instance_id)
        db.add(row)
        db.commit()
        db.refresh(row)

    config = _model_to_config(row, inst)
    try:
        bot = await sniper_registry.start(instance_id, config)
    except ImportError:
        raise HTTPException(500, "ccxt 라이브러리가 설치되지 않았습니다. pip install ccxt 필요.")

    # ★못 뜬 봇을 성공으로 말하지 않는다(§178)★
    # `WildSniperBot.start()` 는 거래소 연결 실패(API 키 만료·권한 부족·ccxt 미설치·
    # 네트워크)를 밖으로 던지지 않고 `_halted_reason = "start_error: …"` 로 삼킨 뒤
    # `_running = False` 로 끝난다. 그래서 여기서 `bot.is_running` 을 보지 않으면
    # 라우트가 200 `{"ok": true}` 를 내고, 화면은 그것만 보고 「WILD_SNIPER 가동」을
    # 띄운다 — 봇은 한 종목도 스캔하지 않는데 고객은 돌고 있다고 믿는다.
    # 사유는 지어내지 않고 봇이 남긴 것을 그대로 붙인다.
    if not bot.is_running:
        # ★누른 그 자리의 말도 화면·푸시와 같게 한다★ `start_error:` 갈래는
        #   `start_fail_detail` 이 한국어 두 문장 + 「봇이 남긴 원문: …」으로 옮긴다
        #   (거래소가 준 `-2015` 같은 코드는 감추지 않는다). 옮길 수 없는 사유는
        #   `None` 이 오므로 **종전 문장 그대로** 나간다 — 지어내지 않는다(§178).
        raise HTTPException(
            502,
            start_fail_detail(bot.halted_reason)
            or (
                "WILD_SNIPER 를 시작하지 못했습니다 — "
                + (bot.halted_reason or "거래소 연결에 실패했습니다. API 키와 네트워크를 확인하세요.")
            ),
        )
    # 다시 떴으면 지난 정지 사유는 «지금» 상태가 아니다 — 화면에 겹쳐 놓지 않는다.
    # 함께 「이 프로세스가 띄웠다」를 남긴다 — 돌던 중에 서버가 내려가면 그것만이 단서다.
    _mark_running(db, row)
    return {"ok": True, "instance_id": instance_id, "snapshot": bot.snapshot()}


@router.post("/{instance_id}/stop", summary="WILD_SNIPER 봇 정지")
async def stop_bot(
    instance_id: int,
    liquidate: bool = Query(True, description="보유 포지션 시장가 청산 여부"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_ownership(db, instance_id, current_user)

    # ★정지·청산을 해내지 못했으면 성공으로 말하지 않는다(§178)★ 시작 쪽과 같은 병이다.
    # 실측(고치기 전):
    #  · 레지스트리에 봇이 없으면 `registry.stop()` 이 `False` 를 주는데 라우트는 그걸
    #    200 `{"ok": false}` 로 냈다. 화면 둘 다 `ok` 를 안 보므로 「WILD_SNIPER 정지」
    #    토스트가 떴다(PC `WildSniperPanel.tsx:129` · 폰 `sniper.tsx:98`).
    #  · 더 나쁜 것 — `_close_position()` 은 거래소 시장가 매도 실패를 `except` 로 삼키고
    #    포지션을 `self.positions` 에 **되돌려 놓은 뒤 조용히 리턴**한다
    #    (`wild_sniper.py:516-527`). 그래서 `_liquidate_all()` 은 예외를 던지지 않고,
    #    라우트는 청산이 한 건도 안 됐어도 `{"ok": true, "liquidated": true}` 를 냈다.
    #    고객은 "보유 포지션을 시장가로 청산하고 봇을 정지합니다" 확인창을 누른 뒤
    #    포지션이 거래소에 그대로 열려 있는 것을 모른 채 자리를 뜬다(실자금).
    #  · 자기정지(halted)한 봇은 레지스트리에 남고 `bot.stop()` 은
    #    `if not self._running: return` 으로 아무것도 안 한다 — 포지션을 들고 있어도 그렇다.
    # 여기서는 **봇 자신에게 결과를 되묻고**(`bot.positions`) 사실만 낸다.
    # ★청산 로직·실주문 경로는 한 글자도 안 건드린다★ 엔진은 0줄 변경이다.
    bot = sniper_registry.get(instance_id)
    if bot is None:
        raise HTTPException(
            404,
            "정지할 WILD_SNIPER 봇이 없습니다 — 시작한 적이 없거나 서버가 재시작된 뒤입니다. "
            "이전에 열린 포지션이 있다면 거래소에서 직접 확인하세요.",
        )

    was_running = bot.is_running
    await sniper_registry.stop(instance_id, liquidate=liquidate)

    # 정지 뒤에도 남아 있는 포지션 = 청산하지 못한 것(위 `except` 갈래 · halted 갈래).
    remaining = sorted(bot.positions.keys())

    # ★이미 멈춰 있던 봇의 기록은 덮지 않는다★ 그때 남아 있는 사유는 봇이 스스로
    # 멈춘 진짜 사유다(daily_loss_limit 등). 사람이 끈 것으로 덮으면 거짓말이 된다.
    # ★502 로 나가기 전에 남긴다★ 청산하지 못한 포지션이야말로 잃으면 안 되는 기록이다.
    if was_running:
        _record_user_stop(db, instance_id, bot, remaining)

    # ★계좌 카드의 「봇이 안 멈췄다」 경고를 여기서 거둔다★ (2026-09-09)
    #   계좌 [정지] 로 봇을 못 멈춘 회는 인스턴스에 표시가 남는다
    #   (`instance_manager._mark_sniper_stop_failure`). 그 경고가 시키는 대로 고객이
    #   이 화면에서 봇을 세웠는데도 카드가 계속 같은 말을 하면, 다음부터 그 경고를
    #   믿지 않게 된다. ★짐작으로 지우지 않는다★ 봇에게 되물어 실제로 멈춘 회만.
    #   ★경고를 거두다 정지를 망치지 않는다★ 여기서 예외가 밖으로 나가면 「봇은
    #   멈췄는데 화면은 정지 실패」라는 거짓말이 된다(§178) — `_record_user_stop` 과
    #   같은 규칙이다. 못 거두면 경고가 한 회 더 남을 뿐이고, 그쪽이 덜 위험하다.
    if not bot.is_running:
        try:
            inst_row = db.query(TradingInstance).filter(
                TradingInstance.id == instance_id
            ).first()
            if inst_row is not None and clear_sniper_stop_failure(inst_row):
                db.commit()
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "[Sniper] #%s 계좌 경고 해제 실패(정지는 정상): %s", instance_id, exc,
            )

    if liquidate and remaining:
        raise HTTPException(
            502,
            "봇은 정지했지만 보유 포지션 "
            + f"{len(remaining)}건을 청산하지 못했습니다 ({', '.join(remaining)}) — "
            + "거래소에서 직접 청산하세요."
            + (f" 봇이 남긴 사유: {bot.halted_reason}" if bot.halted_reason else ""),
        )

    return {
        "ok": True,
        "instance_id": instance_id,
        # ★요청값을 되돌려 주지 않는다★ 실제로 청산이 일어났는지를 낸다.
        "liquidated": bool(liquidate and was_running),
        "already_stopped": not was_running,
        "open_positions": remaining,
    }


@router.get("/{instance_id}/status", summary="WILD_SNIPER 실시간 상태")
def status_bot(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_ownership(db, instance_id, current_user)
    bot = sniper_registry.get(instance_id)
    if not bot:
        # ★사유를 잃지 않는다★ 레지스트리는 메모리라 서버가 재시작되면 비어 있다.
        # 그때 봇이 «스스로» 멈춰 있었다면 그 사유가 설정 행에 남아 있다.
        row = db.query(SniperBotConfigModel).filter(
            SniperBotConfigModel.instance_id == instance_id
        ).first()
        return {
            "running": False,
            "instance_id": instance_id,
            "snapshot": None,
            "last_halt": _read_last_halt(row),
        }

    # ★반쪽으로 뜬 봇을 「가동 중」이라 말하지 않는다(§178)★
    # `start()` 가 데몬 task 를 만들기 전에 끊기면(요청 취소·종료 신호) `_running`
    # 만 True 로 남는다 — 한 종목도 스캔하지 않고 주문도 안 나가는데 이 응답은
    # `running: true` 를 줬다. 화면은 그것만 보고 [시작] 을 감추고 [정지] 만 띄운다
    # (PC `WildSniperPanel.tsx:347` · 폰 `sniper.tsx`). 고객은 봇이 도는 줄 알고
    # 기다리고, 다시 켤 수단도 화면에서 사라진다.
    # 여기서 그 표시를 내리고(`mark_start_aborted` 는 데몬이 하나라도 있으면
    # 거절한다 — 도는 봇을 멈췄다고 적는 데는 쓸 수 없다) 사유를 그대로 낸다.
    _abort_mark = getattr(bot, "mark_start_aborted", None)
    if callable(_abort_mark) and _abort_mark(_START_ABORTED_REASON):
        return {
            "running": False,
            "instance_id": instance_id,
            # ★스냅샷을 지어내지 않는다★ 이 봇은 뜨지도 못해 집계·포지션·추적
            # 종목이 하나도 없다. 「봇이 없을 때」와 같은 모양으로 사유만 낸다.
            "snapshot": None,
            "last_halt": {
                "halted_reason": _START_ABORTED_REASON,
                "at": datetime.now(timezone.utc).isoformat(),
            },
        }
    return {"running": bot.is_running, "instance_id": instance_id, "snapshot": bot.snapshot()}


@router.get("/{instance_id}/trades", summary="WILD_SNIPER 거래 히스토리")
def list_trades(
    instance_id: int,
    limit: int = Query(100, le=500),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_ownership(db, instance_id, current_user)
    rows = (
        db.query(SniperBotTrade)
        .filter(SniperBotTrade.instance_id == instance_id)
        .order_by(SniperBotTrade.exit_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    total = db.query(SniperBotTrade).filter(SniperBotTrade.instance_id == instance_id).count()
    win_count = db.query(SniperBotTrade).filter(
        SniperBotTrade.instance_id == instance_id,
        SniperBotTrade.is_win.is_(True),
    ).count()
    # ★재시작을 넘어 남는 «누적 실현손익»★ 봇의 `stats.pnl_total` 은 프로세스
    # 메모리라 서버가 재시작되면 0 으로 돌아간다(`wild_sniper.py:551`). 화면이
    # 그 0 을 「누적 PnL」이라 적으면 실자금 손익을 본전이라 말하는 것이다.
    # 청산 거래는 이 표에 전부 적혀 있으므로(`_persist_trade`) 여기서 더해 준다.
    # ★paged `rows` 가 아니라 전 건을 더한다★ `limit` 만큼만 더하면 「누적」이 아니다.
    pnl_values = [
        r[0] for r in db.query(SniperBotTrade.pnl_usdt).filter(
            SniperBotTrade.instance_id == instance_id
        ).all()
    ]
    # ★빈 장부를 「전체 청산분 +0.00」이라고 말하지 않는다(2026-09-19 소스로 셌다)★
    #   이 표에 행을 적는 곳은 `wild_sniper._persist_trade` 한 곳뿐인데 그 함수까지
    #   닿는 길이 없다(`self.positions` 에 새 포지션을 담는 곳이 0곳 — v9 LEGAL 에서
    #   봇은 주문을 내지 않고 신호만 알린다). 즉 0건은 «청산이 없었다» 가 아니라
    #   «이 제품이 봇 청산을 적지 않는다» 는 뜻이다. 규칙은 `ledger_pnl_total` 한 곳.
    pnl_total, pnl_total_measured = ledger_pnl_total(pnl_values, total)
    return {
        "total": total,
        "win_count": win_count,
        "loss_count": total - win_count,
        "win_rate": round((win_count / total * 100) if total > 0 else 0, 2),
        # ★못 잰 회차는 숫자를 지어내지 않는다(§178)★ `null` 이면 화면은 이 칸을
        # 그리지 않고 종전대로 봇 스냅샷의 값을 쓴다.
        "pnl_total": pnl_total,
        "pnl_total_measured": pnl_total_measured,
        "trades": [
            {
                "id": t.id,
                "symbol": t.symbol,
                "entry_price": t.entry_price,
                "exit_price": t.exit_price,
                "qty": t.qty,
                "entry_at": t.entry_at.isoformat() if t.entry_at else None,
                "exit_at": t.exit_at.isoformat() if t.exit_at else None,
                "pnl_usdt": t.pnl_usdt,
                "pnl_pct": t.pnl_pct,
                "exit_reason": t.exit_reason,
                "is_win": t.is_win,
            }
            for t in rows
        ],
    }


def _owner_index(db: Session, instance_ids: List[int]) -> Optional[Dict[int, dict]]:
    """instance_id → 소유자·계좌 상태 색인.

    ★조회가 실패하면 «모름» 을 돌려준다(§178)★ 빈 색인({})을 주면 「인스턴스가
    없다」는 사실을 말하는 셈이라, 조회 실패와 구별되도록 None 을 준다.
    """
    ids = [i for i in instance_ids if isinstance(i, int)]
    if not ids:
        return {}
    try:
        rows = (
            db.query(
                TradingInstance.id,
                TradingInstance.name,
                TradingInstance.status,
                TradingInstance.user_id,
                User.username,
                User.is_active,
            )
            .outerjoin(User, User.id == TradingInstance.user_id)
            .filter(TradingInstance.id.in_(ids))
            .all()
        )
    except Exception:
        logger.exception("[sniper] /active 소유자 조회 실패 — 모름으로 남긴다")
        return None
    return {
        r[0]: {
            "instance_name": r[1],
            "instance_status": r[2],
            "user_id": r[3],
            "username": r[4],
            "user_is_active": r[5],
        }
        for r in rows
    }


@router.get("/active", summary="가동 중인 모든 봇 (어드민)")
def list_active(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """도는 봇 전부 + **누구의 어떤 계좌인가**.

    계좌를 [정지] 로 내려둔 채 봇만 도는 회가 실제로 만들어진다 — 그때 고객
    화면은 '중지' 인데 거래소에서는 주문이 나간다. 어드민이 그 어긋남을 이
    화면에서 볼 수 있어야 끄러 갈 수 있다.
    """
    bots = sniper_registry.list_active()
    index = _owner_index(db, [b.get("instance_id") for b in bots])
    annotated = annotate_bots(bots, index)
    return {
        "bots": annotated,
        "owner_lookup_ok": index is not None,
        "inactive_instance_bots": count_inactive_instance_bots(annotated),
    }
