// 빠른실행(동시매입·잔고일괄매도) 확인창이 **어느 계좌로 나가는지** 말하게 한다 (순수)
//
// ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ). 추측 0건★
// `lib/orderAccountLine.ts` 머리말은 「주문을 보내는 **세 패널**」을 센다
// (`OrderPanel`·`CoinOrderPanel`·`StrategyPanel`). 그런데 `git grep` 으로 주문을
// 실제로 보내는 자리를 다시 세면 **다섯**이다 — 빠진 둘 중 하나가 이 화면이다 ::
//   · `QuickActions.tsx:65`  [동시매입]     → `orderBuy`  (브리지 · 시장가)
//   · `QuickActions.tsx:114` [잔고일괄매도] → `orderSell` (브리지 · 시장가 · 보유 전부)
// 두 자리 다 `confirm()` 을 띄우는데, 그 문장에 계좌를 말하는 낱말이 **0개**였다 ::
//   · 「삼성전자(005930) 시장가 매수 (예수금의 5%) 를 진행할까요?」
//   · 「보유종목 전체를 시장가로 일괄 매도하시겠습니까?」
//
// ★그래서 무엇이 일어나는가(소스로 셌다)★ 국내주식 주문은 `api/bridge.ts` 의
// `orderBuy`/`orderSell` 로 나가고 그 요청에는 **계좌번호가 없다** — 어느 계좌로
// 나가는지는 **PC 키움 브리지가 로그인해 둔 계좌**가 정한다(활성 탭이 아니다).
// 즉 옆 패널(`OrderPanel`)이 `withOrderAccount` 로 이미 말하는 네 가지를 이 화면만
// 한 마디도 안 했다 ::
//   ⑴ 어느 계좌번호로 나가는가 · 탭의 계좌번호와 어긋나는가
//   ⑵ 브리지가 **모의투자 서버인지 실서버인지**(「탭은 모의 · 브리지는 실서버」는
//      고객이 «돈이 안 나가는 줄 알고» 누르는 자리다)
//   ⑶ 그 값이 «지금» 것인지, 브리지에 못 닿아 «마지막으로 본» 것인지
//   ⑷ 브리지에 못 닿는 회라 **눌러도 안 나갈 수 있다**는 것
// [잔고일괄매도] 는 보유 **전부**를 시장가로 던지는 버튼이라 ⑵ 가 특히 크다.
//
// ★새 어휘를 0줄 짓는다★ 종전 두 문장은 **한 글자도 안 바꾸고**, 그 앞에 붙는 계좌
// 칸은 `withOrderAccount` 한 벌이 만든다(`OrderPanel.tsx:271` 과 같은 함수·같은 인자).
// ★주문 인자는 한 줄도 지나지 않는다★ 여기는 확인창 문구만 만든다.
import { withOrderAccount, type OrderAccountAsk } from './orderAccountLine'

/** 종전 [잔고일괄매도] 확인 문구 — 한 글자도 바꾸지 않는다. */
export const QUICK_SELL_ALL_ASK_BODY = '보유종목 전체를 시장가로 일괄 매도하시겠습니까?'

/** 종전 [동시매입] 확인 문구 — 한 글자도 바꾸지 않는다. */
export function quickBuyAskBody(stock: { name?: string | null; code: string }): string {
  return `${stock.name ?? ''}(${stock.code}) 시장가 매수 (예수금의 5%) 를 진행할까요?`
}

/**
 * [동시매입] 확인창 문구. 계좌 칸이 **먼저** 오고 종전 문장이 그 뒤다.
 *
 * 빠른실행은 국내주식 전용(코인 인스턴스면 버튼이 비활성이다)이고 브리지로만
 * 나가므로 갈래는 언제나 `'bridge'` 다.
 */
export function quickBuyAllConfirmText(
  stock: { name?: string | null; code: string },
  ask: Omit<OrderAccountAsk, 'route'>,
): string {
  return withOrderAccount(quickBuyAskBody(stock), { ...ask, route: 'bridge' })
}

/**
 * [잔고일괄매도] 확인창 문구. 같은 규칙이다.
 *
 * ★묶인 수량 경고는 **질문 앞**에 붙는다★ 계좌 칸과 같은 자리 규약이고, 이 함수가
 * 내는 문장은 질문(`QUICK_SELL_ALL_ASK_BODY`)으로 끝난다 — 아래 `locked` 가
 * `null` 인 회(= 모르거나 묶인 게 없는 회)에는 종전과 **한 글자도 같다**.
 */
export function quickSellAllConfirmText(
  ask: Omit<OrderAccountAsk, 'route'>,
  locked?: string | null,
): string {
  const body = locked ? `${locked}\n\n${QUICK_SELL_ALL_ASK_BODY}` : QUICK_SELL_ALL_ASK_BODY
  return withOrderAccount(body, { ...ask, route: 'bridge' })
}

// ── 묶인 수량을 «누르기 전에» 말한다 (조각 ᵈʳᵛ-ˢᵉˡˡᵃˡˡˡᵏ) ─────────────────
//
// ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-27). 추측 0건★
// 같은 PC 앱이 같은 칸을 두 자리에서 **다르게** 쓴다 ::
//   · 주문창 매도 [%] — `stockPctQty.ts:166~173` 이 기준을 「팔 수 있는 주수」로
//     못 박아 두었다. 그 주석이 적어 둔 그대로다 — 「미체결 매도가 걸린 종목은 보유
//     10주라도 지금 낼 수 있는 것이 3주일 수 있고, 그때 [100%] 로 10주를 넣으면
//     증권사가 주문을 통째로 되돌린다(실계좌 화면이다)」.
//   · [잔고일괄매도] — `QuickActions.tsx` 가 `orderSell({ qty: p.quantity })` 로
//     **보유 수량**을 싣는다. `sellableQty` 를 읽는 자리가 **0곳**이다
//     (`git grep sellableQty -- alpha-desktop/src` → `QuickActions` 0건).
// 즉 주문창이 막아 주는 그 일이 이 버튼에서는 그대로 일어난다.
//
// ★폰은 이미 이 칸을 쓴다★ `alpha-mobile/src/lib/sellAllQtyFill.ts:82` 가
// `locked = orderable !== null && orderable < qty` 로 갈라 전량 매도 칸을
// 매매가능수량으로 채운다. PC 에만 없던 것이다.
//
// ★그런데 주문 인자는 한 줄도 안 건드린다★ 실자금 주문 경로는 소유자 몫이다
// (회차 규칙). 그래서 이 조각이 하는 것은 **말하는 쪽** 하나다 — 누르기 전에
// 어느 종목이 되돌아올 수 있는지 적고, 그 종목을 지금 팔 수 있는 길을 가리킨다.
//
// ★새 어휘를 0글자 짓는다★ 「매매가능수량」·「증권사가 알려준」은
// `stockPctQty.ts:181`·`stockOrderBasis.ts:163` 의 글자고, 「매도가능」은
// `stockPctQty.ts:190` 이 쓰는 라벨이다.

/** [잔고일괄매도] 가 훑는 보유 한 줄 중 **여기서 보는 칸만**. */
export interface QuickSellAllRow {
  name?: string | null
  code: string
  /** 보유 수량(주). 이 버튼이 주문에 싣는 수다. */
  quantity: number
  /**
   * 증권사가 알려준 매매가능수량. 브리지가 실어 보낼 때만 있다
   * (`bridge_server.py` 가 OPW00018 의 칸이 비면 키를 뺀다).
   * ★없는 것은 0 이 아니다★ 그때는 한 글자도 말하지 않는다(§178).
   */
  sellableQty?: number | null
}

/** 이름이 없으면 종목코드로 말한다 — 빈 괄호를 만들지 않는다. */
function rowLabel(r: QuickSellAllRow): string {
  const name = typeof r.name === 'string' && r.name.length > 0 ? r.name : r.code
  return `${name} 보유 ${r.quantity.toLocaleString()}주 · 매도가능 ${(r.sellableQty as number).toLocaleString()}주`
}

/** 이름을 다 적지 않는다 — 확인창은 OS 대화상자라 길면 잘린다. */
const LOCKED_NAME_LIMIT = 2

/**
 * 묶인 수량이 있는 보유를 세어 확인창에 붙일 경고. 없거나 **모르면** `null`.
 *
 * `null` 인 회에는 확인창이 종전과 **한 글자도 같다**.
 *
 * @param rows            이 회의 보유 목록. 브리지 잔고를 파싱한 `Position[]` 그대로.
 * @param positionsLoaded 잔고를 한 번이라도 읽었는가. 못 읽은 회에는 아무 말도 안 한다
 *                        (§178 — 「묶인 게 없다」와 「모른다」는 다르다).
 */
export function quickSellAllLockedNote(
  rows: readonly QuickSellAllRow[] | null | undefined,
  positionsLoaded: boolean,
): string | null {
  if (!positionsLoaded || !rows || rows.length === 0) return null
  const locked = rows.filter((r) => {
    if (!(typeof r.quantity === 'number' && Number.isFinite(r.quantity) && r.quantity > 0)) return false
    const s = r.sellableQty
    // ★칸이 없는 줄은 세지 않는다★ 구버전 브리지·미지원 계좌는 «묶였는지 모른다» 다.
    if (!(typeof s === 'number' && Number.isFinite(s) && s >= 0)) return false
    return s < r.quantity
  })
  if (locked.length === 0) return null
  const shown = locked.slice(0, LOCKED_NAME_LIMIT).map(rowLabel).join(' / ')
  const rest = locked.length - Math.min(locked.length, LOCKED_NAME_LIMIT)
  const names = rest > 0 ? `${shown} 외 ${rest.toLocaleString()}종목` : shown
  return (
    `⚠ ${locked.length.toLocaleString()}종목은 증권사가 알려준 매매가능수량이 보유 수량보다 적습니다 — ${names}.\n`
    // ★단정하지 않는다(§178)★ 되돌리는 것은 증권사이고 이 화면은 그 답을 아직 못 봤다.
    + '이 버튼은 보유 수량으로 주문하므로 그 종목은 증권사에서 되돌아올 수 있습니다. '
    // ★되는 길을 함께 적는다★ 주문창 매도 [%] 는 매매가능수량을 기준으로 넣는다
    // (`lib/stockPctQty.ts` — 같은 앱의 다른 자리다).
    + '그 종목은 우측 주문창의 매도 [100%] 로 매도가능 수량만큼 낼 수 있습니다.'
  )
}
