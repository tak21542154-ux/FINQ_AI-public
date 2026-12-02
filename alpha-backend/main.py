# ── .env → os.environ 로드 (다른 app 모듈 import 전에!) ─────────────────────────
# pydantic Settings 의 env_file=".env" 는 Settings 객체에만 값을 채우고 os.environ 은
# 건드리지 않는다. 그래서 os.getenv() 로 직접 읽는 텔레그램 봇/알림/소셜 등이 로컬에서
# 토큰을 못 봐 조용히 비활성화됐다. 여기서 .env 를 os.environ 에 로드해 통일한다.
# override=False(기본) — Render 등 실환경 var 가 이미 있으면 덮지 않음(.env 없으면 no-op).
import os as _os
import pathlib as _pl
try:
    from dotenv import load_dotenv as _load_dotenv
    _load_dotenv()  # 기본 override=False
except Exception:
    _envf = _pl.Path(__file__).with_name(".env")
    if _envf.exists():
        for _line in _envf.read_text(encoding="utf-8").splitlines():
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _v = _line.split("=", 1)
                _os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

import asyncio
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError as _SAOperationalError
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.core.config import settings, validate_production_settings
from app.services.db_outage_text import DB_OUTAGE_STATUS, db_outage_message
from app.services.server_error_text import SERVER_ERROR_STATUS, server_error_message
from app.services.db_probe import probe_db
from app.db.database import engine, Base
from app.middleware.security import SecurityMiddleware
from app.middleware.audit_middleware import AuditMiddleware
from app.middleware.disclaimer_middleware import DisclaimerMiddleware
from app.middleware.compression import SelectiveGZipMiddleware
from app.monitoring.prometheus_metrics import PrometheusMiddleware, metrics_router
from app.monitoring.logging_config import setup_logging

# 로깅 시스템 초기화 (앱 시작 직후)
setup_logging(
    log_level=getattr(settings, "LOG_LEVEL", "INFO"),
    enable_console=True,
    enable_json=True,
)

# ★2026-08-09 실장애 사후조치★
#   이 모듈은 lifespan 안에서 `logger.info` / `logger.warning` 를 쓰면서도
#   **logger 를 한 번도 정의하지 않았다.** 특히 소유자 계정 승격 부트스트랩의
#       except Exception as _e:
#           logger.warning(...)      ← NameError
#   는 "실패해도 무해하게 넘기려던" 핸들러가 **스스로 터지는** 구조였다.
#   DB 조회가 실패하는 순간 lifespan 이 NameError 로 죽고, uvicorn 기동이 실패해
#   앱이 아예 뜨지 않는다 — 밖에서는 무한 무응답으로만 보인다.
import logging as _logging  # noqa: E402
logger = _logging.getLogger("alpha.main")

# ══════════════════════════════════════════════════════════════════════════
# 백그라운드 루프 핸들 — ★참조를 잡아 두고, 죽으면 «말하게» 한다★ (2026-09-17)
#
# ── 왜 생겼나(실측) ──────────────────────────────────────────────────────
# lifespan 이 띄우는 백그라운드 루프가 **23개**인데, 전부
# `asyncio.create_task(...)` 의 반환값을 **아무도 안 잡고** 있었다. 거기엔
# 예약매매(`run_scheduled_strategy_loop`)·모의체결(`run_paper_pending_loop`)·
# 라이선스 만료(`run_trial_expiry_loop`)·입금 봇(`deposit_bot_loop`) 처럼
# **돈이 걸린 것들**이 들어 있다.
#
# ★둘이 문제다★
#  ⑴ 파이썬 문서가 못박은 계약 위반 — 「Save a reference to the result of this
#     function, to avoid a task disappearing mid-execution. The event loop only
#     keeps weak references to tasks.」 참조가 없으면 GC 가 실행 중인 태스크를
#     가져갈 수 있다.
#  ⑵ **죽어도 아무도 모른다** — `run_scheduled_strategy_loop` 은 `while True` 를
#     감싸는 `try` 가 없다. 한 번 터지면 루프가 끝나고, 예외는 Task 안에 갇힌 채
#     아무 데도 안 찍힌다. 고객 쪽 증상은 「예약매매가 그냥 안 돈다」 하나뿐이고,
#     전수 시험도 헬스체크도 초록이다(둘 다 «지금 도는 코드»만 본다).
#
# ★동작은 한 글자도 안 바꾼다★ 여기서 하는 일은 참조를 붙들고, 끝났을 때
# 사유를 로그로 남기는 것뿐이다. 다시 띄우지 않는다 — 되살리는 규칙은 루프마다
# 달라야 하고, 그건 이 자리가 정할 일이 아니다(§178: 모르는 것을 지어내지 않는다).
_BACKGROUND_TASKS: set = set()


def _on_background_done(task) -> None:
    """루프가 끝났다 — 왜 끝났는지 **반드시 한 줄 남긴다**."""
    _BACKGROUND_TASKS.discard(task)
    name = task.get_name()
    if task.cancelled():
        logger.info("[background] %s — 취소됨(서버 종료)", name)
        return
    exc = task.exception()
    if exc is not None:
        logger.error("[background] ★%s 가 멈췄습니다★ 다시 시작하지 않습니다 — %r",
                     name, exc, exc_info=exc)
    elif getattr(task, "_finq_oneshot", False):
        logger.info("[background] %s — 한 번 할 일을 마쳤습니다", name)
    else:
        # 루프인데 스스로 끝났다 = `while True` 를 빠져나왔다는 뜻이다.
        logger.warning("[background] ★%s 가 스스로 끝났습니다★ 다시 시작하지 않습니다", name)


def _spawn(coro, name: str, *, oneshot: bool = False):
    """백그라운드 루프를 띄우고 **참조를 붙든다**. `name` 은 로그에 그대로 찍힌다."""
    task = asyncio.create_task(coro, name=name)
    if oneshot:
        task._finq_oneshot = True   # noqa: SLF001 — 끝났을 때 로그 수위를 가르는 표식
    _BACKGROUND_TASKS.add(task)
    task.add_done_callback(_on_background_done)
    return task


from app.models.exchange_credential import ExchangeCredential  # noqa: F401 — 테이블 자동 생성
from app.models.trade_log import TradeLog  # noqa: F401 — 매매 감사 추적 테이블 자동 생성(create_all)
from app.api.routes import auth, account, market, strategy, stocks, info, order, messages, admin, push, trial
from app.api.routes import admin_members, admin_strategy, admin_monitor, notification
from app.api.routes import admin_config
from app.api.routes import admin_payment
from app.api.routes import admin_lifecycle
from app.api.routes import crm_admin
from app.api.routes import user_settings
from app.api.routes import crypto
from app.api.routes.crypto_backtest import router as crypto_backtest_router
from app.api.routes.coin_portfolio import router as coin_portfolio_router
from app.api.routes.futures import router as futures_router
from app.api.routes.futures_strategy import router as futures_strategy_router
from app.api.routes.gnuboard_admin import router as gnuboard_admin_router
from app.api.routes.gnuboard_ingest import router as gnuboard_ingest_router
from app.api.routes.admin_maintenance import router as admin_maintenance_router
from app.api.routes.consult import router as consult_router
from app.api.routes.cs import router as cs_router
from app.api.routes.payment import router as payment_router
from app.api.routes.social_auth import router as social_auth_router
from app.api.routes.health import router as health_router
from app.api.routes.sso import router as sso_router
from app.api.routes.content_sync import router as content_router
from app.api.routes.backtest import router as backtest_router
from app.api.routes.backtest_engine import router as backtest_engine_router  # 다자산 백테스트 엔진 + 성과 투명성: /api/backtest/*
from app.api.routes.ai import router as ai_router
from app.api.routes.ai_propose import router as ai_propose_router
from app.api.routes.ai_commentary import router as ai_commentary_router
from app.api.routes.ai_insights import router as ai_insights_router
from app.api.routes.ai_stock_analysis import router as ai_stock_analysis_router
from app.api.routes.community import router as community_router
from app.api.routes.support import router as support_router
from app.api.routes.instances import router as instances_router
from app.api.routes.sniper import router as sniper_router
from app.api.routes.scheduled_strategy import router as scheduled_strategy_router, admin_router as scheduled_strategy_admin_router
from app.api.routes.v10_admin import router as v10_admin_router
from app.api.routes.portfolio import (
    router as portfolio_router,
    admin_router as portfolio_admin_router,
    public_router as portfolio_public_router,
)
from app.api.routes.totp_auth import router as totp_auth_router
from app.api.routes.telegram_chatbot import (
    router as telegram_chatbot_router,
    admin_router as telegram_chatbot_admin_router,
)
from app.api.routes.ai_copilot import router as ai_copilot_router
from app.api.routes.daily_stats import router as daily_stats_router
from app.api.routes.storage import router as storage_router
from app.api.routes.broker_auth import router as broker_auth_router
from app.api.routes.settings import router as settings_router
from app.api.routes.strategy_main_sub import router as strategy_main_sub_router
from app.api.routes.stock_analysis import router as stock_analysis_router, public_router as stock_analysis_public_router
from app.api.routes.briefing import router as briefing_router, admin_router as briefing_admin_router
from app.api.routes.ai_autoresearch import router as ai_autoresearch_router, admin_router as ai_autoresearch_admin_router
from app.api.routes.ai_workflows import router as ai_workflows_router, admin_router as ai_workflows_admin_router
from app.api.routes.ai_paper_trading import router as ai_paper_router, admin_router as ai_paper_admin_router
from app.api.routes.venues import router as venues_router
from app.api.routes.brokers_test import (
    admin_router as brokers_test_admin_router,
    public_router as brokers_test_public_router,
    instances_admin_router as brokers_instances_admin_router,
)
from app.api.routes.audit import router as audit_router, admin_router as audit_admin_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.live_prices import router as live_prices_router
from app.api.routes.paper_trading import router as paper_trading_router
from app.api.routes.paper_strategy import router as paper_strategy_router
from app.api.routes.onboarding import router as onboarding_router, admin_router as onboarding_admin_router
from app.api.routes.alert_channels import router as alert_channels_router
from app.api.routes.license_reminder_admin import router as license_reminder_admin_router
from app.api.routes.admin_export import router as admin_export_router
from app.api.routes.admin_cafe24 import router as admin_cafe24_router
from app.api.routes.ai_team import router as ai_team_router
from app.api.routes.email_verify import router as email_verify_router
from app.api.routes.password_reset import router as password_reset_router
from app.api.routes.download import router as download_router
from app.api.routes.market_dashboard import router as market_dashboard_router, guide_router as market_guide_router
from app.services.sync_service import router as sync_router
from app.ws.realtime import router as ws_router
from app.ws.broker_hub import router as broker_hub_router
from app.ws.global_futures_hub import router as global_futures_hub_router
from app.services.healthcheck import run_health_loop
from app.services.daily_report import run_daily_report_loop
from app.services.trial_expiry_scheduler import run_trial_expiry_loop
from app.ai.ai_scheduler import create_default_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Secret/credential configuration must be valid before a production process
    # can accept traffic or persist customer broker credentials.
    validate_production_settings()
    # v10.5: Sentry 초기화 (DSN 있으면 활성, 없으면 silent skip)
    from app.services.sentry_setup import init_sentry
    init_sentry()

    # ★2026-08-09 실장애 사후조치 — 기동이 DB 때문에 통째로 멈추던 것★
    #   아래 create_all/마이그레이션은 DB 에 붙는다. 예전에는 이게 실패하거나
    #   무한 대기하면 **앱이 포트를 열지 못해 /health 조차 뜨지 않았다.**
    #   밖에서 보면 TLS 는 붙는데 응답이 0바이트로 무한 대기 — 원인을 알 방법이
    #   없고(로그를 남길 기회조차 없다) keepalive 는 "실패" 메일만 반복했다.
    #   → DB 초기화 실패를 잡아 **기동을 계속**한다. 서비스는 뜨고,
    #     /health 가 degraded + 사유를 말한다(§178: 정상인 척하지 않는다).
    #     DB 가 필요한 요청은 각자 실패하지만, 최소한 **무엇이 문제인지 보인다.**
    app.state.db_ready = False
    app.state.db_error = ""
    try:
        # Create tables on startup
        Base.metadata.create_all(bind=engine)

        # 런타임 컬럼 마이그레이션 (Alembic 미설정 환경 대비)
        from app.db.runtime_migrations import apply_runtime_migrations
        apply_runtime_migrations(engine)

        app.state.db_ready = True
    except Exception as _db_exc:  # noqa: BLE001
        app.state.db_error = f"{type(_db_exc).__name__}: {_db_exc}"
        logger.critical(
            "[startup] DB 초기화 실패 — 서비스는 뜨지만 DB 기능은 동작하지 않습니다: %s",
            app.state.db_error,
        )
        try:
            from app.services.telegram_alert import send_telegram_alert
            send_telegram_alert(
                "🚨 백엔드 기동 시 DB 초기화 실패\n"
                f"오류: {app.state.db_error}\n"
                "※서비스는 떠 있으나 DB 기능은 불가합니다. /health 확인 요망."
            )
        except Exception:  # noqa: BLE001
            pass

    # CRM 기본 자동화 룰 시드 (idempotent — action_key 존재 시 건너뜀)
    from app.services.crm_automation import seed_default_automations
    seed_default_automations()

    # ★ 주문 실행 엔진 워커 시작 — 이게 없으면 모든 매수/매도 주문이 큐에만 쌓이고
    #   영원히 미체결(주문 눌러도 무반응). (배포 감사 블로커 #11)
    from app.engine.order_engine import order_engine
    await order_engine.start()

    # 테스트/경량 모드 — 백그라운드 스케줄러 14종 미기동 (startup/teardown 가속).
    # 운영(env 미설정)에선 정상 기동. 테스트는 conftest.py 에서 ALPHA_SKIP_SCHEDULERS=1 설정.
    import os as _os
    if _os.getenv("ALPHA_SKIP_SCHEDULERS") == "1":
        yield
        return

    # ★이벤트 루프 감시견(2026-10-28 운영 멎음 사고)★ 루프가 90초 넘게 멎으면 전 스레드
    #   스택을 journal 에 남기고 프로세스를 끝낸다 → systemd(Restart=always) 가 10초 안에 되살린다.
    try:
        from app.core.loop_watchdog import start_if_enabled as _start_watchdog
        _start_watchdog()
    except Exception as _wd_exc:  # noqa: BLE001
        _logging.getLogger(__name__).warning("[loop-watchdog] 기동 실패: %s", _wd_exc)

    # ★FinanceDataReader 선적재★ 요청 스레드 30개가 동시에 지연 import 하며 import 락을
    #   다투지 않게, 기동 직후 별도 스레드에서 한 번 적재해 둔다(실패해도 무시 — 지연 import 가 대신한다).
    def _preload_fdr() -> None:
        try:
            import FinanceDataReader  # noqa: F401
        except Exception:  # noqa: BLE001
            pass
    __import__("threading").Thread(target=_preload_fdr, name="fdr-preload", daemon=True).start()

    # S3 (2026-07) ★재기동 대사(reconciliation) 복구 훅★ — 서버 재기동 시 미확정 주문
    # (submitting=AMBIGUOUS_DISCONNECT 포함 / acked)을 브로커 체결/미체결 조회로
    # filled/rejected 확정, 판단 불가는 유지+경고(§178). ALPHA_SKIP_SCHEDULERS=1 이면
    # 위 early-return 으로 실행되지 않는다(테스트 오염 방지).
    from app.engine.scheduled_strategy_engine import reconcile_unsettled_executions
    _spawn(reconcile_unsettled_executions(), "reconcile_unsettled_executions", oneshot=True)

    # 헬스체크 루프 (30초 간격)
    _spawn(run_health_loop(), "run_health_loop")

    # 일일 리포트 스케줄러 (16:00 KST)
    _spawn(run_daily_report_loop(), "run_daily_report_loop")

    # 무료체험 만료 자동 처리 (1시간마다: D-3/D-1 경고, 만료→잠금, 알림)
    _spawn(run_trial_expiry_loop(), "run_trial_expiry_loop")

    # 모의투자 예약(대기) 지정가 주문 체결 (장중 60초 주기)
    #   ★없으면 화면을 열어야만 체결된다★ 장외에 걸어둔 예약주문이 개장 후
    #   가격을 스쳤다가 되돌아가면, 앱을 여는 시점에는 조건이 안 맞아 영영
    #   체결되지 않는다. 고객이 실전이면 받았을 체결을 못 받는다.
    from app.services.paper_pending_scheduler import run_paper_pending_loop
    _spawn(run_paper_pending_loop(), "run_paper_pending_loop")

    # 모의투자 전략매매(PaperScheduledStrategy) 평가 (장중 60초 주기)
    #   ★없으면 화면을 열어야만 진입/익절/손절이 판정된다★ 지금까지는
    #   `get_portfolio()` 호출 시점에만 전략을 평가했다 — 화면을 닫아 두면
    #   목표가·손절가를 스쳐 지나가도 다음에 화면을 열 때 몰아서(또는 늦게)
    #   처리된다. 위 예약주문 루프와 같은 구조로 상시 평가한다.
    from app.services.paper_strategy_scheduler import run_paper_strategy_loop
    _spawn(run_paper_strategy_loop(), "run_paper_strategy_loop")

    # AI 매매 엔진 스케줄러 시작
    ai_scheduler = create_default_scheduler()
    ai_scheduler.start()

    # v8 영업/CRM 자동화 — lifecycle 갱신 (1시간) + 액션 디스패처 (5분)
    from app.services.v8_schedulers import run_lifecycle_updater_loop, run_automation_dispatcher_loop
    _spawn(run_lifecycle_updater_loop(), "run_lifecycle_updater_loop")
    _spawn(run_automation_dispatcher_loop(), "run_automation_dispatcher_loop")

    # 실시간 시세 스트리머 — 1초 주기 네이버 finance 폴링 + WS broadcast
    from app.services.realtime_quote_streamer import run_realtime_streamer
    _spawn(run_realtime_streamer(), "run_realtime_streamer")

    # v18.2 키움 OCX bridge → backend relay (2026-05-22)
    # bridge_server.py 의 ws://127.0.0.1:5001 데이터를 backend ws_manager 로 forward
    # → 모든 프론트(EXE/admin-web/mobile)가 backend 단일 channel 로 키움 실데이터 수신
    from app.services.bridge_relay import run_bridge_relay
    _spawn(run_bridge_relay(), "run_bridge_relay")

    # v9: 인스턴스별 잔고/체결 동기화 — 자산군별 1~3초 주기 (코인 1s, 주식 3s)
    from app.services.instance_sync_engine import run_instance_sync_loop
    _spawn(run_instance_sync_loop(), "run_instance_sync_loop")

    # v9 ★ 예약 매매 실행 엔진 (한국 시스템트레이딩 표준 — 사용자 사전 동의 조건 자동 실행)
    from app.engine.scheduled_strategy_engine import run_scheduled_strategy_loop
    _spawn(run_scheduled_strategy_loop(), "run_scheduled_strategy_loop")

    # v9.1 시장 브리핑 — AI Scan Lab 스타일 06:00 / 18:00 KST 자동 생성
    from app.services.market_briefing import run_market_briefing_loop
    _spawn(run_market_briefing_loop(), "run_market_briefing_loop")

    # v9.2 AI 워크플로우 스케줄러 — 매분 점검 → due 워크플로우 실행 + 텔레그램 발송
    from app.ai.workflows.scheduler import run_workflow_scheduler_loop
    _spawn(run_workflow_scheduler_loop(), "run_workflow_scheduler_loop")

    # v9.2 실전 모의투자 자동 틱 — KOSPI 시장시간 15분 / Crypto 30분
    from app.ai.autoresearch.paper_scheduler import run_paper_scheduler_loop
    _spawn(run_paper_scheduler_loop(), "run_paper_scheduler_loop")

    # ML튜닝(Autoresearch) 자동 사이클 — kospi/crypto 각 2시간 간격 (propose→backtest→keep/discard)
    from app.services.autoresearch_scheduler import run_autoresearch_loop
    _spawn(run_autoresearch_loop(), "run_autoresearch_loop")

    # v9.4 KIS 토큰 자동 갱신 — 24시간 만료 토큰 1시간 임박 시 재발급
    from app.services.broker_token_refresh import run_broker_token_refresh_loop
    _spawn(run_broker_token_refresh_loop(), "run_broker_token_refresh_loop")

    # v14 명세서 3.2.2 — stale 종목 자동 복구 cron (60초 주기)
    from app.services.live_price_cache import run_stale_recovery_loop
    _spawn(run_stale_recovery_loop(), "run_stale_recovery_loop")

    # v16 (2026-05-21) — auto_start=True 인스턴스 자동 시작 (lifespan 시작 5초 후 1회)
    from app.services.auto_start_runner import run_auto_start_once
    _spawn(run_auto_start_once(delay_sec=5.0), "run_auto_start_once", oneshot=True)

    # 2026-11-14 — 재시작으로 멈춘 «모의투자» 인스턴스·전략 재가동(실계좌는 건드리지 않음)
    from app.services.auto_start_runner import resume_paper_instances_once
    _spawn(resume_paper_instances_once(delay_sec=2.0), "resume_paper_instances_once", oneshot=True)

    # 2026-11-06 — 서버 재시작 뒤 켜져 있던 코인 전략을 이중주문 없이 재개(근거 없으면 안 켬)
    from app.services.coin_strategy_resume import resume_coin_strategies
    _spawn(resume_coin_strategies(delay_sec=8.0), "resume_coin_strategies", oneshot=True)

    # 2026-07 (Fable5) — 고객별 수익률 집계 배치(5분): 보유+청산 → Account.total_profit
    # 어드민/홈페이지의 '고객별 수익률'이 실데이터로 갱신되도록.
    from app.services.profit_aggregator import profit_aggregation_loop
    _spawn(profit_aggregation_loop(interval_sec=300), "profit_aggregation_loop")

    # 2026-07 (Fable5) — 청산 내역 → 홈페이지(alpha_trade_history) push 배치.
    # CAFE24_API_KEY + CAFE24_PUSH_ENABLED=1 일 때만 기동 (기본 꺼짐 — 수동은 /api/admin/cafe24/push-trades).
    import os
    if os.environ.get("CAFE24_PUSH_ENABLED", "").lower() in ("1", "true", "yes"):
        from app.services.cafe24_push import cafe24_push_loop
        interval = int(os.environ.get("CAFE24_PUSH_INTERVAL_SEC", "600"))
        _spawn(cafe24_push_loop(interval_sec=interval), "cafe24_push_loop")

    # 2026-07 (Fable5) — 텔레그램 입금 봇: 입금 내역 → 라이센스 연장/등급/투자금/증권사
    # 즉시 반영 (단일 백엔드 = 앱/데스크톱/웹/어드민 원웨이 전파 + cafe24 동기).
    # 토큰/어드민 chat id 없으면 루프가 스스로 비활성 로그 후 종료.
    from app.services.deposit_telegram_bot import deposit_bot_loop
    _spawn(deposit_bot_loop(), "deposit_bot_loop")

    # 2026-07 — 전략제안 봇: AI 포착 종목 텔레그램 [예/아니오] → 예약매매(사전동의) 등록.
    # 메인 봇(@alphasystem_page_bot, TELEGRAM_BOT_TOKEN) getUpdates 롱폴 (message+callback_query).
    # 입금봇과 토큰이 달라 폴링 충돌 없음. webhook 설정 시 스스로 물러남(409 백오프).
    from app.services.strategy_proposal_bot import strategy_proposal_bot_loop
    _spawn(strategy_proposal_bot_loop(), "strategy_proposal_bot_loop")

    # 2026-07 (Fable5) — 주간 매출/회원 보고서: 매주 월 09:00 KST 어드민 텔레그램.
    # 수동 조회는 입금봇 /주간보고. WEEKLY_REPORT_ENABLED=0 으로 끔.
    from app.services.weekly_report import weekly_report_loop
    _spawn(weekly_report_loop(), "weekly_report_loop")

    # 2026-07 (Fable5) — 무료 AI 시황 에이전트: 무료 우선(OpenRouter/Ollama/규칙) 코멘트
    # → 텔레그램/게시판/앱. MARKET_AI_ENABLED=1 일 때만 주기 발송(기본 수동 트리거).
    from app.services.market_ai_agent import market_ai_loop
    _spawn(market_ai_loop(), "market_ai_loop")
    # 2026-11 (Fable5) - 매크로 시장 국면(VIX·금리·달러·유가·지수 추세) 갱신 루프.
    # 5분 주기 스냅샷을 데워 두고, 신호 스캔·시세 화면은 캐시만 읽는다(외부 HTTP 비의존).
    # MARKET_REGIME_ENABLED=0 으로 끔.
    from app.services.market_regime import market_regime_loop
    _spawn(market_regime_loop(), "market_regime_loop")
    # 2026-11 (Fable5) — 경제지표 일정(TradingView)·대가 13F(dataroma) 캐시 워머.
    # 15분 주기로 데워 두고 화면·스캔은 peek 만 읽는다. MARKET_INTEL_ENABLED=0 으로 끔.
    from app.services.market_intel import market_intel_loop
    _spawn(market_intel_loop(), "market_intel_loop")

    yield

    # v9 WILD_SNIPER — 셧다운 시 모든 봇 안전 정리 (포지션 청산 + 고아 주문 취소)
    try:
        from app.engine.wild_sniper import sniper_registry
        await sniper_registry.shutdown_all()
    except Exception:
        pass


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="""
# 알파시스템 v9.4 — 한국 시스템트레이딩 + AI 통합 플랫폼

## 자산군
- **국내주식 (stock)** — KIS REST/WS, KRX + NXT (NextTrade ATS) 라우팅
- **코인 현물 (crypto)** — Upbit / Bithumb / Coinone
- **코인 선물 (futures)** — Binance / Bybit / OKX (CCXT)

## 주요 v9 모듈
- 🔬 **AI 자동연구** (autoresearch) — Karpathy-style 챔피언 전략 진화
- 📈 **실전 모의투자** (paper trading) — 가상 자본 + 실시간 시세
- ⚡ **AI 워크플로우** — 사전 정의 LLM 작업 (cron 또는 온디맨드)
- 📰 **시장 브리핑** — 06:00 / 18:00 KST 자동 생성
- 🔌 **KIS 실거래 게이트** — 한국투자증권 REST/WS 통합 (사용자 사전 동의)
- 🎯 **라이브 신호** — 챔피언 전략 현재 시점 신호 추출

## 법적 준수 (자본시장법 §6)
모든 실거래는 사용자가 종목/조건/만료를 명시한 **ScheduledStrategy 사전 동의** 경로로만 실행됩니다.
일임매매(완전 자동) ✗.

## 인증
Bearer JWT — `/api/auth/login` 으로 토큰 발급 후 `Authorization: Bearer ...` 헤더로 호출.
""",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_tags=[
        {"name": "AI", "description": "AI 매매법 추천/분석 (멀티 에이전트)"},
        {"name": "AI 자동연구", "description": "Karpathy 패턴 챔피언 전략 진화 — 백테스트 + LLM 변형 제안"},
        {"name": "AI 워크플로우", "description": "사전 정의 LLM 작업 (장전 브리핑/장후 디브리핑 등)"},
        {"name": "AI 모의투자", "description": "가상 자본 + 실시간 시세 + 챔피언 전략 자동 적용"},
        {"name": "시장 브리핑", "description": "06:00 / 18:00 KST 자동 시장 분석"},
        {"name": "거래소", "description": "KRX (한국거래소) + NXT (넥스트레이드 ATS) 메타"},
        {"name": "실시간 시세", "description": "KIS WS / paper / REST 통합 시세 캐시"},
        {"name": "감사 로그", "description": "실주문 감사 — 자본시장법 §6 compliance"},
        {"name": "알림", "description": "사용자 알림 통합 (감사 로그 기반)"},
        {"name": "푸시 알림", "description": "FCM 디바이스 토큰 + 카테고리 토글"},
        {"name": "통계", "description": "일일 거래 통계"},
        {"name": "Health", "description": "헬스 체크 — k8s/Fly.io readiness/liveness"},
        {"name": "Root", "description": "루트 + 서비스 메타"},
    ],
)

# ── 미들웨어 등록 순서 (역순으로 실행됨) ──────────────────────────────────────
# 1) CORS (가장 먼저 실행되어야 함 → 마지막에 add)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    # Cloudflare Pages 브랜치 프리뷰(*.alpha-admin.pages.dev) / Expo exp:// 등 동적 Origin 허용
    allow_origin_regex=settings.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # ★브라우저는 허용한 응답 헤더만 화면 코드에 내준다★ 여기 안 적으면
    # Expo 웹·어드민웹에서는 서버가 실어 보낸 사유가 조용히 사라진다.
    # (네이티브 앱의 fetch 는 CORS 를 안 타지만 한 벏으로 둔다.)
    expose_headers=["X-Holdings-Unreachable", "X-Executed-Unreachable"],
)
# 2) 감사 미들웨어 (주문/관리자 API 로깅)
app.add_middleware(AuditMiddleware)
# 3) 보안 미들웨어 (Rate Limit + 보안 헤더)
app.add_middleware(SecurityMiddleware)
# 4) 면책 조항 미들웨어 (모든 JSON 응답에 disclaimer 자동 삽입)
app.add_middleware(DisclaimerMiddleware)
# 5) Prometheus 메트릭 미들웨어 (가장 바깥쪽에서 모든 요청 측정)
app.add_middleware(PrometheusMiddleware)
# 6) gzip 압축 (Q-191) — 가장 바깥쪽: Disclaimer 가 JSON body 에 넣은 내용까지 포함해
#    최종 응답을 압축해야 하므로 다른 미들웨어보다 바깥(= 나중에 add)이어야 한다.
#    WebSocket 은 GZipMiddleware 가 scope["type"]=="http" 일 때만 동작해 영향 없음.
#    `/download`(APK 바이너리)는 이미 압축된 파일이라 SelectiveGZipMiddleware 가 제외한다.
app.add_middleware(SelectiveGZipMiddleware, minimum_size=1024)

# ── DB 가 죽은 회에 고객이 읽을 것 (2026-09-24 운영 실측 · BACKLOG ᵈʳᵛ-h⁴ᵐ²) ──
#
# ★백엔드에 `add_exception_handler` 가 0곳이었다★ 그래서 라우트가 못 잡은
#   `OperationalError`(운영 DB 쿼터 초과로 3일째 나던 그것)는 Starlette 기본
#   평문 `Internal Server Error` 로 나갔다 — 한국어 화면에 영어 한 줄, 그리고
#   「내 비밀번호가 틀렸나 / 서버가 죽었나」를 가를 근거 0건.
#   라우트를 한 줄도 안 고친다. 구멍은 한 라우트가 아니라 **DB 를 타는 전부**다.
#
# ★원문은 로그로만 간다★ 이 갈래의 원문에는 DB 접속 호스트·주소가 통째로 들어
#   있다(실측). 고객 화면에는 클래스 이름만 나간다 — `db_outage_text` 참조.
@app.exception_handler(_SAOperationalError)
async def _db_outage_handler(request: Request, exc: _SAOperationalError):
    logger.error(
        "[db-outage] %s %s → %s: %s",
        request.method, request.url.path, type(exc).__name__, exc,
    )
    return JSONResponse(
        status_code=DB_OUTAGE_STATUS,
        content={"detail": db_outage_message(exc)},
    )


# ── 그 밖의 예외도 한국어로 (BACKLOG ᵈʳᵛ-h⁴ᵐ²¹ ⑴) ─────────────────────────────
#
# ★위 핸들러가 닫은 것은 DB 갈래 하나뿐이었다★ 같은 평문이 나가는 갈래가 하나 더
#   실측돼 있다 — 소셜 가입 고객의 `POST /api/order/buy` 가 `account.cash_balance`
#   에서 **AttributeError** 로 터져 **500 · 평문 「Internal Server Error」** 로
#   나갔다(BACKLOG ᵈʳᵛ-h⁴ᵐ³ ①). 가입 구멍은 메웠지만 **평문으로 나가는 길**은
#   그대로였다. 구멍은 한 라우트가 아니라 「라우트가 예외를 못 잡은 모든 회」다.
#
# ★DB 갈래를 가로채지 않는다★ `OperationalError` 는 위 핸들러가 먼저 받는다 —
#   Starlette 은 `Exception` 키만 `ServerErrorMiddleware` 로 보내고, 나머지 클래스는
#   안쪽 `ExceptionMiddleware` 가 MRO 로 먼저 고른다(`build_middleware_stack`).
#   `HTTPException`·422 도 종전 그대로다.
#
# ★원문은 로그로만 간다★ 라우트 안 예외의 원문에는 SQL·내부 경로가 섞일 수 있다.
#   이 핸들러가 응답을 보낸 뒤 Starlette 이 예외를 **다시 던져** 서버 로그에 스택이
#   그대로 남는다 — 운영자가 잃는 것이 없다.
@app.exception_handler(Exception)
async def _unhandled_error_handler(request: Request, exc: Exception):
    logger.exception(
        "[unhandled] %s %s → %s", request.method, request.url.path, type(exc).__name__,
    )
    return JSONResponse(
        status_code=SERVER_ERROR_STATUS,
        content={"detail": server_error_message(exc)},
    )


# Routers
app.include_router(auth.router)
app.include_router(account.router)
app.include_router(market.router)
# ★ 등록 순서 중요: strategy_main_sub 의 리터럴 경로(/api/strategy/main, /api/strategy/sub)가
#    strategy.router 의 동적 경로(/api/strategy/{strategy_id})에 삼켜지지 않도록 먼저 등록한다.
app.include_router(strategy_main_sub_router)  # 메인/서브 전략: /api/strategy/main, /api/strategy/sub
app.include_router(strategy.router)
app.include_router(stocks.router)
app.include_router(info.router)
app.include_router(order.router)
app.include_router(messages.router)
app.include_router(admin.router)
app.include_router(push.router)
app.include_router(trial.router)
app.include_router(admin_members.router)
app.include_router(admin_strategy.router)
app.include_router(admin_monitor.router)
app.include_router(admin_config.router)  # 그누보드 어드민용 설정/상태/로그 엔드포인트
app.include_router(admin_payment.router)  # 가계부봇/어드민 결제 등록 + 라이센스 연장
app.include_router(admin_lifecycle.router)  # CRM lifecycle: funnel/at-risk/user-detail
app.include_router(crm_admin.router)  # 완성형 CRM: summary/customers/stage/notes/automations
app.include_router(user_settings.router)  # 사용자 본인 텔레그램 등록/조회
app.include_router(notification.router)
app.include_router(sync_router)
app.include_router(ws_router)
app.include_router(broker_hub_router)
app.include_router(health_router)
app.include_router(crypto.router)
app.include_router(crypto_backtest_router)  # 코인 백테스트: /api/crypto/backtest/*
app.include_router(coin_portfolio_router)  # 코인 포트폴리오: /api/crypto/portfolio/*
app.include_router(futures_router)          # 선물 거래: /api/futures/*
app.include_router(global_futures_hub_router)  # 글로벌 선물 실시간 WS: /ws/futures (2026-11-03)
app.include_router(futures_strategy_router) # 선물 자동매매 전략: /api/futures/strategy/*
app.include_router(backtest_router)
app.include_router(backtest_engine_router)   # 다자산 백테스트 엔진 + 성과 투명성: POST /api/backtest/simulate, GET /api/backtest/strategy/{id}, GET /api/backtest/performance/summary
app.include_router(ai_router)
app.include_router(ai_propose_router)          # 전략제안 텔레그램 트리거: POST /api/ai/telegram-propose
app.include_router(ai_commentary_router)
app.include_router(ai_insights_router)          # #10 포트폴리오 AI 조언: POST /api/ai/portfolio-advice
app.include_router(ai_stock_analysis_router)    # 종목 종합 AI 서술 분석: POST /api/ai/stock-analysis (자문·추천 아님)
app.include_router(community_router)
app.include_router(support_router)              # 앱 안 오류신고·건의 게시판(1:1 왕복): /api/support/*
app.include_router(instances_router)
app.include_router(sniper_router)              # v9 WILD_SNIPER 시그널 스캐너: /api/sniper/* (추천만, 실주문 ✗)
app.include_router(scheduled_strategy_router)   # v9 예약 매매 (★ 합법 시스템트레이딩): /api/strategies/scheduled/*
app.include_router(scheduled_strategy_admin_router)  # v9 예약 매매 관리자: /api/admin/strategies/scheduled/*
app.include_router(v10_admin_router)                  # v10 어드민 고도화: /api/admin/audit /activity /risk /reports
app.include_router(portfolio_router)                  # v10.4 포트폴리오: /api/portfolio/summary
app.include_router(portfolio_admin_router)            # v10.4 관리자 포트폴리오: /api/admin/portfolio/global
app.include_router(portfolio_public_router)           # v10.4 환율 공개: /api/fx
app.include_router(totp_auth_router)                  # v10.4 2FA TOTP: /api/auth/2fa/*
app.include_router(telegram_chatbot_router)           # v10.4 텔레그램 챗봇 webhook: /api/telegram/webhook
app.include_router(telegram_chatbot_admin_router)     # v10.4 텔레그램 챗봇 관리자: /api/admin/telegram/process-test
app.include_router(ai_copilot_router)                 # v10.5 AI 코파일럿: /api/ai/copilot/ask
app.include_router(daily_stats_router)          # v9 일일 통계: /api/stats/daily/*
app.include_router(consult_router)
app.include_router(cs_router)
app.include_router(payment_router)
app.include_router(social_auth_router)
app.include_router(sso_router)      # SSO: /api/sso/*
app.include_router(content_router)  # 콘텐츠 동기화: /api/content/*
app.include_router(metrics_router)  # GET /metrics — Prometheus 스크레이핑
app.include_router(gnuboard_admin_router)  # 그누보드 통합 어드민: /api/gnuboard/*
app.include_router(gnuboard_ingest_router)  # 홈페이지 가입/활동 → CRM 유입: /api/gnuboard/ingest/*
app.include_router(admin_maintenance_router)  # 데이터 위생 유지보수(서버토큰): /api/admin/maintenance/*
app.include_router(storage_router)         # R2 스토리지: /api/storage/*
app.include_router(broker_auth_router)     # 증권사 자동로그인: /api/broker/*
app.include_router(settings_router)        # 환경설정: GET/PUT /api/settings
# (strategy_main_sub_router 는 위 strategy.router 앞에서 등록됨 — 동적 경로 충돌 방지)
app.include_router(stock_analysis_router)         # 주식 분석: /api/stocks/{code}/analysis
app.include_router(stock_analysis_public_router)   # 퍼블릭 주식 분석: /api/public/stocks/{code}/analysis
app.include_router(briefing_router)                # v9.1 시장 브리핑: /api/briefing/*
app.include_router(briefing_admin_router)          # 어드민 브리핑 재생성: /api/admin/briefing/*
app.include_router(ai_autoresearch_router)         # v9.2 AI 자동연구: /api/ai/autoresearch/*
app.include_router(ai_autoresearch_admin_router)   # 어드민: /api/admin/ai/autoresearch/*
app.include_router(ai_workflows_router)            # v9.2 AI 워크플로우: /api/ai/workflows/*
app.include_router(ai_workflows_admin_router)      # 어드민: /api/admin/ai/workflows/*
app.include_router(ai_paper_router)                # v9.2 실전 모의투자: /api/ai/paper/*
app.include_router(ai_paper_admin_router)          # 어드민: /api/admin/ai/paper/*
app.include_router(venues_router)                  # v9.3 거래소(KRX/NXT): /api/venues/*
app.include_router(brokers_test_admin_router)      # v9.4 증권사 검증: /api/admin/brokers/kis/*
app.include_router(brokers_test_public_router)     # v9.4 KIS 게이트 상태 (공개)
app.include_router(brokers_instances_admin_router) # v9.4 멀티 KIS 세션 모니터: /api/admin/brokers/*
app.include_router(audit_router)                   # v9.4 본인 감사 로그: /api/audit/my-orders
app.include_router(audit_admin_router)             # v9.4 어드민 감사: /api/admin/audit/*
app.include_router(notifications_router)           # v9.4 사용자 알림 통합: /api/notifications
app.include_router(live_prices_router)             # v9.4 실시간 시세 캐시: /api/live-prices/*
app.include_router(paper_trading_router)           # 내장 모의투자(증권사 계정 불필요): /api/paper/*
app.include_router(paper_strategy_router)          # 모의투자 전략매매(Phase 1): /api/paper-trading/strategy/*
app.include_router(onboarding_router)              # v11 온보딩 진행률: /api/onboarding/*
app.include_router(onboarding_admin_router)        # v11 활성화 funnel (어드민): /api/admin/onboarding/*
app.include_router(alert_channels_router)          # v12 알림 멀티 채널 (텔레그램+디스코드+슬랙): /api/user/alert-channels
app.include_router(license_reminder_admin_router)  # v13 라이선스 만료 알림 (어드민): /api/admin/license/*
app.include_router(admin_export_router)            # v17 어드민 CSV 내보내기 (유저 플로우 갭): /api/admin/export/*
app.include_router(admin_cafe24_router)            # v17.4 cafe24 통합 회원 프록시: /api/admin/cafe24/*
app.include_router(ai_team_router)                 # AI팀 레지스트리 SSOT: /api/admin/ai-team (두 어드민 공통·싱크)
app.include_router(email_verify_router)            # v17 이메일 인증 (유저 플로우 갭): /api/auth/verify-email/*
app.include_router(password_reset_router)          # 2026-07 비밀번호 재설정: /api/auth/password/reset-request|reset-confirm
app.include_router(download_router)                # APK 다운로드: /download

# 2026-07 — 매매 감사 추적 로그(TradeLog): 전 실행 경로 구조화 기록 조회
from app.api.routes.trade_logs import router as trade_logs_router, admin_router as trade_logs_admin_router
app.include_router(trade_logs_router)              # 본인 매매 로그: /api/trade-logs
app.include_router(trade_logs_admin_router)        # 어드민 매매 로그: /api/admin/trade-logs

from app.api.routes.access_logs import router as access_logs_router, admin_router as access_logs_admin_router
app.include_router(access_logs_router)             # 본인 접속 로그: /api/access-logs
app.include_router(access_logs_admin_router)       # 어드민 접속 로그: /api/admin/access-logs

# v18 시스템 트레이딩 전략 라이브러리 (2026-05-22)
from app.api.routes.strategy_library import router as strategy_library_router
app.include_router(strategy_library_router)        # v18 전략 라이브러리: /api/strategies/library/*

# v18.2 키움 bridge → backend internal push (WSL2 통신 단절 해결)
from app.api.routes.bridge_internal import router as bridge_internal_router
app.include_router(bridge_internal_router)         # v18.2 bridge push: /api/internal/bridge-push

# S12 조건검색식 — 핀큐AI 자체 조건 빌더 + 프리셋 (READ-ONLY 스캔, 등록은 사전동의 경로만)
from app.api.routes.condition_search import router as condition_search_router
app.include_router(condition_search_router)        # S12 조건검색: /api/condition/*

# 입출금 내역 (잔고 대시보드) — READ-ONLY 조회 전용, 주문/출금 실행 없음
from app.api.routes.transfers import router as transfers_router
app.include_router(transfers_router)               # 입출금 내역: /api/transfers

# C1 전략 마켓플레이스 — 회원 설정 템플릿 공유/미리보기/복제 (투자자문·추천 아님,
# 복제는 조건식 복사/폼 프리필까지만 — 주문/전략 실행 생성 ✗, 실주문은 사전동의 경로만)
from app.api.routes.marketplace import router as marketplace_router
app.include_router(marketplace_router)             # C1 마켓플레이스: /api/marketplace/*

# 트래픽·유입경로(acquisition) 분석 — 방문 비콘 수집(공개) + 어드민 집계.
# 원문 IP 저장 금지(sha256 해시만). /api/track 는 홈페이지(alphakai.cafe24.com)에서
# cross-origin 호출되므로 CORS_ORIGINS 에 cafe24 오리진을 추가해 둔다(app/core/config.py).
from app.api.routes.analytics import (
    public_router as analytics_public_router,
    admin_router as analytics_admin_router,
)
app.include_router(analytics_public_router)        # 공개 비콘: POST /api/track
app.include_router(analytics_admin_router)         # 어드민 집계: /api/admin/analytics/*

# 홈페이지 '내 규칙 만들기' 빌더 관심도 — 신규 테이블만 추가(기존 analytics 계약 불변).
# 경로가 /api/track/* 이라 SecurityMiddleware 의 관대한 트래킹 레이트리밋을 그대로 탄다.
from app.api.routes.rule_interest import (
    public_router as rule_interest_public_router,
    admin_router as rule_interest_admin_router,
)
app.include_router(rule_interest_public_router)    # 공개 수집: POST /api/track/rule-interest
# 랜딩 '조건 확인' 이 국내주식도 볼 수 있도록 하는 공개 일봉 API — 읽기 전용·화이트리스트·캐시.
# 브라우저에서 바로 부를 수 있는 무키 국내주식 시세원이 없어 서버가 대신 조달한다.
from app.api.routes.public_candles import router as public_candles_router
app.include_router(public_candles_router)          # 공개 시세: GET /api/public/daily-candles

app.include_router(rule_interest_admin_router)     # 어드민 집계: /api/admin/rule-interest/summary

# D2 오픈 트리거 웹훅 — 외부 시그널(트레이딩뷰 얼럿 등)로 '사전 등록·동의된' 설정 실행.
# 본문 주문 파라미터 수신 ✗ — 발화는 기존 ScheduledStrategy(사전동의) 경로 재사용.
from app.api.routes.webhooks import router as webhooks_router, fire_router as webhook_fire_router
app.include_router(webhooks_router)                # D2 웹훅 관리: /api/webhooks/*
app.include_router(webhook_fire_router)            # D2 웹훅 발화(무인증): /api/webhook/fire/{token}
app.include_router(market_dashboard_router)        # 투자 대시보드 집계: /api/market/overview|movers|quote
app.include_router(market_guide_router)            # 초보자 그래프 가이드(공개): /api/guide/graph

# ── 임시: 모바일 웹 빌드 정적 서빙 (핸드폰 브라우저 테스트용) ──────────────────
# 백엔드가 웹 앱을 직접 서빙 → API 호출이 same-origin 이라 CORS 불필요.
# dist 가 있을 때만 마운트(없으면 무영향). 핸드폰 브라우저로 /app 접속.
import os as _os
from fastapi.staticfiles import StaticFiles as _StaticFiles


# ── 어드민웹 서버 탑재 (2026-07) — 외부에서 https://<backend>/admin 접속 ──────
# 빌드 산출물은 static_admin/ 에 커밋 (Render 빌드는 pip 만 돌므로 노드 빌드 불가).
# BrowserRouter 딥링크(/admin/members 새로고침) 지원을 위해 404 → index.html 폴백.
class _SpaStaticFiles(_StaticFiles):
    async def get_response(self, path: str, scope):
        from starlette.exceptions import HTTPException as _HTTPExc
        try:
            return await super().get_response(path, scope)
        except _HTTPExc as e:
            if e.status_code == 404:
                return await super().get_response("index.html", scope)
            raise


for _admin_dist in (
    _os.path.join(_os.path.dirname(__file__), "static_admin"),                      # 커밋된 빌드 (배포용)
    _os.path.join(_os.path.dirname(__file__), "..", "alpha-admin-web", "dist"),     # 로컬 빌드 (개발용)
):
    if _os.path.isdir(_admin_dist) and _os.path.isfile(_os.path.join(_admin_dist, "index.html")):
        app.mount("/admin", _SpaStaticFiles(directory=_admin_dist, html=True), name="admin-web")
        break

# 모바일 웹앱 /app — expo export(baseUrl=/app) 산출물. 폰 브라우저로 설치 없이 사용.
for _app_dist in (
    _os.path.join(_os.path.dirname(__file__), "static_app"),                        # 커밋된 빌드 (배포용)
    _os.path.join(_os.path.dirname(__file__), "..", "alpha-mobile", "dist"),        # 로컬 빌드 (개발용)
):
    if _os.path.isdir(_app_dist) and _os.path.isfile(_os.path.join(_app_dist, "index.html")):
        app.mount("/app", _SpaStaticFiles(directory=_app_dist, html=True), name="mobile-web")
        break


@app.get("/", tags=["Root"])
def root():
    return {
        "service": settings.APP_NAME,
        "version": settings.VERSION,
        "status": "running",
        "docs": "/docs",
    }


#: 배포 스크립트가 서버에 남기는 표식. `.ai-team/deploy-backend.ps1` 이
#: `printf '%s\n%s\n' <커밋> <배포시각>` 으로 쓰고, `deploy-drift.ps1` 이 SSH 로 읽는다.
#: 앱 루트(`/opt/finq/alpha-backend`)에 있고 이 파일과 같은 폴더다.
_DEPLOYED_REV_FILE = _pl.Path(__file__).resolve().parent / ".deployed-rev"


def _deployed_commit() -> tuple[str, str]:
    """(커밋 8자리, 어디서 알아냈는지). ★모르면 «모른다»고 말한다(§178)★

    ── 왜 고쳤나(2026-09-17 실측) ──────────────────────────────────────────
    여긴 `RENDER_GIT_COMMIT` 하나만 읽고 있었다. 운영은 Render 를 떠나 AWS
    Lightsail 로 옮겼으므로 그 환경변수는 **존재하지 않는다** — 그래서 이 칸은
    이전 이후 줄곧 `""` 였다. 운영 `/health` 를 눌러도 어느 코드가 도는지 알 수
    없었고, 「빈 값」인지 「기록을 안 한 것」인지조차 구별되지 않았다.

    배포 표식(`.deployed-rev`)은 이미 서버에 있다. SSH 로만 읽히던 그 값을
    여기서도 읽어, **SSH 없이도** 운영 버전을 확인할 수 있게 한다.
    """
    env = (_os.getenv("APP_GIT_COMMIT") or _os.getenv("RENDER_GIT_COMMIT") or "").strip()
    if env:
        return env[:8], "env"
    try:
        first = _DEPLOYED_REV_FILE.read_text(encoding="utf-8").splitlines()[0].strip()
        if first:
            return first[:8], "deploy-marker"
    except (OSError, IndexError):
        pass
    return "", "unknown"


_BOOT_MONO = __import__("time").monotonic()
#: 예약매매 엔진 폴링이 이 초보다 오래 멈춰 있으면 «멎음» — 기본 주기 10~30초의 6배.
ENGINE_STALL_SEC = 180
#: 기동 뒤 이 초가 지났는데 폴링이 한 번도 없으면 «안 뜸».
ENGINE_START_GRACE_SEC = 120


def engine_liveness() -> dict:
    """매매 엔진이 살아 있는가 — `/health` 가 싣는다(WO-H1, 2026-10-28).

    ★왜★ 출시 정찰에서 `/health` 는 DB 만 봤다. 예약매매 루프가 죽어도(`main.py` 의
    create_task 가 예외로 끝나도) 로그 한 줄뿐, 30분 감시는 초록이었다 — 고객 화면은
    「실행중」인데 진입·손절이 한 건도 안 나가는 상태를 아무도 모른다.
    판정은 서버의 단조시계로 센다(`engine_poll_age_sec`). 스케줄러를 끈 판
    (`ALPHA_SKIP_SCHEDULERS=1` — 테스트·점검)은 `disabled` 로 정직하게 말하고
    상태를 떨어뜨리지 않는다.
    """
    out: dict = {"scheduled_poll_age_sec": None, "coin_runners": None, "status": "unknown"}
    if _os.getenv("ALPHA_SKIP_SCHEDULERS") == "1":
        out["status"] = "disabled"
        return out
    try:
        from app.engine.scheduled_strategy_engine import engine_poll_age_sec
        age = engine_poll_age_sec()
    except Exception as exc:  # noqa: BLE001
        out["status"] = "unknown"
        out["reason"] = f"폴링 나이 조회 실패: {type(exc).__name__}"
        return out
    out["scheduled_poll_age_sec"] = age
    try:
        from app.services.coin_strategy_engine import coin_strategy_manager
        out["coin_runners"] = len(getattr(coin_strategy_manager, "_runners", {}) or {})
    except Exception:  # noqa: BLE001
        pass
    uptime = __import__("time").monotonic() - _BOOT_MONO
    if age is None:
        if uptime < ENGINE_START_GRACE_SEC:
            out["status"] = "starting"
        else:
            out["status"] = "not_started"
            out["reason"] = (f"기동 {int(uptime)}초가 지났는데 예약매매 엔진이 한 바퀴도 안 돌았습니다 "
                             f"— 진입·손절·익절이 실행되지 않습니다.")
    elif age > ENGINE_STALL_SEC:
        out["status"] = "stalled"
        out["reason"] = (f"예약매매 엔진 마지막 폴링이 {age}초 전입니다(한도 {ENGINE_STALL_SEC}초) "
                         f"— 루프가 멎은 것으로 봅니다. 재기동이 필요합니다.")
    else:
        out["status"] = "ok"
    return out


@app.get("/health", tags=["Root"])
def health():
    """지금 상태. ★정상인 척하지 않는다(§178).★

    DB 가 죽어 있으면 `status="degraded"` 와 사유를 그대로 실어 보낸다.
    예전에는 DB 가 죽으면 앱이 아예 뜨지 않아 **응답 자체가 없었고**(무한 대기),
    keepalive 크론은 "실패" 메일만 반복할 뿐 원인을 알 수 없었다. 이제는
    최소한 무엇이 문제인지 이 응답으로 드러난다.

    ★`db` 칸은 «기동 때 한 번» 이 아니다 — 부를 때마다 실제로 찔러 본다★
    (2026-09-24 · 조각 `ᵈʳᵛ-ʰᵐᵗʳ`). 종전에는 `app.state.db_ready` 만 읽었고 그
    값은 기동 갈래에서만 정해져 **갱신하는 자리가 0곳**이었다. 그래서 DB 가 기동
    «뒤에» 죽으면 이 응답은 `ok` 를 계속 냈고, 정확히 이 두 칸을 보는 30분 감시
    (`.ai-team/prod-smoke.ps1`)가 **고객이 로그인을 못 하는 동안 초록이었다.**
    판정은 `app/services/db_probe.py` 한 벌이다(화면 안 사본을 만들지 않는다).

    ★기동 초기화 결과는 버리지 않고 따로 말한다(`db_init`)★ 지금 DB 에 닿는
    것과 기동 때 `create_all`·런타임 마이그레이션이 끝난 것은 **다른 사실**이다.
    초기화가 실패한 판은 표가 모자랄 수 있으니, 닿아도 `status` 는 `degraded` 다.
    """
    probe = probe_db()
    init_ok = bool(getattr(app.state, "db_ready", False))
    commit, source = _deployed_commit()
    body = {
        "status": "ok" if (probe.ok and init_ok) else "degraded",
        # ★지금 닿는가★ — 이 요청에서 `SELECT 1` 이 돌아온 사실만 'ok' 다.
        "db": "ok" if probe.ok else "error",
        # 기동 때 DB 초기화(`create_all` + 런타임 마이그레이션)가 끝났는가.
        "db_init": "ok" if init_ok else "error",
        # 배포된 커밋 SHA(앞 8자리). 알아내지 못하면 빈값이고,
        # **왜 비었는지**는 아래 `commit_source` 가 말한다 — 빈 값 하나로는
        # 「기록이 없다」와 「읽지 못했다」를 구별할 수 없다(§178).
        "commit": commit,
        "commit_source": source,   # env · deploy-marker · unknown
    }
    # ★엔진 생존(WO-H1)★ DB 가 살아 있어도 엔진이 멎었으면 degraded 다.
    engine = engine_liveness()
    body["engine"] = engine
    if engine.get("status") in ("stalled", "not_started") and body["status"] == "ok":
        body["status"] = "degraded"
        body["reason"] = engine.get("reason", "매매 엔진이 멎었습니다.")
    if not probe.ok:
        # 지금 못 닿는다 — 이것이 가장 급한 사실이라 사유 자리를 이것이 먹는다.
        body["reason"] = probe.error
    elif not init_ok:
        # 닿기는 한다. 그러니 「DB 가 죽었다」고 말하지 않는다(§178) — 남은 것은
        # 기동 때 못 끝낸 초기화이고, 그건 재배포가 다시 시도한다.
        body["reason"] = (
            (getattr(app.state, "db_error", "") or "기동 때 DB 초기화가 끝나지 않았습니다.")
            + " ※지금은 DB 에 닿습니다 — 재배포하면 초기화를 다시 시도합니다."
        )
    return body


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
