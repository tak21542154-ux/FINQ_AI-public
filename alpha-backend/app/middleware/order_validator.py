"""
5단계 주문 검증 미들웨어 (Order Validation Middleware)

Step 1: 라이센스 유효성 (만료 / 잠금 체크)
Step 2: 증권사 연결 상태
Step 3: 주문 금액 한도 (종목당 / 일일)
Step 4: 리스크 체크 (동시 보유 종목 수, 손실 한도)
Step 5: 중복 주문 방지 (동일 종목 5초 이내)
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.models import (
    Account,
    Holding,
    License,
    Order,
    OrderLog,
    User,
)

logger = logging.getLogger(__name__)

# ── 기본 한도 설정 (라이센스 레벨별 오버라이드 가능) ─────────────────

DEFAULT_LIMITS = {
    # ★토니 결정 (2026-10-28 §5-A-3 · 이 표는 그 결정의 구현이다)★
    #   「무료체험 실계좌 한도 1천만원」 — 일일 누적 매수 1,000,000 -> 10,000,000.
    #   종목당(단일 주문) 500,000 은 **그대로 둔다**: 결정문은 «실계좌 한도»(하루 누적)를
    #   말했고, 1회 주문 상한을 함께 올리라는 말은 없었다. 체험 회원의 오입력을 막는
    #   마지막 칸이라 사람이 말하지 않은 숫자를 이 자리에서 올리지 않는다.
    "trial":   {"per_stock": 500_000,   "daily": 10_000_000, "max_stocks": 3,  "daily_loss": 100_000},
    "starter": {"per_stock": 1_000_000, "daily": 3_000_000,  "max_stocks": 5,  "daily_loss": 300_000},
    "pro":     {"per_stock": 5_000_000, "daily": 10_000_000, "max_stocks": 10, "daily_loss": 500_000},
    "vip":     {"per_stock": 20_000_000,"daily": 50_000_000, "max_stocks": 20, "daily_loss": 2_000_000},
}

# ★결제 등급 어휘도 같은 표를 본다 (2026-09-30)★
#   `License.type` 에 들어오는 값은 위 넷만이 아니다. **판매 등급 어휘**
#   (gold·platinum·diamond)가 실제로 쓰인다 ::
#     · `services/deposit_telegram_bot.py:347` 의 `lic.type = grade` — 사장이
#       텔레그램으로 「홍길동 다이아 5」 를 보내면 `GRADE_ALIASES` 가 `diamond`
#       로 옮겨 그대로 적힌다. ★지금 운영이 쓰는 수기 입금 확인 경로다.★
#     · 같은 파일 `:326` 은 새 라이센스를 `type=grade or "gold"` 로 만든다 —
#       등급을 안 적으면 **기본값이 `gold`** 다.
#     · `license_service.PLAN_DAYS` 에도 셋이 다 있다(`upgrade_subscription` 경유).
#   그런데 이 표에는 넷뿐이라, 아래 두 조회(`:190`·`:240`)와 예약매매 쪽
#   (`engine/scheduled_strategy_engine.py:_limit_blocks_buy`)의
#   `DEFAULT_LIMITS.get(lic.type, DEFAULT_LIMITS["trial"])` 이 ★돈을 낸 고객을
#   체험판 한도로 떨어뜨렸다★ — 다이아(1,100만원)를 결제한 고객이 종목당
#   **50만원** 넘는 주문을 수동·예약매매 **양쪽에서** 거부당한다.
#
#   ★새 정책을 짓지 않는다★ 짝은 이 저장소가 **이미 두 곳에 적어 둔 것**이다 ::
#     · `services/virtual_account.py:GRADE_TO_LICENSE_TYPE`
#       — gold→starter · platinum→pro · diamond→vip
#     · `services/instance_manager.py:LICENSE_TIERS` 의 이름표
#       — starter=「🥇 골드」 · pro=「🥈 플래티넘」 · vip=「💎 다이아」
#   같은 dict 객체를 가리키게 해 두 어휘가 **갈라질 수 없게** 한다(한쪽만 고쳐
#   한도가 어긋나는 일이 이 표에서는 일어나지 않는다).
DEFAULT_LIMITS["gold"] = DEFAULT_LIMITS["starter"]
DEFAULT_LIMITS["platinum"] = DEFAULT_LIMITS["pro"]
DEFAULT_LIMITS["diamond"] = DEFAULT_LIMITS["vip"]

# ★표에 없는 등급을 «조용히» 체험판으로 떨어뜨리지 않는다 (2026-10-01)★
#   위 표는 일곱 낱말(trial·starter·pro·vip·gold·platinum·diamond)뿐인데
#   `License.type` 에는 **그 밖의 값도 실제로 들어온다** ::
#     · `api/routes/admin_payment.py:91` `UNGRADED_LICENSE_TYPE = "paid"`
#       — 운영자가 등급을 **안 적고** 결제를 등록하면 그대로 `"paid"` 다.
#       ★월요금(5만·15만…) 결제의 흔한 꼴이다★
#     · `api/routes/admin_members.py:310` `MIGRATED_LICENSE_TYPE = "paid"`
#       — 이관(유료) 회원 전원이 `"paid"` 로 선다.
#   그 값들은 `DEFAULT_LIMITS.get(...)` 의 기본값에 걸려 **체험판 한도**
#   (종목당 50만원)로 떨어진다. ★어느 한도를 줄지는 실자금이 걸린 «사람이 정할 몫»
#   이라 이 자리가 지어내지 않는다★ (BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
#
#   ★그러나 «떨어진 사실»을 숨기는 것은 §178 위반이다★ 종전에는 거부 사유가
#   「종목당 주문 한도 초과 (11,000,000원 > 500,000원)」 한 줄이었다. 돈을 낸 고객은
#   그 50만원이 **자기가 산 한도**라고 읽고, 상담원도 같은 줄을 보고 「한도가 맞다」고
#   답한다 — 원인(등급이 안 적혀 있다)을 볼 자리가 **0곳**이었다.
#   그래서 한도 값은 한 줄도 안 바꾸고, **사유에 원인만** 적는다.

def limits_for_license_type(license_type: Optional[str]) -> Tuple[dict, Optional[str]]:
    """(적용할 한도, 표에 없던 등급 or None).

    표에 있는 등급이면 둘째 값이 `None` 이다 — 종전과 **완전히 같은 한도**를 쓴다.
    없으면 체험판 한도를 쓰되(종전 동작 그대로) 그 등급 이름을 함께 돌려줘
    호출부가 사유에 적을 수 있게 한다.
    """
    key = (license_type or "").strip() or "trial"
    limits = DEFAULT_LIMITS.get(key)
    if limits is not None:
        return limits, None
    return DEFAULT_LIMITS["trial"], key


def unknown_grade_text(unknown_grade: Optional[str]) -> str:
    """«왜 체험판 한도인가» **한 문장**. 표에 있는 등급이면 빈 문자열.

    ★새 정책을 말하지 않는다★ 「등급이 안 적혀 있다 · 문의하라」는 사실뿐이고,
    한도를 올려 준다는 약속은 한 글자도 없다.

    ★한 자리에서만 짓는다 (2026-10-01)★ 이 문장을 읽는 곳이 둘이 되었다 ::
      ⑴ 주문 거부 사유(수동·예약매매 — `unknown_grade_note` 가 앞에 « — » 만 붙인다)
      ⑵ 「내 라이선스」 화면(`api/routes/account.py` → PC `MyLicenseModal`)
    같은 사실을 경로마다 다르게 말하지 않도록 **문장 자체는 여기 하나뿐**이다.
    """
    if not unknown_grade:
        return ""
    return (
        f"결제 등급이 «{unknown_grade}» 로만 적혀 있어 등급별 한도를 찾지 못했습니다."
        " 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면"
        " 고객센터에 문의해 주세요."
    )


def unknown_grade_admin_note(unknown_grade: Optional[str]) -> str:
    """★결제를 등록한 **운영자**가 그 자리에서 읽는 한 마디★ 아니면 빈 문자열.

    ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵒᵖⁿᵒᵗᵉ¹`) ──────────────────────────────
    위 두 문장(`unknown_grade_text`·`unknown_grade_note`)은 **고객**이 읽는 자리다 —
    주문 거부 사유·PC 두 자리·폰 두 자리. 그런데 그 상황을 **만든 사람**(결제를
    등록한 운영자)은 그 순간 아무 말도 듣지 못했다 ::
      · `api/routes/admin_payment.py` 의 응답 `message` 는 등급이 **표에 있을 때만**
        「· 등급 gold」 를 붙인다 — ★모를 때는 한 글자도 말하지 않았다★.
      · `payment-bot/bot_enhanced.py` 는 `grade` 를 **안 보내고**(월요금 5만원은
        `infer_from_amount` 가 등급을 못 짚는다) 응답의 `message` 도 **안 읽는다** —
        운영자는 초록 「✅ 결제 등록 완료」만 보았다.
    그래서 돈을 낸 고객이 체험판 한도(종목당 50만원)에 묶인 것을 **아무도 모른 채**
    지나갔고, 고객이 주문을 내 **막힌 뒤** 전화해야 드러났다.

    ★새 정책도 새 한도도 짓지 않는다★ 숫자는 `DEFAULT_LIMITS["trial"]` 에서 읽고,
    고치는 법은 이 저장소가 **이미 가진 길**뿐이다 — 이 경로의 `grade` 칸이나
    텔레그램 `/등급 홍길동 골드`(`deposit_telegram_bot.GRADE_ALIASES`).
    「한도를 올려 준다」는 약속은 **0글자**다(§178 — `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹` 이 그 질문을 쥐고 있다).
    """
    # ★`limits_for_license_type` 과 **같은 정규화**를 쓴다★ 그쪽이 공백뿐인 값을
    #   `trial` 로 옮겨 애초에 «모르는 등급» 으로 세지 않으므로, 여기서도 공백은
    #   «없음» 이다 — 빈 이름(«   »)을 운영자에게 보여 주지 않는다.
    grade = (unknown_grade or "").strip()
    if not grade:
        return ""
    unknown_grade = grade
    per_stock = DEFAULT_LIMITS["trial"]["per_stock"]
    return (
        f" · ⚠️ 등급이 «{unknown_grade}» 로만 적혀 한도표에 없습니다"
        f" — 이 회원은 지금 체험판 한도(종목당 {per_stock:,}원)로 주문이 막힙니다."
        " 등급을 지정해 다시 등록하거나 «/등급 이름 골드» 로 맞춰 주세요."
    )


def unknown_grade_note(unknown_grade: Optional[str]) -> str:
    """거부 사유에 덧붙일 «왜 체험판 한도인가» 한 마디. 아니면 빈 문자열.

    사유 줄 뒤에 이어 붙는 자리라 « — » 로 시작한다. 문장은
    `unknown_grade_text` 가 짓는다(★글자가 갈라질 수 없다★).
    """
    text = unknown_grade_text(unknown_grade)
    return f" — {text}" if text else ""

# ★주문을 막는 라이선스 «상태»를 영문 DB 키로 읽히지 않는다 (2026-10-01)★
#   종전 `_step1_license` 는 `f"라이센스가 {lic.status} 상태입니다."` 한 줄이라
#   고객이 주문을 내다 막히면 ★「라이센스가 expired 상태입니다」★ 를 읽었다.
#   이 글자는 `HTTPException(400, f"[Step {n}] {reason}")` 로 그대로 나간다
#   (`api/routes/order.py:47`·`:187` → PC·폰의 주문 실패 안내).
#
#   ★이것은 «만료된 고객이 늘 읽는» 줄이다 — 드문 갈래가 아니다★ 만료 처리는
#   `services/license_service.py:461` · `services/trial_expiry_scheduler.py:159`
#   가 `lic.status = "expired"` 로 적는다. 그래서 두 줄 아래의 한글 문장
#   (「라이센스가 만료되었습니다.」, `end_date` 갈래)은 ★스케줄러가 아직 안 돈
#   그 틈에만★ 보이고, 정작 **정상적으로 만료된 고객**은 영문 키를 읽었다.
#   한 제품이 같은 사실을 두 글자로 부른 자리다.
#
#   ★판정은 한 칸도 안 바뀐다★ 막는 상태의 «집합»이 이 표의 키 그대로라서
#   (`in (...)` 튜플을 이 표로 대신한다) 거부 여부·대상·단계가 종전과 같고,
#   바뀌는 것은 **고객이 읽는 문장**뿐이다. 상태를 하나 더 막고 싶으면 여기에
#   문장과 함께 적어야 한다 — ★영문 키가 다시 샐 자리가 없다★.
BLOCKING_LICENSE_STATUS_TEXT: Dict[str, str] = {
    # `end_date` 갈래가 쓰는 문장과 ★한 글자도 다르지 않다★ — 같은 사실이다.
    "expired": "라이센스가 만료되었습니다.",
    # `license_service.change_plan:549` 이 옛 라이선스를 이 값으로 닫는다.
    "cancelled": "라이센스가 해지되었습니다.",
}

DUPLICATE_ORDER_WINDOW = 5.0  # 초 — 동일 종목 중복 주문 방지 창


# ── 검증 결과 ──────────────────────────────────────────────────────

@dataclass
class ValidationResult:
    passed: bool
    failed_step: Optional[int] = None
    reason: Optional[str] = None


# ── 중복 주문 방지 캐시 (in-memory, user_id → {stock_code: timestamp}) ─

_recent_orders: Dict[int, Dict[str, float]] = {}


def _record_order_time(user_id: int, stock_code: str):
    if user_id not in _recent_orders:
        _recent_orders[user_id] = {}
    _recent_orders[user_id][stock_code] = time.monotonic()


def _check_duplicate(user_id: int, stock_code: str) -> bool:
    """True = 중복(차단), False = 통과"""
    user_orders = _recent_orders.get(user_id, {})
    last_time = user_orders.get(stock_code)
    if last_time is None:
        return False
    elapsed = time.monotonic() - last_time
    return elapsed < DUPLICATE_ORDER_WINDOW


# ── 5단계 검증기 ───────────────────────────────────────────────────

class OrderValidator:
    """
    5단계 주문 검증. 각 step은 독립적으로 log를 남기고,
    실패 시 HTTP 400 예외를 발생시킵니다.
    """

    def validate(
        self,
        db: Session,
        user: User,
        stock_code: str,
        order_price: float,
        order_quantity: int,
        order_type: str,  # BUY / SELL
        queue_id: Optional[int] = None,
        order_number: Optional[str] = None,
    ) -> ValidationResult:
        """동기 5단계 검증 실행. 실패 시 HTTPException 발생."""
        total_amount = order_price * order_quantity
        steps = [
            (1, self._step1_license,      (db, user)),
            (2, self._step2_broker,       (db, user)),
            (3, self._step3_amount_limit, (db, user, stock_code, total_amount, order_type)),
            (4, self._step4_risk,         (db, user, stock_code, total_amount)),
            (5, self._step5_duplicate,    (user.id, stock_code)),
        ]

        for step_num, fn, args in steps:
            ok, reason = fn(*args)
            self._write_log(
                db, queue_id, order_number, user.id, step_num, ok, reason
            )
            if not ok:
                logger.warning(
                    f"[Validator] Step {step_num} 실패 "
                    f"(user={user.id}, stock={stock_code}): {reason}"
                )
                raise HTTPException(status_code=400, detail=f"[Step {step_num}] {reason}")

        # 모두 통과 → 중복 방지 캐시 기록
        _record_order_time(user.id, stock_code)
        return ValidationResult(passed=True)

    # ── Step 1: 라이센스 유효성 ─────────────────────────────────────

    def _step1_license(self, db: Session, user: User) -> Tuple[bool, str]:
        lic = (
            db.query(License)
            .filter(License.user_id == user.id)
            .order_by(License.created_at.desc())
            .first()
        )
        if not lic:
            return False, "라이센스가 없습니다."
        if lic.status == "locked":
            return False, "라이센스가 잠금 상태입니다."
        if lic.status in BLOCKING_LICENSE_STATUS_TEXT:
            return False, BLOCKING_LICENSE_STATUS_TEXT[lic.status]
        if lic.end_date and lic.end_date < datetime.now(timezone.utc):
            return False, "라이센스가 만료되었습니다."
        return True, f"라이센스 유효 ({lic.type})"

    # ── Step 2: 증권사 연결 상태 ────────────────────────────────────

    def _step2_broker(self, db: Session, user: User) -> Tuple[bool, str]:
        """
        증권사 연결 상태 확인.
        실제 연동 시 BrokerAdapter.is_connected(user) 호출.
        현재는 Account 존재 여부로 스텁 검사.
        """
        account = db.query(Account).filter(Account.user_id == user.id).first()
        if not account:
            return False, "계좌 정보를 찾을 수 없습니다. 증권사 연동을 확인하세요."
        if not account.account_number:
            return False, "증권사 계좌번호가 등록되지 않았습니다."
        # BrokerRegistry를 통해 실제 연결 상태 확인
        from app.adapters.broker_registry import broker_registry
        broker_type = getattr(account, "broker_type", None) or "mock"
        adapter = broker_registry.get_adapter(
            user.id, broker_type, account.account_number
        )
        if adapter and adapter.is_connected():
            return True, f"증권사 연결 확인 (계좌: {account.account_number[-4:]}****)"
        # 어댑터 미등록이어도 계좌 존재하면 통과 (아직 연결 전일 수 있음)
        return True, f"증권사 연결 대기 (계좌: {account.account_number[-4:]}****)"

    # ── Step 3: 주문 금액 한도 ──────────────────────────────────────

    def _step3_amount_limit(
        self,
        db: Session,
        user: User,
        stock_code: str,
        total_amount: float,
        order_type: str,
    ) -> Tuple[bool, str]:
        lic = (
            db.query(License)
            .filter(License.user_id == user.id)
            .order_by(License.created_at.desc())
            .first()
        )
        limits, unknown_grade = limits_for_license_type(lic.type if lic else "trial")
        note = unknown_grade_note(unknown_grade)
        per_stock_limit = limits["per_stock"]
        daily_limit = limits["daily"]

        # 종목당 한도
        if total_amount > per_stock_limit:
            return (
                False,
                f"종목당 주문 한도 초과 ({total_amount:,.0f}원 > {per_stock_limit:,.0f}원){note}",
            )

        # 일일 누적 매수 한도 (BUY만 적용)
        if order_type == "BUY":
            today_start = datetime.now(timezone.utc).replace(
                hour=0, minute=0, second=0, microsecond=0
            )
            today_buy = (
                db.query(Order)
                .filter(
                    Order.user_id == user.id,
                    Order.order_type == "BUY",
                    Order.status.in_(["PENDING", "EXECUTED", "PARTIAL"]),
                    Order.created_at >= today_start,
                )
                .all()
            )
            daily_total = sum(o.order_price * o.order_quantity for o in today_buy)
            if daily_total + total_amount > daily_limit:
                return (
                    False,
                    f"일일 매수 한도 초과 (현재 {daily_total:,.0f}원 + {total_amount:,.0f}원 > {daily_limit:,.0f}원){note}",
                )

        return True, f"금액 한도 통과 ({total_amount:,.0f}원)"

    # ── Step 4: 리스크 체크 ──────────────────────────────────────────

    def _step4_risk(
        self,
        db: Session,
        user: User,
        stock_code: str,
        total_amount: float,
    ) -> Tuple[bool, str]:
        lic = (
            db.query(License)
            .filter(License.user_id == user.id)
            .order_by(License.created_at.desc())
            .first()
        )
        limits, unknown_grade = limits_for_license_type(lic.type if lic else "trial")
        note = unknown_grade_note(unknown_grade)
        max_stocks = limits["max_stocks"]
        daily_loss_limit = limits["daily_loss"]

        # 동시 보유 종목 수 체크
        account = db.query(Account).filter(Account.user_id == user.id).first()
        if account:
            current_holdings = (
                db.query(Holding)
                .filter(
                    Holding.account_id == account.id,
                    Holding.quantity > 0,
                )
                .all()
            )
            holding_codes = {h.stock_code for h in current_holdings}
            # 새 종목이면 +1
            if stock_code not in holding_codes and len(holding_codes) >= max_stocks:
                return (
                    False,
                    f"동시 보유 종목 한도 초과 (현재 {len(holding_codes)}/{max_stocks}){note}",
                )

        # 일일 손실 한도 체크 (실현 손익 기준)
        today_start = datetime.now(timezone.utc).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        today_sells = (
            db.query(Order)
            .filter(
                Order.user_id == user.id,
                Order.order_type == "SELL",
                Order.status == "EXECUTED",
                Order.executed_at >= today_start,
            )
            .all()
        )
        # 단순 손익: (체결가 - 주문가) × 수량 (양수=이익, 음수=손실)
        daily_pnl = sum(
            (o.executed_price - o.order_price) * o.executed_quantity
            for o in today_sells
            if o.executed_price and o.executed_quantity
        )
        if daily_pnl < -daily_loss_limit:
            return (
                False,
                f"일일 손실 한도 초과 (오늘 손실 {abs(daily_pnl):,.0f}원 > 한도 {daily_loss_limit:,.0f}원){note}",
            )

        return True, "리스크 체크 통과"

    # ── Step 5: 중복 주문 방지 ──────────────────────────────────────

    def _step5_duplicate(
        self, user_id: int, stock_code: str
    ) -> Tuple[bool, str]:
        if _check_duplicate(user_id, stock_code):
            return (
                False,
                f"동일 종목 {DUPLICATE_ORDER_WINDOW}초 이내 중복 주문 차단 ({stock_code})",
            )
        return True, "중복 주문 없음"

    # ── 검증 로그 기록 ─────────────────────────────────────────────

    def _write_log(
        self,
        db: Session,
        queue_id: Optional[int],
        order_number: Optional[str],
        user_id: int,
        step: int,
        passed: bool,
        message: str,
    ):
        try:
            log = OrderLog(
                queue_id=queue_id,
                order_number=order_number,
                user_id=user_id,
                action=f"validate_step{step}",
                message=f"{'PASS' if passed else 'FAIL'}: {message}",
            )
            db.add(log)
            db.commit()
        except Exception as e:
            logger.error(f"[Validator] 로그 저장 실패: {e}")


# 싱글턴 인스턴스
order_validator = OrderValidator()
