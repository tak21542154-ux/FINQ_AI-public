"""gzip 응답 압축 (Q-191) — 백엔드·nginx 둘 다 압축이 없어 일봉 응답이 무압축(172KB)으로
나가던 문제. `main.py` 에 `SelectiveGZipMiddleware`(`app/middleware/compression.py`)를
가장 바깥쪽 미들웨어로 추가했다.

지키려는 것:
  1. 임계값(1024바이트) 이상 JSON 응답은 `Accept-Encoding: gzip` 요청 시 압축된다
     (일봉 응답으로 직접 확인).
  2. 임계값 미만 응답은 압축하지 않는다(표준 `GZipMiddleware` 동작 보존).
  3. `/download`(APK 바이너리, 이미 압축된 파일)는 압축 대상에서 제외된다.
  4. WebSocket 핸드셰이크는 영향받지 않는다(GZipMiddleware 는 scope["type"]=="http" 에만 동작).
  5. StreamingResponse(CSV 내보내기)가 gzip 을 거쳐도 내용이 깨지지 않는다.
"""
import gzip as gzip_lib

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from app.middleware.compression import SelectiveGZipMiddleware


# ── SelectiveGZipMiddleware 단위 테스트 (격리된 앱) ──────────────────────────────

def _make_isolated_app():
    app = FastAPI()

    @app.get("/big")
    def big():
        return JSONResponse({"x": "a" * 2000})

    @app.get("/small")
    def small():
        return JSONResponse({"x": "a"})

    @app.get("/download")
    def download():
        return JSONResponse({"x": "a" * 2000})

    app.add_middleware(SelectiveGZipMiddleware, minimum_size=1024)
    return app


class TestSelectiveGZipMiddleware:
    def setup_method(self):
        self.client = TestClient(_make_isolated_app())

    def test_large_response_is_compressed(self):
        r = self.client.get("/big", headers={"Accept-Encoding": "gzip"})
        assert r.status_code == 200
        assert r.headers.get("content-encoding") == "gzip"
        assert r.json()["x"] == "a" * 2000

    def test_small_response_is_not_compressed(self):
        r = self.client.get("/small", headers={"Accept-Encoding": "gzip"})
        assert r.status_code == 200
        assert r.headers.get("content-encoding") is None

    def test_download_path_excluded_even_when_large(self):
        """`/download` 는 크기와 무관하게 재압축하지 않는다(이미 압축된 바이너리 자리)."""
        r = self.client.get("/download", headers={"Accept-Encoding": "gzip"})
        assert r.status_code == 200
        assert r.headers.get("content-encoding") is None
        assert r.json()["x"] == "a" * 2000

    def test_no_accept_encoding_no_compression(self):
        # TestClient(httpx) 는 기본으로 Accept-Encoding: gzip 을 자동으로 붙이므로
        # "미지원 클라이언트" 를 흉내 내려면 명시적으로 identity 를 요청해야 한다.
        r = self.client.get("/big", headers={"Accept-Encoding": "identity"})
        assert r.headers.get("content-encoding") is None


# ── main.app 배선 통합 테스트 ────────────────────────────────────────────────────

def _fake_candle_rows(n: int):
    return [
        {"date": f"2026-01-{(i % 28) + 1:02d}", "open": 100.0 + i, "high": 101.0 + i,
         "low": 99.0 + i, "close": 100.5 + i, "volume": 1000.0 + i}
        for i in range(n)
    ]


class TestMainAppGzipWiring:
    def test_daily_candles_response_is_gzip_compressed(self, monkeypatch):
        from main import app
        from app.api.routes import public_candles as pc

        pc._cache.clear()
        monkeypatch.setattr(
            pc, "_fetch", lambda code, days, market="kr_stock": _fake_candle_rows(300)
        )
        client = TestClient(app)
        r = client.get(
            "/api/public/daily-candles",
            params={"code": "005930", "days": 300},
            headers={"Accept-Encoding": "gzip"},
        )
        pc._cache.clear()
        assert r.status_code == 200
        assert r.headers.get("content-encoding") == "gzip"
        body = r.json()
        assert body["count"] == 300 and len(body["candles"]) == 300

    def test_download_apk_not_recompressed(self, tmp_path, monkeypatch):
        from main import app
        from app.core.config import settings

        apk_bytes = gzip_lib.compress(b"fake apk contents" * 200)  # 이미 압축된 모양새
        apk_path = tmp_path / "finqai-1.0.0.apk"
        apk_path.write_bytes(apk_bytes)

        monkeypatch.setattr(settings, "APK_FILE_PATH", str(apk_path))
        monkeypatch.setattr(settings, "APK_FILENAME", apk_path.name)
        monkeypatch.setattr(settings, "APK_DOWNLOAD_URL", None)

        client = TestClient(app)
        r = client.get("/download", headers={"Accept-Encoding": "gzip"})
        assert r.status_code == 200
        assert r.headers.get("content-encoding") is None
        assert r.content == apk_bytes

    def test_websocket_handshake_unaffected(self):
        from main import app

        client = TestClient(app)
        with client.websocket_connect("/ws/realtime") as ws:
            data = ws.receive_json()
            assert data["type"] == "connected"

    def test_admin_csv_export_streaming_response_not_broken(self):
        from main import app

        client = TestClient(app)
        r = client.get(
            "/api/admin/export/users.csv", headers={"Accept-Encoding": "gzip"}
        )
        assert r.status_code == 200
        text = r.content.decode("utf-8-sig")
        assert "\r\n" in text or "\n" in text  # CSV 헤더 행이 깨지지 않고 읽힌다
