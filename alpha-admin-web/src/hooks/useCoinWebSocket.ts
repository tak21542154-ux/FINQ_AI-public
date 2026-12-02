/**
 * useCoinWebSocket — 코인 실시간 호가/시세 WebSocket 훅
 * 서버 /ws/coin 엔드포인트 연결, 마켓 구독/해제, 자동 재연결
 */
import { useEffect, useRef, useCallback, useState } from 'react'
import { wsUrl } from '../lib/config'

const COIN_WS_URL = wsUrl('/ws/coin')

export interface CoinTickerWS {
  market: string
  price: number
  change_rate: number
  volume_24h: number
  high: number
  low: number
  timestamp: number
}

export interface CoinOrderbookWS {
  market: string
  total_ask_size: number
  total_bid_size: number
  asks: { price: number; size: number }[]
  bids: { price: number; size: number }[]
  timestamp: number
}

interface UseCoinWebSocketReturn {
  connected: boolean
  tickers: Record<string, CoinTickerWS>
  orderbooks: Record<string, CoinOrderbookWS>
  subscribe: (market: string) => void
  unsubscribe: (market: string) => void
}

export function useCoinWebSocket(autoMarkets?: string[]): UseCoinWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>()
  const [connected, setConnected] = useState(false)
  const [tickers, setTickers] = useState<Record<string, CoinTickerWS>>({})
  const [orderbooks, setOrderbooks] = useState<Record<string, CoinOrderbookWS>>({})
  const subscribedRef = useRef<Set<string>>(new Set())

  const send = useCallback((msg: Record<string, any>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg))
    }
  }, [])

  const subscribe = useCallback((market: string) => {
    const m = market.toUpperCase()
    subscribedRef.current.add(m)
    send({ action: 'subscribe', market: m })
  }, [send])

  const unsubscribe = useCallback((market: string) => {
    const m = market.toUpperCase()
    subscribedRef.current.delete(m)
    send({ action: 'unsubscribe', market: m })
  }, [send])

  useEffect(() => {
    let alive = true

    function connect() {
      if (!alive) return
      const ws = new WebSocket(COIN_WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        setConnected(true)
        // 기존 구독 복원
        subscribedRef.current.forEach(m => {
          ws.send(JSON.stringify({ action: 'subscribe', market: m }))
        })
        // 자동 구독 마켓
        autoMarkets?.forEach(m => {
          const upper = m.toUpperCase()
          subscribedRef.current.add(upper)
          ws.send(JSON.stringify({ action: 'subscribe', market: upper }))
        })
      }

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data)
          if (data.type === 'coin_ticker') {
            setTickers(prev => ({ ...prev, [data.market]: data }))
          } else if (data.type === 'coin_orderbook') {
            setOrderbooks(prev => ({ ...prev, [data.market]: data }))
          }
        } catch { /* ignore */ }
      }

      ws.onclose = () => {
        setConnected(false)
        if (alive) {
          reconnectTimer.current = setTimeout(connect, 3000)
        }
      }

      ws.onerror = () => ws.close()

      // 30초 핑
      const pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: 'ping' }))
        }
      }, 30_000)

      ws.addEventListener('close', () => clearInterval(pingInterval))
    }

    connect()

    return () => {
      alive = false
      clearTimeout(reconnectTimer.current)
      wsRef.current?.close()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return { connected, tickers, orderbooks, subscribe, unsubscribe }
}
