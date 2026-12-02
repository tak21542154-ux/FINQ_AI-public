"""예약 매매 (ScheduledStrategy) REST API — v9 법적 합법 (2026-05-11)

핵심:
  - 사용자가 사전에 명시적으로 동의한 조건의 자동 실행만 허용
  - 한국 자본시장법 §6 (무인가 일임매매) 준수
  - 등록 시 user_consent_text + IP + 타임스탬프 영속 (감사 추적)

엔드포인트:
  POST   /api/strategies/scheduled              — 등록 (사용자 동의 필수)
  GET    /api/strategies/scheduled              — 내 전략 목록
  GET    /api/strategies/scheduled/{id}         — 상세
  DELETE /api/strategies/scheduled/{id}         — 취소 (status='cancelled')
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.db.database import get_db
from app.models.models import User, TradingInstance, ScheduledStrategy
from app.ai.condition_engine import classify_symbol
from app.services.asset_class_label import asset_class_qty_unit
# ★엔진과 같은 한 벌★ '살아 있는 전략' 의 정의를 여기서 다시 적으면
#   엔진이 폴링하는 집합과 화면이 말하는 집합이 갈린다.
from app.engine.scheduled_strategy_engine import (
    ACTIVE_STATUSES,
    # ★‹수량› 을 정수로 내리는 자산군 한 벌★ 여기서 네 칸을 다시 적으면 엔진이
    #   0 으로 내리는 집합과 등록이 막는 집합이 갈린다. 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊁.
    _STOCK_LIKE,
    # ★지워진 계좌에 물린 전략을 말해 주는 한 벌★ 엔진의 점검 사유와
    #   목록의 고지가 **같은 문장**이어야 한다 — 베끼 적으면 한쪽만 낙는다.
    INSTANCE_GONE_NOTICE,
    # ★[취소] 뒤에 증권사에 남는 주문을 말해 주는 한 벌★ 이 라우트는 주문을 취소하지
    #   않는다(실자금 경로) — 일어난 일을 그대로 말한다(§178). 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ.
    scheduled_cancel_unsettled_note,
    # ★재개가 곧바로 만료로 떨어지는 회를 말해 주는 한 벌★ 복귀 자리 판정(마커 규칙)
    #   까지 엔진이 쥔다 — 여기서 다시 적으면 한쪽만 고쳐진다. 조각 ᵈʳᵛ-ʳˢᵐᵉˣᵖ.
    scheduled_resume_expiry_block,
    scheduled_unsettled_report,
    # ★고객에게 조건·상태를 말할 때 쓰는 한 벌★ 만료 알림·전략 카드·텔레그램 봇이
    #   이미 쓰는 그 낱말이다 — 이 라우트가 `price_below`·`expired` 라는 영어 내부
    #   이름을 따로 적으면 고객은 같은 것을 다른 것으로 읽는다. 조각 ᵈʳᵛ-ˢᵗᵃᵗˡᵃᵇ.
    _entry_condition_label,
    _strategy_status_label,
)

router = APIRouter(prefix="/api/strategies/scheduled", tags=["예약 매매 (시스템트레이딩)"])
admin_router = APIRouter(prefix="/api/admin/strategies/scheduled", tags=["예약 매매 (관리자)"])

logger = logging.getLogger(__name__)


# ── 필수 동의 문구 (감사 추적용 영속) ──────────────────────────────────────
LEGAL_CONSENT_TEXT = (
    "본인은 본 매매가 본인이 사전에 명시적으로 설정한 조건에 따라 자동 실행됨을 인지하며, "
    "이에 동의합니다. 시스템트레이딩의 특성상 슬리피지/지연체결/만료/시세 변동에 따른 모든 "
    "손익은 본인이 책임집니다. 본 서비스는 투자 자문이 아니며, 투자 판단은 본인이 합니다. "
    "(한국 자본시장법 시스템트레이딩 도구 — 무인가 일임매매 ✗)"
)


# ── 실주문 미지원 자산군 (§178 고지) ──────────────────────────────────────
#
# 등록·조건평가는 되지만 **어댑터가 실주문 전송을 차단**하고 있는 자산군.
# 국내 선물·옵션(KIS)은 증거금·승수·만기·양방향(매도 신규 숏)이 주식과 달라
# 실주문 경로가 미검증 상태이며, `kis_derivatives_broker._LIVE_ORDER_ENABLED=False`
# 로 POST 를 막아 두었다. 어댑터는 그 사실을 정직하게 반환하지만,
# **고객은 화면에서 '실행중' 만 보고 주문이 안 나가는 것을 모른다.**
# 등록 시점과 조회 시점 모두에서 사유를 노출해 조용한 무동작을 없앤다.
#
# 실주문이 검증되면 이 표에서 해당 항목을 빼면 된다(등록 자체는 계속 허용).
LIVE_ORDER_UNSUPPORTED: dict = {
    "kr_futures": ("국내 선물은 실주문 전송이 아직 지원되지 않습니다 — "
                   "조건 감시·기록은 동작하지만 주문은 나가지 않습니다."),
    "kr_options": ("국내 옵션은 실주문 전송이 아직 지원되지 않습니다 — "
                   "조건 감시·기록은 동작하지만 주문은 나가지 않습니다."),
}


# ── 스키마 ────────────────────────────────────────────────────────────────

class ScheduledStrategyCreate(BaseModel):
    instance_id: int
    asset_class: str = Field(pattern="^(stock|us_stock|crypto|spot|futures|kr_futures|kr_options)$")
    symbol: str
    symbol_name: str = ""
    venue: str = Field(default="auto", pattern="^(krx|nxt|auto)$")

    # 진입 조건 (price/market + 지표: rsi/macd/ma/bollinger + 조건검색식)
    #
    # 2026-08-27: `finq_condition` 이 빠져 있었다. 데스크톱 전략 폼은 '진입 신호원'
    # 셀렉트에 **'조건검색식 (핀큐AI)'** 을 내주고(`StrategyForm.tsx:459`) 고르면
    # 이 값을 그대로 보내는데, 여기 패턴에 없어서 등록이 **422 로 거절**됐다 —
    # 화면에 있는 기능을 고객이 쓸 수 없었다. 엔진은 진작부터 지원한다
    # (`scheduled_strategy_engine._CONDITION_ENTRIES` → `_finq_condition_met`).
    # 지표 4종을 넣은 `d0b34c4f`(2026-07-02) 때 S9 신호원만 빠진 누락이다.
    #
    # `condition_search`(영웅문 조건식)는 **일부러 넣지 않는다** — 키움 조건검색 WS
    # 가 아직 미연결(블로커 B-A)이라 등록해도 영원히 발동하지 않는다. 발동할 수
    # 없는 것을 등록시키면 '감시중' 이라는 거짓말이 된다(§178).
    entry_condition_type: str = Field(
        default="price_below",
        pattern="^(price_below|price_above|rsi_below|macd_cross_up|ma_cross_up|bb_lower|market|finq_condition)$",
    )
    entry_value: float = 0.0
    entry_size_type: str = Field(default="usdt", pattern="^(usdt|krw|shares|percent_balance)$")
    entry_size_value: float

    # 매도 조건
    take_profit_pct: float = 2.0
    stop_loss_pct: float = 1.5
    trailing_arm_pct: Optional[float] = None
    trailing_distance_pct: Optional[float] = None
    use_market_exit: bool = True

    # 차수 물타기(DCA) — 구버전 이식 (기본은 단발)
    dca_max_tiers: int = Field(default=1, ge=1, le=10)      # 최대 차수(limit_step)
    dca_drop_pct: float = Field(default=0.0, ge=0, le=50)   # 직전 차수 대비 하락% 트리거(dgap). 0=비활성
    dca_multiplier: float = Field(default=1.0, ge=1, le=10) # 차수별 매수금액 배수(multi)
    # 절반매도(target_gravity) — 평단 대비 +N% 도달 시 절반 매도
    half_sell_pct: Optional[float] = Field(default=None, ge=0.1, le=100)

    # 반복매매(recursive) — 청산 후 자동 재시작
    recursive: bool = False
    recursive_max_cycles: int = Field(default=0, ge=0, le=100)   # 0 = 만료까지 무제한
    # 보유선(holdprc) — 진입가 대비 -N% 하드 스탑(설정 시 stop_loss 대체)
    hold_line_pct: Optional[float] = Field(default=None, ge=0.1, le=90)
    # #8 자동보유선 — 계단식 트레일링 익절(고점서 비중 축소). 활성 시 정규 TP/절반매도 대체.
    auto_hold_enabled: bool = False
    auto_hold_first_pct: float = Field(default=3.0, ge=0.1, le=100)   # 첫 목표가 %
    auto_hold_step_pct: float = Field(default=3.0, ge=0.1, le=100)    # 목표가 상향 스텝 %
    auto_hold_scale_pct: float = Field(default=30.0, ge=1, le=100)    # 레벨별 남은비중 매도 %
    # 종가매도(jonga) — 장 마감 시각 청산 (stock 만)
    sell_at_close: bool = False
    # #42 종가매수 — 장 마감 시각(close_time_kst) 창 안에서 시장가 진입 (stock 만)
    buy_at_close: bool = False
    close_time_kst: str = Field(default="15:20", pattern="^([01]?[0-9]|2[0-3]):[0-5][0-9]$")
    # 분할매수/매도(시간분할) — 1 = 단발
    split_buy_count: int = Field(default=1, ge=1, le=20)
    split_buy_interval_sec: int = Field(default=30, ge=0, le=3600)
    split_sell_count: int = Field(default=1, ge=1, le=20)
    split_sell_interval_sec: int = Field(default=30, ge=0, le=3600)
    # 신용거래(신용융자 매수) — 국내주식만, 실계좌 증거금 필요
    use_credit: bool = False
    credit_type: str = Field(default="", pattern="^(|loan)$")

    # 만료 (일)
    expires_in_days: int = Field(default=5, ge=1, le=30)

    # 명시적 사전 동의 (필수)
    consent_accepted: bool = Field(..., description="사용자가 동의 체크박스를 체크했는지")
    consent_signature: str = Field(..., min_length=2, description="사용자 서명(이름) — 감사 추적")

    note: str = ""


class ScheduledStrategyOut(BaseModel):
    id: int
    user_id: int
    instance_id: int
    asset_class: str
    symbol: str
    symbol_name: str
    entry_condition_type: str
    entry_value: float
    entry_size_type: str
    entry_size_value: float
    take_profit_pct: float
    stop_loss_pct: float
    trailing_arm_pct: Optional[float]
    trailing_distance_pct: Optional[float]
    use_market_exit: bool
    status: str
    entry_filled_at: Optional[str]
    entry_fill_price: float
    entry_fill_qty: float
    exit_filled_at: Optional[str]
    exit_fill_price: float
    exit_reason: str
    # 체결 실확인 여부(§178). False = 증권사 '접수(ack)' 까지만 확인된 상태이고
    # fill_price 는 그 시점 현재가를 **가정**한 값이다. 미확정은 실패가 아니라
    # "지정가가 아직 안 닿음" 이며, 화면은 "접수됨(체결 확인 중)" 으로 구분해야 한다.
    # 체결이 확인되면 서버가 진짜 체결가로 되쓰고 True 로 바뀐다.
    entry_fill_confirmed: bool = False
    exit_fill_confirmed: bool = False
    # 'assumed_ack'(가정) | 'broker' | 'balance' | 'reconcile' | 'paper'
    entry_fill_source: str = ""
    exit_fill_source: str = ""
    # 실주문 전송 지원 여부. False 면 조건이 맞아도 주문이 나가지 않는다
    # (국내 선물·옵션 — 실주문 경로 미검증). 화면은 구분해 표시해야 한다.
    live_order_supported: bool = True
    live_order_notice: str = ""
    # #22: 마지막 주문 최종실패 사유(긴급정지 원인). 실패 이력 없으면 빈 문자열.
    last_fail_reason: str = ""
    # 그 거절이 난 시각(ISO). 실패 이력이 없거나 컬럼 추가 이전의 옛 행이면 None —
    # 화면은 None 이면 시각을 아예 적지 않는다(모르는 것을 지어내지 않는다, §178).
    last_fail_at: Optional[str] = None
    # #43: 매수정지(신규매수만 차단, 매도는 허용).
    buy_halted: bool = False
    # #8 자동보유선(계단식 트레일링 익절)
    auto_hold_enabled: bool = False
    auto_hold_first_pct: Optional[float] = None
    auto_hold_step_pct: Optional[float] = None
    auto_hold_scale_pct: Optional[float] = None
    auto_hold_level: int = 0
    # FABLE5(경미): create 응답과 목록 응답 일관성 — 누락 필드 노출.
    hold_line_pct: Optional[float] = None
    half_sell_pct: Optional[float] = None
    sell_at_close: bool = False
    buy_at_close: bool = False
    close_time_kst: Optional[str] = None
    realized_pnl: float
    realized_pnl_pct: float
    expires_at: Optional[str]
    user_consent_at: Optional[str]
    note: str
    created_at: Optional[str]

    class Config:
        from_attributes = True


def _to_dict(s: ScheduledStrategy) -> dict:
    def iso(dt):
        return dt.isoformat() if dt else None
    return {
        "id": s.id,
        "user_id": s.user_id,
        "instance_id": s.instance_id,
        "asset_class": s.asset_class,
        "venue": getattr(s, "venue", "auto"),
        "symbol": s.symbol,
        "symbol_name": s.symbol_name or "",
        "entry_condition_type": s.entry_condition_type,
        "entry_value": s.entry_value or 0,
        "entry_size_type": s.entry_size_type,
        "entry_size_value": s.entry_size_value or 0,
        "take_profit_pct": s.take_profit_pct,
        "stop_loss_pct": s.stop_loss_pct,
        "trailing_arm_pct": s.trailing_arm_pct,
        "trailing_distance_pct": s.trailing_distance_pct,
        "use_market_exit": s.use_market_exit,
        # 2026-07: 전략매매(구 환경설정) 설정 — 데스크톱 전략매매 탭 표시용
        "hold_line_pct": s.hold_line_pct,
        "auto_hold_enabled": bool(getattr(s, "auto_hold_enabled", False)),
        "auto_hold_first_pct": getattr(s, "auto_hold_first_pct", None),
        "auto_hold_step_pct": getattr(s, "auto_hold_step_pct", None),
        "auto_hold_scale_pct": getattr(s, "auto_hold_scale_pct", None),
        "auto_hold_level": int(getattr(s, "auto_hold_level", 0) or 0),
        "half_sell_pct": s.half_sell_pct,
        "dca_max_tiers": getattr(s, "dca_max_tiers", 1),
        "dca_drop_pct": getattr(s, "dca_drop_pct", 0.0),
        "dca_multiplier": getattr(s, "dca_multiplier", 1.0),
        "split_buy_count": getattr(s, "split_buy_count", 1),
        "split_buy_interval_sec": getattr(s, "split_buy_interval_sec", 30),
        "split_sell_count": getattr(s, "split_sell_count", 1),
        "split_sell_interval_sec": getattr(s, "split_sell_interval_sec", 30),
        "recursive": getattr(s, "recursive", False),
        "recursive_max_cycles": getattr(s, "recursive_max_cycles", 0),
        "sell_at_close": getattr(s, "sell_at_close", False),
        "buy_at_close": bool(getattr(s, "buy_at_close", False)),
        "close_time_kst": getattr(s, "close_time_kst", "15:20"),
        "use_credit": getattr(s, "use_credit", False),
        # 런타임 진행 (차수/절반매도/사이클)
        "dca_current_tier": getattr(s, "dca_current_tier", 0),
        "dca_last_fill_price": getattr(s, "dca_last_fill_price", 0.0),
        "half_sold": getattr(s, "half_sold", False),
        "cycle_count": getattr(s, "cycle_count", 0),
        # ★분할 진행분★ 엔진은 조각을 체결할 때마다 이 둘을 올리고 다음 조각 시각을
        #   적는데(`scheduled_strategy_engine._split_buy_tranche:3566` ·
        #   `_split_sell_tranche:3764`), 여태 **응답에 실리지 않아** 화면이 읽을 수가
        #   없었다. 그래서 분할매수 3회짜리 전략을 건 고객은 배지에 「분할매수 중」만
        #   보고 **몇 조각이 나갔는지·다음 조각이 언제인지**를 알 길이 없었다.
        #   조각 사이는 휴장·연휴를 건너 며칠이다(`:4470`) — 짧은 창이 아니다.
        #   ★구버전 행은 0 이 아니라 «모름» 이 맞다★ 그런데 컬럼 기본값이 0 이고
        #   (`models.py:606`) 엔진은 `or 0` 으로 읽으므로 서버가 아는 값은 정수다.
        #   화면은 `split_*_count <= 1`(분할을 안 쓴 전략)이면 아무것도 안 적는다.
        "split_buy_done": int(getattr(s, "split_buy_done", 0) or 0),
        "split_sell_done": int(getattr(s, "split_sell_done", 0) or 0),
        "split_next_at": iso(getattr(s, "split_next_at", None)),
        "status": s.status,
        "entry_filled_at": iso(s.entry_filled_at),
        "entry_fill_price": s.entry_fill_price or 0,
        "entry_fill_qty": s.entry_fill_qty or 0,
        "exit_filled_at": iso(s.exit_filled_at),
        "exit_fill_price": s.exit_fill_price or 0,
        "exit_reason": s.exit_reason or "",
        # ★체결 실확인 여부★ 접수(ack)만 된 것을 체결로 보여주면 안 된다(§178).
        #   getattr 기본값은 False — 구버전 행(컬럼 추가 이전)은 확인된 적이 없으므로
        #   '미확정' 으로 보는 것이 정직하다. 화면은 이 값이 False 면
        #   "접수됨(체결 확인 중)" 으로 표시한다.
        "entry_fill_confirmed": bool(getattr(s, "entry_fill_confirmed", False)),
        "exit_fill_confirmed": bool(getattr(s, "exit_fill_confirmed", False)),
        "entry_fill_source": getattr(s, "entry_fill_source", "") or "",
        "exit_fill_source": getattr(s, "exit_fill_source", "") or "",
        # ★실주문이 나가는 자산군인가★ False 면 조건이 맞아도 주문이 전송되지 않는다.
        #   화면은 이걸 보고 "감시 중(주문 미지원)" 처럼 구분해 표시해야 한다.
        #   등록 시점 고지만으로는 부족하다 — 나중에 목록을 다시 열어본 고객도
        #   알아야 하므로 조회할 때마다 함께 내려준다(§178).
        "live_order_supported": (s.asset_class not in LIVE_ORDER_UNSUPPORTED),
        "live_order_notice": LIVE_ORDER_UNSUPPORTED.get(s.asset_class, ""),
        "last_fail_reason": getattr(s, "last_fail_reason", "") or "",
        "last_fail_at": iso(getattr(s, "last_fail_at", None)),
        # ★점검 결과(진단)★ 엔진이 30초마다 평가하지만 조건 미충족·시세 실패 등으로
        #   아무 일도 안 하고 끝나는 경우가 대부분이다. 그때 화면이 "왜 아직 안
        #   샀는지" 를 보여줄 수 있도록 시각과 사유를 함께 내려준다.
        #   (§178: 조용한 무동작은 장애와 구분되지 않는다.)
        "last_check_at": iso(getattr(s, "last_check_at", None)),
        "last_check_note": getattr(s, "last_check_note", "") or "",
        "buy_halted": bool(getattr(s, "buy_halted", False)),
        "realized_pnl": s.realized_pnl or 0,
        "realized_pnl_pct": s.realized_pnl_pct or 0,
        "expires_at": iso(s.expires_at),
        "user_consent_at": iso(s.user_consent_at),
        "note": s.note or "",
        "created_at": iso(s.created_at),
        # ★이 전략이 물린 인스턴스가 지금 어떤 상태인가★ 목록·상세 경로에서
        #   `_with_instance_state` 가 채운다. 기본은 빈 값이다 — 확인하지 않은
        #   것을 '가동중' 이라고 말하지 않는다(§178).
        "instance_status": "",
        "instance_notice": "",
    }


#: 인스턴스 상태의 화면 표기. DB 값(running/paused/stopped/error)을 그대로 보여
#: 주면 고객이 못 읽는다.
_INSTANCE_STATUS_LABEL = {
    "running": "가동중",
    "paused": "일시정지",
    "stopped": "정지됨",
    "error": "오류",
}

#: 인스턴스가 가동중이 아닌데 전략은 살아 있을 때 화면에 내려보내는 사실 고지.
#: ★단정하는 내용은 코드가 실제로 하는 일이다★ 예약매매 엔진
#: (`scheduled_strategy_engine.run_scheduled_strategy_loop`)은 `ScheduledStrategy.
#: status` 만 보고 전략을 고르고, `_evaluate_one` 은 `TradingInstance.status` 를
#: 어디에서도 확인하지 않는다 — 브로커 어댑터를 **DB 에 저장된 자격증명으로 직접**
#: 만든다. 즉 인스턴스가 '정지됨' 이어도 이 전략은 계속 감시하고 주문을 시도한다.
INSTANCE_NOT_RUNNING_NOTICE = (
    "이 전략이 연결된 인스턴스는 '{label}' 상태입니다 — 그래도 예약매매는 "
    "인스턴스 상태와 무관하게 계속 조건을 감시하고, 조건이 맞으면 주문을 "
    "시도합니다. 멈추려면 이 전략을 일시정지하세요."
)


#: ★조건식을 «어디서» 고르는지 — 두 기기에 다 통하는 한 벌(2026-10-01 · 조각 ᵈʳᵛ-ᶜⁿᵈᵖˡᶜ)★
#:
#: 아래 세 문장은 「조건검색 탭에서 …」 라고 적었다. ★PC 프로그램에는 그 탭이 있다★
#: (`alpha-desktop/src/screens/TradingScreen.tsx:78` 의 탭 글자가 「조건검색」 이다.)
#: ★그런데 폰 앱에는 그런 탭이 0곳이다★ — 폰 하단 탭은 「홈 · 시스템 · 계좌 · 정보 ·
#: 시세」 다섯뿐이고(`alpha-mobile/app/(tabs)/_layout.tsx`), 조건검색은 탭이 아니라
#: 「정보」 탭 **안의 줄**로 들어가는 화면이다
#: (`app/(tabs)/info.tsx` → `app/condition-search.tsx`). 그래서 폰 고객은 탭줄에서
#: 「조건검색」 을 찾다 못 찾고, 조건식이 사라진 전략은 그대로 영영 매수하지 않는다 —
#: 이 세 문장이 막으려던 바로 그 실패다.
#:
#: ★폰이 제 문장은 이미 고쳤다 — 못 고치는 것이 서버 문장이다★ 2026-09-23 조각
#: `ᵈʳᵛ-o¹ᵇ⁸` 이 폰에 `CONDITION_SEARCH_WHERE`(=「정보」 탭 › 「조건검색」)를 세웠지만
#: (`alpha-mobile/src/lib/conditionSearchGuide.ts`), 이 고지문은 폰이 서버가 준
#: `entry_condition_notice` 를 **그대로** 띄우는 자리라(`finqConditionSaved.ts` 머리말이
#: 「문구를 폰에서 만들지 않는다」고 못 박아 두었다) 서버가 고치지 않으면 안 바뀐다.
#:
#: ★이름을 새로 짓지 않았다★ 「조건검색」 은 두 기기가 다 그리는 글자이고, 기기를
#: 밝혀 적는 꼴은 이 코드베이스가 이미 쓴다(`services/order_error_text.py` 의
#: `executed_ledger_place()`·`open_orders_panel_place()`).
#: ★폰에 「탭」 이라고 말하지 않는다(§178)★ 거기서는 탭이 아니다 — 어느 기기에서
#: 무엇인지를 그대로 적는다.
CONDITION_SEARCH_PLACE = "「조건검색」(PC 프로그램은 탭 · 폰 앱은 「정보」 탭 안)"


#: 조건검색식 진입인데 **그 조건식이 지금 없는** 전략에 붙이는 고지.
#: 등록 시점에는 `_finq_condition_guard` 가 막지만, 등록한 **뒤에** 조건식을 지우거나
#: 규칙을 비우면 아무도 말해 주지 않는다 — 엔진은 로그만 남기고 보류한다
#: (`scheduled_strategy_engine._finq_condition_met`). 화면에는 '감시중' 만 떠서
#: 고객은 조건이 아직 안 맞은 줄 안다(§178: 조용한 무동작 금지).
FINQ_CONDITION_GONE_NOTICE = (
    "진입 조건으로 지정한 조건검색식이 지금 없습니다 (삭제되었거나 규칙이 비어 "
    "있습니다). 판정할 조건이 없어 이 전략은 매수하지 않습니다 — "
    f"{CONDITION_SEARCH_PLACE}에서 조건식을 다시 만든 뒤 전략을 새로 등록하세요."
)


def _finq_condition_id(d: dict) -> int:
    """전략 dict 의 `entry_value` 를 조건식 ID 로 읽는다 — 엔진과 **같은 방식**.

    (`_finq_condition_met` 의 `int(float(...))`. 갈라지면 엔진이 보는 조건식과
    화면이 말하는 조건식이 달라진다.)
    """
    try:
        return int(float(d.get("entry_value") or 0))
    except (TypeError, ValueError):
        return 0


def _with_finq_condition_state(db: Session, rows: list) -> list:
    """`finq_condition` 진입 전략에 **어느 조건식인지·아직 있는지**를 붙여 돌려준다.

    ★왜 필요한가(2026-08-27 코드 실측)★ 목록의 진입조건 칸은 조건검색식 진입을
    그냥 `'조건검색식 충족'` 으로 찍는다(폰 `client.ts:2228`, PC
    `lib/scheduledEntry.ts` — 같은 표다). `entry_value` 는 가격이 아니라 조건식
    ID 라 숫자를 붙일 수 없어서 그랬는데, 그 결과 **두 가지를 고객이 알 수 없다**:

      1. 조건식을 여러 개 만든 고객은 이 전략이 그중 **어느 것**으로 사는지 모른다.
      2. 그 조건식을 **지우면** 전략은 영영 진입하지 않는데, 화면은 그대로
         '조건검색식 충족 / 감시중' 이다. 엔진은 로그만 남긴다
         (`_finq_condition_met` → `"삭제됨/소유권 불일치"` → `return False`).

    ★사실만 싣는다★ 전략도 조건식도 여기서 바꾸지 않는다. 소유권 조건은 엔진과
    같다 — 남의 조건식은 없는 것으로 본다.

    ★한 번만 묻는다★ 목록 200건에 조건식 조회를 건건이 걸지 않도록 ID 를 모아
    한 번의 `IN` 으로 읽는다.
    """
    targets = [d for d in rows if d.get("entry_condition_type") == "finq_condition"]
    if not targets:
        return rows

    ids = {cid for cid in (_finq_condition_id(d) for d in targets) if cid > 0}
    user_ids = {d.get("user_id") for d in targets if d.get("user_id")}
    by_key: dict = {}
    if ids and user_ids:
        from app.models.condition_models import UserCondition  # S12 소유 모듈 — import 만
        try:
            for c in db.query(UserCondition).filter(
                UserCondition.id.in_(ids),
                UserCondition.user_id.in_(user_ids),   # 소유권 — 엔진과 같은 조건
            ).all():
                by_key[(c.user_id, c.id)] = c
        except Exception as exc:  # noqa: BLE001
            # 조회에 실패하면 **아무 말도 하지 않는다.** 못 읽은 것을 '삭제됨' 으로
            # 단정하면 멀쩡한 전략에 거짓 경고가 뜬다(§178).
            logger.warning("[scheduled] 조건검색식 상태 조회 실패 — 고지 생략: %s", exc)
            return rows

    for d in targets:
        cid = _finq_condition_id(d)
        cond = by_key.get((d.get("user_id"), cid)) if cid > 0 else None
        usable = cond is not None and bool(cond.rules or [])
        d["entry_condition_name"] = (cond.name or "") if cond is not None else ""
        d["entry_condition_missing"] = not usable
        # ★진입을 기다리는 전략에만 말한다★ 이미 산 전략에게 "매수하지 않습니다" 는
        #   지난 이야기다. 엔진도 `status == "pending_entry"` 일 때만 진입 조건을
        #   본다(`scheduled_strategy_engine.py:2806`).
        # ★종가매수가 켜진 국내주식에는 말하지 않는다★ 그 전략은 진입 조건을 **한 번도
        #   평가하지 않고** 마감 시각에 시장가로 산다(`engine:2813-2837` 의 `return`).
        #   조건식이 없어도 매수는 나간다 — "매수하지 않습니다" 는 거짓이 된다(§178).
        if (
            not usable
            and d.get("status") == "pending_entry"
            and not (d.get("buy_at_close") and d.get("asset_class") == "stock")
        ):
            d["entry_condition_notice"] = FINQ_CONDITION_GONE_NOTICE
    return rows


def _with_instance_state(db: Session, rows: list) -> list:
    """전략 dict 목록에 **연결된 인스턴스의 실제 상태**를 붙여 돌려준다.

    ★왜 필요한가(2026-08-27 실측)★ 고객은 인스턴스를 멈추면 매매도 멈춘다고 읽는다.
    실제로 '정지' 버튼(`instance_manager.stop_instance`)은 `pause_strategies_for_
    instance` 로 전략도 함께 멈춘다. 그런데 **백엔드 재시작 뒤 정정**
    (`reconcile_dead_runtimes`, `767e0ee4`)은 인스턴스만 'stopped' 로 되돌리고
    전략은 그대로 둔다 — 일부러 그렇게 했다(전략 상태를 서버가 임의로 바꾸는 것은
    실매매에 닿는다). 그래서 화면에는 **인스턴스 '정지됨' + 전략 '감시중'** 이
    동시에 뜨고, 고객은 아무것도 안 나간다고 믿는데 엔진은 계속 주문을 시도한다.
    이 함수는 그 사실을 **화면이 말할 수 있게** 실어 보낸다.

    ★상태를 만들지 않는다★ 전략도 인스턴스도 여기서 바꾸지 않는다. 다만 인스턴스
    상태 자체는 다른 읽기 경로와 **같은 한 벌**(`reconcile_dead_runtimes`)로 사실을
    맞춘다 — 안 그러면 인스턴스 화면은 '정지됨', 전략 화면은 '가동중' 이라고
    서로 다른 말을 한다.
    """
    ids = {d.get("instance_id") for d in rows if d.get("instance_id")}
    if not ids:
        return rows
    insts = db.query(TradingInstance).filter(TradingInstance.id.in_(ids)).all()
    try:
        from app.services.instance_manager import instance_manager
        instance_manager.reconcile_dead_runtimes(db, insts)
    except Exception as exc:  # noqa: BLE001
        # 정정에 실패해도 목록은 내려간다. 다만 조용히 넘기면 왜 상태가 어긋나
        # 보이는지 알 수 없으므로 남긴다(§178).
        logger.warning("[scheduled] 인스턴스 상태 정정 실패 — DB 값 그대로 사용: %s", exc)
    by_id = {i.id: i for i in insts}
    for d in rows:
        inst = by_id.get(d.get("instance_id"))
        if inst is None:
            # ★행이 아예 없는 것과 «확인 안 한 것» 은 다르다(§178)★ 여태는 둘 다
            #   빈 고지로 나가 고객 화면에는 「감시중」만 떴다. 지워진 계좌는
            #   다시 안 생기므로 이 전략은 영영 아무 일도 안 한다 — 그것만 말한다.
            #   `instance_status` 는 빈 채로 둔다: 상태를 본 것이 아니라 행이 없다.
            if d.get("status") in ACTIVE_STATUSES:
                d["instance_notice"] = INSTANCE_GONE_NOTICE
            continue
        status = inst.status or ""
        d["instance_status"] = status
        if d.get("status") in ACTIVE_STATUSES and status != "running":
            d["instance_notice"] = INSTANCE_NOT_RUNNING_NOTICE.format(
                label=_INSTANCE_STATUS_LABEL.get(status, status or "알 수 없음"),
            )
    return rows


def _with_engine_pulse(rows: list) -> list:
    """전략 dict 목록에 **엔진 루프가 마지막으로 돈 지 몇 초 됐는가**를 붙인다.

    ★왜 필요한가(2026-09-12 실측)★ 화면이 찍는 `last_check_at` 은 throttle 때문에
    장외에 최대 5분 뒤처진다 — 백엔드가 **글자까지 같은 점검 문장**은 5분 동안 다시
    쓰지 않기 때문이다(`_record_check`, `throttle_sec=300`). 그래서 그 값은 「점검한
    때」가 아니라 「이 문장이 마지막으로 바뀐 때」이고, 고객은 그것만 보고 **엔진이
    죽었는지 대기 중인지 가릴 수 없었다**(§178 — 화면이 답을 못 하는 것도 정직 문제다).

    ★DB 쓰기를 늘리지 않는다★ 엔진 루프가 프로세스 메모리에 값 하나만 남기고
    (`mark_engine_poll`), 여기서 그걸 읽어 **초 단위 나이**로 바꿔 싣는다. 전략이
    몇 개든 값은 하나다.

    ★서버에서 센다★ 나이(초)로 내려보내므로 브라우저·폰 시계가 어긋나도 안 틀린다.
    루프가 아직 안 돌았으면 `None` — 화면은 그때 아무 말도 하지 않는다(지어내지 않는다).
    """
    try:
        from app.engine.scheduled_strategy_engine import engine_poll_age_sec
        age = engine_poll_age_sec()
    except Exception as exc:  # noqa: BLE001
        # 목록 자체는 내려가야 한다. 다만 조용히 넘기면 왜 표시가 사라졌는지 모른다(§178).
        logger.warning("[scheduled] 엔진 폴링 나이 조회 실패 — 표시 생략: %s", exc)
        age = None
    for d in rows:
        d["engine_poll_age_sec"] = age
    return rows


# ── 엔드포인트 ─────────────────────────────────────────────────────────────

@router.get("/consent-text", summary="법적 동의 문구 조회 (UI 에 표시)")
def get_consent_text():
    return {"text": LEGAL_CONSENT_TEXT}


# ── 사전 시뮬레이션 / 미리보기 (v10.5) ──────────────────────────────────────

class ScheduledStrategyPreviewBody(BaseModel):
    """등록 전 시뮬레이션 — consent 불필요."""
    asset_class: str = Field(pattern="^(stock|us_stock|crypto|spot|futures|kr_futures|kr_options)$")
    symbol: str
    #: 2026-08-26: 지표 조건(rsi_below·macd_cross_up·ma_cross_up·bb_lower)도 받는다.
    #: 등록(`ScheduledStrategyCreate`)은 예전부터 이 4개를 받는데 미리보기만 422 를 내서,
    #: **지표 조건을 고른 고객은 등록해 봐야 알 수 있었다.**
    #: (조건검색 계열 `finq_condition`·`condition_search` 는 과거 일봉만으로 재현할 수
    #:  없어 여전히 빠져 있다 — 미리보기가 지어낼 바에는 못 한다고 말한다.)
    entry_condition_type: str = Field(
        default="price_below",
        pattern="^(price_below|price_above|rsi_below|macd_cross_up|ma_cross_up|bb_lower|market)$",
    )
    #: 가격 조건이면 진입가, `rsi_below` 면 RSI 임계, `ma_cross_up` 이면 장기 MA 기간.
    #: `macd_cross_up`·`bb_lower`·`market` 은 쓰지 않는다.
    entry_value: float = 0.0
    take_profit_pct: float = 2.0
    stop_loss_pct: float = 1.5
    trailing_arm_pct: Optional[float] = None
    trailing_distance_pct: Optional[float] = None
    use_market_exit: bool = True
    days: int = Field(default=30, ge=7, le=180)
    base_price: Optional[float] = None  # 기준가 (없으면 entry_value)


#: 예약매매 자산군 → 일봉 차트 자산군. 국내주식만 이름이 다르다(stock ↔ kr_stock).
#: 국내 선물·옵션(kr_futures·kr_options)은 일봉 소스가 없어 일부러 빠져 있다.
PREVIEW_CHART_MARKET = {
    "stock": "kr_stock",
    "us_stock": "us_stock",
    "crypto": "crypto",
    "spot": "spot",
    "futures": "futures",
}


async def _preview_real_candles(
    symbol: str, asset_class: str, days: int, warmup: int = 0
) -> tuple[list[dict], list[dict], str]:
    """미리보기에 쓸 **실제 일봉**. 실패하면 ``([], 사유)`` — 지어내지 않는다(§178).

    모의투자 차트와 **같은 조달 경로**(`_chart_impl`)를 쓴다. 그쪽은 이미 5자산군
    전부와 거래소 후보 체인(운영 Render 에서 바이낸스가 막히는 전제)을 갖고 있어,
    미리보기만 따로 시세를 물으면 같은 함정에 다시 빠진다.

    주식은 **달력일 ≠ 봉 수**다(주말·휴장). 30일을 물으면 21봉쯤 오므로 넉넉히
    받아 뒤에서 ``days`` 봉만 자른다 — 최근 N거래일이 고객이 보려던 구간이다.

    ``warmup`` 을 주면 그 구간 **앞쪽 봉**을 함께 받아 두 번째 값으로 돌려준다.
    지표(RSI·MACD·이평·볼린저) 전용이며 화면에도 시뮬레이션에도 들어가지 않는다 —
    없으면 30일 구간의 앞부분이 통째로 '지표 계산 불가' 라 신호를 낼 수 없다.
    """
    from app.api.routes.paper_trading import _chart_impl

    market = PREVIEW_CHART_MARKET.get(asset_class)
    if not market:
        return [], [], f"{asset_class} 자산군은 일봉 소스가 없습니다"

    if market in ("kr_stock", "us_stock"):
        # ★워밍업도 '봉 수' 다★ 달력일로 물으면 주말·휴장에 깎여 앞에 그만큼 안 남는다.
        # 예전 `max(60, days*2) + warmup` 은 warmup=140 을 물어도 104봉만 남겼고,
        # 그래서 120일선 미리보기는 창의 앞 16봉을 판정하지 못했다(2026-08-27 실측).
        want = max(60, (days + warmup) * 2)
    else:
        want = max(30, days + warmup)   # 코인·글로벌은 24/7 — 달력일이 곧 봉 수다
    try:
        got = await _chart_impl(symbol, want, market)
    except Exception as e:  # noqa: BLE001 — 미리보기는 시세 실패로 죽으면 안 된다
        logger.info("[preview] 일봉 조회 실패 %s/%s: %s", asset_class, symbol, e)
        return [], [], "일봉 조회에 실패했습니다"
    if not got.get("available"):
        return [], [], str(got.get("reason") or "일봉을 받지 못했습니다")

    dates = got.get("dates") or []
    opens, highs, lows, closes = (
        got.get("opens") or [], got.get("highs") or [],
        got.get("lows") or [], got.get("closes") or [],
    )
    n = min(len(opens), len(highs), len(lows), len(closes))
    if n < 2:
        return [], [], "일봉이 2봉 미만입니다"
    rows = [
        {
            "date": str(dates[i]) if i < len(dates) else "",
            "open": opens[i], "high": highs[i], "low": lows[i], "close": closes[i],
        }
        for i in range(n)
    ]
    window = rows[-days:]
    warm_rows = rows[: max(0, len(rows) - len(window))][-warmup:] if warmup else []
    return window, warm_rows, ""


@router.post("/preview", summary="예약 매매 사전 시뮬레이션 (등록 전 미리보기)")
async def preview_scheduled(
    body: ScheduledStrategyPreviewBody,
    _current: User = Depends(get_current_user),
):
    """등록 전 N일 시뮬레이션. 진입 시점 + 청산 사유 + 손익% + 일별 시세 반환.

    ★ 법적: 과거 시세 기반 시뮬레이션이며 실제 매매 결과를 보장하지 않습니다.
    """
    from app.engine.preview_failure_action import next_action as preview_next_action
    from app.engine.scheduled_preview import (
        PreviewParams, PreviewResult, preview_to_dict, simulate,
    )

    # 2026-08: 등록과 **같은 대조**를 미리보기에도 건다.
    # 시뮬레이션은 mock 캔들이라 심볼을 시드로만 쓴다 — 즉 'KRW-AAPL'(업비트에
    # 없는 마켓)이나 자산군이 어긋난 종목에도 **그럴듯한 손익을 지어내 보여준다.**
    # 고객은 그 결과를 보고 등록을 눌렀다가 그제서야 400 을 받았다. 미리보기는
    # 등록 전에 보라고 있는 것이니, 등록이 거절할 것은 여기서 같은 사유로 거절한다
    # (§178: 될 수 없는 것을 될 것처럼 보여주지 않는다).
    # 진입값도 등록과 **같은 대조**를 건다 — 미리보기에서 RSI 임계 150 이나 장기 MA
    # 200 을 그대로 받아 주면, 엔진이 조용히 바꿔 쓰는 값(항상 충족 / MA20)의 결과를
    # 고객이 자기가 건 조건의 결과로 읽는다.
    _entry_value_guard(body.entry_condition_type, body.entry_value)
    symbol = (body.symbol or "").strip()
    _symbol_asset_class_guard(body.asset_class, symbol)
    # 등록과 같은 순서 — 정규화 뒤에야 상장 목록과 대조할 수 있다.
    if body.asset_class == "crypto" and symbol and "-" not in symbol:
        symbol = f"KRW-{symbol.upper()}"
    _crypto_market_guard(body.asset_class, symbol)

    # ── 국내 선물·옵션 ───────────────────────────────────────────────────
    # ★난수 손익을 결과처럼 내보내지 않는다(§178)★
    # `PREVIEW_CHART_MARKET` 에 kr_futures·kr_options 가 없어(일봉 소스가 없다)
    # `_preview_real_candles` 가 반드시 실패하고, 가격 조건은 그때 **mock(난수)
    # 시계열**로 떨어진다. 2026-08-28 실측 — kr_futures / price_below 340pt:
    #   entry_hit=True · entered_at=2026-07-29 · exit_reason=take_profit · pnl_pct=+2.00
    #   · daily 30봉. 전부 지어낸 숫자다. 사유라고 달려 나가던 말도
    #   "실일봉 실패: kr_futures 자산군은 일봉 소스가 없습니다" — 고객에게 내부
    #   자산군 토큰을 그대로 보여 주면서, 잠깐 실패한 것처럼 읽힌다(사실은 아예 없다).
    # 신버전 화면은 `data_source` 를 보고 숫자를 가리지만(데스크톱
    # `api/backend.ts` · 모바일 `lib/scheduledPreviewGate.ts`) 그 가드는 어제
    # (`7a95df4a`) 들어갔고 데스크톱 1.0.35 는 아직 배포 전이다 — 지금 고객 앱은
    # 그 +2.00% 를 결과로 그린다. **화면을 못 고친 앱에서도 서버가 말해야 한다.**
    # ★문장은 백테스트 미리보기와 같은 것을 쓴다★ 같은 고객이 같은 종목으로
    # `/api/backtest/simulate` 를 치면 이미 '지원하지 않음' 을 받는다
    # (`_kr_derivative_block_reason`, `ad097f41`). 두 문이 다른 말을 하면 둘 중
    # 하나가 거짓말이 되므로 사본을 만들지 않고 그 한 벌을 그대로 부른다.
    from app.api.routes.backtest_engine import _kr_derivative_block_reason
    kr_note = _kr_derivative_block_reason(body.asset_class, symbol)
    if kr_note:
        # 엔진 dataclass 로 만든다 — 키를 손으로 나열하면 엔진이 필드를 늘릴 때
        # 이 응답만 조용히 빠진다. 숫자는 하나도 싣지 않는다.
        blocked = preview_to_dict(PreviewResult(
            entry_hit=False, data_source="none", unavailable_reason=kr_note,
        ))
        return {**blocked, "note": f"미리보기를 낼 수 없습니다 — {kr_note}"}

    # 2026-08-26: **실제 일봉으로 돌린다.** 여태 미리보기는 심볼을 시드로만 쓴
    # 난수 시계열이었다 — 5자산군 일봉이 모두 열린 지금(`f4440ddf`·`09c80dcd`)
    # 고객에게 난수 손익을 보여줄 이유가 없다. 실패하면 사유를 달고 mock 으로
    # 떨어지되, **어느 쪽을 썼는지 반드시 말한다**(§178).
    # 지표 조건은 구간 **앞쪽 봉**이 있어야 첫 봉부터 신호를 낼 수 있다.
    # ★140 고정이 아니다★ 조건마다 필요한 봉 수가 다르다(120일선은 앞에 122봉).
    # 엔진과 같은 계산(`indicator_warmup_bars` → `_closes_needed`)으로 받는다.
    from app.engine.scheduled_preview import INDICATOR_ENTRIES, indicator_warmup_bars
    warmup = indicator_warmup_bars(body.entry_condition_type, body.entry_value)
    real_candles, warmup_candles, real_fail_reason = await _preview_real_candles(
        symbol, body.asset_class, body.days, warmup)

    params = PreviewParams(
        symbol=symbol,
        asset_class=body.asset_class,
        entry_condition_type=body.entry_condition_type,
        entry_value=body.entry_value,
        take_profit_pct=body.take_profit_pct,
        stop_loss_pct=body.stop_loss_pct,
        trailing_arm_pct=body.trailing_arm_pct,
        trailing_distance_pct=body.trailing_distance_pct,
        use_market_exit=body.use_market_exit,
        days=body.days,
        base_price=body.base_price,
        candles=real_candles,
        warmup_candles=warmup_candles,
    )
    result = simulate(params)
    payload = preview_to_dict(result)

    # ── 실일봉을 못 받았으면 숫자를 하나도 내지 않는다(§178) ─────────────────
    # ★자산군이 아니라 '실일봉 실패' 가 조건이다★ 앞의 국내선물·옵션 가드는
    # 자산군 하나를 닫았을 뿐이고, mock 낙하는 그 아래 층에 그대로 열려 있었다.
    # 지표 조건은 엔진이 이미 `data_source='none'` 으로 막지만(난수의 RSI 로
    # "진입!" 을 내면 없던 신호가 된다), **가격 조건은 mock 으로 떨어졌다.**
    # 2026-08-28 실측(`_preview_real_candles` → `simulate` 직접 호출):
    #   stock/999999(없는 종목코드) · price_below 340 · days=30 →
    #     entry_hit=True · entered_at=2026-07-29 · exit_reason=take_profit ·
    #     pnl_pct=+2.00 · daily 30봉.  us_stock/ZZZZQQ 도 같은 +2.00%.
    #   둘 다 실일봉 실패 사유는 "차트 데이터를 가져오지 못했습니다." 였는데,
    #   그 사유는 note 한 줄로만 달리고 **숫자는 그대로 나갔다.**
    # 그래서 상장폐지·거래정지 종목, 업비트에서 사라진 마켓, 시세 소스가 잠깐
    # 죽은 순간까지 전부 '7/29 진입 → 익절 +2.00%' 를 과거 성과로 받았다.
    # ★고객 기능을 뺏는 것이 아니다★ mock 은 화면에 노출된 기능이 아니라 시세
    # 실패 시의 대체물이다 — `base_price`(기준가만 넣고 감을 보는 입력)를 보내는
    # 클라이언트가 데스크톱·모바일 어디에도 없고(2026-08-28 전수 확인), 신버전
    # 화면 둘 다 이미 `data_source !== 'real'` 이면 숫자를 버린다
    # (`ScheduledStrategyPanel.tsx` · `scheduledPreviewGate.ts`). 즉 이 숫자를
    # 실제로 그리는 것은 **아직 업데이트를 못 받은 앱**뿐이다. 서버가 말해야 한다.
    if payload.get("data_source") == "mock":
        payload = preview_to_dict(PreviewResult(
            entry_hit=False, data_source="none",
            unavailable_reason="실제 일봉을 받지 못해 가격 조건을 판정할 수 없습니다.",
        ))

    if payload.get("data_source") == "none":
        # 지표 조건인데 판정할 수 없었다 — 숫자는 하나도 내지 않고 사유만 말한다.
        # '진입 미달성' 으로 보이면 **조건이 안 걸렸다**는 거짓말이 된다(§178).
        why = payload.get("unavailable_reason") or "판정할 수 없습니다"
        extra = f" (실일봉 실패: {real_fail_reason})" if real_fail_reason else ""
        # ★사실만 말하고 끝내지 않는다★ 지금까지 고객은 못 냈다는 것만 듣고
        # 종목코드를 고쳐야 하는지 잠시 뒤 다시 눌러야 하는지 몰라 같은 버튼을
        # 반복해 눌렀다. 사유 다섯 갈래를 '고칠 수 있는 것 / 기다리면 되는 것 /
        # 지원 안 하는 것' 으로 갈라 다음 행동을 한 문장 덧붙인다.
        # 모르는 사유면 빈 문자열이라 문장은 전과 똑같다(지어내지 않는다).
        action = preview_next_action(real_fail_reason)
        tail = f" {action}" if action else ""
        return {**payload, "note": f"미리보기를 낼 수 없습니다 — {why}{extra}{tail}"}
    if payload.get("data_source") == "real":
        span = ""
        if payload.get("first_date") and payload.get("last_date"):
            span = f" ({payload['first_date']} ~ {payload['last_date']})"
        how = ""
        if body.entry_condition_type in INDICATOR_ENTRIES:
            # 지표는 완성봉 종가로 판정하고 그 종가에 진입한 것으로 잡는다 —
            # 실시간 엔진은 장중 시세로 보므로 진입 시점이 다를 수 있다. 그 차이를
            # 말하지 않으면 고객은 미리보기 손익을 그대로 기대한다.
            how = (
                " 지표 신호는 **일봉 종가**로 판정하고 그 종가에 진입한 것으로 계산합니다 — "
                "실시간 엔진은 장중 시세로 보므로 진입 시점·가격이 다를 수 있습니다."
            )
        # ★재보지 못한 구간을 숨기지 않는다(§178)★ 앞봉이 모자라 판정하지 못한 봉을
        # 조용히 '조건 미성립' 에 섞으면, 고객은 안 재본 날까지 "안 걸렸다" 로 읽는다.
        gap = ""
        if payload.get("unjudged_days"):
            gap = (
                f" ★앞 {payload['unjudged_days']}봉은 지표를 만들 앞 일봉이 모자라 "
                "판정하지 못했습니다 — 그 구간은 '조건 미성립' 이 아니라 '안 재봄' 입니다.★"
            )
        note = (
            f"실제 일봉 {payload['candles_count']}봉{span}에 조건을 적용한 결과입니다.{how}{gap} "
            "과거 시세일 뿐 미래 수익을 보장하지 않으며, "
            "슬리피지·세금·수수료가 미반영됩니다."
        )
        return {**payload, "note": note}

    # 여기까지 오면 'real' 도 'none' 도 아니다 — 엔진이 새 갈래를 만든 것이다.
    # ★모르는 갈래에 숫자를 붙여 내보내지 않는다★ 예전 mock 안내문이 여기 있었고,
    # 그 문구가 숫자를 그대로 통과시켰다.
    return {
        **preview_to_dict(PreviewResult(
            entry_hit=False, data_source="none",
            unavailable_reason="미리보기 결과를 판정할 수 없습니다.",
        )),
        "note": "미리보기를 낼 수 없습니다 — 미리보기 결과를 판정할 수 없습니다.",
    }


# ── 심볼 ↔ 자산군 대조 ────────────────────────────────────────────────────
#
# `classify_symbol` 이 **확신하는** 세 자산군만 본다(국내주식·해외주식·코인 원화마켓).
# 모르는 모양(BTC/USDT · BRK.B · 00088K 같은 신형우선주 · 선물옵션 코드)은
# None 으로 떨어지고 **통과시킨다** — 판정 못 하는 것을 막으면 멀쩡한 등록이
# 죽는다. 어긋난다고 확신할 때만 거절한다.
_CLASSIFY_TO_ASSET_CLASS = {
    "stock": "stock",
    "us_stock": "us_stock",
    "coin": "crypto",
}
#: 이 파일의 400 사유문이 쓰는 자산군 이름. ★세 칸뿐이다★ — 아래 `_ac_label` 이
#: 나머지를 자산군 이름 한 벌(`services/asset_class_label`)에게 넘긴다.
_ASSET_CLASS_LABEL = {
    "stock": "국내주식",
    "us_stock": "해외주식",
    "crypto": "코인(원화마켓)",
}


def _ac_label(ac: str) -> str:
    """자산군 이름. 위 세 칸에 없으면 **이름 한 벌**에게 묻는다(id 를 적지 않는다).

    ★고친 결함(2026-10-02 · 소스로 셌다 · 추측 0건)★ 종전에는 세 칸짜리 표에
    `.get(ac, ac)` 로 물어 **없으면 내부 id 를 그대로** 사유문에 넣었다. 그런데
    `_finq_condition_guard` 의 400 은 ★그 세 칸 밖일 때만★ 터진다
    (`_FINQ_CONDITION_ASSET_CLASSES` 가 그 세 칸과 **같은 셋**이다) — 즉 그 줄을
    읽는 고객은 ★100% 영문 토큰★ 을 읽었다. 실측 ::
      spot→`spot` · futures→`futures` · kr_futures→`kr_futures` · kr_options→`kr_options`
    조건검색식을 고르고 「코인 선물」 계좌를 고른 고객은 「조건검색식 진입은
    **futures** 자산군에서는 아직 지원하지 않습니다」 를 받았다.

    ★새 말을 0글자 지었다★ 네 이름은 백엔드가 이미 가진 한 벌 그대로다
    (`ASSET_CLASS_NAMES` — PC·폰 `assetClassLabel.ts` 와 같은 일곱 칸·같은 글자).
    ★위 세 칸은 한 글자도 안 바뀐다★ `crypto` 의 「코인(원화마켓)」 은 이 파일의
    다른 사유문(`_symbol_asset_class_guard`)·모의투자 화면
    (`paper_trading_service.py:53`)과 같은 글자라 그대로 둔다 — 한 벌로 모으는 일은
    그 화면을 실제로 재는 회차가 한다.
    ★모르는 값은 그래도 지어내지 않는다(§178)★ 한 벌에도 없으면 받은 값을 그대로 적는다.
    """
    from app.services.asset_class_label import asset_class_label

    key = (ac or "").strip()
    return _ASSET_CLASS_LABEL.get(key) or asset_class_label(key)
def scheduled_shares_below_one_reason(
    asset_class: Optional[str], size_type: Optional[str], size_value: float,
    split_buy_count: Optional[int] = 1,
) -> Optional[str]:
    """‹수량› 사이즈가 **엔진에서 0 으로 내려가는 값**이면 그 사유를 돌려준다. 아니면 None.

    ★왜 등록에서 막는가 — 조건에 닿는 날까지 아무 말도 못 듣는다★
    엔진은 `entry_size_type == 'shares'` 면 `qty = size_value` 를 그대로 쓰고,
    주식류·국내 파생(`_STOCK_LIKE`)은 그 뒤 `int(qty)` 로 **내린다**
    (`scheduled_strategy_engine._calc_qty`). 그래서 `0.5` 는 `0` 이 되고
    `if qty > 0` 에서 걸려 ★주문이 한 건도 안 나간다★. 그 까닭
    (`_qty_zero_reason`)이 카드에 적히는 것은 ★조건이 도달한 뒤★ 라서,
    `price_below` 로 걸어 둔 고객은 그 날까지 「감시중」 만 읽는다 —
    등록은 성공했고 카드는 서 있는데 주문 0건으로 지나간다.

    ★막는 것은 가격과 무관하게 0 이 되는 하나뿐이다(§178)★ `krw`·`usdt`·
    `percent_balance` 는 ÷현재가 라서 0 이 될지 ★등록 시점에 알 수 없다★ —
    모르는 것을 막지 않는다. `shares` 만 등록 시점에 확정이다.

    ★★두 번째 — 분할매수가 그 1 미만을 «만든다»(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊆)★★
    `split_buy_count > 1` 이면 진입은 `_execute_entry` 가 ★아니라★
    `_split_buy_tranche` 하나로만 간다(`scheduled_strategy_engine.py:4479`).
    그 함수는 ★사이즈를 횟수로 나눈다★ — `tranche_size = entry_size_value / count`
    (`:3495`) · 나머지를 마지막 조각에 몰아주는 줄은 ★0줄★ 이다. 그 몫이 다시
    `_calc_qty` 로 가고 `shares` 는 `qty = size_value` 그대로이므로, 주식류·국내
    파생은 `int()` 가 그것을 내린다 ⇒ ★`수량 ÷ 횟수 < 1` 이면 모든 조각이 0★ 이다.
    실측 ⟨국내주식 · 수량 3주 · 분할매수 5회⟩ → 조각마다 `0.6` → `int` → `0` →
    `if qty > 0` 에서 걸려 ★주문 0건★ · DB 를 안 건드리고 돌아가므로 `split_buy_done`
    도 그대로고 상태는 `pending_entry` ⇒ 카드는 ★「감시중」 으로 영영 선다.★
    종전 그물은 `size_value` 자체만 봤으므로 `3` 은 ★1 이상이라 통과했다.★

    ★나누는 셈을 여기서만 센다(§178)★ 「횟수 이상」 이 아니라 ★`v / count < 1`★ 로
    센다 — 엔진이 그 순서로 세기 때문이다(소수 사이즈 `2.5주 ÷ 2회 = 1.25` 는
    통과해야 하고, 실제로 엔진도 `int(1.25) = 1` 로 주문을 낸다).

    ★상한은 세지 않는다★ 큰 수량은 증거금 계좌에서 실제로 체결된다. 지어낸
    규칙을 걸지 않는다.

    PC 화면이 같은 값을 같은 말로 막는다 — `lib/scheduledEntry.scheduledEntrySizeError`
    (조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ). 여기는 ★화면이 없는 길★(폰·어드민·웹훅·API 직호출)의
    그물이다.
    """
    if (size_type or "").strip().lower() != "shares":
        return None
    if (asset_class or "").strip().lower() not in _STOCK_LIKE:
        return None
    try:
        v = float(size_value)
    except (TypeError, ValueError):
        return None
    # 0 이하는 이 파일의 **종전 그물**이 먼저 잡는다(「진입 사이즈는 0보다 커야 합니다.」) —
    # 그 문구를 바꾸지 않기 위해 여기서는 0 초과만 본다.
    if v <= 0:
        return None
    unit = asset_class_qty_unit(asset_class)
    # 「0주 으로」 가 아니라 「0주로」 · 「0계약으로」 — 받침을 보고 조사를 고른다.
    #   한글 음절은 (코드 - 0xAC00) % 28 == 0 일 때 받침이 없다.
    last = unit[-1]
    josa = "으로" if (0xAC00 <= ord(last) <= 0xD7A3 and (ord(last) - 0xAC00) % 28) else "로"
    if v < 1:
        # ★종전 문장 — 0글자 바뀜★ PC·폰 사본(`scheduledEntrySizeError`)과 대조된다
        #   (`scripts/check_qty_text_parity.py`). 여기를 손대면 세 기기가 갈라진다.
        return (
            f"수량은 1{unit} 이상이어야 합니다 — 1{unit} 미만은 0{unit}{josa} 내려가 "
            f"조건에 닿아도 진입하지 않습니다."
        )
    # ── 분할매수가 그 1 미만을 만드는 회 ───────────────────────────────────
    try:
        count = int(split_buy_count or 1)
    except (TypeError, ValueError):
        # 못 읽은 횟수를 지어내 막지 않는다 — 스키마(`int`)가 먼저 422 로 잡는다.
        return None
    if count <= 1 or v / count >= 1:
        return None
    return (
        f"수량은 분할매수 횟수 이상이어야 합니다(최소 {count}{unit}) — "
        f"{_qty_num(v)}{unit} ÷ {count}회 = 한 조각 {_qty_num(v / count)}{unit}이고, "
        f"1{unit} 미만인 조각은 0{unit}{josa} 내려가 조건에 닿아도 한 조각도 "
        f"진입하지 않습니다."
    )


def scheduled_amount_zero_qty_reason(
    asset_class: Optional[str], size_type: Optional[str], size_value: float,
    entry_condition_type: Optional[str], entry_value: float,
    split_buy_count: Optional[int] = 1,
) -> Optional[str]:
    """금액 사이즈가 ‹가격이상› 에서 **발화 가격과 무관하게 0주가 되는 값**이면 그 사유.

    ★왜 서버에도 두는가 — 화면이 없는 길엔 그물이 0개였다(2026-10-03 · ㊌)★
    형제 `scheduled_shares_below_one_reason` 은 `shares` 만 센다. 그 함수의 주석이
    스스로 적어 둔 대로 `krw`·`usdt` 는 ÷현재가 라서 보통은 등록 시점에 0 이 될지
    알 수 없다 — ★그런데 ‹가격이상› 한 조건만은 알 수 있다★. PC·폰 화면은 이것을
    이미 막는다(`lib/scheduledEntry.scheduledEntryAmountZeroQtyError` ·
    조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊄·㊅·㊉) — ★서버엔 한 줄도 없었다★. 그래서 웹훅 등록·
    웹훅 발화·API 직호출·어드민으로 들어온 고객은 「등록 완료」 를 받고, 외부 신호가
    와도 ★주문 0건★ 으로 지나갔다.

    ★★등록하는 순간 이미 증명된다(§178 — 추측 0건 · 근거는 전부 소스)★★
      ⑴ ‹가격이상› 의 발화 조건은 `current_price >= entry_value` 다
         (`scheduled_strategy_engine._entry_met_sync:401`) ⇒ ★체결가는 진입 가격 이상★.
      ⑵ 금액 단위(`krw`·`usdt`)의 수량은 `qty = size_value / current_price` 다
         (`_calc_qty:1787`) — 가격이 커질수록 수량은 ★작아진다★.
      ⑶ 주식류·국내 파생(`_STOCK_LIKE`)은 그 뒤 `int(qty)` 로 내린다(`:1812`).
    그러므로 ★사이즈 < 진입 가격★ 이면 `qty < 1` 이고 `int()` 가 0 으로 내린다 —
    ★어떤 가격에 발화해도 주문 0건★ 인데 카드는 「감시중」 으로 선다.

    ★분할매수 회는 엔진이 사이즈를 횟수로 «나눈» 뒤 센다★ `tranche_size =
    entry_size_value / count`(`_split_buy_tranche:3495`) — 나머지를 마지막 조각에
    몰아주는 줄은 0줄이다. 그래서 참 문턱은 ★`사이즈 ÷ 횟수 < 진입 가격`★ 이다
    (「횟수 × 가격 이상」 이 아니다 — `140,001원 ÷ 2회 = 70,000.5` 는 `int` 가 1 을
    남기므로 ★실제로 나간다★).

    ★막지 않는 것(§178)★
      · ‹가격이하›(`price_below`) — 체결가가 진입 가격 ★이하★ 라 수량이 오히려 커진다.
      · RSI·MA·MACD·볼린저·`market`·`finq_condition` — 발화 가격을 등록 시점에 모른다.
      · 코인·글로벌(`crypto`·`spot`·`futures`) — `int()` 가 없어 소수 수량이 그대로 나간다.
      · `shares`·`percent_balance` — 앞은 형제 함수가, 뒤는 ÷잔고 라서 모른다.
      · 0 이하·못 읽은 값 — 이 파일의 종전 그물(「진입 사이즈는 0보다 커야 합니다.」)이
        먼저 잡는다. 같은 회에 두 마디를 하지 않는다.
    """
    st = (size_type or "").strip().lower()
    if st not in ("krw", "usdt"):
        return None
    if (entry_condition_type or "").strip().lower() != "price_above":
        return None
    if (asset_class or "").strip().lower() not in _STOCK_LIKE:
        return None
    try:
        amount = float(size_value)
        trigger = float(entry_value)
    except (TypeError, ValueError):
        return None
    if amount <= 0 or trigger <= 0:
        return None
    try:
        count = int(split_buy_count or 1)
    except (TypeError, ValueError):
        # 못 읽은 횟수를 지어내 막지 않는다 — 스키마(`int`)가 먼저 422 로 잡는다.
        return None
    if count < 1:
        count = 1
    per = amount / count
    if per >= trigger:
        return None
    unit = asset_class_qty_unit(asset_class)
    label = _amount_unit_label(st, asset_class)
    josa = _zero_qty_josa(unit)
    # ★PC·폰 사본과 같은 문장이다★ `scheduledEntryAmountZeroQtyError` —
    #   갈라지면 같은 값을 두고 화면과 서버가 다른 말을 한다.
    if count > 1:
        return (
            f"사이즈는 분할매수 횟수 × 진입 가격보다 커야 합니다 — "
            f"{_qty_num(trigger)}{label} 이상에서 체결되는데 "
            f"{_qty_num(amount)}{label} ÷ {count}회 = 한 조각 {_qty_num(per)}{label} 이면 "
            f"수량이 1{unit} 미만이 되어 0{unit}{josa} 내려가 조건에 닿아도 "
            f"한 조각도 진입하지 않습니다."
        )
    return (
        f"사이즈는 진입 가격보다 커야 합니다 — "
        f"{_qty_num(trigger)}{label} 이상에서 체결되므로 "
        f"{_qty_num(amount)}{label} 이면 수량이 1{unit} 미만이 되어 "
        f"0{unit}{josa} 내려가 조건에 닿아도 진입하지 않습니다."
    )


def _amount_unit_label(size_type: str, asset_class: Optional[str]) -> str:
    """금액 사이즈 칸의 단위 글자 — ★PC `dcaSizeUnit`/`foreignUnit` 과 같은 답★.

    `krw`→「원」 · `usdt`→ 해외주식은 「USD($)」, 나머지는 「USDT」
    (`alpha-desktop/src/lib/dcaPreviewText.ts`). 새 낱말을 0글자 지었다 — 화면이
    칸 옆에 이미 찍고 있는 그 글자다.
    """
    if size_type == "krw":
        return "원"
    return "USD($)" if (asset_class or "").strip().lower() == "us_stock" else "USDT"


def _zero_qty_josa(unit: str) -> str:
    """「0주로」·「0계약으로」 — 받침을 보고 조사를 고른다.

    형제 `scheduled_shares_below_one_reason` 안의 같은 두 줄을 이것으로 바꾸지
    않았다 — 그 함수의 문장은 PC·폰 사본과 ★한 글자도 달라서는 안 되고★
    (`scripts/check_qty_text_parity.py`) 본문을 건드릴 이유가 0건이다.
    """
    last = unit[-1] if unit else ""
    return "으로" if (last and 0xAC00 <= ord(last) <= 0xD7A3 and (ord(last) - 0xAC00) % 28) else "로"


def _qty_num(v: float) -> str:
    """수량을 고객이 읽는 꼴로 — 「3주」(`3.0주` 아님) · 「0.6주」 · 「0.4286주」.

    자리수를 4 로 끊는 것은 엔진이 0 사유에 적는 꼴(`{raw:.4f}`)과 ★같은 자리수★ 다
    (`scheduled_strategy_engine._calc_qty`) — 두 문장이 같은 값을 다르게 적지 않는다.
    """
    s = f"{v:,.4f}".rstrip("0").rstrip(".")
    return s or "0"


def scheduled_immediate_tp_exit_reason(
    take_profit_pct: Optional[float],
    auto_hold_enabled: Optional[bool] = False,
) -> Optional[str]:
    """목표 수익률(TP)이 **음수**면 진입 직후 곧바로 「익절」 로 전량 청산되는 사유.

    ★형제들과 같은 병이지만 0주가 아니라 «즉시 왕복» 이다(2026-10-03)★
    앞 조각들(`scheduled_shares_below_one_reason` ·
    `scheduled_amount_zero_qty_reason`)이 막은 것은 ★조건에 닿아도 주문 0건★ 인
    값이었다. 이것은 반대다 — ★주문이 두 건 나간다★: 산 뒤 다음 점검에 그대로
    팔린다. 고객 돈으로 수수료·스프레드만 나가고, 카드·알림은 「익절」 이라 적는다.

    ★★등록하는 순간 이미 증명된다(§178 — 추측 0건 · 근거는 전부 소스)★★
      ⑴ 엔진의 익절 문은 `if change_pct >= (strategy.take_profit_pct or 999)` 다
         (`scheduled_strategy_engine._check_exit_condition:783`) — ★손절과 달리
         `abs()` 가 없다★(손절은 `-abs(...)` · `:792`).
      ⑵ `change_pct = (current_price - entry) / entry * 100` 이고 진입 체결 직후
         그 값은 ★0 근처★ 다 ⇒ 음수 문턱은 ★첫 점검에서 이미 참★ 이다.
      ⑶ 참이면 `_execute_exit(..., "take_profit")` 로 ★남은 전량★ 이 나간다
         (`:4702~4708` · 분할매도를 켰으면 조각으로).
      ⑷ `recursive` 를 켠 전략은 청산 뒤 `_maybe_recurse` 가 재무장하므로
         ★매수→즉시 매도★ 를 만료까지 되풀이한다.
    같은 꼴의 실손실 왕복을 이 파일은 이미 한 줄로 막고 있다 —
    「종가매수와 종가매도는 함께 사용할 수 없습니다」(같은 종가 창의 매수→즉시 청산).

    ★왜 서버에 두는가 — 화면이 없는 길엔 그물이 0개다★
    PC 예약매매 폼은 이 값을 ★말로만★ 알린다(`lib/exitGate.exitGateNotes` 의
    `tp_negative` — 그 파일은 스스로 「이 파일은 문구만 만든다」 고 적어 두었고
    `onSubmit` 에는 이 판정이 0줄이다). 스키마도 `take_profit_pct: float = 2.0` 로
    ★`ge=` 가 없다★(이웃 `half_sell_pct`·`hold_line_pct` 는 `ge=0.1`). 그래서
    웹훅 등록·웹훅 발화·API 직호출·어드민은 ★-5 를 그대로 저장★ 한다.

    ★막지 않는 것(§178)★
      · `0`·빈칸·못 읽은 값 — 엔진의 `or 999` 가 걸려 익절이 ★영원히 평가되지
        않는다★. 즉시 청산이 아니라 «안 걸림» 이고, 보유선(`hold_line_pct`)만으로
        끊겠다는 고객이 실제로 있다. 그 자리는 PC·폰이 이미 말로 알린다(`tp_off`).
      · 음수 ★손절★ — 엔진이 `-abs()` 로 부호를 붙여 ★같은 크기로 돈다★.
        고칠 것이 0줄이다(`exitGate` 의 `sl_negative` 가 말로 알린다).
      · ★자동보유선(`auto_hold_enabled`)을 켠 회★ — 엔진이 그 가지에서
        `return` 으로 ★정규 매도 로직을 통째로 건너뛴다★(`:4682`) ⇒ 음수 TP 는
        한 번도 읽히지 않는다. 읽히지 않는 값으로 등록을 죽이지 않는다.
      · 상한 — 「TP 1000%」 는 «안 걸릴 뿐» 이고 실손실이 아니다. 지어낸 규칙을
        걸지 않는다.
    """
    if auto_hold_enabled:
        return None
    try:
        tp = float(take_profit_pct)
    except (TypeError, ValueError):
        # 못 읽은 값을 지어내 막지 않는다 — 스키마(`float`)가 먼저 422 로 잡는다.
        return None
    if tp >= 0:
        return None
    return (
        f"목표 수익률(TP)은 0보다 커야 합니다 — {_qty_num(tp)}% 처럼 음수로 두면 "
        f"진입 직후 수익률이 그 값을 이미 넘어서 첫 점검에 곧바로 「익절」 로 "
        f"전량 청산됩니다(수수료만 나가는 왕복입니다). 부호 없이 2 처럼 입력하세요."
    )


def scheduled_inverted_trailing_reason(
    trailing_arm_pct: Optional[float],
    trailing_distance_pct: Optional[float],
    auto_hold_enabled: Optional[bool] = False,
) -> Optional[str]:
    """트레일링 **거리**가 음수면 트레일링이 거꾸로 돌아 발동하는 순간 전량 청산되는 사유.

    ★형제 `scheduled_immediate_tp_exit_reason` 과 같은 병이다 — «주문 0건» 이 아니라
    «주문 2건» 이다(2026-10-03)★ 앞 조각들이 막은 것은 조건에 닿아도 주문이 안 나가는
    사이즈였고, ㊎ 가 막은 것은 음수 TP 였다. 같은 폼의 ★바로 아래 칸★ 에 같은 꼴이
    하나 더 남아 있었다.

    ★★등록하는 순간 이미 증명된다(§178 — 추측 0건 · 근거는 전부 소스)★★
      ⑴ 엔진의 트레일링 문은 세 줄이다
         (`scheduled_strategy_engine._check_exit_condition:796~801`) —
         `if strategy.trailing_arm_pct and strategy.trailing_distance_pct and high_price > 0:`
         `    if gain_pct >= strategy.trailing_arm_pct:`
         `        trail_floor = high_price * (1 - strategy.trailing_distance_pct / 100)`
         `        if current_price <= trail_floor: return "trailing_stop"`
      ⑵ 거리가 음수면 `trail_floor = high × (1 + |거리|/100)` 이라 ★그 선이 고점보다
         위★ 에 놓인다. `high_price` 는 그 전략의 고점이므로 `current_price <= high`
         이고, 따라서 `current_price <= trail_floor` 는 ★항상 참★ 이다.
      ⑶ 즉 거리는 ★한 번도 읽히지 않는 것과 같고★, 발동(`arm`)에 닿는 첫 점검에
         `"trailing_stop"` 이 그대로 돌아가 ★남은 전량★ 이 나간다(`:4702~`).
         고객이 사려던 것은 「고점 대비 N% 떨어지면 끊기」 인데 ★그 N 이 어떤 값이어도
         트레일링은 한 번도 트레일하지 않는다.★
      ⑷ 발동까지 음수인 회는 `gain_pct >= arm` 이 진입 직후부터 참이라
         ★사자마자 전량 청산★ 이다 — 고객 돈으로 수수료만 나가는 왕복이고,
         `recursive` 를 켠 전략은 `_maybe_recurse` 가 재무장해 만료까지 되풀이한다.

    ★왜 서버에 두는가 — 화면이 없는 길엔 그물이 0개다★
    PC·폰 폼은 이 값을 ★말로만★ 알린다(`lib/trailingGate.trailingGateNote` 의
    `inverted_distance` — 그 파일도 형제 `exitGate` 처럼 스스로 「이 파일은 문구만
    만든다」 고 적어 두었다). 스키마도 `trailing_distance_pct: Optional[float] = None`
    으로 ★`ge=` 가 없다★(이웃 `half_sell_pct`·`hold_line_pct` 는 `ge=0.1`). 그래서
    웹훅 등록·웹훅 발화·API 직호출·어드민은 ★-2 를 그대로 저장★ 한다.

    ★막지 않는 것(§178)★
      · ★발동이 0·빈칸·못 읽은 값★ — 엔진의 `and` 게이트가 트레일링을 ★통째로
        끄므로 거리를 한 번도 읽지 않는다.★ 읽히지 않는 값으로 등록을 죽이지 않는다.
      · ★거리가 0·빈칸★ — 같은 `and` 게이트로 트레일링이 꺼진다. 「안 걸림」 이고
        즉시 청산이 아니다(형제가 TP 0 을 막지 않는 것과 같은 까닭). PC·폰이
        이미 말로 알린다(`trailingGateNote` 의 `off`).
      · ★발동만 음수(거리는 양수)★ — 그때 트레일링은 ★실제로 돈다★. 진입 직후부터
        발동해 「고점 대비 거리%」 손절로 도는 것이고, 이것은 지어낸 결함이 아니라
        그 설정대로 도는 동작이다. PC·폰이 말로 알린다(`negative_arm`).
      · ★자동보유선(`auto_hold_enabled`)을 켠 회★ — 엔진이 그 가지 끝에서
        `return` 으로 ★정규 매도 로직을 통째로 건너뛴다★
        (`:4683` 「자동보유선 관리 중 — 정규 매도 로직 스킵」) ⇒ `_check_exit_condition`
        이 한 번도 불리지 않아 트레일링도 읽히지 않는다. 형제 TP 그물과 같은 까닭이다.
      · ★상한★ — 「거리 500%」 는 «안 걸릴 뿐» 이고 실손실이 아니다. 지어낸 규칙을
        걸지 않는다.
    """
    if auto_hold_enabled:
        return None
    try:
        arm = float(trailing_arm_pct)
        dist = float(trailing_distance_pct)
    except (TypeError, ValueError):
        # 못 읽은 값(`None` 포함)을 지어내 막지 않는다 — 엔진의 `and` 게이트가 끈다.
        return None
    if arm == 0 or dist >= 0:
        return None
    return (
        f"트레일링 거리는 0보다 커야 합니다 — {_qty_num(dist)}% 처럼 음수로 두면 "
        f"고점에서 내려오는 선이 고점보다 위에 놓여 트레일링이 거꾸로 돕니다"
        f"(발동 수익률에 닿는 순간 곧바로 남은 전량이 청산됩니다). "
        f"부호 없이 0.3 처럼 입력하세요."
    )


def scheduled_close_time_ignored_reason(
    asset_class: Optional[str],
    sell_at_close: Optional[bool] = False,
    buy_at_close: Optional[bool] = False,
) -> Optional[str]:
    """종가매수·종가매도를 **국내주식이 아닌 계좌**에 걸면 엔진이 그 값을 읽지 않는 사유.

    ★형제 넷과 같은 가족이고, 막는 까닭은 «주문 0건»·«주문 2건» 이 아니라
    ★고객이 산 규칙 자체가 돌지 않는다★ 는 것이다(2026-10-03)★
    ㊁·㊆ 가 막은 것은 조건에 닿아도 주문이 0건인 사이즈였고, ㊎·㊑ 가 막은 것은
    사자마자 전량 청산되는 음수였다. 이것은 ★켜 둔 토글이 통째로 무동작★ 인 회다.

    ★★등록하는 순간 이미 증명된다(§178 — 추측 0건 · 근거는 전부 소스)★★
      ⑴ 엔진의 종가매도 문은 자산군을 본다 —
         `if (strategy.sell_at_close and strategy.asset_class == "stock"`
         `        and _is_past_close_kst(strategy.close_time_kst)):`
         (`scheduled_strategy_engine.py:4631`) ⇒ 국내주식이 아니면 `close_time` 청산은
         ★한 번도 평가되지 않는다.★ 「마감에 전량 청산」 이 규칙의 전부인 데이트레이딩
         설정으로 등록한 고객은 ★밤을 넘겨 그대로 들고 간다★(저장된 익절·손절만 돈다).
      ⑵ 종가매수 문도 같은 자리에서 자산군을 본다 —
         `if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":`
         (`:4332`) ⇒ 국내주식이 아니면 ★마감 창(마감~+15분)★ 갈래로 가지 않고
         보통 진입 조건 평가로 그대로 흘러간다. 고객이 산 것은 「마감 때 산다」 인데
         ★조건이 맞는 아무 시각★ 에 들어간다.
      ⑶ ★게다가 주문 종류만은 바뀐다★ `_entry_ot = "market" if
         getattr(strategy, "buy_at_close", False) else "limit"`(`:2288`) — 이 줄엔
         자산군 갈림이 ★0줄★ 이다. 그래서 비-국내주식 회는 ⟪마감에 사지도 않으면서
         지정가가 시장가로 바뀐⟫ 채 진입한다. 고객이 고른 것 둘 중 ★하나도 맞지 않는다.★
      ⑷ ★서버 그물이 0줄이었다★ 스키마는 `sell_at_close: bool = False` ·
         `buy_at_close: bool = False` 로 자산군을 보지 않고(`:136`·`:138`),
         공용 등록 로직에도 이 갈림이 0줄이었다. 있는 갈림은 ★둘이 동시에 켜진 회★
         하나뿐이다(「함께 사용할 수 없습니다」) — 그 문장은 0글자도 안 바뀐다.

    ★왜 서버에 두는가 — 화면이 없는 길엔 그물이 0개다★
    PC·폰 폼은 이미 ★스스로★ 막는다(국내주식이 아니면 토글을 0픽셀로 두고
    `isStock && sellAtClose`(`StrategyForm.tsx:874`) ·
    `assetClass === 'stock' ? sellAtClose : false`(`scheduled-new.tsx:1080`) 로
    ★거짓을 실어 보낸다★). 그래서 두 폼은 이 그물에 ★한 번도 걸리지 않는다.★
    걸리는 길은 ★화면이 없는 길★ 이다 — ⒜ 웹훅 등록(`/api/webhooks` ·
    `strategy_config` 화이트리스트에 `sell_at_close`·`buy_at_close` 가 둘 다 있다 ·
    `marketplace.STRATEGY_SETTING_FIELDS`) · ⒝ 웹훅 발화 · ⒞ API 직호출 · ⒟ 어드민.
    ★웹훅은 이 사실을 들을 자리가 끝까지 0곳이다★ 목록에 뜨는 ⚠ 고지
    (`sellAtCloseSaved.ts` 의 `ignored`)는 ★전략 행이 생긴 뒤★ 에만 읽히는데,
    웹훅은 발화할 때까지 전략 행이 없다 — 받는 것은 「등록 완료」 하나다.

    ★막지 않는 것(§178)★
      · ★국내주식(`stock`)★ — 그 계좌에서는 둘 다 ★실제로 돈다.★
      · ★둘 다 꺼진 회★ — 엔진이 두 갈래 안에서만 `close_time_kst` 를 읽으므로
        마감 시각은 아무 일도 하지 않는다. 읽히지 않는 값으로 등록을 죽이지 않는다.
      · ★자산군을 못 읽은 회★ — 빈 값·`None` 을 지어내 막지 않는다. 자산군 정합
        검증(인스턴스 대조)이 먼저 말한다.
      · ★`close_time_kst` 자체★ — 그 값이 무엇이든 국내주식이면 돌고 아니면 안 돈다.
        시각으로는 가르지 않는다.
    """
    if (asset_class or "").strip() == "stock":
        return None
    label = _ac_label(asset_class or "")
    if not (asset_class or "").strip():
        # 못 읽은 자산군을 지어내 막지 않는다 — 인스턴스 정합 검증이 먼저 말한다.
        return None
    if sell_at_close:
        return (
            f"종가청산(장 마감 전량 청산)은 국내주식에서만 돕니다 — "
            f"{label} 계좌로 등록하면 엔진이 그 설정을 읽지 않아 마감 시각이 지나도 "
            f"청산되지 않고, 저장된 익절·손절로만 청산됩니다. "
            f"종가청산을 끄고 등록하세요."
        )
    if buy_at_close:
        return (
            f"종가매수(장 마감 시각 시장가 진입)는 국내주식에서만 돕니다 — "
            f"{label} 계좌로 등록하면 엔진이 마감 창을 보지 않고 진입 조건이 맞는 "
            f"아무 시각에 들어가며, 주문만 지정가에서 시장가로 바뀝니다. "
            f"종가매수를 끄고 등록하세요."
        )
    return None


#: 지표 진입 조건의 **고객이 읽는 이름**. ★새 낱말을 0글자 지었다★ 네 말은
#: 엔진 `_recent_closes` 의 주석이 이미 쓰는 그 네 글자다("RSI·MACD·이동평균·볼린저").
#: PC·폰 카드(`scheduledEntryLabel`)도 같은 말로 적는다 — 「MACD 골든크로스」·
#: 「볼린저 하단 터치」. 사유문은 ‹무엇을 걸었는가› 를 그 말로 되돌려준다.
_INDICATOR_ENTRY_LABEL = {
    "rsi_below": "RSI",
    "macd_cross_up": "MACD",
    "ma_cross_up": "이동평균",
    "bb_lower": "볼린저",
}


def scheduled_indicator_no_candles_reason(
    asset_class: Optional[str],
    entry_condition_type: Optional[str],
) -> Optional[str]:
    """지표 진입 조건을 **일봉 소스가 없는 계좌**에 걸면 엔진이 영영 발동하지 않는 사유.

    ★형제 다섯과 같은 가족이고, 이것은 ㊓(종가 토글)와 같은 병이다 —
    «주문 0건» 이 아니라 ★고객이 산 규칙 자체가 한 번도 평가되지 않는다★ (2026-10-03)★

    ★★등록하는 순간 이미 증명된다(§178 — 추측 0건 · 근거는 전부 소스)★★
      ⑴ 엔진은 지표 넷을 종가 시계열로 판정한다 —
         `_INDICATOR_ENTRIES = {"rsi_below","macd_cross_up","ma_cross_up","bb_lower"}`
         (`scheduled_strategy_engine.py:489`) · `_entry_met` 는 그 넷에 대해
         `_recent_closes(...)` 를 부르고 ★못 받으면 「지표 판정 보류」 로그 한 줄을
         남기고 False★ 다(`:556~563`). 폴링마다 같은 줄이고 ★영원히 False★ 다.
      ⑵ `_recent_closes` 가 종가를 조달하는 길은 ★셋뿐★ 이다(`:407~460`) ::
         ⒜ `asset_class in ("stock","us_stock")` → FinanceDataReader ·
         ⒝ 브로커 어댑터의 `get_candles`/`get_ohlcv`/`fetch_ohlcv` ·
         ⒞ `_daily_closes_via_chart` → `PREVIEW_CHART_MARKET[asset_class]`.
      ⑶ ⒝ 는 ★0건★ 이다 — `app/adapters`·`app/services` 전 모듈에 그 세 메서드를
         구현한 클래스가 없다(실측 2026-10-03 · grep 0건 · 2026-08-27 실측과 같다).
      ⑷ ⒞ 의 표에는 다섯 칸뿐이다 — `stock·us_stock·crypto·spot·futures`
         (`PREVIEW_CHART_MARKET`). ★`kr_futures`·`kr_options` 는 없다★ 그래서
         `_daily_closes_via_chart` 가 첫 줄에서 `None` 을 돌려준다(그 함수의 주석이
         스스로 「일봉 소스가 없는 자산군(국내 선물·옵션)은 매핑에 없으므로
         None(진입 보류)」 이라고 적어 두었다).
      ⑸ ⇒ ★국내 선물·옵션 계좌에 지표 조건을 걸면 어떤 종목·어떤 임계값이어도
         엔진이 한 번도 판정하지 못하고★, 전략은 만료까지 `pending_entry` 로 앉아
         있다 — 카드는 그동안 「감시중」 이다. 주문은 0건이고, 그 까닭을 들을 자리가
         ★만료 날까지 0곳★ 이다.
      ⑹ ★서버 그물이 0줄이었다★ 스키마 `entry_condition_type` 의 pattern 은 지표
         넷을 전부 받고(`:105`) 자산군을 보지 않는다. 공용 등록 로직에도 이 갈림이
         0줄이었다 — `_entry_value_guard` 는 ‹값› 만 보고 ‹계좌› 를 보지 않는다.

    ★같은 고객이 미리보기에서는 이미 거절을 받는다★ `/preview` 는 국내 선물·옵션을
    통째로 막는다(`_kr_derivative_block_reason` — 「과거 일봉을 받아올 곳이 없어」).
    즉 서버는 ★이 계좌에 일봉이 없다는 것을 이미 알고 말하고 있었는데★, 바로 그
    사실에 기대는 등록만 「등록 완료」 를 돌려줬다.

    ★왜 자산군 표를 여기 다시 적지 않는가★ 판정의 근거는 ★엔진이 실제로 보는 그 표★
    (`PREVIEW_CHART_MARKET`)다. 사본을 만들면 일봉 소스가 하나 늘 때 한쪽만 고쳐져
    ⟪되는데 막는⟫ 또는 ⟪안 되는데 통과⟫ 로 갈린다. 조건 집합도 같은 까닭으로
    엔진·미리보기가 공유하는 `INDICATOR_ENTRIES` 한 벌을 그대로 부른다.

    ★막지 않는 것(§178)★
      · ★일봉이 오는 다섯 자산군★ — `stock`·`us_stock`(FDR) ·
        `crypto`·`spot`·`futures`(`_chart_impl`). 그 계좌에서는 지표가 ★실제로 돈다.★
      · ★지표가 아닌 조건★ — `price_below`·`price_above`·`market` 은 현재가만 보고
        (`_check_entry_condition`) 국내 선물·옵션도 `get_quote` 로 현재가가 온다
        (`_get_current_price` 가 그 둘을 포함한다 `:359`). 실제로 도는 길을 막지 않는다.
      · ★`finq_condition`·`condition_search`★ — 종가 시계열이 아니라 조건검색
        엔진으로 간다(`_condition_entry_met`). `_finq_condition_guard` 가 자산군을
        따로 본다 — 그 문장은 0글자도 안 바뀐다.
      · ★자산군을 못 읽은 회★ — 빈 값·`None` 을 지어내 막지 않는다. 인스턴스 정합
        검증이 먼저 말한다.
      · ★모르는 조건★ — 표에 없는 이름은 지표라고 단정하지 않는다(스키마가 먼저 422).
    """
    ac = (asset_class or "").strip()
    t = (entry_condition_type or "").strip()
    if not ac or not t:
        # 못 읽은 값을 지어내 막지 않는다 — 스키마·인스턴스 정합 검증이 먼저 말한다.
        return None
    from app.engine.scheduled_preview import INDICATOR_ENTRIES

    if t not in INDICATOR_ENTRIES:
        return None
    if ac in PREVIEW_CHART_MARKET:
        return None
    label = _INDICATOR_ENTRY_LABEL.get(t, t)
    return (
        f"{label} 진입 조건은 {_ac_label(ac)} 계좌에서 아직 돌지 않습니다 — 그 계좌는 "
        f"지표를 계산할 과거 일봉을 받아올 곳이 없어 엔진이 한 번도 판정하지 못하고, "
        f"전략은 주문 0건으로 만료까지 「감시중」 에 머뭅니다. "
        f"가격이하·가격이상·즉시 진입으로 등록하세요."
    )


# 이 세 자산군으로 등록될 때만 대조한다. spot/futures 는 'BTC/USDT' 라
# classify 가 None 을 주고, kr_futures/kr_options 는 코드 체계가 아예 달라
# 판정 대상이 아니다.
_GUARDED_ASSET_CLASSES = ("stock", "us_stock", "crypto")


#: 진입 조건이 `entry_value` 를 **실제로 쓰는가**, 쓴다면 그 값이 무엇인가.
#: ★여기 없는 조건은 값이 필요 없다★ `macd_cross_up`(MACD 골든크로스)·
#: `bb_lower`(볼린저 하단 터치)·`market`(즉시) 은 엔진 `_entry_met` 에서
#: `strategy.entry_value` 를 한 번도 읽지 않는다.
_ENTRY_VALUE_LABEL = {
    "price_below": "진입 가격",
    "price_above": "진입 가격",
    "rsi_below": "RSI 임계값",
    "ma_cross_up": "장기 이동평균 기간",
    # finq_condition 은 가격이 아니라 **조건식 ID**(UserCondition.id)를 담는다.
    # 0 이면 엔진이 매 점검마다 '조건식 ID 없음' 으로 보류만 한다 — 등록 시점에 막는다.
    "finq_condition": "조건검색식",
}


def _entry_value_guard(entry_type: str, entry_value: float) -> None:
    """진입 조건이 쓰는 `entry_value` 만 요구하고, 쓰는 값은 범위까지 본다.

    ★고친 문제 ①★ 여태 등록은 `entry_condition_type != "market"` 이면 무조건
    `entry_value > 0` 을 요구했다. 그런데 지표 조건 중 `macd_cross_up`·`bb_lower`
    는 값을 쓰지 않아 화면이 입력칸조차 내주지 않는다(모바일
    `app/scheduled-new.tsx` 의 `needsValue: false` → `entry_value: 0` 전송).
    즉 고객이 'MACD골든'·'볼린저하단'을 고르면 **등록이 100% 400 으로 거절**됐다 —
    문구도 "진입 가격이 필요합니다" 라 무엇을 넣어야 하는지 알 수도 없었다.
    미리보기(`/preview`)에는 이 검사가 없어 **미리보기는 되는데 등록만 안 되는**
    함정이었다.

    ★고친 문제 ②★ 값을 쓰는 조건은 범위를 아무도 안 봤다. 엔진
    `_entry_met` 은 `5 <= ev <= 120` 이 아닌 장기 MA 기간을 **조용히 20 으로**
    바꾼다 — 200 을 넣은 고객은 MA200 골든크로스를 걸었다고 믿지만 실제로는
    MA20 이 돈다. `rsi_below` 는 더 나쁘다: RSI 는 100 을 넘을 수 없으므로
    임계값 150 은 `cur <= 150` 이 **항상 참**이라 과매도를 기다리는 대신
    다음 점검에서 곧바로 매수한다. 둘 다 조용히 다른 매매를 한다.
    """
    label = _ENTRY_VALUE_LABEL.get(entry_type)
    if not label:
        return                      # macd_cross_up · bb_lower · market — 값을 쓰지 않는다
    if not entry_value or entry_value <= 0:
        raise HTTPException(400, f"{label}(entry_value)이 필요합니다.")
    if entry_type == "rsi_below" and entry_value > 100:
        raise HTTPException(
            400, "RSI 임계값은 100 이하여야 합니다. (100 초과는 항상 충족되어 즉시 매수됩니다)")
    if entry_type == "ma_cross_up" and not (5 <= entry_value <= 120):
        raise HTTPException(400, "장기 이동평균 기간은 5~120 사이여야 합니다.")


#: `finq_condition` 진입을 실제로 평가할 수 있는 자산군.
#: 엔진 `_s9_symbol_candles` 는 stock/us_stock 을 FDR 로, 나머지를 **업비트 KRW 마켓**
#: 으로 조회한다. 그래서 글로벌 현물/선물·국내 파생은 캔들을 못 받아 매 점검마다
#: 보류만 한다 — 등록은 되는데 영원히 발동하지 않는다.
_FINQ_CONDITION_ASSET_CLASSES = ("stock", "us_stock", "crypto")


def _finq_condition_guard(db: Session, user: User, body: "ScheduledStrategyCreate") -> None:
    """조건검색식 진입(`entry_value` = 내 조건식 ID)이 **실제로 돌 수 있는지** 등록 시점에 본다.

    엔진(`_finq_condition_met`)은 조건식이 없거나 남의 것이면 로그만 남기고 진입을
    보류한다. 그건 런타임에는 맞는 처리지만, 등록 화면에서는 고객이 '감시중' 만 보고
    조건이 아직 안 맞은 줄 안다 — 사실은 감시할 조건식이 없는 것이다(§178: 조용한
    무동작 금지). `_symbol_asset_class_guard` 와 같은 이유로 여기서 잡는다.
    """
    if body.entry_condition_type != "finq_condition":
        return
    if body.asset_class not in _FINQ_CONDITION_ASSET_CLASSES:
        raise HTTPException(
            400,
            f"조건검색식 진입은 {_ac_label(body.asset_class)} "
            f"자산군에서는 아직 지원하지 않습니다 (국내주식·해외주식·코인만 가능). "
            f"그대로 등록하면 시세를 못 받아 조건이 영원히 발동하지 않습니다.",
        )
    from app.models.condition_models import UserCondition  # S12 소유 모듈 — import 만

    try:
        cond_id = int(float(body.entry_value or 0))
    except (TypeError, ValueError):
        cond_id = 0
    cond = db.query(UserCondition).filter(
        UserCondition.id == cond_id,
        UserCondition.user_id == user.id,      # 소유권 — 남의 조건식은 참조할 수 없다
    ).first()
    if cond is None:
        raise HTTPException(
            400,
            "선택한 조건검색식을 찾을 수 없습니다. "
            f"{CONDITION_SEARCH_PLACE}에서 조건식을 다시 고르세요.",
        )
    if not (cond.rules or []):
        raise HTTPException(
            400,
            f"조건검색식 '{cond.name}' 에 규칙이 없습니다. "
            f"규칙을 하나 이상 넣어야 진입 조건을 판정할 수 있습니다.",
        )


def _symbol_asset_class_guard(asset_class: str, symbol: str) -> None:
    """심볼이 다른 자산군의 것임이 **확실할 때만** 400. 아니면 조용히 통과.

    ★코인 정규화 뒤에 불러야 한다★ 'BTC' 는 `_US_TICKER_RE` 에도 걸려
    해외주식으로 판정된다. 'KRW-BTC' 로 바뀐 다음이어야 coin 이 나온다.
    """
    if asset_class not in _GUARDED_ASSET_CLASSES:
        return
    c = (symbol or "").strip().upper()
    kind = classify_symbol(c)
    if asset_class == "crypto" and "-" not in c:
        # 아래에서 'KRW-' 가 붙는다. 'BTC' 는 해외주식 티커 모양이기도 해서
        # 그대로 보면 멀쩡한 코인 등록이 죽는다 — 코인 마켓에 **있을 수 없는**
        # 모양(국내 6자리 종목코드)만 막고 나머지는 정규화에 맡긴다.
        if kind != "stock":
            return
    if kind is None:
        return
    actual = _CLASSIFY_TO_ASSET_CLASS.get(kind)
    if actual is None or actual == asset_class:
        return
    raise HTTPException(
        400,
        f"종목 '{symbol}' 은 {_ac_label(actual)} 종목인데 "
        f"{_ac_label(asset_class)} 전략으로 등록하려 합니다. "
        f"해당 자산군의 계좌를 선택하거나 종목을 다시 고르세요. "
        f"(그대로 등록하면 시세를 못 받아 조건이 영원히 발동하지 않습니다)",
    )


def _crypto_market_guard(asset_class: str, symbol: str) -> None:
    """코인 심볼이 업비트 원화마켓에 **실제로 있는지** 상장 목록으로 대조한다.

    ★정규화 뒤에 불러야 한다★ 'AAPL' → 'KRW-AAPL' 이 된 다음에야 대조할 수 있다.

    왜 모양 대조(`_symbol_asset_class_guard`)로는 부족했나
        'BTC' 와 'AAPL' 은 모양이 같다(대문자 3~4글자). 그래서 모양 대조는
        코인을 **일부러 통과시킨다** — 막으면 멀쩡한 코인 등록이 죽기 때문이다.
        그 결과 'AAPL' 을 코인으로 넣으면 'KRW-AAPL' 로 저장되는데 업비트에
        그런 마켓은 없다. 엔진은 시세를 못 받아 매 점검을 건너뛰고, 전략은
        만료까지 pending_entry 로 앉아 있는다. 화면엔 '감시중' 만 뜬다 —
        고객은 조건이 안 맞은 줄 안다(§178: 조용한 무동작 금지).

    ★목록을 못 받으면 통과시킨다★ 거래소가 잠깐 막힌 것으로 멀쩡한 등록을
    죽이는 편이 더 나쁘다. 통과시키고 사유를 로그에 남긴다.
    """
    if asset_class != "crypto":
        return
    code = (symbol or "").strip().upper()
    if not code.startswith("KRW-"):
        # BTC-/USDT- 마켓은 이 목록(원화마켓)의 범위가 아니다 — 판정하지 않는다.
        return
    try:
        from app.services.paper_market_crypto import krw_market_exists
        exists = krw_market_exists(code)
    except Exception as e:  # noqa: BLE001 — 대조 실패가 등록을 막으면 안 된다
        logger.warning("[scheduled] 원화마켓 대조 실패 — '%s' 통과: %s", code, e)
        return
    if exists is None:
        logger.warning(
            "[scheduled] 업비트 원화마켓 목록을 받지 못해 '%s' 대조를 건너뜀 — 통과", code
        )
        return
    if exists:
        return
    raise HTTPException(
        400,
        f"'{code}' 는 업비트 원화마켓에 없는 종목입니다. "
        f"코인 종목 검색에서 다시 골라 주세요. "
        f"(그대로 등록하면 시세를 받을 수 없어 조건이 영원히 발동하지 않습니다)",
    )


# ── 등록 전 종목 대조 (2026-08) ────────────────────────────────────────────
#
# 왜 별도 엔드포인트인가 — 데스크톱 등록 화면에는 미리보기(`/preview`)가 없다.
# 붙이려 해도 `/preview` 는 진입조건이 price_below|price_above|market 만 받아
# 데스크톱의 'RSI 과매도'로는 422 가 난다 — **종목과 무관한 사유로 거절되는
# 화면**이 되므로 그대로 쓸 수 없다. 그래서 등록이 거는 **두 대조만** 떼어
# 같은 순서로 도는 조회 전용 경로를 만든다(모양 → 코인 정규화 → 상장목록).
#
# ★400 을 던지지 않는다★ 이건 고객이 [등록]을 누르기 전에 종목칸 옆에서
# 보는 안내다. 거절 사유를 body 로 돌려줘야 화면이 그대로 띄울 수 있다.
class ScheduledSymbolCheckBody(BaseModel):
    """등록 전 종목 대조 — consent·인스턴스 불필요."""
    asset_class: str = Field(pattern="^(stock|us_stock|crypto|spot|futures|kr_futures|kr_options)$")
    symbol: str


@router.post("/check-symbol", summary="등록 전 종목 대조 (자산군 모양 + 코인 상장목록)")
def check_scheduled_symbol(
    body: ScheduledSymbolCheckBody,
    _current: User = Depends(get_current_user),
):
    """등록이 이 종목을 거절할지 미리 알려준다.

    반환:
      - `ok`          — 두 대조를 통과했는가(= 등록이 이 사유로는 거절하지 않는다)
      - `symbol`      — 실제로 저장될 정규화 심볼('BTC' → 'KRW-BTC')
      - `reason`      — ok=False 일 때 등록이 낼 것과 **같은 문구**

    ★ok=True 가 '반드시 등록된다'는 뜻은 아니다★ 사이즈·통화·인스턴스 소유 등
    나머지 검증은 등록 시점에 본다. 여기서 보는 것은 종목 관련 두 대조뿐이다.
    """
    symbol = (body.symbol or "").strip()
    if not symbol:
        return {"ok": False, "symbol": "", "reason": "종목 코드를 입력하세요."}
    try:
        _symbol_asset_class_guard(body.asset_class, symbol)
        # 등록과 같은 순서 — 정규화 뒤에야 상장 목록과 대조할 수 있다.
        if body.asset_class == "crypto" and "-" not in symbol:
            symbol = f"KRW-{symbol.upper()}"
        _crypto_market_guard(body.asset_class, symbol)
    except HTTPException as e:
        return {"ok": False, "symbol": symbol, "reason": str(e.detail)}
    return {"ok": True, "symbol": symbol, "reason": None}


def register_scheduled_strategy(
    db: Session,
    user: User,
    body: ScheduledStrategyCreate,
    *,
    consent_text: str,
    client_ip: Optional[str] = None,
    note: Optional[str] = None,
) -> ScheduledStrategy:
    """예약 매매 등록 공용 로직 — POST /api/strategies/scheduled 와 D2 웹훅 발화가 공유.

    검증(사이즈/진입가/인스턴스 소유·자산군 정합/심볼 정규화/통화 가드) + 영속을
    한 곳에서 수행한다. 웹훅(오픈 트리거)이 신규 주문 경로를 발명하지 않고
    '사용자 사전 동의 조건 자동 실행'(합법 시스템트레이딩) 경로를 그대로 타기 위한
    추출 — consent 게이트(체크박스/서명 or 웹훅 사전 등록 동의)는 각 진입점이 선행한다.
    """
    if body.entry_size_value <= 0:
        raise HTTPException(400, "진입 사이즈는 0보다 커야 합니다.")
    # ★0 보다 커도 엔진에서 0 이 되는 값이 있다★ 주식류·국내 파생의 ‹수량› 1 미만.
    #   여기(공용 등록 로직)에 두면 REST 등록과 웹훅 발화가 **같은 문장**으로 막는다.
    #   분할매수 횟수도 같이 넘긴다 — 진입이 `_split_buy_tranche` 로만 가는 회에는
    #   엔진이 사이즈를 그 횟수로 ★나눈다★(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊆).
    _shares_reason = scheduled_shares_below_one_reason(
        body.asset_class, body.entry_size_type, body.entry_size_value,
        getattr(body, "split_buy_count", 1))
    if _shares_reason:
        raise HTTPException(400, _shares_reason)
    # ★‹가격이상› + 금액 사이즈는 발화 가격과 무관하게 0주가 되는 회가 있다★
    #   체결가가 진입 가격 이상이므로 사이즈(÷분할횟수)가 그 가격보다 작으면
    #   `int(qty)` 가 0 으로 내린다 — 화면은 이미 막는데 서버엔 0줄이었다.
    _amount_reason = scheduled_amount_zero_qty_reason(
        body.asset_class, body.entry_size_type, body.entry_size_value,
        body.entry_condition_type, body.entry_value,
        getattr(body, "split_buy_count", 1))
    if _amount_reason:
        raise HTTPException(400, _amount_reason)
    # ★형제 둘이 막은 것은 «주문 0건» 이고, 이것은 «주문 2건» 이다★ 목표 수익률이
    #   음수면 진입 직후 수익률이 이미 그 문턱을 넘어 첫 점검에 전량 청산된다 —
    #   엔진 익절 문에는 손절과 달리 `abs()` 가 없다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊎).
    _tp_reason = scheduled_immediate_tp_exit_reason(
        body.take_profit_pct, getattr(body, "auto_hold_enabled", False))
    if _tp_reason:
        raise HTTPException(400, _tp_reason)
    # ★형제 바로 아래 칸에 같은 꼴이 하나 더 있었다★ 트레일링 거리가 음수면
    #   `trail_floor` 가 고점보다 위에 놓여 `current_price <= trail_floor` 가 항상
    #   참이다 — 거리를 어떤 값으로 적어도 트레일링은 한 번도 트레일하지 않고,
    #   발동에 닿는 첫 점검에 남은 전량이 나간다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊑).
    _trail_reason = scheduled_inverted_trailing_reason(
        body.trailing_arm_pct, body.trailing_distance_pct,
        getattr(body, "auto_hold_enabled", False))
    if _trail_reason:
        raise HTTPException(400, _trail_reason)
    _entry_value_guard(body.entry_condition_type, body.entry_value)
    # ★켜 둔 조건이 통째로 무동작인 회가 하나 더 있었다★ 지표 넷(RSI·MACD·이동평균·
    #   볼린저)은 엔진이 ‹과거 종가›로 판정하는데, 국내 선물·옵션은 그 종가를 받아올
    #   길이 0개다(`PREVIEW_CHART_MARKET` 에 없고 어댑터 캔들 메서드도 0건) —
    #   `_entry_met` 가 매 폴링 「지표 판정 보류」 만 남기고 영원히 False 다.
    #   같은 계좌의 미리보기는 이미 같은 까닭으로 거절한다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊕).
    _indicator_reason = scheduled_indicator_no_candles_reason(
        body.asset_class, body.entry_condition_type)
    if _indicator_reason:
        raise HTTPException(400, _indicator_reason)
    _finq_condition_guard(db, user, body)
    # #42 C-2: 종가매수 + 종가매도 동시 사용 금지 — 같은 종가 창에서 매수→즉시 청산 왕복(실손실) 방지.
    if getattr(body, "buy_at_close", False) and body.sell_at_close:
        raise HTTPException(400, "종가매수와 종가매도는 함께 사용할 수 없습니다. 하나만 선택하세요.")
    # ★켜 둔 토글이 통째로 무동작인 회★ 엔진의 종가매수·종가매도 두 갈래는
    #   `asset_class == "stock"` 일 때만 탄다(`engine:4332`·`:4631`) — 국내주식이
    #   아니면 「마감에 전량 청산」·「마감에 산다」 가 한 번도 평가되지 않는다.
    #   PC·폰 폼은 스스로 거짓을 실어 보내므로 여기 걸리지 않는다. 걸리는 길은
    #   웹훅 등록·발화·API 직호출·어드민이다(조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊓).
    _close_reason = scheduled_close_time_ignored_reason(
        body.asset_class, body.sell_at_close, getattr(body, "buy_at_close", False))
    if _close_reason:
        raise HTTPException(400, _close_reason)

    inst = db.query(TradingInstance).filter(
        TradingInstance.id == body.instance_id,
        TradingInstance.user_id == user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    # 2026-07: 전략-인스턴스 자산군 정합 검증 — stock 인스턴스에 us_stock 전략을 거는
    # 식의 오등록이 엔진 오동작(어댑터-심볼 불일치)으로 이어지는 구멍 차단.
    inst_ac = getattr(inst, "asset_class", None)
    if inst_ac and body.asset_class != inst_ac:
        raise HTTPException(
            400,
            f"전략 자산군({_ac_label(body.asset_class)})이 인스턴스 자산군({_ac_label(inst_ac)})과 다릅니다. "
            f"해당 자산군의 인스턴스를 선택하세요.",
        )

    # 2026-08: 심볼-자산군 대조 — 화면(간편등록)만 막혀 있고 서버는 안 보고 있었다.
    # 'AAPL' 을 asset_class='stock' 으로 넣으면 엔진 `_get_current_price` 가 국내
    # 어댑터에 AAPL 을 물어 0 을 받고 매 점검을 건너뛴다. 전략은 만료까지
    # pending_entry 로 앉아 있고 화면엔 '감시중'만 뜬다 — 고객은 조건이 안 맞은
    # 줄 안다. 등록 시점에 잡아야 하는 이유다(§178: 조용한 무동작 금지).
    _symbol_asset_class_guard(body.asset_class, body.symbol)

    # 2026-07: 한국 코인(업비트/빗썸) 심볼 정규화 — 'BTC' 처럼 마켓 프리픽스 없이
    # 등록되면 시세 조회가 조용히 실패해 전략이 영구 미발동됐음. KRW- 자동 부여.
    if body.asset_class == "crypto" and body.symbol and "-" not in body.symbol:
        body.symbol = f"KRW-{body.symbol.upper()}"

    # 2026-08: 코인은 **상장 목록**으로 본다 — 위 정규화가 'AAPL' 을 'KRW-AAPL' 로
    # 만들어도 모양 대조는 그걸 코인으로 본다. 사실은 업비트 목록에만 있다.
    _crypto_market_guard(body.asset_class, body.symbol)

    # 2026-07: 사이즈 통화-자산군 정합 검증 — 엔진 _calc_qty 는 krw/usdt 를 환산 없이
    # '호가통화 금액'으로 동일 처리한다. 위험한 방향만 차단:
    # USDT 마켓(us_stock/spot/futures)에 krw 선택 → 입력 원화 금액이 USDT 로 해석되어
    # 주문 규모가 환율배(약 1,400배) 왜곡된 실주문이 나갈 수 있다.
    # (반대 방향 usdt-on-KRW 는 스키마 기본값이 'usdt' 라 레거시 전체가 사용 중이며
    #  의미상 '호가통화 금액'으로 동작해 무해 — 하위호환 유지)
    if body.entry_size_type == "krw" and body.asset_class in ("us_stock", "spot", "futures"):
        raise HTTPException(
            400,
            f"{_ac_label(body.asset_class)} 자산군은 KRW 금액 사이즈를 지원하지 않습니다 — "
            f"USD/USDT 금액(usdt), 수량(shares), 잔고비율(percent_balance) 중 선택하세요.",
        )

    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=body.expires_in_days)

    strategy = ScheduledStrategy(
        user_id=user.id,
        instance_id=inst.id,
        asset_class=body.asset_class,
        symbol=body.symbol,
        symbol_name=body.symbol_name,
        venue=body.venue,
        entry_condition_type=body.entry_condition_type,
        entry_value=body.entry_value,
        entry_size_type=body.entry_size_type,
        entry_size_value=body.entry_size_value,
        take_profit_pct=body.take_profit_pct,
        stop_loss_pct=body.stop_loss_pct,
        trailing_arm_pct=body.trailing_arm_pct,
        trailing_distance_pct=body.trailing_distance_pct,
        use_market_exit=body.use_market_exit,
        dca_max_tiers=body.dca_max_tiers,
        dca_drop_pct=body.dca_drop_pct,
        dca_multiplier=body.dca_multiplier,
        half_sell_pct=body.half_sell_pct,
        recursive=body.recursive,
        recursive_max_cycles=body.recursive_max_cycles,
        hold_line_pct=body.hold_line_pct,
        auto_hold_enabled=body.auto_hold_enabled,
        auto_hold_first_pct=body.auto_hold_first_pct,
        auto_hold_step_pct=body.auto_hold_step_pct,
        auto_hold_scale_pct=body.auto_hold_scale_pct,
        sell_at_close=body.sell_at_close,
        buy_at_close=body.buy_at_close,
        close_time_kst=body.close_time_kst,
        split_buy_count=body.split_buy_count,
        split_buy_interval_sec=body.split_buy_interval_sec,
        split_sell_count=body.split_sell_count,
        split_sell_interval_sec=body.split_sell_interval_sec,
        use_credit=body.use_credit,
        credit_type=body.credit_type,
        status="pending_entry",
        expires_at=expires,
        user_consent_at=now,
        user_consent_ip=client_ip,
        user_consent_text=consent_text,
        note=note if note is not None else body.note,
    )
    db.add(strategy)
    db.commit()
    db.refresh(strategy)
    return strategy


@router.post("", response_model=ScheduledStrategyOut, summary="예약 매매 등록")
def create_scheduled(
    body: ScheduledStrategyCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """사용자가 사전에 명시적으로 동의한 매매 전략을 등록.

    필수 검증:
      - consent_accepted == True (체크박스)
      - consent_signature 입력 (서명)
      - 인스턴스 소유권 확인
      - 사이즈 > 0
    """
    if not body.consent_accepted:
        raise HTTPException(400, "법적 사전 동의가 필요합니다 (consent_accepted=true).")
    if not body.consent_signature or len(body.consent_signature.strip()) < 2:
        raise HTTPException(400, "사용자 서명이 필요합니다 (이름 입력).")

    # 감사 추적용 동의 텍스트 (서명 포함)
    consent_text = (
        f"{LEGAL_CONSENT_TEXT}\n"
        f"서명: {body.consent_signature.strip()}\n"
        f"등록 시각(UTC): {datetime.now(timezone.utc).isoformat()}"
    )
    client_ip = request.client.host if request.client else None

    strategy = register_scheduled_strategy(
        db, current_user, body, consent_text=consent_text, client_ip=client_ip,
    )

    # ★실주문이 나가지 않는 자산군은 등록 즉시 그 사실을 남긴다 (§178)★
    #   국내 선물·옵션은 어댑터가 `_LIVE_ORDER_ENABLED=False` 로 실주문 POST 를
    #   차단하고 있다(미검증 스캐폴딩). 그런데 등록·조건평가는 정상으로 돌아가서,
    #   고객 화면에는 '실행중' 으로 보이고 **조건이 맞아도 주문이 영원히 안 나간다.**
    #   조용한 무동작은 장애와 구분되지 않으므로, 등록 시점에 사유를 박아둔다.
    if body.asset_class in LIVE_ORDER_UNSUPPORTED:
        try:
            strategy.last_check_note = LIVE_ORDER_UNSUPPORTED[body.asset_class][:200]
            strategy.last_check_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(strategy)
        except Exception:  # noqa: BLE001 — 고지 실패가 등록을 막지는 않는다
            db.rollback()

    # v10 — 사용자 행동 이벤트 기록
    try:
        from app.services.user_activity import record_activity

        record_activity(
            db,
            current_user.id,
            "scheduled_register",
            feature=body.symbol,
            metadata={"asset_class": body.asset_class, "venue": body.venue},
            request=request,
        )
    except Exception:
        pass

    # v11: 온보딩 real_run 기록 (예약매매 등록 = 실거래 약속)
    try:
        from app.services.onboarding_service import record_step
        record_step(
            db,
            current_user.id,
            "real_run",
            feature=body.symbol,
            metadata={"asset_class": body.asset_class, "venue": body.venue},
        )
    except Exception:
        pass

    return _to_dict(strategy)


@router.get("", summary="내 예약 매매 목록")
def list_scheduled(
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(ScheduledStrategy).filter(ScheduledStrategy.user_id == current_user.id)
    if status:
        q = q.filter(ScheduledStrategy.status == status)
    rows = q.order_by(ScheduledStrategy.created_at.desc()).limit(200).all()
    return _with_engine_pulse(
        _with_finq_condition_state(db, _with_instance_state(db, [_to_dict(s) for s in rows]))
    )


@router.get("/performance", summary="내 예약 매매 성과 요약 (실현손익/승률)")
def my_scheduled_performance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """끝난 청산들의 실현손익/승률/누적 통계 + 현재 상태 카운트.

    수익률 확인용 — 모바일 「예약매매」 탭 '전략 성과' 카드가 이 값을 그대로 띄운다.
    사용자 본인 전략만 집계.

    ★«끝난 청산» 은 두 장부의 합이다(2026-09-19)★
      ⑴ `ScheduledStrategy.status == "exited"` — 재무장하지 않고 끝난 사이클.
      ⑵ `TradeLog.event == "cycle_exit"` — 반복매매가 재무장하며 행에서 지운 사이클.
    겹치지 않는다(`cycle_exit_ledger` 머리말) — 한 사이클은 정확히 한 번 세어진다.
    """
    rows = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.user_id == current_user.id
    ).all()

    exited = [s for s in rows if s.status == "exited"]

    # ★통화를 섞어 더하지 않는다★ `realized_pnl` 은 자산군의 정산 통화로 쌓인다
    # (미국주식=USD · 글로벌 현물/선물=USDT · 국내주식·업비트 원화마켓=KRW).
    # 그대로 합산하면 국내 100,000원 + 미국 $50 이 "100050" 한 숫자가 되는데,
    # 모바일 '전략 성과' 타일은 이 값에 **'원'** 을 붙여 띄운다 — 고객이 자기
    # 손익을 틀린 숫자로 통보받는 자리다(§178). best/worst 도 달러 숫자와 원화
    # 숫자를 그대로 비교해 순위가 뒤집혔다($50 이익이 10,000원 이익보다 작다고).
    # ★자체 환율표를 두지 않는다★ 포트폴리오 화면·일일 다이제스트·수익차트가
    # 쓰는 `fx_rate` 한 벌이다.
    from app.services.fx_rate import detect_currency, get_usd_krw_with_source, to_krw

    # ★환율과 그 «출처» 를 한 번의 호출로 같이 뽑는다(2026-09-04 조각 ㋿¹⁰⁷)★
    # `get_usd_krw()` 는 시세를 못 구하면 `FALLBACK_RATES["USD_KRW"] = 1350.0` 상수를
    # 실측치와 **같은 모양**으로 돌려준다. 폰 '예약매매 성과' 타일은 그 값을
    # 「1 USD=1,350원 으로 환산했습니다」라고 찍고 고객은 그 문구로 증권사 명세와
    # 검산한다 — 상수를 시세라고 말한 것이라 §178 위반이다.
    # ★따로 부르지 않는 이유★ 환산 루프와 고지를 각각 부르면 그 사이 캐시가 갱신돼
    # 「상수인데 출처는 live」 짝이 날 수 있다. 여기서 먼저 한 번 뽑아 두면 아래
    # `to_krw` 는 같은 캐시 값을 쓴다(`profit_aggregator` 와 같은 방식 — ㋿¹⁰⁵).
    fx_rate, fx_source = get_usd_krw_with_source()

    # ★한 벌의 «청산» 목록으로 모은다 — 재무장된 사이클이 빠지지 않게(2026-09-19)★
    # 종전에는 `exited` 행만 세었다. 반복매매는 청산 뒤 곧바로 재무장되면서
    # `status` 가 `pending_entry` 로 되돌아가고 손익·사유가 지워지므로, 이 카드는
    # **반복매매로 끝낸 사이클을 한 건도 못 봤다** — 하루에 다섯 번을 청산한
    # 고객의 「청산 0건 · 승률 0.0%」 가 그것이다. 지우기 직전에 남긴 장부
    # (`TradeLog.event == "cycle_exit"`)를 함께 센다.
    # ★두 번 세지 않는다★ 그 행은 **재무장에 성공한 사이클에만** 쓰인다 —
    # 재무장하지 않고 끝난 사이클(마지막 사이클·만료·반복매매 아님)은 아래
    # `exited` 가 종전대로 센다. 두 장부는 겹치지 않는다.
    # ★어느 돈인지 가른다 — 빼지는 않는다(2026-09-19)★
    # 이 카드의 여섯 타일은 모의투자(연습) 청산과 실계좌 청산을 **한 수로** 더해
    # 「총 실현손익」 이라고 적어 왔다. 모의로 +125만원을 본 고객은 그 돈을 찾을 수
    # 없다(§178). 합계에서 빼면 그 청산이 화면에서 통째로 사라지므로, 전 기간 카드·
    # 수익현황·장 마감 알림이 고른 것과 **같은 길**로 «얼마가 연습분인지» 를 갈라
    # 밝히기만 한다 — 타일의 수는 한 원도 바뀌지 않는다.
    # ★같은 자를 쓴다★ 판정은 `profit_aggregator.paper_instance_ids` 한 벌이다
    # (`TradingInstance.is_mock`). 따로 두면 같은 계좌를 카드와 푸시가 다르게 센다.
    from app.services import profit_aggregator

    closed: list[dict] = []
    converted = False

    def _collect(sid, symbol, symbol_name, asset_class, raw, pct, exit_reason,
                 instance_id):
        nonlocal converted
        cur = detect_currency(asset_class)
        # 손익 0인 외화 청산은 환산해도 값이 안 바뀐다 — 환산했다고 말하지 않는다.
        if cur != "KRW" and raw != 0:
            converted = True
        closed.append({
            "id": sid, "symbol": symbol, "symbol_name": symbol_name,
            "currency": cur, "raw": raw, "pct": pct,
            "exit_reason": exit_reason, "krw": to_krw(raw, cur),
            "instance_id": instance_id,
        })

    for s in exited:
        _collect(s.id, s.symbol, s.symbol_name, s.asset_class,
                 float(s.realized_pnl or 0), float(s.realized_pnl_pct or 0),
                 s.exit_reason, s.instance_id)

    from app.models.trade_log import CYCLE_EXIT_EVENT, TradeLog
    from app.services.cycle_exit_ledger import (
        PCT_KEY, PNL_KEY, REASON_KEY, as_amount, read_cycle_meta,
    )

    cycle_logs = (
        db.query(TradeLog)
        .filter(
            TradeLog.user_id == current_user.id,
            TradeLog.event == CYCLE_EXIT_EVENT,
        )
        .all()
    )
    for t in cycle_logs:
        meta = read_cycle_meta(t.meta_json)
        # `strategy_id` 가 비어 있으면 «어느 전략인지 모른다» 로 둔다 —
        # 다른 전략 번호를 지어내지 않는다(화면은 종목명으로 읽는다).
        _collect(t.strategy_id, t.symbol, t.symbol_name, t.asset_class,
                 as_amount(meta.get(PNL_KEY)),
                 as_amount(meta.get(PCT_KEY), field=PCT_KEY),
                 meta.get(REASON_KEY) or "", t.instance_id)

    wins = [c for c in closed if c["krw"] > 0]
    losses = [c for c in closed if c["krw"] < 0]
    total_pnl = round(sum(c["krw"] for c in closed), 2)
    # ★계좌 표는 청산이 실제로 있을 때 한 번만 읽는다★ 청산 건수와 무관하게
    # 질의 한 번이다(전 기간 카드와 같은 방식).
    # 계좌 표를 못 읽었으면(`None`) 아무것도 모의라고 하지 않는다. 계좌 «행» 을
    # 못 찾은 청산도 모의라고 하지 않는다 — 단정하느니 말을 아낀다.
    paper_ids = (
        profit_aggregator.paper_instance_ids(db, current_user.id) if closed else set()
    )
    paper_closed = [
        c for c in closed if paper_ids and c["instance_id"] in paper_ids
    ]
    paper_pnl = round(sum(c["krw"] for c in paper_closed), 2)
    total_cycles = sum((s.cycle_count or 0) for s in rows)

    status_counts: dict = {}
    for s in rows:
        status_counts[s.status] = status_counts.get(s.status, 0) + 1

    best = max(closed, key=lambda c: c["krw"], default=None)
    worst = min(closed, key=lambda c: c["krw"], default=None)

    def _brief(c):
        if not c:
            return None
        return {
            "id": c["id"], "symbol": c["symbol"], "symbol_name": c["symbol_name"],
            # 원화 환산액 + 검산용 원본(통화·원금액). 수익률(%)은 통화 무관이다.
            "realized_pnl": round(c["krw"], 2),
            "realized_pnl_raw": round(c["raw"], 2),
            "currency": c["currency"],
            "realized_pnl_pct": round(c["pct"], 2),
            "exit_reason": c["exit_reason"],
        }

    return {
        "total_strategies": len(rows),
        "closed_trades": len(closed),
        "wins": len(wins),
        "losses": len(losses),
        "win_rate": round(len(wins) / len(closed) * 100, 1) if closed else 0.0,
        "total_realized_pnl": total_pnl,
        "avg_realized_pnl": round(total_pnl / len(closed), 2) if closed else 0.0,
        # ★합계에서 빼지 않는다 — 갈라 적는다(2026-09-19)★ 위 두 수에는 모의투자
        # 청산이 그대로 들어 있고, 그중 몇 건·얼마인지를 여기서 밝힌다. 화면은
        # 연습분이 0건이면 한 글자도 안 낸다 — 실계좌만 굴린 고객의 카드는 종전과
        # 한 글자도 다르지 않다. 계좌를 못 갈랐으면 `None` 이고 그때도 아무 말도
        # 하지 않는다(0건이라고 말하지 않는다 — `PAPER_SPLIT_UNKNOWN` 과 같은 어휘).
        "paper_closed_trades": len(paper_closed) if paper_ids is not None else None,
        "paper_realized_pnl": paper_pnl if paper_ids is not None else None,
        # 환산이 실제로 일어났을 때만 적용 환율을 밝힌다(고객이 검산할 수 있게).
        # 국내만 거래한 고객에게는 None → 화면이 아무 문구도 붙이지 않는다.
        "fx_usd_krw": round(fx_rate, 2) if converted else None,
        # 'env' | 'live' | 'cache' | 'fallback'. 'fallback' 만 «시세 아님» 이다.
        # 환산이 없으면 None — 말할 것이 없다(`ProfitRecord.fx_source` 와 같은 어휘).
        "fx_source": fx_source if converted else None,
        "total_cycles": total_cycles,
        "active": status_counts.get("entered", 0),
        "pending": status_counts.get("pending_entry", 0),
        "status_counts": status_counts,
        "best_trade": _brief(best),
        "worst_trade": _brief(worst),
    }


@router.get("/{strategy_id}", summary="예약 매매 상세")
def get_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    return _with_engine_pulse(
        _with_finq_condition_state(db, _with_instance_state(db, [_to_dict(s)]))
    )[0]


@router.delete("/{strategy_id}", summary="예약 매매 취소 (status='cancelled')")
def cancel_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.status in ("exited", "expired", "cancelled"):
        raise HTTPException(400, f"이미 종료된 전략입니다 (지금 상태: {_strategy_status_label(s.status)}).")
    s.status = "cancelled"
    db.commit()
    db.refresh(s)
    # ★「취소됨」 한 마디로 덮이던 자리 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ)★
    #   이 라우트는 전략 상태만 바꾼다 — 증권사에 이미 나간 지정가 주문은 **그대로
    #   살아 있다.** 종전 응답은 전략 dict 하나뿐이라 화면이 그 사실을 알 길이
    #   없었다. 취소를 대신 해 주지 않는다(실자금 경로) — **말해 준다.**
    #   ★더하는 칸이다★ 이 칸을 모르는 옛 화면은 종전과 똑같이 동작한다.
    out = _to_dict(s)
    report = scheduled_unsettled_report(db, s.id)
    out["unsettled_orders"] = report
    note = scheduled_cancel_unsettled_note(report)
    if note:
        out["open_orders_note"] = note
    return out


# 명세서 1.1.2 — ScheduledStrategy 상태 전이: 대기/실행/일시정지/종료
# pending_entry / entered → paused 로 전환. paused → 원래 status 로 복귀.


@router.post("/{strategy_id}/pause", summary="예약 매매 일시정지 (감시 중단)")
def pause_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """전략 감시를 일시 중단. 엔진은 paused 상태는 평가하지 않음.

    pending_entry → paused: 진입 조건 감시 중단 (포지션 진입 안 함)
    entered → paused: 청산 조건 감시 중단 (포지션은 유지)
    """
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.status in ("exited", "expired", "cancelled"):
        raise HTTPException(400, f"이미 종료된 전략입니다 (지금 상태: {_strategy_status_label(s.status)}).")
    if s.status == "paused":
        raise HTTPException(400, "이미 일시정지 상태입니다.")
    if s.status not in ("pending_entry", "entered"):
        raise HTTPException(400, f"이 상태에서는 일시정지 불가 (지금 상태: {_strategy_status_label(s.status)}).")

    # 원래 status 를 note 에 마커로 보존 (복귀 시 entered/pending_entry 구분용)
    prev_status = s.status
    marker = f"[paused_from={prev_status}]"
    existing_note = s.note or ""
    if marker not in existing_note:
        s.note = (existing_note + " " + marker).strip()
    s.status = "paused"
    db.commit()
    db.refresh(s)

    # 감사 로그
    try:
        from app.services.audit_service import record_audit
        record_audit(
            db,
            user_id=current_user.id,
            action="STRATEGY_PAUSE",
            instance_id=s.instance_id,
            meta={"strategy_id": s.id, "symbol": s.symbol, "asset_class": s.asset_class,
                  "from": prev_status},
        )
    except Exception:
        pass

    return _to_dict(s)


@router.post("/{strategy_id}/resume", summary="예약 매매 재개")
def resume_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """paused → 원래 status 로 복귀 (pending_entry 또는 entered)."""
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.status != "paused":
        raise HTTPException(400, f"일시정지 상태가 아닙니다 (지금 상태: {_strategy_status_label(s.status)}).")
    #: ★「재개됨」 이라고 말한 뒤 30초 안에 죽는 것을 여기서 막는다★
    #:   (2026-10-04 · 조각 ᵈʳᵛ-ʳˢᵐᵉˣᵖ) `paused` 는 `ACTIVE_STATUSES` 에 없어 엔진이
    #:   평가하지 않으므로 일시정지 중에는 만료 판정도 안 돈다 — 그런데 `expires_at`
    #:   은 절대 시각이라 그동안에도 지나간다. 유효기간이 지난 뒤 재개하면 이 라우트가
    #:   200 을 돌려주고(화면은 「전략 재개됨」), 다음 폴링에서 엔진이 바로 `expired` 로
    #:   떨구며 「진입 조건 … 미충족 → 자동 취소」 를 보냈다 — 두 문장 어디에도
    #:   ⟪유효기간이 지났다⟫ 가 없었고 쪽지의 사유까지 틀렸다.
    #:   ★판정·문구는 엔진과 같은 한 벌★ 복귀 자리(`pending_entry`냐 `entered`냐)를
    #:   여기서 다시 적으면 마커 규칙이 두 벌이 된다. 보유분(`entered`)은 막지 않는다 —
    #:   만료는 신규 매수만 막고 손절·익절은 계속 관리한다(`_expired_blocks_buy`).
    #:   ★행을 바꾸지 않는다(§178)★ `paused` 로 그대로 두고 사유만 말한다.
    expiry_msg = scheduled_resume_expiry_block(s)
    if expiry_msg:
        raise HTTPException(400, expiry_msg)

    # ★복귀 규칙은 한 벌이다★ (2026-09-06) — 마커 판독·서킷브레이커 카운터 리셋·
    #   마커 정리를 `scheduled_strategy_engine.resume_strategy_row` 로 뽑았다.
    #   인스턴스 단위 일괄 재개가 같은 함수를 쓴다 — 규칙이 갈리면 전략 한 건을 켤
    #   때와 계좌를 통째로 켤 때 복귀 상태가 달라진다(같은 금액인데 갈래마다 다른 일).
    from app.engine.scheduled_strategy_engine import resume_strategy_row
    resume_to = resume_strategy_row(s)

    db.commit()
    db.refresh(s)

    try:
        from app.services.audit_service import record_audit
        record_audit(
            db,
            user_id=current_user.id,
            action="STRATEGY_RESUME",
            instance_id=s.instance_id,
            meta={"strategy_id": s.id, "symbol": s.symbol, "asset_class": s.asset_class,
                  "to": resume_to},
        )
    except Exception:
        pass

    return _to_dict(s)


@router.post("/{strategy_id}/halt-buy", summary="매수정지 (신규매수만 차단, 매도는 계속)")
def halt_buy_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """#43 매수정지 — buy_halted=True. 신규진입/DCA/분할매수만 막고, 청산(매도)은 정상 수행.
    (전체 정지는 /pause. 매수정지는 보유 포지션의 매도 감시는 유지한다.)"""
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    prev_halted = bool(getattr(s, "buy_halted", False))
    s.buy_halted = True
    db.commit()
    db.refresh(s)

    # 감사 로그 — ★여기만 「내 기록」에 한 줄도 안 남았다(2026-09-28)★
    #   같은 라우터의 `/pause`·`/resume`·`/entry-condition`·`/venue` 는 전부 남기는데
    #   매수정지 두 벌만 빠져 있었다. 그래서 고객이 「왜 이 전략이 안 샀나」를 되짚으면
    #   타임라인에 **멈춘 사실 자체가 0줄**이라 «장이 안 왔나 · 서버가 죽었나» 와
    #   구분되지 않았다(고객지원도 같은 것을 본다).
    #   ★이미 막혀 있던 회는 남기지 않는다(§178)★ 두 번 눌러도 바뀐 것은 0개다.
    if not prev_halted:
        try:
            from app.services.audit_service import record_audit
            record_audit(
                db,
                user_id=current_user.id,
                action="STRATEGY_BUY_HALT",
                instance_id=s.instance_id,
                # ★상태를 부제에 싣지 않는다★ `_event_subtitle` 의 `STRATEGY_` 갈래는
                #   `meta["from"]` 을 괄호에 넣어 「📜 내 기록」에 적는다
                #   (`전략 #11 (감시중)` — 2026-10-02 조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ 가 한글로 고쳤다).
                #   매수정지는 **상태를 안 바꾸는** 사건이라 적을 상태가 없다 — 안 싣는다.
                meta={"strategy_id": s.id, "symbol": s.symbol, "asset_class": s.asset_class},
            )
        except Exception:
            pass

    return _to_dict(s)


@router.post("/{strategy_id}/resume-buy", summary="매수정지 해제 (매수 재개)")
def resume_buy_scheduled(
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """#43 매수정지 해제 — buy_halted=False. 신규매수/DCA 재개."""
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    prev_halted = bool(getattr(s, "buy_halted", False))
    s.buy_halted = False
    db.commit()
    db.refresh(s)

    # 감사 로그 — 푼 시각도 남겨야 「언제부터 다시 샀나」를 되짚을 수 있다.
    #   ★막혀 있지 않았으면 남기지 않는다(§178)★ 바뀐 것이 0개인 회다.
    if prev_halted:
        try:
            from app.services.audit_service import record_audit
            record_audit(
                db,
                user_id=current_user.id,
                action="STRATEGY_BUY_RESUME",
                instance_id=s.instance_id,
                # ★상태를 부제에 싣지 않는다★ `_event_subtitle` 의 `STRATEGY_` 갈래는
                #   `meta["from"]` 을 괄호에 넣어 「📜 내 기록」에 적는다
                #   (`전략 #11 (감시중)` — 2026-10-02 조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ 가 한글로 고쳤다).
                #   매수정지는 **상태를 안 바꾸는** 사건이라 적을 상태가 없다 — 안 싣는다.
                meta={"strategy_id": s.id, "symbol": s.symbol, "asset_class": s.asset_class},
            )
        except Exception:
            pass

    return _to_dict(s)


class EntryConditionRetarget(BaseModel):
    """등록된 전략의 진입 조건검색식을 **다른 조건식으로 갈아끼운다**."""
    condition_id: int = Field(..., description="갈아끼울 내 조건식 ID (UserCondition.id)")


@router.post("/{strategy_id}/entry-condition", summary="조건검색식 진입 — 조건식 다시 지정")
def retarget_entry_condition(
    strategy_id: int,
    body: EntryConditionRetarget,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """조건검색식 진입 전략의 `entry_value`(= 조건식 ID)를 **내 다른 조건식으로 바꾼다.**

    ★왜 필요한가(2026-08-27 코드 실측)★ 등록 뒤에 조건검색 탭에서 그 조건식을 지우면
    엔진은 로그만 남기고 영영 진입하지 않는다(`_finq_condition_met` → `return False`).
    직전 회차들이 그 **사실**을 폰·PC 화면에 띄웠지만(`e73de799`·`acc7dd7d`), 고지가
    시키는 일은 "전략을 **새로 등록하세요**" 였다 — 이 라우터에는 수정 경로가 아예
    없었기 때문이다(POST 등록 / DELETE 취소 / pause·resume / halt-buy·resume-buy 뿐).
    즉 고객은 살아 있는 전략을 **버리고 처음부터 다시 만들어야** 했다.

    ★바꾸는 것은 진입 조건식 하나뿐이다★ 종목·수량·익절·손절·만기는 손대지 않는다.
    ★진입 전(`pending_entry`) 전략만★ 이미 산 전략의 진입 조건을 바꾸는 것은 지난
    이야기를 고쳐 쓰는 것이고, 엔진도 `pending_entry` 일 때만 진입 조건을 본다
    (`scheduled_strategy_engine.py:2806`). 보유·일시정지·종료 전략은 400 으로 막는다.
    ★소유권·규칙은 등록과 **같은 잣대**로 본다★ `_finq_condition_guard` 와 같은 조건
    (내 조건식인가 · 규칙이 하나라도 있는가). 갈라지면 등록은 막히는데 재지정은
    통과하는 구멍이 생긴다.
    ★실주문 경로는 손대지 않는다★ 컬럼 하나(`entry_value`)만 바꾼다.
    """
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,   # 소유권 — 남의 전략은 없는 것으로 본다
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.entry_condition_type != "finq_condition":
        raise HTTPException(
            400,
            "이 전략은 조건검색식으로 진입하는 전략이 아닙니다 "
            f"(진입 조건: {_entry_condition_label(s.entry_condition_type, s.entry_value)}).",
        )
    if s.status != "pending_entry":
        raise HTTPException(
            400,
            f"진입을 기다리는 전략만 조건식을 다시 지정할 수 있습니다 "
            f"(지금 상태: {_strategy_status_label(s.status)}). "
            f"이미 진입했거나 멈춘 전략의 진입 조건은 바꾸지 않습니다.",
        )

    from app.models.condition_models import UserCondition  # S12 소유 모듈 — import 만

    cond = db.query(UserCondition).filter(
        UserCondition.id == body.condition_id,
        UserCondition.user_id == current_user.id,   # 소유권 — 엔진·등록과 같은 조건
    ).first()
    if cond is None:
        raise HTTPException(
            400,
            "선택한 조건검색식을 찾을 수 없습니다. "
            f"{CONDITION_SEARCH_PLACE}에서 조건식을 다시 고르세요.",
        )
    if not (cond.rules or []):
        raise HTTPException(
            400,
            f"조건검색식 '{cond.name}' 에 규칙이 없습니다. "
            f"규칙을 하나 이상 넣어야 진입 조건을 판정할 수 있습니다.",
        )

    prev_id = _finq_condition_id({"entry_value": s.entry_value})
    s.entry_value = float(cond.id)
    db.commit()
    db.refresh(s)

    try:
        from app.services.audit_service import record_audit
        record_audit(
            db,
            user_id=current_user.id,
            action="STRATEGY_ENTRY_CONDITION_RETARGET",
            instance_id=s.instance_id,
            meta={
                "strategy_id": s.id,
                "symbol": s.symbol,
                "asset_class": s.asset_class,
                "from_condition_id": prev_id,
                "to_condition_id": cond.id,
                "to_condition_name": cond.name or "",
            },
        )
    except Exception:
        pass

    # 바뀐 뒤의 **사실**을 그대로 실어 보낸다 — 목록·상세와 같은 한 벌
    # (`entry_condition_name` 이 새 이름으로, `entry_condition_missing` 이 False 로 온다).
    return _with_finq_condition_state(db, [_to_dict(s)])[0]


class VenueRetarget(BaseModel):
    """등록된 국내주식 예약 전략의 **주문 접수 시간대**(거래소)를 바꾼다."""
    venue: str = Field(..., pattern="^(krx|nxt|auto)$", description="'krx' | 'nxt' | 'auto'")


@router.post("/{strategy_id}/venue", summary="예약 매매 — 주문 접수 거래소 다시 지정")
def retarget_venue(
    strategy_id: int,
    body: VenueRetarget,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """이미 등록된 국내주식 예약 전략의 `venue` 를 **취소하지 않고** 바꾼다.

    ★왜 필요한가(2026-09-11 코드 실측)★ `venue` 는 등록(`POST ""`) 때만 정해졌고
    이 라우터에 수정 경로가 **0건**이었다(등록 / 취소 / pause·resume / halt-buy·
    resume-buy / entry-condition 뿐). 그런데 이 값은 엔진이 **몇 시까지 주문을
    받는지**를 가른다(`_kr_offhours_note`, `scheduled_strategy_engine.py:2044` →
    `app/core/venues.py`: krx 09:00~15:30 · nxt/auto 08:00~20:00). 등록 폼이
    여태 이 필드를 안 보냈으므로 **오늘 돌고 있는 국내주식 예약 전략은 전부
    `auto`** 다 — 15:30 에 장이 닫힌 뒤에도 20:00 까지 주문을 낸다. 그것을
    정규장으로 좁히려면 고객은 **살아 있는 전략을 버리고 처음부터 다시 등록**하는
    수밖에 없었다.

    ★바꾸는 것은 접수 시간대 하나뿐이다★ 종목·수량·진입·익절·손절·만기는 손대지
    않는다. 실주문 경로도 손대지 않는다 — 어댑터는 `venue` 를 **받지도 않는다**
    (`app/adapters/` 전수 grep 0건). 이 값이 하는 일은 엔진의 접수 창 하나다.

    ★국내주식만★ 엔진의 `_kr_offhours_note` 가 첫 줄에서 `asset_class != 'stock'`
    이면 아무것도 하지 않는다. 코인·미국주식·선물옵션 전략의 이 값을 바꾸면
    화면에는 뭔가 한 것처럼 보이는데 엔진은 한 글자도 안 본다 — 400 으로 막는다.

    ★끝난 전략은 막는다★ 취소(`DELETE`)와 **같은 잣대**(`exited`·`expired`·
    `cancelled`). 지난 이야기의 접수 시간대를 고쳐 쓰지 않는다.
    ★`paused` 는 막지 않는다★ 재개하면 그 시간대로 다시 주문한다 — 오히려 멈춘
    동안 고쳐 두는 것이 고객이 하려는 일이다.
    """
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,   # 소유권 — 남의 전략은 없는 것으로 본다
    ).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.asset_class != "stock":
        raise HTTPException(
            400,
            "국내주식 예약 전략만 주문 접수 거래소를 지정할 수 있습니다 "
            f"(자산군: {_ac_label(s.asset_class)}).",
        )
    if s.status in ("exited", "expired", "cancelled"):
        raise HTTPException(400, f"이미 종료된 전략입니다 (지금 상태: {_strategy_status_label(s.status)}).")

    prev = getattr(s, "venue", None) or "auto"
    s.venue = body.venue
    db.commit()
    db.refresh(s)

    try:
        from app.services.audit_service import record_audit
        record_audit(
            db,
            user_id=current_user.id,
            action="STRATEGY_VENUE_RETARGET",
            instance_id=s.instance_id,
            meta={
                "strategy_id": s.id,
                "symbol": s.symbol,
                "asset_class": s.asset_class,
                "from_venue": prev,
                "to_venue": s.venue,
            },
        )
    except Exception:
        pass

    # 바뀐 뒤의 **사실**을 그대로 실어 보낸다 — 목록과 같은 한 벌(`venue` 포함).
    return _with_finq_condition_state(db, [_to_dict(s)])[0]


# ── 관리자 엔드포인트 ───────────────────────────────────────────────────────

@admin_router.get("", summary="[관리자] 전체 예약 매매 목록 + 필터")
def admin_list_scheduled(
    status: Optional[str] = None,
    asset_class: Optional[str] = None,
    user_id: Optional[int] = None,
    limit: int = 500,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """관리자용 — 모든 사용자의 ScheduledStrategy 조회 (감사/모니터링).

    필터:
      - status: pending_entry / entered / exited / expired / cancelled
      - asset_class: stock / crypto / futures
      - user_id: 특정 사용자만
    """
    q = db.query(ScheduledStrategy)
    if status:
        q = q.filter(ScheduledStrategy.status == status)
    if asset_class:
        q = q.filter(ScheduledStrategy.asset_class == asset_class)
    if user_id is not None:
        q = q.filter(ScheduledStrategy.user_id == user_id)
    rows = q.order_by(ScheduledStrategy.created_at.desc()).limit(min(limit, 2000)).all()

    # user_id → username 매핑 (조회 1회로 한정)
    uids = list({r.user_id for r in rows})
    users = (
        db.query(User.id, User.username, User.email)
        .filter(User.id.in_(uids))
        .all()
        if uids
        else []
    )
    umap = {u.id: {"username": u.username, "email": u.email} for u in users}

    out = []
    for s in rows:
        d = _to_dict(s)
        u = umap.get(s.user_id, {})
        d["username"] = u.get("username", "")
        d["email"] = u.get("email", "")
        out.append(d)
    return out


@admin_router.get("/summary", summary="[관리자] 예약 매매 통계 요약")
def admin_summary(
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """대시보드용 — 상태/자산군별 카운트 + 합계 손익."""
    from sqlalchemy import func

    total = db.query(func.count(ScheduledStrategy.id)).scalar() or 0

    by_status_rows = (
        db.query(ScheduledStrategy.status, func.count(ScheduledStrategy.id))
        .group_by(ScheduledStrategy.status)
        .all()
    )
    by_status = {s or "unknown": c for s, c in by_status_rows}

    by_asset_rows = (
        db.query(ScheduledStrategy.asset_class, func.count(ScheduledStrategy.id))
        .group_by(ScheduledStrategy.asset_class)
        .all()
    )
    by_asset = {a or "unknown": c for a, c in by_asset_rows}

    realized = (
        db.query(
            func.coalesce(func.sum(ScheduledStrategy.realized_pnl), 0.0),
            func.coalesce(func.avg(ScheduledStrategy.realized_pnl_pct), 0.0),
        )
        .filter(ScheduledStrategy.status == "exited")
        .one()
    )
    total_realized_pnl = float(realized[0] or 0)
    avg_realized_pct = float(realized[1] or 0)

    return {
        "total": total,
        "by_status": by_status,
        "by_asset_class": by_asset,
        "total_realized_pnl": total_realized_pnl,
        "avg_realized_pnl_pct": round(avg_realized_pct, 4),
    }


@admin_router.get("/{strategy_id}", summary="[관리자] 예약 매매 상세 (감사용)")
def admin_get_scheduled(
    strategy_id: int,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy_id).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    d = _to_dict(s)
    user = db.query(User).filter(User.id == s.user_id).first()
    if user:
        d["username"] = user.username
        d["email"] = user.email
    # 동의 텍스트 + IP 도 노출 (관리자 감사)
    d["user_consent_text"] = s.user_consent_text or ""
    d["user_consent_ip"] = s.user_consent_ip or ""
    return d


@admin_router.post("/{strategy_id}/force-cancel", summary="[관리자] 강제 취소")
def admin_force_cancel(
    strategy_id: int,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """관리자가 사용자 예약 매매를 강제 취소.

    Why: 시스템 점검 / 법적 이슈 / 사용자 동결 시 일괄 종료 필요.
    감사: AdminAuditLog 자동 영속 (v10 — 누가/언제/IP/대상 추적).
    """
    s = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == strategy_id).first()
    if not s:
        raise HTTPException(404, "전략을 찾을 수 없습니다.")
    if s.status in ("exited", "expired", "cancelled"):
        raise HTTPException(400, f"이미 종료된 전략입니다 (status={s.status}).")
    before_status = s.status
    s.status = "cancelled"
    s.note = (s.note or "") + " [관리자 강제 취소]"
    db.commit()
    db.refresh(s)

    # v10 — 관리자 액션 감사 기록
    try:
        from app.services.admin_audit import record_admin_action

        record_admin_action(
            db,
            admin,
            request,
            action="force_cancel_scheduled",
            target_type="scheduled",
            target_id=str(s.id),
            summary=f"ScheduledStrategy #{s.id} (user={s.user_id}) 강제 취소",
            payload={"before_status": before_status, "after_status": "cancelled"},
        )
    except Exception:
        pass  # 감사 실패가 메인 흐름 차단하면 안 됨

    return _to_dict(s)
