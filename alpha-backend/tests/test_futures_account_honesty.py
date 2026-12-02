"""선물 ⟪계좌⟫ 두 라우트가 «흉내로 답하지 않는다» 는 계약 (2026-10-15)

★왜 이 파일이 있는가 — 2026-10-15 에 소스로 셌다(추측 0건)★
`app/api/routes/futures.py` 의 `_get_adapter` 는 `CCXTAdapter(exchange_id=exchange)` 를
**키 없이** 만든다. 그러면 `CCXTAdapter.__init__` 의
`self._mock = not CCXT_AVAILABLE or not api_key` 가 **언제나 True** 라 ::
  · `get_balance()`  → `MOCK_BALANCE` (`total 5,000 USDT` · `free 4,823.45`)
  · `get_positions()` → `MOCK_POSITIONS` (빈 목록)
가 돌아온다. 종전 두 라우트는 그것을 **그대로** 응답에 실었다. 웹 선물 화면이
토큰을 0건 싣고 있어(운영 403 실측) 오늘 고객에게 닿지는 않았지만, ★그 문을 여는
회차★ 는 바로 그 가짜 5,000 USDT 를 「고객의 잔고」 로 세우게 된다(§178).

★이 시험은 ⟪진짜 어댑터⟫ 를 지난다★ `_get_adapter` 를 가로채지 않는다 — 그래서
어댑터가 상수의 **사본**을 돌려주도록 바뀌는 날(라우트의 `is` 잣대가 조용히
무력해지는 날) 이 시험이 빨강이 된다. 소스를 `grep` 하는 잠금과는 다른 잣대다.

★주문 경로는 한 글자도 보지 않는다★ 이 회차는 ⟪읽기 둘⟫ 만 했다 — 선물 주문을
실제로 나가게 할 것인가는 실자금이 걸린 ⟪소유자 판단⟫ 이다.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.adapters.ccxt_adapter import MOCK_BALANCE, MOCK_POSITIONS
from app.api.deps import get_current_user
from app.api.routes.futures import ACCOUNT_UNAVAILABLE_REASON, account_answer


@pytest.fixture
def client():
    """futures 라우터 포함 앱 — 인증은 통과시키고 ⟪어댑터⟫ 는 진짜를 쓴다."""
    from main import app

    app.dependency_overrides[get_current_user] = lambda: object()
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_current_user, None)


# ── 잣대 한 벌 ────────────────────────────────────────────────────────────────

class TestAccountAnswer:

    def test_흉내_상수면_못_얻었다를_낸다(self):
        gap = account_answer(MOCK_BALANCE, MOCK_BALANCE)
        assert gap is not None
        assert gap["available"] is False
        assert gap["source"] == "none"
        assert gap["reason"] == ACCOUNT_UNAVAILABLE_REASON

    def test_값이_같은_실잔고는_가리지_않는다(self):
        """★`is` 로 본다(`==` 가 아니다)★ 정확히 5,000 USDT 인 실잔고를 가린다면
        그것이 곧 ⟪있는 것을 없다고 적는 일⟫ 이다."""
        same_value = dict(MOCK_BALANCE)
        assert same_value == MOCK_BALANCE
        assert account_answer(same_value, MOCK_BALANCE) is None

    def test_빈_목록도_흉내_상수가_아니면_답이다(self):
        assert account_answer([], MOCK_POSITIONS) is None


# ── 잔고: 가짜 5,000 USDT 가 고객 쪽으로 가지 않는다 ─────────────────────────

class TestBalanceHonesty:

    def test_키가_없으면_잔고_대신_사유를_낸다(self, client):
        resp = client.get("/api/futures/balance?exchange=bybit")
        assert resp.status_code == 200
        data = resp.json()
        assert data["available"] is False
        assert data["source"] == "none"
        assert data["balance"] is None
        assert data["reason"] == ACCOUNT_UNAVAILABLE_REASON

    def test_흉내_잔고의_수가_응답_어디에도_없다(self, client):
        """★이것이 이 파일의 핵심이다★ 5,000·4,823.45·176.55 세 수는
        `MOCK_BALANCE` 의 값이다 — 고객 화면으로 가는 응답 본문에 0건이어야 한다."""
        body = client.get("/api/futures/balance?exchange=bybit").text
        for n in ("5000", "4823.45", "176.55"):
            assert n not in body, f"흉내 잔고 {n} 가 응답에 실렸다"

    @pytest.mark.parametrize("exchange", ["tapbit", "bybit", "binance", "okx"])
    def test_네_거래소_전부_같다(self, client, exchange):
        """키는 ⟪어느 거래소에도⟫ 없다 — 한 탭만 정직하면 안 된다."""
        data = client.get(f"/api/futures/balance?exchange={exchange}").json()
        assert data["available"] is False
        assert data["balance"] is None


# ── 포지션: ⟪물어보지 못했다⟫ 와 ⟪0개다⟫ 를 가른다 ─────────────────────────

class TestPositionsHonesty:

    def test_키가_없으면_빈_목록에_사유를_붙인다(self, client):
        """★「열린 포지션이 0개」 와 「물어보지 못했다」 는 다른 말이다★
        `MOCK_POSITIONS` 는 늘 빈 목록이라, 그대로 내보내면 화면이 그 둘을
        같은 글자(「포지션 없음」)로 적는다."""
        resp = client.get("/api/futures/positions?exchange=bybit")
        assert resp.status_code == 200
        data = resp.json()
        assert data["positions"] == []
        assert data["available"] is False
        assert data["reason"] == ACCOUNT_UNAVAILABLE_REASON

    def test_사유에_거래소_영문코드나_영문_문장이_없다(self, client):
        """고객이 읽는 글자다 — 운영에서 화면에 그대로 가던 영문
        「Not authenticated」 같은 말을 새로 만들지 않는다."""
        reason = client.get("/api/futures/positions?exchange=bybit").json()["reason"]
        assert "authenticated" not in reason.lower()
        assert reason == ACCOUNT_UNAVAILABLE_REASON


# ── 어댑터가 ⟪정말로⟫ 흉내 상태다(이 결함의 뿌리) ──────────────────────────

class TestRootCause:

    def test_라우트의_어댑터는_키를_0개_받는다(self):
        """이 사실이 바뀌는 날(키를 싣기 시작하는 날) 위 시험들이 빨강이 되어
        ⟪실계좌가 열렸다⟫ 는 것을 알려 준다 — 조용히 열리지 않는다."""
        from app.api.routes.futures import _get_adapter

        adapter = _get_adapter("bybit")
        assert adapter._mock is True
        assert adapter.exchange is None
