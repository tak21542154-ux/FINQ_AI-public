// Bridge HTTP API client — alpha-desktop ↔ bridge_server.py (기본 localhost:5000)
// 모든 키움/증권사 호출은 bridge 를 통해 들어감. 브리지는 데스크톱 로컬 OCX 연결로
// 백엔드(Render)와 별개다. base URL은 중앙 config(VITE_BRIDGE_URL)에서 관리.

import { BRIDGE_BASE } from '../lib/config'

export interface Quote {
  ok: boolean
  code: string
  name?: string
  price?: number
  change?: number
  changeRate?: number
  open?: number
  high?: number
  low?: number
  volume?: number
}

export interface OrderbookLevel {
  price: number
  volume: number
}

export interface OrderbookData {
  ok: boolean
  asks: OrderbookLevel[]
  bids: OrderbookLevel[]
  currentPrice?: number
}

export interface BalanceItem {
  code: string
  name: string
  quantity: number
  avgPrice: number
  currentPrice: number
  evalAmount: number
  profitLoss: number
  profitRate: number
}

export interface BalanceData {
  ok: boolean
  /**
   * `ok === false` 인 회에 브리지가 **사유를 함께 보낸다**
   * (`broker_bridge/bridge_server.py:1075` `{"ok": False, "error": "not connected"}`).
   * 종전에는 이 칸이 타입에 **0개**여서 받는 쪽이 사유를 꺼낼 수조차 없었다 —
   * 온보딩 3단계(`Step3AccountPwd`)가 그 사유를 버리고 고정 문장 하나로 막았다.
   * 백엔드 어댑터는 진작부터 이 칸을 싣는다(`kiwoom_bridge_broker.py:243`).
   */
  error?: string
  account_no?: string
  total_buy?: number
  total_eval?: number
  total_profit?: number
  total_profit_rate?: number
  deposit?: number
  positions?: BalanceItem[]
}

export interface Execution {
  time: string
  code: string
  name: string
  type: string
  qty: number
  price: number
  order_no: string
  status: string
}

export interface OrderResult {
  ok: boolean
  result?: number
  code?: string
  qty?: number
  price?: number
  error?: string
}

/**
 * 브리지 응답 대기 상한(ms).
 *
 * ★2026-08-15 실장애 사후조치★ `fetch` 는 기본 타임아웃이 없다. 브리지(사용자 PC
 * 의 키움 OCX 프록시)가 안 떠 있거나 방화벽이 패킷을 조용히 버리면 연결 거부가
 * 아니라 **무한 대기**가 되고, 그 프로미스를 기다리는 화면이 통째로 굳는다.
 * 브리지는 로컬(localhost)이므로 정상이라면 응답이 즉시 온다 — 짧게 잡는다.
 */
export const BRIDGE_TIMEOUT_MS = 5_000

export async function bridgeFetch(path: string, init?: RequestInit): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), BRIDGE_TIMEOUT_MS)
  try {
    return await fetch(`${BRIDGE_BASE}${path}`, { cache: 'no-store', ...init, signal: ctl.signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`${path} → 브리지가 ${BRIDGE_TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다.`)
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await bridgeFetch(path)
  if (!res.ok) throw new Error(`${path} → ${res.status}`)
  return res.json()
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await bridgeFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${path} → ${res.status}`)
  return res.json()
}

/**
 * 종목코드 쿼리 인코딩 — 시세 조회 3종(`fetchQuote`/`fetchOrderbook`/`fetchDailyChart`) 전용.
 * 국내 종목코드는 6자리 숫자다. 형식이 아니면 브리지에 요청을 보내지 않고 즉시 거부한다
 * (`backend.ts` 는 이미 `encodeURIComponent` 를 쓰는데 이 파일만 검증·인코딩 없이 그대로 붙였었다).
 */
function encodeStockCode(code: string): string {
  if (!/^\d{6}$/.test(code)) throw new Error(`유효하지 않은 종목코드입니다: ${code}`)
  return encodeURIComponent(code)
}

export async function fetchQuote(code: string)        { return get<Quote>(`/quote?code=${encodeStockCode(code)}`) }
export async function fetchOrderbook(code: string)    { return get<OrderbookData>(`/orderbook?code=${encodeStockCode(code)}`) }
export async function fetchBalance()                  { return get<BalanceData>('/balance') }
export async function fetchDeposit()                  { return get<{ ok: boolean; deposit: number }>('/deposit') }
export async function fetchExecutions()               { return get<{ ok: boolean; executions: Execution[]; has_more?: boolean | null }>('/executions') }
export async function fetchChejan()                   { return get<{ ok: boolean; chejan: unknown[] }>('/chejan') }
export async function fetchDailyChart(code: string, count = 60) {
  return get<{ ok: boolean; candles: { time: number; open: number; high: number; low: number; close: number; volume: number }[] }>(
    `/chart?code=${encodeStockCode(code)}&count=${count}`
  )
}

export async function orderBuy(args: { code: string; qty: number; price?: number; order_type?: '00' | '03' }) {
  return post<OrderResult>('/order/buy', args)
}
export async function orderSell(args: { code: string; qty: number; price?: number; order_type?: '00' | '03' }) {
  return post<OrderResult>('/order/sell', args)
}
export async function orderCancel(args: { orig_order_no: string; code: string; qty: number }) {
  return post<OrderResult>('/order/cancel', args)
}
export async function orderModify(args: { orig_order_no: string; code: string; qty: number; price: number; order_type?: '00' | '03' }) {
  return post<OrderResult>('/order/modify', args)
}

export async function fetchHealth() {
  return get<{ ok: boolean; connected: boolean; accounts?: string[]; account_no?: string; version?: string }>('/health')
}
