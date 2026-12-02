"""
토스페이먼츠 결제 서비스 (TossPayments API v1)

기능:
  1. 빌링키 발급 (카드 자동결제 등록)
  2. 빌링키로 결제 (정기결제)
  3. 일반 결제 승인 (단건)
  4. 결제 취소
  5. 결제 조회
  6. 정기결제 스케줄러 (월 자동 청구)

플랜:
  starter — 29,900원/월 (30일)
  pro     — 49,900원/월 (30일)
  vip     — (향후 추가)
"""

import asyncio
import base64
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────────────────
# 플랜 정의
# ──────────────────────────────────────────────────────────

PLAN_PRICES: dict[str, int] = {
    "starter": 29_900,
    "pro":     49_900,
    "vip":     99_900,
}

PLAN_NAMES: dict[str, str] = {
    "starter": "핀큐AI Starter 구독",
    "pro":     "핀큐AI Pro 구독",
    "vip":     "핀큐AI VIP 구독",
}

PLAN_DAYS: dict[str, int] = {
    "starter": 30,
    "pro":     30,
    "vip":     30,
}

# ──────────────────────────────────────────────────────────
# TossPayments 클라이언트
# ──────────────────────────────────────────────────────────

TOSS_BASE_URL = "https://api.tosspayments.com/v1"


def _get_toss_auth_header() -> str:
    """시크릿 키를 Base64 인코딩하여 Basic 인증 헤더 반환"""
    secret_key = os.getenv("TOSS_PAYMENTS_SECRET_KEY", "")
    if not secret_key:
        raise ValueError("[TossPayments] TOSS_PAYMENTS_SECRET_KEY 환경변수가 설정되지 않았습니다.")
    encoded = base64.b64encode(f"{secret_key}:".encode()).decode()
    return f"Basic {encoded}"


def _headers() -> dict:
    return {
        "Authorization": _get_toss_auth_header(),
        "Content-Type": "application/json",
    }


# ──────────────────────────────────────────────────────────
# 빌링키 발급 — POST /billing/authorizations/issue
# ──────────────────────────────────────────────────────────

async def issue_billing_key(
    customer_key: str,
    auth_key: str,  # 카드 등록 후 프론트에서 전달받은 authKey
) -> dict:
    """
    토스페이먼츠 빌링키 발급
    Returns: { billingKey, cardCompany, cardNumber, ... }
    """
    payload = {
        "customerKey": customer_key,
        "authKey": auth_key,
    }
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.post(
            f"{TOSS_BASE_URL}/billing/authorizations/issue",
            headers=_headers(),
            json=payload,
        )
    if resp.status_code != 200:
        logger.error(f"[TossPayments] 빌링키 발급 실패: {resp.status_code} {resp.text}")
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 빌링키 결제 — POST /billing/{billingKey}
# ──────────────────────────────────────────────────────────

async def charge_billing_key(
    billing_key: str,
    customer_key: str,
    plan: str,
    order_id: Optional[str] = None,
) -> dict:
    """
    저장된 빌링키로 정기결제 실행
    Returns: TossPayments 결제 완료 응답 dict
    """
    amount = PLAN_PRICES.get(plan)
    if amount is None:
        raise ValueError(f"유효하지 않은 플랜: {plan}")

    if not order_id:
        order_id = f"ALPHA-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"

    payload = {
        "customerKey": customer_key,
        "amount": amount,
        "orderId": order_id,
        "orderName": PLAN_NAMES[plan],
        "customerEmail": None,  # 선택 — 이메일 알림 원하면 추가
        "taxFreeAmount": 0,
    }
    # None 제거
    payload = {k: v for k, v in payload.items() if v is not None}

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{TOSS_BASE_URL}/billing/{billing_key}",
            headers=_headers(),
            json=payload,
        )
    if resp.status_code != 200:
        logger.error(f"[TossPayments] 빌링 결제 실패: {resp.status_code} {resp.text}")
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 일반 결제 승인 — POST /payments/confirm
# ──────────────────────────────────────────────────────────

async def confirm_payment(
    payment_key: str,
    order_id: str,
    amount: int,
) -> dict:
    """
    프론트엔드에서 카드 결제 완료 후 서버에서 최종 승인
    """
    payload = {
        "paymentKey": payment_key,
        "orderId": order_id,
        "amount": amount,
    }
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{TOSS_BASE_URL}/payments/confirm",
            headers=_headers(),
            json=payload,
        )
    if resp.status_code != 200:
        logger.error(f"[TossPayments] 결제 승인 실패: {resp.status_code} {resp.text}")
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 결제 취소 — POST /payments/{paymentKey}/cancel
# ──────────────────────────────────────────────────────────

async def cancel_payment(
    payment_key: str,
    cancel_reason: str,
    cancel_amount: Optional[int] = None,  # None = 전액 취소
) -> dict:
    """
    결제 취소 (전액 또는 부분 취소)
    """
    payload: dict = {"cancelReason": cancel_reason}
    if cancel_amount is not None:
        payload["cancelAmount"] = cancel_amount

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{TOSS_BASE_URL}/payments/{payment_key}/cancel",
            headers=_headers(),
            json=payload,
        )
    if resp.status_code != 200:
        logger.error(f"[TossPayments] 결제 취소 실패: {resp.status_code} {resp.text}")
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 결제 조회 — GET /payments/{paymentKey}
# ──────────────────────────────────────────────────────────

async def get_payment(payment_key: str) -> dict:
    """결제 단건 조회"""
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(
            f"{TOSS_BASE_URL}/payments/{payment_key}",
            headers=_headers(),
        )
    if resp.status_code != 200:
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 주문번호로 결제 조회 — GET /payments/orders/{orderId}
# ──────────────────────────────────────────────────────────

async def get_payment_by_order(order_id: str) -> dict:
    """주문번호(orderId)로 결제 조회"""
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(
            f"{TOSS_BASE_URL}/payments/orders/{order_id}",
            headers=_headers(),
        )
    if resp.status_code != 200:
        raise TossPaymentError(resp.json())
    return resp.json()


# ──────────────────────────────────────────────────────────
# 예외
# ──────────────────────────────────────────────────────────

class TossPaymentError(Exception):
    """토스페이먼츠 API 오류"""
    def __init__(self, response: dict):
        self.code = response.get("code", "UNKNOWN")
        self.message = response.get("message", "결제 처리 중 오류가 발생했습니다.")
        super().__init__(f"[{self.code}] {self.message}")


# ──────────────────────────────────────────────────────────
# 정기결제 스케줄러 (내부 사용)
# ──────────────────────────────────────────────────────────

async def run_billing_loop() -> None:
    """
    매 12시간마다 구독 만료 D-1 이내 빌링키 보유 사용자에게
    자동 정기결제 실행. 성공 시 라이센스 갱신, 실패 시 텔레그램 알림.
    """
    logger.info("[BillingLoop] 정기결제 스케줄러 시작")
    while True:
        try:
            await asyncio.sleep(43_200)  # 12시간
            # 동기 헬퍼(_run_scheduled_billing)는 내부에서 asyncio.run 을 쓰므로,
            # 실행 중인 루프를 막지 않도록 스레드 executor 에서 실행한다.
            await asyncio.get_running_loop().run_in_executor(None, _run_scheduled_billing)
        except asyncio.CancelledError:
            logger.info("[BillingLoop] 정기결제 스케줄러 종료")
            break
        except Exception as exc:
            logger.error(f"[BillingLoop] 예기치 않은 오류: {exc}")


def _run_scheduled_billing() -> dict:
    """
    DB 조회 → 만료 임박 + 빌링키 보유 유저 자동 결제
    """
    from app.db.database import SessionLocal
    from app.models.models import License, User
    from app.models.payment import BillingKey, Payment
    from app.services.license_service import upgrade_subscription
    from app.services.telegram_alert import send_billing_alert

    db = SessionLocal()
    stats = {"charged": 0, "failed": 0, "skipped": 0}

    try:
        now = datetime.now(timezone.utc)
        tomorrow = now + timedelta(hours=24)

        # 만료 D-1 이내 + active 라이센스
        expiring_licenses = (
            db.query(License)
            .filter(
                License.status == "active",
                License.end_date <= tomorrow,
                License.end_date >= now,
            )
            .all()
        )

        for lic in expiring_licenses:
            user_id = lic.user_id
            # 빌링키 조회
            bk = db.query(BillingKey).filter(
                BillingKey.user_id == user_id,
                BillingKey.is_active == "true",
            ).first()

            if not bk:
                stats["skipped"] += 1
                continue

            plan = lic.type if lic.type in PLAN_PRICES else "starter"
            order_id = f"ALPHA-AUTO-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{user_id}"

            try:
                # 동기 컨텍스트(executor 스레드)에서 실행 — asyncio.run 이 루프 생성·종료를 보장(누수 없음).
                toss_resp = asyncio.run(
                    charge_billing_key(bk.billing_key, bk.customer_key, plan, order_id)
                )

                # DB 저장
                payment = Payment(
                    user_id=user_id,
                    payment_key=toss_resp.get("paymentKey"),
                    order_id=order_id,
                    order_name=PLAN_NAMES[plan],
                    amount=PLAN_PRICES[plan],
                    plan_type=plan,
                    billing_cycle="month",
                    billing_key=bk.billing_key,
                    customer_key=bk.customer_key,
                    status="done",
                    paid_at=datetime.now(timezone.utc),
                )
                db.add(payment)
                db.commit()

                # 라이센스 갱신
                upgrade_subscription(db, user_id, plan)
                stats["charged"] += 1

                # 텔레그램 알림
                user = db.query(User).filter(User.id == user_id).first()
                name = user.username if user else f"uid={user_id}"
                asyncio.run(send_billing_alert(
                    f"✅ 정기결제 성공: {name} | {plan} | {PLAN_PRICES[plan]:,}원"
                ))

            except Exception as exc:
                stats["failed"] += 1
                logger.error(f"[BillingLoop] 사용자 {user_id} 결제 실패: {exc}")
                asyncio.run(send_billing_alert(
                    f"❌ 정기결제 실패: uid={user_id} | {plan} | 오류: {exc}"
                ))

    finally:
        db.close()

    logger.info(f"[BillingLoop] 결과 — {stats}")
    return stats
