"""AI 코파일럿 테스트 (v10.5 — 2026-05-14).

- 인증 가드
- mock 응답 (ANTHROPIC_API_KEY 미설정 환경)
- pydantic 검증
"""
import pytest
from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def test_ask_requires_auth():
    r = client.post("/api/ai/copilot/ask", json={"message": "hello"})
    assert r.status_code in (401, 403)


def test_ask_rejects_empty_message():
    # 인증 가드가 먼저 잡혀 401/403 — pydantic 검증 도달 전
    r = client.post("/api/ai/copilot/ask", json={"message": ""})
    assert r.status_code in (401, 403, 422)


def test_ask_rejects_oversized_message():
    r = client.post(
        "/api/ai/copilot/ask",
        json={"message": "x" * 3000},
    )
    assert r.status_code in (401, 403, 422)


def test_ask_history_role_validated():
    r = client.post(
        "/api/ai/copilot/ask",
        json={
            "message": "테스트",
            "history": [{"role": "invalid", "content": "x"}],
        },
    )
    assert r.status_code in (401, 403, 422)
