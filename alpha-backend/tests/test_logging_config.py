"""
알파시스템 logging_config 단위 테스트

커버리지:
  - JSONFormatter: format() JSON 구조 / 예외정보 / extra 필드
  - OrderLogFilter: 주문 키워드 통과 / 비주문 차단 / logger 이름 기반 통과
  - ErrorFilter: ERROR+ 통과 / INFO/WARNING 차단
  - setup_logging: 루트 로거 레벨 / 핸들러 등록 / 중복 방지 / JSON/텍스트 포맷
  - get_logger: "alpha." 네임스페이스 접두사
  - 도메인 로거: order_logger / strategy_logger / broker_logger 등
"""

import json
import logging
import logging.handlers
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from app.monitoring.logging_config import (
    ErrorFilter,
    JSONFormatter,
    OrderLogFilter,
    broker_logger,
    get_logger,
    order_logger,
    strategy_logger,
    websocket_logger,
    auth_logger,
    setup_logging,
)


# ──────────────────────────────────────────────
# 헬퍼
# ──────────────────────────────────────────────

def _make_record(
    msg: str,
    level: int = logging.INFO,
    name: str = "test.logger",
    exc_info=None,
) -> logging.LogRecord:
    """테스트용 LogRecord 생성"""
    record = logging.LogRecord(
        name=name,
        level=level,
        pathname="test.py",
        lineno=1,
        msg=msg,
        args=(),
        exc_info=exc_info,
    )
    return record


# ══════════════════════════════════════════════
# TestJSONFormatter
# ══════════════════════════════════════════════

class TestJSONFormatter:
    """JSONFormatter.format() 단위 테스트 — 7개"""

    def test_output_is_valid_json(self):
        """포맷 결과가 파싱 가능한 JSON이어야 한다"""
        fmt = JSONFormatter()
        record = _make_record("hello world")
        result = fmt.format(record)
        parsed = json.loads(result)
        assert isinstance(parsed, dict)

    def test_required_fields_present(self):
        """필수 필드가 모두 포함되어야 한다"""
        fmt = JSONFormatter()
        record = _make_record("test message")
        parsed = json.loads(fmt.format(record))
        for field in ("timestamp", "level", "logger", "message", "module", "function", "line"):
            assert field in parsed, f"필드 누락: {field}"

    def test_message_content(self):
        """message 필드가 원본 메시지와 일치해야 한다"""
        fmt = JSONFormatter()
        record = _make_record("알파시스템 테스트")
        parsed = json.loads(fmt.format(record))
        assert parsed["message"] == "알파시스템 테스트"

    def test_level_name(self):
        """level 필드가 레벨 이름 문자열이어야 한다"""
        fmt = JSONFormatter()
        record = _make_record("err", level=logging.ERROR)
        parsed = json.loads(fmt.format(record))
        assert parsed["level"] == "ERROR"

    def test_timestamp_utc_format(self):
        """timestamp가 ISO-8601 UTC 형식(Z 접미사)이어야 한다"""
        fmt = JSONFormatter()
        record = _make_record("ts")
        parsed = json.loads(fmt.format(record))
        assert parsed["timestamp"].endswith("Z"), f"timestamp={parsed['timestamp']}"

    def test_exception_info_included(self):
        """exc_info가 있을 때 exception 필드가 포함되어야 한다"""
        fmt = JSONFormatter()
        try:
            raise ValueError("boom")
        except ValueError:
            record = _make_record("err", exc_info=sys.exc_info())
        parsed = json.loads(fmt.format(record))
        assert "exception" in parsed
        assert "ValueError" in parsed["exception"]

    def test_extra_fields_merged(self):
        """extra 딕셔너리의 커스텀 필드가 JSON에 포함되어야 한다"""
        fmt = JSONFormatter()
        record = _make_record("with extra")
        record.request_id = "req-123"
        record.user_id = 42
        parsed = json.loads(fmt.format(record))
        assert parsed.get("request_id") == "req-123"
        assert parsed.get("user_id") == 42


# ══════════════════════════════════════════════
# TestOrderLogFilter
# ══════════════════════════════════════════════

class TestOrderLogFilter:
    """OrderLogFilter 단위 테스트 — 8개"""

    def setup_method(self):
        self.flt = OrderLogFilter()

    def test_order_keyword_passes(self):
        """'order' 키워드를 포함한 메시지는 통과해야 한다"""
        assert self.flt.filter(_make_record("order placed"))

    def test_buy_keyword_passes(self):
        """'buy' 키워드를 포함한 메시지는 통과해야 한다"""
        assert self.flt.filter(_make_record("buy signal triggered"))

    def test_sell_keyword_passes(self):
        """'sell' 키워드를 포함한 메시지는 통과해야 한다"""
        assert self.flt.filter(_make_record("sell order complete"))

    def test_korean_keyword_passes(self):
        """한국어 '주문' 키워드가 포함된 메시지는 통과해야 한다"""
        assert self.flt.filter(_make_record("주문 전송"))

    def test_trade_keyword_passes(self):
        """'trade' 키워드 포함 메시지는 통과해야 한다"""
        assert self.flt.filter(_make_record("trade execution done"))

    def test_unrelated_message_blocked(self):
        """주문 키워드 없는 메시지는 차단되어야 한다"""
        assert not self.flt.filter(_make_record("user login successful"))

    def test_logger_name_order_passes(self):
        """logger 이름에 'order'가 포함되면 통과해야 한다"""
        record = _make_record("ping", name="alpha.order.service")
        assert self.flt.filter(record)

    def test_logger_name_execution_passes(self):
        """logger 이름에 'execution'이 포함되면 통과해야 한다"""
        record = _make_record("heartbeat", name="alpha.execution.service")
        assert self.flt.filter(record)


# ══════════════════════════════════════════════
# TestErrorFilter
# ══════════════════════════════════════════════

class TestErrorFilter:
    """ErrorFilter 단위 테스트 — 5개"""

    def setup_method(self):
        self.flt = ErrorFilter()

    def test_error_passes(self):
        """ERROR 레벨은 통과해야 한다"""
        assert self.flt.filter(_make_record("error!", level=logging.ERROR))

    def test_critical_passes(self):
        """CRITICAL 레벨은 통과해야 한다"""
        assert self.flt.filter(_make_record("critical!", level=logging.CRITICAL))

    def test_warning_blocked(self):
        """WARNING 레벨은 차단되어야 한다"""
        assert not self.flt.filter(_make_record("warn", level=logging.WARNING))

    def test_info_blocked(self):
        """INFO 레벨은 차단되어야 한다"""
        assert not self.flt.filter(_make_record("info", level=logging.INFO))

    def test_debug_blocked(self):
        """DEBUG 레벨은 차단되어야 한다"""
        assert not self.flt.filter(_make_record("dbg", level=logging.DEBUG))


# ══════════════════════════════════════════════
# TestSetupLogging
# ══════════════════════════════════════════════

class TestSetupLogging:
    """setup_logging() 단위 테스트 — 7개"""

    def test_root_logger_level_info(self, tmp_path):
        """INFO 레벨 설정 시 루트 로거가 INFO가 되어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=False)
        assert logging.getLogger().level == logging.INFO

    def test_root_logger_level_debug(self, tmp_path):
        """DEBUG 레벨 설정 시 루트 로거가 DEBUG가 되어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="DEBUG", enable_console=False)
        assert logging.getLogger().level == logging.DEBUG

    def test_console_handler_added(self, tmp_path):
        """enable_console=True 시 StreamHandler가 추가되어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=True)
        root = logging.getLogger()
        stream_handlers = [h for h in root.handlers if isinstance(h, logging.StreamHandler)
                           and not isinstance(h, logging.handlers.TimedRotatingFileHandler)]
        assert len(stream_handlers) >= 1

    def test_no_console_handler_when_disabled(self, tmp_path):
        """enable_console=False 시 stdout StreamHandler가 없어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=False)
        root = logging.getLogger()
        stdout_handlers = [h for h in root.handlers
                           if isinstance(h, logging.StreamHandler)
                           and not isinstance(h, logging.handlers.TimedRotatingFileHandler)
                           and getattr(h, "stream", None) is sys.stdout]
        assert len(stdout_handlers) == 0

    def test_no_duplicate_handlers(self, tmp_path):
        """setup_logging 2회 호출해도 핸들러가 중복되지 않아야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=False)
            count1 = len(logging.getLogger().handlers)
            setup_logging(log_level="INFO", enable_console=False)
            count2 = len(logging.getLogger().handlers)
        assert count1 == count2

    def test_log_files_created(self, tmp_path):
        """setup_logging 후 로그 파일 3개가 생성되어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=False)
        # 파일 핸들러가 생성되면 파일이 만들어짐 (또는 핸들러가 등록됨)
        root = logging.getLogger()
        file_handlers = [h for h in root.handlers
                         if isinstance(h, logging.handlers.TimedRotatingFileHandler)]
        assert len(file_handlers) >= 3, "app.log, orders.log, errors.log 핸들러 필요"

    def test_json_formatter_applied(self, tmp_path):
        """enable_json=True 시 파일 핸들러에 JSONFormatter가 적용되어야 한다"""
        with patch("app.monitoring.logging_config.LOGS_DIR", tmp_path):
            setup_logging(log_level="INFO", enable_console=False, enable_json=True)
        root = logging.getLogger()
        file_handlers = [h for h in root.handlers
                         if isinstance(h, logging.handlers.TimedRotatingFileHandler)]
        json_handlers = [h for h in file_handlers if isinstance(h.formatter, JSONFormatter)]
        assert len(json_handlers) >= 1


# ══════════════════════════════════════════════
# TestGetLogger
# ══════════════════════════════════════════════

class TestGetLogger:
    """get_logger() 단위 테스트 — 4개"""

    def test_returns_logger_instance(self):
        """Logger 인스턴스를 반환해야 한다"""
        logger = get_logger("mymodule")
        assert isinstance(logger, logging.Logger)

    def test_name_has_alpha_prefix(self):
        """로거 이름이 'alpha.' 접두사를 포함해야 한다"""
        logger = get_logger("engine")
        assert logger.name == "alpha.engine"

    def test_different_names_different_loggers(self):
        """다른 이름은 다른 로거 인스턴스여야 한다"""
        a = get_logger("a")
        b = get_logger("b")
        assert a is not b

    def test_same_name_same_logger(self):
        """같은 이름은 동일한 로거 인스턴스여야 한다 (Python logging 캐시)"""
        a = get_logger("cache_test")
        b = get_logger("cache_test")
        assert a is b


# ══════════════════════════════════════════════
# TestDomainLoggers
# ══════════════════════════════════════════════

class TestDomainLoggers:
    """미리 정의된 도메인 로거 단위 테스트 — 5개"""

    def test_order_logger_name(self):
        assert order_logger.name == "alpha.order"

    def test_strategy_logger_name(self):
        assert strategy_logger.name == "alpha.strategy"

    def test_broker_logger_name(self):
        assert broker_logger.name == "alpha.broker"

    def test_websocket_logger_name(self):
        assert websocket_logger.name == "alpha.websocket"

    def test_auth_logger_name(self):
        assert auth_logger.name == "alpha.auth"
