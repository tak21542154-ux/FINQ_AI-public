import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'
import type { Stock, OrderBook } from '../types'
import { BRIDGE_BASE, BRIDGE_WS_BASE } from '../lib/config'
import { bridgeFetch } from '../api/bridge'
import { parseChejanOrder, recordChejanOrder, mergeLiveOrders, clearLiveOrders } from '../lib/chejanOrders'
import type { ChejanMsg } from '../lib/chejanOrders'

// 브리지는 데스크톱 로컬 OCX 연결 — 백엔드(Render)와 별개.
const WS_URL = BRIDGE_WS_BASE
const HEALTH_URL = `${BRIDGE_BASE}/health`
const DEFAULT_CODES = ['005930', '000660', '035720']
const STOCK_NAMES: Record<string, string> = {
  '005930': '삼성전자',
  '000660': 'SK하이닉스',
  '035720': '카카오',
  '005380': '현대차',
  '373220': 'LG에너지솔루션',
}

type QuoteMsg = {
  type: 'quote'
  code: string
  data: {
    name?: string
    price?: number | string
    change?: number | string
    change_rate?: number | string
    volume?: number | string
  }
}

type OrderbookLevel = { price: number; volume: number }
type OrderbookMsg = {
  type: 'orderbook'
  code: string
  data?: {
    asks?: OrderbookLevel[]
    bids?: OrderbookLevel[]
  }
  asks?: OrderbookLevel[]
  bids?: OrderbookLevel[]
}

type SnapshotMsg = {
  type: 'snapshot'
  quotes?: Record<string, QuoteMsg['data']>
  orderbooks?: string[]
  chejan?: unknown[]
}

type AnyMsg = QuoteMsg | OrderbookMsg | SnapshotMsg | { type: string; [k: string]: unknown }

function num(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return v
  if (typeof v === 'string') {
    const cleaned = v.replace(/[+,%\s]/g, '')
    const n = Number(cleaned)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

export function useBridgeWS() {
  const setSelectedStock = useAppStore((s) => s.setSelectedStock)
  const setOrderBook     = useAppStore((s) => s.setOrderBook)
  const setOrders        = useAppStore((s) => s.setOrders)
  // 2026-07: 초기값 '005930' 제거 — 미선택 상태 자동 선택(빈상태 무력화) 차단
  const selectedCodeRef  = useRef<string>('')

  // 현재 선택 종목 추적 — 호가/시세 필터링용
  useEffect(() => {
    return useAppStore.subscribe((state) => {
      if (state.selectedStock?.code) selectedCodeRef.current = state.selectedStock.code
    })
  }, [])

  useEffect(() => {
    let ws: WebSocket | null = null
    let pingTimer: number | null = null
    let reconnectTimer: number | null = null
    let healthTimer: number | null = null
    let closed = false

    const pollHealth = async () => {
      try {
        // 타임아웃 없는 fetch 는 브리지가 응답하지 않을 때 영원히 매달린다.
        const r = await bridgeFetch('/health')
        if (!r.ok) return
        await r.json().catch(() => null)
      } catch {
        // bridge 미기동 — 무시 (WS 재연결이 알아서 처리)
      }
    }

    const handleQuote = (msg: QuoteMsg) => {
      const d = msg.data || {}
      const code = msg.code
      const stock: Stock = {
        code,
        name: (d.name as string) || STOCK_NAMES[code] || code,
        price: Math.abs(num(d.price)),
        change: num(d.change),
        changeRate: num(d.change_rate),
        volume: num(d.volume),
      }
      // 선택 종목과 일치할 때만 메인 카드 업데이트
      if (code === selectedCodeRef.current) {
        setSelectedStock(stock)
        // ChartPanel 이 들을 수 있도록 글로벌 이벤트 발행
        window.dispatchEvent(new CustomEvent('alpha:tick', { detail: stock }))
      }
    }

    const handleOrderbook = (msg: OrderbookMsg) => {
      const code = msg.code
      if (code !== selectedCodeRef.current) return
      const asks = (msg.data?.asks ?? msg.asks ?? []) as OrderbookLevel[]
      const bids = (msg.data?.bids ?? msg.bids ?? []) as OrderbookLevel[]
      if (asks.length === 0 && bids.length === 0) return
      const ob: OrderBook = {
        askPrices: asks.slice(0, 10).map((l) => ({ price: num(l.price), volume: num(l.volume) })),
        bidPrices: bids.slice(0, 10).map((l) => ({ price: num(l.price), volume: num(l.volume) })),
      }
      setOrderBook(ob)
    }

    // 실시간 체결통보. 종전에는 버렸고, 체결내역은 30초마다 도는 TR 만 기다렸다.
    const handleChejan = (msg: ChejanMsg) => {
      const order = parseChejanOrder(msg)
      if (!order) return   // 매수/매도를 못 읽었거나 잔고변경 통보다 — 추측하지 않는다
      const live = recordChejanOrder(order)
      setOrders(mergeLiveOrders(useAppStore.getState().orders, live))
    }

    const handleSnapshot = (msg: SnapshotMsg) => {
      if (msg.quotes) {
        for (const [code, data] of Object.entries(msg.quotes)) {
          handleQuote({ type: 'quote', code, data: data || {} })
        }
      }
      // 접속 직후 스냅샷에 실린 최근 체결통보(`bridge_server.py:1183`)도 같이 받는다 —
      // 앱을 켠 순간 이미 체결돼 있던 주문이 30초 동안 안 보이던 자리다.
      if (Array.isArray(msg.chejan)) {
        for (const c of msg.chejan) handleChejan(c as ChejanMsg)
      }
    }

    const connect = () => {
      if (closed) return
      try {
        ws = new WebSocket(WS_URL)
      } catch {
        scheduleReconnect()
        return
      }

      ws.onopen = () => {
        // 기본 워치리스트 + 현재 선택 종목 구독
        const codes = new Set<string>(DEFAULT_CODES)
        if (selectedCodeRef.current) codes.add(selectedCodeRef.current)
        for (const code of codes) {
          try { ws?.send(JSON.stringify({ action: 'subscribe', code })) } catch {}
        }
        // 30초 keepalive
        pingTimer = window.setInterval(() => {
          try { ws?.send(JSON.stringify({ action: 'ping' })) } catch {}
        }, 30000)
        window.dispatchEvent(new CustomEvent('alpha:bridge', { detail: { connected: true } }))
      }

      ws.onmessage = (ev) => {
        let msg: AnyMsg
        try {
          msg = JSON.parse(ev.data as string)
        } catch {
          return
        }
        switch (msg.type) {
          case 'quote':      handleQuote(msg as QuoteMsg); break
          case 'orderbook':  handleOrderbook(msg as OrderbookMsg); break
          case 'snapshot':   handleSnapshot(msg as SnapshotMsg); break
          case 'chejan':     handleChejan(msg as ChejanMsg); break
          // market_status / balance / pong 등은 향후 확장
        }
      }

      ws.onclose = () => {
        if (pingTimer != null) { clearInterval(pingTimer); pingTimer = null }
        // 재연결마다 비운다 — 안 비우면 어제 체결이 날짜가 지나도 영원히 남아
        // 오늘자 `/executions` 목록에 다시는 걸러지지 않고 섞인다(`chejanOrders.ts` 주석).
        clearLiveOrders()
        window.dispatchEvent(new CustomEvent('alpha:bridge', { detail: { connected: false } }))
        scheduleReconnect()
      }

      ws.onerror = () => {
        try { ws?.close() } catch {}
      }
    }

    const scheduleReconnect = () => {
      if (closed) return
      if (reconnectTimer != null) return
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        connect()
      }, 3000)
    }

    // 외부에서 신규 종목 구독 요청 처리 (StockInfoBar 검색)
    const onSubscribeRequest = (ev: Event) => {
      const detail = (ev as CustomEvent<{ code: string }>).detail
      if (!detail?.code) return
      try {
        ws?.send(JSON.stringify({ action: 'subscribe', code: detail.code }))
      } catch {
        // WS 미연결 — 재연결 시 selectedCodeRef 가 자동으로 구독됨
      }
    }
    window.addEventListener('alpha:request-subscribe', onSubscribeRequest as EventListener)

    connect()
    healthTimer = window.setInterval(pollHealth, 5000)

    return () => {
      window.removeEventListener('alpha:request-subscribe', onSubscribeRequest as EventListener)
      closed = true
      if (pingTimer != null) clearInterval(pingTimer)
      if (reconnectTimer != null) clearTimeout(reconnectTimer)
      if (healthTimer != null) clearInterval(healthTimer)
      try { ws?.close() } catch {}
    }
  }, [setSelectedStock, setOrderBook, setOrders])
}
