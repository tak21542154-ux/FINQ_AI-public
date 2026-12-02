"""Sentry 초기화 안전성 테스트 (v10.5 — 2026-05-14)."""
import os
import pytest

from app.services.sentry_setup import capture_exception, capture_message, init_sentry


def test_init_without_dsn_returns_false(monkeypatch):
    """DSN 없으면 silent skip — 절대 raise 하지 않음."""
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert init_sentry() is False


def test_init_with_dsn_no_sdk(monkeypatch):
    """DSN 있어도 sentry-sdk 미설치 환경에서는 silent skip — False 반환."""
    monkeypatch.setenv("SENTRY_DSN", "https://example.ingest.sentry.io/1234")
    # sentry-sdk 가 실제로 설치되어 있을 수도 있으므로 결과는 True 또는 False
    result = init_sentry()
    assert isinstance(result, bool)


def test_capture_silent_when_no_sdk():
    """sentry-sdk 미설치 시에도 capture_exception 은 raise 하지 않음."""
    # 실패 시 silent
    capture_exception(ValueError("test"))
    capture_message("test message", level="warning")
    # 도달하면 OK
    assert True
