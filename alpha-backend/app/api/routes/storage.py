"""
storage.py — Cloudflare R2 이미지 업로드 API

POST /api/storage/upload  — 이미지 업로드, URL 반환
GET  /api/storage/status  — R2 연결 상태 확인
"""

import logging

from fastapi import APIRouter, File, UploadFile, HTTPException, Query, Depends
from fastapi.responses import JSONResponse

from app.api.deps import get_current_user
from app.models.models import User
from app.services.r2_storage import upload_image, get_presigned_url, storage_status

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/storage", tags=["storage"])

ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "image/svg+xml",
}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


@router.post("/upload")
async def upload_image_api(
    file: UploadFile = File(..., description="업로드할 이미지 파일"),
    folder: str = Query(default="images", description="저장 폴더 (예: images, profiles, boards)"),
    current_user: User = Depends(get_current_user),
):
    """
    이미지 파일을 Cloudflare R2에 업로드하고 URL을 반환합니다.

    - **file**: 이미지 파일 (JPEG, PNG, GIF, WebP, SVG)
    - **folder**: 저장 경로 폴더 (기본: images)

    Returns:
        {
          "url": "https://assets.alphasystem.kr/images/abc123.jpg",
          "key": "images/abc123.jpg",
          "filename": "photo.jpg",
          "size": 12345,
          "content_type": "image/jpeg"
        }
    """
    # 1. 타입 검증
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"지원하지 않는 파일 형식: {file.content_type}. 허용: {', '.join(ALLOWED_CONTENT_TYPES)}",
        )

    # 2. 크기 제한
    data = await file.read()
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"파일 크기 초과 ({len(data) / 1024 / 1024:.1f}MB). 최대 10MB",
        )

    # 3. 업로드
    try:
        url = upload_image(
            file_data=data,
            filename=file.filename,
            folder=folder,
            content_type=file.content_type,
        )

        # key 역산 (URL 마지막 경로)
        from urllib.parse import urlparse
        parsed_path = urlparse(url).path
        key = parsed_path.lstrip("/")
        # R2_BUCKET prefix 제거
        import os
        bucket = os.getenv("R2_BUCKET", "")
        if key.startswith(bucket + "/"):
            key = key[len(bucket) + 1:]

        logger.info(f"[Storage] 업로드 완료: {key} ({len(data)} bytes)")

        return JSONResponse(
            status_code=200,
            content={
                "url": url,
                "key": key,
                "filename": file.filename,
                "size": len(data),
                "content_type": file.content_type,
            },
        )

    except Exception as e:
        logger.error(f"[Storage] 업로드 실패: {e}")
        raise HTTPException(status_code=500, detail=f"업로드 실패: {str(e)}")


@router.get("/status")
async def get_storage_status():
    """R2 스토리지 연결 상태 확인"""
    return storage_status()


@router.get("/presign")
async def get_presigned_url_api(
    key: str = Query(..., description="파일 키 (경로)"),
    expires_in: int = Query(default=3600, ge=60, le=86400, description="만료 시간(초)"),
    current_user: User = Depends(get_current_user),
):
    """비공개 파일의 임시 서명 URL 생성"""
    url = get_presigned_url(key, expires_in=expires_in)
    if not url:
        raise HTTPException(status_code=404, detail="URL 생성 실패")
    return {"url": url, "key": key, "expires_in": expires_in}
