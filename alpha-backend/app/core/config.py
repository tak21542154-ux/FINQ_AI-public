"""
알파시스템 설정 모듈

환경변수 및 .env 파일에서 설정을 로드한다.
미정의 환경변수는 무시된다 (extra="ignore").
"""
import logging
import os
import secrets

from pydantic_settings import BaseSettings
from pydantic import ConfigDict, field_validator
from typing import Any, List, Optional, Tuple

logger = logging.getLogger(__name__)


def _raw_cors(source):
    """env/.env 소스에서 CORS_ORIGINS 만 JSON 디코드를 건너뛰도록 패치한다.

    pydantic-settings 기본은 List[str] 필드를 env 에서 읽을 때 json.loads 를
    먼저 시도하므로, "a.com,b.com" 같은 콤마구분 문자열이 SettingsError 를 낸다.
    이 래퍼는 CORS_ORIGINS 에 한해 복합값 디코딩을 건너뛰어 원시 문자열을 전달하고,
    이후 Settings._split_cors_origins (field_validator) 가 리스트로 변환한다.
    """
    if source is None:
        return source
    _orig = source.prepare_field_value

    def _patched(field_name, field, value, value_is_complex):
        if field_name == "CORS_ORIGINS":
            return value  # JSON 디코드 생략 → 검증기에서 콤마 분리/JSON 처리
        return _orig(field_name, field, value, value_is_complex)

    source.prepare_field_value = _patched
    return source


class Settings(BaseSettings):
    """애플리케이션 전역 설정 클래스.

    .env 파일 또는 환경변수에서 값을 읽으며,
    정의되지 않은 추가 키는 무시한다.
    """

    APP_NAME: str = "Alpha System API"
    VERSION: str = "1.0.0"
    DEBUG: bool = True

    DATABASE_URL: str = "sqlite:///./alpha.db"

    # ── 그누보드 DB (MySQL, 카페24 호스팅) ──────────────────────────────────
    # 미설정 시 /api/gnuboard/* 엔드포인트는 503 반환
    # 예시: mysql+pymysql://user:pass@host/gnuboard_db
    GNUBOARD_DB_URL: Optional[str] = None

    # ── JWT (HS256 기본, RS256 환경변수 설정 시 자동 전환) ──────────────────
    # 하드코딩 public 기본값 제거 — 미설정 시 런타임 랜덤 생성(_ensure_secret_key).
    # 랜덤 생성 시 프로세스 재시작마다 키가 바뀌어 기존 토큰이 무효화되므로
    # 운영 환경에서는 반드시 SECRET_KEY 환경변수를 설정해야 한다.
    SECRET_KEY: Optional[str] = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # RS256 비대칭 키 (환경변수 또는 파일 경로)
    RS256_PRIVATE_KEY: Optional[str] = None
    RS256_PUBLIC_KEY: Optional[str] = None
    RS256_PRIVATE_KEY_PATH: Optional[str] = None
    RS256_PUBLIC_KEY_PATH: Optional[str] = None

    # ── AES-256 암호화 키 (증권사 API Key 저장용) ────────────────────────────
    # generate_encryption_key() 로 생성 후 반드시 환경변수로 주입
    ENCRYPTION_KEY: Optional[str] = None

    # ── 증권사 자격증명 암호화 키 (자동 로그인용) ─────────────────────────────
    # ENCRYPTION_KEY 와 동일 키를 사용하거나 별도 생성
    # Railway Variables: BROKER_ENCRYPT_KEY = <Fernet/AES-256 key>
    # 미설정 시 ENCRYPTION_KEY 를 fallback으로 사용
    BROKER_ENCRYPT_KEY: Optional[str] = None

    # ── 텔레그램 알림 (선택적) ────────────────────────────────────────────────
    TELEGRAM_BOT_TOKEN: Optional[str] = None
    TELEGRAM_ALERT_CHAT_ID: Optional[str] = None

    # ── APK 다운로드 설정 ───────────────────────────────────────────────────
    # APK_FILE_PATH가 존재하면 서버가 파일을 직접 전송.
    # APK_FILE_PATH가 없고 APK_DOWNLOAD_URL이 있으면 해당 URL로 리다이렉트.
    APK_FILE_PATH: Optional[str] = None
    APK_DOWNLOAD_URL: Optional[str] = None
    APK_FILENAME: str = "alphasystem.apk"
    # 배포된 APK 의 버전(예: "1.2.0"). ★직배포 APK 는 스토어 자동업데이트가 없다★
    # 앱이 /download/version 으로 물어 새 버전을 고객에게 알리는 데 쓴다.
    # 비워 두면 서버는 파일명/URL 의 `...-1.2.0.apk` 에서만 읽고, 그것도 없으면
    # 모른다고 답한다(§178 — 버전을 지어내지 않는다).
    APK_LATEST_VERSION: Optional[str] = None
    # ── 보안감사(2026-11-02) — 직배포 APK 무결성 검증 ───────────────────────────
    # ★왜 필요한가★ 종전엔 체크섬/서명 검증이 전혀 없었다. 재설치(기존 설치 있음)는
    # Android 자체가 "서명 불일치 시 설치 거부"로 보호해 주지만, **최초 설치·사이드로드
    # 교체**는 그 보호 밖이다. `/download/version` 이 SHA-256 을 같이 내려주면 앱이
    # 다운로드 후 대조할 수 있다(대조 로직 자체는 alpha-mobile 쪽 별도 구현 — 이 필드는
    # 서버가 값을 "내줄 수 있게"만 한다).
    # `APK_FILE_PATH` 가 있으면 서버가 파일을 직접 해시한다(아래 `_apk_sha256_cache`).
    # `APK_DOWNLOAD_URL` 로만 배포(redirect)하는 경우엔 서버가 그 파일을 쥐고 있지 않아
    # 해시할 수 없다 — 이때는 이 값을 **수동으로** 채워야 한다(배포 스크립트가 함께 적는다).
    # 비워 두면 `sha256: null` — 지어내지 않는다(§178).
    APK_SHA256: Optional[str] = None

    # ── CORS (프로덕션에서 * 절대 금지) ─────────────────────────────────────
    # 환경변수 CORS_ORIGINS(콤마구분 또는 JSON 배열)로 오버라이드 가능.
    #   예) CORS_ORIGINS="https://foo.com,https://bar.com"
    CORS_ORIGINS: List[str] = [
        # ── 로컬 개발 ──────────────────────────────────────────────
        "http://localhost:3000",
        "http://localhost:5173",   # Vite (웹/어드민/데스크톱)
        "http://localhost:8081",   # Expo Metro
        "http://localhost:19006",  # Expo web
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8081",
        # ── 운영 도메인 (홈페이지 / 그누보드) ───────────────────────
        "https://xn--ai-ro2im86dohhp4oltbovl.com",       # 한국ai투자센터.com (punycode)
        "https://한국ai투자센터.com",                        # 유니코드 표기 (브라우저 Origin 보통 punycode 전송)
        # 홈페이지(그누보드/카페24) — 트래픽 비콘 POST /api/track 이 cross-origin 호출
        "https://alphakai.cafe24.com",
        "http://alphakai.cafe24.com",
        "https://alpha-system.io",
        "https://app.alpha-system.io",
        "https://www.alpha-system.io",
        # ── 어드민웹 (Cloudflare Pages: project=alpha-admin) ────────
        "https://alpha-admin.pages.dev",                 # 프로덕션 배포
        # (브랜치 프리뷰 https://<branch>.alpha-admin.pages.dev 는 CORS_ORIGIN_REGEX 로 허용)
        # ── 모바일 앱 (Capacitor / Expo) ──────────────────────────
        "capacitor://localhost",                         # Capacitor (iOS)
        "http://localhost",                              # Capacitor (Android) / Expo
        "https://localhost",
    ]

    # 정규식 기반 Origin 허용 (Cloudflare Pages 브랜치 프리뷰, Expo exp:// 등).
    # 환경변수 CORS_ORIGIN_REGEX 로 오버라이드 가능.
    CORS_ORIGIN_REGEX: Optional[str] = (
        r"^(https://([a-z0-9-]+\.)?alpha-admin\.pages\.dev|exp://.*)$"
    )

    @field_validator("SECRET_KEY", mode="before")
    @classmethod
    def _ensure_secret_key(cls, v):
        """SECRET_KEY 미설정(또는 빈 값) 시 런타임 랜덤 키를 생성한다.

        - public 하드코딩 기본값을 제거해 유출 위험을 없앤다.
        - 로컬/개발이 hard-fail 하지 않도록 랜덤 생성으로 폴백하되,
          토큰이 재시작마다 무효화되므로 경고 로그를 남긴다.
        - 운영에서는 반드시 SECRET_KEY 환경변수를 주입해야 한다.
        """
        if isinstance(v, str) and v.strip():
            return v
        generated = secrets.token_urlsafe(48)
        logger.warning(
            "SECRET_KEY 미설정 — 런타임 랜덤 키를 생성했습니다. "
            "프로세스 재시작 시 기존 JWT 가 모두 무효화됩니다. "
            "운영 환경에서는 반드시 SECRET_KEY 환경변수를 설정하세요."
        )
        return generated

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _split_cors_origins(cls, v):
        """CORS_ORIGINS 를 콤마구분 문자열 또는 JSON 배열 문자열로도 허용한다.

        _CorsEnvSource 가 env 값을 원시 문자열로 넘기므로 여기서 파싱한다.
          - "https://a.com,https://b.com" → ["https://a.com", "https://b.com"]
          - '["https://a.com"]' (JSON 배열) → 파싱
          - 리스트/None 은 그대로 통과
        """
        if isinstance(v, str):
            s = v.strip()
            if not s:
                return []
            if s.startswith("["):
                import json
                return json.loads(s)
            return [item.strip() for item in s.split(",") if item.strip()]
        return v

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls,
        init_settings,
        env_settings,
        dotenv_settings,
        file_secret_settings,
    ) -> Tuple:
        """env / .env 소스가 CORS_ORIGINS 를 원시 문자열로 넘기도록 패치."""
        return (
            init_settings,
            _raw_cors(env_settings),
            _raw_cors(dotenv_settings),
            file_secret_settings,
        )

    model_config = ConfigDict(env_file=".env", extra="ignore")


settings = Settings()


_PLACEHOLDER_SECRET_VALUES = {
    "change_me_generate_with_encryption_py",
    "change_me_random_secret",
    "change-this-to-a-strong-random-secret-key-in-production",
}


def _is_placeholder(value: Optional[str]) -> bool:
    """Return True for absent or sample secrets that must never reach production."""
    normalized = (value or "").strip()
    return not normalized or normalized.lower() in _PLACEHOLDER_SECRET_VALUES


def validate_production_settings() -> None:
    """Fail closed when a production process lacks credential-protection secrets.

    ``DEBUG=false`` is the deployment contract.  Development remains convenient,
    while an accidentally incomplete production environment cannot start and
    write customer credentials with a generated, placeholder, or missing key.
    """
    if settings.DEBUG:
        return

    missing = []
    if _is_placeholder(settings.SECRET_KEY):
        missing.append("SECRET_KEY")
    if _is_placeholder(settings.ENCRYPTION_KEY):
        missing.append("ENCRYPTION_KEY")
    if _is_placeholder(os.environ.get("INSTANCE_ENCRYPT_KEY")):
        missing.append("INSTANCE_ENCRYPT_KEY")
    if missing:
        raise RuntimeError(
            "Production startup refused: set non-placeholder secret(s): "
            + ", ".join(missing)
        )
