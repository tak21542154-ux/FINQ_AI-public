"""런타임 스키마 마이그레이션 — 가벼운 columns-only 변경.

Alembic 가 설정되어 있지 않은 환경에서, 새 컬럼을 안전하게 추가하기 위한 헬퍼.
앱 시작 시 한 번 실행하며 idempotent (이미 있으면 건너뜀).

사용법:
    from app.db.runtime_migrations import apply_runtime_migrations
    apply_runtime_migrations(engine)
"""

from __future__ import annotations

import logging
from typing import Iterable, Tuple

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)


# (table, column_name, ddl_fragment_for_add_column)
# ddl_fragment 는 "ADD COLUMN <name> <TYPE> [DEFAULT ...]" 의 우항.
PENDING_COLUMNS: Tuple[Tuple[str, str, str], ...] = (
    ("users", "telegram_chat_id", "telegram_chat_id VARCHAR(64)"),
    # 2026-08: 랜딩 '조건 확인' 맥락 — 어떤 종목·기간으로 확인했는지(널 허용, 기존 행 영향 없음)
    ("rule_interest_events", "checked_market", "checked_market VARCHAR(20)"),
    ("rule_interest_events", "checked_days", "checked_days INTEGER"),
    ("rule_interest_events", "checked_strict", "checked_strict VARCHAR(10)"),
    # 2026-08-25: 랜딩 봉 단위(일봉/주봉) 선택을 열면서 집계도 함께 넓혔다
    ("rule_interest_events", "checked_bar", "checked_bar VARCHAR(10)"),
    # 2026-08-25: 분할 매수 간격(초) — 랜딩이 간격을 고를 수 있게 되면서 함께 넓혔다
    ("rule_interest_events", "exec_gap", "exec_gap INTEGER"),
    ("rule_interest_events", "target_pct", "target_pct FLOAT"),
    # 2026-08-26: 빌더가 열어 온 설정들도 집계에 담는다(널 허용, 기존 행 영향 없음)
    ("rule_interest_events", "splits", "splits INTEGER"),
    ("rule_interest_events", "hold_pct", "hold_pct FLOAT"),
    ("rule_interest_events", "auto_hold", "auto_hold BOOLEAN"),
    ("rule_interest_events", "dca_tiers", "dca_tiers INTEGER"),
    ("rule_interest_events", "split_sell", "split_sell INTEGER"),
    # 2026-08-25: 무료체험 신청에 상담 맥락 — 투자예정금액(어드민 칸은 있는데 담을 곳이
    # 없었다) + 랜딩에서 만든 규칙(널 허용, 기존 행 영향 없음)
    ("trial_registrations", "investment_amount", "investment_amount VARCHAR(50)"),
    ("trial_registrations", "rule_context", "rule_context VARCHAR(500)"),

    ("users", "telegram_alerts_enabled", "telegram_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE"),
    # v9 (2026-05-10): 자산군 분류 — 멀티 거래소(주식/코인/선물) 지원
    ("trading_instances", "asset_class", "asset_class VARCHAR(20) NOT NULL DEFAULT 'stock'"),
    # v9.3 (2026-05-12): 거래소 라우팅 (KRX/NXT/auto) — ScheduledStrategy + TradingInstance
    ("scheduled_strategies", "venue", "venue VARCHAR(10) NOT NULL DEFAULT 'auto'"),
    ("trading_instances", "venue", "venue VARCHAR(10) NOT NULL DEFAULT 'auto'"),
    # v10.4 (2026-05-14): 2FA TOTP
    ("users", "totp_secret", "totp_secret VARCHAR(64)"),
    ("users", "totp_enabled", "totp_enabled BOOLEAN NOT NULL DEFAULT FALSE"),
    ("users", "totp_verified_at", "totp_verified_at TIMESTAMP"),
    # v12 (2026-05-19): 알림 멀티 채널 (디스코드 + 슬랙 webhook)
    ("users", "discord_webhook_url", "discord_webhook_url VARCHAR(255)"),
    ("users", "discord_alerts_enabled", "discord_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE"),
    ("users", "slack_webhook_url", "slack_webhook_url VARCHAR(255)"),
    ("users", "slack_alerts_enabled", "slack_alerts_enabled BOOLEAN NOT NULL DEFAULT FALSE"),
    # v15 (2026-05-20): 하이브리드 연결 방식 (OCX / OpenAPI)
    ("trading_instances", "connection_type", "connection_type VARCHAR(20) NOT NULL DEFAULT 'openapi'"),
    # v16 (2026-05-21): 데스크톱 부팅 시 자동 시작
    ("trading_instances", "auto_start", "auto_start BOOLEAN NOT NULL DEFAULT FALSE"),
    # v17 (2026-05-21): 이메일 인증
    ("users", "email_verified_at", "email_verified_at TIMESTAMP"),
    # 2026-07: 비밀번호 재설정 — 코드 해시(평문 금지)·15분 만료·시도횟수 제한
    # 2026-08-17: 예약매매 점검 진단 — "왜 아직 안 샀는지" 를 화면에 보여주기 위함
    ("scheduled_strategies", "last_check_at", "last_check_at TIMESTAMP"),
    ("scheduled_strategies", "last_check_note", "last_check_note VARCHAR(200)"),
    # 2026-08-17: 접수(ack)를 체결로 기록하던 문제 — 체결 확정 여부를 분리 표기(§178)
    ("scheduled_strategies", "entry_fill_confirmed",
     "entry_fill_confirmed BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "exit_fill_confirmed",
     "exit_fill_confirmed BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "entry_fill_source",
     "entry_fill_source VARCHAR(20) NOT NULL DEFAULT ''"),
    ("scheduled_strategies", "exit_fill_source",
     "exit_fill_source VARCHAR(20) NOT NULL DEFAULT ''"),
    # 2026-09-18: 이 회에 실제로 판 수량(조각 합) — ★DEFAULT 를 주지 않는다★
    #   옛 행은 NULL 로 남아야 「재지 못한 회」 와 「0 을 판 회」 가 갈린다.
    #   기본값 0 을 주면 지난 청산이 전부 「0주 매도」 로 뒤집힌다(§178).
    ("scheduled_strategies", "exit_fill_qty", "exit_fill_qty FLOAT"),
    ("users", "reset_code_hash", "reset_code_hash VARCHAR(255)"),
    ("users", "reset_code_expires", "reset_code_expires TIMESTAMP"),
    ("users", "reset_attempts", "reset_attempts INTEGER NOT NULL DEFAULT 0"),
    # v19 (2026-06-16): CRM 자동화 단일 모델 통합 (models.py → crm.py).
    # 구 테이블에 없던 신규 컬럼 — 기존 DB(local sqlite/기존 postgres)에 보충.
    # 신규 Render Postgres 는 create_all 이 전체 스키마를 만들어 no-op.
    ("customer_lifecycle", "created_at", "created_at TIMESTAMP"),
    ("customer_touchpoints", "lifecycle_id", "lifecycle_id INTEGER"),
    ("customer_touchpoints", "meta_json", "meta_json TEXT"),
    # 2026-07 (Fable5): 주문 큐 체결 추적 — 증권사 주문번호/체결가/체결수량 영속화.
    # 이전엔 모델에 컬럼이 없어 order_engine 이 set 해도 유실 → 대사/취소/감사 불가.
    ("order_queue", "broker_order_no", "broker_order_no VARCHAR(40)"),
    ("order_queue", "filled_qty", "filled_qty INTEGER"),
    ("order_queue", "filled_price", "filled_price FLOAT"),
    # 2026-07 (Fable5): 예약매매 차수 물타기(DCA) + 절반매도 — 구버전 tb_multi 이식
    ("scheduled_strategies", "dca_max_tiers", "dca_max_tiers INTEGER NOT NULL DEFAULT 1"),
    ("scheduled_strategies", "dca_drop_pct", "dca_drop_pct FLOAT NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "dca_multiplier", "dca_multiplier FLOAT NOT NULL DEFAULT 1"),
    ("scheduled_strategies", "dca_current_tier", "dca_current_tier INTEGER NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "dca_last_fill_price", "dca_last_fill_price FLOAT NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "half_sell_pct", "half_sell_pct FLOAT"),
    ("scheduled_strategies", "half_sold", "half_sold BOOLEAN NOT NULL DEFAULT FALSE"),
    # 2026-07 (Fable5): 반복매매/보유선/종가매도 — 구버전 tb_multi/tb_mul 이식
    ("scheduled_strategies", "recursive", "recursive BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "recursive_max_cycles", "recursive_max_cycles INTEGER NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "cycle_count", "cycle_count INTEGER NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "hold_line_pct", "hold_line_pct FLOAT"),
    ("scheduled_strategies", "sell_at_close", "sell_at_close BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "close_time_kst", "close_time_kst VARCHAR(5) DEFAULT '15:20'"),
    # 2026-07 (Fable5): 분할매수/매도(시간분할) — 구버전 bsec·bcnt/ssec·scnt 이식
    ("scheduled_strategies", "split_buy_count", "split_buy_count INTEGER NOT NULL DEFAULT 1"),
    ("scheduled_strategies", "split_buy_interval_sec", "split_buy_interval_sec INTEGER NOT NULL DEFAULT 30"),
    ("scheduled_strategies", "split_buy_done", "split_buy_done INTEGER NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "split_sell_count", "split_sell_count INTEGER NOT NULL DEFAULT 1"),
    ("scheduled_strategies", "split_sell_interval_sec", "split_sell_interval_sec INTEGER NOT NULL DEFAULT 30"),
    ("scheduled_strategies", "split_sell_done", "split_sell_done INTEGER NOT NULL DEFAULT 0"),
    ("scheduled_strategies", "split_next_at", "split_next_at TIMESTAMP"),
    # 2026-07 (Fable5): 신용거래(신용융자 매수) — 구버전 loandt/singb 이식
    ("scheduled_strategies", "use_credit", "use_credit BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "credit_type", "credit_type VARCHAR(20) DEFAULT ''"),
    # 2026-07 (Fable5): 텔레그램 입금봇 — 고객 플랜 메타 (투자금/증권사)
    ("licenses", "investment_amount", "investment_amount FLOAT DEFAULT 0"),
    ("licenses", "broker_name", "broker_name VARCHAR(50) DEFAULT ''"),
    # D24 (2026-07-08): 라이센스 수명주기 — 자동갱신 토글 + 만료 잠금 시각
    ("licenses", "auto_renew", "auto_renew BOOLEAN NOT NULL DEFAULT FALSE"),
    ("licenses", "locked_at", "locked_at TIMESTAMP"),
    # S4 (2026-07-09): Circuit Breaker — 연속 최종실패(rejected/failed) 카운터.
    #   3회 도달 시 전략 자동 paused(자동 재개 없음 — 수동). acked 성공 시 0 리셋.
    ("scheduled_strategies", "consecutive_failures", "consecutive_failures INTEGER NOT NULL DEFAULT 0"),
    # #22 (2026-07): 마지막 주문 최종실패 사유 — 긴급정지 원인을 프로그램에서 노출.
    ("scheduled_strategies", "last_fail_reason", "last_fail_reason VARCHAR(400) DEFAULT ''"),
    # 2026-09-11: 그 거절이 난 시각 — 사유만으로는 장중/장후를 가릴 수 없었다.
    ("scheduled_strategies", "last_fail_at", "last_fail_at TIMESTAMP"),
    # #43 (2026-07): 매수정지 — 신규매수/DCA 만 차단, 매도는 허용(부분정지).
    ("scheduled_strategies", "buy_halted", "buy_halted BOOLEAN NOT NULL DEFAULT FALSE"),
    # #8 (2026-07): 자동보유선 — 계단식 트레일링 익절(설정 3 + 상태 1).
    ("scheduled_strategies", "auto_hold_enabled", "auto_hold_enabled BOOLEAN NOT NULL DEFAULT FALSE"),
    ("scheduled_strategies", "auto_hold_first_pct", "auto_hold_first_pct DOUBLE PRECISION DEFAULT 3.0"),
    ("scheduled_strategies", "auto_hold_step_pct", "auto_hold_step_pct DOUBLE PRECISION DEFAULT 3.0"),
    ("scheduled_strategies", "auto_hold_scale_pct", "auto_hold_scale_pct DOUBLE PRECISION DEFAULT 30.0"),
    ("scheduled_strategies", "auto_hold_level", "auto_hold_level INTEGER NOT NULL DEFAULT 0"),
    # #42 (2026-07): 종가매수 — 장 마감 시각 시장가 진입.
    ("scheduled_strategies", "buy_at_close", "buy_at_close BOOLEAN NOT NULL DEFAULT FALSE"),
    # S1 (2026-07-09): 멱등 실행예약 — order_executions 는 '신규 테이블'이라 여기에
    #   컬럼 항목이 필요 없다. 생성 경로 확인 결과: main.py lifespan 의
    #   Base.metadata.create_all(bind=engine) (main.py:123) 이 담당하며, 모델은
    #   app/models/models.py 에 정의되어 라우트 import 체인으로 Base.metadata 에
    #   등록된다. SQLite/Postgres 모두 create_all 이 유니크 제약 포함 생성.
    # S3 (2026-07-09): fill_source — order_executions 는 S1 에서 create_all 로 이미
    #   생성됐을 수 있으므로(기존 로컬 DB), 신규 컬럼은 여기 idempotent ALTER 로 보강.
    ("order_executions", "fill_source", "fill_source VARCHAR(20)"),
    # 2026-07-11: 휴대폰 재설정 전용 카운터(이메일 흐름과 분리) + 토큰버전(세션 무효화)
    ("users", "phone_reset_attempts", "phone_reset_attempts INTEGER NOT NULL DEFAULT 0"),
    ("users", "phone_reset_locked_until", "phone_reset_locked_until TIMESTAMP"),
    ("users", "token_version", "token_version INTEGER NOT NULL DEFAULT 0"),
    # 2026-07-11: 휴대폰 SMS 인증번호(2단계 재설정) — bcrypt 해시·5분 만료·검증시도 5회
    ("users", "phone_verify_code_hash", "phone_verify_code_hash VARCHAR(255)"),
    ("users", "phone_verify_expires", "phone_verify_expires TIMESTAMP"),
    ("users", "phone_verify_attempts", "phone_verify_attempts INTEGER NOT NULL DEFAULT 0"),
    # 2026-07-12: 커뮤니티 작성자 차단(community_blocks) — '신규 테이블'이므로 여기
    #   컬럼 항목이 필요 없다. S1 과 동일하게 main.py lifespan 의
    #   Base.metadata.create_all(bind=engine) 이 유니크 제약 포함 생성한다.
    # 2026-09-16: 만료 안내 메일 중복방지 표식을 라이센스 행으로 옮긴다.
    #   (기존 표식은 TrialRegistration 에만 있어 그 행이 없는 고객은 같은 메일을
    #    1시간마다 반복 수신할 수 있었다 — trial_expiry_scheduler 참고)
    ("licenses", "d3_notified_for", "d3_notified_for TIMESTAMP"),
    ("licenses", "d1_notified_for", "d1_notified_for TIMESTAMP"),
    ("licenses", "expired_notified_for", "expired_notified_for TIMESTAMP"),
    # 2026-10-13: 접속 기록에 «어느 앱에서 들어왔나» — device_type 은 desktop/mobile 만
    #   가르므로 PC 프로그램과 웹 브라우저가 한 값으로 뭉갰다(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ).
    ("access_logs", "client_app", "client_app VARCHAR(20)"),
    # 2026-10-18 (페퍼 포츠 요원 — 불만·환불요청 추적): 운영자 전용 처리 메모.
    #   support_posts 는 이미 운영 중인 표라 create_all 이 새 칸을 보충하지 않는다.
    ("support_posts", "admin_note", "admin_note TEXT"),
    # 2026-10-28 (토니 결정): 플랫폼 정지 3종 — all/buy/sell. 기존 행은 all(매매정지).
    ("platform_settings", "halt_mode", "halt_mode VARCHAR(8) NOT NULL DEFAULT 'all'"),
)


def _add_column_safe(
    engine: Engine,
    table: str,
    column: str,
    ddl: str,
    *,
    table_names: set[str],
    columns_cache: dict[str, set[str]],
) -> None:
    """`table_names`/`columns_cache` 는 호출하는 쪽(`apply_runtime_migrations`)이
    **한 번만** 채워서 넘긴다 — PENDING_COLUMNS 는 같은 테이블을 수십 번 참조하는데,
    항목마다 `get_table_names()`/`get_columns()` 를 새로 물으면 그 테이블 수만큼
    DB 왕복이 반복된다(아래 함수 docstring 참고 — 기동을 통째로 묶어 둔 원인이었다)."""
    if table not in table_names:
        logger.debug("[runtime-migrate] %s 테이블 없음 — create_all() 이 만들어줄 것", table)
        return
    if table not in columns_cache:
        columns_cache[table] = {c["name"] for c in inspect(engine).get_columns(table)}
    if column in columns_cache[table]:
        return

    dialect = engine.dialect.name
    sql = f"ALTER TABLE {table} ADD COLUMN {ddl}"

    # PostgreSQL 은 IF NOT EXISTS 를 지원
    if dialect in ("postgresql", "postgres"):
        sql = f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {ddl}"

    try:
        with engine.begin() as conn:
            conn.execute(text(sql))
        columns_cache[table].add(column)  # 캐시도 같이 갱신 — 같은 회차 안 재확인 방지
        logger.info("[runtime-migrate] %s.%s 컬럼 추가 완료", table, column)
    except Exception as exc:  # noqa: BLE001
        # idempotent 보장: 동시 추가 등 예외는 경고만
        logger.warning("[runtime-migrate] %s.%s 추가 실패 (이미 있을 가능성): %s", table, column, exc)


def _drop_legacy_unique_user_index(engine: Engine, insp, table: str) -> None:
    """`user_id` **단독** 유니크 인덱스를 비유니크 인덱스로 바꾼다 (idempotent).

    조회 성능용 인덱스는 남겨야 하므로 지우고 같은 이름으로 다시 만든다.
    복합(user_id, market) 쪽은 건드리지 않는다.
    """
    for ix in insp.get_indexes(table):
        if not ix.get("unique"):
            continue
        if (ix.get("column_names") or []) != ["user_id"]:
            continue
        name = ix.get("name")
        if not name:
            continue
        with engine.begin() as conn:
            conn.execute(text(f'DROP INDEX IF EXISTS "{name}"'))
            conn.execute(text(f'CREATE INDEX IF NOT EXISTS "{name}" ON {table} (user_id)'))
        logger.info("[runtime-migrate] %s 의 user_id 단독 유니크 인덱스 %s → 비유니크로 교체",
                    table, name)


def _fix_paper_account_unique(engine: Engine) -> None:
    """paper_account_states 의 UNIQUE(user_id) → UNIQUE(user_id, market).

    ★왜★ 예전 모델은 user_id 단독 UNIQUE 라 **회원당 모의계좌가 전체 1개**였다.
    그런데 서비스 코드는 (user_id, market) 으로 계좌를 조회·생성한다. 그래서 국내주식
    모의투자를 쓰던 회원이 코인 모의투자를 누르면 INSERT 가 UNIQUE 위반으로 터져
    화면에 500 이 떴다. 자산군별 계좌가 설계 의도이므로 복합 UNIQUE 로 바꾼다.

    idempotent — 이미 고쳐졌으면 아무 것도 하지 않는다.

    ★2026-11-14 운영 재발 — 제약이 아니라 «유니크 인덱스» 였다★ 예전 모델은
    `user_id = Column(..., unique=True, index=True)` 였고, Postgres 에서 이것은
    UNIQUE 제약이 아니라 **유니크 인덱스** `ix_paper_account_states_user_id` 로 만들어진다.
    `get_unique_constraints` 는 유니크 인덱스를 돌려주지 않으므로 종전 코드는 지울 것을
    0개로 보고 복합 제약만 더한 뒤 «적용 완료» 를 남겼다. 다음 기동부터는 복합 제약이
    있으니 바로 return — 단독 유니크 인덱스는 영영 남아, 국내주식 계좌가 있는 회원의
    코인 계좌 INSERT 가 매번 UniqueViolation 으로 터졌다(운영 로그 user=22 crypto ·
    `/api/paper-trading/portfolio|performance|trades` 500). 그래서 복합 제약 유무와
    **무관하게** user_id 단독 유니크 인덱스를 찾아 비유니크로 바꾼다.
    """
    table = "paper_account_states"
    try:
        insp = inspect(engine)
        if table not in insp.get_table_names():
            return  # 아직 생성 전 — create_all 이 새 정의로 만든다
        _drop_legacy_unique_user_index(engine, insp, table)
        uniques = insp.get_unique_constraints(table)
        # 이미 (user_id, market) 복합 제약이 있으면 끝.
        if any(set(u.get("column_names") or []) == {"user_id", "market"} for u in uniques):
            return
        legacy = [u for u in uniques if (u.get("column_names") or []) == ["user_id"]]

        if engine.dialect.name == "sqlite":
            # SQLite 는 제약만 떼어낼 수 없다 — 테이블을 다시 만들어 옮긴다.
            # user_id 단독 UNIQUE 가 인덱스로 잡히는 경우도 있어 이름과 무관하게 재작성한다.
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE {table} RENAME TO {table}_old"))
                conn.execute(text(f"""
                    CREATE TABLE {table} (
                        id INTEGER NOT NULL PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id),
                        market VARCHAR(20) NOT NULL DEFAULT 'kr_stock',
                        state JSON NOT NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        CONSTRAINT uq_paper_account_user_market UNIQUE (user_id, market)
                    )
                """))
                conn.execute(text(f"""
                    INSERT INTO {table} (id, user_id, market, state, created_at, updated_at)
                    SELECT id, user_id, COALESCE(market, 'kr_stock'), state, created_at, updated_at
                    FROM {table}_old
                """))
                conn.execute(text(f"DROP TABLE {table}_old"))
                conn.execute(text(
                    f"CREATE INDEX IF NOT EXISTS ix_{table}_user_id ON {table} (user_id)"))
            logger.info("[runtime-migrate] %s UNIQUE(user_id) → UNIQUE(user_id, market) 재작성 완료", table)
            return

        # Postgres 등 — 제약만 교체한다.
        with engine.begin() as conn:
            for u in legacy:
                name = u.get("name")
                if name:
                    conn.execute(text(f'ALTER TABLE {table} DROP CONSTRAINT IF EXISTS "{name}"'))
            conn.execute(text(
                f"ALTER TABLE {table} "
                f"ADD CONSTRAINT uq_paper_account_user_market UNIQUE (user_id, market)"))
        logger.info("[runtime-migrate] %s 복합 UNIQUE 적용 완료", table)
    except Exception as exc:  # noqa: BLE001 — 마이그레이션 실패가 기동을 막으면 안 된다
        logger.warning("[runtime-migrate] %s UNIQUE 교체 실패(수동 확인 필요): %s", table, exc)


# (table, column) — 정수로 만들어졌는데 실수를 담아야 하는 칸.
# ★왜★ 아래 _widen_column_to_float 의 독스트링 참고. 넓히기만 하므로 값이 손실되지 않는다.
WIDEN_TO_FLOAT: Tuple[Tuple[str, str], ...] = (
    # 2026-09-05 (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴″): 보유 수량 — 0.5 BTC / 선물 6.99451991개
    ("holdings", "quantity"),
)


def _widen_column_to_float(engine: Engine, table: str, column: str) -> None:
    """정수 칸을 실수 칸으로 넓힌다 (idempotent · 넓히기만 · 값 손실 없음).

    ★왜★ `holdings.quantity` 는 `Integer` 로 만들어졌는데, 체결 누적기
    (`app/services/holding_accumulator.py`)는 끝에서 끝까지 `float` 로 계산해
    `holding.quantity = state.qty` 에 **실수**를 써 넣는다(0.5 BTC · 선물
    6.99451991개). 넣는 값과 담는 칸이 어긋나 있었다.

    ★어디서 깎였나 — 실측★ SQLAlchemy 는 안 깎는다(bind 에서 값을 그대로 넘긴다).
    SQLite 도 안 깎는다 — `INTEGER` 는 저장 타입이 아니라 affinity 라, 정수로
    무손실 변환이 안 되는 값은 `REAL` 로 그대로 남는다(직접 넣어 `typeof()` 로
    확인함). **깎는 것은 운영 Postgres 다** — `integer` 칸에 대입하면 반올림되어
    0.5 미만 보유가 **0** 이 된다. 그래서 이 마이그레이션은 실질적으로
    Postgres 를 위한 것이고, SQLite 에서는 할 일이 없다(아래에서 건너뛴다).

    idempotent — 이미 실수 칸이면 아무 것도 하지 않는다.
    마이그레이션 실패가 기동을 막으면 안 되므로 예외는 경고만 남긴다
    (`_fix_paper_account_unique` 와 같은 규약).
    """
    try:
        insp = inspect(engine)
        if table not in insp.get_table_names():
            logger.debug("[runtime-migrate] %s 테이블 없음 — create_all() 이 만들어줄 것", table)
            return
        cols = {c["name"]: c for c in insp.get_columns(table)}
        col = cols.get(column)
        if col is None:
            logger.debug("[runtime-migrate] %s.%s 칸 없음 — create_all() 이 만들어줄 것", table, column)
            return

        # 이미 실수 칸이면 0줄. (파이썬 타입으로 본다 — 방언마다 타입 이름이 다르다.)
        try:
            py_type = col["type"].python_type
        except (NotImplementedError, AttributeError):
            py_type = None
        if py_type is float:
            return

        dialect = engine.dialect.name
        if dialect not in ("postgresql", "postgres"):
            # SQLite 는 affinity 라 이미 소수를 담고 있다(실측). MySQL 등 다른 방언은
            # 이 서비스가 쓰지 않으므로 지어내서 DDL 을 쏘지 않는다(§178).
            logger.debug(
                "[runtime-migrate] %s.%s 넓히기 건너뜀 — 방언 %s (SQLite 는 affinity 라 손댈 것이 없다)",
                table, column, dialect,
            )
            return

        with engine.begin() as conn:
            conn.execute(text(
                f"ALTER TABLE {table} ALTER COLUMN {column} TYPE DOUBLE PRECISION"
            ))
        logger.info("[runtime-migrate] %s.%s → DOUBLE PRECISION 넓히기 완료", table, column)
    except Exception as exc:  # noqa: BLE001 — 마이그레이션 실패가 기동을 막으면 안 된다
        logger.warning("[runtime-migrate] %s.%s 넓히기 실패(수동 확인 필요): %s", table, column, exc)


def apply_runtime_migrations(engine: Engine, pending: Iterable[Tuple[str, str, str]] | None = None) -> None:
    """등록된 컬럼 추가 마이그레이션을 한 번 실행.

    ★2026-09-07 실장애 원인 — 기동이 3분씩 멎어 있었다★ PENDING_COLUMNS 가
    86개까지 늘었는데(테이블은 스무 개 안팎 — 같은 테이블에 여러 컬럼), 예전
    코드는 항목마다 `inspect(engine).get_table_names()`+`get_columns(table)`
    를 새로 물었다. 항목 수만큼(최대 170회 이상) DB 왕복이 나가고, 재배포마다
    이 서버 ↔ DB 간 왕복이 쌓여 기동 전체가 **3분 가까이** 막혔다(그 사이
    uvicorn 이 포트를 못 열어 `/health` 조차 응답하지 않았다 — 실측: 2026-09-05
    17:30 3분1초 · 2026-09-06 06:25 3분12초 · 10:10 2분54초 · 2026-09-07 03:38
    2분56초, 재배포할 때마다 반복). 테이블 목록은 **한 번만**, 테이블별 컬럼
    목록은 **테이블당 한 번만** 물어 재사용한다 — 실제로 알아내는 사실은
    그대로이고 왕복 횟수만 줄인다(idempotent 결과 불변, §178: 마이그레이션
    자체의 판단 로직은 한 글자도 안 바꿨다)."""
    items = pending if pending is not None else PENDING_COLUMNS
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    columns_cache: dict[str, set[str]] = {}
    for table, column, ddl in items:
        _add_column_safe(engine, table, column, ddl, table_names=table_names, columns_cache=columns_cache)
    # 컬럼 추가 이후에 제약 교체 — market 컬럼이 있어야 복합 UNIQUE 를 걸 수 있다.
    _fix_paper_account_unique(engine)
    # 정수로 만들어진 칸을 실수로 넓힌다 — 넓히기만 하므로 값이 손실되지 않는다.
    for table, column in WIDEN_TO_FLOAT:
        _widen_column_to_float(engine, table, column)
