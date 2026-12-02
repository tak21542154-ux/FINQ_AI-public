"""
일일 자동 리포트 서비스 (Daily Report Service)
- 매일 16:00 KST 자동 실행
- 총 주문/체결 건수, 오류 건수, 회원 수익률, 시스템 자원
- FCM 푸시 + 텔레그램 발송
"""
import asyncio
import logging
import os
from datetime import datetime, timezone, date, timedelta
import httpx

logger = logging.getLogger(__name__)

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_REPORT_CHAT_ID") or os.getenv("TELEGRAM_ALERT_CHAT_ID", "")


# ──────────────────────────────────────────────────────────
# 데이터 수집
# ──────────────────────────────────────────────────────────

def _collect_order_stats(db) -> dict:
    """오늘 총 주문 / 체결 / 오류 건수"""
    try:
        from app.models.models import Order, OrderQueue
        from sqlalchemy import func

        today = date.today()
        tomorrow = today + timedelta(days=1)

        total_orders = (
            db.query(func.count(Order.id))
            .filter(Order.created_at >= today, Order.created_at < tomorrow)
            .scalar() or 0
        )
        executed_orders = (
            db.query(func.count(Order.id))
            .filter(
                Order.created_at >= today,
                Order.created_at < tomorrow,
                Order.status == "EXECUTED",
            )
            .scalar() or 0
        )
        failed_orders = (
            db.query(func.count(OrderQueue.id))
            .filter(
                OrderQueue.created_at >= today,
                OrderQueue.created_at < tomorrow,
                OrderQueue.status == "failed",
            )
            .scalar() or 0
        )

        return {
            "total": total_orders,
            "executed": executed_orders,
            "failed": failed_orders,
            "success_rate": round(executed_orders / total_orders * 100, 1) if total_orders > 0 else 0.0,
        }
    except Exception as e:
        logger.error(f"[DailyReport] 주문 통계 오류: {e}")
        return {"total": 0, "executed": 0, "failed": 0, "success_rate": 0.0}


def _collect_member_profit(db) -> dict:
    """전체 회원 수익률 요약"""
    try:
        from app.models.models import Account

        accounts = db.query(Account).all()
        if not accounts:
            return {"total_members": 0, "avg_profit_rate": 0.0, "positive_count": 0, "negative_count": 0}

        profit_rates = [a.total_profit_rate for a in accounts if a.total_profit_rate is not None]
        positive = sum(1 for r in profit_rates if r > 0)
        negative = sum(1 for r in profit_rates if r < 0)
        avg = round(sum(profit_rates) / len(profit_rates), 2) if profit_rates else 0.0

        return {
            "total_members": len(accounts),
            "avg_profit_rate": avg,
            "positive_count": positive,
            "negative_count": negative,
        }
    except Exception as e:
        logger.error(f"[DailyReport] 수익률 통계 오류: {e}")
        return {"total_members": 0, "avg_profit_rate": 0.0, "positive_count": 0, "negative_count": 0}


def _collect_system_resources() -> dict:
    """시스템 CPU / 메모리 사용률"""
    try:
        import psutil  # type: ignore

        cpu = psutil.cpu_percent(interval=1)
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage("/")
        return {
            "cpu_percent": cpu,
            "memory_percent": mem.percent,
            "memory_used_gb": round(mem.used / 1024**3, 2),
            "memory_total_gb": round(mem.total / 1024**3, 2),
            "disk_percent": disk.percent,
        }
    except ImportError:
        logger.warning("[DailyReport] psutil 미설치 — 시스템 자원 정보 없음")
        return {}
    except Exception as e:
        logger.error(f"[DailyReport] 시스템 자원 오류: {e}")
        return {}


def _collect_audit_error_count() -> int:
    """오늘 감사 로그 오류 건수"""
    try:
        from app.services.audit_service import get_audit_logs_today
        logs = get_audit_logs_today()
        return sum(1 for l in logs if l.get("result") in ("FAILED", "ERROR"))
    except Exception:
        return 0


# ──────────────────────────────────────────────────────────
# 발송
# ──────────────────────────────────────────────────────────

async def _send_telegram_report(report_text: str) -> None:
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        logger.warning("[DailyReport] 텔레그램 미설정")
        return
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            await client.post(url, json={"chat_id": TELEGRAM_CHAT_ID, "text": report_text, "parse_mode": "HTML"})
        logger.info("[DailyReport] 텔레그램 전송 완료")
    except Exception as e:
        logger.error(f"[DailyReport] 텔레그램 전송 실패: {e}")


async def _send_fcm_report(title: str, body: str) -> None:
    admin_tokens = os.getenv("FCM_ADMIN_TOKENS", "")
    if not admin_tokens:
        return
    try:
        from firebase_admin import messaging

        for token in admin_tokens.split(","):
            token = token.strip()
            if not token:
                continue
            try:
                msg = messaging.Message(
                    notification=messaging.Notification(title=title, body=body),
                    token=token,
                    data={"type": "daily_report"},
                )
                messaging.send(msg)
            except Exception as e:
                logger.warning(f"[DailyReport] FCM 토큰 실패: {e}")
        logger.info("[DailyReport] FCM 전송 완료")
    except ImportError:
        logger.warning("[DailyReport] firebase_admin 미설치")
    except Exception as e:
        logger.error(f"[DailyReport] FCM 전송 실패: {e}")


# ──────────────────────────────────────────────────────────
# 리포트 생성 + 발송
# ──────────────────────────────────────────────────────────

async def generate_and_send_daily_report() -> dict:
    """일일 리포트 생성 및 FCM + 텔레그램 발송"""
    from app.db.database import SessionLocal

    db = SessionLocal()
    try:
        order_stats = _collect_order_stats(db)
        member_profit = _collect_member_profit(db)
    finally:
        db.close()

    system_res = _collect_system_resources()
    audit_errors = _collect_audit_error_count()
    from zoneinfo import ZoneInfo
    now = datetime.now(timezone.utc)
    now_kst = now.astimezone(ZoneInfo("Asia/Seoul"))
    date_str = now_kst.strftime("%Y-%m-%d")

    report = {
        "date": date_str,
        "generated_at": now.isoformat(),
        "orders": order_stats,
        "audit_errors": audit_errors,
        "members": member_profit,
        "system": system_res,
    }

    # 텔레그램 메시지 포맷
    sys_info = ""
    if system_res:
        sys_info = (
            f"\n⚙️ <b>시스템 자원</b>\n"
            f"  • CPU: {system_res.get('cpu_percent', '-')}%\n"
            f"  • 메모리: {system_res.get('memory_percent', '-')}% "
            f"({system_res.get('memory_used_gb', '-')} / {system_res.get('memory_total_gb', '-')} GB)\n"
            f"  • 디스크: {system_res.get('disk_percent', '-')}%"
        )

    tg_text = (
        f"📊 <b>알파시스템 일일 리포트 — {date_str}</b>\n\n"
        f"📦 <b>주문 현황</b>\n"
        f"  • 총 주문: {order_stats['total']}건\n"
        f"  • 체결: {order_stats['executed']}건 (성공률 {order_stats['success_rate']}%)\n"
        f"  • 실패: {order_stats['failed']}건\n"
        f"  • 감사 오류: {audit_errors}건\n\n"
        f"👥 <b>회원 수익률</b>\n"
        f"  • 총 회원: {member_profit['total_members']}명\n"
        f"  • 평균 수익률: {member_profit['avg_profit_rate']}%\n"
        f"  • 수익 중: {member_profit['positive_count']}명\n"
        f"  • 손실 중: {member_profit['negative_count']}명"
        f"{sys_info}"
    )

    fcm_body = (
        f"주문 {order_stats['total']}건 | 체결 {order_stats['executed']}건 | "
        f"평균수익률 {member_profit['avg_profit_rate']}%"
    )

    await asyncio.gather(
        _send_telegram_report(tg_text),
        _send_fcm_report("📊 알파시스템 일일 리포트", fcm_body),
        return_exceptions=True,
    )

    logger.info(f"[DailyReport] 리포트 발송 완료: {date_str}")
    return report


# ──────────────────────────────────────────────────────────
# 16:00 KST 스케줄 루프
# ──────────────────────────────────────────────────────────

async def run_daily_report_loop() -> None:
    """매일 16:00 KST(07:00 UTC)에 일일 리포트 발송"""
    logger.info("[DailyReport] 일일 리포트 스케줄러 시작")
    KST_OFFSET = 9 * 3600  # UTC+9
    REPORT_HOUR_UTC = 7     # 16:00 KST = 07:00 UTC

    while True:
        now_utc = datetime.now(timezone.utc)
        # 다음 07:00 UTC 계산
        next_report = now_utc.replace(hour=REPORT_HOUR_UTC, minute=0, second=0, microsecond=0)
        if now_utc >= next_report:
            next_report = next_report.replace(day=next_report.day + 1)

        wait_seconds = (next_report - now_utc).total_seconds()
        logger.info(f"[DailyReport] 다음 리포트까지 {wait_seconds:.0f}초 대기")
        await asyncio.sleep(wait_seconds)

        try:
            await generate_and_send_daily_report()
        except Exception as e:
            logger.error(f"[DailyReport] 리포트 생성 오류: {e}")

        # 중복 실행 방지: 65초 대기 후 다음 사이클
        await asyncio.sleep(65)
