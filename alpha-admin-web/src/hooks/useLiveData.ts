/**
 * useLiveData — 키움 OCX 브리지(고객 PC 로컬 프로세스) REST 폴링 + WebSocket 이중 연결 훅
 * ⚠️ 브리지는 백엔드 WS와 완전히 별개다. URL 은 VITE_BRIDGE_URL / VITE_BRIDGE_WS_URL 로 분리.
 * 기본값: http://localhost:5000 (REST, 5초 폴링) / ws://localhost:5001 (실시간 푸시)
 */
import { useState, useEffect, useRef, useCallback } from 'react'
import { BRIDGE_REST, BRIDGE_WS } from '../lib/config'

const POLL_INTERVAL = 5000

// ── Types ─────────────────────────────────────────────
export interface QuoteData {
  code: string
  name?: string
  price: number
  change?: number
  changeRate?: number
  volume?: number
  high?: number
  low?: number
  open?: number
  time?: string
}

export interface OrderBookEntry {
  price: number
  quantity: number
}

export interface OrderBookData {
  code: string
  asks: OrderBookEntry[]  // 매도호가 (높→낮)
  bids: OrderBookEntry[]  // 매수호가 (높→낮)
}

export interface BalanceItem {
  code: string
  name: string
  qty: number
  avgPrice: number
  currentPrice: number
  profit: number
  profitRate: number
}

export interface BalanceData {
  cash: number
  totalAsset: number
  items: BalanceItem[]
}

export interface ExecutionData {
  code: string
  name?: string
  side: 'buy' | 'sell'
  qty: number
  price: number
  time: string
}

// ── Bridge connection status ──────────────────────────
export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected'

// ── Main Hook ─────────────────────────────────────────
export function useLiveData() {
  const [currentCode, setCurrentCode] = useState<string>('005930')
  const [quote, setQuote] = useState<QuoteData | null>(null)
  const [orderbook, setOrderbook] = useState<OrderBookData | null>(null)
  const [balance, setBalance] = useState<BalanceData | null>(null)
  const [executions, setExecutions] = useState<ExecutionData[]>([])
  const [restStatus, setRestStatus] = useState<ConnectionStatus>('disconnected')
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>('disconnected')
  const wsRef = useRef<WebSocket | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const codeRef = useRef(currentCode)

  // Keep ref synced
  useEffect(() => { codeRef.current = currentCode }, [currentCode])

  // ── REST fetch helpers ──────────────────────────────
  const fetchJSON = useCallback(async <T>(path: string): Promise<T | null> => {
    try {
      const res = await fetch(`${BRIDGE_REST}${path}`, { signal: AbortSignal.timeout(4000) })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  }, [])

  const checkHealth = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`${BRIDGE_REST}/health`, { signal: AbortSignal.timeout(3000) })
      return res.ok
    } catch {
      return false
    }
  }, [])

  // ── Poll quote + orderbook ──────────────────────────
  const pollData = useCallback(async () => {
    const code = codeRef.current
    if (!code) return

    const [q, ob] = await Promise.all([
      fetchJSON<QuoteData>(`/quote?code=${code}`),
      fetchJSON<OrderBookData>(`/orderbook?code=${code}`),
    ])

    if (q) {
      setQuote(q)
      setRestStatus('connected')
    } else {
      setRestStatus('disconnected')
    }

    if (ob) {
      setOrderbook(ob)
    }
  }, [fetchJSON])

  // ── Fetch balance ───────────────────────────────────
  const fetchBalance = useCallback(async () => {
    const b = await fetchJSON<BalanceData>('/balance')
    if (b) setBalance(b)
  }, [fetchJSON])

  // ── Switch stock ────────────────────────────────────
  const switchStock = useCallback(async (code: string) => {
    setCurrentCode(code)
    setQuote(null)
    setOrderbook(null)

    // Call /switch to register with bridge
    try {
      await fetch(`${BRIDGE_REST}/switch?code=${code}`, { signal: AbortSignal.timeout(3000) })
    } catch {
      // Will be caught by next poll
    }

    // Immediate fetch after switch
    const [q, ob] = await Promise.all([
      fetchJSON<QuoteData>(`/quote?code=${code}`),
      fetchJSON<OrderBookData>(`/orderbook?code=${code}`),
    ])
    if (q) { setQuote(q); setRestStatus('connected') }
    if (ob) setOrderbook(ob)
  }, [fetchJSON])

  // ── Order (buy/sell) ────────────────────────────────
  const placeOrder = useCallback(async (
    side: 'buy' | 'sell',
    code: string,
    qty: number,
    price: number
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch(`${BRIDGE_REST}/order/${side}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, qty, price }),
        signal: AbortSignal.timeout(5000),
      })
      const data = await res.json()
      if (res.ok) {
        // Refresh balance after order
        setTimeout(fetchBalance, 1000)
        return { success: true, message: data.message || '주문 완료' }
      }
      return { success: false, message: data.message || `주문 실패 (${res.status})` }
    } catch (e: any) {
      return { success: false, message: e.message || 'Bridge 연결 실패' }
    }
  }, [fetchBalance])

  // ── Cancel order ────────────────────────────────────
  const cancelOrder = useCallback(async (
    code: string,
    origOrderNo: string
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch(`${BRIDGE_REST}/order/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, orig_order_no: origOrderNo }),
        signal: AbortSignal.timeout(5000),
      })
      const data = await res.json()
      return { success: res.ok, message: data.message }
    } catch (e: any) {
      return { success: false, message: e.message || 'Bridge 연결 실패' }
    }
  }, [])

  // ── WebSocket connection ────────────────────────────
  useEffect(() => {
    let ws: WebSocket
    let reconnectTimer: ReturnType<typeof setTimeout>

    const connect = () => {
      setWsStatus('connecting')
      try {
        ws = new WebSocket(BRIDGE_WS)
        wsRef.current = ws

        ws.onopen = () => {
          setWsStatus('connected')
        }

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data)
            const code = codeRef.current

            if (msg.type === 'quote' && msg.code === code) {
              setQuote(msg.data)
            } else if (msg.type === 'orderbook' && msg.code === code) {
              setOrderbook(msg.data)
            } else if (msg.type === 'execution') {
              setExecutions(prev => [msg.data, ...prev].slice(0, 50))
              // Refresh balance on execution
              setTimeout(fetchBalance, 500)
            }
          } catch { /* ignore parse errors */ }
        }

        ws.onclose = () => {
          setWsStatus('disconnected')
          wsRef.current = null
          reconnectTimer = setTimeout(connect, 5000)
        }

        ws.onerror = () => {
          setWsStatus('disconnected')
          ws.close()
        }
      } catch {
        setWsStatus('disconnected')
        reconnectTimer = setTimeout(connect, 5000)
      }
    }

    connect()

    return () => {
      clearTimeout(reconnectTimer)
      if (wsRef.current) {
        wsRef.current.onclose = null
        wsRef.current.close()
      }
    }
  }, [fetchBalance])

  // ── REST Polling ────────────────────────────────────
  useEffect(() => {
    // Initial health check + data fetch
    checkHealth().then(ok => {
      setRestStatus(ok ? 'connected' : 'disconnected')
      if (ok) {
        pollData()
        fetchBalance()
      }
    })

    // Start polling interval
    pollRef.current = setInterval(pollData, POLL_INTERVAL)

    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [checkHealth, pollData, fetchBalance])

  // ── Derived status ──────────────────────────────────
  const connected = restStatus === 'connected' || wsStatus === 'connected'

  return {
    // State
    currentCode,
    quote,
    orderbook,
    balance,
    executions,
    connected,
    restStatus,
    wsStatus,

    // Actions
    switchStock,
    placeOrder,
    cancelOrder,
    fetchBalance,
  }
}
