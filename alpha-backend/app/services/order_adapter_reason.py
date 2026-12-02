"""order_adapter_reason — 인스턴스 주문이 «어댑터를 못 만들어» 끝났을 때 그 사유를
고객 말로 갈라 적는다 (순수 · 부수효과 0).

★지어낸 문제가 아니다 (2026-09-19 · 소스로 셌다 · 추측 0건)★
`place_order_on_instance`(`api/routes/instances.py`)는 어댑터가 `None` 이면 사유를
가리지 않고 한 문장으로 끝냈다 —
「{broker_type} 어댑터 생성 실패 — API 키/Secret 확인 필요 (is_mock=...)」.
그 문장은 **고객 화면에 그대로 뜬다**(PC `backendOrderFailText` 의 ⓐ 갈래 ·
폰 `client.ts:240` 이 `detail` 을 그대로 던진다).

그런데 `UnifiedRegistry.get_adapter` 가 `None` 을 돌려주는 자리 중 셋은
**자격증명과 아무 상관이 없다.** 고객은 있지도 않은 키 문제를 찾아 앱키를 다시
발급받고 다시 넣는다 — 그래도 한 건도 안 나간다(§178: 모르는 것을 안다고 말하지
않는다. 아는 것은 갈라 말한다).

  ⑴ 국내주식 × `STOCK_NO_ENDPOINT`(삼성·미래에셋·대신·NH)
     — 앱키 주소가 이름 조회 실패이고 OCX 는 키움 컨트롤 한 벌이라 두 방식 모두 벽이다.
       `is_mock` 도 같이 막힌다(`unified_registry.py:321`).
  ⑵ 해외주식 × `US_STOCK_NO_ADAPTER` 또는 `US_STOCK_BROKERS` 밖
     — 어댑터 파일이 0건이다(`unified_registry.py:388`).
  ⑶ 국내 선물옵션 × `DERIVATIVES_BROKERS` 밖
     — KIS 계열만 라우팅된다(`unified_registry.py:256`).

★표를 여기에 다시 적지 않는다★ 판정은 `UnifiedRegistry` 의 집합을 **그대로** 읽는다.
어댑터가 생겨 그 집합에서 빠지면 이 문장도 같이 사라진다(시험이 그 집합을 대조한다).

★모르는 회는 종전 문장 그대로다★ 위 셋에 해당하지 않으면 사유를 지어내지 않고
예전 문장(「API 키/Secret 확인 필요」)을 글자 그대로 쓴다 — 캐시 미스·연결 실패 등
자격증명일 수도 있는 갈래라 여기서 단정할 수 없다.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from app.adapters.unified_registry import UnifiedRegistry
from app.core.venues import VENUES

__all__ = [
    "AdapterUnavailable",
    "adapter_unavailable_reason",
    "BROKER_DISPLAY_NAMES",
    "broker_display_name",
]


@dataclass(frozen=True)
class AdapterUnavailable:
    """어댑터를 못 만든 사유 한 벌."""

    #: 갈래 식별자 — 시험·로그용. 고객에게는 안 보인다.
    code: str
    #: 고객 화면(토스트·결과 상자)에 그대로 뜨는 문장.
    message: str
    #: 키를 다시 넣으면 달라질 여지가 있는가. 위 셋은 전부 False 다.
    credentials_may_help: bool


#: 문장에 쓰는 이름. ★여기 적는 것은 위 세 집합에 있는 id 뿐이다★
#: (시험이 «집합에 있는데 이름이 없는 id» 를 잡는다 — 집합이 늘면 게이트가 막는다.)
BROKER_DISPLAY_NAMES = {
    "samsung": "삼성증권",
    "samsungpop": "삼성증권",
    "mirae": "미래에셋증권",
    "miraeasset": "미래에셋증권",
    "daishin": "대신증권",
    "cybos": "대신증권",
    "nh": "NH투자증권",
    "nhqv": "NH투자증권",
    "ibkr": "인터랙티브브로커스(IBKR)",
    "schwab": "찰스슈왑(Schwab)",
    "tdameritrade": "TD Ameritrade",
}


def broker_display_name(broker_type: str) -> str:
    """broker id → 고객에게 읽히는 이름. 모르면 받은 id 를 그대로 적는다(§178).

    ★왜 이 한 벌을 밖으로 내보내는가 (2026-10-01 · 소스로 셌다 · 추측 0건)★
    주문이 막힐 때는 이 표를 거쳐 「삼성증권 계좌로는 주문이 한 건도 나가지
    않습니다」 라고 적는데, **계좌를 만들다 막힐 때**(`api/routes/instances.py`
    의 네 게이트)는 같은 증권사를 「'samsung' 는 아직 연동되지 않았습니다」 라고
    불렀다 — 한 제품이 같은 사실을 두 글자로 말했다. 고객은 드롭다운에서
    「삼성증권」 을 골랐는데 돌아온 400 에는 그 이름이 0건이었다.

    ★거래소(`VENUES`)도 같은 한 벌에서 꺼낸다★ `nxt` 는 증권사 표에는 없지만
    백엔드가 이미 「넥스트레이드」 라는 이름을 갖고 있다(`core/venues.py`).
    이름이 **있는데** id 를 적을 이유가 없다. 없는 이름을 지어내지는 않는다 —
    `yuanta`·`kb`·오타는 받은 id 를 그대로 적는다(그게 고객이 보낸 그 글자다).
    """
    bt = (broker_type or "").strip()
    key = bt.lower()
    known = BROKER_DISPLAY_NAMES.get(key)
    if known:
        return known
    venue = VENUES.get(key)
    if venue is not None:
        return venue.name
    return bt or "이 증권사"


#: 종전 이름 — 이 파일 안에서만 쓴다. 문장은 한 글자도 바뀌지 않는다.
_display = broker_display_name


def _legacy_message(broker_type: str, is_mock: bool) -> str:
    """종전 문장 — 한 글자도 바꾸지 않는다."""
    return (
        f"{broker_type} 어댑터 생성 실패 — API 키/Secret 확인 필요 "
        f"(is_mock={is_mock})"
    )


def adapter_unavailable_reason(
    broker_type: str,
    asset_class: Optional[str],
    is_mock: bool,
) -> AdapterUnavailable:
    """어댑터가 `None` 으로 끝난 회의 사유를 고른다.

    `place_order_on_instance` 가 어댑터를 못 만든 **뒤에만** 부른다 — 이 함수는
    어댑터를 만들지도, 주문을 내지도 않는다.
    """
    bt = (broker_type or "").lower()
    ac = (asset_class or "stock").lower()

    # ⑶ 국내 선물옵션 — KIS 계열만 라우팅된다(`_build_derivatives_adapter`).
    if ac in UnifiedRegistry.DERIVATIVES_ASSET_CLASSES:
        if bt not in UnifiedRegistry.DERIVATIVES_BROKERS:
            return AdapterUnavailable(
                code="derivatives_unsupported",
                message=(
                    f"국내 선물옵션 주문은 한국투자증권(KIS) 계열 계좌로만 나갑니다 — "
                    f"{_display(broker_type)} 계좌로는 한 건도 나가지 않습니다. "
                    f"API 키·Secret 을 다시 넣어도 달라지지 않습니다."
                ),
                credentials_may_help=False,
            )
        return AdapterUnavailable(
            code="unknown",
            message=_legacy_message(broker_type, is_mock),
            credentials_may_help=True,
        )

    # ⑴ 국내주식 — 두 방식(앱키·HTS 로그인)이 모두 벽인 증권사.
    if ac == "stock" and bt in UnifiedRegistry.STOCK_NO_ENDPOINT:
        mock_tail = (
            " 모의투자 계좌도 같습니다 — 연습이라도 실제로 도는 길이 없습니다."
            if is_mock
            else ""
        )
        return AdapterUnavailable(
            code="stock_no_endpoint",
            message=(
                f"{_display(broker_type)} 계좌로는 주문이 한 건도 나가지 않습니다 — "
                f"아직 연동되지 않은 증권사입니다. 앱키(OpenAPI)와 HTS 로그인(OCX) "
                f"두 방식 모두 해당됩니다. API 키·Secret 을 다시 넣어도 달라지지 "
                f"않습니다. 키움증권·한국투자증권처럼 연동된 증권사 계좌로 주문해 "
                f"주세요.{mock_tail}"
            ),
            credentials_may_help=False,
        )

    # ⑵ 해외주식 — 어댑터 파일이 0건인 증권사(또는 표 밖의 id).
    if ac == "us_stock" and (
        bt in UnifiedRegistry.US_STOCK_NO_ADAPTER
        or bt not in UnifiedRegistry.US_STOCK_BROKERS
    ):
        return AdapterUnavailable(
            code="us_stock_no_adapter",
            message=(
                f"{_display(broker_type)} 해외주식 계좌로는 주문이 한 건도 나가지 "
                f"않습니다 — 이 증권사 연동이 아직 없습니다. API 키·Secret 을 다시 "
                f"넣어도 달라지지 않습니다. 연동된 해외주식 계좌(Alpaca · 한국투자 "
                f"해외주식)로 주문해 주세요."
            ),
            credentials_may_help=False,
        )

    # 그 밖 — 사유를 지어내지 않는다.
    return AdapterUnavailable(
        code="unknown",
        message=_legacy_message(broker_type, is_mock),
        credentials_may_help=True,
    )
