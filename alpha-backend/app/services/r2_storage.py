"""
r2_storage.py — Cloudflare R2 스토리지 서비스 (boto3 S3 호환)

환경변수:
  R2_ACCESS_KEY   — Cloudflare R2 Access Key ID
  R2_SECRET_KEY   — Cloudflare R2 Secret Access Key
  R2_BUCKET       — 버킷 이름 (예: alphasystem-assets)
  R2_ENDPOINT     — 엔드포인트 URL (예: https://<account-id>.r2.cloudflarestorage.com)
  R2_PUBLIC_URL   — 퍼블릭 URL 프리픽스 (예: https://assets.alphasystem.kr) [선택]

R2 미설정 시 로컬 저장 fallback (LOCAL_UPLOAD_DIR 환경변수 또는 ./uploads/)
"""

import os
import uuid
import logging
import mimetypes
from pathlib import Path
from typing import Optional, Union, BinaryIO

logger = logging.getLogger(__name__)

# ─── 환경변수 ────────────────────────────────────────────────────────────────
R2_ACCESS_KEY = os.getenv("R2_ACCESS_KEY", "")
R2_SECRET_KEY = os.getenv("R2_SECRET_KEY", "")
R2_BUCKET = os.getenv("R2_BUCKET", "")
R2_ENDPOINT = os.getenv("R2_ENDPOINT", "")
R2_PUBLIC_URL = os.getenv("R2_PUBLIC_URL", "")  # CDN 또는 퍼블릭 URL
LOCAL_UPLOAD_DIR = os.getenv("LOCAL_UPLOAD_DIR", "./uploads")

_is_r2_configured = all([R2_ACCESS_KEY, R2_SECRET_KEY, R2_BUCKET, R2_ENDPOINT])


def _get_s3_client():
    """boto3 S3 클라이언트 반환 (R2 엔드포인트 사용)"""
    try:
        import boto3
        from botocore.config import Config

        return boto3.client(
            "s3",
            endpoint_url=R2_ENDPOINT,
            aws_access_key_id=R2_ACCESS_KEY,
            aws_secret_access_key=R2_SECRET_KEY,
            config=Config(
                signature_version="s3v4",
                retries={"max_attempts": 3, "mode": "adaptive"},
            ),
        )
    except ImportError:
        raise RuntimeError("boto3 미설치 — pip install boto3")


def _local_save(file_data: bytes, key: str) -> str:
    """로컬 파일 저장 fallback"""
    upload_path = Path(LOCAL_UPLOAD_DIR) / key
    upload_path.parent.mkdir(parents=True, exist_ok=True)
    upload_path.write_bytes(file_data)
    logger.info(f"[Local] 저장: {upload_path}")
    return f"/uploads/{key}"


def _local_read(key: str) -> Optional[bytes]:
    """로컬 파일 읽기 fallback"""
    upload_path = Path(LOCAL_UPLOAD_DIR) / key
    if upload_path.exists():
        return upload_path.read_bytes()
    return None


# ─── 업로드 ──────────────────────────────────────────────────────────────────

def upload_file(
    file_data: Union[bytes, BinaryIO],
    key: str,
    content_type: Optional[str] = None,
    public: bool = True,
) -> str:
    """
    파일을 R2(또는 로컬)에 업로드.

    Args:
        file_data: 파일 바이트 또는 파일 객체
        key: 저장 경로/파일명 (예: "images/2024/photo.jpg")
        content_type: MIME 타입 (None 이면 자동 감지)
        public: 퍼블릭 읽기 권한 (R2 퍼블릭 버킷 사용 시)

    Returns:
        파일 URL (R2 퍼블릭 URL 또는 로컬 경로)
    """
    if isinstance(file_data, (bytes, bytearray)):
        data = file_data
    else:
        data = file_data.read()

    if content_type is None:
        mime, _ = mimetypes.guess_type(key)
        content_type = mime or "application/octet-stream"

    if not _is_r2_configured:
        logger.warning("[R2] 설정 미완료 — 로컬 저장 fallback")
        return _local_save(data, key)

    try:
        s3 = _get_s3_client()
        extra_args: dict = {"ContentType": content_type}
        if public:
            extra_args["ACL"] = "public-read"

        s3.put_object(
            Bucket=R2_BUCKET,
            Key=key,
            Body=data,
            **extra_args,
        )
        url = get_public_url(key)
        logger.info(f"[R2] 업로드 완료: {key} → {url}")
        return url

    except Exception as e:
        logger.error(f"[R2] 업로드 실패: {e} — 로컬 fallback")
        return _local_save(data, key)


def upload_image(
    file_data: Union[bytes, BinaryIO],
    filename: Optional[str] = None,
    folder: str = "images",
    content_type: Optional[str] = None,
) -> str:
    """
    이미지 업로드 (UUID 기반 파일명 자동 생성).

    Args:
        file_data: 이미지 바이트 또는 파일 객체
        filename: 원본 파일명 (확장자 추출용, None이면 .jpg 기본)
        folder: 저장 폴더 (기본: "images")
        content_type: MIME 타입

    Returns:
        이미지 URL
    """
    if filename:
        ext = Path(filename).suffix.lower() or ".jpg"
    else:
        ext = ".jpg"

    unique_key = f"{folder}/{uuid.uuid4().hex}{ext}"
    return upload_file(file_data, unique_key, content_type=content_type)


# ─── 다운로드 ────────────────────────────────────────────────────────────────

def download_file(key: str) -> Optional[bytes]:
    """
    R2(또는 로컬)에서 파일 다운로드.

    Args:
        key: 파일 경로/키

    Returns:
        파일 바이트 또는 None
    """
    if not _is_r2_configured:
        return _local_read(key)

    try:
        s3 = _get_s3_client()
        resp = s3.get_object(Bucket=R2_BUCKET, Key=key)
        data = resp["Body"].read()
        logger.info(f"[R2] 다운로드: {key} ({len(data)} bytes)")
        return data
    except Exception as e:
        logger.error(f"[R2] 다운로드 실패: {e}")
        return _local_read(key)


def delete_file(key: str) -> bool:
    """R2에서 파일 삭제"""
    if not _is_r2_configured:
        path = Path(LOCAL_UPLOAD_DIR) / key
        if path.exists():
            path.unlink()
            return True
        return False

    try:
        s3 = _get_s3_client()
        s3.delete_object(Bucket=R2_BUCKET, Key=key)
        logger.info(f"[R2] 삭제: {key}")
        return True
    except Exception as e:
        logger.error(f"[R2] 삭제 실패: {e}")
        return False


# ─── URL 생성 ────────────────────────────────────────────────────────────────

def get_public_url(key: str) -> str:
    """
    파일의 퍼블릭 URL 반환.
    R2_PUBLIC_URL 설정 시 CDN URL, 미설정 시 R2 직접 URL.
    """
    if R2_PUBLIC_URL:
        return f"{R2_PUBLIC_URL.rstrip('/')}/{key}"
    if R2_ENDPOINT and R2_BUCKET:
        return f"{R2_ENDPOINT.rstrip('/')}/{R2_BUCKET}/{key}"
    return f"/uploads/{key}"


def get_presigned_url(key: str, expires_in: int = 3600) -> Optional[str]:
    """
    임시 서명 URL 생성 (비공개 파일 다운로드용).

    Args:
        key: 파일 키
        expires_in: 만료 시간 (초, 기본 1시간)

    Returns:
        서명 URL 또는 None
    """
    if not _is_r2_configured:
        return f"/uploads/{key}"

    try:
        s3 = _get_s3_client()
        url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": R2_BUCKET, "Key": key},
            ExpiresIn=expires_in,
        )
        return url
    except Exception as e:
        logger.error(f"[R2] Presigned URL 생성 실패: {e}")
        return None


def storage_status() -> dict:
    """R2 연결 상태 확인"""
    if not _is_r2_configured:
        return {
            "provider": "local",
            "status": "active",
            "path": LOCAL_UPLOAD_DIR,
            "r2_configured": False,
        }
    try:
        s3 = _get_s3_client()
        s3.head_bucket(Bucket=R2_BUCKET)
        return {
            "provider": "cloudflare_r2",
            "status": "connected",
            "bucket": R2_BUCKET,
            "endpoint": R2_ENDPOINT,
            "r2_configured": True,
        }
    except Exception as e:
        return {
            "provider": "cloudflare_r2",
            "status": "error",
            "error": str(e),
            "r2_configured": True,
        }
