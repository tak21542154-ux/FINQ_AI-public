/**
 * paperEngineAccount — 이 계좌의 주문은 **제품 안 가상엔진**이 받는가.
 *
 * ★왜 필요한가(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²)★
 * 「모의 계좌」는 한 덩어리가 아니다 — 두 가지가 섞여 있고, 고객에게 할 말이 정반대다.
 *   · **제품 안 가상엔진**(모의 코인·현물·선물) — 거래소로 POST 를 하지 않는다.
 *     걸려 있는 주문이 생길 수 없고, 되돌릴 곳도 없다.
 *   · **KIS 모의투자**(모의 해외주식 · 증권사가 `mock` 이 아닌 모의 국내주식) —
 *     **실제 서버**라 미체결이 실재하고 서버가 진짜로 답한다.
 * 이 둘을 뭉쳐 「모의 계좌라 확인할 곳이 없습니다」라고 말하면 뒤쪽 고객에게는
 * 거짓이 된다 — 바로 아래 칸이 그 주문을 그리고 있는데도 없다고 말하는 꼴이다.
 *
 * ★우리가 새로 정하는 규칙이 아니다★ 백엔드가 같은 갈래를 이미 값으로 적어 두었다
 * (`app/services/instance_open_orders.py` — `PAPER_ENGINE_ASSET_CLASSES` ·
 * `is_paper_instance()`). 여기는 **그 규칙의 PC 쪽 한 벌**이고, 글자를 옮겨 적었다:
 *   · `crypto`·`spot`·`futures` → 모의면 제품 안 엔진
 *   · `stock` → **증권사가 `mock`** 일 때만 제품 안 엔진(한투 모의는 실제 KIS 서버)
 *   · `us_stock` → 모의여도 **KIS 모의투자 실제 서버**다(여기 없다)
 *
 * ★모르면 «아니다» 로 둔다(§178)★ 자산군을 못 받은 회에 「제품 안 엔진」이라고
 * 단정하면, 실재하는 미체결을 없다고 말하게 된다. 안전한 쪽은 **아무 말도 안 하는**
 * 쪽이다(부르는 쪽이 종전 문구 그대로 간다).
 */

/** 제품 안 가상엔진이 오는 자산군 — 백엔드 `PAPER_ENGINE_ASSET_CLASSES` 와 같은 집합. */
export const PAPER_ENGINE_ASSET_CLASSES = ['crypto', 'spot', 'futures'] as const

export function isPaperEngineAccount(p: {
  /** 이 계좌가 모의투자인가. **모르면 `null`** — 그때는 `false` 다. */
  isMock?: boolean | null
  assetClass?: string | null
  brokerType?: string | null
}): boolean {
  if (p.isMock !== true) return false
  const ac = (p.assetClass ?? '').trim().toLowerCase()
  const bt = (p.brokerType ?? '').trim().toLowerCase()
  if ((PAPER_ENGINE_ASSET_CLASSES as readonly string[]).includes(ac)) return true
  // 국내주식은 «증권사가 mock» 일 때만 제품 안 엔진이다(백엔드 `unified_registry`).
  return ac === 'stock' && bt === 'mock'
}

/**
 * 제품 안 가상엔진 중 **CCXT 어댑터가 받는** 자산군 — 「접수 즉시 체결/미체결 확정」이
 * 여기서는 **근거가 없다.**
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²). 추측 0건.★
 *   `PAPER_ENGINE_SETTLED_TEXT`(「모의투자는 접수 즉시 체결/미체결이 확정되어
 *   정정·취소할 주문이 없습니다」)는 `MockBroker.modify_order` 가 **그 계좌에 실제로
 *   답하는 말**을 옮긴 것이다(`mock_broker.py:258~263`). 그런데 그 어댑터가 오는 회는
 *   `crypto`(`PaperCryptoBroker` 는 `MockBroker` 상속 · `mock_broker.py:365`)와
 *   증권사가 `mock` 인 `stock` 뿐이다.
 *     · `spot` → `SpotCCXTAdapter` · `futures` → `CCXTAdapter(is_mock=True)` —
 *       두 어댑터에는 **`modify_order` 가 아예 없고**(`cancel_order`·`get_orders` 만),
 *       선물 모의의 `create_order` 는 `status:"open"` 을 돌려준다
 *       (`ccxt_adapter.py:196~203`). 즉 「즉시 확정되어 정정·취소할 주문이 없다」는
 *       이 둘에서 **거짓**이다.
 *     · 게다가 키가 있고 거래소가 sandbox 를 지원하면 이 둘은 **testnet 으로 실제
 *       주문을 보낸다**(`ccxt_adapter.py:95`) — 거기 걸린 주문은 살아 있다.
 */
export const PAPER_ENGINE_CCXT_ASSET_CLASSES = ['spot', 'futures'] as const

/**
 * 제품 안 가상엔진인데 **「즉시 체결/미체결 확정」이라고 말할 근거가 없는** 계좌인가.
 *
 * ★모르면 «아니다» 로 둔다(§178)★ `isPaperEngineAccount` 가 모르는 회를 `false` 로
 * 두므로 여기도 그대로다 — 부르는 쪽이 종전 문구로 간다.
 */
export function isPaperEngineOnCcxt(p: {
  isMock?: boolean | null
  assetClass?: string | null
  brokerType?: string | null
}): boolean {
  if (!isPaperEngineAccount(p)) return false
  const ac = (p.assetClass ?? '').trim().toLowerCase()
  return (PAPER_ENGINE_CCXT_ASSET_CLASSES as readonly string[]).includes(ac)
}

/**
 * 해외주식 모의 중 주문은 **정말로 나가는데** 「증권사 미체결 주문」 칸은 **답하지
 * 못하는** 증권사. ★잰 것만 적는다(§178)★ 여기 없는 id 는 한 글자도 안 바뀐다.
 *
 * ★폰이 2026-09-19 에 같은 자리를 이미 닫았다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ)★ PC 만 남아
 *   있었다 — `alpha-mobile/src/lib/paperEngineAccount.ts` 의
 *   `US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS` 와 **같은 표**다.
 *
 * ★먼저 세고 적는다 — 백엔드 소스로 셌다(2026-09-20). 추측 0건.★ Alpaca 모의의
 *   세 사실이 전부 참이다:
 *   ⑴ **제품 안 가상엔진이 아니다 — 주문은 진짜로 나간다.** `UnifiedRegistry.get_adapter`
 *      의 `us_stock` 갈래가 `AlpacaBroker(is_mock=is_mock)` 를 주고, 그 어댑터의
 *      `base` 는 `PAPER_BASE`(`alpaca_broker.py:41`·`:55`)다.
 *   ⑵ **그 칸은 답하지 못한다.** `AlpacaBroker` 에 `get_open_orders` 가 **0개**라
 *      (`get_orders` 는 `status=all` 이라 라우트가 일부러 안 쓴다)
 *      `api/routes/instances.py:1738~1740` 이 `adapter_no_open_orders` 로 답하고,
 *      그 응답의 `items` 는 `None` 이다(`empty_open_orders`) — 즉 이 칸은 **영영**
 *      목록이 아니라 사유 문장(`openOrdersReasonNote`)만 그린다. 백엔드도 이미
 *      그렇게 알고 있다 — `KIS_PAPER_OPEN_ORDERS_BROKERS['us_stock']` 에 Alpaca 가
 *      **없다**(`services/instance_open_orders.py:241`).
 *   ⑶ **이 프로그램 「체결」·「미체결」 표에도 안 남는다.** 그 표는 키움 브리지
 *      국내주식 장부다(`BACKEND_ORDER_LEDGER_SCOPE` 가 이미 그렇게 적는다).
 *   즉 「모의여도 실제로 나갑니다」 는 참이고 「그 칸을 잠시 뒤 다시 보세요」 는
 *   거짓이다 — 빈 칸을 본 고객이 「안 나갔구나」 로 읽고 한 번 더 낸다(고치려던 그 실패).
 *
 * ★안 잰 id 는 **안 넣는다**★ `kis_us` 는 `KisOverseasBroker.get_open_orders`
 *   (KIS `inquire-ccnl`)가 실재해 그 칸이 진짜로 답한다 — 종전 문구 그대로다.
 */
export const US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS = ['alpaca'] as const

/**
 * 모의인데 **실제 서버로 나가고**, 그런데도 「증권사 미체결 주문」 칸이 **답하지
 * 못하는** 계좌인가(= Alpaca 모의 해외주식).
 *
 * ★모르면 안 가른다(§178)★ 증권사를 못 받은 회·목록에 없는 id 는 거짓이다 —
 *   종전 문구 글자 그대로 간다. 국내주식은 여기서 갈리지 않는다(한투 모의는 그 칸이
 *   답하고, 증권사 `mock` 은 `isPaperEngineAccount` 가 먼저 받는다).
 */
export function isPaperBrokerWithoutOpenOrdersPanel(p: {
  isMock?: boolean | null
  assetClass?: string | null
  brokerType?: string | null
}): boolean {
  if (p.isMock !== true) return false
  if ((p.assetClass ?? '').trim().toLowerCase() !== 'us_stock') return false
  const bt = (p.brokerType ?? '').trim().toLowerCase()
  return (US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS as readonly string[]).includes(bt)
}
