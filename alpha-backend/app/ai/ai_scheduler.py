"""
AI 작업 스케줄러

KST 기준 4개 타임슬롯:
  08:30 — 장전 브리핑 생성 + 앱 푸시 + 텔레그램 발송
  장중   — 실시간 이상 감지 시그널
  15:30 — 장 마감 요약 생성 + 앱 푸시 + 텔레그램 발송
  22:00 — AI 전략 최적화 실행
"""

import asyncio
import logging
from datetime import datetime, time, timedelta, timezone
from typing import Any, Callable, Coroutine, Dict, List, Optional

logger = logging.getLogger(__name__)

# ── KST 고정 ─────────────────────────────────────────────────────────────────
#   아래 스케줄 상수(08:30·15:30·22:00, 장 09:00~15:30)는 전부 **KST** 인데
#   과거엔 naive `datetime.now()` 로 비교했다. Dockerfile 에 TZ 설정이 없어
#   컨테이너는 UTC → 장전 브리핑이 08:30 UTC(=17:30 KST)에, 장중 시그널이
#   18:00~00:30 KST 에 발송되던 결함. 항상 KST 벽시계로 판정한다.
_KST = timezone(timedelta(hours=9))


def _now_kst() -> datetime:
    """현재 KST '벽시계' 시각 — 컨테이너 TZ 와 무관.

    ★naive 로 반환한다(tzinfo 제거)★ — `_seconds_until` 이 `replace(hour=...)`
    로 같은 종류의 datetime 과 빼기 연산을 하므로 aware/naive 를 섞으면 안 된다.
    """
    return datetime.now(timezone.utc).astimezone(_KST).replace(tzinfo=None)

# ── 모듈 레벨 임포트 (patch() 호환을 위해 필수) ──────────────────────────────
from app.ai.stock_recommender import AIStockRecommender
from app.ai.report_generator import ReportGenerator
from app.ai.anomaly_detector import AnomalyDetector
from app.ai.strategy_optimizer import AIStrategyOptimizer
from app.services.firebase_service import send_batch_push
from app.services.telegram_alert import send_telegram_alert
from app.db.database import SessionLocal
from app.models.models import User, DeviceToken, Strategy, Message
from app.services.closing_pnl import (
    RETURN_NOT_WIRED,
    closing_pnl_line,
    compute_closing_pnl,
)
from app.services.price_history import (
    fetch_closes_map,
    fetch_index_changes_settled,
    fetch_last_index_changes,
    real_closes_sync,
)
from app.services.kr_stock_search import resolve_name



# ── 앱 알림함 저장 ────────────────────────────────────────────────────────────
#   브리핑·마감 요약·이상 변동은 지금까지 **푸시만** 하고 아무 데도 남지 않았다.
#   푸시를 놓치거나 지우면 고객이 다시 볼 방법이 앱에 없었다(BACKLOG ⓜ).
#   `Message(user_id=None)` 은 전체 공지 행이고 `/api/notifications` 가 이걸 읽는다.
BROADCAST_BRIEFING = "BRIEFING"
BROADCAST_CLOSING = "CLOSING"
BROADCAST_ANOMALY = "ANOMALY"


def _format_codes_with_names(codes: List[str]) -> List[str]:
    """종목코드 리스트를 '이름(코드)' 형태로 변환. 이름 못 찾으면 코드만."""
    out = []
    for code in codes:
        name = resolve_name(code)
        if name:
            out.append(f"{name}({code})")
        else:
            out.append(code)
    return out


def save_broadcast_message(db, message_type: str, title: str, content: str,
                           user_id: Optional[int] = None) -> bool:
    """푸시와 **같은 문구**를 앱 알림함에 남긴다.

    ★`user_id` 를 주면 «그 고객만» 보는 행이다★ 장 마감 요약처럼 사람마다 글이
    다른 알림은 전체 공지로 남기면 남의 계좌 이야기가 섞인다. `/api/notifications`
    는 `user_id == 나` 이거나 `NULL`(전체 공지) 인 행을 읽는다(`messages.py:20`) —
    주지 않으면 종전과 같은 전체 공지다.

    ★§178★ 실패를 성공으로 위장하지 않는다 — 롤백하고 False 를 돌려주며 로그를
    남긴다. 저장이 실패해도 푸시 발송 자체는 막지 않는다(둘은 독립된 경로다).
    """
    try:
        db.add(Message(
            user_id=user_id,       # None 이면 전체 공지 — 특정 고객의 매매 기록이 아니다
            message_type=message_type,
            title=title,
            content=content,
        ))
        db.commit()
        return True
    except Exception as e:                                  # pragma: no cover - DB 장애
        try:
            db.rollback()
        except Exception:
            pass
        logger.error("[알림함] %s 저장 실패 — 앱에서 다시 볼 수 없습니다: %s",
                     message_type, e)
        return False


# ── 스케줄 타임 (KST) ──────────────────────────────────────────────────────────
MORNING_BRIEF_TIME = time(8, 30)
INTRADAY_SIGNAL_INTERVAL_SEC = 60     # 장중 1분 간격 시그널
CLOSING_REPORT_TIME = time(15, 30)
OPTIMIZATION_TIME = time(22, 0)

# 장 운영 시간 (실시간 시그널 실행 범위)
MARKET_OPEN_TIME = time(9, 0)
MARKET_CLOSE_TIME = time(15, 30)


def _seconds_until(target: time, now: Optional[datetime] = None) -> float:
    """target 시각까지 남은 초 계산 (당일 기준, 지났으면 익일)"""
    now = now or _now_kst()
    target_dt = now.replace(hour=target.hour, minute=target.minute, second=0, microsecond=0)
    diff = (target_dt - now).total_seconds()
    if diff < 0:
        diff += 86400  # 다음날
    return diff


def _is_market_open(now: Optional[datetime] = None) -> bool:
    now = now or _now_kst()
    t = now.time()
    # 주말 제외
    if now.weekday() >= 5:
        return False
    return MARKET_OPEN_TIME <= t <= MARKET_CLOSE_TIME


# ── 개별 태스크 래퍼 ──────────────────────────────────────────────────────────

async def _run_task(name: str, coro_fn: Callable[[], Coroutine[Any, Any, Any]]) -> None:
    """예외 안전하게 코루틴 실행"""
    try:
        logger.info(f"[AI Scheduler] {name} 시작")
        await coro_fn()
        logger.info(f"[AI Scheduler] {name} 완료")
    except Exception as e:
        logger.error(f"[AI Scheduler] {name} 실패: {e}", exc_info=True)


# ── 루프 함수들 ───────────────────────────────────────────────────────────────

async def run_morning_briefing_loop(
    morning_fn: Callable[[], Coroutine[Any, Any, Any]],
) -> None:
    """매일 08:30 장전 브리핑 실행 루프"""
    while True:
        wait = _seconds_until(MORNING_BRIEF_TIME)
        logger.info(f"[AI Scheduler] 장전 브리핑 대기 {wait:.0f}초 ({MORNING_BRIEF_TIME})")
        await asyncio.sleep(wait)
        await _run_task("장전 브리핑", morning_fn)
        await asyncio.sleep(60)  # 중복 실행 방지


async def run_intraday_signal_loop(
    signal_fn: Callable[[], Coroutine[Any, Any, Any]],
) -> None:
    """장중 실시간 시그널 루프 (1분 간격)"""
    while True:
        if _is_market_open():
            await _run_task("실시간 시그널", signal_fn)
        else:
            # 장 마감 시간 이후 — 다음 장 오픈까지 대기
            next_open = _seconds_until(MARKET_OPEN_TIME)
            if next_open > 3600:
                await asyncio.sleep(300)  # 장외 시간엔 5분마다 체크
                continue
        await asyncio.sleep(INTRADAY_SIGNAL_INTERVAL_SEC)


async def run_closing_report_loop(
    closing_fn: Callable[[], Coroutine[Any, Any, Any]],
) -> None:
    """매일 15:30 장 마감 요약 실행 루프"""
    while True:
        wait = _seconds_until(CLOSING_REPORT_TIME)
        logger.info(f"[AI Scheduler] 장 마감 요약 대기 {wait:.0f}초 ({CLOSING_REPORT_TIME})")
        await asyncio.sleep(wait)
        await _run_task("장 마감 요약", closing_fn)
        await asyncio.sleep(60)


async def run_optimization_loop(
    optimize_fn: Callable[[], Coroutine[Any, Any, Any]],
) -> None:
    """매일 22:00 전략 최적화 실행 루프"""
    while True:
        wait = _seconds_until(OPTIMIZATION_TIME)
        logger.info(f"[AI Scheduler] 전략 최적화 대기 {wait:.0f}초 ({OPTIMIZATION_TIME})")
        await asyncio.sleep(wait)
        await _run_task("전략 최적화", optimize_fn)
        await asyncio.sleep(60)


# ── 통합 스케줄러 ─────────────────────────────────────────────────────────────

class AIScheduler:
    """
    4개 루프를 asyncio.create_task로 병렬 실행하는 AI 스케줄러.

    사용법:
        scheduler = AIScheduler(
            morning_fn=my_morning_fn,
            signal_fn=my_signal_fn,
            closing_fn=my_closing_fn,
            optimize_fn=my_optimize_fn,
        )
        # FastAPI lifespan에서:
        scheduler.start()
    """

    def __init__(
        self,
        morning_fn: Optional[Callable] = None,
        signal_fn: Optional[Callable] = None,
        closing_fn: Optional[Callable] = None,
        optimize_fn: Optional[Callable] = None,
    ):
        self.morning_fn = morning_fn or _noop
        self.signal_fn = signal_fn or _noop
        self.closing_fn = closing_fn or _noop
        self.optimize_fn = optimize_fn or _noop
        self._tasks = []

    def start(self) -> None:
        """모든 AI 스케줄 루프를 백그라운드 태스크로 시작"""
        self._tasks = [
            asyncio.create_task(
                run_morning_briefing_loop(self.morning_fn),
                name="ai_morning_briefing",
            ),
            asyncio.create_task(
                run_intraday_signal_loop(self.signal_fn),
                name="ai_intraday_signal",
            ),
            asyncio.create_task(
                run_closing_report_loop(self.closing_fn),
                name="ai_closing_report",
            ),
            asyncio.create_task(
                run_optimization_loop(self.optimize_fn),
                name="ai_optimization",
            ),
        ]
        logger.info(f"[AI Scheduler] {len(self._tasks)}개 루프 시작 완료")

    def stop(self) -> None:
        for t in self._tasks:
            t.cancel()
        self._tasks.clear()
        logger.info("[AI Scheduler] 모든 루프 중단")

    @property
    def is_market_open(self) -> bool:
        return _is_market_open()


async def _noop() -> None:
    """빈 기본 핸들러"""


# ── 실제 핸들러 (완전 구현 — 08:30/15:30/22:00 자동 실행) ───────────────────

# 모의 종목 데이터 (실 데이터 연동 전 기본값)
_DEFAULT_WATCH_STOCKS = [
    "005930",  # 삼성전자
    "000660",  # SK하이닉스
    "035420",  # NAVER
    "035720",  # 카카오
    "005380",  # 현대차
    "207940",  # 삼성바이오로직스
    "006400",  # 삼성SDI
    "051910",  # LG화학
    "068270",  # 셀트리온
    "247540",  # 에코프로비엠
]


async def default_morning_handler() -> None:
    """
    08:30(KST) 장전 브리핑 파이프라인

    실행 순서:
      1. FDR 일봉 **실데이터**로 관심 종목 6시그널 분석
      2. ReportGenerator로 브리핑 문서 생성
      3. DB에서 활성 사용자 FCM 토큰 조회
      4. send_batch_push로 앱 푸시 발송
      5. send_telegram_alert로 요약 발송

    ★§178 정직 원칙★
      과거엔 `_build_mock_price_history()`(random.uniform 난수 워크)로 만든
      **가짜 주가**를 삼성전자·SK하이닉스 등 실종목 코드에 붙여 BUY/SELL 을 뽑고,
      그 결과를 **전체 활성 사용자에게 FCM 푸시**로 발송했다. 이제 실데이터가
      없는 종목은 제외하고, 전 종목이 조회 실패면 **아무것도 발송하지 않는다**.
    """
    logger.info("[Morning] ▶ 장전 브리핑 파이프라인 시작")
    now_str = _now_kst().strftime("%Y-%m-%d %H:%M")

    # 1. 종목 분석 — 실데이터만 사용
    closes_map = await fetch_closes_map(_DEFAULT_WATCH_STOCKS)
    unavailable = [c for c in _DEFAULT_WATCH_STOCKS if c not in closes_map]
    if not closes_map:
        # 전 종목 조회 실패 — 난수로 채워 브리핑을 '성공'시키지 않는다.
        logger.warning(
            "[Morning] 실데이터 조회 실패(%d종목 전부) — 브리핑 발송 중단 "
            "(§178: 추정치로 대체하지 않음)", len(_DEFAULT_WATCH_STOCKS)
        )
        return
    if unavailable:
        logger.warning("[Morning] 실데이터 없음 → 제외: %s", ", ".join(unavailable))

    recommender = AIStockRecommender()
    recommendations = [
        recommender.recommend(code, closes)
        for code, closes in closes_map.items()
    ]

    logger.info(f"[Morning] 종목 분석 완료 — {len(recommendations)}개 / BUY: "
                f"{sum(1 for r in recommendations if r.get('action') == 'BUY')}개")

    # 2. 브리핑 리포트 생성
    #    ★지수를 실제로 잰다(2026-09-17)★ 장 마감 요약은 앞 회차에 붙었는데
    #    장전 브리핑은 `market_data=None` 그대로여서, 08:30 푸시는 지수를 **한
    #    글자도** 말하지 않았다. 08:30 엔 「오늘 지수」가 아직 없으므로 **직전
    #    거래일 마감**을 날짜와 함께 적는다 — 날짜를 숨기면 연휴 뒤에 나흘 전
    #    값이 「전일대비」로 읽힌다(§178). 못 재면 줄 자체가 빠진다.
    index_changes = await fetch_last_index_changes()
    if index_changes:
        logger.info(f"[Morning] 직전 거래일 지수 — {index_changes}")
    else:
        logger.info("[Morning] 직전 거래일 지수 미확보 — 브리핑에서 지수 줄을 뺀다")

    generator = ReportGenerator()
    briefing = generator.generate_morning_briefing(
        recommendations=recommendations,
        market_data=index_changes,  # 잰 것만 담긴 dict(+as_of) — 못 재면 None
        anomalies=None,
    )
    # 텔레그램은 `summary` 를 그대로 싣는다 — 그 안에 이미 같은 지수 줄이 있다.
    index_line = ReportGenerator.index_summary_line(index_changes)

    sentiment = briefing.get("market_sentiment", "NEUTRAL")
    summary = briefing.get("summary", "장전 브리핑 준비 완료")
    buy_list = briefing.get("top_recommendations", [])
    buy_codes = [r.get("stock_code", "") for r in buy_list]
    buy_codes_with_names = _format_codes_with_names(buy_codes)

    # 3. FCM 푸시 — 활성 사용자 전체 발송
    push_title = f"📊 [핀큐AI] {now_str} 장전 브리핑"
    push_body = (
        f"시장 감성: {'🟢 상승' if sentiment == 'BULLISH' else '🔴 하락' if sentiment == 'BEARISH' else '🟡 중립'}"
    )
    # ★푸시·앱 알림함에도 같은 사실을 적는다★ 고객이 실제로 보는 곳은 여기다
    #   — `/api/ai/report/morning` 은 앱·PC 어느 화면도 부르지 않는다(소스로 셌다).
    if index_line:
        push_body += f" | {index_line}"
    if buy_codes:
        # 컴플라이언스: '추천'은 투자자문 표현 — 기술적 신호 '참고 후보'로 표기한다.
        push_body += f" | 신호 포착: {', '.join(buy_codes_with_names[:3])}"

    db = SessionLocal()
    try:
        # ★토큰이 하나도 없어도 남긴다★ 푸시를 못 받은 고객도 앱을 열면 볼 수 있어야 한다.
        save_broadcast_message(db, BROADCAST_BRIEFING, push_title, push_body)
        tokens = (
            db.query(DeviceToken.token)
            .join(User, User.id == DeviceToken.user_id)
            .filter(DeviceToken.is_active == True, User.is_active == True)
            .all()
        )
        token_list = [t[0] for t in tokens]
        if token_list:
            result = send_batch_push(tokens=token_list, title=push_title, body=push_body,
                                     data={"type": "morning_briefing", "sentiment": sentiment})
            logger.info(f"[Morning] FCM 푸시 발송 — 성공 {result.get('success_count', 0)} / "
                        f"실패 {result.get('failure_count', 0)}")
        else:
            logger.info("[Morning] FCM 발송 대상 없음 (등록 토큰 없음)")
    except Exception as e:
        logger.error(f"[Morning] FCM 조회/발송 실패: {e}")
    finally:
        db.close()
    # 4. 텔레그램 — 토니에게 요약 발송
    telegram_msg = (
        f"📊 <b>장전 브리핑 {now_str}</b>\n"
        f"{'─' * 24}\n"
        f"🎯 시장 감성: <b>{sentiment}</b>\n"
        f"📌 매수 신호 종목: <b>{', '.join(buy_codes_with_names) if buy_codes_with_names else '없음'}</b>\n"
        f"💬 {summary}\n"
        + (f"⚠️ 실데이터 없어 제외: {', '.join(unavailable)}\n" if unavailable else "")
        + f"{'─' * 24}\n"
        f"📎 FDR 일봉 실데이터 기반 참고 지표 — 투자권유·수익보장이 아닙니다.\n"
        f"⚡ 핀큐AI AI 스케줄러 자동 발송"
    )
    ok = send_telegram_alert(telegram_msg)
    logger.info(f"[Morning] 텔레그램 발송 {'성공' if ok else '실패 (BOT_TOKEN 미설정 or 오류)'}")
    logger.info("[Morning] ✅ 장전 브리핑 파이프라인 완료")


async def default_signal_handler() -> None:
    """
    장중 실시간 이상 감지 시그널 (1분 간격)

    실행 순서:
      1. AnomalyDetector로 관심 종목 이상 감지
      2. 임계치 초과 시 해당 사용자 FCM 푸시
    """
    detector = AnomalyDetector()
    anomalies = []

    # ★§178★ 과거엔 난수 주가로 '이상 감지'를 만들어 "세력 이상 감지!" 푸시를
    #   최대 500명에게 보냈다. 실데이터가 없으면 감지 자체를 하지 않는다.
    closes_map = await fetch_closes_map(_DEFAULT_WATCH_STOCKS[:5])  # 장중엔 상위 5개만
    if not closes_map:
        logger.warning("[Signal] 실데이터 조회 실패 — 이상 감지 건너뜀 (§178)")
        return

    for code, price_history in closes_map.items():
        try:
            result = detector.detect(code, price_history)
            if result and result.get("is_anomaly"):
                anomalies.append(result)
        except Exception:
            pass

    if anomalies:
        logger.info(f"[Signal] 이상 감지 {len(anomalies)}건 — 푸시 발송")
        codes = [a.get("stock_code", "") for a in anomalies]
        codes_with_names = _format_codes_with_names(codes)
        # 컴플라이언스: '세력'은 근거 없는 단정적 표현 — 관측 사실만 적는다.
        push_title = "⚡ 이상 변동 감지"
        push_body = f"{', '.join(codes_with_names)} — 통계적 이상 변동 (참고 지표)"
        db = SessionLocal()
        try:
            # ★토큰이 하나도 없어도 남긴다★ 푸시를 못 받은 고객도 앱을 열면 볼 수 있어야 한다.
            save_broadcast_message(db, BROADCAST_ANOMALY, push_title, push_body)
            tokens = (
                db.query(DeviceToken.token)
                .join(User, User.id == DeviceToken.user_id)
                .filter(DeviceToken.is_active == True, User.is_active == True)
                .limit(500)
                .all()
            )
            token_list = [t[0] for t in tokens]
            if token_list:
                send_batch_push(
                    tokens=token_list,
                    title=push_title,
                    body=push_body,
                    data={"type": "anomaly_signal"},
                )
        except Exception as e:
            logger.error(f"[Signal] FCM 발송 실패: {e}")
        finally:
            db.close()
    else:
        logger.debug("[Signal] 이상 없음 (정상 장세)")


async def default_closing_handler() -> None:
    """
    15:30 장 마감 요약 파이프라인 (완전 구현)

    실행 순서:
      1. ReportGenerator로 마감 요약 생성
      2. DB에서 활성 사용자 FCM 토큰 조회
      3. send_batch_push로 앱 푸시 발송
      4. send_telegram_alert로 토니에게 요약 발송
    """
    logger.info("[Closing] ▶ 장 마감 요약 파이프라인 시작")
    now_str = _now_kst().strftime("%Y-%m-%d %H:%M")

    # 1. 마감 리포트 생성
    #    ★§178★ 당일 포트폴리오 손익은 **아직 미연동**이다. 과거엔 하드코딩 0.0 을
    #    그대로 "오늘 수익률: +0.00%" 로 전체 사용자에게 푸시해, 산출된 적 없는
    #    수치를 실적처럼 보이게 했다. 미연동 사실을 그대로 표기한다.
    generator = ReportGenerator()

    # ★지수를 실제로 잰다(2026-09-17)★ 앞 회차는 «안 잰 것을 0% 로 적지 않게» 만
    #   했다 — 거짓말은 사라졌지만 고객은 장 마감 요약에서 코스피·코스닥 등락을
    #   **아예 못 봤다**. 시세는 이미 붙어 있으므로(FDR 일봉) 종가를 넣어 준다.
    #   못 재면 그대로 `None` 이라 이전과 같은 「미연동」 으로 돌아간다 — 지어낸
    #   값이 들어갈 자리는 없다(§178).
    #   ★15:30 «정각» 에는 오늘 봉이 아직 없을 수 있다(2026-09-17)★ 이 루프는 종가
    #   단일가가 끝나는 바로 그 순간에 돈다. 일봉이 아직 안 올라와 있으면 날짜 검사가
    #   값을 버려 고객은 또 빈칸을 본다 — 그래서 **다 찰 때까지 몇 분만** 다시 묻는다
    #   (`fetch_index_changes_settled`). 이미 올라와 있으면 첫 조회에서 끝나 **한 순간도
    #   늦어지지 않는다.** 끝내 못 재면 종전 그대로 「미연동」 이다 — 기다렸다고 값을
    #   지어내지 않는다(§178).
    index_changes = await fetch_index_changes_settled()
    if index_changes:
        logger.info(f"[Closing] 지수 등락률 조회 — {index_changes}")
    else:
        logger.info("[Closing] 지수 등락률 미확보 — 요약에 「미연동」 으로 적는다")

    report = generator.generate_closing_report(
        # ★0.0 을 건네지 않는다(2026-09-17)★ 종전에는 여기서 `return_pct: 0.0` 을
        #   넘겼고, 그 값이 요약 글의 「포트폴리오: 📈 +0.00%」 로 찍혀 **같은 텔레그램
        #   한 통 안에서** 바로 아래 「💰 오늘 수익률: 산출 미연동」 과 어긋났다.
        #   아래 `RETURN_NOT_WIRED` 이 막으려던 오해를 요약이 다시 만들고 있었다.
        portfolio_data=None,
        market_data=index_changes,  # 잰 것만 담긴 dict — 못 재면 None
        optimization_result=None,   # 실 연동 시: AI 최적화 결과
    )

    # ★「내일」을 말하지 않는다(2026-09-17)★ 이 글의 내용은 «오늘 잰 지수» 다.
    #   종전에는 푸시에 「내일: 박스권 흐름, 개별 종목 선별 대응 권장」 이 떴다
    #   (에뮬레이터 알림 목록에서 눈으로 봤다). 뒤쪽 권유 표현은 `report_generator`
    #   에서 걷어냈고, 앞쪽 「내일」 이라는 **틀**은 여기서 걷는다 — 라벨만 남으면
    #   같은 말이 여전히 «내일을 맞힌 말» 로 읽힌다.
    #   딕셔너리 키(`tomorrow_outlook`)는 그대로 둔다 — 저장된 옛 리포트와 `ai.py`
    #   응답이 그 이름을 쓰고 있어, 이름만 바꾸면 읽는 쪽이 조용히 빈칸이 된다.
    index_note = report.get("tomorrow_outlook") or "지수 등락률 미연동"
    summary = report.get("summary", "장 마감 요약 완료")

    # 2. FCM 푸시 — ★이제 «이 고객의» 오늘을 적는다(2026-09-17)★
    #    종전에는 한 벌의 글을 전체 고객에게 보냈다. 계좌 손익은 사람마다 다른데
    #    한 벌의 글에는 담을 수가 없어 첫 줄이 늘 「오늘 수익률: 산출 미연동」 이었다
    #    — 매일 15:30 에 **아무 말도 하지 않는** 알림이 한 통씩 쌓인 셈이다.
    #    고객별로 **직전 발송(어제 15:30) 이후** 청산된 예약매매 **와 코인 봇
    #    (WILD_SNIPER)** 거래를 상품별·정산 통화별로 갈라 세어 적는다
    #    (`closing_pnl` — 무엇을 세고 무엇을 빼는지 그 모듈에 적어 두었다).
    #    ★봇을 함께 세는 이유(2026-09-17)★ 종전에는 예약매매만 셌다 — 코인 봇
    #    하나만 켜 둔 고객은 봇이 밤새 몇 번을 청산해도 매일 「청산된 예약매매
    #    없음」 만 받았다. 두 상품을 **한 수로 합치지는 않는다**(원·USDT 도,
    #    고객이 켠 스위치도 다르다). ★구간이 «오늘» 이 아닌 이유(2026-09-17)★ 이 글은 15:30 에
    #    나가는데 코인은 자정까지, NXT 예약매매는 20:00 까지 청산이 이어진다 —
    #    KST 하루로 세면 그 건들이 그날 글에도, 다음 날 글에도 안 들어갔다.
    #    못 재면 종전과 같은 「산출 미연동」 이고, 0건이면 「없음」 이다
    #    — 0원이라고 적지 않고, 원과 USDT 를 한 수로 더하지도 않는다(§178).
    push_title = f"📉 [핀큐AI] {now_str} 장 마감 요약"
    market_part = f"오늘 지수: {index_note[:30]}"

    db = SessionLocal()
    try:
        # ★토큰이 하나도 없어도 남긴다★ 푸시를 못 받은 고객도 앱을 열면 볼 수 있어야 한다.
        user_ids = [row[0] for row in
                    db.query(User.id).filter(User.is_active == True).all()]
        rows = (
            db.query(DeviceToken.user_id, DeviceToken.token)
            .join(User, User.id == DeviceToken.user_id)
            .filter(DeviceToken.is_active == True, User.is_active == True)
            .all()
        )
        tokens_by_user: Dict[int, List[str]] = {}
        for uid, token in rows:
            tokens_by_user.setdefault(uid, []).append(token)

        ok_cnt = fail_cnt = pushed_users = 0
        for uid in user_ids:
            body = f"{closing_pnl_line(compute_closing_pnl(db, uid))} | {market_part}"
            save_broadcast_message(db, BROADCAST_CLOSING, push_title, body, user_id=uid)
            toks = tokens_by_user.get(uid) or []
            if not toks:
                continue
            # ★한 사람이 실패해도 나머지는 보낸다★ 종전 한 번의 배치 발송과 달리
            #   사람 수만큼 부른다 — 한 명의 토큰 오류로 그날 알림 전체가 사라지면 안 된다.
            try:
                result = send_batch_push(tokens=toks, title=push_title, body=body,
                                         data={"type": "closing_report"})
                ok_cnt += int(result.get("success_count", 0) or 0)
                fail_cnt += int(result.get("failure_count", 0) or 0)
                pushed_users += 1
            except Exception as e:  # noqa: BLE001
                logger.error(f"[Closing] uid={uid} FCM 발송 실패: {e}")
        logger.info(f"[Closing] 고객별 발송 — 대상 {len(user_ids)}명 / 푸시 {pushed_users}명 "
                    f"(성공 {ok_cnt} / 실패 {fail_cnt})")
    except Exception as e:
        logger.error(f"[Closing] FCM 조회/발송 실패: {e}")
    finally:
        db.close()

    # 3. 텔레그램 발송
    telegram_msg = (
        f"📉 <b>장 마감 요약 {now_str}</b>\n"
        f"{'─' * 24}\n"
        f"💰 오늘 수익률: <b>{RETURN_NOT_WIRED}</b> (고객 각자에게는 그 계좌의 오늘 청산 집계가 나간다)\n"
        f"📌 오늘 지수: {index_note}\n"
        f"💬 {summary}\n"
        f"{'─' * 24}\n"
        f"⚡ 핀큐AI AI 스케줄러 자동 발송"
    )
    ok = send_telegram_alert(telegram_msg)
    logger.info(f"[Closing] 텔레그램 발송 {'성공' if ok else '실패 (BOT_TOKEN 미설정 or 오류)'}")
    logger.info("[Closing] ✅ 장 마감 요약 파이프라인 완료")


def _strategy_symbol(strategy) -> Optional[str]:
    """전략에서 국내주식 6자리 종목코드를 뽑는다. 못 뽑으면 None.

    Strategy 에는 심볼 전용 컬럼이 없고 `settings`(자유형 dict)·`market_code` 에
    흩어져 있다. 흔한 키만 보수적으로 훑고, 6자리 숫자가 아니면 포기한다
    (코인 `KRW-BTC` 등은 여기서 다루지 않는다 — 아래 주석 참고).
    """
    candidates = []
    settings = getattr(strategy, "settings", None)
    if isinstance(settings, dict):
        # 2026-10-15 실측 ★ `shcode` 가 빠져 있었다 ★ 메인/서브 전략
        #   (`strategy_main_sub.py:150`·`:382` — LS/이베스트 말로 6자리 종목코드)은
        #   종목코드를 이 한 낱말로만 싣고 `market_code` 는 비워 둔다 ⇒ 이 낱말이
        #   없으면 그 전략은 한 건도 최적화되지 않는다(available=False 로 건너뜀).
        for key in ("symbol", "code", "stock_code", "ticker", "shcode"):
            v = settings.get(key)
            if v:
                candidates.append(str(v))
    mc = getattr(strategy, "market_code", None)
    if mc:
        candidates.append(str(mc))
    for c in candidates:
        c = c.strip()
        if len(c) == 6 and c.isdigit():
            return c
    return None


def _strategy_price_data(strategy) -> Optional[list]:
    """최적화용 일봉 종가(실데이터). 심볼을 못 찾거나 조회 실패면 None.

    ★§178★ None 이면 `optimize()` 가 백테스트를 **수행하지 않고**
    `available=False` 를 돌려준다 — 난수 점수로 채우지 않는다.
    ※코인(업비트)·해외주식 전략은 아직 이 경로에 배선되지 않았다. 그 전략들은
      '데이터 없음'으로 건너뛰며, 조용히 추정치로 대체되지 않는다.
    """
    code = _strategy_symbol(strategy)
    if not code:
        return None
    closes = real_closes_sync(code, days=180, min_len=60)
    if not closes:
        return None
    return [{"close": c} for c in closes]


async def default_optimize_handler() -> None:
    """
    22:00 전략 최적화 파이프라인 (완전 구현)

    실행 순서:
      1. DB에서 활성 전략 목록 조회
      2. AIStrategyOptimizer로 파라미터 최적화
      3. 최적화 결과를 DB에 저장
      4. 텔레그램으로 최적화 결과 발송
    """
    logger.info("[Optimizer] ▶ 전략 최적화 파이프라인 시작")
    now_str = _now_kst().strftime("%Y-%m-%d %H:%M")

    optimizer = AIStrategyOptimizer()
    optimized_count = 0
    results_summary = []
    skipped: list[str] = []
    strategies = []

    db = SessionLocal()
    try:
        # 활성 전략 조회 (최대 20개 처리)
        strategies = (
            db.query(Strategy)
            .filter(Strategy.is_active == True)
            .limit(20)
            .all()
        )

        logger.info(f"[Optimizer] 최적화 대상 전략 {len(strategies)}개")

        for strategy in strategies:
            try:
                # 현재 파라미터 구성 (Strategy 모델 필드 기반)
                current_params = {
                    "drop_rate": getattr(strategy, "drop_rate", 5.0),
                    "multiplier": getattr(strategy, "multiplier", 1.0),
                    "max_rounds": getattr(strategy, "max_rounds", 4),
                    "target_rate": getattr(strategy, "target_rate", 5.0),
                    "stop_loss": getattr(strategy, "stop_loss", -20.0),
                    "hold_ratio": getattr(strategy, "hold_ratio", 50.0),
                    "split_count": getattr(strategy, "split_count", 10),
                }

                # ★2026-08-08 실장애★ _strategy_price_data 는 FDR 네트워크 호출이라
                #   to_thread 없이 직접 부르면(과거 버그) 이 async 함수가 통째로
                #   이벤트 루프 위에서 블로킹된다 — 단일 워커에선 /api/health 를
                #   포함한 전 요청이 멈춘다. price_history._fdr_read 자체에도
                #   타임아웃을 넣었지만(방어 1선), 여기서도 워커 스레드로 뺀다
                #   (방어 2선 — 루프를 최적화 파이프라인 하나가 독점하지 않도록).
                price_data = await asyncio.to_thread(_strategy_price_data, strategy)
                result = optimizer.optimize(
                    strategy_id=str(strategy.id),
                    # ★고객이 그 전략을 부르는 이름을 같이 넘긴다★ 기록에 번호만 남으면
                    #   웹 「⚙ AI 전략 최적화 결과」 가 `전략 1` 만 적어, 전략이 여럿인
                    #   고객은 ⟪어느 전략의 결과인지⟫ 를 고를 수 없다. `name` 은
                    #   `strategies.name`(NOT NULL)이고 ⟪돈 때의 이름⟫ 으로 박힌다.
                    strategy_name=getattr(strategy, "name", None),
                    current_params=current_params,
                    price_data=price_data,
                )

                # ★§178★ 과거엔 결과 dict 만 오면 무조건 `optimized_count += 1` 하고
                #   "전략 #N: +0.0% 개선" 을 텔레그램으로 보냈다. 실제로는
                #   ①점수가 난수였고 ②반영 로직도 `result["best_params"]` 를 읽는데
                #   optimize() 는 그 키를 만든 적이 없어(`params_after` 임) 항상 {} →
                #   **아무것도 반영되지 않은 채 '최적화 완료'로 보고**되고 있었다.
                #   이제 수행 여부를 그대로 보고한다.
                if not (result and isinstance(result, dict)):
                    skipped.append(f"전략 #{strategy.id}: 결과 없음")
                    continue
                if not result.get("available"):
                    skipped.append(f"전략 #{strategy.id}: {result.get('reason', '수행 불가')}")
                    continue

                delta = result.get("delta_sharpe", 0.0)
                if result.get("improved"):
                    optimized_count += 1
                    results_summary.append(
                        f"전략 #{strategy.id}: 샤프 {delta:+.4f} 개선안 도출"
                    )
                else:
                    results_summary.append(f"전략 #{strategy.id}: 개선안 없음(현행 유지)")

            except Exception as e:
                logger.error(f"[Optimizer] 전략 #{strategy.id} 최적화 실패: {e}")
                db.rollback()
                skipped.append(f"전략 #{strategy.id}: 오류")

    except Exception as e:
        logger.error(f"[Optimizer] DB 조회 실패: {e}")
    finally:
        db.close()

    # 활성 전략이 없으면 그냥 없다고 보고한다.
    #   과거엔 기본 파라미터로 1회 더 돌려 "기본 전략 최적화" 를 결과로 실었는데,
    #   실 데이터 없이 돌던 난수 백테스트라 아무 의미가 없었다.
    if not strategies:
        results_summary.append("활성 전략 없음 — 최적화 대상 없음")

    # 텔레그램 발송 — 개선안 '도출'과 '반영'은 다르다. 반영은 하지 않는다.
    summary_text = "\n".join(results_summary) if results_summary else "최적화 대상 없음"
    skipped_text = ("\n⚠️ 건너뜀:\n" + "\n".join(skipped)) if skipped else ""
    telegram_msg = (
        f"🤖 <b>AI 전략 최적화 {now_str}</b>\n"
        f"{'─' * 24}\n"
        f"📈 개선안 도출: <b>{optimized_count}개</b> (자동 반영 안 함 — 검토용)\n"
        f"📊 결과:\n{summary_text}"
        f"{skipped_text}\n"
        f"{'─' * 24}\n"
        f"⚡ 핀큐AI AI 스케줄러 자동 발송"
    )
    ok = send_telegram_alert(telegram_msg)
    logger.info(f"[Optimizer] 텔레그램 발송 {'성공' if ok else '실패 (BOT_TOKEN 미설정 or 오류)'}")
    logger.info(f"[Optimizer] ✅ 전략 최적화 파이프라인 완료 — {optimized_count}개 처리")


def create_default_scheduler() -> AIScheduler:
    """완전 구현된 핸들러로 구성된 스케줄러 반환"""
    return AIScheduler(
        morning_fn=default_morning_handler,
        signal_fn=default_signal_handler,
        closing_fn=default_closing_handler,
        optimize_fn=default_optimize_handler,
    )
