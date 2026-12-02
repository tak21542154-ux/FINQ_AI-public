/**
 * bridgeOrderAcceptedText — 키움 OCX 브리지 **국내주식 주문이 접수됐을 때**의 문구.
 *
 * ★지어낸 문제가 아니다 — 2026-09-19 에 소스로 셌다. 추측 0건.★
 *   ⑴ 이 PC 앱에서 국내주식 주문은 **언제나 브리지로** 나간다
 *      (`OrderPanel.handleSubmit` — `route: isUsStock ? 'backend' : 'bridge'`).
 *      그 갈래의 **실패·모름**은 `manualOrderFailText` 한 벌이 맡아, 「다시 누르기 전에
 *      「미체결」 표와 「체결」 표를 먼저 확인해주세요」 로 **가리킬 곳을 말한다.**
 *   ⑵ 그런데 **접수된 회**는 `매수 주문 전송됨 (코드 005930, 10주)` 한 줄이 전부였다
 *      (`OrderPanel:362`). 어디서 정정·취소하는지, 그 주문이 어느 표에 서는지
 *      **한 글자도 없었다.** 같은 화면이 실패에는 길을 알려 주고 성공에는 침묵했다.
 *   ⑶ 그래서 방금 낸 지정가를 물리려는 고객은 화면에서 길을 못 찾고 키움 영웅문을
 *      따로 열었다 — 이 프로그램의 「미체결」 표가 **바로 그 주문을 그리고 있는데도**다
 *      (`useBridgePortfolio:198` → 브리지 `/executions` = 계좌 하나짜리 국내주식 TR ·
 *      `useBridgeWS:133` 체잔 실시간. 그 사실은 `orderListState.ORDER_LIST_SCOPE_NOTE`
 *      가 이미 적어 두었다).
 *
 * ★해외주식·코인·파생은 이 문구가 아니다★ 그 셋은 `placeInstanceOrder` 로 나가고
 *   브리지 장부에 **행이 없어**(`backendOrderFailText.BACKEND_ORDER_LEDGER_SCOPE`)
 *   `orderAcceptedText` 가 따로 말한다. 이 파일은 브리지 갈래 하나만 맡는다.
 *
 * ★새 낱말을 짓지 않는다★ 표 이름은 화면이 그리는 그 값
 * (`orderListState.ORDER_LIST_TAB_LABEL`)이고, 「체결된 주문은 그 표에 없다」 는
 * `orderAcceptedText.orderManageNotice` 가 이미 같은 사정에 쓰는 말이다.
 */

import { ORDER_LIST_TAB_LABEL } from './orderListState'
import { MANUAL_ORDER_KIND_LABEL, type ManualOrderKind } from './manualOrderFailText'

/**
 * ★접수된 주문을 **어디서 다루는가**★
 *
 * ★«있다» 고 짓지 않는다(§178)★ 아는 사실 둘만 적는다 — ⑴ 이 표는 키움 브리지
 * 국내주식 장부이므로 방금 낸 이 주문이 거기 선다 ⑵ 다만 **체결된 주문은 그 표에서
 * 빠진다**(`PortfolioPanel:944` — `orders.filter(o => o.status === 'pending')`).
 * ⑵ 를 빼면 시장가로 즉시 체결된 고객이 빈 표를 보고 「안 나갔구나」 로 읽어 한 번 더
 * 낸다(실자금 이중주문) — 실패 갈래가 막으려던 바로 그 실패다.
 * 체결된 줄은 사라지는 것이 아니라 「체결」 표에 그대로 있다(그 탭은 `orders` 를
 * 거르지 않고 상태 배지로 갈라 그린다 — `PortfolioPanel:898`).
 */
export const BRIDGE_ORDER_WHERE_TEXT =
  `정정·취소는 「${ORDER_LIST_TAB_LABEL.pending}」 표에서 할 수 있습니다` +
  `(체결된 주문은 그 표에 없습니다 — 「${ORDER_LIST_TAB_LABEL.filled}」 표에서 보세요)`

/**
 * 접수 토스트 한 줄.
 *
 * @param kind  `buy`·`sell` — 문장 첫머리만 달라진다(라벨은 실패 갈래와 **같은 한 벌**).
 * @param code  종목코드. 종전 문구가 적던 그 값 그대로.
 * @param qty   주문 수량(주).
 */
export function bridgeOrderAcceptedText(p: {
  kind: Extract<ManualOrderKind, 'buy' | 'sell'>
  code: string
  qty: number
}): string {
  const label = MANUAL_ORDER_KIND_LABEL[p.kind]
  // ★앞 절은 한 글자도 안 바꾼다★ 고객이 이미 읽어 온 문장이고, 이 조각이 더하는
  //   것은 «어디서 다루는가» 한 절뿐이다(테스트가 그 앞부분을 못박는다).
  return `${label} 주문 전송됨 (코드 ${p.code}, ${p.qty}주) — ${BRIDGE_ORDER_WHERE_TEXT}`
}

/* ────────────────────────────────────────────────────────────────────────────
 * 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ — 같은 말을 해야 할 자리가 **넷 더** 있다(2026-09-19).
 *
 * ★위 항목이 «먼저 재라» 고 남긴 둘을 쟀다. 추측 0건.★
 *   ⑴ **몇 초 서는가** — 저장소 안에 답이 이미 있다. `Toast.tsx` 는 자동닫힘을
 *      `toastReadMs(본문, 종류가 정한 하한)` 으로 정한다(11자/초 · 눈이 옮겨가는
 *      1초 · 최대 10초). 즉 긴 문장은 **그만큼 더 오래 선다** — 「읽기 전에
 *      사라진다」 는 `toastReadMs` 가 들어오기 전 사정이다. 아래 시험이 이 문구
 *      **네 자리 전부** 10초 상한에 안 걸리는지(=잘리지 않는지) 실제로 잰다.
 *   ⑵ **줄바꿈이 되는가** — 된다. `ToastContainer` 의 상자는 `max-w-sm` +
 *      `text-xs leading-snug` 이고 `truncate` 가 **0곳**이다(`toastReadMs` 주석의
 *      오프스크린 실측: 107자 4줄 · 창폭 3종 × 배율 4종 12조합 전부 가로 잘림 0건).
 *   ⑶ **QuickActions 는 애초에 토스트가 아니다** — `say()` 는 `setMsg` 로 결과
 *      상자를 세우고 **다음 동작까지 남는다**(`QuickActions:181` · `max-w-xs
 *      leading-snug`, 앞 회차가 `truncate` 를 걷어 두 줄로 흐르게 고쳤다).
 *
 * ★그런데 그 넷은 위 문구를 그대로 쓸 수 없다★ 넷 다 `order_type: '03'` ·
 *   `price: 0` — **시장가**다(브리지 `bridge_server.py`: `"03"=시장가`).
 *   시장가는 대개 그 자리에서 체결되고, 체결된 줄은 「미체결」 표에서 **빠진다**
 *   (`PortfolioPanel` — `orders.filter(o => o.status === 'pending')`).
 *   「정정·취소는 「미체결」 표에서」 를 먼저 말하면 고객은 빈 표를 보고
 *   「안 나갔구나」 로 읽고 한 번 더 누른다 — 실자금 이중주문이다.
 *   그래서 **가리키는 순서를 뒤집는다**: 시장가는 「체결」 표가 먼저다.
 *
 * ★«체결됐다» 고는 하지 않는다(§178)★ 우리가 아는 것은 «시장가로 접수됐다»
 *   까지다. 호가가 비면 일부만 나가거나 한 주도 안 나간다 — 그 몫이 「미체결」 에
 *   남는다는 것까지 같이 적어, 두 표 중 어느 쪽을 봐도 길을 잃지 않게 한다.
 *
 * ★길이도 재서 정했다 — 처음 쓴 문장은 **잘렸다**★ 83자짜리 초안은 가장 긴 머리
 *   (`강제손절 주문 전송됨 — 1234주 전량`)와 붙으면 108자가 되어 `toastReadMs` 의
 *   10초 상한(`TOAST_MAX_MS`)에 **눌렸다** — 상한에 닿는다는 것은 11자/초로 다
 *   읽기 전에 닫힌다는 뜻이다. 아래 문장은 56자라 네 머리 전부 7.9~8.4초로
 *   상한 아래에 든다. 시험이 네 자리를 실제로 재서 못박는다.
 * ──────────────────────────────────────────────────────────────────────────── */

/** 시장가로 접수된 브리지 국내주식 주문이 **어느 표에 서는가**. */
export const BRIDGE_MARKET_ORDER_WHERE_TEXT =
  `시장가라 체결된 몫은 「${ORDER_LIST_TAB_LABEL.filled}」 표에 서고, ` +
  `안 나간 몫만 「${ORDER_LIST_TAB_LABEL.pending}」 표에 남아 거기서 정정·취소합니다`

/**
 * 시장가 접수 문구 한 줄.
 *
 * @param head 종전 문장 **그대로**. 네 자리가 서로 다른 말을 써 왔고
 *             (`매수 주문 전송됨: 3주 시장가` · `분할매도 주문 전송됨 — 5주` …)
 *             고객이 이미 읽어 온 첫 절이라 **한 글자도 안 바꾼다.**
 *             이 함수가 더하는 것은 «어느 표에 서는가» 한 절뿐이다.
 */
export function bridgeMarketOrderAcceptedText(head: string): string {
  return `${head} — ${BRIDGE_MARKET_ORDER_WHERE_TEXT}`
}

/* ────────────────────────────────────────────────────────────────────────────
 * 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ³ — [잔고일괄매도] 도 이 말을 해야 한다(2026-09-19).
 *
 * ★위 항목이 «쓸 수 없다» 고 적어 둔 이유와 그 답★ 그 버튼은 보유종목을 **여러 건**
 *   돌며 성공·실패를 섞어 한 문장으로 잇는다(`quickActionResult.bulkSellResultParts`
 *   — 「매도 1/3 완료 (실패 2) — 삼성전자(005930): …」). 한 건도 안 나간 회가 있을 수
 *   있어 위 `bridgeMarketOrderAcceptedText` 를 통째로 붙이면 **안 나간 주문을 두고
 *   「체결」 표를 보라**고 말하게 된다(§178). 그래서 **나간 건수가 1 이상인 회에만**
 *   붙이고, 몇 건이 나갔는지를 문장 앞에 적어 가리키는 범위를 좁힌다.
 *
 * ★문구는 새로 짓지 않는다★ 뒤 절은 `BRIDGE_MARKET_ORDER_WHERE_TEXT` **그 글자
 *   그대로**다 — 같은 사정(브리지 국내주식 시장가 접수)이라 같은 말을 해야 한다.
 *   앞에 붙는 것은 건수뿐이고, 그 수는 본문 머리(`매도 N/M 완료`)에 이미 있던 값이다.
 *
 * ★길이는 이 자리에서 문제가 아니다★ 일괄매도 결과는 토스트가 아니라 `QuickActions`
 *   의 결과 상자(`setMsg`)라 **다음 동작까지 남는다** — `toastReadMs` 의 10초 상한
 *   (위 넷이 재야 했던 것)이 걸리지 않는다. 상자에는 `truncate` 가 없고 긴 문장은
 *   두 줄로 흐른다(`QuickActions:184` — `max-w-xs leading-snug`).
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * 여러 건을 한 번에 낸 시장가 접수 문구 — **나간 건수를 앞에 적는다.**
 *
 * @param okCount 브리지가 `ok` 로 받은 건수. **1 이상일 때만** 부를 것
 *                (0건에 붙이면 나가지도 않은 주문을 두고 표를 가리키게 된다).
 */
export function bridgeMarketOrdersAcceptedText(okCount: number): string {
  return `나간 ${okCount}건: ${BRIDGE_MARKET_ORDER_WHERE_TEXT}`
}
