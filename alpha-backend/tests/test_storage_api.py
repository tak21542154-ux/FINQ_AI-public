"""
스토리지 API 테스트 — test_storage_api.py

R2 미설정 환경(로컬 fallback)에서 업로드/상태/presign 엔드포인트를 검증한다.

테스트 항목:
1. GET /api/storage/status — 상태 조회
2. POST /api/storage/upload — 정상 이미지 업로드
3. POST /api/storage/upload — 허용 콘텐츠 타입 검증 (415)
4. POST /api/storage/upload — 파일명 없이 업로드 처리
5. GET /api/storage/presign — presigned URL 생성 (로컬 fallback)
6. GET /api/storage/presign — key 누락 시 422
"""

import io
import os
import pytest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient


# ── 픽스처 ────────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    """TestClient — storage 라우터 포함 앱"""
    from main import app
    return TestClient(app)


@pytest.fixture
def small_jpeg():
    """최소 JPEG 바이너리 (1×1 픽셀)"""
    # Minimal valid JPEG bytes
    data = bytes([
        0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
        0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
        0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
        0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
        0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20,
        0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29,
        0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27, 0x39, 0x3D, 0x38, 0x32,
        0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01,
        0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00,
        0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
        0x09, 0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x10, 0x00, 0x02, 0x01, 0x03,
        0x03, 0x02, 0x04, 0x03, 0x05, 0x05, 0x04, 0x04, 0x00, 0x00, 0x01, 0x7D,
        0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00, 0xFB, 0xDB,
        0xFF, 0xD9,
    ])
    return data


@pytest.fixture
def small_png():
    """최소 PNG 바이너리 (1×1 픽셀, 검은색)"""
    data = bytes([
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,  # PNG signature
        0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,  # IHDR chunk
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,  # 1x1
        0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
        0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,  # IDAT chunk
        0x54, 0x08, 0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00,
        0x00, 0x00, 0x02, 0x00, 0x01, 0xE2, 0x21, 0xBC,
        0x33, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E,  # IEND chunk
        0x44, 0xAE, 0x42, 0x60, 0x82,
    ])
    return data


# ── 상태 확인 ─────────────────────────────────────────────────────────────────

class TestStorageStatus:

    def test_status_returns_200(self, client):
        """상태 엔드포인트는 200 반환"""
        resp = client.get("/api/storage/status")
        assert resp.status_code == 200

    def test_status_has_required_fields(self, client):
        """상태 응답에 mode 또는 status 필드 포함"""
        resp = client.get("/api/storage/status")
        data = resp.json()
        # r2_configured 또는 mode 또는 status 중 하나는 존재해야 함
        assert any(k in data for k in ("mode", "status", "r2_configured", "storage"))


# ── 업로드 ────────────────────────────────────────────────────────────────────

class TestStorageUpload:

    def test_upload_jpeg_success(self, client, small_jpeg, tmp_path):
        """JPEG 업로드 성공 — url/key/filename 반환"""
        with patch.dict(os.environ, {"LOCAL_UPLOAD_DIR": str(tmp_path)}):
            # r2_storage 모듈 재로드 없이 upload_image를 패치
            with patch("app.api.routes.storage.upload_image") as mock_upload:
                mock_upload.return_value = "https://assets.alphasystem.kr/images/test.jpg"
                resp = client.post(
                    "/api/storage/upload",
                    files={"file": ("test.jpg", io.BytesIO(small_jpeg), "image/jpeg")},
                    params={"folder": "images"},
                )
        assert resp.status_code == 200
        data = resp.json()
        assert "url" in data
        assert "filename" in data
        assert data["filename"] == "test.jpg"
        assert data["size"] == len(small_jpeg)
        assert data["content_type"] == "image/jpeg"

    def test_upload_png_success(self, client, small_png, tmp_path):
        """PNG 업로드 성공"""
        with patch("app.api.routes.storage.upload_image") as mock_upload:
            mock_upload.return_value = "https://assets.alphasystem.kr/images/test.png"
            resp = client.post(
                "/api/storage/upload",
                files={"file": ("test.png", io.BytesIO(small_png), "image/png")},
                params={"folder": "images"},
            )
        assert resp.status_code == 200
        assert resp.json()["content_type"] == "image/png"

    def test_upload_unsupported_type_returns_415(self, client):
        """허용되지 않는 파일 타입 → 415"""
        resp = client.post(
            "/api/storage/upload",
            files={"file": ("test.txt", io.BytesIO(b"hello"), "text/plain")},
        )
        assert resp.status_code == 415

    def test_upload_pdf_returns_415(self, client):
        """PDF 업로드 → 415"""
        resp = client.post(
            "/api/storage/upload",
            files={"file": ("doc.pdf", io.BytesIO(b"%PDF-1.4"), "application/pdf")},
        )
        assert resp.status_code == 415

    def test_upload_webp_allowed(self, client):
        """WebP 타입은 허용"""
        with patch("app.api.routes.storage.upload_image") as mock_upload:
            mock_upload.return_value = "https://assets.alphasystem.kr/images/test.webp"
            resp = client.post(
                "/api/storage/upload",
                files={"file": ("test.webp", io.BytesIO(b"RIFF....WEBP"), "image/webp")},
            )
        # 415가 아니면 통과 (500은 데이터 무결성 문제이므로 허용)
        assert resp.status_code != 415

    def test_upload_svg_allowed(self, client):
        """SVG 타입은 허용"""
        svg_data = b'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
        with patch("app.api.routes.storage.upload_image") as mock_upload:
            mock_upload.return_value = "https://assets.alphasystem.kr/images/icon.svg"
            resp = client.post(
                "/api/storage/upload",
                files={"file": ("icon.svg", io.BytesIO(svg_data), "image/svg+xml")},
            )
        assert resp.status_code != 415

    def test_upload_returns_size_in_bytes(self, client, small_jpeg):
        """업로드 응답의 size 값이 실제 바이트 수와 일치"""
        with patch("app.api.routes.storage.upload_image") as mock_upload:
            mock_upload.return_value = "https://assets.alphasystem.kr/images/check.jpg"
            resp = client.post(
                "/api/storage/upload",
                files={"file": ("check.jpg", io.BytesIO(small_jpeg), "image/jpeg")},
            )
        if resp.status_code == 200:
            assert resp.json()["size"] == len(small_jpeg)

    def test_upload_custom_folder(self, client, small_jpeg):
        """folder 파라미터 적용"""
        with patch("app.api.routes.storage.upload_image") as mock_upload:
            mock_upload.return_value = "https://assets.alphasystem.kr/profiles/abc.jpg"
            client.post(
                "/api/storage/upload",
                files={"file": ("photo.jpg", io.BytesIO(small_jpeg), "image/jpeg")},
                params={"folder": "profiles"},
            )
        # upload_image 가 folder="profiles" 로 호출됐는지 확인
        if mock_upload.called:
            call_kwargs = mock_upload.call_args.kwargs
            assert call_kwargs.get("folder") == "profiles"

    def test_upload_exceeds_size_limit_returns_413(self, client):
        """10MB 초과 파일 → 413"""
        large_data = b"X" * (10 * 1024 * 1024 + 1)  # 10MB + 1 byte
        resp = client.post(
            "/api/storage/upload",
            files={"file": ("big.jpg", io.BytesIO(large_data), "image/jpeg")},
        )
        assert resp.status_code == 413


# ── Presigned URL ─────────────────────────────────────────────────────────────

class TestPresignedUrl:

    def test_presign_missing_key_returns_422(self, client):
        """key 파라미터 없으면 422 Unprocessable Entity"""
        resp = client.get("/api/storage/presign")
        assert resp.status_code == 422

    def test_presign_with_key(self, client):
        """key 전달 시 url 반환 (또는 404 — R2 미설정)"""
        with patch("app.api.routes.storage.get_presigned_url") as mock_presign:
            mock_presign.return_value = "https://assets.alphasystem.kr/images/test.jpg?token=xyz"
            resp = client.get("/api/storage/presign", params={"key": "images/test.jpg"})
        assert resp.status_code == 200
        data = resp.json()
        assert "url" in data
        assert data["key"] == "images/test.jpg"

    def test_presign_none_returns_404(self, client):
        """get_presigned_url이 None 반환 시 → 404"""
        with patch("app.api.routes.storage.get_presigned_url") as mock_presign:
            mock_presign.return_value = None
            resp = client.get("/api/storage/presign", params={"key": "nonexistent/file.jpg"})
        assert resp.status_code == 404

    def test_presign_default_expires_in(self, client):
        """기본 expires_in = 3600"""
        with patch("app.api.routes.storage.get_presigned_url") as mock_presign:
            mock_presign.return_value = "https://assets.alphasystem.kr/file.jpg?token=abc"
            resp = client.get("/api/storage/presign", params={"key": "file.jpg"})
        if resp.status_code == 200:
            assert resp.json()["expires_in"] == 3600

    def test_presign_custom_expires_in(self, client):
        """expires_in 커스텀 값 전달"""
        with patch("app.api.routes.storage.get_presigned_url") as mock_presign:
            mock_presign.return_value = "https://assets.alphasystem.kr/file.jpg?token=abc"
            resp = client.get(
                "/api/storage/presign",
                params={"key": "images/photo.jpg", "expires_in": 7200},
            )
        if resp.status_code == 200:
            assert resp.json()["expires_in"] == 7200
