"""Sentry / Glitchtip 백엔드 통합 (v10.5 — 2026-05-14)

ENV `SENTRY_DSN` 설정 시 자동 활성화. 미설정이면 silent skip — 개발 환경 안전.

사용:
    from app.services.sentry_setup import init_sentry
    init_sentry()   # main.py lifespan 또는 startup 에서 호출

설치 (선택):
    pip install sentry-sdk[fastapi]

호환:
- Sentry (sentry.io)
- Glitchtip (self-hosted, DSN 호환)
"""
from __future__ import annotations

import logging
import os

logger = logging.getLogger(__name__)


def init_sentry() -> bool:
    """SENTRY_DSN 환경변수가 있고 sentry-sdk 가 설치되어 있으면 초기화.

    Returns:
        bool — True 면 활성, False 면 skip
    """
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        logger.info("[sentry] SENTRY_DSN 미설정 — 에러 추적 비활성")
        return False

    try:
        import sentry_sdk  # type: ignore
        from sentry_sdk.integrations.fastapi import FastApiIntegration  # type: ignore
        from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration  # type: ignore

        environment = os.getenv("APP_ENV", "production")
        release = os.getenv("APP_RELEASE", "v10.5")
        traces_rate = float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.1"))

        sentry_sdk.init(
            dsn=dsn,
            environment=environment,
            release=release,
            traces_sample_rate=traces_rate,
            integrations=[
                FastApiIntegration(),
                SqlalchemyIntegration(),
            ],
            # 민감 정보 제외
            send_default_pii=False,
        )
        logger.info(
            "[sentry] 초기화 완료 (env=%s, release=%s, traces=%.2f)",
            environment, release, traces_rate,
        )
        return True
    except ImportError:
        logger.warning(
            "[sentry] sentry-sdk 미설치 — `pip install sentry-sdk[fastapi]` 후 재시작하세요. "
            "현재는 silent skip."
        )
        return False
    except Exception as exc:  # noqa: BLE001
        logger.warning("[sentry] 초기화 실패: %s", exc)
        return False


def capture_exception(exc: BaseException, **context) -> None:
    """안전한 capture — sentry 비활성 시 silent."""
    try:
        import sentry_sdk  # type: ignore
        sentry_sdk.capture_exception(exc)
    except Exception:
        pass


def capture_message(msg: str, level: str = "info", **context) -> None:
    try:
        import sentry_sdk  # type: ignore
        sentry_sdk.capture_message(msg, level=level)
    except Exception:
        pass
