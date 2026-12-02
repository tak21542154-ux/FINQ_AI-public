"""`GET /download/version` — 직배포 APK 의 최신 버전 고지.

★왜 이 테스트가 있나★ 이 엔드포인트가 하는 유일한 약속은 **모르면 모른다고
답한다**는 것이다(§178). 버전을 지어내면 앱이 고객에게 "새 버전 있음" 을 잘못
띄우고, 반대로 못 읽으면 직배포 APK 고객은 영영 옛 버전에 남는다.
"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes.download import _version_from_apk_name, router
from app.core.config import settings


@pytest.fixture()
def client():
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset_apk_settings():
    """설정은 전역이라 테스트마다 되돌린다."""
    keep = (
        settings.APK_FILE_PATH,
        settings.APK_DOWNLOAD_URL,
        settings.APK_FILENAME,
        settings.APK_LATEST_VERSION,
        settings.APK_SHA256,
    )
    settings.APK_FILE_PATH = None
    settings.APK_DOWNLOAD_URL = None
    settings.APK_FILENAME = "alphasystem.apk"
    settings.APK_LATEST_VERSION = None
    settings.APK_SHA256 = None
    yield
    (
        settings.APK_FILE_PATH,
        settings.APK_DOWNLOAD_URL,
        settings.APK_FILENAME,
        settings.APK_LATEST_VERSION,
        settings.APK_SHA256,
    ) = keep


class TestVersionFromApkName:
    def test_reads_version_from_apk_filename(self):
        assert _version_from_apk_name("finqai-1.2.0.apk") == "1.2.0"

    def test_reads_version_from_url_basename(self):
        assert (
            _version_from_apk_name("https://cdn.example.com/rel/finqai-2.10.3.apk?t=1")
            == "2.10.3"
        )

    def test_ignores_digits_outside_the_apk_filename(self):
        """호스트·경로의 숫자를 버전으로 오인하면 안 된다."""
        assert _version_from_apk_name("https://s3.ap-northeast-2.example.com/app.apk") is None

    def test_ignores_non_apk_names(self):
        assert _version_from_apk_name("release-1.2.0.zip") is None

    def test_default_filename_has_no_version(self):
        assert _version_from_apk_name("alphasystem.apk") is None

    def test_none_input(self):
        assert _version_from_apk_name(None) is None


class TestDownloadVersionRoute:
    def test_unconfigured_says_unknown_and_unavailable(self, client):
        """아무것도 설정 안 됐으면 **모른다**고 답한다 — 지어내지 않는다."""
        body = client.get("/download/version").json()
        assert body == {
            "latest_version": None,
            "source": None,
            "available": False,
            "download_path": None,
            "sha256": None,
        }

    def test_explicit_config_wins(self, client):
        settings.APK_LATEST_VERSION = " 1.4.2 "
        settings.APK_DOWNLOAD_URL = "https://cdn.example.com/finqai-1.0.0.apk"
        body = client.get("/download/version").json()
        assert body["latest_version"] == "1.4.2"
        assert body["source"] == "config"
        assert body["available"] is True
        assert body["download_path"] == "/download"

    def test_reads_version_from_redirect_url(self, client):
        settings.APK_DOWNLOAD_URL = "https://cdn.example.com/finqai-3.1.apk"
        body = client.get("/download/version").json()
        assert body["latest_version"] == "3.1"
        assert body["source"] == "url"
        assert body["available"] is True

    def test_reads_version_from_served_file(self, client, tmp_path):
        apk = tmp_path / "finqai-9.9.9.apk"
        apk.write_bytes(b"apk")
        settings.APK_FILE_PATH = str(apk)
        settings.APK_FILENAME = "finqai-9.9.9.apk"
        body = client.get("/download/version").json()
        assert body["latest_version"] == "9.9.9"
        assert body["source"] == "filename"
        assert body["available"] is True

    def test_missing_file_is_not_available(self, client, tmp_path):
        settings.APK_FILE_PATH = str(tmp_path / "nope-1.0.0.apk")
        body = client.get("/download/version").json()
        assert body["available"] is False
        assert body["latest_version"] is None


class TestDownloadVersionChecksum:
    """보안감사(2026-11-02) — APK 무결성 체크섬. §178: 모르면 null, 지어내지 않는다."""

    def test_served_file_is_hashed(self, client, tmp_path):
        import hashlib

        apk = tmp_path / "finqai-1.0.0.apk"
        content = b"fake apk bytes for checksum test"
        apk.write_bytes(content)
        settings.APK_FILE_PATH = str(apk)
        body = client.get("/download/version").json()
        assert body["sha256"] == hashlib.sha256(content).hexdigest()

    def test_hash_follows_file_change(self, client, tmp_path):
        """같은 경로라도 파일이 바뀌면(mtime/size) 캐시가 아니라 새로 해시한다."""
        import hashlib

        apk = tmp_path / "finqai-1.0.0.apk"
        apk.write_bytes(b"version A")
        settings.APK_FILE_PATH = str(apk)
        first = client.get("/download/version").json()["sha256"]
        assert first == hashlib.sha256(b"version A").hexdigest()

        apk.write_bytes(b"version B - much longer content than A")
        second = client.get("/download/version").json()["sha256"]
        assert second == hashlib.sha256(b"version B - much longer content than A").hexdigest()
        assert second != first

    def test_manual_sha256_used_when_redirect_only(self, client):
        """파일을 안 쥐고 있으면(redirect 전용) 서버가 해시할 수 없다 — 수동값을 쓴다."""
        settings.APK_DOWNLOAD_URL = "https://cdn.example.com/finqai-1.0.0.apk"
        settings.APK_SHA256 = "ABCDEF0123456789"  # 대문자 — 소문자로 정규화돼야 한다
        body = client.get("/download/version").json()
        assert body["sha256"] == "abcdef0123456789"

    def test_file_hash_wins_over_manual_value(self, client, tmp_path):
        """실제 파일을 쥐고 있으면 그 해시가 우선한다 — 사람이 수동값을 깜빡 안 지워도 틀린 값을 안 낸다."""
        import hashlib

        apk = tmp_path / "finqai-1.0.0.apk"
        apk.write_bytes(b"real file")
        settings.APK_FILE_PATH = str(apk)
        settings.APK_SHA256 = "stale-manual-value"
        body = client.get("/download/version").json()
        assert body["sha256"] == hashlib.sha256(b"real file").hexdigest()

    def test_nothing_configured_is_null_not_invented(self, client):
        body = client.get("/download/version").json()
        assert body["sha256"] is None
