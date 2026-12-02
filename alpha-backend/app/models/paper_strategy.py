"""모의투자 전략매매(PaperScheduledStrategy) — 가상 계좌용 다단계 전략.

실전 예약매매(`app/models/models.py::ScheduledStrategy`)와 **같은 필드 이름**을
그대로 쓴다 — 데스크톱 `StrategyForm.tsx`(실전 전략 등록 폼)를 Phase 2 에서
그대로 재사용할 수 있게 하기 위해서다(토니 지시). 다른 점은 둘뿐이다:

  · `instance_id`(증권사 계좌) 대신 `market`(모의투자 자산군 키 —
    kr_stock/crypto/us_stock/spot/futures)을 쓴다. 모의투자 계좌는
    `(user_id, market)` 로 식별되고 증권사 계좌(인스턴스)가 없다.
  · 사전 동의(`consent_accepted`/`consent_signature`)가 **필수가 아니다.**
    실전 예약매매의 동의 문구는 "본인이 사전에 설정한 조건에 따라 실자금이
    자동 매매된다"는 사실에 대한 자본시장법 §6(무인가 일임매매) 대비용 —
    모의투자는 실자금이 움직이지 않으므로 그 법적 근거가 적용되지 않는다.
    (단, 감사 추적을 위해 컬럼 자체는 남겨 두고 값이 오면 저장한다.)

판단 로직(진입·DCA·익절·손절·트레일링)은 이 모델의 인스턴스를 그대로
`app/engine/scheduled_strategy_engine.py` 의 순수 판단 함수(`_check_entry_condition`
`_entry_met` `_dca_should_add` `_check_exit_condition` `_weighted_avg` 등)에 넘겨
재사용한다 — 그 함수들은 타입을 `ScheduledStrategy` 로 명시하지만 실제로는
속성 접근(duck typing)만 하므로 이 클래스에도 그대로 동작한다. 그래서 아래
필드 이름은 그 함수들이 읽는 이름과 **글자까지 같아야 한다**(마음대로 바꾸면
재사용이 깨진다).

주문 실행은 이 모듈이 하지 않는다 — 전부
`app/engine/paper_strategy_engine.py` 가 `paper_trading_service.place_order()`
를 통해서만 낸다(실호가 소진 체결).
"""

from __future__ import annotations

from sqlalchemy import (
    Boolean, Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text,
)
from sqlalchemy.sql import func

from app.db.database import Base

#: 모의투자 자산군 — paper_trading_service.MARKETS 의 키와 같다(글자까지).
PAPER_MARKETS = ("kr_stock", "crypto", "us_stock", "spot", "futures")

#: 전략 상태 — 실전 ScheduledStrategy 와 같은 이름을 쓴다(화면·문서 재사용).
#:   pending_entry → entered → exited (recursive 면 pending_entry 로 재무장)
#:   expired(만료) / cancelled(사용자 취소) 는 더 이상 평가하지 않는 종착 상태.
ACTIVE_STATUSES = ("pending_entry", "entered")


class PaperScheduledStrategy(Base):
    """모의투자(가상 계좌) 전략매매 — N차 분할매수·목표가·손절가·반복매매.

    (user_id, market) 이 가리키는 모의 계좌 하나에 종목 하나를 건다 — 실전의
    (user_id, instance_id) 조합과 같은 자리다.
    """

    __tablename__ = "paper_scheduled_strategies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    #: 모의투자 자산군 키 — paper_trading_service.MARKETS 의 키(kr_stock 등).
    market = Column(String(20), nullable=False, index=True)

    symbol = Column(String(30), nullable=False, index=True)
    symbol_name = Column(String(50), default="")

    # ── 진입 조건 (실전과 같은 이름 · _check_entry_condition / _entry_met 가 읽는다) ──
    entry_condition_type = Column(String(30), default="price_below")
    entry_value = Column(Float, default=0.0)
    entry_size_type = Column(String(20), default="krw")   # 'usdt' | 'krw' | 'shares' | 'percent_balance'
    entry_size_value = Column(Float, default=0.0)

    # ── 매도 조건 (실전과 같은 이름 · _check_exit_condition 이 읽는다) ──────────
    take_profit_pct = Column(Float, default=2.0)
    stop_loss_pct = Column(Float, default=1.5)
    trailing_arm_pct = Column(Float, nullable=True)
    trailing_distance_pct = Column(Float, nullable=True)
    use_market_exit = Column(Boolean, default=True)

    # ── 차수 물타기(DCA) — _dca_should_add / _weighted_avg 가 읽는다 ────────────
    dca_max_tiers = Column(Integer, default=1)
    dca_drop_pct = Column(Float, default=0.0)
    dca_multiplier = Column(Float, default=1.0)
    dca_current_tier = Column(Integer, default=0)
    dca_last_fill_price = Column(Float, default=0.0)

    # ── 절반매도(target_gravity) ─────────────────────────────────────────────
    half_sell_pct = Column(Float, nullable=True)
    half_sold = Column(Boolean, default=False)

    # ── 반복매매(recursive) ──────────────────────────────────────────────────
    recursive = Column(Boolean, default=False)
    recursive_max_cycles = Column(Integer, default=0)
    cycle_count = Column(Integer, default=0)

    # ── 보유선(holdprc) ──────────────────────────────────────────────────────
    hold_line_pct = Column(Float, nullable=True)

    # ── #8 자동보유선 — Phase 1 은 컬럼만 둔다(모델 필드는 실전과 같게 해
    #    Phase 2 폼 재사용을 막지 않되, 엔진은 아직 이 레벨을 평가하지 않는다).
    #    ★확인필요/미구현★ 평가 로직(`paper_strategy_engine`)에 이 값이 아직
    #    없다 — 등록은 받되 효과가 없으므로, 응답(`live_order_supported` 류)에
    #    고지해야 한다(§178: 조용한 미지원 금지).
    auto_hold_enabled = Column(Boolean, default=False)
    auto_hold_first_pct = Column(Float, default=3.0)
    auto_hold_step_pct = Column(Float, default=3.0)
    auto_hold_scale_pct = Column(Float, default=30.0)
    auto_hold_level = Column(Integer, default=0)

    # ── 종가매수/매도 — Phase 1 미평가(국내주식 장마감 스케줄이 전용 트리거가
    #    없는 '조회 시점 평가' 구조와 맞지 않아 뒤로 미룸). ★확인필요★
    sell_at_close = Column(Boolean, default=False)
    buy_at_close = Column(Boolean, default=False)
    close_time_kst = Column(String(5), default="15:20")

    # ── 분할매수/매도 — Phase 1 미평가(컬럼만). ★확인필요★
    split_buy_count = Column(Integer, default=1)
    split_buy_interval_sec = Column(Integer, default=30)
    split_buy_done = Column(Integer, default=0)
    split_sell_count = Column(Integer, default=1)
    split_sell_interval_sec = Column(Integer, default=30)
    split_sell_done = Column(Integer, default=0)
    split_next_at = Column(DateTime(timezone=True), nullable=True)

    # 신용거래 — 모의투자에는 의미가 없다(가상 계좌에 증거금 융자가 없다).
    # 컬럼은 폼 재사용을 위해 남기되 엔진은 항상 무시한다.
    use_credit = Column(Boolean, default=False)
    credit_type = Column(String(20), default="")

    # ── 상태 ────────────────────────────────────────────────────────────────
    status = Column(String(20), default="pending_entry", index=True)
    entry_filled_at = Column(DateTime(timezone=True), nullable=True)
    entry_fill_price = Column(Float, default=0.0)
    entry_fill_qty = Column(Float, default=0.0)
    exit_filled_at = Column(DateTime(timezone=True), nullable=True)
    exit_fill_price = Column(Float, default=0.0)
    exit_fill_qty = Column(Float, nullable=True)
    exit_reason = Column(String(30), default="")
    realized_pnl = Column(Float, default=0.0)
    realized_pnl_pct = Column(Float, default=0.0)

    #: 트레일링 스탑 계산용 고점 — 실전은 프로세스 메모리(`_high_prices`)에 두지만
    #: 모의투자 엔진은 상주 루프가 없는 "조회 시점 평가" 구조라 DB 에 들고 있어야
    #: 호출 사이에도 고점을 잃지 않는다.
    high_water_price = Column(Float, default=0.0)

    last_fail_reason = Column(String(400), default="")
    last_fail_at = Column(DateTime(timezone=True), nullable=True)

    last_check_at = Column(DateTime(timezone=True), nullable=True)
    last_check_note = Column(String(200), default="")

    # 유효기간
    expires_at = Column(DateTime(timezone=True), nullable=False)

    # 사전 동의 — 모의투자는 선택(필수 아님). 값이 오면 감사 추적용으로 저장한다.
    consent_accepted = Column(Boolean, nullable=True)
    consent_signature = Column(String(100), nullable=True)
    user_consent_at = Column(DateTime(timezone=True), nullable=True)

    note = Column(Text, default="")

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
