/**
 * serverStockBalance — 서버 경로(KIS 등 OpenAPI) 국내주식 인스턴스의 잔고 한 벌.
 *
 * 왜 있나(2026-10-28 조각 WO-D1 · Q-180, 쉬리 보고):
 *
 * PC 가 서버 경로(앱키/시크릿) 국내주식 인스턴스를 고르면 잔고·예수금·% 수량 버튼이
 * 비어 있었다 — 이 화면의 잔고(`deposit`·`positions`)는 **키움 OCX 브리지 하나뿐**을
 * 채우는 `useBridgePortfolio` 한 곳에서만 온다(`stockBalanceLink.ts` 머리주석이 이미
 * 「계좌가 브리지인지 OpenAPI 인지는 스토어에 없다」고 적어 뒀던 그 구멍이다). 그래서
 * 서버 경로 계좌를 선택해도 화면은 **다른 계좌**(브리지가 지금 로그인해 있는 계좌)의
 * 잔고를 보여주거나, 브리지가 안 떠 있으면 아무 것도 못 보여줬다.
 *
 * ★`lib/stockPctQty.ts`·`lib/stockOrderBasis.ts` 를 넓히지 않았다★ 그 두 벌은
 * `BalanceUnloadedReason`(브리지 전용 사정 — `bridge_down`/`not_connected`/…)과
 * 그 사정의 문구(`balanceSummaryState.ACTION_BY_REASON` 등)가 전부 "키움 브리지"를
 * 이름으로 적는다. 서버 경로 계좌에 그 문구를 그대로 쓰면 「키움 브리지 프로그램이
 * 실행 중인지 확인해주세요」같은 **거짓 안내**가 나간다(§178) — 그래서 이 파일은
 * 그 두 벌을 복사하지 않고 **셈(`heldQtyOf`·`sellableQtyOf`·`maxStockBuyQty`)만
 * 재사용**하고 사정 문구는 서버 경로 자신의 말로 새로 쓴다.
 *
 * ★브리지 경로는 0줄 변경이다★ 이 파일은 기존 `stockPctQty`·`stockOrderBasis`·
 * `balanceSummaryState`·`depositFieldTrust`·`orderConfirmCapacity` 를 import 하지
 * 않는다 — 그 파일들을 쓰는 브리지 화면은 이 조각이 존재하는지도 모른다.
 */
import type { Position } from '../types'
import type { StockBalanceResp, StockHolding } from '../api/backend'
import { heldQtyOf, sellableQtyOf, NO_STOCK_NOTE, STOCK_PCT_NO_PRICE_NOTE, type StockPctQty } from './stockPctQty'
import { STOCK_FEE_LABEL, maxStockBuyQty } from './stockTradeFee'

/**
 * `/stock-balance` 가 낸 사정 중 이 화면이 구분해 말하는 것.
 * ★모르는 사정은 전부 `'unreadable'` 로 뭉친다★ `unreadable_balance`·`error: …`·
 * `use_crypto_balance`(이 자산군에서는 애초에 안 올 사정)가 전부 "지금은 못 읽었다"
 * 는 사실 하나로 수렴한다 — 각 사정을 가르는 세부 문구는 아직 없다(§178, 지어내지 않음).
 */
export type ServerBalanceReason = 'not_running' | 'unreadable' | null

export function serverBalanceReasonOf(reason: string | null): ServerBalanceReason {
  if (reason === null) return null
  if (reason === 'not_running') return 'not_running'
  return 'unreadable'
}

const ACTION_NOT_RUNNING = '이 인스턴스를 [시작] 한 뒤 다시 확인해 주세요.'
const ACTION_UNREADABLE = '잠시 후 다시 확인해 주세요.'
const ACTION_UNKNOWN = '잠시 후 다시 확인해 주세요.'

/** 서버 경로 사정의 «할 일» 한 줄. 브리지 쪽 어휘(`balanceUnloadedActionNote`)와 분리된 한 벌이다. */
export function serverBalanceActionNote(reason: ServerBalanceReason): string {
  if (reason === 'not_running') return ACTION_NOT_RUNNING
  if (reason === 'unreadable') return ACTION_UNREADABLE
  return ACTION_UNKNOWN
}

/** 백엔드 `holdings` 한 줄(snake_case) → 화면이 쓰는 `Position`. 새 이름 0개 — 받은 값만 옮긴다. */
export function toServerPosition(h: StockHolding): Position {
  const p: Position = {
    code: h.code,
    name: h.name,
    quantity: h.quantity,
    avgPrice: h.avg_price,
    currentPrice: h.current_price,
    profit: h.profit,
    profitRate: h.profit_rate,
    evalAmount: h.eval_amount,
  }
  if (typeof h.sellable_qty === 'number') p.sellableQty = h.sellable_qty
  return p
}

export interface ServerPortfolioState {
  deposit: number | null
  depositLoaded: boolean
  /** `null` = 아직 물어보지 못했다/못 읽었다. `[]` = 물어봤고 보유가 없다. */
  positions: Position[] | null
  positionsLoaded: boolean
  reason: ServerBalanceReason
  /**
   * 이 잔고가 **모의투자 계좌**의 것인가. `null` = 서버가 안 밝혔다(옛 응답) — 화면은
   * 그때 아무 말도 하지 않는다(§178). 브리지 갈래의 `serverKind` 와 같은 자리다.
   */
  isMock: boolean | null
  /**
   * 마지막으로 **값을 실제로 받은** 시각(ms). 순수 함수는 모르므로 `null` 이고,
   * 폴링하는 `useServerPortfolio` 가 성공 회에 채운다. 한 번도 못 받았으면 `null`.
   */
  updatedAt: number | null
}

/** `/stock-balance` 응답 → 화면이 쓰는 잔고 상태. 순수 함수 — 새 요청 0건. */
export function serverPortfolioState(resp: StockBalanceResp): ServerPortfolioState {
  const positions = resp.holdings == null ? null : resp.holdings.map(toServerPosition)
  return {
    deposit: resp.available_cash,
    depositLoaded: resp.available_cash !== null,
    positions,
    positionsLoaded: positions !== null,
    reason: serverBalanceReasonOf(resp.reason),
    isMock: typeof resp.is_mock === 'boolean' ? resp.is_mock : null,
    updatedAt: null,
  }
}

// ── 잔고 탭의 요약·문구 (2026-10-28 · Q-180 잔여) ──────────────────────────────
// ★브리지 어휘를 쓰지 않는다★ 위 머리주석의 이유 그대로 — 서버 경로 계좌에
// 「키움 브리지 연결을 확인해주세요」가 뜨던 것이 이 조각이 고치는 결함이다.
// 판정 모양(`showStats`/`kind`)은 `balanceSummaryState` 와 같게 두어 화면 분기가
// 한 벌로 유지된다.

export interface ServerBalanceSummaryState {
  kind: 'unloaded' | 'empty' | 'ready'
  showStats: boolean
  note: string | null
}

export const SERVER_BALANCE_UNLOADED_NOTE =
  '이 계좌의 잔고를 아직 읽지 못했습니다 — 잠시 후 다시 확인해 주세요.'
export const SERVER_BALANCE_EMPTY_NOTE = '이 계좌에 보유 종목이 없습니다.'

export function serverBalanceSummaryState(args: {
  loaded: boolean
  positionCount: number
  reason: ServerBalanceReason
}): ServerBalanceSummaryState {
  const { loaded, positionCount, reason } = args
  // 값이 실제로 들어와 있으면 플래그보다 데이터가 우선한다(브리지 판정과 같은 방향).
  if (positionCount > 0) return { kind: 'ready', showStats: true, note: null }
  if (!loaded) {
    // 사정을 알면 그 사정의 «할 일»을, 모르면 일반 안내를 붙인다.
    const action = serverBalanceActionNote(reason)
    return {
      kind: 'unloaded',
      showStats: false,
      note: reason === null ? SERVER_BALANCE_UNLOADED_NOTE : `이 계좌의 잔고를 아직 읽지 못했습니다 — ${action}`,
    }
  }
  return { kind: 'empty', showStats: false, note: SERVER_BALANCE_EMPTY_NOTE }
}

/** 수익률을 못 낸 이유 — 서버 경로 계좌용. 브리지 안내를 그대로 쓰면 거짓이 된다. */
export const SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE =
  '수익률은 매입금액을 읽지 못해 계산할 수 없습니다 — 잔고 새로고침 후에도 같으면 이 계좌의 보유 종목 응답을 확인해 주세요.'

export interface ServerBalanceAccountNote {
  text: string
  /** `true` 면 모의투자 — 화면이 경고색으로 세운다. */
  mock: boolean
}

/**
 * 이 잔고가 **어느 계좌의 것인지** 한 줄. 브리지는 한 계좌에만 로그인해 「다른 계좌일 수
 * 있다」는 고지가 필요했지만, 서버 경로는 **선택한 그 인스턴스의 broker** 에게 직접 물은
 * 값이라 그 위험이 없다. 대신 모의/실계좌 구분은 그대로 알려야 한다 — 모의 잔고를 자기
 * 재산으로 읽으면 고객이 가진 돈을 잘못 안다.
 */
export function serverBalanceAccountNote(isMock: boolean | null): ServerBalanceAccountNote | null {
  if (isMock === null) return null
  return isMock
    ? { text: '이 잔고는 선택한 계좌의 모의투자 잔고입니다 — 실제 자금이 아닙니다.', mock: true }
    : { text: '이 잔고는 선택한 서버 경로 계좌(실계좌)의 값입니다.', mock: false }
}

export interface ServerStockPctInput {
  side: 'buy' | 'sell'
  pct: number
  price: number
  deposit: number | null
  depositLoaded: boolean
  positions: Position[] | null
  positionsLoaded: boolean
  code: string | null | undefined
  hasStock: boolean
  reason: ServerBalanceReason
}

/**
 * % 버튼이 서버 경로 계좌에서 채울 수량 — 바탕 셈(보유/매매가능/최대매수)은
 * `stockPctQty` 와 **같은 함수**를 쓴다(`heldQtyOf`·`sellableQtyOf`·`maxStockBuyQty`).
 * 다른 것은 "잔고를 못 읽은 사정"을 말하는 문장뿐이다.
 */
export function serverStockPctQty(input: ServerStockPctInput): StockPctQty {
  const { side, pct, price, deposit, depositLoaded, positions, positionsLoaded, code, hasStock, reason } = input

  if (!hasStock) return { kind: 'notice', note: NO_STOCK_NOTE }

  if (side === 'sell') {
    if (!positionsLoaded) {
      return {
        kind: 'notice',
        note: `보유 수량을 아직 불러오지 못했습니다. ${serverBalanceActionNote(reason)}`,
      }
    }
    const rows = positions ?? []
    const heldQty = heldQtyOf(rows, code)
    const sellableQty = sellableQtyOf(rows, code)
    const sellable =
      typeof sellableQty === 'number' && Number.isFinite(sellableQty) && sellableQty >= 0
        ? Math.min(sellableQty, heldQty)
        : null
    const basisQty = sellable ?? heldQty
    if (basisQty <= 0) {
      if (sellable !== null && heldQty > 0) {
        return {
          kind: 'notice',
          note: `보유 ${heldQty.toLocaleString()}주 중 지금 매도할 수 있는 수량이 0주입니다(증권사가 알려준 매매가능수량).`,
        }
      }
      return { kind: 'notice', note: '이 종목의 보유 수량이 없어 매도 수량을 계산할 수 없습니다.' }
    }
    const target = Math.floor(basisQty * (pct / 100))
    if (target < 1) {
      const label = sellable !== null ? '매도가능' : '보유'
      return {
        kind: 'notice',
        note: `${label} ${basisQty.toLocaleString()}주의 ${pct}% 는 1주 미만이라 계산할 수 없습니다.`,
      }
    }
    return { kind: 'ok', qty: String(Math.min(basisQty, target)) }
  }

  // ── 매수 ──
  if (!Number.isFinite(price) || price <= 0) {
    return { kind: 'notice', note: STOCK_PCT_NO_PRICE_NOTE }
  }
  if (!depositLoaded || typeof deposit !== 'number' || !Number.isFinite(deposit)) {
    return {
      kind: 'notice',
      note: `예수금을 아직 불러오지 못했습니다. ${serverBalanceActionNote(reason)}`,
    }
  }
  if (deposit <= 0) {
    return {
      kind: 'notice',
      note: `증권사가 알려준 매수가능금액이 ${Math.floor(deposit).toLocaleString()}원이라 매수 수량을 계산할 수 없습니다.`,
    }
  }
  const budget = deposit * (pct / 100)
  const target = maxStockBuyQty(budget, price)
  if (target < 1) {
    if (Math.floor(budget / price) >= 1) {
      return {
        kind: 'notice',
        note: `매수가능금액의 ${pct}% 로는 수수료(${STOCK_FEE_LABEL})까지 내면 1주가 모자랍니다.`,
      }
    }
    return { kind: 'notice', note: '매수가능금액 대비 현재가가 높아 1주도 매수할 수 없습니다.' }
  }
  return { kind: 'ok', qty: String(target) }
}

export interface ServerStockOrderBasis {
  label: string
  value: string
  known: boolean
  note: string | null
}

export interface ServerStockOrderBasisInput {
  side: 'buy' | 'sell'
  hasStock: boolean
  deposit: number | null
  depositLoaded: boolean
  heldQty: number | null
  sellableQty?: number | null
  reason: ServerBalanceReason
}

/** 주문패널 기준 상자 — `stockOrderBasis` 와 같은 모양, 서버 경로의 말로 쓴다. */
export function serverStockOrderBasis(input: ServerStockOrderBasisInput): ServerStockOrderBasis {
  const { side, hasStock, deposit, depositLoaded, heldQty, sellableQty = null, reason } = input

  if (side === 'buy') {
    if (!depositLoaded || typeof deposit !== 'number' || !Number.isFinite(deposit)) {
      return { label: '매수가능 (예수금)', value: '— 원', known: false, note: serverBalanceActionNote(reason) }
    }
    return {
      label: '매수가능 (예수금)',
      value: `${Math.floor(deposit).toLocaleString()} 원`,
      known: true,
      note: null,
    }
  }

  if (!hasStock) return { label: '보유', value: '— 주', known: false, note: NO_STOCK_NOTE }
  if (heldQty === null || !Number.isFinite(heldQty)) {
    return { label: '보유', value: '— 주', known: false, note: serverBalanceActionNote(reason) }
  }
  const sellable =
    typeof sellableQty === 'number' && Number.isFinite(sellableQty) && sellableQty >= 0
      ? Math.min(sellableQty, heldQty)
      : null
  if (sellable === null) {
    return { label: '보유', value: `${heldQty.toLocaleString()} 주`, known: true, note: null }
  }
  return {
    label: '매도가능',
    value: `${sellable.toLocaleString()} 주`,
    known: true,
    note: sellable < heldQty
      ? `보유 ${heldQty.toLocaleString()}주 중 증권사가 알려준 매매가능수량입니다.`
      : null,
  }
}
