"""v9 — 자산군별 통합 어댑터 라우터.

InstanceConfig.asset_class 로 적절한 어댑터 자동 디스패치:
- "stock" → BrokerRegistry (키움/한투/이베스트/대신/NH/삼성/미래/토스/DB/Mock)
- "crypto" → CryptoFactory (업비트/빗썸/코인원)
- "futures" → CCXTAdapter (탭비트/바이비트/OKX/바이낸스)

API 단일화 — 모든 어댑터는 buy/sell/get_balance/get_quote 등 표준 메서드.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

from app.services.kis_account_no import (  # noqa: E402
    is_kis_openapi, kis_account_no_error, normalize_kis_account_no,
)
from app.adapters.broker_registry import broker_registry
from app.adapters.crypto_factory import get_crypto_exchange

logger = logging.getLogger(__name__)

_MOCK_ADAPTER_CACHE: dict = {}


def _mock_cache_key(user_id: int, broker_type: str, account_no: str,
                    instance_id: Optional[int] = None) -> tuple:
    """모의 어댑터 캐시 키.

    ★2026-09-07 — `instance_id` 가 키에 들어간다★ 종전 키는
    (user_id, broker_type, account_no) 셋뿐이었다. 그런데 계좌 추가 화면이
    계좌번호를 받지 않아(회장님 지시로 입력칸 제거) 인스턴스는 `account_no=""`
    로 만들어진다(`routes/instances.py` InstanceCreate 주석). 그래서 **같은
    고객이 같은 증권사로 만든 모의투자 인스턴스 둘은 키가 글자 하나까지
    같았고, 하나뿐인 MockBroker 를 나눠 썼다** — 한쪽에서 산 종목과 쓴 예수금이
    다른 쪽 잔고에 그대로 나타났다(실측: `a is b` → True).

    인스턴스를 아는 호출자는 그 번호를 넘긴다. **모르는 호출자는 종전과 같은
    키**(0)를 쓴다 — 없는 번호를 지어내지 않는다(§178).
    """
    return (int(user_id or 0), (broker_type or "").lower(), account_no or "",
            int(instance_id or 0))


def _inject_crypto_keys(adapter, api_key: Optional[str], api_secret: Optional[str]) -> None:
    """sync 경로용 — connect(async)를 못 하므로 키 속성만 주입(실 연결은 첫 호출 시 lazy).

    업비트/빗썸/코인원 어댑터는 _access_key/_secret_key(코인원은 _access_token)를 쓴다.
    """
    if adapter is None or not (api_key and api_secret):
        return
    for attr, val in (("_access_key", api_key), ("_access_token", api_key),
                      ("_secret_key", api_secret)):
        if hasattr(adapter, attr):
            setattr(adapter, attr, val)


def _mark_live(adapter) -> None:
    """실거래소 코인 어댑터에 ``is_mock=False`` 를 심는다.

    ★고친 문제★ 업비트/빗썸/코인원 어댑터에는 `is_mock` 속성이 **아예 없었다.**
    예약매매 엔진의 라이센스 게이트는

        if not getattr(broker, "is_mock", True):   # ← 없으면 True(=모의)로 읽힘
            ... 라이센스 검사 ...

    이므로, **실자금 코인 전략매매가 라이센스 검사를 통째로 건너뛰었다.**
    만료된 고객의 주문도 그대로 나갔다는 뜻이다. 속성을 명시적으로 심어 고친다.
    """
    if adapter is not None:
        try:
            adapter.is_mock = False
        except AttributeError:  # __slots__ 등으로 못 심는 어댑터는 건너뛴다
            logger.warning("[UnifiedRegistry] is_mock 표기 실패 — %s", type(adapter).__name__)


def _paper_crypto_broker(user_id: Optional[int] = None):
    """코인 모의투자 브로커(업비트 실시세 기반 가상체결). 지연 import — 순환 방지.

    ★user_id 를 반드시 넘긴다★ 예약매매 엔진은 평가할 때마다(30초) 어댑터를
    새로 받는다. user_id 가 없으면 계좌가 객체에만 남아 **매 평가마다 예수금이
    초기화**되고, 보유가 쌓이지 않아 **청산이 영원히 실패**한다(실측 확인).
    user_id 가 있으면 DB 에 저장된 사용자별 코인 모의계좌를 쓴다.
    """
    from app.adapters.mock_broker import PaperCryptoBroker

    b = PaperCryptoBroker(is_mock=True, user_id=user_id)
    b.connected = True
    return b


def _paper_instance_broker(market: str, user_id: Optional[int], broker_type: str,
                           account_no: str, instance_id: Optional[int]):
    """해외주식·글로벌 현물·선물 모의투자(키 없음) — 인스턴스마다 1천만원 계좌. 지연 import.

    캐시 키에 `instance_id` 가 들어가 인스턴스끼리 잔고를 나눠 쓰지 않는다(`_mock_cache_key`)."""
    from app.adapters.mock_broker import PaperInstanceBroker

    key = ("paper-instance", market, *_mock_cache_key(user_id, broker_type, account_no, instance_id))
    cached = _MOCK_ADAPTER_CACHE.get(key)
    if not isinstance(cached, PaperInstanceBroker) or cached.paper_market != market:
        cached = PaperInstanceBroker(market, instance_id=instance_id)
        _MOCK_ADAPTER_CACHE[key] = cached
    return cached


class UnifiedRegistry:
    """asset_class 기반 어댑터 라우터."""

    STOCK_BROKERS = {
        "kiwoom", "hantu", "kis", "koreainvestment", "korea",
        "ebest", "ls", "lssec",
        "daishin", "cybos",
        "nh", "nhqv",
        "samsung", "samsungpop",
        "mirae",
        "toss", "db", "mock",
    }
    # 해외주식 (v10.2 — 미국 주식 / 유럽 주식). kis_us: 한국투자 계좌로 미국 주식 (2026-07)
    US_STOCK_BROKERS = {"alpaca", "tdameritrade", "ibkr", "schwab", "kis_us"}
    # ★어댑터가 없는 해외주식 id (2026-09-10)★
    #   `app/adapters/` 에 ibkr·schwab·tdameritrade 파일은 0건이다. 그런데 아래
    #   us_stock 분기는 kis_us 만 갈라내고 **나머지 전부를 AlpacaBroker 로**
    #   떨어뜨리고 있었다 → broker_type="ibkr" 로 계좌를 만들면 고객이 넣은
    #   IBKR 앱키·시크릿이 Alpaca API 로 나갔다. 화면(PC·폰)에는 셋 다 없지만
    #   POST /api/instances 는 broker_type 을 검사 없이 받으므로 경로가 열려 있었다.
    #   어댑터가 생기면 이 집합에서 빼면 된다.
    US_STOCK_NO_ADAPTER = {"tdameritrade", "ibkr", "schwab"}
    # ★국내주식인데 «닿을 곳» 이 없는 broker id (2026-09-10 · BACKLOG ㋐-4′ᵇ²)★
    #   위 US_STOCK_NO_ADAPTER 와 **사유가 다르다**. 저쪽은 어댑터 파일이 0건이고,
    #   이쪽은 어댑터가 **있다**(`broker_registry.BROKER_MAP['samsung'|'mirae']`).
    #   있는데 두 방식 모두 닿는 곳이 없다 — 「어댑터가 없다」고 적으면 거짓이다(§178).
    #     · 앱키(OpenAPI) — 어댑터가 치는 주소가 **이름 조회 실패**다
    #       (`samsung_broker.py:7` https://openapi.samsungpop.com ·
    #        `mirae_broker.py:7`  https://openapi.miraeasset.com).
    #     · HTS 로그인(OCX) — `ct=="ocx"` 는 `KiwoomBridgeBroker` **한 벌**로 가고
    #       그 브릿지가 여는 것은 `KHOPENAPI.KHOpenAPICtrl.1`(키움 OpenAPI+) 하나다
    #       (`broker_bridge/bridge_server.py:259`). 어느 증권사를 골랐는지는 그
    #       경로에 **전달되지 않는다**(`kiwoom_bridge_broker.py` 에 broker_type 0건).
    #       → 고객 PC 에 키움 브릿지가 떠 있으면 **주문이 키움 계좌로 나갈 수 있다.**
    #   PC·폰은 이미 고르지 못하게 막았지만(`brokerSupport.ts` `OCX_KIWOOM_ONLY_BROKER_IDS`),
    #   **옛 버전 앱과 API 직접 호출**은 그대로 열려 있어 여기서 막는다.
    #
    #   ★2026-09-10 추가 — 대신증권·NH투자증권도 같은 벽이었다 (BACKLOG ㋐-2)★
    #   위 「이 표를 늘리지 마라」 주석은 종전에 `대신·NH·토스` 를 **앱키라는 살아
    #   있는 길이 있는 쪽**으로 적어 두었다. 그 전제를 이번에 처음으로 **쟀고,
    #   대신·NH 는 거짓이었다.** 두 어댑터가 치는 주소가 삼성·미래에셋과 똑같이
    #   **이름 조회 실패**다:
    #     · `daishin_broker.py:7` https://openapi.ds.co.kr    → getaddrinfo 실패
    #     · `nh_broker.py:7`      https://openapi.nhqv.com    → getaddrinfo 실패
    #   ★우리 망 문제가 아니다★ 같은 실측에서 부모 도메인은 살아 있고
    #   (`ds.co.kr` 121.125.65.190 · `nhqv.com` 183.98.225.151), 실제로 쓰는
    #   `openapi.kiwoom.com`·`openapi.koreainvestment.com`·`openapi.db-fi.com`·
    #   `openapi.ls-sec.co.kr` 은 전부 정상 조회됐다. **`openapi.*` 서브도메인만 없다.**
    #   그리고 `daishin`·`cybos`·`nh`·`nhqv` 는 `BRIDGE_OCX_BROKERS` 에 있어
    #   남은 OCX 경로는 위와 똑같이 **키움 컨트롤 한 벌**이다 → 두 방식 모두 벽이다.
    #
    #   ★토스는 넣지 않았다 — 사유가 다르다(§178)★ `openapi.tossinvest.com` 은
    #   **살아 있고**(23.67.53.163) 실제 토스 API 엣지가 응답한다. 다만 어댑터가
    #   지금 꼴로는 붙지 못한다 — `/sandbox` 경로(=`MOCK_URL`, `is_mock` 기본값)는
    #   403 「요청한 API 경로를 지원하지 않습니다」 이고, 실경로는 401 로
    #   `Authorization` 헤더를 요구하는데 `TossBroker.connect()` 는 그 헤더를 보내지
    #   않는다. 「접속 주소가 실재하지 않는다」고 적으면 **거짓**이라 이 표에 넣을 수
    #   없다. 고쳐야 할 것이 다르므로 BACKLOG 에 따로 적었다.
    #
    #   ★이 표를 늘리지 마라★ `BRIDGE_OCX_BROKERS` 의 한투·이베스트·DB 도 OCX 경로는
    #   똑같이 키움 컨트롤 한 벌이지만, 그쪽은 앱키 주소가 **실제로 조회된다**(위 실측).
    #   여기 적는 것은 「두 방식이 **모두** 벽인 것」뿐이고, 넣기 전에 **주소를 직접
    #   재라.** 주소가 생기거나 브릿지가 증권사를 갈라 열면 여기서 빼면 된다.
    STOCK_NO_ENDPOINT = {
        "samsung", "samsungpop",
        "mirae", "miraeasset",
        "daishin", "cybos",
        "nh", "nhqv",
    }
    # 한국 코인 거래소
    CRYPTO_BROKERS = {"upbit", "bithumb", "coinone"}
    # 글로벌 코인 — 현물 (v10.2)
    SPOT_BROKERS = {"binance_spot", "bybit_spot", "okx_spot", "coinbase", "kraken", "kucoin"}
    # 글로벌 코인 — 선물 / 무기한
    CCXT_BROKERS = {"tapbit", "bybit", "okx", "binance", "binance_futures"}
    # 국내 선물·옵션 (2026-07 신규 · KOSPI200 등) — KIS Open API 국내선물옵션.
    # ⚠️ 선물옵션은 증거금·승수·만기·양방향(매도 신규 숏)이 주식과 다르다.
    #    실주문은 실키(선물옵션 CC계좌)·장중 검증 전까지 미검증(스캐폴딩).
    #    broker_type "kis"/"hantu"/"korea" 를 국내 선물옵션 자산군으로도 라우팅.
    DERIVATIVES_BROKERS = {"kis", "hantu", "korea", "koreainvestment"}
    # v10.7 (2026-05-14): 국내주식은 모두 OCX Bridge 정책으로 통일.
    # 사용자가 본인 PC 에서 영웅문/eFriend Plus 로그인 + 공인인증서로 인증.
    # 백엔드는 사용자 PC 의 localhost:5000 Bridge 에 HTTP 호출만.
    BRIDGE_OCX_BROKERS = {
        "kiwoom", "hantu", "kis", "koreainvestment", "korea",
        "ebest", "ls", "lssec",
        "daishin", "cybos",
        "nh", "nhqv",
        "samsung", "samsungpop",
        "mirae",
        "toss", "db",
    }

    # 국내 선물옵션 자산군 값 (2026-07 신규) — 인스턴스 asset_class 로만 명시 라우팅.
    # broker_type(kis/hantu) 은 주식과 공유하므로 asset_class_for 로는 추론하지 않고,
    # 인스턴스에 저장된 명시 asset_class(kr_futures/kr_options)가 라우팅을 결정한다.
    DERIVATIVES_ASSET_CLASSES = {"kr_futures", "kr_options"}

    @classmethod
    def asset_class_for(cls, broker_type: str) -> str:
        bt = (broker_type or "").lower()
        if bt in cls.STOCK_BROKERS:
            return "stock"
        if bt in cls.US_STOCK_BROKERS:
            return "us_stock"
        if bt in cls.CRYPTO_BROKERS:
            return "crypto"
        if bt in cls.SPOT_BROKERS:
            return "spot"
        if bt in cls.CCXT_BROKERS:
            return "futures"
        return "unknown"

    # ── 실행 위치(하이브리드 라우팅) 노출 — v20 (Day8, 2026-07-08) ─────────────
    # 하이브리드 실행 경로를 코드/상태 양쪽에서 명확히 하기 위한 순수 헬퍼.
    #   - "local-bridge": OCX(connection_type=ocx) 국내주식 → 사용자 PC 로컬
    #                     Bridge(bridge_server.py, localhost:5000)에서 실행.
    #                     서버 엔진은 실주문을 직접 내지 않고 bridge HTTP 로 위임한다.
    #   - "server":       REST/OpenAPI(KIS REST)·코인·해외·선물 → alpha-backend
    #                     서버 엔진(ScheduledStrategy)이 직접 자동 실행한다.
    # ⚠️ get_adapter/get_adapter_async 의 실제 분기(ct=="ocx" and bt in
    #    BRIDGE_OCX_BROKERS)와 동일 규칙을 유지해야 한다(상태표시와 실행경로 정합).
    EXECUTION_SERVER = "server"
    EXECUTION_LOCAL_BRIDGE = "local-bridge"

    @classmethod
    def execution_location(cls, broker_type: str, connection_type: str = "openapi",
                           asset_class: Optional[str] = None) -> str:
        """이 인스턴스가 실주문을 어디서 실행하는지 반환 (server | local-bridge).

        OCX(connection_type=ocx) 국내주식만 사용자 PC 로컬 브릿지에서 실행하고,
        그 외(REST/OpenAPI·코인·해외·선물)는 모두 서버 엔진이 실행한다.
        프론트가 "실행 위치" 배지를 표시하거나 엔진이 경로를 확인할 때 쓴다.
        """
        ct = (connection_type or "openapi").lower()
        bt = (broker_type or "").lower()
        ac = asset_class if asset_class else cls.asset_class_for(broker_type)
        if ct == "ocx" and bt in cls.BRIDGE_OCX_BROKERS and ac == "stock":
            return cls.EXECUTION_LOCAL_BRIDGE
        return cls.EXECUTION_SERVER

    @classmethod
    def is_bridge_routed(cls, broker_type: str, connection_type: str = "openapi",
                         asset_class: Optional[str] = None) -> bool:
        """실행 위치가 로컬 OCX 브릿지면 True(= 서버 엔진이 직접 실행하지 않음)."""
        return cls.execution_location(
            broker_type, connection_type, asset_class) == cls.EXECUTION_LOCAL_BRIDGE

    @classmethod
    def _build_derivatives_adapter(cls, broker_type: str, account_no: str,
                                   is_mock: bool, api_key: Optional[str],
                                   api_secret: Optional[str],
                                   asset_class: str = "kr_futures"):
        """국내 선물옵션 KIS 어댑터 생성(sync 부분 — 토큰은 lazy).

        ⚠️ 실주문은 미검증(스캐폴딩) — 어댑터 내부 _LIVE_ORDER_ENABLED 로 차단됨.
        broker_type 이 DERIVATIVES_BROKERS(kis/hantu/korea)가 아니면 None.

        2026-09-05 — `asset_class` 를 어댑터까지 넘긴다. 종전에는 여기서 끊겨
        kr_options 인스턴스도 어댑터 안에서는 선물과 구분되지 않았고, 현재가가
        **선물 시세 TR** 로 나갔다(KisDerivativesBroker._is_option 참고).
        """
        bt = (broker_type or "").lower()
        if bt not in cls.DERIVATIVES_BROKERS:
            logger.warning(
                "[UnifiedRegistry] 선물옵션 미지원 broker=%s (KIS 계열만 지원)", broker_type)
            return None
        from app.adapters.kis_derivatives_broker import KisDerivativesBroker
        broker = KisDerivativesBroker(is_mock=is_mock, asset_class=asset_class)
        # sync 경로 — 자격만 심고 첫 호출에서 _ensure() 가 토큰 발급(lazy)
        broker.app_key = api_key or ""
        broker.app_secret = api_secret or ""
        broker.account_no = (account_no or "").replace("-", "")
        return broker

    @classmethod
    def get_adapter(
        cls,
        user_id: int,
        broker_type: str,
        account_no: str = "",
        is_mock: bool = True,
        api_key: Optional[str] = None,
        api_secret: Optional[str] = None,
        connection_type: str = "openapi",  # v15: "openapi" (REST/WS) | "ocx" (Bridge)
        asset_class: Optional[str] = None,  # 2026-07: 명시 자산군(선물옵션 라우팅용)
        instance_id: Optional[int] = None,  # 2026-09-07: 모의 캐시를 인스턴스별로 가른다
    ) -> Optional[Any]:
        """자산군에 맞는 어댑터 반환.

        v15 (2026-05-20) — 국내주식만 connection_type 지원:
          - "openapi" (기본): kiwoom_broker.py 등 REST/WS 어댑터
          - "ocx": KiwoomBridgeBroker (사용자 PC localhost:5000 Bridge)
        해외주식/코인은 connection_type 무시.

        2026-07 — asset_class 를 명시하면 그 자산군으로 라우팅한다(broker_type 으로만
        추론하면 kis/hantu 가 주식과 선물옵션을 구분 못 하기 때문). kr_futures/kr_options
        는 KIS 국내 선물옵션 어댑터로 라우팅(⚠️ 실주문 미검증 스캐폴딩).

        Stock: 캐시된 연결만 동기 반환 (없으면 None). 신규 연결은 get_adapter_async 사용.
        Crypto / Futures: 즉시 생성/반환 (REST 호출은 lazy).
        """
        # 명시 asset_class 우선(선물옵션) — 없으면 broker_type 으로 추론.
        if asset_class in cls.DERIVATIVES_ASSET_CLASSES:
            return cls._build_derivatives_adapter(
                broker_type, account_no, is_mock, api_key, api_secret, asset_class)
        ac = asset_class if asset_class else cls.asset_class_for(broker_type)
        bt = (broker_type or "").lower()
        try:
            if ac == "stock":
                key = _mock_cache_key(user_id, broker_type, account_no, instance_id)
                # mock 은 인증 불필요 — 즉시 생성 (개발/E2E 테스트용). state 유지 위해 캐싱.
                if bt == "mock":
                    from app.adapters.mock_broker import MockBroker
                    cached = _MOCK_ADAPTER_CACHE.get(key)
                    if cached is None or not isinstance(cached, MockBroker):
                        cached = MockBroker(is_mock=True)
                        _MOCK_ADAPTER_CACHE[key] = cached
                    return cached
                # ★두 방식이 모두 벽인 증권사는 어댑터를 만들지 않는다 (2026-09-10 · ㋐-2ᵃ²)★
                #   생성(POST /api/instances)은 이미 막았지만 그것은 **새 계좌**뿐이다.
                #   그 게이트가 생기기 전에 만들어진 계좌는 여기로 그대로 들어와,
                #   ct=="ocx" 이면 아래에서 `KiwoomBridgeBroker` 를 받아 갔다 —
                #   그 브릿지가 여는 것은 키움 OpenAPI+ 컨트롤 **한 벌**이고 어느
                #   증권사를 골랐는지는 전달되지 않는다(`STOCK_NO_ENDPOINT` 주석 실측).
                #   즉 고객 PC 에 키움 브릿지가 떠 있으면 삼성/미래에셋/대신/NH 계좌의
                #   주문이 **키움 계좌로 나갈 수 있었다.** 남은 openapi 경로도 주소가
                #   이름 조회 실패라 닿지 않는다. 대체 연결하지 않고 None 을 돌려준다.
                #   ★is_mock 도 함께 막는다★ 모의라도 실제로 도는 것은 키움 브릿지라
                #   「삼성증권이 된다」고 말하는 셈이다(§178). 생성 게이트도 is_mock 을
                #   보지 않는다 — 두 자리가 같은 규칙으로 말해야 한다.
                if bt in cls.STOCK_NO_ENDPOINT:
                    logger.error(
                        f"[UnifiedRegistry] 국내주식 '{broker_type}' 는 닿을 곳이 "
                        f"없습니다(앱키 주소 없음 · OCX 는 키움 컨트롤 한 벌) "
                        f"— 다른 증권사로 대체 연결하지 않습니다(오주문 방지)."
                    )
                    return None
                # v15 (2026-05-20): 하이브리드 — connection_type 따라 분기.
                # "ocx" → KiwoomBridgeBroker (사용자 PC Bridge HTTP proxy)
                # "openapi" (기본) → 기존 REST 어댑터 (kiwoom_broker / hantu_broker 등)
                ct = (connection_type or "openapi").lower()
                if ct == "ocx" and bt in cls.BRIDGE_OCX_BROKERS:
                    from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
                    if is_mock:
                        cached = _MOCK_ADAPTER_CACHE.get(key)
                        if cached is None or not isinstance(cached, KiwoomBridgeBroker):
                            cached = KiwoomBridgeBroker(is_mock=True)
                            _MOCK_ADAPTER_CACHE[key] = cached
                        return cached
                    # bridge_url 은 사용자 PC localhost:5000 (또는 ENV)
                    return KiwoomBridgeBroker(is_mock=is_mock)
                # openapi (기본) — REST 어댑터
                if is_mock:
                    adapter = broker_registry.create_adapter(broker_type)
                    if hasattr(adapter, "is_mock"):
                        adapter.is_mock = True
                    if hasattr(adapter, "connected"):
                        adapter.connected = True
                    return adapter
                return broker_registry.get_adapter(
                    user_id=user_id,
                    broker_type=broker_type,
                    account_no=account_no or f"{user_id}-default",
                    is_mock=is_mock,
                )
            if ac == "crypto":
                # ★모의(is_mock)는 실거래소로 보내지 않는다 (2026-08-17)★
                #   예전엔 is_mock 을 아예 보지 않고 실거래소 어댑터에 키를 주입했다.
                #   → 모의 인스턴스에서 실주문이 나갈 수 있었고, 코인 어댑터엔
                #     is_mock 속성이 없어 라이센스 게이트도 건너뛰었다. 자세한 배경은
                #     `PaperCryptoBroker` 독스트링 참고.
                if is_mock:
                    return _paper_crypto_broker(user_id)
                # sync 경로는 connect(async)를 못 하므로 키만 주입해 lazy 연결 유도.
                # 실주문(체결)은 async 경로(get_adapter_async)나 /api/crypto/order 사용 권장.
                adapter = get_crypto_exchange(broker_type)
                _inject_crypto_keys(adapter, api_key, api_secret)
                _mark_live(adapter)
                return adapter
            if ac in ("us_stock", "spot", "futures") and bt == "mock":
                # ★키 없는 모의투자(2026-10-28 · 토니)★ 해외주식은 어댑터를 못 만들어 주문이 500 이었고,
                #   글로벌 선물은 키 없는 CCXT 흉내(`mock-order-001`)가 «성공» 으로 보고됐다.
                return _paper_instance_broker(ac, user_id, broker_type, account_no, instance_id)
            if ac == "us_stock":
                # 2026-07: kis_us — 한국투자 계좌로 미국 주식 (사장 키 해외권한 확인됨)
                if bt == "kis_us":
                    from app.adapters.kis_overseas_broker import KisOverseasBroker
                    broker = KisOverseasBroker(is_mock=is_mock)
                    # sync 경로 — 자격만 심고 첫 호출에서 _ensure() 가 토큰 발급 (lazy)
                    broker.app_key = api_key or ""
                    broker.app_secret = api_secret or ""
                    broker.account_no = (account_no or "").replace("-", "")
                    return broker
                # ★모르는 id 를 Alpaca 로 떨어뜨리지 않는다 (2026-09-10)★
                #   US_STOCK_NO_ADAPTER 참고 — 고객의 IBKR/Schwab/TD 키가
                #   Alpaca API 로 나가던 자리다.
                if bt in cls.US_STOCK_NO_ADAPTER or bt not in cls.US_STOCK_BROKERS:
                    logger.error(
                        f"[UnifiedRegistry] 해외주식 '{broker_type}' 는 어댑터가 없습니다 "
                        f"— 다른 증권사로 대체 연결하지 않습니다(키 오전송 방지)."
                    )
                    return None
                # 해외주식 — 기본 Alpaca
                from app.adapters.alpaca_broker import AlpacaBroker
                broker = AlpacaBroker(is_mock=is_mock)
                # 연결은 async 만 — sync 경로는 lazy (실제 매매 시 _ensure_client 가 처리)
                broker._api_key = api_key or ""
                broker._api_secret = api_secret or ""
                broker.connected = True  # mock 또는 lazy
                return broker
            if ac == "spot":
                # 코인 현물 — SpotCCXTAdapter (defaultType=spot)
                from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
                # binance_spot → binance 로 매핑
                ex_id = broker_type.replace("_spot", "")
                # is_mock 전파(2026-07): 모의=testnet/인메모리, 실전=엄격(폴백 금지)
                return SpotCCXTAdapter(
                    exchange_id=ex_id,
                    api_key=api_key or "",
                    secret=api_secret or "",
                    is_mock=is_mock,
                )
            if ac == "futures":
                # CCXT 통합 — broker_type 을 ccxt id 로 변환 (binance_futures→binance 는
                # 어댑터 SUPPORTED_EXCHANGES 매핑이 처리)
                from app.adapters.ccxt_adapter import CCXTAdapter
                return CCXTAdapter(
                    exchange_id=broker_type,
                    api_key=api_key or "",
                    secret=api_secret or "",
                    is_mock=is_mock,
                )
        except Exception as e:
            logger.error(f"[UnifiedRegistry] 어댑터 조회 실패 {broker_type}/{ac}: {e}")
        return None

    @classmethod
    async def get_adapter_async(
        cls,
        user_id: int,
        broker_type: str,
        account_no: str = "",
        is_mock: bool = True,
        api_key: Optional[str] = None,
        api_secret: Optional[str] = None,
        connection_type: str = "openapi",  # v15: "openapi"(REST/WS) | "ocx"(Bridge)
        asset_class: Optional[str] = None,  # 2026-07: 명시 자산군(선물옵션 라우팅용)
        instance_id: Optional[int] = None,  # 2026-09-07: 모의 캐시를 인스턴스별로 가른다
    ) -> Optional[Any]:
        """비동기 어댑터 조회 — Stock 어댑터는 자동 연결.

        ScheduledStrategy 엔진 등 async 컨텍스트에서 사용.

        ★ v19 수정: 국내주식은 connection_type 을 존중한다 (이전엔 무조건 OCX Bridge 로
        라우팅해 OpenAPI(키 직접입력) 고객이 키를 넣어도 실거래가 안 됐음 — sync get_adapter
        와 동일하게 분기). "ocx" 만 KiwoomBridgeBroker, 기본 "openapi" 는 REST 어댑터.

        2026-07 — asset_class=kr_futures/kr_options 면 KIS 국내 선물옵션 어댑터로 라우팅
        후 토큰 발급까지 수행(⚠️ 실주문은 미검증 스캐폴딩 — 어댑터가 실 POST 차단).
        """
        # 명시 asset_class 우선(선물옵션) — 토큰 발급까지 async 로 수행.
        if asset_class in cls.DERIVATIVES_ASSET_CLASSES:
            broker = cls._build_derivatives_adapter(
                broker_type, account_no, is_mock, api_key, api_secret, asset_class)
            if broker is None:
                return None
            if is_mock:
                return broker  # 모의는 토큰 없이도 구조 반환(실주문은 차단됨)
            if api_key and api_secret:
                try:
                    await broker.ensure_token()
                except Exception as e:  # noqa: BLE001
                    logger.warning("[UnifiedRegistry] 선물옵션 토큰 발급 실패: %s", e)
            return broker
        ac = asset_class if asset_class else cls.asset_class_for(broker_type)
        bt = (broker_type or "").lower()
        ct = (connection_type or "openapi").lower()
        try:
            if ac == "stock":
                key = _mock_cache_key(user_id, broker_type, account_no, instance_id)
                # mock broker — 인증 불필요. state 유지 위해 캐싱.
                if bt == "mock":
                    from app.adapters.mock_broker import MockBroker
                    cached = _MOCK_ADAPTER_CACHE.get(key)
                    if cached is None or not isinstance(cached, MockBroker):
                        cached = MockBroker(is_mock=True)
                        _MOCK_ADAPTER_CACHE[key] = cached
                    return cached
                # ★두 방식이 모두 벽인 증권사는 어댑터를 만들지 않는다★ — sync 경로와 동일 규칙.
                #   (2026-09-10 · ㋐-2ᵃ² — 이미 만들어져 있던 계좌가 들어오는 자리다.)
                if bt in cls.STOCK_NO_ENDPOINT:
                    logger.error(
                        f"[UnifiedRegistry] 국내주식 '{broker_type}' 는 닿을 곳이 "
                        f"없습니다(앱키 주소 없음 · OCX 는 키움 컨트롤 한 벌) "
                        f"— 다른 증권사로 대체 연결하지 않습니다(오주문 방지)."
                    )
                    return None
                # connection_type=="ocx" 인 경우만 OCX Bridge (사용자 PC localhost Bridge).
                # 사용자 PC bridge 가 OCX 호출 → API 키 발급 불필요, 실주문 시 영웅문 PIN.
                if ct == "ocx" and bt in cls.BRIDGE_OCX_BROKERS:
                    from app.adapters.kiwoom_bridge_broker import KiwoomBridgeBroker
                    if is_mock:
                        cached = _MOCK_ADAPTER_CACHE.get(key)
                        if cached is None or not isinstance(cached, KiwoomBridgeBroker):
                            cached = KiwoomBridgeBroker(is_mock=True)
                            await cached.connect(account_no=account_no)
                            _MOCK_ADAPTER_CACHE[key] = cached
                        return cached
                    broker = KiwoomBridgeBroker(is_mock=is_mock)
                    # Bridge healthcheck — 가동 X 면 connect=False
                    ok = await broker.connect(account_no=account_no)
                    if not ok and not is_mock:
                        logger.warning(
                            "[UnifiedRegistry] %s Bridge 미가동 — 사용자 PC 에서 "
                            "`실행_키움.bat` 실행 필요", broker_type,
                        )
                    return broker
                # openapi (기본) — REST/WS 어댑터 (키 직접입력 → OAuth 토큰 발급)
                if is_mock:
                    # ★여기서 broker_registry 를 다시 import 하지 마라★ 함수 안 import 는
                    #   그 이름을 **함수 전체의 지역 변수**로 만든다. 그래서 이 분기를 타지
                    #   않는 실전(is_mock=False) 경로가 아래 421행에서
                    #   "cannot access local variable 'broker_registry'" 로 죽었다 —
                    #   즉 한투 실전 인스턴스는 어댑터 생성이 전면 불가였다(2026-09-07 실측,
                    #   출시 당일 실전 주문 검증에서 발견). 모듈 상단 import 를 그대로 쓴다.
                    # ⚠️ is_mock 을 생성자에 전파해야 base=MOCK_URL(openapivts:29443) 로 잡힌다.
                    #    create_adapter 를 is_mock 없이 부르면 HantuBroker(is_mock=False) 로 만들어져
                    #    self.base=실전(openapi:9443) 이 되고, 이후 adapter.is_mock=True 패치는
                    #    __init__ 에서 굳은 self.base 를 바꾸지 못한다 → 모의 앱키가 실전 도메인을
                    #    호출해 EGW02004("실전투자 도메인은 모의투자 앱키로 호출 불가")로 시세 0원·주문 거부.
                    adapter = broker_registry.create_adapter(broker_type, is_mock=True)
                    # 실제 KIS 모의투자 키가 있으면 모의 도메인으로 토큰 발급(엔진 경로도 즉시 사용 가능).
                    # 키가 없으면 로컬 목 취급(연결 표시만).
                    if api_key and api_secret and hasattr(adapter, "connect"):
                        try:
                            await adapter.connect(api_key, api_secret, normalize_kis_account_no(account_no))
                        except Exception as e:  # noqa: BLE001
                            logger.warning(f"[UnifiedRegistry] {broker_type} 모의투자 연결 실패: {e}")
                    if hasattr(adapter, "connected"):
                        adapter.connected = True
                    return adapter
                if not (api_key and api_secret):
                    logger.warning(
                        f"[UnifiedRegistry] {broker_type}(openapi) 자격증명 누락 — "
                        f"API 키 직접입력 방식은 인스턴스에 api_key/secret 필요 "
                        f"(또는 connection_type='ocx' 로 OCX 데스크톱 로그인 사용)"
                    )
                    return None
                # ★KIS 실전은 계좌번호 숫자 10자리가 아니면 어댑터를 만들지 않는다★
                #   (2026-10-28) 종전엔 빈 값을 `{uid}-default` 로 메워 `CANO=account_no[:8]`
                #   가 엉뚱한 글자를 잘라 썼다 — 거절이 아니라 **잘못된 계좌로** 나간다.
                _acct = account_no or ""
                if is_kis_openapi(broker_type, "openapi"):
                    _acct = normalize_kis_account_no(_acct)
                    _acct_err = kis_account_no_error(_acct, required=True)
                    if _acct_err:
                        logger.warning(
                            "[UnifiedRegistry] %s 실전 어댑터 생성 거부 — %s (user=%s)",
                            broker_type, _acct_err, user_id,
                        )
                        return None
                return await broker_registry.get_or_connect(
                    user_id=user_id,
                    broker_type=broker_type,
                    app_key=api_key,
                    app_secret=api_secret,
                    account_no=_acct or f"{user_id}-default",
                    is_mock=is_mock,
                )
            if ac == "crypto":
                # ★모의(is_mock)는 실거래소로 보내지 않는다★ — 위 sync 경로와 같은 이유.
                if is_mock:
                    return _paper_crypto_broker(user_id)
                # ★ 2026-07 수정: 이전엔 get_crypto_exchange 만 반환하고 connect 를
                # 하지 않아 API 키가 어댑터에 없어 실주문이 전부 401 이었다.
                # 키가 있으면 connect 수행(잔고 조회로 인증 검증).
                adapter = get_crypto_exchange(broker_type)
                _mark_live(adapter)
                if api_key and api_secret and not is_mock:
                    try:
                        ok = await adapter.connect(api_key, api_secret)
                        if not ok:
                            logger.warning(
                                f"[UnifiedRegistry] {broker_type} 코인 인증 실패 — "
                                f"API 키/시크릿/IP허용 확인 필요"
                            )
                    except Exception as e:  # noqa: BLE001
                        logger.error(f"[UnifiedRegistry] {broker_type} connect 실패: {e}")
                else:
                    _inject_crypto_keys(adapter, api_key, api_secret)
                return adapter
            if ac in ("us_stock", "spot", "futures") and bt == "mock":
                # ★키 없는 모의투자(2026-10-28 · 토니)★ 해외주식은 어댑터를 못 만들어 주문이 500 이었고,
                #   글로벌 선물은 키 없는 CCXT 흉내(`mock-order-001`)가 «성공» 으로 보고됐다.
                return _paper_instance_broker(ac, user_id, broker_type, account_no, instance_id)
            if ac == "us_stock":
                # 2026-07: kis_us — 한국투자 계좌로 미국 주식 (엔진 async 경로도 지원)
                if bt == "kis_us":
                    from app.adapters.kis_overseas_broker import KisOverseasBroker
                    broker = KisOverseasBroker(is_mock=is_mock)
                    ok = await broker.connect(api_key or "", api_secret or "",
                                              (account_no or "").replace("-", ""))
                    return broker if ok else None
                # ★모르는 id 를 Alpaca 로 떨어뜨리지 않는다 (2026-09-10)★ — sync 경로와 동일 규칙.
                if bt in cls.US_STOCK_NO_ADAPTER or bt not in cls.US_STOCK_BROKERS:
                    logger.error(
                        f"[UnifiedRegistry] 해외주식 '{broker_type}' 는 어댑터가 없습니다 "
                        f"— 다른 증권사로 대체 연결하지 않습니다(키 오전송 방지)."
                    )
                    return None
                from app.adapters.alpaca_broker import AlpacaBroker
                broker = AlpacaBroker(is_mock=is_mock)
                ok = await broker.connect(api_key or "", api_secret or "", account_no)
                return broker if ok else None
            if ac == "spot":
                from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter
                ex_id = broker_type.replace("_spot", "")
                # is_mock 전파(2026-07): 모의=testnet/인메모리, 실전=엄격(폴백 금지)
                return SpotCCXTAdapter(
                    exchange_id=ex_id,
                    api_key=api_key or "",
                    secret=api_secret or "",
                    is_mock=is_mock,
                )
            if ac == "futures":
                from app.adapters.ccxt_adapter import CCXTAdapter
                return CCXTAdapter(
                    exchange_id=broker_type,
                    api_key=api_key or "",
                    secret=api_secret or "",
                    is_mock=is_mock,
                )
        except Exception as e:
            logger.error(f"[UnifiedRegistry] 어댑터 생성 실패 {broker_type}/{ac}: {e}")
        return None

    @classmethod
    def supported_brokers(cls) -> dict:
        return {
            "stock": sorted(cls.STOCK_BROKERS),
            "us_stock": sorted(cls.US_STOCK_BROKERS),
            "crypto": sorted(cls.CRYPTO_BROKERS),
            "spot": sorted(cls.SPOT_BROKERS),
            "futures": sorted(cls.CCXT_BROKERS),
            # 국내 선물옵션(2026-07) — KIS 계열. ⚠️ 실주문 미검증 스캐폴딩.
            "kr_futures": sorted(cls.DERIVATIVES_BROKERS),
            "kr_options": sorted(cls.DERIVATIVES_BROKERS),
        }


unified_registry = UnifiedRegistry()
