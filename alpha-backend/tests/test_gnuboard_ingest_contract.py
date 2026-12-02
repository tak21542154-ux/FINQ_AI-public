"""test_gnuboard_ingest_contract.py — PHP 훅 payload/헤더 ↔ 백엔드 SignupIn 계약 고정 (Q-002)

crm_ingest_hook.php 가 보내는 필드명·토큰 상수명을 정규식으로 뽑아
app.api.routes.gnuboard_ingest.SignupIn 을 pydantic 으로 직접 introspect 해 맞대본다.
하드코딩 튜플을 양쪽에 따로 들고 있지 않으므로, PHP 필드명을 리네임하거나
SignupIn 에 새 필수 필드를 추가하면 — 둘 중 어느 쪽이 바뀌어도 — 이 테스트가 먼저 죽는다.
"""
import re
from pathlib import Path

from app.api.routes.gnuboard_ingest import SignupIn

REPO_ROOT = Path(__file__).resolve().parents[2]
PHP_HOOK = REPO_ROOT / "_homepage_cafe24" / "hooks" / "crm_ingest_hook.php"
BACKEND_ROUTE = Path(__file__).resolve().parents[1] / "app" / "api" / "routes" / "gnuboard_ingest.py"


def _extract_payload_fields(php_src: str) -> set:
    m = re.search(r"\$payload\s*=\s*json_encode\(\[(.*?)\]\)", php_src, re.S)
    assert m, "crm_ingest_hook.php 의 $payload = json_encode([...]) 블록을 못 찾음 — 훅 구조가 바뀌었는지 확인"
    return set(re.findall(r"'(\w+)'\s*=>", m.group(1)))


def _extract_token_const(php_src: str) -> str:
    m = re.search(r"'X-Admin-Server-Token:\s*'\s*\.\s*(\w+)", php_src)
    assert m, "crm_ingest_hook.php 의 X-Admin-Server-Token 헤더 라인을 못 찾음"
    return m.group(1)


def _required_signup_fields() -> set:
    return {name for name, field in SignupIn.model_fields.items() if field.is_required()}


def test_php_payload_covers_schema_required_fields():
    """PHP 가 SignupIn 필수 필드를 전부 보내는지 — 하나라도 리네임되면 실패."""
    php_fields = _extract_payload_fields(PHP_HOOK.read_text(encoding="utf-8"))
    required = _required_signup_fields()
    missing = required - php_fields
    assert not missing, (
        f"crm_ingest_hook.php 가 SignupIn 필수 필드를 안 보냄: {missing} "
        f"(PHP 전송 필드={sorted(php_fields)}, 필수={sorted(required)})"
    )


def test_php_sent_fields_are_known_schema_fields():
    """PHP 가 보내는 필드 중 SignupIn 에 없는(죽은/오타) 필드가 없는지."""
    php_fields = _extract_payload_fields(PHP_HOOK.read_text(encoding="utf-8"))
    known = set(SignupIn.model_fields.keys())
    unknown = php_fields - known
    assert not unknown, f"PHP 가 보내지만 SignupIn 스키마에 없는 필드: {unknown}"


def test_php_token_constant_matches_backend_env_var():
    """PHP 가 담는 헤더 값의 상수명 == 백엔드 os.getenv() 환경변수명."""
    token_const = _extract_token_const(PHP_HOOK.read_text(encoding="utf-8"))
    backend_src = BACKEND_ROUTE.read_text(encoding="utf-8")
    assert f'os.getenv("{token_const}"' in backend_src, (
        f"PHP 가 쓰는 토큰 상수({token_const}) 가 백엔드 os.getenv 이름과 안 맞음 — "
        f"서버-투-서버 인증이 조용히 깨질 수 있음"
    )
