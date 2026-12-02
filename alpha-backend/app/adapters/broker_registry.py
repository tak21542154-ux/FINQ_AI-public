"""
브로커 어댑터 레지스트리 — 인스턴스별 증권사 연결 관리

사용법:
    registry = BrokerRegistry()
    adapter = await registry.get_or_connect("kiwoom", app_key, app_secret, account_no)
    result = await adapter.buy("005930", 10, 74800)

키 관리:
    - 인스턴스별로 고유 session_key (user_id:broker_type:account_no) 생성
    - 동일 session_key면 기존 연결 재사용
    - disconnect_all()로 서버 종료 시 정리
"""
from __future__ import annotations

import logging
from typing import Dict, Optional

from .broker_base import BrokerAdapter
from .mock_broker import MockBroker
from .hantu_broker import HantuBroker
from .kiwoom_broker import KiwoomBroker
# v10.7 (2026-05-14) — OCX Bridge proxy 정책 통일
from .kiwoom_bridge_broker import KiwoomBridgeBroker
from .ebest_broker import EbestBroker
from .daishin_broker import DaishinBroker
from .nh_broker import NHBroker
from .samsung_broker import SamsungBroker
from .mirae_broker import MiraeBroker
from .toss_broker import TossBroker
from .db_broker import DBBroker
# 2026-07 (Fable5) — KIS 해외주식(미국): 국내 증권사 계좌로 미국 주식 매매
from .kis_overseas_broker import KisOverseasBroker

logger = logging.getLogger(__name__)

# 브로커 타입 → 어댑터 클래스 매핑
#
# ★2026-09-06 실측으로 고친 것 — 별칭이 여기서만 빠져 있었다★
#   화면(alpha-desktop `BROKERS`)은 한국투자증권을 **`korea`** 라는 id 로 보낸다.
#   백엔드의 다른 곳은 전부 그 값을 한국투자(KIS)로 안다 —
#     · `UnifiedRegistry.STOCK_BROKERS` / `BRIDGE_OCX_BROKERS` / `DERIVATIVES_BROKERS`
#     · `brokers_test.py` 의 `is_kis` 판정
#   그런데 **어댑터를 실제로 만드는 이 표에만** `korea` 가 없어서
#   `create_adapter("korea")` 가 ValueError 로 죽었고, 폴백인
#   `broker_factory.get_broker("korea")` 에도 그 별칭이 없어 같이 죽었다.
#   결과 — 「한국투자증권 + OpenAPI(앱키)」로 만든 인스턴스는 실전이든 모의든
#   broker 를 하나도 못 얻어 start 가 실패했다(OCX 로그인 방식만 살아 있었다).
#   그래서 `STOCK_BROKERS` 가 라우팅하겠다고 적어 둔 별칭을 여기서 전부 받는다.
#   (`tests/test_broker_alias_routing.py` 가 두 표가 어긋나면 깨지도록 못박는다.)
BROKER_MAP: Dict[str, type] = {
    "mock": MockBroker,
    # 한국투자증권(KIS) — 화면은 `korea`, 선물옵션 경로는 `kis` 를 쓴다.
    "hantu": HantuBroker,
    "kis": HantuBroker,
    "korea": HantuBroker,
    "koreainvestment": HantuBroker,
    "kiwoom": KiwoomBroker,
    # 이베스트(LS증권)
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
    "db": DBBroker,
    "kis_us": KisOverseasBroker,
}


def _session_key(user_id: int, broker_type: str, account_no: str, is_mock: bool = False) -> str:
    # 모의/실전을 반드시 분리 — 같은 계좌라도 서버·TR·토큰이 다르므로 세션 공유 금지.
    mode = "mock" if is_mock else "real"
    return f"{user_id}:{broker_type}:{account_no}:{mode}"


class BrokerRegistry:
    """싱글턴 브로커 어댑터 레지스트리"""

    _instance: Optional["BrokerRegistry"] = None

    def __new__(cls) -> "BrokerRegistry":
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._sessions: Dict[str, BrokerAdapter] = {}
        return cls._instance

    def create_adapter(self, broker_type: str, is_mock: bool = False) -> BrokerAdapter:
        """새 어댑터 인스턴스 생성 (연결 전).

        ★ is_mock 전파 (2026-07): 이전엔 cls() 를 인자 없이 호출해
        HantuBroker 등 기본 is_mock=True 로 생성 → 실전 고객 키가 모의투자
        서버(openapivts)+VTTC 모의 TR 로 나가 실거래가 불가능했다. 반드시 전파.
        """
        cls = BROKER_MAP.get(broker_type.lower())
        if cls is None:
            raise ValueError(f"지원하지 않는 증권사: {broker_type} (지원: {list(BROKER_MAP.keys())})")
        try:
            return cls(is_mock=is_mock)
        except TypeError:
            # is_mock 인자를 받지 않는 어댑터 — 속성으로 설정
            adapter = cls()
            if hasattr(adapter, "is_mock"):
                adapter.is_mock = is_mock
            return adapter

    async def get_or_connect(
        self,
        user_id: int,
        broker_type: str,
        app_key: str,
        app_secret: str,
        account_no: str,
        is_mock: bool = False,
    ) -> BrokerAdapter:
        """기존 연결 재사용 또는 신규 연결"""
        key = _session_key(user_id, broker_type, account_no, is_mock)

        # 기존 연결 확인
        if key in self._sessions:
            adapter = self._sessions[key]
            if adapter.is_connected():
                return adapter
            # ★연결 끊김 — 어댑터 ⟪객체⟫ 를 버리지 않고 그 자리에서 다시 연결한다★
            #
            # 종전에는 여기서 `del self._sessions[key]` 하고 아래에서 어댑터를
            # ★새로 만들었다★. 그 한 줄이 고객 화면을 둘로 갈랐다 ::
            #   · 엔진은 점검마다 `get_or_connect` 를 부르니 ★새 어댑터(B)★ 를 받는다.
            #   · 그런데 화면이 쓰는 것은 인스턴스가 start 때 한 번 받아 들고 있는
            #     ★옛 어댑터(A)★ 다 — `instance_manager._init_broker` 가
            #     `self.broker = await UnifiedRegistry.get_adapter_async(...)` 로
            #     ★단 한 번★ 채우고, `routes/account.py:548`(보유종목)·
            #     `routes/instances.py:1456·1751`·`routes/transfers.py:74` 가 전부
            #     그 `rt.broker` 를 그대로 부른다.
            #   ⟹ 토큰이 만료되면 A 는 ★영영 죽은 토큰★ 을 들고 남아, 고객의
            #     「보유종목」·「잔고」 화면이 인스턴스를 다시 켤 때까지 계속
            #     ⟪못 물었다⟫ 로 비었다. ★한투(KIS)는 이 구멍에 안 걸린다★ —
            #     메서드마다 `ensure_token()` 으로 스스로 되살아난다
            #     (`hantu_broker.py:298·414·449·…`). 그 자동 재발급이 ★없는★
            #     `db`·`ebest`(LS)·`kiwoom` 이 걸렸다(`grep ensure_token` → 0건).
            #
            # 같은 객체에 `connect()` 를 다시 부르는 것이 안전한 사유 ::
            #   이 어댑터들은 `httpx.AsyncClient` 를 `__init__` 에서 만들고
            #   `connect()` 는 그것을 ★다시 쓴다★ → 새 연결이 0개 생기고,
            #   종전에 버려지며 닫히지도 않던 `AsyncClient` 도 안 생긴다.
            #   보내는 요청은 ★한 글자도 안 바뀐다★(같은 토큰 발급 호출이다).
            #
            # ★버리는 어댑터를 닫지는 않는다★ 아래 폴백은 그대로 둔다 —
            #   위에 센 네 라우트와 `instance_manager` 가 그 객체를 들고 돌기
            #   때문에 `disconnect()` 로 `client` 를 닫으면 고객 화면의 실패가
            #   「조회 실패」에서 「닫힌 연결」로 바뀔 뿐이다. 다만 그 폴백은 이제
            #   ⟪재연결까지 실패한 회⟫ 에만 지나간다.
            logger.warning(f"[BrokerRegistry] {key} 연결 끊김 — 같은 세션에서 재연결 시도")
            try:
                revived = await adapter.connect(app_key, app_secret, account_no)
            except Exception as e:  # noqa: BLE001
                # `client` 가 이미 닫힌 어댑터 등 — 종전 길(새 어댑터)로 간다.
                revived = False
                logger.warning(
                    f"[BrokerRegistry] {key} 같은 세션 재연결 실패({type(e).__name__}) — 새 어댑터로 간다"
                )
            if revived:
                logger.info(f"[BrokerRegistry] {key} 같은 세션으로 재연결 완료 — 화면이 든 어댑터도 같이 살아난다")
                return adapter
            del self._sessions[key]

        # 신규 연결 — is_mock 을 어댑터 생성 시점에 반영 (모의/실전 서버 선택)
        adapter = self.create_adapter(broker_type, is_mock=is_mock)
        success = await adapter.connect(app_key, app_secret, account_no)
        if not success:
            raise ConnectionError(f"증권사 연결 실패: {broker_type} ({account_no}, {'모의' if is_mock else '실전'})")

        self._sessions[key] = adapter
        logger.info(f"[BrokerRegistry] 연결 완료: {key}")
        return adapter

    def get_adapter(self, user_id: int, broker_type: str, account_no: str,
                    is_mock: bool = False) -> Optional[BrokerAdapter]:
        """연결된 어댑터 조회 (없으면 None)"""
        key = _session_key(user_id, broker_type, account_no, is_mock)
        adapter = self._sessions.get(key)
        if adapter and adapter.is_connected():
            return adapter
        return None

    async def disconnect(self, user_id: int, broker_type: str, account_no: str,
                         is_mock: bool = False) -> None:
        """특정 세션 연결 해제"""
        key = _session_key(user_id, broker_type, account_no, is_mock)
        adapter = self._sessions.pop(key, None)
        if adapter:
            await adapter.disconnect()
            logger.info(f"[BrokerRegistry] 연결 해제: {key}")

    async def disconnect_all(self) -> None:
        """서버 종료 시 전체 연결 해제"""
        for key, adapter in self._sessions.items():
            try:
                await adapter.disconnect()
            except Exception as e:
                logger.error(f"[BrokerRegistry] {key} 연결 해제 실패: {e}")
        count = len(self._sessions)
        self._sessions.clear()
        logger.info(f"[BrokerRegistry] 전체 연결 해제: {count}건")

    @property
    def active_sessions(self) -> int:
        return len(self._sessions)

    def list_sessions(self) -> list[dict]:
        """활성 세션 목록"""
        return [
            {
                "key": key,
                "broker": key.split(":")[1],
                "connected": adapter.is_connected(),
            }
            for key, adapter in self._sessions.items()
        ]


# 싱글턴 인스턴스
broker_registry = BrokerRegistry()
