import hashlib
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, RedirectResponse

from app.core.config import settings


router = APIRouter(tags=["Root"])

# ── 보안감사(2026-11-02) — APK 무결성 체크섬 ─────────────────────────────────
# ★왜 캐시하나★ APK 는 수십~백여MB 라 매 요청마다 전부 읽어 해시하면 비용이 크다.
# (경로, mtime, size) 가 바뀌지 않았으면 다시 읽지 않는다 — 새 버전을 올리면
# mtime/size 가 바뀌어 자동으로 다시 해시한다.
_apk_sha256_cache: dict[str, tuple[float, int, str]] = {}


def _apk_sha256(path: Path) -> str | None:
    """`APK_FILE_PATH` 파일의 SHA-256 16진 문자열. 못 읽으면 None(지어내지 않는다 — §178)."""
    try:
        stat = path.stat()
    except OSError:
        return None
    key = str(path)
    cached = _apk_sha256_cache.get(key)
    if cached and cached[0] == stat.st_mtime and cached[1] == stat.st_size:
        return cached[2]
    try:
        digest = hashlib.sha256()
        with path.open("rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                digest.update(chunk)
        hex_digest = digest.hexdigest()
    except OSError:
        return None
    _apk_sha256_cache[key] = (stat.st_mtime, stat.st_size, hex_digest)
    return hex_digest


@router.get("/download", include_in_schema=False)
async def download_apk():
    apk_file_path = settings.APK_FILE_PATH
    apk_download_url = settings.APK_DOWNLOAD_URL

    if apk_file_path:
        path = Path(apk_file_path)
        if path.is_file():
            filename = settings.APK_FILENAME or path.name
            return FileResponse(
                path=str(path),
                media_type="application/vnd.android.package-archive",
                filename=filename,
                headers={"Cache-Control": "no-store"},
            )

    if apk_download_url:
        return RedirectResponse(url=apk_download_url, status_code=307)

    raise HTTPException(
        status_code=404,
        detail=(
            "APK download is not configured. "
            "Set APK_FILE_PATH or APK_DOWNLOAD_URL environment variable."
        ),
    )


@router.get("/download/health", include_in_schema=False)
async def download_health():
    apk_file_path = settings.APK_FILE_PATH
    apk_download_url = settings.APK_DOWNLOAD_URL

    file_ready = False
    if apk_file_path:
        file_ready = Path(apk_file_path).is_file()

    return {
        "status": "ok",
        "file_configured": bool(apk_file_path),
        "file_ready": file_ready,
        "redirect_configured": bool(apk_download_url),
    }


# ── 배포된 APK 의 버전 알아내기 ────────────────────────────────────────────────
# ★왜 필요한가★ 이 APK 는 스토어를 거치지 않고 직배포된다(`/download`). 스토어
# 자동업데이트가 없고 OTA 도 꺼져 있어(`alpha-mobile/app.config.ts` — updates.enabled
# false), 고객 폰에 한번 깔린 앱은 **새 버전이 나온 줄을 알 방법이 없다.** 앱이
# 물어볼 자리를 만든다.
#
# ★버전을 지어내지 않는다(§178)★ 알 수 없으면 `null` 로 답하고, 앱은 아무 말도
# 하지 않는다. "최신입니다" 는 서버가 실제로 버전을 알 때만 할 수 있는 말이다.
_APK_VERSION_RE = re.compile(r"(\d+(?:\.\d+){1,3})")


def _version_from_apk_name(name: str | None) -> str | None:
    """`finqai-1.2.0.apk` 같은 이름에서만 버전을 읽는다.

    URL 이면 질의문자열·프래그먼트를 떼고 마지막 조각만 본다. **`.apk` 로 끝나지
    않으면 읽지 않는다** — 호스트명(`ap-northeast-2...`)이나 경로의 숫자를 버전으로
    오인하지 않기 위해서다.
    """
    if not name:
        return None
    base = name.replace("\\", "/").split("?", 1)[0].split("#", 1)[0].rsplit("/", 1)[-1]
    if not base.lower().endswith(".apk"):
        return None
    match = _APK_VERSION_RE.search(base)
    return match.group(1) if match else None


@router.get("/download/version", include_in_schema=False)
async def download_version():
    """직배포 APK 의 최신 버전 — 앱이 「새 버전 있음」을 띄우는 근거.

    `latest_version` 이 `null` 이면 **서버가 모른다**는 뜻이다(설정 안 됨).
    `available` 은 지금 실제로 `/download` 가 파일을 줄 수 있는지다.
    """
    apk_file_path = settings.APK_FILE_PATH
    apk_download_url = settings.APK_DOWNLOAD_URL

    file_ready = bool(apk_file_path) and Path(apk_file_path).is_file()
    available = file_ready or bool(apk_download_url)

    explicit = (settings.APK_LATEST_VERSION or "").strip()
    version: str | None = None
    source: str | None = None

    if explicit:
        version, source = explicit, "config"
    elif file_ready:
        version = _version_from_apk_name(settings.APK_FILENAME) or _version_from_apk_name(
            apk_file_path
        )
        source = "filename" if version else None
    elif apk_download_url:
        version = _version_from_apk_name(apk_download_url)
        source = "url" if version else None

    # ── 보안감사(2026-11-02) — 무결성 체크섬 ─────────────────────────────────
    # 파일을 직접 쥐고 있으면(=`file_ready`) 실제로 해시해서 내준다 — 수동 설정값보다
    # 우선한다(파일이 실제로 바뀌면 이 값도 자동으로 따라간다, 사람이 깜빡해도 틀린
    # 값을 내주지 않는다). 파일이 없고(redirect 전용) 수동 설정(`APK_SHA256`)이 있으면
    # 그것을 쓴다. 둘 다 없으면 `null` — 지어내지 않는다(§178).
    sha256 = _apk_sha256(Path(apk_file_path)) if file_ready and apk_file_path else None
    if not sha256:
        manual = (settings.APK_SHA256 or "").strip().lower()
        sha256 = manual or None

    return {
        "latest_version": version,
        "source": source,
        "available": available,
        "download_path": "/download" if available else None,
        "sha256": sha256,
    }
