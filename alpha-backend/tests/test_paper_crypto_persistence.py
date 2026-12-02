"""코인 모의투자 계좌는 평가를 넘어 유지돼야 한다.

★고친 문제★
    예약매매 엔진은 평가할 때마다(30초) `UnifiedRegistry` 에서 어댑터를 **새로 받는다.**
    `PaperCryptoBroker` 는 계좌를 객체 안에만 들고 있었으므로:

        1회차 매수 → 잔고 9,893,706 · 보유 1건
        2회차 조회 → 잔고 10,000,000 · 보유 0건   ← 초기화

    결과:
      · 매수는 매번 새 1천만원으로 **항상 성공**하고
      · 보유는 **절대 쌓이지 않으며**
      · 청산은 "보유 수량이 부족합니다" 로 **영원히 실패**한다
    즉 전략이 진입만 무한 반복하고 빠져나오지 못한다. 실측으로 확인했다.

    → user_id 기준 **DB 계좌**(`paper_account_states`)를 쓴다. 재기동 후에도 유지되고,
      회원이 직접 쓰는 모의투자 화면(/api/paper-trading)과 **같은 계좌**가 된다
      (전략이 산 코인이 모의투자 잔고에 그대로 보인다 — 계좌가 둘로 갈라지지 않는다).
"""

import inspect

import pytest


class TestBrokerIsDbBacked:
    def test_accepts_user_id(self):
        from app.adapters.mock_broker import PaperCryptoBroker

        sig = inspect.signature(PaperCryptoBroker.__init__)
        assert "user_id" in sig.parameters, (
            "user_id 없이는 계좌를 사용자별로 저장할 수 없다"
        )

    def test_loads_and_saves(self):
        from app.adapters.mock_broker import PaperCryptoBroker

        assert hasattr(PaperCryptoBroker, "_load_from_db")
        assert hasattr(PaperCryptoBroker, "_save_to_db")
        src = inspect.getsource(PaperCryptoBroker._save_to_db)
        assert "save_account" in src
        assert '"crypto"' in src, "주식 계좌와 섞이면 안 된다 — market 을 명시해야 한다"

    def test_saves_after_successful_order(self):
        """★저장이 빠지면 매수가 다음 평가에서 없던 일이 된다★"""
        from app.adapters.mock_broker import PaperCryptoBroker

        src = inspect.getsource(PaperCryptoBroker._order)
        assert "_save_to_db" in src
        assert "success" in src, "실패한 주문까지 저장하면 안 된다"

    def test_load_failure_does_not_block_trading(self):
        """DB 조회 실패로 매매를 막지 않는다 — 기본 계좌로 계속하고 로그를 남긴다."""
        from app.adapters.mock_broker import PaperCryptoBroker

        src = inspect.getsource(PaperCryptoBroker._load_from_db)
        assert "logger.warning" in src
        assert "raise" not in src

    def test_save_failure_is_loud(self):
        """저장 실패는 체결이 사라지는 것이므로 warning 이 아니라 error 다."""
        from app.adapters.mock_broker import PaperCryptoBroker

        src = inspect.getsource(PaperCryptoBroker._save_to_db)
        assert "logger.error" in src

    def test_no_user_id_still_works(self):
        """user_id 없이도 동작해야 한다(테스트·일회성 사용)."""
        from app.adapters.mock_broker import PaperCryptoBroker

        b = PaperCryptoBroker()
        assert b.user_id is None
        assert b.account.cash > 0
        assert b.account.integer_qty is False, "코인 규칙이 적용돼야 한다"


class TestRegistryPassesUserId:
    def test_helper_takes_user_id(self):
        from app.adapters.unified_registry import _paper_crypto_broker

        assert "user_id" in inspect.signature(_paper_crypto_broker).parameters

    def test_both_call_sites_pass_it(self):
        """★sync·async 두 경로 모두★ — 하나라도 빠지면 그 경로에서 계좌가 날아간다."""
        import app.adapters.unified_registry as reg

        src = inspect.getsource(reg)
        calls = src.count("_paper_crypto_broker(user_id)")
        assert calls >= 2, f"user_id 를 넘기는 호출부가 {calls}곳뿐이다"
        assert "_paper_crypto_broker()" not in src, (
            "user_id 없이 부르는 곳이 남아 있다 — 그 경로는 계좌가 유지되지 않는다"
        )


class TestAccountIsSharedWithPaperTradingUI:
    def test_same_market_key(self):
        """전략 계좌와 화면 계좌가 같은 키를 써야 한 계좌가 된다."""
        from app.adapters.mock_broker import PaperCryptoBroker
        from app.services.paper_trading_service import MARKETS

        assert "crypto" in MARKETS
        src = inspect.getsource(PaperCryptoBroker._load_from_db)
        assert '"crypto"' in src
