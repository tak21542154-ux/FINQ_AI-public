import type { Order } from '../types'

// 키움 브리지는 실시간 체결통보(OnReceiveChejanData)를 WebSocket 으로 그대로 쏜다
// (`bridge_server.py:482` gubun="order" / `:532` gubun="balance").
// 그런데 데스크톱은 그 메시지를 `useBridgeWS` 에서 버려 왔고, 체결내역 화면은
// `/executions` **캐시**만 1초 폴링했다. 그 캐시는 TR(opt10076)이 돌아야 갱신되고
// TR 강제 새로고침은 30초에 한 번이다(`useBridgePortfolio.ts` REFRESH_INTERVAL_MS).
// 체결이 나면 브리지가 자동으로 다시 받는 것은 **잔고뿐**이라(`bridge_server.py:513`)
// 주문이 실제로 체결돼도 화면에는 최대 30초 동안 아무 줄도 안 생겼다.
//
// 여기서 하는 일은 그 통보를 화면이 쓰는 `Order` 로 옮기고, 폴링 결과와 합치는 것뿐이다.
// ★주문을 내지 않는다★ 이 파일은 읽기·표시 전용이다.

export type ChejanMsg = {
  type?: string
  gubun?: string
  order_no?: string
  code?: string
  name?: string
  order_type?: string
  order_status?: string
  order_qty?: number | string
  order_price?: number | string
  exec_qty?: number | string
  exec_price?: number | string
  remain_qty?: number | string
  timestamp?: string
  [k: string]: unknown
}

const MAX_LIVE = 50

function n(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.abs(v) : 0
  if (typeof v === 'string') {
    const x = Number(v.replace(/[+,\s]/g, ''))
    return Number.isFinite(x) ? Math.abs(x) : 0
  }
  return 0
}

/**
 * 실시간 체결통보 한 건을 화면이 쓰는 `Order` 로 옮긴다. 옮길 수 없으면 `null`.
 *
 * ★매수/매도를 추측하지 않는다★ 키움 905 필드는 `+매수`/`-매도` 로 오지만 값이
 * 그 둘 중 어느 쪽인지 읽히지 않으면 `null` 을 돌려준다. 매수를 매도로 찍는 것보다
 * 한 줄 안 보이는 편이 낫다(§178) — 30초 뒤 폴링이 증권사 값으로 채운다.
 */
export function parseChejanOrder(msg: ChejanMsg | null | undefined): Order | null {
  if (!msg || msg.gubun !== 'order') return null   // gubun='balance' 는 보유 변경이지 주문이 아니다
  const orderNo = String(msg.order_no ?? '').trim()
  const code = String(msg.code ?? '').trim()
  if (!orderNo || !code) return null               // id 가 없으면 폴링 결과와 짝지을 수 없다

  const rawType = String(msg.order_type ?? '')
  const type: Order['type'] | null =
    rawType.includes('매도') ? 'sell' : rawType.includes('매수') ? 'buy' : null
  if (type === null) return null

  const rawStatus = String(msg.order_status ?? '').trim()
  const status: Order['status'] =
    rawStatus === '체결' ? 'filled' : rawStatus.includes('취소') ? 'cancelled' : 'pending'

  const execQty = n(msg.exec_qty)
  const execPrice = n(msg.exec_price)
  const useExec = status === 'filled' && execQty > 0

  return {
    id: orderNo,
    code,
    name: String(msg.name ?? '').trim() || code,
    type,
    quantity: useExec ? execQty : n(msg.order_qty),
    price: useExec ? execPrice : n(msg.order_price),
    status,
    time: String(msg.timestamp ?? '').trim(),
    // ★미체결 탭이 쓰는 칸(`lib/pendingOrderRow`)★ 체잔은 잔량(902)을 그대로 준다.
    // 안 온 칸은 `undefined` 로 둔다 — `n()` 은 못 읽으면 0 을 주므로 그대로 쓰면
    // 「0주 남음」이라는 없는 사실이 생기고 취소 버튼이 0 주로 나간다.
    unfilledQty: msg.remain_qty === undefined || msg.remain_qty === null ? undefined : n(msg.remain_qty),
    orderPrice: msg.order_price === undefined || msg.order_price === null ? undefined : n(msg.order_price),
    filledQty: msg.exec_qty === undefined || msg.exec_qty === null ? undefined : execQty,
  }
}

/**
 * 폴링(`/executions`)이 아직 못 따라온 실시간 통보를 앞에 얹는다.
 * ★증권사 값이 이긴다★ 같은 주문번호가 폴링 결과에 있으면 실시간 쪽은 버린다 —
 * TR 이 증권사가 확정한 체결량·체결가다.
 */
export function mergeLiveOrders(polled: Order[], live: Order[]): Order[] {
  const known = new Set(polled.map((o) => o.id))
  return [...live.filter((o) => !known.has(o.id)), ...polled]
}

// ── 실시간 통보 버퍼 (렌더러 프로세스 수명) ──────────────────────────────
let liveOrders: Order[] = []

/** 같은 주문번호는 덮어쓴다(접수 → 체결). 최신이 앞이다. */
export function recordChejanOrder(order: Order): Order[] {
  liveOrders = [order, ...liveOrders.filter((o) => o.id !== order.id)].slice(0, MAX_LIVE)
  return liveOrders
}

export function getLiveOrders(): Order[] {
  return liveOrders
}

export function clearLiveOrders(): void {
  liveOrders = []
}
