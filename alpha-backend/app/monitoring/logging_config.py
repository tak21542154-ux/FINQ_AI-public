"""
알파시스템 구조화 로깅 설정 모듈

Features:
  - JSON 구조화 로그 (structlog / fallback: logging)
  - 로그 레벨: DEBUG / INFO / WARNING / ERROR / CRITICAL
  - 일별 파일 로테이션, 30일 보관
  - orders.log  — 주문 관련 전용
  - errors.log  — ERROR+ 전용
  - app.log     — 전체 앱 로그
"""

import logging
import logging.handlers
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional


# ──────────────────────────────────────────────
# 경로 설정
# ──────────────────────────────────────────────

BASE_DIR = Path(__file__).resolve().parent.parent.parent
LOGS_DIR = BASE_DIR / "logs"
LOGS_DIR.mkdir(parents=True, exist_ok=True)

LOG_RETENTION_DAYS = 30


# ──────────────────────────────────────────────
# JSON 포매터
# ──────────────────────────────────────────────

class JSONFormatter(logging.Formatter):
    """구조화된 JSON 로그 포매터"""

    def format(self, record: logging.LogRecord) -> str:
        log_data: Dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat().replace('+00:00', 'Z'),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "module": record.module,
            "function": record.funcName,
            "line": record.lineno,
        }

        # 예외 정보 추가
        if record.exc_info:
            log_data["exception"] = self.formatException(record.exc_info)

        # 스택 정보 추가
        if record.stack_info:
            log_data["stack_info"] = self.formatStack(record.stack_info)

        # extra 필드 병합 (request_id, user_id 등)
        for key, value in record.__dict__.items():
            if key not in (
                "name", "msg", "args", "levelname", "levelno", "pathname",
                "filename", "module", "exc_info", "exc_text", "stack_info",
                "lineno", "funcName", "created", "msecs", "relativeCreated",
                "thread", "threadName", "processName", "process", "message",
                "taskName",
            ) and not key.startswith("_"):
                log_data[key] = value

        import json as _json
        return _json.dumps(log_data, ensure_ascii=False, default=str)


class OrderLogFilter(logging.Filter):
    """주문 관련 로그만 통과시키는 필터"""
    ORDER_KEYWORDS = ("order", "trade", "execution", "buy", "sell", "주문", "체결")

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage().lower()
        logger_name = record.name.lower()
        return (
            any(kw in msg for kw in self.ORDER_KEYWORDS)
            or any(kw in logger_name for kw in ("order", "trade", "execution"))
        )


class ErrorFilter(logging.Filter):
    """ERROR / CRITICAL 레벨만 통과시키는 필터"""

    def filter(self, record: logging.LogRecord) -> bool:
        return record.levelno >= logging.ERROR


# ──────────────────────────────────────────────
# 핸들러 팩토리
# ──────────────────────────────────────────────

def _make_timed_rotating_handler(
    log_file: Path,
    level: int,
    formatter: logging.Formatter,
    filters: Optional[list] = None,
) -> logging.handlers.TimedRotatingFileHandler:
    """일별 로테이션 핸들러 생성"""
    handler = logging.handlers.TimedRotatingFileHandler(
        filename=str(log_file),
        when="midnight",
        interval=1,
        backupCount=LOG_RETENTION_DAYS,
        encoding="utf-8",
        utc=False,  # 로컬 타임(KST)
    )
    handler.suffix = "%Y-%m-%d"
    handler.setLevel(level)
    handler.setFormatter(formatter)
    if filters:
        for f in filters:
            handler.addFilter(f)
    return handler


# ──────────────────────────────────────────────
# 메인 설정 함수
# ──────────────────────────────────────────────

def setup_logging(
    log_level: str = "INFO",
    enable_console: bool = True,
    enable_json: bool = True,
) -> None:
    """
    전체 로깅 시스템 초기화

    Args:
        log_level: 루트 로거 레벨 (DEBUG/INFO/WARNING/ERROR/CRITICAL)
        enable_console: 콘솔(stdout) 핸들러 활성화 여부
        enable_json: JSON 포매터 사용 여부 (False면 텍스트 포맷)
    """
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    json_formatter = JSONFormatter()
    text_formatter = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(name)s:%(lineno)d | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    main_formatter = json_formatter if enable_json else text_formatter

    handlers: list[logging.Handler] = []

    # 1) 콘솔 핸들러 (개발 환경)
    if enable_console:
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setLevel(numeric_level)
        console_handler.setFormatter(text_formatter)  # 콘솔은 가독성 위해 텍스트
        handlers.append(console_handler)

    # 2) app.log — 전체 앱 로그 (일별 로테이션)
    app_handler = _make_timed_rotating_handler(
        log_file=LOGS_DIR / "app.log",
        level=numeric_level,
        formatter=main_formatter,
    )
    handlers.append(app_handler)

    # 3) orders.log — 주문 전용
    orders_handler = _make_timed_rotating_handler(
        log_file=LOGS_DIR / "orders.log",
        level=logging.DEBUG,
        formatter=main_formatter,
        filters=[OrderLogFilter()],
    )
    handlers.append(orders_handler)

    # 4) errors.log — 에러 전용
    errors_handler = _make_timed_rotating_handler(
        log_file=LOGS_DIR / "errors.log",
        level=logging.ERROR,
        formatter=main_formatter,
        filters=[ErrorFilter()],
    )
    handlers.append(errors_handler)

    # 루트 로거 설정
    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)

    # 기존 핸들러 제거 후 재등록 (중복 방지)
    root_logger.handlers.clear()
    for handler in handlers:
        root_logger.addHandler(handler)

    # uvicorn/sqlalchemy 노이즈 억제
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)

    logging.getLogger(__name__).info(
        "Logging initialized",
        extra={
            "log_level": log_level,
            "logs_dir": str(LOGS_DIR),
            "json_enabled": enable_json,
            "retention_days": LOG_RETENTION_DAYS,
        },
    )


# ──────────────────────────────────────────────
# 편의 함수
# ──────────────────────────────────────────────

def get_logger(name: str) -> logging.Logger:
    """네임스페이스 로거 반환"""
    return logging.getLogger(f"alpha.{name}")


# 미리 정의된 도메인 로거
order_logger = get_logger("order")
strategy_logger = get_logger("strategy")
broker_logger = get_logger("broker")
websocket_logger = get_logger("websocket")
auth_logger = get_logger("auth")
