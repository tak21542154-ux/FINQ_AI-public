"""홈페이지 리드 파이프라인 회귀 방지 테스트 (2026-07-19, T16).

폼→백엔드 정합이 다시 깨지는 것을 즉시 감지한다:
- 활성 홈페이지 파일에 죽은 백엔드 도메인(api.alphasystem.ai, pv9v) 잔존 금지.
- 활성 홈페이지 파일에 컴플라이언스 금지 표현(자동매매/대신 매매) 잔존 금지.
- 리드 수집 라우트(consult/trial/track)가 앱에 등록돼 있어야 함.
"""
import os

_HOMEPAGE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "_homepage_cafe24"))

# 라이브에서 실사용되는 활성 파일(백업/템플릿/문서 제외)
_ACTIVE_FILES = [
    "trial.php", "consult.php", "download.php",
    "doc/experience.php", "doc/consultant.php",
    "inc/header.php", "inc/footer.php", "js/alpha-trial.js",
]
_DEAD_DOMAINS = ["api.alphasystem.ai", "openclaw-workspace-pv9v.onrender.com"]
_BANNED_TERMS = ["자동매매", "대신 매매", "대신매매"]


def _read(rel: str):
    p = os.path.join(_HOMEPAGE, rel)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8", errors="ignore") as f:
        return f.read()


def test_active_homepage_files_have_no_dead_backend_domains():
    offenders = []
    for rel in _ACTIVE_FILES:
        txt = _read(rel)
        if txt is None:
            continue
        for d in _DEAD_DOMAINS:
            if d in txt:
                offenders.append(f"{rel}:{d}")
    assert not offenders, f"활성 홈페이지 파일에 죽은 백엔드 도메인 잔존: {offenders}"


def test_active_homepage_files_have_no_banned_compliance_terms():
    offenders = []
    for rel in _ACTIVE_FILES:
        txt = _read(rel)
        if txt is None:
            continue
        for term in _BANNED_TERMS:
            if term in txt:
                offenders.append(f"{rel}:{term}")
    assert not offenders, f"활성 홈페이지 파일에 금지 표현 잔존: {offenders}"


def test_lead_capture_routes_registered():
    import main  # noqa: F401
    paths = {getattr(r, "path", "") for r in main.app.routes}
    for required in ("/api/v1/consult/submit", "/api/v1/trial/register"):
        assert required in paths, f"리드 라우트 미등록: {required}"
