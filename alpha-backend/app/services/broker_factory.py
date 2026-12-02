"""증권사 어댑터 팩토리
사용 예시:
    broker = get_broker("hantu", is_mock=True)
    await broker.connect(app_key, app_secret, account_no)
"""
from app.adapters import (
    BrokerAdapter,
    MockBroker,
    HantuBroker,
    KiwoomBroker,
    EbestBroker,
    DaishinBroker,
    NHBroker,
    SamsungBroker,
    MiraeBroker,
    TossBroker,
)

# 증권사명 → 어댑터 클래스 매핑
_BROKER_MAP: dict[str, type[BrokerAdapter]] = {
    # 테스트/목업
    "mock": MockBroker,

    # 한국투자증권
    #   ★`korea` 는 화면(alpha-desktop BROKERS)이 실제로 보내는 id 다★
    #   여기 없으면 UnifiedRegistry 가 None 을 냈을 때의 폴백까지 같이 죽는다.
    "hantu": HantuBroker,
    "kis": HantuBroker,
    "korea": HantuBroker,
    "koreainvestment": HantuBroker,

    # 키움증권
    "kiwoom": KiwoomBroker,

    # 이베스트투자증권
    "ebest": EbestBroker,
    "ls": EbestBroker,
    "lssec": EbestBroker,

    # 대신증권
    "daishin": DaishinBroker,
    "cybos": DaishinBroker,

    # NH투자증권
    "nh": NHBroker,
    "nhqv": NHBroker,

    # 삼성증권
    "samsung": SamsungBroker,
    "samsungpop": SamsungBroker,

    # 미래에셋증권
    "mirae": MiraeBroker,
    "miraeasset": MiraeBroker,

    # 토스증권
    "toss": TossBroker,
    "tossinvest": TossBroker,
}


def get_broker(broker_name: str, is_mock: bool = True) -> BrokerAdapter:
    """증권사명으로 어댑터 인스턴스를 반환합니다.

    Args:
        broker_name: 증권사 식별자 (예: "hantu", "kiwoom", "nh" 등)
        is_mock: True=모의투자, False=실전투자

    Returns:
        BrokerAdapter 구현체 인스턴스

    Raises:
        ValueError: 지원하지 않는 증권사명인 경우
    """
    key = broker_name.lower().strip()
    broker_cls = _BROKER_MAP.get(key)

    if broker_cls is None:
        supported = sorted(set(_BROKER_MAP.keys()))
        raise ValueError(
            f"지원하지 않는 증권사: '{broker_name}'\n"
            f"지원 목록: {supported}"
        )

    return broker_cls(is_mock=is_mock)


def list_brokers() -> list[str]:
    """지원하는 증권사 식별자 목록을 반환합니다."""
    return sorted(set(_BROKER_MAP.keys()))
