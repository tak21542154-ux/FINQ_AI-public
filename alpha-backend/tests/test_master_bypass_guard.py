"""MASTER_USERNAMES 화이트리스트가 "비어 있으면 아무도 못 우회"하는지 못질한다.

── codex 작업지시서(HANDOFF/CLAUDE_PRODUCTION_HARDENING.md, 2026-10-07) ──────
P0-2: "`MASTER_USERNAMES`가 비어 있을 때 일반 사용자가 우회할 수 없음을
회귀 테스트로 고정한다."

★측정★ 소스(`instance_manager.py:656`)는 이미
``{u.strip().lower() for u in os.environ.get(...).split(",") if u.strip()}``
로 짜여 있어, 빈 문자열이 빈 username과 매칭되는 사고는 설계상 막혀 있다
(``"".split(",")`` → ``['']`` 이지만 ``if u.strip()`` 가 그 빈 조각을 버린다).
즉 **이미 안전하게 짜여 있었다** — 다만 그걸 고정하는 회귀 시험이 없었다.
이 파일은 새 코드를 추가하지 않고 그 사실을 시험으로 못 박는다.
"""
from __future__ import annotations

import os

import pytest


def _reload_instance_manager(monkeypatch, env_value: str | None):
    """MASTER_USERNAMES 모듈 상수는 import 시점에 한 번 평가된다 — env를 바꾸고
    모듈을 다시 읽어야 바뀐 값이 반영된다."""
    import importlib

    from app.services import instance_manager as m

    if env_value is None:
        monkeypatch.delenv("MASTER_USERNAMES", raising=False)
    else:
        monkeypatch.setenv("MASTER_USERNAMES", env_value)
    importlib.reload(m)
    return m


class TestMasterUsernamesConstruction:
    def test_환경변수가_없으면_빈_집합이다(self, monkeypatch):
        m = _reload_instance_manager(monkeypatch, None)
        assert m.MASTER_USERNAMES == set()

    def test_빈_문자열이어도_빈_집합이다(self, monkeypatch):
        """★핵심★ ``"".split(",")`` 는 ``['']`` 를 주는데, 그 빈 조각이
        집합에 살아남으면 빈 username(``""``)이 매치돼 버린다."""
        m = _reload_instance_manager(monkeypatch, "")
        assert m.MASTER_USERNAMES == set()
        assert "" not in m.MASTER_USERNAMES

    def test_콤마만_있어도_빈_조각은_전부_버려진다(self, monkeypatch):
        m = _reload_instance_manager(monkeypatch, " , , ")
        assert m.MASTER_USERNAMES == set()

    def test_값이_있으면_대소문자_공백_정규화돼_들어간다(self, monkeypatch):
        m = _reload_instance_manager(monkeypatch, " Owner , ADMIN")
        assert m.MASTER_USERNAMES == {"owner", "admin"}


class TestGetUserLicenseTypeCannotBeBypassed:
    """실제 권한 확인 경로 — 빈 화이트리스트에서 어떤 username도 'master'가 안 된다."""

    def _user(self, username):
        from unittest.mock import MagicMock

        u = MagicMock()
        u.username = username
        return u

    @pytest.mark.parametrize("username", ["", None, "  ", "anyuser", "guest"])
    def test_화이트리스트가_비면_아무_유저도_마스터가_아니다(
        self, monkeypatch, db, username
    ):
        m = _reload_instance_manager(monkeypatch, "")
        assert m.MASTER_USERNAMES == set()

        db.query.return_value.filter.return_value.first.return_value = self._user(username)
        # License 조회는 두 번째 호출 — active 라이선스 없음 → 'trial' 로 떨어진다.
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = None

        result = m.get_user_license_type(db, user_id=1)
        assert result != "master", f"username={username!r} 이 마스터로 우회됐다"

    def test_화이트리스트에_실제로_등록된_이름은_마스터가_맞다(self, monkeypatch, db):
        """★대조군★ 위 시험이 '항상 master가 아니다'로 헛돌지 않는지 확인한다."""
        m = _reload_instance_manager(monkeypatch, "owner")
        db.query.return_value.filter.return_value.first.return_value = self._user("owner")

        result = m.get_user_license_type(db, user_id=1)
        assert result == "master"
