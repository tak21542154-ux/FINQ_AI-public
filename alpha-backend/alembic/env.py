from logging.config import fileConfig

from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# ==================== 알파시스템 설정 ====================

# 1. settings에서 DATABASE_URL 가져오기
from app.core.config import settings
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)

# 2. Base 모델 임포트
from app.db.database import Base

# 3. 모든 모델 임포트
# 기본 모델들 (models.py)
from app.models.models import (
    User, Account, Holding, Order, Strategy, Stock, Watchlist, News, Disclosure,
    Message, DeviceToken, License, OrderQueue, OrderLog, TrialRegistration,
    TradingInstance, EmailVerification, SniperBotConfig, SniperBotTrade,
    ScheduledStrategy, SniperPendingSignal, SocialAccount, InstanceStrategy,
    UserSettings, CustomerLifecycle, CustomerTouchpoint, AdminAuditLog,
    UserActivityEvent, RiskAlert, DailyReportLog
)

# 증권사/거래소 자격증명
from app.models.broker_credential import BrokerCredential
from app.models.exchange_credential import ExchangeCredential

# 결제 관련
from app.models.payment import Payment, BillingKey, SettlebankPayment

# 소셜 트레이딩
from app.models.social_trading import (
    TraderProfile, TraderFollow, PublicTrade, CopyTradeExecution, LeaderboardEntry
)

# 4. Base.metadata를 target_metadata로 설정
target_metadata = Base.metadata

# 주의: 다른 서비스 레이어의 모델들(multi_notification, security, smart_notification_filter 등)은
# 의존성 문제로 인해 직접 import하지 않습니다.
# 필요시 해당 모델들을 app/models/ 디렉토리로 이동하거나, 
# 마이그레이션 파일을 수동으로 작성해야 합니다.

# ========================================================

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
