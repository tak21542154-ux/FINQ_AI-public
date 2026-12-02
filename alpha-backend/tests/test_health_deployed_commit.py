"""운영이 «어느 코드» 로 도는지 `/health` 가 말하는지 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
`/health` 의 `commit` 칸은 `RENDER_GIT_COMMIT` 하나만 읽고 있었다. 운영은 Render 를
떠나 AWS Lightsail 로 옮겼으므로 그 환경변수는 **존재하지 않는다** — 이전 이후로
이 칸은 줄곧 `""` 였다(2026-09-17 운영 실측: `{"commit": ""}`).

무해해 보이지만 아니다:
  · SSH 없이는 **운영이 어느 코드에 서 있는지 알 방법이 없다.**
  · 빈 값 하나로는 「기록이 없다」와 「읽지 못했다」를 구별할 수 없다(§178).

배포 표식(`.deployed-rev`)은 **이미 서버에 있다** — `deploy-backend.ps1` 이 쓰고
`deploy-drift.ps1` 이 SSH 로 읽는다. 그 값을 `/health` 도 읽게 했다.

★여기서 가장 중요한 시험은 «짝 맞춤» 이다★ 쓰는 쪽(배포 스크립트)과 읽는 쪽
(`main.py`)이 어긋나면, 이 칸은 **아무 소리 없이 다시 `unknown`** 으로 돌아간다.
그게 바로 Render 시절에 일어난 일이다.
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

import main

REPO = Path(__file__).resolve().parents[2]
DEPLOY_PS1 = REPO / ".ai-team" / "deploy-backend.ps1"
DRIFT_PS1 = REPO / ".ai-team" / "deploy-drift.ps1"


@pytest.fixture
def marker(tmp_path, monkeypatch):
    """표식 파일 자리를 임시 폴더로 옮긴다 — 실제 배포 파일을 안 건드리려고."""
    f = tmp_path / ".deployed-rev"
    monkeypatch.setattr(main, "_DEPLOYED_REV_FILE", f)
    for var in ("APP_GIT_COMMIT", "RENDER_GIT_COMMIT"):
        monkeypatch.delenv(var, raising=False)
    return f


# ── 표식을 읽는가 ───────────────────────────────────────────────────────────
def test_배포_표식이_있으면_그_커밋을_말한다(marker):
    marker.write_text("e937bf257abc1234\n2026-09-17 05:40:00\n", encoding="utf-8")
    assert main._deployed_commit() == ("e937bf25", "deploy-marker")


def test_둘째_줄_배포시각이_섞이지_않는다(marker):
    """표식은 두 줄이다 — 커밋과 시각. 통째로 읽으면 시각이 커밋으로 새어 나온다."""
    marker.write_text("abcdef1234567890\n2026-09-17 05:40:00\n", encoding="utf-8")
    commit, _ = main._deployed_commit()
    assert commit == "abcdef12"
    assert "2026" not in commit


def test_여덟자리로_자른다(marker):
    marker.write_text("0123456789abcdef0123456789abcdef01234567\n", encoding="utf-8")
    assert main._deployed_commit()[0] == "01234567"


# ── ★모르면 «모른다»고 말한다(§178)★ ───────────────────────────────────────
def test_표식이_없으면_왜_비었는지_말한다(marker):
    assert not marker.exists()
    assert main._deployed_commit() == ("", "unknown")


def test_표식이_비어_있어도_터지지_않는다(marker):
    marker.write_text("", encoding="utf-8")
    assert main._deployed_commit() == ("", "unknown")


def test_표식이_공백뿐이어도_모른다고_한다(marker):
    marker.write_text("   \n\n", encoding="utf-8")
    assert main._deployed_commit() == ("", "unknown")


def test_읽다_터져도_health_를_죽이지_않는다(marker, monkeypatch):
    """표식이 폴더거나 권한이 없을 수 있다 — 그때 500 을 내면 헬스체크가 죽는다."""
    marker.mkdir()
    assert main._deployed_commit() == ("", "unknown")


# ── 환경변수 경로(하위호환) ─────────────────────────────────────────────────
def test_환경변수가_표식보다_우선한다(marker, monkeypatch):
    marker.write_text("aaaaaaaa11111111\n", encoding="utf-8")
    monkeypatch.setenv("APP_GIT_COMMIT", "bbbbbbbb22222222")
    assert main._deployed_commit() == ("bbbbbbbb", "env")


def test_Render_변수도_여전히_읽는다(marker, monkeypatch):
    """★옛 경로를 끊지 않는다★ 어딘가 아직 Render 로 도는 판이 있을 수 있다."""
    monkeypatch.setenv("RENDER_GIT_COMMIT", "cccccccc33333333")
    assert main._deployed_commit() == ("cccccccc", "env")


# ── 응답 모양 ───────────────────────────────────────────────────────────────
def test_health_응답에_출처가_함께_온다():
    from fastapi.testclient import TestClient

    with TestClient(main.app) as c:
        body = c.get("/health").json()
    assert "commit" in body and "commit_source" in body
    assert body["commit_source"] in {"env", "deploy-marker", "unknown"}
    # 출처가 unknown 이면 커밋은 반드시 비어 있어야 한다 — 그 반대도 마찬가지다.
    assert (body["commit"] == "") == (body["commit_source"] == "unknown")


# ── ★짝 맞춤★ 쓰는 쪽과 읽는 쪽이 어긋나면 조용히 unknown 이 된다 ───────────
def test_배포_스크립트가_같은_이름의_표식을_쓴다():
    assert DEPLOY_PS1.exists(), DEPLOY_PS1
    src = DEPLOY_PS1.read_text(encoding="utf-8", errors="replace")
    assert main._DEPLOYED_REV_FILE.name == ".deployed-rev"
    assert f"$AppDir/{main._DEPLOYED_REV_FILE.name}" in src, (
        "배포 스크립트가 다른 이름으로 표식을 쓴다 — /health 는 영영 unknown 이 된다"
    )


def test_배포_스크립트와_밀림_검사가_같은_폴더를_본다():
    """둘이 갈리면 밀림 검사가 남의 파일을 읽는다."""
    def app_dir(p: Path) -> str:
        m = re.search(r"\$AppDir\s*=\s*'([^']+)'", p.read_text(encoding="utf-8", errors="replace"))
        assert m, f"{p} 에서 $AppDir 을 못 찾았다"
        return m.group(1)

    assert app_dir(DEPLOY_PS1) == app_dir(DRIFT_PS1)


def test_표식은_main_py_와_같은_폴더에서_찾는다():
    """서버의 `$AppDir` 이 앱 루트이고 `main.py` 가 그 안에 있다는 전제를 못질한다.

    한쪽이 옮겨 가면(예: 앱을 하위 폴더로) 이 단언이 먼저 깨진다.
    """
    assert main._DEPLOYED_REV_FILE.parent == Path(main.__file__).resolve().parent
    app_dir = re.search(
        r"\$AppDir\s*=\s*'([^']+)'", DEPLOY_PS1.read_text(encoding="utf-8", errors="replace")
    ).group(1)
    assert app_dir.rstrip("/").endswith("alpha-backend"), app_dir
