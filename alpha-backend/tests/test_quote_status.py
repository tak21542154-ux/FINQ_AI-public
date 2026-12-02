"""시세 전용 자격증명 상태 노출 — 배포 후 '되는지' 를 추측하지 않기 위해.

★왜 필요했나★ 기존 gate-status 는 **주문용**(KIS_APP_KEY + ACCOUNT_NO)만 봤다.
시세 조회는 계좌번호가 필요 없고 KIS_REAL_APP_KEY_A 같은 다른 이름으로도 동작한다.
그래서 주문용이 '미설정' 이어도 시세는 될 수 있고 반대도 된다. 운영(Render)에
무엇이 있는지 밖에서 볼 방법이 없어 배포할 때마다 추측해야 했다.
"""
from __future__ import annotations

import pytest

from app.adapters import hantu_broker as hb
from app.api.routes.brokers_test import _quote_status


@pytest.fixture
def no_keys(monkeypatch):
    for key_env, sec_env, _m, _l in hb._QUOTE_KEY_CHAIN:
        monkeypatch.delenv(key_env, raising=False)
        monkeypatch.delenv(sec_env, raising=False)


class TestQuoteStatus:
    def test_missing_is_reported_with_what_to_set(self, no_keys):
        st = _quote_status()
        assert st["configured"] is False
        assert st["source"] is None
        assert st["domain"] is None
        # 무엇을 설정해야 하는지 알려준다 — '미설정' 만으로는 고칠 수 없다.
        assert "KIS_REAL_APP_KEY_A" in st["note"]

    def test_real_key_reports_live_domain(self, no_keys, monkeypatch):
        monkeypatch.setenv("KIS_REAL_APP_KEY_A", "k")
        monkeypatch.setenv("KIS_REAL_APP_SECRET_A", "s")
        st = _quote_status()
        assert st["configured"] is True
        assert st["domain"] == "live"
        assert st["source"] == "실전A"

    def test_mock_key_reports_mock_domain(self, no_keys, monkeypatch):
        """모의 키가 잡히면 도메인도 모의여야 한다 — 실전 도메인에 보내면 거절된다."""
        monkeypatch.setenv("KIS_MOCK_APP_KEY_B", "k")
        monkeypatch.setenv("KIS_MOCK_APP_SECRET_B", "s")
        st = _quote_status()
        assert st["configured"] is True
        assert st["domain"] == "mock"

    def test_never_leaks_secret_values(self, no_keys, monkeypatch):
        """★값은 절대 담지 않는다★ 이름만 담는다."""
        monkeypatch.setenv("KIS_REAL_APP_KEY_A", "SECRET-KEY-VALUE")
        monkeypatch.setenv("KIS_REAL_APP_SECRET_A", "SECRET-SECRET-VALUE")
        blob = repr(_quote_status())
        assert "SECRET-KEY-VALUE" not in blob
        assert "SECRET-SECRET-VALUE" not in blob

    def test_half_configured_is_not_configured(self, no_keys, monkeypatch):
        """키만 있고 시크릿이 없으면 동작하지 않는다 — 된다고 말하지 않는다."""
        monkeypatch.setenv("KIS_REAL_APP_KEY_A", "k")
        assert _quote_status()["configured"] is False
