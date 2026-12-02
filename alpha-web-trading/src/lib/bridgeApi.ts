/**
 * bridgeApi.ts — 키움 브릿지 API v3 (localhost:5000)
 * HTTP 환경에서만 동작 (HTTPS에서는 Mixed Content 차단)
 *
 * v3 추가: 주문정정/취소, 체결내역, 실시간체결알림, 잔고(보유종목)
 */

import { BRIDGE_URL } from './config';

export interface BridgeHealth {
  ok: boolean;
  connected: boolean;
  accounts: string[];
  account_no?: string;
  version?: string;
}

export interface QuoteData {
  ok: boolean;
  code: string;
  name: string;
  price: number;
  change?: number;
  changeRate?: number;
  open?: number;
  high?: number;
  low?: number;
  base?: number;
  volume?: number;
  per?: number;
  pbr?: number;
}

export interface OrderBookData {
  ok: boolean;
  asks: { price: number; volume: number }[];
  bids: { price: number; volume: number }[];
  currentPrice?: number;
}

export interface HoldingItem {
  shcode: string;
  hname: string;
  qty: number;
  avg_price: number;
  current_price: number;
  profit?: number;
  profit_rate: number;
  eval_amount?: number;
}

export interface BalanceData {
  ok: boolean;
  deposit: number;
  total_buy?: number;
  total_eval?: number;
  total_profit?: number;
  total_profit_rate?: number;
  account_no?: string;
  holdings?: HoldingItem[];
}

export interface ExecutionItem {
  time: string;
  code: string;
  name: string;
  type: string;
  qty: number;
  price: number;
  order_no: string;
  status: string;
}

export interface ChejanItem {
  type: string;
  gubun: string;
  order_no: string;
  orig_order_no?: string;
  code: string;
  name: string;
  order_type: string;
  order_status: string;
  order_qty: number;
  order_price: number;
  exec_qty: number;
  exec_price: number;
  remain_qty: number;
  timestamp: string;
}

export interface OrderResult {
  ok: boolean;
  result?: number;
  code?: string;
  qty?: number;
  price?: number;
  orig_order_no?: string;
  error?: string;
}

let bridgeAvailable: boolean | null = null;

export async function checkBridge(): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch(`${BRIDGE_URL}/health`, { signal: ctrl.signal });
    const data = await res.json();
    bridgeAvailable = Boolean(data.ok && data.connected);
    return bridgeAvailable;
  } catch {
    bridgeAvailable = false;
    return false;
  }
}

export async function getQuote(code: string): Promise<QuoteData | null> {
  try {
    const res = await fetch(`${BRIDGE_URL}/quote?code=${code}`, {
      signal: AbortSignal.timeout(3000)
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function getOrderBook(code: string): Promise<OrderBookData | null> {
  try {
    const res = await fetch(`${BRIDGE_URL}/orderbook?code=${code}`, {
      signal: AbortSignal.timeout(3000)
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function getBalance(): Promise<BalanceData | null> {
  try {
    const res = await fetch(`${BRIDGE_URL}/balance`, {
      signal: AbortSignal.timeout(5000)
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function getExecutions(): Promise<{ ok: boolean; executions: ExecutionItem[] } | null> {
  try {
    const res = await fetch(`${BRIDGE_URL}/executions`, {
      signal: AbortSignal.timeout(5000)
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function getChejanHistory(): Promise<{ ok: boolean; chejan: ChejanItem[] } | null> {
  try {
    const res = await fetch(`${BRIDGE_URL}/chejan`, {
      signal: AbortSignal.timeout(3000)
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function orderBuy(
  code: string, qty: number, price: number, orderType: string = '00'
): Promise<OrderResult> {
  try {
    const res = await fetch(`${BRIDGE_URL}/order/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, qty, price, order_type: orderType }),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function orderSell(
  code: string, qty: number, price: number, orderType: string = '00'
): Promise<OrderResult> {
  try {
    const res = await fetch(`${BRIDGE_URL}/order/sell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, qty, price, order_type: orderType }),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function orderModify(
  origOrderNo: string, code: string, qty: number, price: number, orderType: string = '00'
): Promise<OrderResult> {
  try {
    const res = await fetch(`${BRIDGE_URL}/order/modify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orig_order_no: origOrderNo, code, qty, price, order_type: orderType }),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function orderCancel(
  origOrderNo: string, code: string, qty: number
): Promise<OrderResult> {
  try {
    const res = await fetch(`${BRIDGE_URL}/order/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orig_order_no: origOrderNo, code, qty }),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
