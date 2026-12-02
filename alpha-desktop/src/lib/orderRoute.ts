import { stockPctQty, type StockPctQty } from './stockPctQty'
/**
 * orderRoute — 수동 주문이 «어느 길»로 나가는가 (순수) · WO-D1 (2026-10-28)
 *
 * ★결함 — 소스로 셌다★ PC 국내주식 수동주문(주문창·빠른실행·전략패널 수동 3버튼)은 선택
 * 계좌가 한국투자(REST, connection_type 'openapi')여도 **무조건** 로컬 키움 브리지
 * (`api/bridge.ts` orderBuy/orderSell → localhost:5000)로만 나갔다. 브리지가 없는 KIS
 * 고객은 [매수] 를 누르면 5초 타임아웃이었다. 미국주식만 `placeInstanceOrder` 였다.
 *
 * ★규칙 — 브리지 갈래는 OCX 인스턴스뿐이다★
 *   · 국내주식이 아니면(미국주식·코인·선물…)               → 'server'
 *   · `connectionType === 'ocx'`                          → 'bridge'
 *   · `connectionType === 'openapi'`(KIS·모의 포함)        → 'server'
 *   · 연결 방식을 «모른다»(구버전 응답·옛 로컬 계좌)       → 키움·OCX 전용 증권사면 'bridge',
 *     아니면 'server' (`stockOpenOrdersAskable` 의 폴백과 같은 방향 — 아는 것이 늘지 않았는데
 *     답을 뒤집지 않는다)
 *   · 인스턴스가 아예 없다                                  → 'bridge' (종전 그대로. 계좌를
 *     정하는 것은 브리지 로그인이다 — 이 갈래는 확인창이 그렇게 말한다)
 *
 * ★모의 탭인데 브리지가 실서버면 브리지 주문을 막는다(정찰 P1-5)★ `isMock` 은 고객이 계좌를
 * 만들 때 고른 «표시» 이고 `bridgeServerKind` 는 키움이 «지금 로그인해 있는 서버» 라고 밝힌
 * 값이다. 탭은 모의인데 브리지는 실서버면 돈이 실제로 나간다 — 문구 경고로는 모자라 전송 자체를
 * 하지 않는다. 서버 갈래는 이 값과 무관하다(브리지를 안 쓴다).
 *
 * ★여기는 판정만 한다★ 주문 인자·호출은 호출부 그대로다.
 */

import { brokerAssetClass } from '../types'
import { OCX_KIWOOM_ONLY_BROKER_IDS } from './brokerSupport'
import type { BridgeServerKind } from './bridgeBalance'

export type ManualOrderRoute = 'bridge' | 'server'

/** 판정에 필요한 인스턴스의 칸들만. */
export interface OrderRouteInstance {
  assetClass?: string | null
  brokerType?: string | null
  connectionType?: string | null
  isMock?: boolean | null
}

function lc(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase()
}

/** 연결 방식을 모를 때의 폴백 — 키움이거나 «OCX 말고 길이 없는» 증권사면 브리지로 본다. */
function ocxLeaning(brokerType: string | null | undefined): boolean {
  const b = lc(brokerType)
  return b === 'kiwoom' || OCX_KIWOOM_ONLY_BROKER_IDS.includes(b)
}

export function pickOrderRoute(inst: OrderRouteInstance | null | undefined): ManualOrderRoute {
  if (!inst) return 'bridge'
  const ac = lc(inst.assetClass) || brokerAssetClass(inst.brokerType ?? '')
  if (ac !== 'stock') return 'server'
  const ct = lc(inst.connectionType)
  if (ct === 'ocx') return 'bridge'
  if (ct === 'openapi') return 'server'
  return ocxLeaning(inst.brokerType) ? 'bridge' : 'server'
}

/** 모의 탭인데 브리지가 실서버라 브리지 주문을 막을 때 고객에게 보이는 사유. */
export const ORDER_BLOCK_MOCK_TAB_REAL_BRIDGE =
  '주문이 나가지 않았습니다 — 지금 고른 탭은 모의투자인데 키움 브리지는 실서버에 로그인해 있어 실제 자금으로 나갈 수 있습니다. '
  + '브리지를 모의투자 서버로 다시 로그인하거나, 실계좌 탭에서 주문해 주세요.'

/** 브리지 갈래에서만 의미가 있다. 막아야 하면 사유, 아니면 `null`. */
export function bridgeOrderBlockReason(p: {
  isMock?: boolean | null
  bridgeServerKind?: BridgeServerKind | undefined
}): string | null {
  return p.isMock === true && p.bridgeServerKind === 'real' ? ORDER_BLOCK_MOCK_TAB_REAL_BRIDGE : null
}

export interface ManualOrderPlan {
  route: ManualOrderRoute
  /** `null` 이면 보내도 된다. 문자열이면 **전송하지 않고** 이 사유를 보여 준다. */
  blockReason: string | null
}

/** 호출부 한 줄용 — 길과 차단 사유를 같이 낸다. 서버 갈래는 브리지 값을 보지 않는다. */
export function planManualOrder(
  inst: OrderRouteInstance | null | undefined,
  bridgeServerKind: BridgeServerKind | undefined,
): ManualOrderPlan {
  const route = pickOrderRoute(inst)
  if (route === 'server') return { route, blockReason: null }
  return { route, blockReason: bridgeOrderBlockReason({ isMock: inst?.isMock, bridgeServerKind }) }
}

/** 서버 갈래 계좌의 미체결 정정·취소 — 서버에 그 길이 없어 이 화면은 하지 않는다(§178 · 성공 위장 금지). */
export const SERVER_ROUTE_NO_CANCEL_TEXT =
  '서버 경로 인스턴스는 이 화면에서 정정/취소를 아직 지원하지 않습니다 — 증권사 앱(HTS/MTS)에서 해주세요.'

/** 서버 갈래 시세를 못 받았을 때(전략 패널 수동 매수) — 브리지 문제가 아니다. */
export const SERVER_ROUTE_NO_PRICE_TEXT =
  '현재가를 서버에서 받지 못했습니다 — 잠시 뒤 다시 시도해 주세요(이 계좌는 키움 브리지를 쓰지 않습니다).'

/** 서버 갈래 국내주식 — 이 화면은 그 계좌의 매수가능·보유를 아직 읽지 않는다(브리지 잔고는 다른 계좌일 수 있다). */
export const SERVER_ROUTE_NO_BALANCE_NOTE =
  '이 계좌는 키움 브리지가 아닌 서버 경로라 이 화면이 매수가능·보유 수량을 아직 읽지 않습니다 — 수량은 직접 입력해 주세요(주문 가능 여부는 증권사가 판정합니다).'

/** 빠른실행(동시매입·잔고일괄매도) — 잔고·시세·주문이 전부 키움 브리지 전제다. */
export const SERVER_ROUTE_NO_QUICK_ACTION_TEXT =
  '서버 경로 계좌는 빠른 실행(동시매입·잔고일괄매도)을 아직 지원하지 않습니다 — 주문창에서 종목별로 주문해 주세요.'

/** 서버 갈래 수동 주문 - 전략이 다른 계좌 것이면 보내지 않는다(확인창이 말한 계좌와 실제 계좌가 갈리면 안 된다). */
export const SERVER_ROUTE_OTHER_ACCOUNT_TEXT =
  '이 전략은 지금 고른 탭이 아닌 다른 계좌의 전략이라 주문이 나가지 않았습니다 — 그 계좌 탭에서 주문해 주세요.'


// ── Q-180(2026-10-28) — 서버 갈래 국내주식의 매수 [%] ─────────────────────────
// 백엔드 `GET /api/instances/{id}/stock-balance` 가 **그 계좌**의 매수가능 현금
// (`available_cash`)을 이미 준다. 브리지 잔고(다른 계좌일 수 있음) 대신 그 값으로
// 매수 수량을 센다. 판정은 브리지 갈래와 같은 `stockPctQty` 한 벌이다(새 규칙 0개).
// ★매도는 여전히 직접 입력★ 서버에 «인스턴스 보유 수량» 조회가 없어 지어내지 않는다.
// 클릭할 때 한 번만 묻는다 — 폴링 없음(저사양 PC 원칙).

export interface ServerStockBalanceLike {
  available_cash: number | null
  cash_field: string | null
  reason: string | null
}

const SERVER_BALANCE_REASON_TEXT: Record<string, string> = {
  not_running: '계좌가 가동 중이 아니라 매수가능 금액을 읽지 못했습니다 — 계좌를 시작한 뒤 다시 눌러 주세요.',
  unreadable_balance: '증권사가 매수가능 금액을 알려주지 않았습니다 — 수량은 직접 입력해 주세요.',
}

export function serverBalanceReasonText(reason: string | null | undefined): string {
  if (!reason) return SERVER_ROUTE_NO_BALANCE_NOTE
  return SERVER_BALANCE_REASON_TEXT[reason]
    ?? `매수가능 금액을 읽지 못했습니다(${reason}) — 수량은 직접 입력해 주세요.`
}

export async function serverStockBuyPctQty(p: {
  pct: number
  price: number
  hasStock: boolean
  fetchBalance: () => Promise<ServerStockBalanceLike>
}): Promise<StockPctQty> {
  if (!p.hasStock) return stockPctQty({
    side: 'buy', pct: p.pct, price: p.price, deposit: 0, depositLoaded: false,
    depositField: null, heldQty: null, hasStock: false, isUsStock: false,
  })
  let bal: ServerStockBalanceLike
  try {
    bal = await p.fetchBalance()
  } catch {
    return { kind: 'notice', note: '매수가능 금액을 서버에서 받지 못했습니다 — 잠시 뒤 다시 눌러 주세요(수량은 직접 입력할 수 있습니다).' }
  }
  if (typeof bal.available_cash !== 'number' || !Number.isFinite(bal.available_cash)) {
    return { kind: 'notice', note: serverBalanceReasonText(bal.reason) }
  }
  return stockPctQty({
    side: 'buy',
    pct: p.pct,
    price: p.price,
    deposit: bal.available_cash,
    depositLoaded: true,
    depositField: bal.cash_field,
    heldQty: null,
    hasStock: true,
    isUsStock: false,
  })
}


// ── Q-180 잔여 — 서버 갈래 국내주식의 매도 [%] ───────────────────────────────
// 백엔드 `stock-holdings` 가 그 계좌의 보유·매도가능 수량을 준다. 판정은 같은 `stockPctQty`.
export interface ServerStockHoldingsLike {
  items: { code: string; qty: number; sellable_qty: number | null }[] | null
  reason: string | null
}

const SERVER_HOLDINGS_REASON_TEXT: Record<string, string> = {
  not_running: '계좌가 가동 중이 아니라 보유 수량을 읽지 못했습니다 — 계좌를 시작한 뒤 다시 눌러 주세요.',
  unreadable_holdings: '증권사가 보유 수량을 알려주지 않았습니다 — 수량은 직접 입력해 주세요.',
}

export async function serverStockSellPctQty(p: {
  pct: number
  price: number
  code: string | null | undefined
  fetchHoldings: () => Promise<ServerStockHoldingsLike>
}): Promise<StockPctQty> {
  const code = (p.code ?? '').trim()
  if (!code) return stockPctQty({
    side: 'sell', pct: p.pct, price: p.price, deposit: 0, depositLoaded: false,
    depositField: null, heldQty: null, hasStock: false, isUsStock: false,
  })
  let h: ServerStockHoldingsLike
  try {
    h = await p.fetchHoldings()
  } catch {
    return { kind: 'notice', note: '보유 수량을 서버에서 받지 못했습니다 — 잠시 뒤 다시 눌러 주세요(수량은 직접 입력할 수 있습니다).' }
  }
  if (!Array.isArray(h.items)) {
    const r = h.reason ?? ''
    return { kind: 'notice', note: SERVER_HOLDINGS_REASON_TEXT[r] ?? `보유 수량을 읽지 못했습니다(${r || '사유 없음'}) — 수량은 직접 입력해 주세요.` }
  }
  const row = h.items.find((x) => x.code === code)
  return stockPctQty({
    side: 'sell',
    pct: p.pct,
    price: p.price,
    deposit: 0,
    depositLoaded: false,
    depositField: null,
    heldQty: row ? row.qty : 0,
    sellableQty: row ? row.sellable_qty : null,
    hasStock: true,
    isUsStock: false,
  })
}
