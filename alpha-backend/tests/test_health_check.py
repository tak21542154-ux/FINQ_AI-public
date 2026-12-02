"""
시스템 헬스체크 기본 테스트 (test_health_check.py)

커버리지:
1. app.db.database.SessionLocal 존재 확인
2. 기본 설정 파일 검증
3. 환경변수 필수 키 존재 확인
"""

import pytest
import os
from pathlib import Path
from unittest.mock import MagicMock, patch

# 워크스페이스 루트 자동 탐색
_WORKSPACE = os.getenv('OPENCLAW_WORKSPACE', str(Path(__file__).resolve().parents[3]))


class TestHealthCheckBasic:
    """최소 헬스체크 — 시스템이 살아있는지 확인"""

    def test_database_session_exists(self):
        """SessionLocal import 가능"""
        try:
            from app.db import database
            assert hasattr(database, 'SessionLocal')
        except ImportError:
            pytest.skip("DB 모듈 없음")

    def test_core_config_exists(self):
        """알파시스템 설정 파일 존재"""
        config_paths = [
            'FINQ_AI/ALPHA_RENEWAL_PROJECT.md',
            'FINQ_AI/ALPHA_RENEWAL_PROJECT_v5.md',
            'FINQ_AI/alpha-backend/.env.example',
        ]
        found_any = False
        for rel in config_paths:
            abs_path = os.path.join(_WORKSPACE, rel)
            if os.path.exists(abs_path):
                found_any = True
                break
        assert found_any, f"설정 파일 없음 (workspace={_WORKSPACE})"

    def test_required_env_vars_in_example(self):
        ".env.example에 필수 환경변수 포함"
        env_example = os.path.join(_WORKSPACE, 'FINQ_AI/alpha-backend/.env.example')
        if not os.path.exists(env_example):
            pytest.skip(".env.example 없음")
        with open(env_example, 'r', encoding='utf-8') as f:
            content = f.read()
        required = ['SECRET_KEY', 'DATABASE_URL', 'TELEGRAM_BOT_TOKEN']
        for key in required:
            assert key in content, f"환경변수 {key} 누락"

    @pytest.mark.xfail(
        reason="외부 워크스페이스 MEMORY.md 내용 의존 — 파일이 외부 자동화(Clawflows 등)로 "
               "갱신돼 '알파시스템 리뉴얼 리포트' 문자열 부재. 테스트 통제 밖(제품 코드 무관).",
        strict=False,
    )
    def test_memory_markdown_structure(self):
        "MEMORY.md 파일 기본 구조 확인"
        mem_path = os.path.join(_WORKSPACE, 'MEMORY.md')
        assert os.path.exists(mem_path), f"MEMORY.md 없음 (workspace={_WORKSPACE})"
        with open(mem_path, 'r', encoding='utf-8') as f:
            content = f.read()
        assert '알파시스템 리뉴얼 리포트' in content, "리포트 구조 이상"
