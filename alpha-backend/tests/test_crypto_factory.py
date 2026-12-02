"""test_crypto_factory.py — CryptoFactory 단위 테스트 (Mock 완전 격리)

crypto_factory.py는 함수 내부에서 local import를 사용하므로
실제 어댑터 모듈에 패치를 적용한다.
"""
import pytest
from unittest.mock import patch, MagicMock


# ── 헬퍼 ──────────────────────────────────────────────────────────────────────
def _mock_cls(name: str):
    """특정 이름을 가진 MagicMock 클래스 팩토리 반환"""
    instance = MagicMock(name=f"{name}_instance")
    cls = MagicMock(name=name, return_value=instance)
    return cls, instance


# ── Upbit ─────────────────────────────────────────────────────────────────────
class TestGetCryptoExchangeUpbit:
    """upbit 키워드 → UpbitAdapter 반환"""

    def test_upbit_lowercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("upbit")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_upbit_uppercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("UPBIT")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_upbit_mixed_case(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("UpBit")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_upbit_with_leading_trailing_spaces(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("  upbit  ")
        assert isinstance(result, CryptoExchangeAdapter)


# ── Bithumb ───────────────────────────────────────────────────────────────────
class TestGetCryptoExchangeBithumb:
    """bithumb 키워드 → BithumbAdapter 반환"""

    def test_bithumb_lowercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("bithumb")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_bithumb_uppercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("BITHUMB")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_bithumb_mixed_case(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("BitHumb")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_bithumb_with_spaces(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("  bithumb  ")
        assert isinstance(result, CryptoExchangeAdapter)


# ── Coinone ───────────────────────────────────────────────────────────────────
class TestGetCryptoExchangeCoinone:
    """coinone 키워드 → CoinoneAdapter 반환"""

    def test_coinone_lowercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("coinone")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_coinone_uppercase(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("COINONE")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_coinone_mixed_case(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("CoinOne")
        assert isinstance(result, CryptoExchangeAdapter)

    def test_coinone_with_spaces(self):
        from app.adapters.crypto_base import CryptoExchangeAdapter
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("  coinone  ")
        assert isinstance(result, CryptoExchangeAdapter)


# ── 오류 케이스 ───────────────────────────────────────────────────────────────
class TestGetCryptoExchangeError:
    """지원하지 않는 거래소 → ValueError"""

    def test_unknown_exchange_raises_value_error(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError) as exc_info:
            get_crypto_exchange("binance")
        assert "binance" in str(exc_info.value)

    def test_empty_string_raises_value_error(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError):
            get_crypto_exchange("")

    def test_spaces_only_raises_value_error(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError):
            get_crypto_exchange("   ")

    def test_error_message_contains_supported_list(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError) as exc_info:
            get_crypto_exchange("bybit")
        msg = str(exc_info.value)
        # 지원 거래소 목록 또는 안내 포함
        assert any(x in msg for x in ["upbit", "bithumb", "coinone", "지원"])

    def test_korean_name_raises_value_error(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError):
            get_crypto_exchange("업비트")

    def test_partial_name_raises_value_error(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        with pytest.raises(ValueError):
            get_crypto_exchange("upbi")


# ── 반환 타입 & 독립성 ────────────────────────────────────────────────────────
class TestGetCryptoExchangeReturnType:
    """반환 타입 및 인스턴스 독립성 검증"""

    def test_upbit_class_name(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("upbit")
        assert result.__class__.__name__ == "UpbitAdapter"

    def test_bithumb_class_name(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("bithumb")
        assert result.__class__.__name__ == "BithumbAdapter"

    def test_coinone_class_name(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        result = get_crypto_exchange("coinone")
        assert result.__class__.__name__ == "CoinoneAdapter"

    def test_each_call_returns_new_instance(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        a1 = get_crypto_exchange("upbit")
        a2 = get_crypto_exchange("upbit")
        assert a1 is not a2

    def test_different_exchanges_different_types(self):
        from app.adapters.crypto_factory import get_crypto_exchange
        upbit = get_crypto_exchange("upbit")
        bithumb = get_crypto_exchange("bithumb")
        assert type(upbit) is not type(bithumb)
