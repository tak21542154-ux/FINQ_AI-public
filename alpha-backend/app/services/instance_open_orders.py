"""인스턴스 미체결(거래소에 걸려 있는) 주문 — 읽기 전용 정규화 한 벌.

★왜 이 파일이 필요한가(2026-09-16 · 조각 ᵒᵐᶜ-b¹ᵇ¹)★
접수 문구는 코인·해외주식·파생 주문을 낸 고객에게 「되돌리려면 거래소 앱에서
하세요」라고 말해 준다(`76ae8652c`). 그런데 **무엇이 걸려 있는지**를 이 제품 안에서
보여 주는 곳이 한 곳도 없었다 — 서버에 그 목록을 주는 라우트가 0개였고
(`/api/account/pending` 은 DB `Order` 표만 읽는데, 인스턴스 주문은 그 표에 행을
남기지 않는다), 화면의 「미체결」 표는 키움 브리지 국내주식 장부뿐이다
(`orderListState.ts:58`).

★어댑터가 실제로 할 수 있는 것만 지원한다(§178)★ 소스로 셌다 —
  · `crypto`  → `CryptoExchangeAdapter.get_open_orders()` (업비트·빗썸·코인원 구현 있음)
  · `spot`    → `SpotCCXTAdapter.get_orders()` = `fetch_open_orders`
  · `futures` → `CCXTAdapter.get_orders()` = `fetch_open_orders` (2026-09-17 조각
    ᵒᵐᶜ-b¹ᵇ² 로 **냈다** — 그 전까지는 메서드가 없어 이 자산군을 지원하지 않았다)
  · `us_stock` → `KisOverseasBroker.get_open_orders()` (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ 로
    **냈다** — `inquire-ccnl` 의 `CCLD_NCCS_DVSN=02`. Alpaca 는 여전히 없다:
    그 어댑터의 `get_orders` 는 `status=all`(체결·취소 포함)이고 예외를 `[]` 로
    삼켜, 미체결 목록으로 쓰면 「걸린 주문이 없다」는 거짓이 된다 — 안 쓴다.)
  · `stock`(국내주식) → `HantuBroker.get_open_orders()` (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ 로
    **냈다** — `inquire-daily-ccld` 의 `CCLD_DVSN=02`. ★한국투자 OpenAPI 연결에만
    있다★ 키움 OCX 브리지(`KiwoomBridgeBroker`)에는 그 메서드가 없어 라우트가
    `adapter_no_open_orders` 로 적는다 — 「걸린 주문이 없다」가 아니다.)
  · 국내 선물옵션 → 증권사 어댑터에 미체결 조회가 없다.
지원하지 않는 자산군은 「미체결 없음」이 아니라 **「여기서는 확인할 수 없다」**로
나간다. 둘을 뭉치면 걸려 있는 주문을 없는 것으로 읽게 만든다.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

#: 미체결 목록을 물어볼 수 있는 자산군 — 어댑터에 조회 메서드가 실제로 있는 것만.
SUPPORTED_ASSET_CLASSES = ("crypto", "spot", "futures", "us_stock", "stock")

#: 모의(`is_mock`)면 **제품 안 가상엔진**이 오는 자산군 — 거래소·증권사에 닿지 않는다.
#: `crypto` → `PaperCryptoBroker`(`unified_registry._paper_crypto_broker`) ·
#: `spot`/`futures` → `SpotCCXTAdapter`/`CCXTAdapter(is_mock=True)`(testnet·인메모리).
#: ★`stock`·`us_stock` 은 여기 없다★ 그 둘의 모의는 **KIS 모의투자(실제 서버)** 라
#: 미체결이 실재하고 API 키도 실제로 필요하다 — 라우트가 이미 진짜로 묻는다.
PAPER_ENGINE_ASSET_CLASSES = ("crypto", "spot", "futures")

#: 국내주식 **HTS(OCX) 연결 + 모의** 도 제품 안 가상엔진이다 — 증권사 id 로 가른다.
#:
#: ★폰이 이미 재서 쓰고 있는 값 한 벌이다★
#: (`alpha-mobile/src/lib/paperEngineAccount.ts` 의 `OCX_PAPER_ENGINE_BROKERS` ·
#: 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²). 폰은 서버가 **답한** 회에 그 판정을 쓰고 이 파일은 서버가
#: **답을 못 준** 회(주문 라우트의 `except`)에 쓴다 — 두 자리가 갈리면 같은 계좌가
#: 서로 다른 말을 듣는다.
#:
#: ★먼저 세고 적는다(2026-09-19 · 소스로 셌다 · 추측 0건)★
#:   ⑴ `UnifiedRegistry.get_adapter` 의 `ct == "ocx"` 갈래는 `is_mock` 이면
#:      `KiwoomBridgeBroker(is_mock=True)` 를 준다. 그 어댑터는 **브리지에 한 번도
#:      닿지 않는다** — 생성자가 `self._mock = MockBroker(is_mock=True)` 를 만들고
#:      `buy`·`sell`·`get_balance`·`cancel_order` 가 첫 줄에서 그 `_mock` 에 위임한다
#:      (`kiwoom_bridge_broker.py:70·204·228`). 고객 PC 의 영웅문·브리지는 꺼져 있어도
#:      된다.
#:   ⑵ 그래서 그 주문은 앱 「계좌 → 체결」 에 **정말로 뜬다**. `GET /api/account/executed`
#:      는 `getattr(rt.broker, "orders")` 가 비면 `rt.broker._mock.orders` 로 한 번 더
#:      묻는다(`routes/account.py:536`) — `KiwoomBridgeBroker` 에는 그 목록이 없지만
#:      그 `_mock` 은 `MockBroker` 라 가지고 있다.
#:
#: ★어댑터가 «생기는» 증권사만 적는다(§178)★ `UnifiedRegistry.BRIDGE_OCX_BROKERS`
#: 에서 `STOCK_NO_ENDPOINT`(삼성·미래에셋·대신·NH)를 뺀 값이다 — 그 넷은 ocx 갈래에
#: 닿기 **전에** `get_adapter` 가 `None` 을 돌려주므로(오주문 방지 게이트 ·
#: `unified_registry.py:321`) 제품 안 엔진이 받은 것이 아니다. 그 회는 여기서 거짓이라
#: 종전 문구 그대로다. ★목록이 헛돌지 않게 시험이 그 뺄셈을 다시 센다★
#: (`test_instance_open_orders` — 두 표가 움직이면 깨진다).
OCX_PAPER_ENGINE_BROKERS = (
    "kiwoom",
    "hantu", "kis", "koreainvestment", "korea",
    "ebest", "ls", "lssec",
    "toss", "db",
)


def is_paper_instance(
    asset_class: Any, broker_type: Any, is_mock: Any, connection_type: Any = None
) -> bool:
    """이 인스턴스는 «거래소에 닿지 않는» 모의투자인가.

    ★왜 «키 검사보다 먼저» 물어야 하나(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ)★
    모의투자 인스턴스는 API 키를 **애초에 쓰지 않는다**(무료체험 기본값이 모의다 —
    `instance_manager` 의 2026-07-11 정책). 그런데 라우트는 키부터 봤고, 키가 없으면
    `no_keys` 로 떨어져 고객 화면에 「거래소 API 키가 연결되어 있지 않아 미체결
    주문을 확인하지 못했습니다」가 적혔다. **세 가지가 한꺼번에 거짓이다(§178)** —
      · 키가 «없어서» 가 아니다(모의는 키를 안 쓴다).
      · 「확인하지 못했습니다」가 아니다. 모의 엔진은 주문을 낸 그 자리에서 체결/
        미체결을 확정하므로(`MockBroker._order` · `modify_order` 가 스스로 밝힌다)
        **걸려 있는 주문이 생길 수 없다.** 고객은 있을지도 모를 주문을 찾아 나선다.
      · 키를 넣으면 풀릴 것처럼 읽힌다 — 넣어도 안 풀린다.
    키움 OCX 브리지를 키 검사 앞에서 가른 것과 **같은 자리·같은 이유**다
    (조각 ᵒᵐᶜ-b¹ᵇ²ᶜ).

    ★키가 «있는» 모의 코인 계좌는 더 나빴다★ 라우트의 코인 갈래는 `is_mock` 을
    보지 않고 `get_crypto_exchange(exchange)` 로 **실거래소**에 키로 붙는다. 그래서
    모의투자 인스턴스 화면에 **실계좌에 걸린 진짜 주문**이 떴다. 같은 뒤집힘을
    잔고에서 이미 한 번 막았다(`mock_adapter` — 2026-09-05 조각 ㋿¹⁸⁹).
    """
    if not is_mock:
        return False
    ac = _text(asset_class).strip().lower()
    bt = _text(broker_type).strip().lower()
    if ac in PAPER_ENGINE_ASSET_CLASSES:
        return True
    if ac != "stock":
        return False
    # 국내주식은 «증권사가 mock» 일 때 제품 안 엔진(`MockBroker`)이다
    # (`unified_registry` — `bt == "mock"`). 한투 **openapi** 모의는 실제 KIS
    # 모의투자 서버다.
    if bt == "mock":
        return True
    # ★HTS(OCX) 연결의 모의도 제품 안 엔진이다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵝ)★
    #   위 `OCX_PAPER_ENGINE_BROKERS` 머리말의 실측이다. ★연결 방식을 «못 받은» 회는
    #   거짓이다(§178)★ 그 회는 종전처럼 KIS 모의투자로 읽힌다 — 부르는 쪽이 그 값을
    #   넘기기 시작할 때만 갈린다(기존 호출부는 한 글자도 안 바뀐다).
    if _text(connection_type).strip().lower() != "ocx":
        return False
    return bt in OCX_PAPER_ENGINE_BROKERS


#: 제품 안 가상엔진 중 **앱 「계좌 → 체결」 에 한 줄도 안 뜨는** 자산군.
#:
#: ★폰·PC 가 이미 센 값 한 벌이다(`alpha-mobile/src/lib/paperEngineAccount.ts` 의
#: `NO_EXECUTED_TAB_ASSET_CLASSES` · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ)★ 그 탭이 읽는
#: `GET /api/account/executed` 는 `getattr(rt.broker, "orders")` 가 **있는** 어댑터만
#: 합치는데(`routes/account.py`), 그 목록을 가진 어댑터는 `mock_broker.py` 하나다.
#: `spot`/`futures` 의 모의는 `SpotCCXTAdapter`/`CCXTAdapter(is_mock=True)` 라
#: `orders` 목록이 없다 — 그 둘만 그 탭에 **구조적으로 0건**이다.
NO_EXECUTED_TAB_ASSET_CLASSES = ("spot", "futures")


def paper_engine_executed_tab_shows(
    asset_class: Any, broker_type: Any, is_mock: Any, status: Any,
    connection_type: Any = None,
) -> bool:
    """이 모의 주문은 앱 「계좌 → 체결」 에 **정말로 뜨는가**.

    ★폰이 이미 재서 쓰고 있는 판정과 같은 한 벌이다★
    (`orderPlaceResult.mockOrderCheckLedgerPointsToExecuted` — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²).
    서로 다른 자리가 같은 사정을 다르게 말하면 둘 중 하나가 곧 거짓이 된다.

    셋을 **다 알아야** 참이다(§178 — 모르는 회는 종전 문구 그대로 둔다):
      · 제품 안 가상엔진이어야 한다(`is_paper_instance`). KIS 모의투자(모의 해외주식·
        한투 모의 국내주식)는 실제 서버로 나가고 그 탭에는 0건이다.
      · `spot`·`futures` 는 제품 안 엔진이어도 그 탭에 0건이다(위 상수).
      · **돌고 있어야** 한다. 멎은 인스턴스의 주문은 임시 broker 를 타고
        (`instances.py` — 「런타임 인스턴스 조회 — 없으면 임시 broker 생성」)
        위 합산이 `status == "running"` 만 훑으므로 그 탭에 **안 뜬다.**
    """
    if not is_paper_instance(asset_class, broker_type, is_mock, connection_type):
        return False
    ac = _text(asset_class).strip().lower()
    if ac in NO_EXECUTED_TAB_ASSET_CLASSES:
        return False
    return _text(status).strip().lower() == "running"


def paper_engine_stopped_has_no_ledger(
    asset_class: Any, broker_type: Any, is_mock: Any, status: Any,
    connection_type: Any = None,
) -> bool:
    """이 모의 주문은 **이 앱 어디에도** 안 뜨는가 — 멎은 제품 안 가상엔진 갈래.

    ★폰이 이미 재서 쓰고 있는 판정과 같은 한 벌이다★
    (`orderPlaceResult.mockStoppedOrderHasNoLedger` — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ).
    폰은 서버가 **답한** 회에 그 문장을 쓰고, 이 함수는 서버가 **답을 못 준** 회
    (주문 라우트의 `except` 갈래)에 같은 사실을 말하기 위한 것이다. 같은 계좌·같은
    사정을 두 자리가 다르게 말하면 둘 중 하나가 곧 거짓이 된다.

    ★`paper_engine_executed_tab_shows` 와 «반대» 가 아니다(§178)★ 그 함수가 거짓인
    회에는 ⑴ 멎은 제품 안 엔진, ⑵ `spot`·`futures`, ⑶ KIS 모의투자, ⑷ 실계좌,
    ⑸ 모르는 회가 **모두** 섞여 있다. 그중 ⑴ 만이 「가리킬 곳이 아예 없다」이고,
    나머지는 저마다 다른 곳을 가리킨다(⑵⑶ 은 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ 의 남은 몫이다).
    그래서 이 판정을 따로 둔다.

    셋을 **다 알아야** 참이다:
      · 제품 안 가상엔진이어야 한다(`is_paper_instance`).
      · `spot`·`futures` 는 아니다 — 그 둘은 **도는 회에도** 그 탭에 0건이라
        「멎어 있어서」가 사유가 아니다. 거짓 사유를 적지 않는다.
      · **멎은 것이 확인돼야** 한다. `status` 가 비었거나 없으면 모르는 회이므로
        거짓이다 — 모르는데 「멎어 있어」라고 적으면 없는 사실을 주장하는 것이다.
    """
    if not is_paper_instance(asset_class, broker_type, is_mock, connection_type):
        return False
    ac = _text(asset_class).strip().lower()
    if ac in NO_EXECUTED_TAB_ASSET_CLASSES:
        return False
    st = _text(status).strip().lower()
    if not st:
        return False
    return st != "running"


def paper_ccxt_no_ledger(
    asset_class: Any, broker_type: Any, is_mock: Any
) -> bool:
    """이 모의 주문은 **「계좌 → 체결」 에 영영 0건**인 현물·선물 갈래인가.

    ★왜 따로 두나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★ 모의 갈래의 꼬리 넷 중 셋은
    `paper_engine_executed_tab_shows`(도는 제품 안 엔진) · `kis_paper_open_orders_
    panel_answers`(KIS 모의) · `paper_engine_stopped_has_no_ledger`(멎은 제품 안 엔진)
    가 가른다. 그 셋이 **모두 거짓**인 모의 계좌가 하나 남아 있었다 —
    `spot`·`futures` 모의다. 그 둘은 제품 안 가상엔진이어도(`is_paper_instance` 참)
    어댑터에 `orders` 목록이 없어 **도는 회에도** 그 탭에 0건이고
    (`NO_EXECUTED_TAB_ASSET_CLASSES`), 그래서 위 두 판정이 일부러 뺀 자리다.
    남은 그 회가 받던 꼬리는 `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 …
    확인해 주세요」)이었는데, 그 두 장부는 이 계좌에서 **언제나 0건**이다 —
      · 「계좌 → 체결」 은 `orders` 목록을 가진 어댑터(=`mock_broker.py`)만 합친다
        (`routes/account.py`). `SpotCCXTAdapter`·`CCXTAdapter` 에는 그 목록이 없다.
      · 「미체결」 은 `Order(PENDING)` 장부인데 이 경로가 행을 한 건도 안 남긴다.
    고객은 확인하러 가서 빈 목록 둘을 보고 「안 나갔구나」로 읽고 같은 주문을 한 번
    더 냈다 — 이 꼬리들이 막으려던 바로 그 실패다.

    ★가리킬 곳은 하나 있다★ 「주문 → 정정/취소」 탭의 「거래소 미체결 주문」 칸이다.
    라우트는 이제 `is_paper and not adapter_is_sandbox(adapter)` 만 `mock_adapter` 로
    막으므로(`routes/instances.py`), 키가 있고 거래소가 sandbox 를 지원하는 모의
    현물·선물은 그 칸이 **testnet 에 진짜로 묻는다.** 폰이 그 사정을 이미
    `paperEngineNoLedgerText` 로 적는다(`alpha-mobile/src/lib/orderPlaceResult.ts`).

    ★«붙었는가» 는 여기서 모른다(§178)★ 주문이 예외로 끝난 자리라 `sandbox` 도
    `filled` 도 잰 적이 없다. 그래서 이 판정은 **붙었는지를 가르지 않는다** — 폰이
    그 둘을 못 받은 회에 쓰는 문장(`paperEngineNoLedgerText(assetClass)` 한 인자
    갈래)과 **같은 말**을 할 뿐이다. 잰 적 없는 것을 단정하지 않는다.

    ★모르면 거짓이다★ 제품 안 가상엔진이 아니거나 자산군이 비면 거짓이다.
    """
    if not is_paper_instance(asset_class, broker_type, is_mock):
        return False
    return _text(asset_class).strip().lower() in NO_EXECUTED_TAB_ASSET_CLASSES


#: KIS 모의투자 중 「주문 → 정정/취소」 탭의 「증권사 미체결 주문」 칸이 **정말로
#: 답하는** 연결 — (자산군 → 증권사 id). 어댑터에 `get_open_orders` 가 실제로 있는
#: 것만 적는다(§178 — 없는 곳을 짚으면 고객이 빈 칸을 보고 「안 나갔구나」로 읽는다).
#:   · `stock`    → `HantuBroker.get_open_orders`(KIS `inquire-daily-ccld` · CCLD_DVSN=02).
#:     `broker_registry.BROKER_MAP` 에서 그 클래스를 받는 별칭이 이 넷이다.
#:   · `us_stock` → `KisOverseasBroker.get_open_orders`(KIS `inquire-ccnl`).
#:     Alpaca 는 여기 **없다** — 그 어댑터의 `get_orders` 는 미체결 목록이 아니라
#:     라우트가 `adapter_no_open_orders` 로 답한다(위 머리말의 실측).
KIS_PAPER_OPEN_ORDERS_BROKERS = {
    "stock": ("hantu", "kis", "korea", "koreainvestment"),
    "us_stock": ("kis_us",),
}


def kis_paper_open_orders_panel_answers(
    asset_class: Any, broker_type: Any, is_mock: Any, connection_type: Any = None
) -> bool:
    """이 KIS 모의 주문은 「증권사 미체결 주문」 칸이 **정말로 답하는** 회인가.

    ★폰이 이미 재서 쓰고 있는 갈래와 같은 자리다★
    (`orderPlaceResult.kisPaperOrderCheckPointsToPanel` → `kisPaperOrderCheckText`).
    폰은 서버가 **답한** 회에 그 문장을 쓰고, 이 판정은 서버가 **답을 못 준** 회
    (주문 라우트의 `except` 갈래)에 같은 곳을 짚기 위한 것이다.

    ★왜 필요한가(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ)★ KIS 모의투자(모의 해외주식·한투 모의 국내주식)는
    **제품 안 가상엔진이 아니다** — 실제 KIS 모의투자 서버로 주문이 나간다. 그래서
    `is_paper_instance` 가 거짓이고, 여태 이 회가 받은 꼬리는 `MOCK_ORDER_ERROR_TAIL`
    (「체결·미체결 내역과 잔고를 … 확인해 주세요」)이었다. 그런데 그 둘은 **이 계좌에서
    언제나 0건**이다 —
      · 앱 「계좌 → 체결」 은 `getattr(rt.broker, "orders")` 가 있는 어댑터만 합치는데
        (`routes/account.py`) 그 목록을 가진 것은 `mock_broker.py` 하나다.
      · 「미체결」 표는 `Order(PENDING)` 장부인데 이 경로가 행을 한 건도 안 남긴다.
    걸려 있는 주문이 **실재하는** 곳은 `GET /api/instances/{id}/open-orders` 가 증권사에
    직접 묻는 칸 하나뿐이고, 그 칸은 인스턴스가 멎어 있어도 답한다(임시 어댑터를 짓는다).

    ★답하지 «못하는» 연결은 가른다★ 아래 셋은 그 칸이 답하지 않으므로 거짓이다.
      · 제품 안 가상엔진(`is_paper_instance`) — 그쪽은 다른 판정 둘이 본다.
      · 어댑터에 조회가 없는 증권사(위 표에 없는 id). Alpaca 모의가 여기 든다.
      · 국내주식 **키움 OCX 브리지**(`connection_type == "ocx"`) — 라우트가 키 검사보다
        먼저 `adapter_no_open_orders` 로 답한다(`routes/instances.py`). 그 브리지에는
        미체결 조회 메서드가 0개다.

    ★모르면 말하지 않는다(§178)★ 자산군·증권사가 비어 있으면 거짓이다.
    """
    if not is_mock:
        return False
    ac = _text(asset_class).strip().lower()
    brokers = KIS_PAPER_OPEN_ORDERS_BROKERS.get(ac)
    if not brokers:
        return False
    # 제품 안 가상엔진(`stock` + 증권사 `mock` · HTS(OCX) 모의)은 이 갈래가 아니다.
    if is_paper_instance(asset_class, broker_type, is_mock, connection_type):
        return False
    if _text(broker_type).strip().lower() not in brokers:
        return False
    if ac == "stock" and _text(connection_type).strip().lower() == "ocx":
        return False
    return True


def live_open_orders_panel_answers(
    asset_class: Any, broker_type: Any, is_mock: Any, connection_type: Any = None,
    has_keys: Any = None,
) -> bool:
    """이 **실계좌** 주문은 「증권사 미체결 주문」 칸이 **정말로 답하는** 회인가.

    ★왜 필요한가(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′)★ 실계좌 꼬리
    (`order_error_text.ORDER_ERROR_TAIL`)는 「미체결 목록과 체결내역을 반드시 확인해
    주세요」 라고 말한다. 그런데 그 두 장부는 실계좌에서 **구조적으로 언제나 0건**이다 —
      · 「미체결」 은 DB `Order(PENDING)` 장부인데 그 행을 만드는 곳은
        `api/routes/order.py` 의 `/api/order/buy`·`/sell` 한 곳뿐이고, 폰·PC 어느
        화면도 그 둘을 부르지 않는다(인스턴스 주문은 `POST /{id}/order` 로 간다).
      · 앱 「계좌 → 체결」 합산은 `getattr(rt.broker, "orders")` 가 **있는** 어댑터만
        훑는데(`api/routes/account.py`), 그 목록을 가진 어댑터는 `mock_broker.py`
        하나다 — 실계좌 broker 에는 그 속성이 0개다.
    즉 **실자금 주문**이 나갔는지 모르는 회에, 고객을 빈 목록 둘로 보내고 있었다.
    거기서 「안 나갔구나」로 읽고 같은 주문을 한 번 더 내면 **실자금 이중 체결**이다 —
    이 꼬리가 막으려던 바로 그 실패이고, 모의 갈래 셋은 이미 갈라 두었는데
    (`MOCK_RUNNING`·`MOCK_STOPPED`·`KIS_PAPER`) 정작 돈이 나가는 갈래만 남아 있었다.

    걸려 있는 주문이 **실재하는** 곳은 `GET /api/instances/{id}/open-orders` 가 증권사에
    직접 묻는 「주문 → 정정/취소」 탭의 「증권사 미체결 주문」 칸 하나뿐이고, 그 칸은
    인스턴스가 멎어 있어도 답한다(라우트가 임시 어댑터를 짓는다).

    ★모의 갈래와 **같은 표**를 쓴다(§178)★ `KIS_PAPER_OPEN_ORDERS_BROKERS` 가 센 것은
    「그 증권사 어댑터에 `get_open_orders` 가 있다」 는 **어댑터의 사실**이라 모의·실계좌가
    갈리지 않는다(`broker_registry.BROKER_MAP` 은 같은 클래스를 돌려준다). 표를 새로
    만들면 두 벌이 곧 어긋난다.

    ★이 회차가 «센 것만» 참이다(§178)★ 코인(`crypto`)·현물·선물(`spot`/`futures`)은
    라우트가 같은 칸을 답하지만 어댑터를 짓는 길이 달라(키 유무·ccxt sandbox) 따로
    세야 한다 — 안 센 것을 참이라 하지 않는다. 그 회는 종전 꼬리 그대로다.

    ★답하지 «못하는» 연결은 가른다★
      · 모의(`is_mock`) — 그쪽은 판정 셋이 따로 본다.
      · 어댑터에 조회가 없는 증권사(위 표에 없는 id). 키움·대신·NH·이베스트가 여기 든다.
      · 국내주식 **키움 OCX 브리지**(`connection_type == "ocx"`) — 라우트가
        `adapter_no_open_orders` 로 답한다. 그 브리지에는 미체결 조회 메서드가 0개다.

    ★모르면 말하지 않는다(§178)★ 자산군·증권사가 비어 있으면 거짓이다.
    """
    if is_mock:
        return False
    if has_keys is False:
        return False
    ac = _text(asset_class).strip().lower()
    brokers = KIS_PAPER_OPEN_ORDERS_BROKERS.get(ac)
    if not brokers:
        return False
    if _text(broker_type).strip().lower() not in brokers:
        return False
    if ac == "stock" and _text(connection_type).strip().lower() == "ocx":
        return False
    return True


#: 글로벌 거래소 자산군 — 어댑터가 `ccxt` 로 서고 `get_orders`(=`fetch_open_orders`)
#: 로 미체결을 답한다(`spot` → `SpotCCXTAdapter` · `futures` → `CCXTAdapter`).
CCXT_ASSET_CLASSES = ("spot", "futures")


def live_ccxt_open_orders_panel_answers(
    asset_class: Any, is_mock: Any, has_keys: Any, adapter: Any
) -> bool:
    """이 **실계좌 현물·선물** 주문은 「증권사 미체결 주문」 칸이 답하는 회인가.

    ★왜 따로 두나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ)★ 바로 위
    `live_open_orders_panel_answers` 는 **증권사 표**(`KIS_PAPER_OPEN_ORDERS_BROKERS`)로
    가른다 — 국내·해외주식은 「그 증권사 어댑터에 `get_open_orders` 가 있는가」가
    전부이기 때문이다. 글로벌 거래소는 그 표로 못 가른다: 어댑터를 짓는 길이
    `UnifiedRegistry` → `ccxt` 이고, **ccxt 가 그 거래소를 아는지**까지 지나야 한다.
    앞 조각이 「안 센 것을 참이라 하지 않는다」며 남겨 둔 자리이고, 이 조각이 센다.

    ★센 것(2026-09-19 · 소스로 셌다 · 추측 0건)★ 실계좌(`is_mock=False`) 현물·선물이
    `GET /api/instances/{id}/open-orders` 에서 지나는 문은 넷뿐이다 —
      ⑴ `SUPPORTED_ASSET_CLASSES` — `spot`·`futures` 둘 다 들어 있다.
      ⑵ `is_paper_instance` — 실계좌라 거짓이다(모의 갈래로 안 샌다).
      ⑶ `has_keys` — 키가 없으면 `no_keys` 로 답한다. 그 회에 「거기서 확인하세요」는
         거짓이다(칸이 사유 문장만 낸다).
      ⑷ `getattr(adapter, "_mock", False)` — 참이면 `mock_adapter` 로 답한다.
    그리고 ⑷ 는 **주문을 방금 받은 그 어댑터가 스스로 낸 값**으로 직접 볼 수 있다.
    `SpotCCXTAdapter`·`CCXTAdapter` 는 `_mock = not CCXT_AVAILABLE or not api_key` 로
    서고, 실전(`is_mock=False`)이면 **생성자가 엄격**하다 — ccxt 미설치·ccxt 가 모르는
    거래소 id·키 누락이면 그 자리에서 예외다(`spot_ccxt_adapter.py:74~79` ·
    `ccxt_adapter.py:81~88`). 즉 이 객체가 손에 있고 `_mock` 이 `False` 면 **그 셋이
    전부 통과했다는 뜻**이라, 거래소 id 표를 따로 짓지 않아도 된다(표를 새로 만들면
    ccxt 판이 올라간 날 둘이 어긋난다).

    ★이 갈래는 라우트의 `except` 가 «실제로 닿는» 자리다(§178)★ 국내 코인 어댑터
    셋과 달리 두 ccxt 어댑터의 `create_order` 는 예외를 **되던진다**
    (`ccxt_adapter.py` — `except Exception as e: logger.error(...); raise`). 그래서
    타임아웃·거래소 오류가 주문 라우트의 `except` 로 그대로 올라온다.

    ★모르면 말하지 않는다(§178)★
      · `adapter` 가 `_mock` 속성을 아예 안 가진 종류면 거짓이다(`is False` 로 본다) —
        그 회는 이 판정이 센 어댑터가 아니다.
      · `get_orders` 를 못 가진 객체도 거짓이다. 라우트가 `adapter_no_open_orders` 로
        답하는 회를 「거기서 확인하세요」로 보내지 않는다.
      · `has_keys` 는 **참이어야** 한다. `None`(모름)은 거짓이다 — 모르는데 짚으면
        키 없는 계좌가 사유 문장뿐인 칸으로 간다.
    """
    if is_mock:
        return False
    if has_keys is not True:
        return False
    if _text(asset_class).strip().lower() not in CCXT_ASSET_CLASSES:
        return False
    if getattr(adapter, "_mock", None) is not False:
        return False
    return callable(getattr(adapter, "get_orders", None))


#: 국내 코인 거래소 자산군 — 어댑터는 `crypto_factory.get_crypto_exchange` 가 짓고
#: `get_open_orders` 로 미체결을 답한다(`upbit`·`bithumb`·`coinone` 셋 전부 갖고 있다).
CRYPTO_ASSET_CLASSES = ("crypto",)


def live_crypto_open_orders_panel_answers(
    asset_class: Any, is_mock: Any, has_keys: Any, adapter: Any = None
) -> bool:
    """이 **실계좌 코인** 주문은 「거래소 미체결 주문」 칸이 답하는 회인가.

    ★왜 또 따로 두나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★ 위 두 판정이 못 세고
    남겨 둔 마지막 자산군이다. `live_open_orders_panel_answers` 는 **증권사 표**로
    가르고(코인은 그 표에 없다), `live_ccxt_open_orders_panel_answers` 는 어댑터의
    `_mock`·`get_orders` 로 가른다(국내 코인 어댑터에는 그 둘이 없다 — 이름이
    `get_open_orders` 다). 안 센 것을 참이라 하지 않아 여태 종전 꼬리였다.

    ★센 것(2026-09-19 · 소스로 셌다 · 추측 0건)★ 실계좌(`is_mock=False`) 코인이
    `GET /api/instances/{id}/open-orders` 에서 지나는 문은 넷뿐이다 —
      ⑴ `SUPPORTED_ASSET_CLASSES` — `crypto` 가 들어 있다.
      ⑵ `is_paper_instance` — 실계좌라 거짓이다(모의 갈래로 안 샌다).
      ⑶ `has_keys` — 키가 없으면 `no_keys` 로 답한다. 그 회에 「거기서 확인하세요」는
         거짓이다(칸이 사유 문장만 낸다).
      ⑷ `getattr(adapter, "get_open_orders", None)` — 없으면 `adapter_no_open_orders`.
         `get_crypto_exchange` 가 돌려주는 셋(`UpbitAdapter`·`BithumbAdapter`·
         `CoinoneAdapter`)은 **전부** 그 메서드를 갖고 있다.
    그 칸은 인스턴스가 멎어 있어도 답한다(라우트가 임시 어댑터를 짓는다).

    ★어댑터를 «받은 회» 에는 그것도 본다(§178)★ 주문을 방금 받은 객체가 손에 있으면
    ⑷ 를 추측하지 않고 직접 본다. 인스턴스가 멎어 있어 라우트가 임시로 지을 회
    (`adapter=None`)는 위 표대로 참이다 — 같은 팩토리가 같은 클래스를 돌려준다.

    ★모르면 말하지 않는다(§178)★ 모의는 거짓이고, `has_keys` 는 **참이어야** 한다
    (`None`=모름은 거짓이다 — 모르는데 짚으면 키 없는 계좌가 사유 문장뿐인 칸으로 간다).
    """
    if is_mock:
        return False
    if has_keys is not True:
        return False
    if _text(asset_class).strip().lower() not in CRYPTO_ASSET_CLASSES:
        return False
    if adapter is not None and not callable(getattr(adapter, "get_open_orders", None)):
        return False
    return True


#: 모의(`is_mock`)여도 **거래소 testnet 에 주문이 진짜로 걸리는** 자산군.
#: `spot`·`futures` 의 모의 어댑터는 키가 있고 거래소가 sandbox 를 지원하면
#: `set_sandbox_mode(True)` 로 붙어 **실제 testnet 서버**에 주문을 낸다
#: (`ccxt_adapter.py` · `spot_ccxt_adapter.py` — 실서버에는 어떤 경우에도 안 나간다).
#: 그 계좌에 지정가를 걸어 둔 고객에게 「모의 계좌라 거래소에 걸린 주문이 없습니다」는
#: **거짓**이다 — 걸려 있는 주문을 없는 것으로 읽고 한 번 더 내게 만든다(§178).
#: ★`crypto` 는 여기 없다★ 그 모의는 제품 안 `PaperCryptoBroker` 라 거래소에 안 닿는다.
PAPER_TESTNET_ASSET_CLASSES = ("spot", "futures")


def paper_may_reach_testnet(asset_class: Any, is_mock: Any, has_keys: Any) -> bool:
    """이 모의 인스턴스는 «물어볼 곳이 있을 수 있는가» — 묻지 않고 단정하지 않기 위한 문.

    True 여도 «걸린 주문이 있다»는 뜻이 아니다. 어댑터를 지어 보고 그것이 정말
    sandbox 로 붙었는지(`adapter_is_sandbox`)를 다시 물어야 한다 — 거래소가 sandbox 를
    지원하지 않으면 어댑터는 인메모리 mock 으로 강등되고, 그때는 종전대로
    `mock_adapter` 가 참이다.

    키가 없으면 False — 모의 어댑터는 키 없이 인메모리로만 돈다(`_mock = not api_key`).
    """
    if not is_mock or not has_keys:
        return False
    return _text(asset_class).strip().lower() in PAPER_TESTNET_ASSET_CLASSES


def adapter_is_sandbox(adapter: Any) -> bool:
    """어댑터가 «sandbox(testnet) 로 붙었다»고 **스스로 낸 값**인가.

    ★`is True` 로 엄격히 본다★ 이 값이 모의 인스턴스를 실서버에 묻지 않게 막는
    마지막 문이다. 속성이 없는 옛 어댑터·다른 종류의 어댑터는 «모른다» 이므로
    False — 모르면 묻지 않는다.
    """
    return getattr(adapter, "is_sandbox", False) is True


def adapter_sandbox_state(adapter: Any) -> Optional[bool]:
    """어댑터가 sandbox 로 붙었는가 — **모르는 회를 `False` 와 갈라서** 답한다.

    ★위 `adapter_is_sandbox` 와 쓰임이 다르다★ 그것은 «실서버에 물어도 되는가» 를
    막는 **문**이라 모르면 무조건 `False` 다. 이 함수는 그 사실을 **고객 화면에
    옮겨 적기 위한** 것이라, 모르는 회를 `False` 로 적으면 앱이 「이 계좌는 거래소에
    닿지 못했습니다」 를 **재 본 적도 없이** 단정하게 된다(§178).

    · `True`  — 이 어댑터는 거래소 testnet 에 붙었다(CCXT `set_sandbox_mode` 성공).
    · `False` — 붙지 못했다고 **어댑터가 스스로 적었다**(미지원 → 인메모리 강등).
    · `None`  — 그 속성이 없는 종류의 어댑터다(KIS·업비트·MockBroker 등). 모른다.
    """
    value = getattr(adapter, "is_sandbox", None)
    return value if isinstance(value, bool) else None


def _num(value: Any) -> float:
    """숫자로 읽히면 float, 아니면 0.0. 문자열 수량을 주는 거래소가 있다."""
    try:
        if value is None or isinstance(value, bool):
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def normalize_crypto_open_order(order: Any) -> Dict[str, Any]:
    """국내 거래소 어댑터의 `CryptoOpenOrder` 한 줄 → 화면이 읽는 모양."""
    return {
        "order_id": _text(getattr(order, "order_id", "")),
        "symbol": _text(getattr(order, "market", "")),
        "side": _text(getattr(order, "side", "")).lower(),
        "order_type": _text(getattr(order, "ord_type", "")).lower(),
        "price": _num(getattr(order, "price", 0)),
        "quantity": _num(getattr(order, "volume", 0)),
        "remaining_quantity": _num(getattr(order, "remaining_volume", 0)),
        "created_at": _text(getattr(order, "created_at", "")),
        "state": _text(getattr(order, "state", "")),
    }


def normalize_ccxt_open_order(order: Any) -> Optional[Dict[str, Any]]:
    """ccxt 통합 주문 dict 한 줄 → 같은 모양. dict 가 아니면 `None`(버린다).

    ★남은 수량을 지어내지 않는다★ ccxt 는 `remaining` 을 안 싣는 거래소가 있다.
    그때는 `amount - filled` 로 **셀 수 있을 때만** 채우고, 둘 다 없으면 주문수량을
    그대로 둔다(0 으로 적으면 「다 체결됐다」는 거짓이 된다).
    """
    if not isinstance(order, dict):
        return None
    amount = _num(order.get("amount"))
    remaining = order.get("remaining")
    if remaining is None:
        filled = order.get("filled")
        remaining = amount - _num(filled) if filled is not None else amount
    return {
        "order_id": _text(order.get("id")),
        "symbol": _text(order.get("symbol")),
        "side": _text(order.get("side")).lower(),
        "order_type": _text(order.get("type")).lower(),
        "price": _num(order.get("price")),
        "quantity": amount,
        "remaining_quantity": max(0.0, _num(remaining)),
        "created_at": _text(order.get("datetime")),
        "state": _text(order.get("status")) or "open",
    }


def normalize_kis_overseas_open_order(order: Any) -> Optional[Dict[str, Any]]:
    """KIS 주식(해외 `inquire-ccnl` · 국내 `inquire-daily-ccld`) 한 줄 → 같은 모양.

    ★두 TR 을 한 함수가 읽는다(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ)★ 국내·해외가 쓰는 칸
    이름이 겹치거나(`odno`·`pdno`·`sll_buy_dvsn_cd`·`ord_qty`·`ord_unpr`·`ord_dt`·
    `ord_tmd`·`prcs_stat_name`) 한쪽에만 있는 접두사 꼴이라(`ft_*`·`rmn_qty`)
    후보 목록으로 고르면 갈래를 나눌 것이 없다. 두 벌로 두면 한쪽만 낡는다.

    ★필드 이름을 새로 짓지 않았다★ `odno`·`ft_ord_qty`·`ft_ccld_qty`·
    `ft_ord_unpr3`·`prcs_stat_name` 은 같은 어댑터의 `get_order_fills` 가 이미
    읽는 이름이고, `sll_buy_dvsn_cd`(01 매도 / 02 매수)는 `hantu_broker` ·
    `kis_derivatives_broker` 가 이미 같은 뜻으로 읽는다.

    ★남은 수량을 지어내지 않는다(ccxt 갈래와 같은 규칙)★ 미체결수량(`nccs_qty`)을
    주는 배포가 있고 안 주는 배포가 있다. 없으면 `주문수량 - 체결수량` 으로 **셀 수
    있을 때만** 채우고, 체결수량조차 없으면 주문수량을 그대로 둔다 — 0 으로 적으면
    「다 체결됐다」가 되어 고객이 걸려 있는 주문을 없는 것으로 읽는다.

    ★거래시각을 지어내지 않는다★ `ord_dt`·`ord_tmd` 가 둘 다 있을 때만 잇는다.
    """
    if not isinstance(order, dict):
        return None

    def pick(*keys: str) -> Any:
        for k in keys:
            v = order.get(k)
            if v not in (None, ""):
                return v
        return None

    qty = _num(pick("ft_ord_qty", "ord_qty"))
    left = pick("nccs_qty", "rmn_qty", "ord_psbl_qty")
    if left is None:
        filled = pick("ft_ccld_qty", "ccld_qty", "tot_ccld_qty")
        left = qty - _num(filled) if filled is not None else qty
    side_cd = _text(pick("sll_buy_dvsn_cd"))
    side = "sell" if side_cd == "01" else ("buy" if side_cd == "02" else "")
    d, t = _text(pick("ord_dt")), _text(pick("ord_tmd"))
    return {
        "order_id": _text(pick("odno")),
        "symbol": _text(pick("pdno", "ovrs_pdno")),
        "side": side,
        # ★주문구분을 지어내지 않는다★ 미국 주문은 이 어댑터가 전부 지정가로 낸다
        #   (`_place` — ORD_DVSN "00"). 응답이 이름을 주면 그것을 쓴다.
        "order_type": _text(pick("ord_dvsn_name", "sll_buy_dvsn_cd_name")).lower(),
        "price": _num(pick("ft_ord_unpr3", "ord_unpr")),
        "quantity": qty,
        "remaining_quantity": max(0.0, _num(left)),
        "created_at": f"{d} {t}".strip() if (d and t) else d,
        "state": _text(pick("prcs_stat_name", "rvse_cncl_dvsn_name")) or "open",
    }


def normalize_open_orders(raw: Any, *, source: str) -> List[Dict[str, Any]]:
    """어댑터 응답 → 화면이 읽는 줄 목록. 목록이 아니면 빈 목록.

    `source`: "crypto" (dataclass) · "ccxt" (dict) · "kis_overseas"/"kis_domestic" (dict)
    """
    if not isinstance(raw, (list, tuple)):
        return []
    fn = {
        "crypto": normalize_crypto_open_order,
        "kis_overseas": normalize_kis_overseas_open_order,
        # 국내주식도 같은 함수를 쓴다 — 칸 이름 후보에 국내 꼴이 함께 들어 있다.
        "kis_domestic": normalize_kis_overseas_open_order,
    }.get(source, normalize_ccxt_open_order)
    rows: List[Dict[str, Any]] = []
    for item in raw:
        row = fn(item)
        if row is not None:
            # 취소·정정 라우트(`POST /{id}/cancel|modify`)의 `order_no` 와 같은 값 — 별칭(WO-B5).
            row.setdefault("order_no", row.get("order_id", ""))
            rows.append(row)
    return rows


#: 사유 한 줄의 길이 상한 — 화면 한 줄에 서야 한다(넘으면 잘라 「…」).
_REASON_DETAIL_MAX = 120

#: 사유에서 **지워야 하는** 것 — 키가 섞여 나올 수 있는 꼴.
#:   ⑴ URL(질의문자열에 키가 붙는다) ⑵ 24자 이상 이어지는 키 같은 토큰.
#:
#: ★★⑵ 는 2026-10-04 까지 ⟪한 번도 맞지 않았다⟫ — 바이트로 확인했다★★
#:   이 줄의 양 끝에 단어 경계(`\b`)가 아니라 ★바이트 0x08(백스페이스) 문자 둘★이
#:   박혀 있었다(raw 문자열이라 `\b` 두 글자로 적어야 그 뜻이 된다). 예외 문구에
#:   0x08 이 들어오는 일은 없으니 이 정규식은 ⟪무엇과도 안 맞았고⟫, 그래서
#:   `safe_error_detail` 은 URL 만 지우고 ★긴 토큰(App Key·Secret·access token)을
#:   한 글자도 지우지 않았다★ — docstring 이 「키는 한 글자도 내보내지 않는다」고
#:   적어 둔 바로 그 일을 안 하고 있었다. 이 사유는 고객 화면
#:   (`coinOpenOrders.openOrdersReasonNote` · 인스턴스 [시작] 쪽지)까지 그대로 간다.
#:   ★시험으로 빨강을 먼저 봤다★ `tests/test_instance_start_auth_note.py`.
_URL_RE = re.compile(r"https?://\S+")
_TOKEN_RE = re.compile(r"\b[A-Za-z0-9_\-+/=]{24,}\b")


def safe_error_detail(exc: BaseException) -> str:
    """예외 문구에서 **고객에게 보여도 되는 한 줄**만 남긴다(없으면 빈 문자열).

    ★왜 필요한가★ 미체결 라우트는 조회가 깨지면 `error: RuntimeError` 만 남겼다.
    고객 화면(`coinOpenOrders.openOrdersReasonNote`)은 그것을 그대로 옮겨
    「거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 (RuntimeError).」 로
    적는다 — 고객은 **왜** 실패했는지(키 만료·IP 미등록·호출 제한) 알 수 없고,
    미체결을 못 본 채 같은 주문을 한 번 더 낸다. 어댑터는 이미 거래소 원문을
    보존해 던지는데(`coinone_adapter._error_message` 등) 라우트가 버리고 있었다.

    ★키는 한 글자도 내보내지 않는다★ URL·24자 이상 토큰을 먼저 지운다. 어댑터가
    던지는 문구는 「Coinone open orders error: error_code=4 …」 꼴이라 지울 것이
    없지만, ccxt 예외는 요청 URL을 통째로 싣는 회가 있다.

    ★지어내지 않는다(§178)★ 지우고 남은 것이 없으면 **빈 문자열**을 돌려준다 —
    호출부는 종전 그대로 예외 이름만 적는다.
    """
    raw = str(exc or "").strip()
    if not raw:
        return ""
    raw = raw.splitlines()[0]
    raw = _URL_RE.sub(" ", raw)
    raw = _TOKEN_RE.sub(" ", raw)
    detail = re.sub(r"\s+", " ", raw).strip(" -:;,")
    if not detail:
        return ""
    if len(detail) > _REASON_DETAIL_MAX:
        detail = detail[: _REASON_DETAIL_MAX - 1].rstrip() + "…"
    return detail


def open_orders_error_reason(exc: BaseException) -> str:
    """조회가 깨진 회의 `reason` — `error: <예외이름>[: <원문 한 줄>]`.

    화면은 `error:` 뒤 첫 `:` 까지를 예외 이름으로, 그 뒤를 고객에게 보여 줄
    사유로 읽는다. 원문이 없으면 종전과 **한 글자도 같은** `error: <예외이름>` 이다.
    """
    name = type(exc).__name__
    detail = safe_error_detail(exc)
    return f"error: {name}: {detail}" if detail else f"error: {name}"


def empty_open_orders(instance_id: int, exchange: str, asset_class: str,
                      reason: str) -> Dict[str, Any]:
    """물어보지 «못한» 응답 — `items` 가 `None` 이다.

    ★`[]` 와 뭉치지 않는다(§178)★ `[]` 는 「물어봤고 걸린 주문이 없다」,
    `None` 은 「물어보지 못했다」다. 화면이 이 둘을 같은 「미체결 없음」으로 그리면
    거래소에 걸려 있는 주문을 고객이 없는 것으로 읽는다.
    """
    return {
        "instance_id": instance_id,
        "exchange": exchange,
        "asset_class": asset_class,
        "supported": asset_class in SUPPORTED_ASSET_CLASSES,
        "items": None,
        "reason": reason,
    }
