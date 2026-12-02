/**
 * paperEngineAccount(폰) — 이 계좌의 주문은 **제품 안 가상엔진**이 받는가.
 *
 * ★왜 폰에도 생겼나(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★
 * PC 는 `7dbe46847` 로 이 갈래를 이미 가른다(`alpha-desktop/src/lib/paperEngineAccount.ts`).
 * 폰은 「모의 계좌」를 **한 덩어리**로 보고 있었다 — `isMock === true` 이기만 하면
 * 「앱 「계좌 → 체결」 에서 확인해 주세요」라고 적었다(`orderPlaceResult`).
 * 그 문장은 **KIS 모의투자**(모의 해외주식 · 증권사가 `mock` 이 아닌 모의 국내주식)
 * 에서 거짓이다 — 그 계좌의 런타임 어댑터는 `KisOverseasBroker`·`HantuBroker` 이고,
 * 「계좌 → 체결」 이 읽는 `GET /api/account/executed` 는 `getattr(rt.broker, "orders")`
 * 가 **있는** 어댑터만 합친다(`routes/account.py:534`). 그 목록을 가진 어댑터는
 * `mock_broker.py:73` 하나뿐이다(2026-09-18 다시 셌다 — `self.orders` 1파일).
 *
 * ★우리가 새로 정하는 규칙이 아니다★ 백엔드가 같은 갈래를 이미 값으로 적어 두었다
 * (`app/services/instance_open_orders.py` — `PAPER_ENGINE_ASSET_CLASSES` ·
 * `is_paper_instance()`). 여기는 **그 규칙의 폰 쪽 한 벌**이고, PC 판과 글자가 같다:
 *   · `crypto`·`spot`·`futures` → 모의면 제품 안 엔진
 *   · `stock` → **증권사가 `mock`** 일 때 제품 안 엔진(한투 모의 OpenAPI 는 실제 KIS 서버)
 *   · `us_stock` → 모의여도 **KIS 모의투자 실제 서버**다(여기 없다)
 * 여기에 폰이 한 갈래를 더 잰다 — **국내주식 HTS(OCX) 연결의 모의**도 제품 안 엔진이다
 * (아래 `OCX_PAPER_ENGINE_BROKERS` 머리말의 실측 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²). 백엔드의
 * `is_paper_instance()` 는 `connection_type` 을 **인자로 받지 않아** 그 갈래를 모른다 —
 * 그쪽은 아직 안 고쳤다(BACKLOG 에 근거와 함께 적어 둔다).
 *
 * ★모르면 «아니다» 로 둔다(§178)★ 자산군을 못 받은 회에 「제품 안 엔진」이라고
 * 단정하면, 실재하는 미체결을 없다고 말하게 된다. 부르는 쪽이 종전 문구로 간다.
 */

/** 제품 안 가상엔진이 오는 자산군 — 백엔드 `PAPER_ENGINE_ASSET_CLASSES` 와 같은 집합. */
export const PAPER_ENGINE_ASSET_CLASSES = ['crypto', 'spot', 'futures'] as const;

/**
 * 국내주식 **HTS(OCX) 연결 + 모의** 도 제품 안 가상엔진이다 — 증권사 id 로 가른다.
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²). 추측 0건.★
 *   ⑴ `UnifiedRegistry.get_adapter` 의 `ct == "ocx"` 갈래는 `is_mock` 이면
 *      `KiwoomBridgeBroker(is_mock=True)` 를 준다. 그 어댑터는 **브리지에 한 번도
 *      닿지 않는다** — 생성자가 `self._mock = MockBroker(is_mock=True)` 를 만들고
 *      `buy`·`sell`·`get_balance`·`cancel_order` 가 전부 첫 줄에서 `if self.is_mock:`
 *      로 그 `_mock` 에 위임한다(`kiwoom_bridge_broker.py`). 고객 PC 의 영웅문·
 *      브리지는 꺼져 있어도 된다(폰 `paperMode.paperModeInfo` 가 고객에게 이미
 *      그렇게 적어 두고 있다 — 「영웅문/HTS 와 브리지에는 붙지 않습니다」).
 *   ⑵ 그래서 그 주문은 앱 「계좌 → 체결」 에 **정말로 뜬다**. 그 탭이 읽는
 *      `GET /api/account/executed` 는 `getattr(rt.broker, "orders")` 가 비면
 *      `rt.broker._mock.orders` 로 한 번 더 묻는다(`routes/account.py` 의 `_mock`
 *      폴백) — `KiwoomBridgeBroker` 는 `orders` 목록이 없지만 그 `_mock` 은
 *      `MockBroker` 라 가지고 있다(`mock_broker.py:73`).
 *   ⑶ 여태 폰은 이 계좌를 **KIS 모의투자**로 읽었다(`isKisPaperAccount` 는 국내주식
 *      증권사가 `mock` 이 아니기만 하면 참이었다). 그래서 고객이 받은 문장은
 *      「이 계좌는 모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다 —
 *      … 「증권사 미체결 주문」 칸에서 확인해 주세요 … 앱 「계좌 → 체결」 에는 이
 *      주문이 남지 않습니다」 였다. **세 마디가 모두 거짓**이다(§178) — 증권사로
 *      나가지 않고, 그 칸은 이 연결에 `adapter_no_open_orders` 로만 답하며
 *      (`routes/instances.py` 의 `ac == "stock" and connection_type == "ocx"`),
 *      「계좌 → 체결」 에는 ⑵ 대로 남는다.
 *
 * ★어댑터가 «생기는» 증권사만 적는다(§178)★ `BRIDGE_OCX_BROKERS` 에서
 *   `STOCK_NO_ENDPOINT`(삼성·미래에셋·대신·NH)를 뺀 값이다 — 그 넷은 ocx 갈래에
 *   닿기 **전에** `get_adapter` 가 `None` 을 돌려주므로(오주문 방지 게이트)
 *   제품 안 엔진이 받은 것이 아니다. 그 회는 여기서 거짓이라 종전 문구 그대로다.
 * ★증권사를 못 받은 회도 거짓이다★ 종전처럼 KIS 모의투자로 읽힌다 — 화면이 그
 *   값을 넘기기 시작할 때 갈린다.
 */
export const OCX_PAPER_ENGINE_BROKERS = [
  'kiwoom',
  'hantu', 'kis', 'koreainvestment', 'korea',
  'ebest', 'ls', 'lssec',
  'toss', 'db',
] as const;

export interface PaperEngineAccount {
  /** 이 계좌가 모의투자인가. **모르면 `null`** — 그때는 `false` 다. */
  isMock?: boolean | null;
  assetClass?: string | null;
  brokerType?: string | null;
  /**
   * 증권사에 «어떻게» 붙었는가(`TradingInstance.connection_type`) —
   * `'openapi'` 또는 `'ocx'`(고객 PC 의 키움 브리지). ★모르면 생략한다★
   * 안 넘기면 국내주식 모의 계좌가 종전처럼 KIS 모의투자로 읽힌다.
   */
  connectionType?: string | null;
}

export function isPaperEngineAccount(p: PaperEngineAccount): boolean {
  if (p.isMock !== true) return false;
  const ac = (p.assetClass ?? '').trim().toLowerCase();
  const bt = (p.brokerType ?? '').trim().toLowerCase();
  if ((PAPER_ENGINE_ASSET_CLASSES as readonly string[]).includes(ac)) return true;
  if (ac !== 'stock') return false;
  // 국내주식은 «증권사가 mock» 일 때 제품 안 엔진이다(백엔드 `unified_registry`).
  if (bt === 'mock') return true;
  // HTS(OCX) 연결의 모의도 제품 안 엔진이다 — 위 `OCX_PAPER_ENGINE_BROKERS` 머리말의 실측.
  if ((p.connectionType ?? '').trim().toLowerCase() !== 'ocx') return false;
  return (OCX_PAPER_ENGINE_BROKERS as readonly string[]).includes(bt);
}

/**
 * 제품 안 가상엔진 중 **앱 「계좌 → 체결」 에 한 줄도 안 뜨는** 자산군.
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ). 추측 0건.★
 *   그 탭이 읽는 `GET /api/account/executed` 는 `getattr(rt.broker, "orders")` 가
 *   **있는** 어댑터만 합친다(`routes/account.py:534`). 그 목록을 가진 어댑터는
 *   `mock_broker.py:73` 하나뿐이다(오늘 다시 셌다 — `app/**` 에 `self.orders` 1파일).
 *     · `crypto` → `PaperCryptoBroker` 는 `MockBroker` 상속이라 **정말로 뜬다**.
 *     · `stock` + 증권사 `mock` → `MockBroker` 그 자체라 **정말로 뜬다**.
 *     · `spot` → `SpotCCXTAdapter` · `futures` → `CCXTAdapter(is_mock=True)` —
 *       둘 다 `orders` **목록이 없다**(`get_orders` 는 메서드다). 즉 이 둘만
 *       그 탭에 **구조적으로 0건**이다.
 *   (그 라우트의 `rt.broker._mock` 폴백도 이 둘을 못 건진다 — CCXT 어댑터의
 *    `_mock` 은 **bool** 이라 `getattr(True, "orders", None)` 은 `None` 이다.)
 */
export const NO_EXECUTED_TAB_ASSET_CLASSES = ['spot', 'futures'] as const;

/**
 * 제품 안 가상엔진인데 **「계좌 → 체결」 에도 안 뜨는** 계좌인가.
 *
 * ★모르면 «아니다» 로 둔다(§178)★ `isPaperEngineAccount` 가 모르는 회를 `false`
 * 로 두므로 여기도 그대로다 — 부르는 쪽이 종전 문구로 간다.
 */
export function isPaperEngineWithoutExecutedTab(p: PaperEngineAccount): boolean {
  if (!isPaperEngineAccount(p)) return false;
  const ac = (p.assetClass ?? '').trim().toLowerCase();
  return (NO_EXECUTED_TAB_ASSET_CLASSES as readonly string[]).includes(ac);
}

/**
 * **KIS 모의투자** 계좌라고 «확인된» 회인가 — 모의인데 실제 서버로 주문이 나간다.
 *
 * ★모르는 회를 이쪽으로 끌어오지 않는다(§178)★ `isPaperEngineAccount` 는 모르면
 * `false` 이므로 그 부정만으로 가르면 **모르는 회가 전부 KIS 모의투자**가 된다.
 * 그래서 두 가지를 «알아야» 참이다:
 *   · 자산군을 받았어야 한다(빈 값이면 서버가 `stock` 으로 읽지만 우리는 모른다).
 *   · `stock` 은 **증권사까지** 받았어야 한다 — `mock` 인지 한투인지가 여기서 갈린다.
 *     안 받은 회는 종전 문구 그대로다(부르는 쪽이 아무것도 안 바꾼다).
 *     ★HTS(OCX) 연결의 모의도 여기서 빠진다★ 그 계좌는 브리지에 닿지 않고 제품 안
 *     `MockBroker` 가 받으므로 `isPaperEngineAccount` 가 먼저 참이 된다
 *     (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ² — `OCX_PAPER_ENGINE_BROKERS` 머리말의 실측).
 * `us_stock` 은 증권사와 무관하게 **실제 서버**로 나간다 — 자산군만으로 갈린다.
 *   ★KIS 서버라고는 못 한다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ)★ Alpaca 모의는
 *   Alpaca 의 paper 서버다(`AlpacaBroker.PAPER_BASE`). 「모의여도 실제로 나간다」는
 *   둘 다 참이라 이 판정은 그대로 두고, **어느 칸을 짚을 수 있는가** 만
 *   `isPaperBrokerWithoutOpenOrdersPanel` 이 아래에서 다시 가른다.
 */
export function isKisPaperAccount(p: PaperEngineAccount): boolean {
  if (p.isMock !== true) return false;
  const ac = (p.assetClass ?? '').trim().toLowerCase();
  if (ac === '') return false;
  if (isPaperEngineAccount(p)) return false;
  if (ac === 'stock' && (p.brokerType ?? '').trim() === '') return false;
  return true;
}

/**
 * 해외주식 모의 중 주문은 **정말로 나가는데** 「증권사 미체결 주문」 칸은 **답하지
 * 못하는** 증권사. ★잰 것만 적는다(§178)★ 여기 없는 id 는 한 글자도 안 바뀐다.
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ).
 *   추측 0건.★ Alpaca 모의의 세 사실이 전부 참이다:
 *   ⑴ **제품 안 엔진이 아니다 — 주문은 진짜로 나간다.** `UnifiedRegistry.get_adapter`
 *      의 `us_stock` 갈래가 `AlpacaBroker(is_mock=is_mock)` 를 주고, 그 어댑터의
 *      `base` 는 `PAPER_BASE`(`https://paper-api.alpaca.markets`)다.
 *   ⑵ **그 칸은 답하지 못한다.** `AlpacaBroker` 에 `get_open_orders` 가 **0개**라
 *      (`get_orders` 는 `status=all` 이라 라우트가 일부러 안 쓴다) 라우트가
 *      `adapter_no_open_orders` 로 답한다(`routes/instances.py`). 백엔드도 이미
 *      그렇게 알고 있다 — `KIS_PAPER_OPEN_ORDERS_BROKERS['us_stock']` 에 Alpaca 가
 *      **없다**(아래 대조 시험).
 *   ⑶ **앱 「계좌 → 체결」 에도 안 남는다.** 그 라우트가 합치는 것은 `orders`
 *      **목록**을 가진 어댑터뿐인데(`routes/account.py`) `AlpacaBroker` 에는
 *      `self.orders` 도 `self._mock` 도 **0개**다.
 *   즉 「모의여도 실제로 나간다」 는 참이고 「그 칸에서 확인해 주세요」 는 거짓이다 —
 *   빈 칸을 본 고객이 「안 나갔구나」 로 읽고 한 번 더 낸다(고치려던 바로 그 실패).
 *
 * ★안 잰 id 는 **안 넣는다**★ `tdameritrade`·`ibkr`·`schwab` 은 `US_STOCK_NO_ADAPTER`
 *   라 어댑터 자체가 안 생긴다 — 그 회에 「실제 주문이 나갑니다」 는 다른 거짓이 될 수
 *   있어 이 회차가 **안 쟀고 안 건드렸다.** `kis_us` 는 `KisOverseasBroker.get_open_orders`
 *   (KIS `inquire-ccnl`)가 실재해 그 칸이 진짜로 답한다 — 종전 문구 그대로다.
 */
export const US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS = ['alpaca'] as const;

/**
 * 모의인데 **실제 서버로 나가고**, 그런데도 「증권사 미체결 주문」 칸이 **답하지
 * 못하는** 계좌인가(= Alpaca 모의 해외주식).
 *
 * ★모르면 안 가른다(§178)★ 증권사를 못 받은 회·목록에 없는 id 는 거짓이다 —
 *   종전 문구 글자 그대로 간다. 국내주식은 여기서 갈리지 않는다(한투 모의는 그 칸이
 *   답하고, OCX 모의는 `isPaperEngineAccount` 가 먼저 받는다).
 */
export function isPaperBrokerWithoutOpenOrdersPanel(p: PaperEngineAccount): boolean {
  if (!isKisPaperAccount(p)) return false;
  if ((p.assetClass ?? '').trim().toLowerCase() !== 'us_stock') return false;
  const bt = (p.brokerType ?? '').trim().toLowerCase();
  return (US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS as readonly string[]).includes(bt);
}
