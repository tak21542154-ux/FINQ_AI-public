"""코인 거래소 어댑터 팩토리"""
from .crypto_base import CryptoExchangeAdapter


def get_crypto_exchange(exchange: str) -> CryptoExchangeAdapter:
    """
    거래소명으로 어댑터 인스턴스 반환.

    Args:
        exchange: "upbit" | "bithumb" | "coinone"
                  ★여기와 아래 ValueError 안내문·실제 분기 셋을 «같이» 고칠 것★
                  코인원은 진작 지원했는데 이 줄에만 빠져 있었다(2026-09-15 확인).
                  tests/test_adapter_contract.py 가 안내문과 실제 분기가 어긋나면
                  실패시킨다 — 이 독스트링은 기계가 못 읽어 사람이 지켜야 한다.

    Returns:
        CryptoExchangeAdapter 구현체

    Raises:
        ValueError: 지원하지 않는 거래소명
    """
    key = exchange.lower().strip()

    if key == "upbit":
        from .upbit_adapter import UpbitAdapter
        return UpbitAdapter()

    if key == "bithumb":
        from .bithumb_adapter import BithumbAdapter
        return BithumbAdapter()

    if key == "coinone":
        from .coinone_adapter import CoinoneAdapter
        return CoinoneAdapter()

    raise ValueError(
        f"지원하지 않는 거래소: '{exchange}'. "
        f"지원 목록: upbit, bithumb, coinone"
    )
