"""
알파시스템 SQLAlchemy ORM 모델 정의

모든 비즈니스 엔티티를 포함한다:
- User, Account, Holding, Order, Strategy, Stock, Watchlist
- News, Disclosure, Message, DeviceToken
- License, OrderQueue, OrderLog, TrialRegistration
- TradingInstance, SocialAccount, InstanceStrategy
"""
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey, JSON, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.database import Base


class User(Base):
    """사용자 계정 테이블"""

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(100))
    is_active = Column(Boolean, default=True)
    is_admin = Column(Boolean, default=False)
    # 로그인 실패 잠금 (Phase 7 보안)
    login_fail_count = Column(Integer, default=0, nullable=False)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    # 텔레그램 연동 (매매 체결 알림)
    telegram_chat_id = Column(String(64), nullable=True, index=True)
    telegram_alerts_enabled = Column(Boolean, default=True, nullable=False)
    # 2FA (v10.4 — 2026-05-14)
    totp_secret = Column(String(64), nullable=True)        # base32 secret
    totp_enabled = Column(Boolean, default=False, nullable=False)
    totp_verified_at = Column(DateTime(timezone=True), nullable=True)
    # v12 (2026-05-19) — 알림 멀티 채널 (디스코드 + 슬랙 webhook)
    discord_webhook_url = Column(String(255), nullable=True)
    discord_alerts_enabled = Column(Boolean, default=False, nullable=False)
    slack_webhook_url = Column(String(255), nullable=True)
    slack_alerts_enabled = Column(Boolean, default=False, nullable=False)
    # v17 (2026-05-21) — 이메일 인증
    email_verified_at = Column(DateTime(timezone=True), nullable=True)
    # 2026-07 — 비밀번호 재설정 (코드 해시 저장·15분 만료·시도횟수 제한)
    reset_code_hash = Column(String(255), nullable=True)
    reset_code_expires = Column(DateTime(timezone=True), nullable=True)
    reset_attempts = Column(Integer, default=0, nullable=False)
    # 2026-07-11 — 휴대폰 본인확인 재설정 전용 카운터(이메일 코드 흐름과 분리 — 상호오염 차단)
    phone_reset_attempts = Column(Integer, default=0, nullable=False)
    phone_reset_locked_until = Column(DateTime(timezone=True), nullable=True)
    # 2026-07-11 — 휴대폰 SMS 인증번호(2단계 재설정): bcrypt 해시·5분 만료·검증시도 5회
    phone_verify_code_hash = Column(String(255), nullable=True)
    phone_verify_expires = Column(DateTime(timezone=True), nullable=True)
    phone_verify_attempts = Column(Integer, default=0, nullable=False)
    # 2026-07-11 — 토큰 버전(세션 무효화). 비번 변경/재설정 시 +1 → 기존 access/refresh 토큰 폐기
    token_version = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    account = relationship("Account", back_populates="user", uselist=False)
    strategies = relationship("Strategy", back_populates="user")
    orders = relationship("Order", back_populates="user")
    watchlist = relationship("Watchlist", back_populates="user")
    broker_credentials = relationship("BrokerCredential", back_populates="user")
    exchange_credentials = relationship("ExchangeCredential", backref="user")


class Account(Base):
    __tablename__ = "accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True)
    account_number = Column(String(20), unique=True)
    total_assets = Column(Float, default=0.0)
    cash_balance = Column(Float, default=0.0)
    invested_amount = Column(Float, default=0.0)
    total_profit = Column(Float, default=0.0)
    total_profit_rate = Column(Float, default=0.0)
    daily_profit = Column(Float, default=0.0)
    daily_profit_rate = Column(Float, default=0.0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="account")
    holdings = relationship("Holding", back_populates="account")


class Holding(Base):
    __tablename__ = "holdings"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(Integer, ForeignKey("accounts.id"))
    stock_code = Column(String(10), nullable=False)
    stock_name = Column(String(50), nullable=False)
    #: 보유 수량. ★소수를 담는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴″, 2026-09-05)★
    #: 종전 `Integer` 는 `holding_accumulator.update_holding_from_fill` 이 써 넣는
    #: 실수 수량(예: 0.5 BTC · 선물 6.99451991개)을 **운영 Postgres 에서 반올림**했다 —
    #: 0.5 미만은 **0** 이 되어 고객의 보유가 수량 0 으로 보였다.
    #: (SQLite 는 INTEGER 가 affinity 라 소수를 그대로 두어 로컬에서는 재현되지 않는다 — 실측함.)
    #: 기존 행은 `runtime_migrations._widen_column_to_float` 가 기동 시 넓힌다.
    quantity = Column(Float, default=0.0)
    avg_price = Column(Float, default=0.0)
    current_price = Column(Float, default=0.0)
    eval_amount = Column(Float, default=0.0)
    profit = Column(Float, default=0.0)
    profit_rate = Column(Float, default=0.0)
    updated_at = Column(DateTime(timezone=True), server_default=func.now())

    account = relationship("Account", back_populates="holdings")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    order_number = Column(String(20), unique=True)
    stock_code = Column(String(10), nullable=False)
    stock_name = Column(String(50), nullable=False)
    order_type = Column(String(10))  # BUY / SELL
    order_price = Column(Float)
    order_quantity = Column(Integer)
    executed_price = Column(Float, nullable=True)
    executed_quantity = Column(Integer, default=0)
    status = Column(String(20), default="PENDING")  # PENDING / EXECUTED / CANCELLED / PARTIAL
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    executed_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="orders")


class Strategy(Base):
    __tablename__ = "strategies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String(100), nullable=False)
    description = Column(Text)
    asset_type = Column(String(10), default="stock")  # "stock" | "coin" | "futures"
    strategy_type = Column(String(50))  # MOMENTUM / MEAN_REVERSION / BREAKOUT / COIN_GRID / COIN_DCA / etc
    exchange = Column(String(20), nullable=True)  # "upbit" | "bithumb" | "kiwoom" etc
    market_code = Column(String(20), nullable=True)  # "KRW-BTC" | "005930" etc
    is_active = Column(Boolean, default=False)
    settings = Column(JSON, default={})
    performance = Column(JSON, default={})
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", back_populates="strategies")


class Stock(Base):
    __tablename__ = "stocks"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(10), unique=True, index=True)
    name = Column(String(50), nullable=False)
    market = Column(String(10))  # KOSPI / KOSDAQ
    sector = Column(String(50))
    current_price = Column(Float, default=0.0)
    prev_close = Column(Float, default=0.0)
    change = Column(Float, default=0.0)
    change_rate = Column(Float, default=0.0)
    volume = Column(Integer, default=0)
    market_cap = Column(Float, default=0.0)
    updated_at = Column(DateTime(timezone=True), server_default=func.now())


class Watchlist(Base):
    __tablename__ = "watchlist"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    stock_code = Column(String(10), nullable=False)
    stock_name = Column(String(50), nullable=False)
    added_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="watchlist")


class News(Base):
    __tablename__ = "news"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    summary = Column(Text)
    source = Column(String(50))
    url = Column(String(500))
    related_stocks = Column(JSON, default=[])
    published_at = Column(DateTime(timezone=True), server_default=func.now())


class Disclosure(Base):
    __tablename__ = "disclosures"

    id = Column(Integer, primary_key=True, index=True)
    stock_code = Column(String(10))
    stock_name = Column(String(50))
    title = Column(String(200), nullable=False)
    disclosure_type = Column(String(50))
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())
    url = Column(String(500))


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    message_type = Column(String(20))  # SYSTEM / ALERT / INFO
    title = Column(String(200))
    content = Column(Text)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class DeviceToken(Base):
    """FCM 디바이스 푸시 토큰"""
    __tablename__ = "device_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    token = Column(String(500), nullable=False, unique=True)
    platform = Column(String(20), default="unknown")  # ios / android / web
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="device_tokens")


class PushPreference(Base):
    """고객이 켜고 끈 푸시 카테고리 (2026-09-19).

    여태 이 값은 `app/api/routes/push.py` 의 `_user_prefs` **프로세스 메모리**에만
    있었다 — 배포·재시작이면 고객이 끈 알림이 전부 기본값(켬)으로 돌아가
    말없이 다시 오기 시작했다. 그 자리를 이 표가 닫는다.

    한 고객 × 한 카테고리 = 한 행. 행이 없으면 `DEFAULT_PREFS`(켬)이다 —
    «끈 적이 없다» 와 «켰다» 를 같게 본다(종전과 같은 규약).
    신규 테이블 — main.py lifespan 의 Base.metadata.create_all 이 생성한다.
    """
    __tablename__ = "push_preferences"
    __table_args__ = (
        UniqueConstraint("user_id", "category", name="uq_push_pref_user_category"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    # execution / target / stop_loss / system / signal
    category = Column(String(30), nullable=False)
    enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class License(Base):
    """라이센스 테이블"""
    __tablename__ = "licenses"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    license_key = Column(String(30), unique=True, nullable=False, index=True)
    # trial / starter / pro / vip + 판매 등급(gold / platinum / diamond)
    type = Column(String(20), nullable=False, default="trial")
    start_date = Column(DateTime(timezone=True), server_default=func.now())
    end_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False, default="active")  # active / expired / locked / cancelled
    # 2026-07 (Fable5): 입금봇/어드민이 관리하는 고객 플랜 메타 (구버전 alpha_license 대응)
    investment_amount = Column(Float, default=0.0)   # 투자금 (KRW)
    broker_name = Column(String(50), default="")     # 주 사용 증권사 (표시용)
    # D24 (2026-07-08): 라이센스 수명주기 — 자동갱신 토글 + 만료 잠금 시각(감사 추적)
    auto_renew = Column(Boolean, nullable=False, default=False)  # 결제수단 연동 시 만료 자동 갱신
    locked_at = Column(DateTime(timezone=True), nullable=True)   # lock_expired_accounts 가 만료 잠금한 시각
    # 2026-09-16: 만료 안내 메일 «중복방지 표식». 예전엔 TrialRegistration 에만 있어서
    #   그 행이 없는 고객(체험 경로를 안 거친 계정·전화번호 없이 이관된 회원)은 표식을
    #   남길 곳이 없었고, 1시간마다 도는 trial_expiry_scheduler 가 같은 메일을 하루
    #   24번까지 보낼 수 있었다. 표식은 이제 라이센스 행에 둔다.
    # ★불리언이 아니라 «그 안내가 어느 만료일에 대한 것이었는지»를 담는다★
    #   갱신으로 end_date 가 밀리면 값이 어긋나 → 다음 주기 안내가 정상적으로 다시 나간다.
    d3_notified_for = Column(DateTime(timezone=True), nullable=True)
    d1_notified_for = Column(DateTime(timezone=True), nullable=True)
    expired_notified_for = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="licenses")


class OrderQueue(Base):
    """주문 실행 큐 테이블"""
    __tablename__ = "order_queue"

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String(20), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    stock_code = Column(String(10), nullable=False)
    stock_name = Column(String(50), nullable=False)
    order_type = Column(String(10), nullable=False)   # BUY / SELL
    order_price = Column(Float, nullable=False)
    order_quantity = Column(Integer, nullable=False)
    # pending / executing / filled / failed / cancelled
    status = Column(String(20), nullable=False, default="pending")
    retry_count = Column(Integer, default=0)
    # 증권사 반환 주문번호 + 실제 체결 정보 (2026-07: 이전엔 컬럼 부재로 order_engine 이
    # set 해도 silent 무시되어 증권사 주문번호·체결가/수량이 유실됨 → 대사/취소/감사 불가)
    broker_order_no = Column(String(40), nullable=True)
    filled_qty = Column(Integer, nullable=True)
    filled_price = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    executed_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", backref="order_queues")
    logs = relationship("OrderLog", back_populates="queue", cascade="all, delete-orphan")


class CommunityPost(Base):
    """익명 커뮤니티 글 (2026-07, Fable5) — 토스 커뮤니티식.

    표시상 익명(닉네임 자동 생성)이나 user_id 는 신고/제재/차단용으로 내부 보관.
    AI(llm_router)가 글에 자동으로 분석/응원 댓글을 달아 커뮤니티를 활성화한다.
    """
    __tablename__ = "community_posts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)  # 내부 추적(익명 표시)
    nickname = Column(String(30), default="")          # 익명 닉네임(표시용)
    category = Column(String(20), default="자유", index=True)  # 자유/종목토론/질문/자랑/공지
    symbol = Column(String(30), default="", index=True)  # 종목 태그(선택) — AI 분석 트리거
    title = Column(String(200), default="")
    content = Column(Text, default="")
    like_count = Column(Integer, default=0)
    comment_count = Column(Integer, default=0)
    is_ai = Column(Boolean, default=False)             # AI가 쓴 글(시황 등)
    is_hidden = Column(Boolean, default=False)         # 신고/제재 숨김
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class CommunityComment(Base):
    """커뮤니티 댓글 — 사용자 또는 AI 애널리스트."""
    __tablename__ = "community_comments"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("community_posts.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    nickname = Column(String(30), default="")
    content = Column(Text, default="")
    is_ai = Column(Boolean, default=False)             # AI 애널리스트 댓글
    is_hidden = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class CommunityBlock(Base):
    """커뮤니티 작성자 차단 (2026-07-12, 모바일 스토어 UGC 요건 — Apple 1.2).

    user_id(차단한 사람)가 blocked_user_id(차단당한 작성자)의 글/댓글을
    목록·상세 조회에서 보지 않도록 하는 개인화 필터. 익명 커뮤니티라
    차단 목록의 상대 정보는 노출하지 않는다(개수만 조회 가능).
    신규 테이블 — main.py lifespan 의 Base.metadata.create_all 이 생성한다.
    """
    __tablename__ = "community_blocks"
    __table_args__ = (
        UniqueConstraint("user_id", "blocked_user_id", name="uq_community_block_pair"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)          # 차단 주체
    blocked_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)  # 차단 대상(작성자)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class OrderLog(Base):
    """주문 실행 로그 / 검증 단계별 기록"""
    __tablename__ = "order_logs"

    id = Column(Integer, primary_key=True, index=True)
    queue_id = Column(Integer, ForeignKey("order_queue.id"), nullable=True)
    order_number = Column(String(20), index=True, nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    # validate_step1~5 / execute_success / execute_retry / execute_failed / recover
    action = Column(String(50), nullable=False)
    message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    queue = relationship("OrderQueue", back_populates="logs")
    user = relationship("User", backref="order_logs")


class TrialRegistration(Base):
    """무료체험 신청 테이블"""
    __tablename__ = "trial_registrations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(100), nullable=False)
    phone = Column(String(20), nullable=False)
    broker = Column(String(50), nullable=False)  # 키움증권 / 한국투자증권 / etc
    # ── 2026-08-25: 상담이 쓰는 맥락 ─────────────────────────────────────────
    # ★어드민에 '투자예정금액' 칸이 있는데 담는 곳이 없었다★ 신청 폼은 받고 텔레그램으로
    #   쏘기만 했다. 상담원 화면에서는 늘 '—' 라 "고객이 안 적었다" 로 읽혔다(§178).
    investment_amount = Column(String(50))
    # 랜딩에서 만들어 본 규칙·확인 맥락(JSON 문자열). 서버가 화이트리스트로 검증한 값만.
    # 없으면 NULL — 규칙 없이 바로 신청한 사람도 많다.
    rule_context = Column(String(500))
    welcome_sent = Column(Boolean, default=False)
    d3_notified = Column(Boolean, default=False)  # D-3 알림 발송 여부
    d1_notified = Column(Boolean, default=False)  # D-1 알림 발송 여부
    expired_notified = Column(Boolean, default=False)  # 만료 알림 발송 여부
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", backref="trial_registration")


class TradingInstance(Base):
    """멀티 인스턴스 트레이딩 테이블"""
    __tablename__ = "trading_instances"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    broker_type = Column(String(50), nullable=False)       # kiwoom / hantu / upbit / bithumb / binance / mock / etc
    asset_class = Column(String(20), nullable=False, default="stock")  # v9: stock | crypto | futures
    account_no = Column(String(50), nullable=False)
    is_mock = Column(Boolean, default=True)
    status = Column(String(20), nullable=False, default="stopped")  # running / paused / stopped / error
    # v15 (2026-05-20) — 연결 방식: ocx (사용자 PC Bridge) / openapi (REST+WS)
    connection_type = Column(String(20), nullable=False, default="openapi", index=True)
    # v16 (2026-05-21) — 데스크톱 부팅 시 자동 시작 토글 (사용자가 인스턴스마다 켜기/끄기)
    auto_start = Column(Boolean, default=False, nullable=False)


    api_key_enc = Column(Text, nullable=True)              # AES-256 암호화
    api_secret_enc = Column(Text, nullable=True)           # AES-256 암호화
    config = Column(JSON, default={})                      # 인스턴스별 설정
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="trading_instances")
    instance_strategies = relationship(
        "InstanceStrategy", back_populates="instance", cascade="all, delete-orphan"
    )


# v17 (2026-05-21) — 이메일 인증 (유저 플로우 갭 4)
class EmailVerification(Base):
    """이메일 인증 토큰 — 가입 후 발급 + 사용자가 클릭으로 verify.

    SMTP (SendGrid) 미설정 시 mock: 토큰만 DB 저장 + 로그 출력.
    """
    __tablename__ = "email_verifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    token = Column(String(64), unique=True, nullable=False, index=True)
    email = Column(String(120), nullable=False)
    sent_at = Column(DateTime(timezone=True), server_default=func.now())
    expires_at = Column(DateTime(timezone=True), nullable=False)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    send_method = Column(String(20), nullable=False, default="mock")  # sendgrid / smtp / mock


class SniperBotConfig(Base):
    """WILD_SNIPER 봇 설정 — 인스턴스당 1행. (v9 — 2026-05-11)"""
    __tablename__ = "sniper_bot_configs"

    id = Column(Integer, primary_key=True, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, unique=True, index=True)
    # ccxt 거래소 옵션
    is_testnet = Column(Boolean, default=True)
    quote_currency = Column(String(10), default="USDT")
    # 스캔
    scan_top_n = Column(Integer, default=20)
    min_24h_volume_usdt = Column(Float, default=50_000_000)
    # 필터
    min_volatility_pct = Column(Float, default=1.0)
    min_volume_ratio = Column(Float, default=1.5)
    rsi_min = Column(Float, default=35)
    rsi_max = Column(Float, default=70)
    # 주문
    entry_price_offset_pct = Column(Float, default=0.05)
    fill_timeout_sec = Column(Float, default=30)
    # 포지션 사이징
    initial_position_usdt = Column(Float, default=50)
    max_position_usdt = Column(Float, default=500)
    min_position_usdt = Column(Float, default=30)
    compounding_after_trades = Column(Integer, default=10)
    compounding_ratio_pct = Column(Float, default=2.0)
    # 청산
    take_profit_pct = Column(Float, default=1.5)
    stop_loss_pct = Column(Float, default=0.8)
    trailing_arm_pct = Column(Float, default=0.5)
    trailing_distance_pct = Column(Float, default=0.3)
    position_timeout_sec = Column(Float, default=600)
    # 일일 한도
    daily_loss_limit_usdt = Column(Float, default=100)
    daily_max_trades = Column(Integer, default=50)
    # 운영
    poll_interval_sec = Column(Float, default=1.0)
    scan_interval_sec = Column(Float, default=60.0)
    # 추가 설정 (확장용)
    extra_settings = Column(JSON, default={})
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class SniperBotTrade(Base):
    """WILD_SNIPER 봇이 발행한 단일 거래 (진입~청산 한 사이클).

    CSV 로그와 별도로 DB 영속 — 어드민 통계/분석용. (v9)
    """
    __tablename__ = "sniper_bot_trades"

    id = Column(Integer, primary_key=True, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, index=True)
    symbol = Column(String(20), nullable=False, index=True)
    entry_price = Column(Float, default=0.0)
    exit_price = Column(Float, default=0.0)
    qty = Column(Float, default=0.0)
    entry_at = Column(DateTime(timezone=True), nullable=True)
    exit_at = Column(DateTime(timezone=True), nullable=True)
    pnl_usdt = Column(Float, default=0.0)
    pnl_pct = Column(Float, default=0.0)
    exit_reason = Column(String(30), default="")    # take_profit / stop_loss / trailing_stop / timeout / shutdown
    is_win = Column(Boolean, default=False)
    extra = Column(JSON, default={})
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ScheduledStrategy(Base):
    """예약 매매 전략 — 사용자가 장 종료 후 1회 등록 → 며칠 유지 (v9 — 2026-05-11).

    한국 시스템트레이딩 표준: 사용자가 사전에 명시적으로 동의한 조건의 자동 실행 (합법).
    봇은 임의로 종목을 발굴하거나 추가 매매 ✗ — 등록한 조건만 정확히 실행.

    수명 주기:
      'pending_entry'  → 등록 직후, 진입 조건 모니터링 중
      'entered'        → 매수 체결 완료, 매도 조건 모니터링 중
      'exited'         → 매도 체결 완료 (전략 종료)
      'expired'        → 만료 시각 도달 (미체결 자동 취소)
      'cancelled'      → 사용자가 명시적 취소
    """
    __tablename__ = "scheduled_strategies"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, index=True)

    # 종목 (사용자가 명시적으로 선택한 한 종목)
    asset_class = Column(String(20), nullable=False)   # 'stock' | 'crypto' | 'futures'
    symbol = Column(String(30), nullable=False, index=True)   # '005930' | 'BTC/KRW' | 'BTCUSDT'
    symbol_name = Column(String(50), default="")       # 표시용 이름 ('삼성전자')
    # v9.3 거래소 라우팅 (한국 주식만 의미): 'krx' | 'nxt' | 'auto' (SOR)
    venue = Column(String(10), nullable=False, default="auto")

    # 진입 조건
    entry_condition_type = Column(String(30), default="price_below")
    # 'price_below'    : 현재가 <= entry_value (지정가 매수)
    # 'price_above'    : 현재가 >= entry_value (돌파 매수)
    # 'rsi_below'      : RSI <= entry_value (과매도 진입)
    # 'market'         : 즉시 시장가 매수 (등록 즉시 실행)
    entry_value = Column(Float, default=0.0)
    entry_size_type = Column(String(20), default="usdt")  # 'usdt' | 'krw' | 'shares' | 'percent_balance'
    entry_size_value = Column(Float, default=0.0)

    # 매도 조건 (모두 도달 시 청산 — OR 조건)
    take_profit_pct = Column(Float, default=2.0)       # +N% 도달 시 매도
    stop_loss_pct = Column(Float, default=1.5)         # -N% 도달 시 매도
    trailing_arm_pct = Column(Float, nullable=True)    # +N% 도달 후 트레일링 활성 (선택)
    trailing_distance_pct = Column(Float, nullable=True)
    use_market_exit = Column(Boolean, default=True)    # 매도는 시장가 (체결 우선)

    # ── 차수 물타기(DCA) — 구버전 ALPHA-LABEL tb_multi 이식 (2026-07) ─────────────
    # 가격 하락 시 추가 매수로 평단가를 낮추는 분할 매수. 사용자 사전 동의 조건에 포함.
    dca_max_tiers = Column(Integer, default=1)          # 최대 차수(limit_step). 1 = 단발(기존 동작)
    dca_drop_pct = Column(Float, default=0.0)           # 직전 차수 체결가 대비 하락%에 다음 차수 진입(dgap). 0 = 비활성
    dca_multiplier = Column(Float, default=1.0)         # 차수별 매수금액 배수(multi). 차수 N 크기 = entry_size × 배수^(N-1)
    dca_current_tier = Column(Integer, default=0)       # 런타임: 체결된 차수 수 (step)
    dca_last_fill_price = Column(Float, default=0.0)    # 런타임: 마지막 차수 체결가 = 다음 트리거 기준가(step_kprc)

    # ── 절반매도(target_gravity) — 구버전 이식 ────────────────────────────────────
    half_sell_pct = Column(Float, nullable=True)        # 평단 대비 +N% 도달 시 보유의 절반 매도(None = 비활성)
    half_sold = Column(Boolean, default=False)          # 런타임: 절반매도 완료 여부

    # ── 반복매매(recursive) — 구버전 이식 ─────────────────────────────────────────
    # 전량 청산 후 만료 전까지 진입 조건을 재무장(re-arm)해 다음 사이클 반복.
    recursive = Column(Boolean, default=False)
    recursive_max_cycles = Column(Integer, default=0)   # 0 = 만료까지 무제한
    cycle_count = Column(Integer, default=0)            # 런타임: 완료된 사이클 수

    # ── 보유선(holdprc) — 구버전 이식 ─────────────────────────────────────────────
    # 진입가 대비 -N% 를 '보유선'으로 삼아, 이 선 위에서는 손절하지 않고 버팀(물타기 유도).
    # 보유선 이하로 내려가면 하드 스탑(즉시 청산). None = 비활성(기존 stop_loss 그대로).
    hold_line_pct = Column(Float, nullable=True)

    # ── 종가매도(jonga_selldt) — 구버전 이식 ──────────────────────────────────────
    # 장 마감 시각(KST) 도달 시 보유분 시장가 청산(데이트레이딩). stock 자산군만 의미.
    sell_at_close = Column(Boolean, default=False)
    close_time_kst = Column(String(5), default="15:20")  # "HH:MM" (KRX 15:20 / NXT 20:00)

    # ── 분할매수/매도(bsec·bcnt / ssec·scnt) — 구버전 이식 ────────────────────────
    # 진입/청산을 N회에 나눠 interval 초 간격으로 체결(시장충격 완화). 1 = 단발(기존).
    split_buy_count = Column(Integer, default=1)         # bcnt: 분할 매수 횟수
    split_buy_interval_sec = Column(Integer, default=30) # bsec: 매수 간격(초)
    split_buy_done = Column(Integer, default=0)          # 런타임: 체결된 매수 조각 수
    split_sell_count = Column(Integer, default=1)        # scnt: 분할 매도 횟수
    split_sell_interval_sec = Column(Integer, default=30)  # ssec: 매도 간격(초)
    split_sell_done = Column(Integer, default=0)         # 런타임: 체결된 매도 조각 수
    split_next_at = Column(DateTime(timezone=True), nullable=True)  # 다음 분할 조각 실행 시각

    # ── 신용거래(loandt/singb) — 구버전 이식 (국내주식만, ⚠️ 레버리지·실계좌 증거금 필요) ──
    use_credit = Column(Boolean, default=False)         # 신용융자 매수 사용
    credit_type = Column(String(20), default="")        # '' | 'loan'(융자)

    # 상태
    status = Column(String(20), default="pending_entry", index=True)
    entry_filled_at = Column(DateTime(timezone=True), nullable=True)
    entry_fill_price = Column(Float, default=0.0)
    entry_fill_qty = Column(Float, default=0.0)
    exit_filled_at = Column(DateTime(timezone=True), nullable=True)
    exit_fill_price = Column(Float, default=0.0)
    # 2026-09-18: 이 회에 **실제로 판 수량**(조각을 다 더한 값).
    #   ★없던 칸이다★ 여태 체결 목록 라우트는 청산 수량을 `entry_fill_qty`(=남은 보유)
    #   로 적었다 — 전량청산은 맞지만 분할매도·계단매도는 그 칸이 0 까지 깎여 내려가
    #   청산 줄 수량이 「—」 로 떴다(§178: 0 으로 적지도 않았다).
    #   ★nullable 이다★ 옛 행은 NULL 이고, 라우트는 NULL 이면 종전 규약(진입 수량)
    #   그대로 적는다 — 옛 행의 화면은 한 글자도 안 바뀐다.
    exit_fill_qty = Column(Float, nullable=True)
    exit_reason = Column(String(30), default="")       # 'take_profit' | 'stop_loss' | 'trailing' | 'manual' | 'expired'
    realized_pnl = Column(Float, default=0.0)
    realized_pnl_pct = Column(Float, default=0.0)

    # ── 체결 확정 여부 (2026-08, §178) ───────────────────────────────────────
    # ★고친 문제★ 브로커 '접수(ack)'만으로 status 를 entered/exited 로 바꾸고,
    #   브로커가 체결가를 안 주면 **현재가를 체결가로 가정**해 기록했다.
    #   OrderExecution 계층은 acked≠filled 를 엄격히 구분하는데(위 S2/S3),
    #   ★고객이 실제로 보는 것은 이 ScheduledStrategy 행★이다. 미체결 지정가인데
    #   화면엔 "체결됨 @현재가" 로 뜨고, 그 가정 가격으로 realized_pnl 까지 계산됐다.
    #   게다가 _poll_fill_confirm 은 OrderExecution 만 갱신하고 이 행엔 되쓰지
    #   않아, 나중에 진짜 체결가가 확인돼도 **가정값이 영구히 남았다.**
    #
    #   → 이제 접수 시점엔 confirmed=False + source='assumed_ack' 로 기록하고,
    #     재폴링(S3)·대사가 실제 체결을 확인하면 되쓰면서 confirmed=True 로 승격한다.
    #     UI 는 confirmed=False 를 "접수됨(체결 확인 중)" 으로 표시해야 한다.
    #     ※ 컬럼을 지우지 않고 추가만 한다 — 기존 필드 의미는 그대로다.
    entry_fill_confirmed = Column(Boolean, default=False)
    exit_fill_confirmed = Column(Boolean, default=False)
    # 'assumed_ack'(접수만 확인, 가격은 가정) | 'broker'(브로커 체결조회 확정)
    # | 'balance'(잔고 교차확인 추정) | 'reconcile'(재기동 대사 확정) | 'paper'(모의체결 확정)
    entry_fill_source = Column(String(20), default="")
    exit_fill_source = Column(String(20), default="")

    # S4 (2026-07): Circuit Breaker — 주문 '최종 실패'(rejected/failed) 연속 카운터.
    # acked/filled 성공 시 0 리셋, 3회 도달 시 status='paused'+exit_reason='circuit_breaker'.
    # AMBIGUOUS(접수 여부 불명)는 세지 않는다(대사가 확정할 때 반영). ★자동 재개 없음★(수동).
    consecutive_failures = Column(Integer, default=0)
    # #22 (2026-07): 마지막 주문 최종실패 사유(브로커 거부 메시지/예외) — 긴급정지 원인 노출용.
    last_fail_reason = Column(String(400), default="")
    # 2026-09-11: 그 거절이 **몇 시에** 났는지. 사유 문자열만으로는 "장 끝나고 난
    #   거절인지(15:30 이후) 장중 거절인지" 를 고객도 우리도 가릴 수 없었다.
    #   화면이 [재개] 직전에 시각을 함께 보여줘야 원인 확인이 추정이 아니게 된다.
    #   (§178: 안 잰 것을 잰 척하지 않는다 — 값이 없으면 시각을 적지 않는다.)
    last_fail_at = Column(DateTime(timezone=True))
    # #43 (2026-07): 매수정지 — True 면 신규진입·DCA 등 '매수'만 차단하고 '매도'(청산)는 계속 수행.
    #   (status='paused' 는 매수·매도 모두 정지. buy_halted 는 매도는 허용하는 부분정지.)
    buy_halted = Column(Boolean, default=False)

    # ── 점검 결과(진단) — 2026-08-17 ────────────────────────────────────────
    # ★"전략을 걸어놨는데 왜 안 사요?" 에 답하기 위한 필드★
    #   엔진은 30초마다 조건을 평가하는데, 조건 미충족·시세 조회 실패·매수정지
    #   같은 이유로 **아무 일도 하지 않고 조용히 끝난다.** 그러면 사용자는 전략이
    #   도는지 죽었는지조차 알 수 없고, 화면에도 보여줄 근거가 없었다.
    #   → 매 점검마다 시각과 사유를 남겨 화면이 그대로 보여줄 수 있게 한다.
    #     (§178: 진행 상황을 정직하게 알린다. 조용한 무동작은 장애와 구분되지 않는다.)
    last_check_at = Column(DateTime(timezone=True))
    last_check_note = Column(String(200), default="")
    # #8 (2026-07): 자동보유선 — 고점에서 계단식으로 비중 축소하는 트레일링 익절.
    #   목표가 도달 → 남은 비중의 scale% 부분매도 + 목표가 자동 상향(step%). 상승할수록 계단식 익절.
    #   직전 목표가(플로어)로 하락 시 남은 전량 청산. (회장님 스펙, reference_holdline_spec)
    auto_hold_enabled = Column(Boolean, default=False)
    auto_hold_first_pct = Column(Float, default=3.0)   # 첫 목표가 % (진입가 대비)
    auto_hold_step_pct = Column(Float, default=3.0)    # 목표가 자동 상향 스텝 %
    auto_hold_scale_pct = Column(Float, default=30.0)  # 각 레벨 도달 시 남은 비중에서 매도할 %
    auto_hold_level = Column(Integer, default=0)        # (상태) 지금까지 도달·매도한 레벨 수
    # #42 (2026-07): 종가매수 — 장 마감 시각(close_time_kst) 도달 시 시장가로 진입(신규매수).
    #   마감 후 일정 창(window) 안에서만 1회 매수(늦은 오매수 방지). stock 만.
    buy_at_close = Column(Boolean, default=False)

    # 유효기간
    expires_at = Column(DateTime(timezone=True), nullable=False)   # 등록 시점 + N일

    # 사용자 사전 동의 (법적 요건)
    user_consent_at = Column(DateTime(timezone=True), nullable=False)  # 등록 시점
    user_consent_ip = Column(String(45), nullable=True)
    user_consent_text = Column(Text, default="")        # 동의 문구 스냅샷 (감사 추적)

    # 메모
    note = Column(Text, default="")
    indicators_snapshot = Column(JSON, default={})      # 등록 시점 시장 상태

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class SniperPendingSignal(Base):
    """[Deprecated v9] WILD_SNIPER 진입 신호 — 한국법상 무인가 일임매매 금지 위반 가능성.

    ScheduledStrategy 로 대체됨. 현재는 '추천 종목 알림' 용도로만 보존.
    """
    __tablename__ = "sniper_pending_signals"

    id = Column(Integer, primary_key=True, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, index=True)
    signal_type = Column(String(20), nullable=False)   # 'entry' | 'exit'
    side = Column(String(10), nullable=False)          # 'buy' | 'sell'
    symbol = Column(String(20), nullable=False, index=True)
    suggested_price = Column(Float, default=0.0)
    suggested_qty = Column(Float, default=0.0)
    suggested_usdt = Column(Float, default=0.0)        # 매수 시 진입 사이즈
    reason = Column(String(100), default="")           # 'rsi+vol_passed' / 'take_profit' / 'stop_loss' / 'trailing'
    indicators = Column(JSON, default={})              # RSI, vol_ratio, change% 등 발굴 근거
    status = Column(String(20), default="pending", index=True)  # 'pending' | 'approved' | 'rejected' | 'expired' | 'executed'
    expires_at = Column(DateTime(timezone=True), nullable=True)  # 시그널 유효기간 (예: 60초)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    approved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    executed_order_id = Column(String(50), nullable=True)
    related_position_symbol = Column(String(20), nullable=True)  # exit 신호인 경우 어떤 포지션 청산인지
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SocialAccount(Base):
    """SNS 소셜 계정 연동 테이블 (카카오/네이버/구글)"""
    __tablename__ = "social_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    provider = Column(String(20), nullable=False)       # kakao / naver / google
    provider_id = Column(String(100), nullable=False)   # 소셜 플랫폼 고유 ID
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", backref="social_accounts")


class InstanceStrategy(Base):
    """인스턴스-전략 매핑 테이블"""
    __tablename__ = "instance_strategies"

    id = Column(Integer, primary_key=True, index=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), nullable=False, index=True)
    strategy_id = Column(Integer, ForeignKey("strategies.id"), nullable=False)
    params = Column(JSON, default={})
    status = Column(String(20), nullable=False, default="active")  # active / paused / stopped

    instance = relationship("TradingInstance", back_populates="instance_strategies")
    strategy = relationship("Strategy")


class UserSettings(Base):
    """사용자 환경설정 (JSON 블롭 저장)"""
    __tablename__ = "user_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True, index=True)
    data = Column(Text, default="{}")
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", backref="settings")


# ──────────────────────────────────────────────────────────────────────────────
# v8 — 영업 funnel + CRM (Customer Lifecycle)
# ──────────────────────────────────────────────────────────────────────────────

# NOTE: CustomerLifecycle / CustomerTouchpoint 는 app/models/crm.py 로 이전됨 (2026-06-16).
#   CRM 자동화 리뉴얼에서 단일 정의(crm.py)로 통합. 여기서 중복 정의하면
#   "Table 'customer_lifecycle' is already defined" 충돌이 발생하므로 제거함.
#   AutomationAction(신규) + LifecycleStage/TouchpointChannel/TouchpointDirection enum 포함.
from app.models.crm import (  # noqa: F401 — 하위호환: 기존 import 경로 유지
    CustomerLifecycle,
    CustomerTouchpoint,
    AutomationAction,
    LifecycleStage,
    TouchpointChannel,
    TouchpointDirection,
)


# ── v10 신규 (2026-05-13) ──────────────────────────────────────────────────

class AdminAuditLog(Base):
    """관리자 액션 감사 로그.

    모든 어드민의 force-cancel / license-edit / push-send / member-edit 등 추적.
    실주문 감사 (`audit_service.py`) 와는 다른 별도 테이블.
    """
    __tablename__ = "admin_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    admin_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    admin_username = Column(String(50), nullable=False)
    action = Column(String(60), nullable=False, index=True)   # force_cancel_scheduled / extend_license / send_push / ...
    target_type = Column(String(40), nullable=True)            # user / scheduled / license / instance ...
    target_id = Column(String(40), nullable=True)
    summary = Column(String(255), nullable=True)
    payload = Column(Text, nullable=True)                       # JSON (전후 상태)
    client_ip = Column(String(45), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    admin = relationship("User", backref="admin_audit_logs")


class UserActivityEvent(Base):
    """사용자 행동 이벤트 — 가입/로그인/주문/예약매매/구독.

    Why: 행동 분석 + 이탈 위험 + 기능 사용도 측정.
    """
    __tablename__ = "user_activity_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    event_type = Column(String(60), nullable=False, index=True)  # login / order / scheduled_register / scheduled_cancel / page_view / feature_use ...
    feature = Column(String(80), nullable=True)                   # 종목/페이지/기능명
    metadata_json = Column(Text, nullable=True)                   # JSON — 추가 컨텍스트
    client_ip = Column(String(45), nullable=True)
    user_agent = Column(String(255), nullable=True)
    occurred_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    user = relationship("User", backref="activity_events")


class RiskAlert(Base):
    """실시간 리스크 알림 — 노출도/일일 손실/포지션 집중 임계 도달 기록."""
    __tablename__ = "risk_alerts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    severity = Column(String(10), nullable=False)   # info / warning / critical
    rule = Column(String(60), nullable=False)        # daily_loss_threshold / position_concentration / exposure_ratio ...
    message = Column(String(255), nullable=False)
    value_observed = Column(Float, nullable=True)
    threshold = Column(Float, nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    user = relationship("User", backref="risk_alerts")


class OrderExecution(Base):
    """멱등 실행예약 원장 (S1, 2026-07) — TradingCodex 검증 패턴(09 문서 §11.2) 이식.

    모든 실주문이 브로커 호출 '전에' 이 테이블에 예약 행을 확보한다(조회-후-생성,
    `app/services/order_reservation.py`). idempotency_key 는 실행경계 기반의
    결정론적 SHA256(★timestamp 불포함 — 재시도마다 키가 달라지면 멱등성이 무의미).
    네트워크 재시도/재기동 시 같은 실행경계의 이중주문을 DB 유니크 제약으로 차단.

    상태 전이: submitting → acked → filled / rejected / failed
      - acked  = 브로커 '접수' 응답일 뿐 체결 아님 (§178 정직: ack ≠ fill)
      - filled = 체결 확정 (fill_qty / fill_price 기록)

    역할 분리: OrderExecution = 주문 단위 진실원장 / ScheduledStrategy = 전략 단위 상태.
    테이블 생성: main.py lifespan 의 Base.metadata.create_all() (신규 테이블이라
    runtime_migrations PENDING_COLUMNS 불필요).
    """
    __tablename__ = "order_executions"

    id = Column(Integer, primary_key=True, index=True)
    # SHA256 hexdigest = 64자 고정. DB 유니크 제약이 멱등성의 최종 방어선.
    idempotency_key = Column(String(64), unique=True, nullable=False, index=True)
    strategy_id = Column(Integer, ForeignKey("scheduled_strategies.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    action = Column(String(10), nullable=False)           # BUY / SELL
    # 실행경계: entry / dca_t{n} / half_sell / split_buy_{n} / split_sell_{n} / exit_{reason}
    boundary = Column(String(50), nullable=False)
    # KST 거래일(YYYY-MM-DD) — 키 재료 겸 재기동 대사(reconciliation) 조회용.
    # 같은 boundary 의 정당한 재실행(반복매매 재무장 등)은 trading_day/boundary 로 구분된다.
    trading_day = Column(String(10), nullable=False, default="")
    qty = Column(Float, nullable=False, default=0.0)
    req_price = Column(Float, nullable=False, default=0.0)
    status = Column(String(20), nullable=False, default="submitting", index=True)
    broker_order_no = Column(String(40), nullable=True)
    fill_qty = Column(Float, nullable=True)
    fill_price = Column(Float, nullable=True)
    # 체결 확정 출처 — 'daily_ccld'(당일체결 조회) / 'balance'(잔고 교차확인 추정,
    # 모의서버 등에서 당일체결 조회가 지연될 때 보조 신호). §178: 추정 출처를 명시.
    fill_source = Column(String(20), nullable=True)
    error_message = Column(Text, nullable=True)           # rejected/failed 시 브로커 원문 메시지
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", backref="order_executions")


class DailyReportLog(Base):
    """자동 일일 리포트 발송 로그 — 중복 발송 방지 + 감사."""
    __tablename__ = "daily_report_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)  # null = 어드민 다이제스트
    report_type = Column(String(40), nullable=False)   # user_daily / admin_digest / weekly_summary
    target_date = Column(String(10), nullable=False, index=True)   # YYYY-MM-DD
    channel = Column(String(20), nullable=False)        # telegram / email / push
    status = Column(String(20), default="sent")          # sent / failed / skipped
    summary = Column(Text, nullable=True)
    error = Column(String(255), nullable=True)
    sent_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", backref="daily_reports")


class PhoneVerification(Base):
    """#3 가입 전 휴대폰 본인인증(OTP) — User 가 아직 없으므로 별도 임시 테이블.
    인증번호는 bcrypt 해시로만 저장(평문 금지), 5분 만료, 시도 제한. verified=True 로
    최근(예: 30분 내) 인증된 phone 이면 trial-signup 통과."""
    __tablename__ = "phone_verifications"

    id = Column(Integer, primary_key=True, index=True)
    phone = Column(String(20), nullable=False, index=True)   # 숫자만 정규화 저장
    code_hash = Column(String(200), nullable=False)          # bcrypt 해시
    expires_at = Column(DateTime(timezone=True), nullable=False)
    verified = Column(Boolean, default=False)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    attempts = Column(Integer, default=0)                    # 확인 시도(5회 초과 폐기)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SupportPost(Base):
    """앱 안 오류신고·건의 게시판 글 (2026-09-06 회장님 확정 — 폼이 아니라 게시판).

    ★익명 커뮤니티(`CommunityPost`)와 왜 같은 표를 안 쓰나★ 그쪽은 **모두가 보는**
    익명 글이다. 오류 제보에는 재현 절차·화면 상황이 들어가는데 그것이 공개 목록에
    섞여 나가면 고객이 원치 않게 남에게 보인다. 반대로 이쪽에 익명 규칙(닉네임 자동
    생성·작성자 차단·AI 자동 댓글)이 딸려 오면 1:1 문의가 아니게 된다. 그래서
    **본인과 운영자만 보는** 표를 따로 둔다.

    ★개인정보 최소화★ `user_id` 로만 잇는다 — 이메일·전화·계좌를 여기 담지 않는다.
    `app_version`·`platform` 은 재현에 필요한 만큼만이고 클라이언트가 실어 보낸
    값 그대로다(서버가 추정해 채우지 않는다).

    ★상태를 지어내지 않는다(§178)★ `status` 는 만들 때 항상 ``received`` 이고,
    운영자가 실제로 바꿀 때만 움직인다. 답글이 달렸다고 서버가 '완료' 로
    올리지 않는다 — 답이 달린 것과 해결된 것은 다르다.

    신규 테이블 — main.py lifespan 의 ``Base.metadata.create_all`` 이 생성한다.
    """
    __tablename__ = "support_posts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    kind = Column(String(20), default="bug", index=True)     # bug|suggestion|complaint|refund|other
    title = Column(String(200), default="")
    content = Column(Text, default="")
    # 운영자 전용 처리 메모 (2026-10-18 — 불만·환불요청 추적용, 페퍼 포츠 요원 제기).
    # ★답글(SupportReply)과 다르다★ 답글은 고객도 보는 공개 왕복이다. 이 칸은
    # 운영자끼리만 보는 비공개 내부 메모(처리 경위·결재 사유 등)다. 고객 응답에
    # 절대 포함하지 않는다.
    admin_note = Column(Text, nullable=True)
    app_version = Column(String(40), default="")             # 클라이언트가 보낸 값
    platform = Column(String(20), default="")                # desktop|android|ios|web
    status = Column(String(20), default="received", index=True)  # received|in_progress|done
    reply_count = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class SupportReply(Base):
    """오류신고·건의 글의 답글. 고객(추가 설명)과 운영자(답변) 양쪽이 쓴다.

    ★`is_staff` 를 저장하는 이유★ 답글이 누구 것인지는 **쓸 때의 사실**이다.
    나중에 그 계정의 관리자 권한이 바뀌어도 이미 달린 답변의 성격은 안 바뀐다.
    조회할 때 `user.is_admin` 을 다시 보면 지난 답글의 주인이 뒤바뀐다.
    """
    __tablename__ = "support_replies"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("support_posts.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    is_staff = Column(Boolean, default=False)                # 운영자 답변 여부(작성 시점 사실)
    content = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ConsultLead(Base):
    """홈페이지 1:1 상담 신청 접수 원본 (2026-09-07).

    ★왜 새 표가 필요했나 — 신청이 어디에도 남지 않았다★ `POST /api/v1/consult/submit`
    은 고객에게 「상담 신청이 완료되었습니다. 담당자가 곧 연락드리겠습니다」라고
    답하면서, 이름·전화·문의 내용을 **텔레그램으로 한 번 쏘는 것 말고는 아무 데도
    저장하지 않았다.** 텔레그램이 실패하면 `tg_ok=False` 로 삼키고도 같은 성공
    문구를 돌려줬고, 남는 것은 전화번호가 **마스킹된** 로그 한 줄뿐이라 되찾을
    수도 없었다(§178 — 하지 않은 일을 했다고 말하는 자리였다).
    `record_lead_attribution` 은 유입경로(utm/referrer)만 남긴다 — 연락할 사람이
    누구인지는 담기지 않는다.

    ★여기에는 개인정보가 들어간다 — 그것이 이 표의 목적이다★ 고객이 「연락해
    달라」며 준 이름·전화번호다. 이 값이 없으면 상담 자체가 성립하지 않는다.
    다만 그 밖의 것(계좌·자산·비밀번호 등)은 담지 않는다.

    ★`telegram_sent` 는 사실을 적는 칸이다★ 알림이 실제로 나갔는지를 그대로 남긴다.
    나중에 「알림을 놓친 신청」만 골라낼 수 있어야 하기 때문이다 — 성공으로 채우지
    않는다.

    ★상태 칸을 만들지 않았다(§178)★ 「처리 완료」 같은 칸을 지금 두면 아무도 누른
    적 없는 값이 화면에 뜬다. 운영자가 실제로 표시할 수단이 생길 때 함께 둔다.

    신규 테이블 — main.py lifespan 의 ``Base.metadata.create_all`` 이 생성한다.
    """
    __tablename__ = "consult_leads"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), default="")
    phone = Column(String(40), default="", index=True)
    phone_digits = Column(String(20), default="", index=True)  # 숫자만 — 포맷이 달라도 찾을 수 있게
    category = Column(String(40), default="other", index=True)
    message = Column(Text, default="")
    telegram_sent = Column(Boolean, default=False)   # 실제로 나갔는지(추정 금지)
    matched_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    utm_source = Column(String(100), default="")
    referrer = Column(String(300), default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class PlatformSettings(Base):
    """플랫폼 전역 킬스위치 — 단일 행(id=1)만 쓴다.

    (2026-10-18 · 토니 승인 "진행해") 지금까지 `emergency_stop_all` 은 **한 사용자**만
    세웠다 — 전체 고객을 한 번에 세우는 스위치가 없었다(`grep` 0건으로 확인).
    여기 한 행이 플랫폼 전체(또는 자산군별)의 신규 주문을 막는 유일한 진실원장이다.

    ★단일 행이다★ 여러 행이 생기면 "어느 행을 보는가"가 갈려 긴급정지가 반쪽만
    먹힐 수 있다 — `get_platform_settings()`(app/services/platform_halt.py)가
    id=1 행을 get-or-create 로 보장한다.

    `halted_asset_classes` 가 **빈 리스트/None** 이면 `trading_halted=True` 는
    **전체** 자산군을 막는다(진짜 전체 킬스위치). 값이 있으면 그 자산군만 막고
    나머지는 그대로 돈다(부분 정지).
    """
    __tablename__ = "platform_settings"

    id = Column(Integer, primary_key=True, index=True)
    trading_halted = Column(Boolean, nullable=False, default=False)
    # JSON 배열 — 예: ["crypto", "kr_futures"]. 비어 있으면(또는 None) "전체" 를 뜻한다.
    halted_asset_classes = Column(JSON, nullable=True)
    # 정지 3종(2026-10-28 · 토니): all=매매정지(매수·매도·손절 모두) / buy=매수정지(손절은 진행)
    # / sell=매도정지. 예전 행(NULL)은 all 로 읽는다.
    halt_mode = Column(String(8), nullable=False, default="all", server_default="all")
    halted_reason = Column(Text, nullable=True)
    halted_at = Column(DateTime(timezone=True), nullable=True)
    halted_by = Column(String(120), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
