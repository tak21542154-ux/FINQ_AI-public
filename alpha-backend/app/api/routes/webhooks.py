"""D2 오픈 트리거 웹훅 REST API — 외부 시그널로 '사전 등록·동의된' 전략 설정 실행.

★ 적법성(절대 원칙 — 한국 시스템트레이딩):
  1. 웹훅 본문에서 주문 파라미터를 절대 받지 않는다 — 종목/수량/가격/방향 전부
     회원이 사전에 등록한 strategy_config 에서만. 웹훅은 '방아쇠'(토큰+선택 passphrase)일 뿐.
  2. 실행 = 기존 ScheduledStrategy 등록 경로(register_scheduled_strategy) 재사용 —
     '사용자가 사전에 명시적으로 동의한 조건의 자동 실행'(합법) 프레임 그대로.
     신규 주문 경로 발명 ✗.

★ 안전장치:
  - 레이트리밋: 웹훅당 최소 발화 간격 60초(초과 시 429 정직 거절)
  - 동시 활성 전략 상한: 웹훅당 3개(초과 시 409 정직 거절)
  - url_token: secrets.token_urlsafe(32) — 생성 시 1회만 전체 노출, 이후 앞 6자+*** 마스킹
  - passphrase: 평문 보관(트레이딩뷰 평문 전송) + 상수시간 비교. 응답·로그 출력 ✗
  - fire 응답에 계좌·자산 정보 노출 ✗ — {fired, strategy_id} 만

엔드포인트:
  POST   /api/webhooks                    — 등록 (인증, 본인 인스턴스 검증)
  GET    /api/webhooks                    — 내 웹훅 목록 (토큰 마스킹)
  PATCH  /api/webhooks/{id}               — is_active 토글
  DELETE /api/webhooks/{id}               — 삭제
  POST   /api/webhook/fire/{url_token}    — 발화 (★무인증 — 외부 시그널 호출)
"""
from __future__ import annotations

import hmac
import os
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.models.webhook_trigger import WebhookTrigger  # ★ Base.metadata 등록 체인 (create_all 전 import 보장)
from app.api.routes.marketplace import STRATEGY_SETTING_FIELDS
from app.services.asset_class_label import asset_class_label
from app.api.routes.scheduled_strategy import (
    LEGAL_CONSENT_TEXT,
    ScheduledStrategyCreate,
    register_scheduled_strategy,
    # ★발화 때 터질 사이즈를 **등록 때** 같은 문장으로 알린다★ 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊁.
    scheduled_shares_below_one_reason,
    scheduled_amount_zero_qty_reason,
    scheduled_immediate_tp_exit_reason,
    scheduled_inverted_trailing_reason,
    scheduled_close_time_ignored_reason,
    scheduled_indicator_no_candles_reason,
)

router = APIRouter(prefix="/api/webhooks", tags=["오픈 트리거 웹훅"])
fire_router = APIRouter(prefix="/api/webhook", tags=["오픈 트리거 웹훅 (외부 발화)"])

# ── 안전장치 상수 (.env 로 조정 가능) ─────────────────────────────────────────
MIN_FIRE_INTERVAL_SEC = int(os.getenv("WEBHOOK_MIN_FIRE_INTERVAL_SEC", "60"))
MAX_ACTIVE_STRATEGIES_PER_WEBHOOK = int(os.getenv("WEBHOOK_MAX_ACTIVE_STRATEGIES", "3"))

# 발화로 생성된 전략 식별 마커 — note 에 영속(동시 활성 상한 집계 기준).
# 엔진의 [paused_from=...] 마커 선례와 동일한 방식. resume 의 마커 정리 정규식과 충돌 ✗.
def _webhook_marker(webhook_id: int) -> str:
    return f"[webhook#{webhook_id}]"


def _active_strategy_counts(
    db: Session, user_id: int, webhook_ids: list[int]
) -> Dict[int, int]:
    """웹훅별 «아직 살아있는» 발화 전략 수 — 발화 경로의 상한 집계와 **같은 기준**.

    발화(`fire_webhook`)는 이 수가 `MAX_ACTIVE_STRATEGIES_PER_WEBHOOK` 이상이면
    409 로 거절한다. 그 판정과 글자가 갈리지 않도록 상태 집합(`ACTIVE_STRATEGY_STATUSES`)
    과 마커(`_webhook_marker`)를 그대로 쓴다.

    조회는 1회다(웹훅 수만큼 쿼리를 날리지 않는다) — note 를 받아 와 마커로 센다.
    마커는 닫는 대괄호를 포함하므로 `[webhook#1]` 이 `[webhook#11]` 에 걸리지 않는다.
    """
    if not webhook_ids:
        return {}
    rows = (
        db.query(ScheduledStrategy.note)
        .filter(
            ScheduledStrategy.user_id == user_id,
            ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES),
        )
        .all()
    )
    markers = {wid: _webhook_marker(wid) for wid in webhook_ids}
    counts = {wid: 0 for wid in webhook_ids}
    for (note,) in rows:
        if not note:
            continue
        for wid, marker in markers.items():
            if marker in note:
                counts[wid] += 1
    return counts


def _mask_token(token: str) -> str:
    """url_token 마스킹 — 앞 6자 + '***'. 전체 토큰은 생성 응답에서 1회만 노출."""
    return f"{(token or '')[:6]}***"


# ── 스키마 ────────────────────────────────────────────────────────────────────

class WebhookCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    instance_id: int
    # 화이트리스트(STRATEGY_SETTING_FIELDS) 필드만 허용 — 그 외 키는 422 정직 거절
    strategy_config: Dict[str, Any]
    passphrase: Optional[str] = Field(default=None, min_length=4, max_length=200)


class WebhookPatch(BaseModel):
    """토글 + ★passphrase 재설정★.

    ★왜 passphrase 가 여기 붙었나★ 생성 때 받은 값을 어떤 응답에도 담지 않으므로
    (`_to_dict` — `has_passphrase` 불리언만), 잃어버린 회원이 되찾을 길이 **0개**였다.
    유일한 길은 삭제·재등록이고 그러면 `url_token` 이 새로 발급돼 트레이딩뷰 얼럿을
    전부 다시 고쳐야 한다. ★URL 을 그대로 둔 채★ 방아쇠의 비밀만 다시 정하거나
    없앨 수 있게 한다(없애면 토큰만으로 발화 — 생성 시 미설정과 같은 상태).

    세 칸 모두 선택이고 **보낸 칸만** 바뀐다 — 종전 호출 `{"is_active": …}` 의
    동작은 한 글자도 달라지지 않는다. 길이 제한은 `WebhookCreate` 와 같은 4~200 이다.
    """
    is_active: Optional[bool] = None
    passphrase: Optional[str] = Field(default=None, min_length=4, max_length=200)
    clear_passphrase: bool = False


class WebhookFireBody(BaseModel):
    """발화 본문 — passphrase 만 읽는다.

    ★그 외 어떤 필드(symbol/qty/price/side/entry_* 등)가 와도 전부 무시된다 —
    주문 파라미터는 본문에서 받지 않는다(사전 등록 설정만 실행). pydantic 기본
    extra='ignore' 로 스키마 밖 키는 파싱 단계에서 소거된다.
    """
    passphrase: Optional[str] = None


def _to_dict(
    w: WebhookTrigger,
    *,
    full_token: bool = False,
    active_count: Optional[int] = None,
) -> dict:
    """응답 직렬화 — passphrase 는 어떤 응답에도 절대 포함하지 않는다.

    ★`active_strategy_count` 는 세지 못한 회에 `None` 이다(§178 — 0 으로 단정하지
    않는다). 소유자 인증 경로(목록·생성·토글)에서만 싣고, 무인증 발화 응답에는
    `_to_dict` 자체를 쓰지 않으므로 외부로 새지 않는다.
    """
    return {
        "id": w.id,
        "name": w.name,
        "instance_id": w.instance_id,
        "url_token": w.url_token if full_token else _mask_token(w.url_token),
        "strategy_config": w.strategy_config or {},
        "has_passphrase": bool(w.passphrase),
        "is_active": bool(w.is_active),
        "fire_count": w.fire_count or 0,
        "last_fired_at": w.last_fired_at.isoformat() if w.last_fired_at else None,
        "created_at": w.created_at.isoformat() if w.created_at else None,
        # ★상한에 닿은 웹훅은 발화가 409 로 거절되는데 `fire_count` 가 늘지 않아
        #   목록만 보면 멀쩡해 보였다 — 그 사실을 읽을 수 있게 둘을 함께 싣는다.
        "active_strategy_count": active_count,
        "max_active_strategies": MAX_ACTIVE_STRATEGIES_PER_WEBHOOK,
        # ★같은 고지문이 말하는 두 제한 중 나머지 한쪽★ 429 로 거절되는 간격도
        #   `.env` 로 바뀌는 값이라 화면이 숫자를 짓지 않게 서버가 센 것만 싣는다.
        "min_fire_interval_sec": MIN_FIRE_INTERVAL_SEC,
    }


def _validate_config(config: Dict[str, Any], instance_id: int) -> ScheduledStrategyCreate:
    """저장 설정 검증 — 화이트리스트 밖 키 422 + ScheduledStrategyCreate 스키마 검증.

    consent 필드는 웹훅 흐름에선 '웹훅 사전 등록' 자체가 명시적 사전 동의이므로
    스키마 통과용 placeholder 로 채운다(실제 동의 스냅샷은 발화 시 consent_text 로 영속).
    """
    unknown = sorted(set(config.keys()) - set(STRATEGY_SETTING_FIELDS))
    if unknown:
        raise HTTPException(
            422,
            f"strategy_config 에 허용되지 않는 필드가 있습니다: {', '.join(unknown)} — "
            f"허용 필드(화이트리스트): {', '.join(STRATEGY_SETTING_FIELDS)}",
        )
    try:
        return ScheduledStrategyCreate(
            instance_id=instance_id,
            consent_accepted=True,
            consent_signature="웹훅 사전 등록 동의",
            **config,
        )
    except ValidationError as e:
        errs = "; ".join(
            f"{'.'.join(str(l) for l in err['loc'])}: {err['msg']}" for err in e.errors()[:5]
        )
        raise HTTPException(422, f"strategy_config 검증 실패 — {errs}")


def _check_config_semantics(parsed: ScheduledStrategyCreate) -> None:
    """등록 시점 정직 검증 — 발화 시 실패할 설정(사이즈/진입가)을 미리 422 로 알린다.

    (register_scheduled_strategy 와 동일 조건 — 발화 시에도 재검증된다.)
    """
    if parsed.entry_size_value <= 0:
        raise HTTPException(422, "strategy_config 검증 실패 — 진입 사이즈는 0보다 커야 합니다.")
    # ★0 보다 커도 발화 때 0주가 되는 값★ 주식류·국내 파생의 ‹수량› 1 미만.
    #   등록 때 안 막으면 웹훅은 「등록 완료」 를 받고, 외부 신호가 와도 주문 0건으로
    #   지나간다 — 그 까닭을 들을 자리가 발화 뒤까지 0곳이다.
    #   분할매수를 켠 설정은 엔진이 사이즈를 그 횟수로 ★나눈다★ — 나눈 몫이 1 미만이면
    #   발화해도 모든 조각이 0 이다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊆).
    shares_reason = scheduled_shares_below_one_reason(
        parsed.asset_class, parsed.entry_size_type, parsed.entry_size_value,
        getattr(parsed, "split_buy_count", 1))
    if shares_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {shares_reason}")
    # ★‹가격이상› + 금액 사이즈★ 체결가가 진입 가격 이상이라 사이즈(÷분할횟수)가
    #   그 가격보다 작으면 `int(qty)` 가 0 으로 내린다 — 외부 신호가 와도 주문 0건이다.
    amount_reason = scheduled_amount_zero_qty_reason(
        parsed.asset_class, parsed.entry_size_type, parsed.entry_size_value,
        parsed.entry_condition_type, parsed.entry_value,
        getattr(parsed, "split_buy_count", 1))
    if amount_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {amount_reason}")
    # ★여기만 «주문 0건» 이 아니라 «주문 2건» 이다★ 목표 수익률이 음수면 발화해서
    #   산 뒤 첫 점검에 그대로 전량 청산된다 — 고객 돈으로 수수료만 나가는 왕복이고
    #   `recursive` 를 켠 설정은 만료까지 되풀이한다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊎).
    tp_reason = scheduled_immediate_tp_exit_reason(
        parsed.take_profit_pct, getattr(parsed, "auto_hold_enabled", False))
    if tp_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {tp_reason}")
    # ★같은 꼴이 트레일링 거리에도 있었다★ 음수면 `trail_floor` 가 고점보다 위라
    #   `current_price <= trail_floor` 가 항상 참이다 — 발화해서 산 뒤 발동에 닿는
    #   첫 점검에 남은 전량이 나가고, 거리는 한 번도 읽히지 않는 것과 같다.
    trail_reason = scheduled_inverted_trailing_reason(
        parsed.trailing_arm_pct, parsed.trailing_distance_pct,
        getattr(parsed, "auto_hold_enabled", False))
    if trail_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {trail_reason}")
    # ★여기만 «설정이 통째로 무동작» 이다★ 엔진의 종가매수·종가매도 두 갈래는
    #   `asset_class == "stock"` 일 때만 탄다(`engine:4332`·`:4631`) — 그 밖의
    #   자산군으로 웹훅을 걸면 「마감에 전량 청산」·「마감에 산다」 가 한 번도
    #   평가되지 않는다. ★그 사실을 들을 자리가 끝까지 0곳이다★ 목록의 ⚠ 고지는
    #   전략 행이 생긴 뒤에만 읽히는데 웹훅은 발화할 때까지 그 행이 없다 — 받는 것은
    #   「등록 완료」 하나다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊓).
    #   ★사유문의 자산군 이름은 이 파일이 짓지 않는다★ `_ac_label` 한 벌이 짓는다
    #   (이 라우트는 제 한글 사본을 갖지 않는다 — `test_webhook_asset_class_id_leak`).
    close_reason = scheduled_close_time_ignored_reason(
        parsed.asset_class, parsed.sell_at_close,
        getattr(parsed, "buy_at_close", False))
    if close_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {close_reason}")
    # ★같은 꼴이 ‹진입 조건› 에도 있었다★ 지표 넷(RSI·MACD·이동평균·볼린저)은
    #   엔진이 과거 종가로 판정하는데 `kr_futures`·`kr_options` 는 그 종가를 받아올
    #   길이 0개다(`PREVIEW_CHART_MARKET` 에 없다)
    #   — 발화해도 `_entry_met` 가 「지표 판정 보류」 만 남기고 영원히 False 라
    #   주문이 0건이고, 그 까닭을 들을 자리가 만료까지 0곳이다
    #   (조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊕). 자산군 이름은 `_ac_label` 한 벌이 짓는다.
    indicator_reason = scheduled_indicator_no_candles_reason(
        parsed.asset_class, parsed.entry_condition_type)
    if indicator_reason:
        raise HTTPException(422, f"strategy_config 검증 실패 — {indicator_reason}")
    if parsed.entry_condition_type != "market" and parsed.entry_value <= 0:
        raise HTTPException(422, "strategy_config 검증 실패 — 진입 가격(entry_value)이 필요합니다.")


# ── 인증 엔드포인트 (등록/목록/토글/삭제) ─────────────────────────────────────

@router.post("", summary="웹훅 등록 (사전 동의 전략 설정 + 토큰 발급)")
def create_webhook(
    body: WebhookCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략 설정을 사전 등록하고 발화용 url_token 을 발급.

    - instance_id 본인 소유 검증 (404)
    - strategy_config 는 화이트리스트 필드만 + 스키마/자산군 정합 검증
    - url_token 은 이 응답에서 1회만 전체 노출된다 (이후 마스킹)
    """
    inst = db.query(TradingInstance).filter(
        TradingInstance.id == body.instance_id,
        TradingInstance.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    parsed = _validate_config(body.strategy_config, body.instance_id)
    _check_config_semantics(parsed)

    # 자산군 정합 — 발화 시점 400 을 등록 시점에 미리 정직하게 알린다
    inst_ac = getattr(inst, "asset_class", None)
    if inst_ac and parsed.asset_class != inst_ac:
        raise HTTPException(
            400,
            f"전략 자산군({asset_class_label(parsed.asset_class)})이 "
            f"인스턴스 자산군({asset_class_label(inst_ac)})과 다릅니다.",
        )

    w = WebhookTrigger(
        user_id=current_user.id,
        instance_id=body.instance_id,
        name=body.name,
        url_token=secrets.token_urlsafe(32),
        passphrase=body.passphrase,
        strategy_config=body.strategy_config,
        is_active=True,
        fire_count=0,
    )
    db.add(w)
    db.commit()
    db.refresh(w)

    # 갓 만든 웹훅의 마커를 든 전략은 있을 수 없다(id 가 방금 생겼다) — 0 은 단정이 아니다.
    out = _to_dict(w, full_token=True, active_count=0)  # ★생성 시 1회만 전체 토큰 노출
    out["notice"] = (
        "url_token 은 이 응답에서만 전체가 노출됩니다. 분실 시 웹훅을 삭제 후 재등록하세요. "
        "발화 시 저장된 설정만 실행되며, 웹훅 본문의 주문 파라미터는 무시됩니다."
    )
    return out


@router.get("", summary="내 웹훅 목록 (토큰 마스킹)")
def list_webhooks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(WebhookTrigger)
        .filter(WebhookTrigger.user_id == current_user.id)
        .order_by(WebhookTrigger.id.desc())
        .all()
    )
    counts = _active_strategy_counts(db, current_user.id, [w.id for w in rows])
    return [_to_dict(w, active_count=counts.get(w.id)) for w in rows]


@router.patch("/{webhook_id}", summary="웹훅 활성/비활성 토글 · passphrase 재설정")
def patch_webhook(
    webhook_id: int,
    body: WebhookPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    w = db.query(WebhookTrigger).filter(
        WebhookTrigger.id == webhook_id,
        WebhookTrigger.user_id == current_user.id,
    ).first()
    if not w:
        raise HTTPException(404, "웹훅을 찾을 수 없습니다.")

    # ★보낸 칸만 바꾼다★ — 셋 다 비면 400(조용히 200 을 돌려주지 않는다, §178).
    if body.passphrase is not None and body.clear_passphrase:
        raise HTTPException(400, "passphrase 를 바꾸면서 동시에 없앨 수는 없습니다.")
    if body.is_active is None and body.passphrase is None and not body.clear_passphrase:
        raise HTTPException(400, "바꿀 내용이 없습니다.")

    if body.is_active is not None:
        w.is_active = body.is_active
    if body.clear_passphrase:
        # 토큰만으로 발화하는 상태 — 생성 시 passphrase 미설정과 동일하다.
        w.passphrase = None
    elif body.passphrase is not None:
        w.passphrase = body.passphrase
    db.commit()
    db.refresh(w)
    counts = _active_strategy_counts(db, current_user.id, [w.id])
    return _to_dict(w, active_count=counts.get(w.id))


@router.delete("/{webhook_id}", summary="웹훅 삭제")
def delete_webhook(
    webhook_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    w = db.query(WebhookTrigger).filter(
        WebhookTrigger.id == webhook_id,
        WebhookTrigger.user_id == current_user.id,
    ).first()
    if not w:
        raise HTTPException(404, "웹훅을 찾을 수 없습니다.")
    db.delete(w)
    db.commit()
    return {"ok": True, "id": webhook_id}


# ── 발화 엔드포인트 (★무인증 — 외부 시그널) ──────────────────────────────────

ACTIVE_STRATEGY_STATUSES = ("pending_entry", "entered", "paused")


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """SQLite 등에서 naive 로 돌아오는 tz-aware 컬럼 보정."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


@fire_router.post("/fire/{url_token}", summary="웹훅 발화 — 사전 등록 설정으로 예약 전략 생성")
def fire_webhook(
    url_token: str,
    body: Optional[WebhookFireBody] = None,
    db: Session = Depends(get_db),
):
    """외부 시그널(트레이딩뷰 얼럿 등)이 호출하는 무인증 발화 엔드포인트.

    본문에서 읽는 값은 passphrase 뿐 — 주문 파라미터는 어떤 것도 받지 않는다.
    응답: {fired: true, strategy_id} — 계좌/자산 정보 노출 ✗.
    거절: 무효 토큰 404 / passphrase 불일치 403 / 비활성 410 / 레이트리밋 429 / 활성 상한 409.
    """
    w = db.query(WebhookTrigger).filter(WebhookTrigger.url_token == url_token).first()
    if not w:
        raise HTTPException(404, "웹훅을 찾을 수 없습니다.")

    # passphrase — 상수시간 비교(타이밍 부채널 방지). 비활성 여부보다 먼저 검사해
    # passphrase 없는 호출자에게 웹훅 상태 정보를 흘리지 않는다.
    if w.passphrase:
        supplied = (body.passphrase if body else None) or ""
        if not hmac.compare_digest(w.passphrase, supplied):
            raise HTTPException(403, "passphrase 가 일치하지 않습니다.")

    if not w.is_active:
        raise HTTPException(410, "비활성화된 웹훅입니다.")

    # 레이트리밋 — 웹훅당 최소 발화 간격 (성공 발화 기준)
    now = datetime.now(timezone.utc)
    last = _as_utc(w.last_fired_at)
    if last is not None:
        elapsed = (now - last).total_seconds()
        if elapsed < MIN_FIRE_INTERVAL_SEC:
            retry_after = max(1, int(MIN_FIRE_INTERVAL_SEC - elapsed))
            raise HTTPException(
                429,
                f"발화 간격이 너무 짧습니다 — 최소 {MIN_FIRE_INTERVAL_SEC}초 간격 필요.",
                headers={"Retry-After": str(retry_after)},
            )

    # 동시 활성 전략 상한 — 이 웹훅이 만든 전략 중 아직 살아있는 것만 집계
    marker = _webhook_marker(w.id)
    active = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.user_id == w.user_id,
        ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES),
        ScheduledStrategy.note.like(f"%{marker}%"),
    ).count()
    if active >= MAX_ACTIVE_STRATEGIES_PER_WEBHOOK:
        raise HTTPException(
            409,
            f"이 웹훅의 활성 전략이 상한({MAX_ACTIVE_STRATEGIES_PER_WEBHOOK}개)에 도달했습니다.",
        )

    user = db.query(User).filter(
        User.id == w.user_id, User.is_active.is_(True)
    ).first()
    if not user:
        raise HTTPException(410, "비활성화된 웹훅입니다.")  # 소유자 상태는 외부에 노출 ✗

    # ★저장된 strategy_config 만으로 생성 본문 구성 — 요청 본문 값은 일절 개입 불가.
    #  화이트리스트 재필터(저장 후 필드가 늘어난 구 데이터 방어) + 스키마 재검증.
    stored = {
        k: v for k, v in (w.strategy_config or {}).items() if k in STRATEGY_SETTING_FIELDS
    }
    try:
        parsed = ScheduledStrategyCreate(
            instance_id=w.instance_id,
            consent_accepted=True,
            consent_signature="웹훅 사전 등록 동의",
            **stored,
        )
    except ValidationError:
        raise HTTPException(409, "저장된 전략 설정이 유효하지 않습니다 — 웹훅을 재등록하세요.")

    created_at = _as_utc(w.created_at)
    consent_text = (
        f"{LEGAL_CONSENT_TEXT}\n"
        f"웹훅 사전 등록 동의: webhook #{w.id} '{w.name}'"
        f" (등록 {created_at.isoformat() if created_at else '-'})\n"
        f"발화 시각(UTC): {now.isoformat()}"
    )

    try:
        strategy = register_scheduled_strategy(
            db,
            user,
            parsed,
            consent_text=consent_text,
            client_ip=None,  # 발화 IP 는 외부 시그널 서버 IP — 사용자 동의 IP 아님
            note=f"{marker} 오픈 트리거 발화",
        )
    except HTTPException:
        # 인스턴스 삭제/자산군 변경 등 내부 검증 실패 상세는 외부에 노출하지 않는다
        raise HTTPException(409, "저장된 설정으로 전략을 생성할 수 없습니다 — 웹훅을 확인하세요.")

    w.fire_count = (w.fire_count or 0) + 1
    w.last_fired_at = now
    db.commit()

    # ★계좌·자산 정보 노출 금지 — fired + strategy_id 만
    return {"fired": True, "strategy_id": strategy.id}
