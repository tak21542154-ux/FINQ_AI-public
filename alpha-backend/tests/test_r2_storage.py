"""
r2_storage.py 단위 테스트

coverage:
- 로컬 fallback 모드 (R2 미설정)
  - upload_file (bytes / file object)
  - upload_image (UUID 기반 파일명 + 확장자 추출)
  - download_file (존재 / 미존재)
  - delete_file (존재 / 미존재)
  - get_public_url
  - get_presigned_url (fallback → /uploads/<key>)
  - storage_status
- R2 설정 시 (boto3 Mock)
  - upload_file → S3 put_object 호출
  - upload_file → S3 오류 시 로컬 fallback
  - download_file → S3 get_object 호출
  - download_file → S3 오류 시 로컬 fallback
  - delete_file → S3 delete_object 호출
  - get_public_url (R2_PUBLIC_URL 설정 / 미설정)
  - get_presigned_url (성공 / 실패)
  - storage_status (연결 성공 / 실패)
"""
import io
import importlib
import os
import sys
from pathlib import Path
from typing import Optional
from unittest.mock import MagicMock, patch

import pytest


# ─── 모듈 재로드 픽스처 ──────────────────────────────────────────────────────

def _reload_r2(monkeypatch, env_overrides: dict):
    """환경변수를 설정한 뒤 r2_storage 모듈을 새로 임포트한다."""
    # 기본 R2 환경변수 초기화
    for key in ("R2_ACCESS_KEY", "R2_SECRET_KEY", "R2_BUCKET", "R2_ENDPOINT", "R2_PUBLIC_URL"):
        monkeypatch.delenv(key, raising=False)

    for k, v in env_overrides.items():
        monkeypatch.setenv(k, v)

    # 모듈 캐시에서 제거 후 재로드
    if "app.services.r2_storage" in sys.modules:
        del sys.modules["app.services.r2_storage"]

    import app.services.r2_storage as mod
    return mod


# ═══════════════════════════════════════════════════════════════════════════════
# 로컬 Fallback 모드 (R2 미설정)
# ═══════════════════════════════════════════════════════════════════════════════

class TestLocalFallback:
    """R2 환경변수 없을 때 — 로컬 파일시스템으로 동작"""

    def test_upload_bytes_creates_file(self, monkeypatch, tmp_path):
        monkeypatch.setenv("LOCAL_UPLOAD_DIR", str(tmp_path))
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})

        url = mod.upload_file(b"hello local", "test/sample.txt")
        assert url == "/uploads/test/sample.txt"
        assert (tmp_path / "test" / "sample.txt").read_bytes() == b"hello local"

    def test_upload_file_object(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        fobj = io.BytesIO(b"file object data")
        url = mod.upload_file(fobj, "sub/file.bin")
        assert url == "/uploads/sub/file.bin"

    def test_download_existing_file(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        target = tmp_path / "dl" / "data.bin"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"data content")

        result = mod.download_file("dl/data.bin")
        assert result == b"data content"

    def test_download_missing_file_returns_none(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        result = mod.download_file("no/such/file.txt")
        assert result is None

    def test_delete_existing_file(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        target = tmp_path / "del.txt"
        target.write_bytes(b"bye")

        assert mod.delete_file("del.txt") is True
        assert not target.exists()

    def test_delete_missing_file_returns_false(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        assert mod.delete_file("ghost.txt") is False

    def test_get_public_url_no_config(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.get_public_url("images/photo.jpg")
        assert url == "/uploads/images/photo.jpg"

    def test_presigned_url_fallback(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.get_presigned_url("docs/report.pdf")
        assert url == "/uploads/docs/report.pdf"

    def test_storage_status_local(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        status = mod.storage_status()
        assert status["provider"] == "local"
        assert status["r2_configured"] is False
        assert status["status"] == "active"


# ═══════════════════════════════════════════════════════════════════════════════
# upload_image — UUID 파일명 자동 생성
# ═══════════════════════════════════════════════════════════════════════════════

class TestUploadImage:

    def test_upload_image_with_filename(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.upload_image(b"\xff\xd8\xff", filename="photo.jpg", folder="img")
        # /uploads/img/<uuid>.jpg 형식
        assert url.startswith("/uploads/img/")
        assert url.endswith(".jpg")

    def test_upload_image_without_filename_defaults_jpg(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.upload_image(b"data", filename=None)
        assert url.endswith(".jpg")

    def test_upload_image_png_extension(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.upload_image(b"pngdata", filename="icon.PNG")
        assert url.endswith(".png")

    def test_upload_image_unique_keys(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {"LOCAL_UPLOAD_DIR": str(tmp_path)})
        url1 = mod.upload_image(b"a", filename="x.jpg")
        url2 = mod.upload_image(b"b", filename="x.jpg")
        assert url1 != url2


# ═══════════════════════════════════════════════════════════════════════════════
# R2 설정 시 — boto3 Mock
# ═══════════════════════════════════════════════════════════════════════════════

R2_ENV = {
    "R2_ACCESS_KEY": "test-access-key",
    "R2_SECRET_KEY": "test-secret-key",
    "R2_BUCKET": "test-bucket",
    "R2_ENDPOINT": "https://test.r2.cloudflarestorage.com",
}


class TestR2Mode:

    def _mock_s3(self):
        mock = MagicMock()
        mock.put_object.return_value = {}
        mock.get_object.return_value = {"Body": io.BytesIO(b"r2 data")}
        mock.delete_object.return_value = {}
        mock.generate_presigned_url.return_value = "https://presigned.example.com/key"
        return mock

    def test_upload_calls_put_object(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        with patch.object(mod, "_get_s3_client", return_value=s3):
            url = mod.upload_file(b"r2 content", "uploads/file.txt")
        s3.put_object.assert_called_once()
        call_kwargs = s3.put_object.call_args[1]
        assert call_kwargs["Key"] == "uploads/file.txt"
        assert call_kwargs["Body"] == b"r2 content"

    def test_upload_r2_error_falls_back_to_local(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        s3.put_object.side_effect = Exception("network error")
        with patch.object(mod, "_get_s3_client", return_value=s3):
            url = mod.upload_file(b"fallback data", "fb/file.txt")
        # 로컬 fallback → /uploads 경로
        assert url == "/uploads/fb/file.txt"

    def test_download_calls_get_object(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        with patch.object(mod, "_get_s3_client", return_value=s3):
            data = mod.download_file("r2/key.bin")
        assert data == b"r2 data"
        s3.get_object.assert_called_once_with(Bucket="test-bucket", Key="r2/key.bin")

    def test_download_r2_error_falls_back_to_local(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        # 로컬에 파일 준비
        local_file = tmp_path / "local.bin"
        local_file.write_bytes(b"local fallback")
        s3 = self._mock_s3()
        s3.get_object.side_effect = Exception("S3 error")
        with patch.object(mod, "_get_s3_client", return_value=s3):
            data = mod.download_file("local.bin")
        assert data == b"local fallback"

    def test_delete_calls_delete_object(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        with patch.object(mod, "_get_s3_client", return_value=s3):
            result = mod.delete_file("r2/remove.bin")
        assert result is True
        s3.delete_object.assert_called_once_with(Bucket="test-bucket", Key="r2/remove.bin")

    def test_get_public_url_with_cdn(self, monkeypatch, tmp_path):
        env = {**R2_ENV, "R2_PUBLIC_URL": "https://cdn.alphasystem.kr", "LOCAL_UPLOAD_DIR": str(tmp_path)}
        mod = _reload_r2(monkeypatch, env)
        url = mod.get_public_url("images/photo.jpg")
        assert url == "https://cdn.alphasystem.kr/images/photo.jpg"

    def test_get_public_url_without_cdn(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        url = mod.get_public_url("images/photo.jpg")
        assert "test-bucket" in url
        assert "images/photo.jpg" in url

    def test_presigned_url_success(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        with patch.object(mod, "_get_s3_client", return_value=s3):
            url = mod.get_presigned_url("private/report.pdf", expires_in=600)
        assert url == "https://presigned.example.com/key"
        s3.generate_presigned_url.assert_called_once_with(
            "get_object",
            Params={"Bucket": "test-bucket", "Key": "private/report.pdf"},
            ExpiresIn=600,
        )

    def test_presigned_url_error_returns_none(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        s3.generate_presigned_url.side_effect = Exception("auth error")
        with patch.object(mod, "_get_s3_client", return_value=s3):
            result = mod.get_presigned_url("key.pdf")
        assert result is None

    def test_storage_status_connected(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        with patch.object(mod, "_get_s3_client", return_value=s3):
            status = mod.storage_status()
        assert status["provider"] == "cloudflare_r2"
        assert status["status"] == "connected"
        assert status["r2_configured"] is True

    def test_storage_status_error(self, monkeypatch, tmp_path):
        mod = _reload_r2(monkeypatch, {**R2_ENV, "LOCAL_UPLOAD_DIR": str(tmp_path)})
        s3 = self._mock_s3()
        s3.head_bucket.side_effect = Exception("bucket not found")
        with patch.object(mod, "_get_s3_client", return_value=s3):
            status = mod.storage_status()
        assert status["status"] == "error"
        assert "error" in status
