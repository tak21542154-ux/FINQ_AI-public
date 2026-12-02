// 백엔드 WS — alpha-backend /ws/realtime 구독
// 네이버 finance 폴링 → 1초마다 quote/orderbook push
// 키움 OCX bridge 가 죽어있을 때도 시세는 흐름.
//
// Phase C3(2026-07) — 커뮤니티 실시간 이벤트도 '같은 연결'로 수신(중복 연결 금지):
//   community_event  → window 'alpha:community-event' 로 재배포 (패널/상세가 각자 구독)
//   community_notify → 전역 토스트 (클릭 시 해당 글 상세로 이동)
// 로그인 상태면 ?token= 을 붙여 연결(내 글 알림 수신용) — 토큰 무효여도 연결은 익명 유지.
// 다만 서버가 핸드셰이크에 「토큰을 못 썼다」(auth: 'token_rejected')를 실어 보내면
// 그 회에만 재발급 한 번 · 재연결 한 번 (lib/wsReauth · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ).

import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'
import { useLayoutStore } from '../store/useLayoutStore'
import type { Stock, OrderBook } from '../types'
import { WS_BASE } from '../lib/config'
import { getAuthToken, tryRefreshToken } from '../api/backend'
import { shouldReauthWs } from '../lib/wsReauth'
import { mockAssetAsOfAfterSync } from '../lib/mockPersistedAsset'
import { toast } from '../components/Toast'

const BACKEND_WS = `${WS_BASE}/ws/realtime`
const DEFAULT_CODES = ['005930', '000660', '035720']

const STOCK_NAMES: Record<string, string> = {
  '005930': '삼성전자',
  '000660': 'SK하이닉스',
  '035720': '카카오',
  '005380': '현대차',
  '373220': 'LG에너지솔루션',
  '035420': 'NAVER',
}

interface QuoteData {
  code?: string
  name?: string
  price?: number
  change?: number
  changeRate?: number
  volume?: number
}

interface OrderbookData {
  asks?: { price: number; volume: number }[]
  bids?: { price: number; volume: number }[]
}

interface InstanceSyncData {
  instance_id?: number | string
  asset?: number
  pnl?: number
  pnl_rate?: number
  ts?: number
}

// ── Phase C3: 커뮤니티 실시간 메시지 (백엔드 계약 shape 그대로) ────────────────
export interface CommunityEventMsg {
  type: 'community_event'
  event: 'new_post' | 'new_comment' | 'like' | string
  post?: { id: number; title: string; author: string; created_at: string }
  post_id?: number
  comment?: { id: number; author: string; created_at: string }
  likes?: number
}

export interface CommunityNotifyMsg {
  type: 'community_notify'
  reason: 'comment_on_my_post' | string
  post_id?: number
  comment_id?: number
  preview?: string
}

// WS 연결 상태 — 커뮤니티 폴링 폴백이 주기 결정에 사용(연결 시 3분, 끊김 시 30초).
// 이벤트('alpha:backend-ws')는 변화 시에만 발행되므로 초기값 조회용 getter 를 둔다.
let _backendWSConnected = false
export function isBackendWSConnected(): boolean {
  return _backendWSConnected
}

// community_notify → 전역 토스트. post_id 가 있으면 클릭 시 해당 글 상세로 이동
// (매매 탭 전환 → InstanceTabBar 가 패널 오픈 → CommunityPanel 이 상세 오픈·1회 소비).
function handleCommunityNotify(msg: CommunityNotifyMsg) {
  if (msg.reason !== 'comment_on_my_post') return // 알 수 없는 reason 은 조용히 무시
  const preview = (msg.preview || '').trim()
  const text = preview ? `내 글에 새 댓글: ${preview}` : '내 글에 새 댓글이 달렸습니다'
  const postId = typeof msg.post_id === 'number' ? msg.post_id : null
  toast(
    text,
    'info',
    6000,
    postId != null
      ? () => {
          useLayoutStore.getState().setMainTab('trading')
          useAppStore.getState().setPendingCommunityPostId(postId)
        }
      : undefined,
  )
}

export function useBackendWS() {
  const setSelectedStock = useAppStore((s) => s.setSelectedStock)
  const setOrderBook     = useAppStore((s) => s.setOrderBook)
  // 2026-07: 초기값 '005930' 제거 — 사용자가 선택하지 않았는데 첫 quote 수신으로
  // 삼성전자가 자동 선택되며 '종목을 선택하세요' 빈상태가 무력화되던 회귀 차단.
  const selectedCodeRef  = useRef<string>('')

  // v9: instance_sync — 백엔드의 instance_sync_engine 이 1~3초 주기로 broadcast.
  // backendId 매칭으로 store 의 인스턴스 자산/수익 반영 + dashboard 재계산.
  const handleInstanceSync = (snap: InstanceSyncData) => {
    const iid = snap.instance_id
    if (iid === undefined || iid === null) return
    const targetBackendId = Number(iid)
    if (Number.isNaN(targetBackendId)) return
    const state = useAppStore.getState()
    const target = state.instances.find((i) => i.backendId === targetBackendId)
    if (!target) return
    const updated = state.instances.map((i) =>
      i.id === target.id
        ? {
            ...i,
            totalAsset: snap.asset ?? i.totalAsset,
            todayProfit: snap.pnl ?? i.todayProfit,
            todayProfitRate: snap.pnl_rate ?? i.todayProfitRate,
            // 손익을 실제로 받은 순간에만 켠다 — 스냅샷에 pnl 이 없으면 켜지 않는다.
            // (켜면 '오늘의 매매 시작' 창이 못 받은 0 을 받은 0 처럼 보여 준다.)
            pnlSynced: snap.pnl !== undefined && snap.pnl !== null ? true : i.pnlSynced,
            // 평가금액도 같은 규약 — 스냅샷에 asset 이 없으면 켜지 않는다.
            // (켜면 표의 '평가금액' 칸이 못 받은 0 을 '잔고가 0원' 이라고 단정한다.)
            assetSynced: snap.asset !== undefined && snap.asset !== null ? true : i.assetSynced,
            // ★잰 값이 오면 옛 봉은 거둔다★ (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)
            //   안 거두면 방금 [시작] 해서 지금 값이 들어온 계좌 옆에
            //   「9월 17일 15:30 에 마지막으로 잰 … [시작] 하면 지금 값으로 갱신됩니다」
            //   한 줄이 그대로 남는다(§178). 판정은 `mockPersistedAsset` 한 벌이고
            //   폰(`alpha-mobile/src/store/instances.tsx` 의 `APPLY_SYNC`)과 같은 잣대다.
            mockAssetAsOf: mockAssetAsOfAfterSync(i.mockAssetAsOf, snap.asset),
          }
        : i,
    )
    state.setInstances(updated)
    // ★이 금액이 «언제» 온 것인지 적는다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ²)
    //   탭줄 「전체」는 거래소 잔고 갈래의 나이만 말할 수 있었다 — 주식 계좌의 금액은
    //   이 스냅샷으로만 오는데 도착 시각을 적는 칸이 없었기 때문이다. `assetSynced` 는
    //   한 번 켜지면 영영 true 라 나이를 못 센다.
    //   ★받았을 때만 찍는다★ 위 `assetSynced` 규약과 같다 — 스냅샷에 `asset` 이 없으면
    //   평가금액을 받은 것이 아니므로 「방금 읽었다」로 적지 않는다(§178).
    if (snap.asset !== undefined && snap.asset !== null) {
      state.markInstanceSynced(target.id, Date.now())
    }
    state.recomputeDashboard?.()
  }

  useEffect(() => {
    return useAppStore.subscribe((state) => {
      if (state.selectedStock?.code) selectedCodeRef.current = state.selectedStock.code
    })
  }, [])

  useEffect(() => {
    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null
    let pingTimer: number | null = null
    let closed = false
    // 지수 백오프 재연결 — 1s→2s→4s… 최대 30s. 연결 성공 시 리셋.
    let reconnectAttempt = 0
    // ★토큰 재발급은 이 훅 수명 동안 한 번이다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ)★
    //   재발급을 했는데도 서버가 또 `token_rejected` 를 주는 회(시계 어긋남 ·
    //   서버가 서명 키를 갈았다)에 재연결 폭풍이 나면 저사양 PC 가 먼저 죽는다.
    //   판정은 `lib/wsReauth` 한 벌.
    let reauthTried = false

    const connect = () => {
      if (closed) return
      // 로그인 상태면 토큰 부착(커뮤니티 내 글 알림 수신) — 없으면 익명 연결.
      // 토큰 소스는 REST(apiFetch)와 동일한 getAuthToken (backend.ts).
      const token = getAuthToken()
      const url = token ? `${BACKEND_WS}?token=${encodeURIComponent(token)}` : BACKEND_WS
      try {
        ws = new WebSocket(url)
      } catch {
        scheduleReconnect()
        return
      }

      ws.onopen = () => {
        reconnectAttempt = 0
        _backendWSConnected = true
        // 기본 종목 + 현재 선택 종목 구독
        const codes = new Set<string>(DEFAULT_CODES)
        if (selectedCodeRef.current) codes.add(selectedCodeRef.current)
        for (const code of codes) {
          try { ws?.send(JSON.stringify({ action: 'subscribe', code })) } catch {}
        }
        // 30초 keepalive
        pingTimer = window.setInterval(() => {
          try { ws?.send(JSON.stringify({ action: 'ping' })) } catch {}
        }, 30000)
        window.dispatchEvent(new CustomEvent('alpha:backend-ws', { detail: { connected: true } }))
      }

      ws.onmessage = (ev) => {
        let msg: { type?: string; code?: string; data?: QuoteData & OrderbookData & InstanceSyncData }
        try { msg = JSON.parse(ev.data as string) } catch { return }

        // ★핸드셰이크가 「토큰을 못 썼다」고 한 회 — 재발급 한 번, 재연결 한 번★
        //   종전엔 이 메시지를 아예 안 읽어서, 만료된 토큰으로 맺힌 연결이 **영영
        //   익명**으로 남았다(체결 알림·내 글 댓글 알림이 한 건도 안 왔다).
        if (msg.type === 'connected') {
          if (shouldReauthWs(msg as { type?: string; auth?: unknown }, reauthTried)) {
            reauthTried = true
            void tryRefreshToken().then((ok) => {
              // 재발급이 됐으면 새 토큰으로 다시 맺는다(`connect` 가 저장된 토큰을 읽는다).
              // 거절됐으면 `tryRefreshToken` 이 이미 로그아웃했다 — 익명 연결로 남아
              // 시세는 계속 흐른다(끊지 않는다).
              if (ok) { try { ws?.close() } catch {} }
            })
          }
          return
        }

        // Phase C3 — 커뮤니티 이벤트는 window 이벤트로 재배포(열린 패널/상세만 소비).
        if (msg.type === 'community_event') {
          window.dispatchEvent(
            new CustomEvent<CommunityEventMsg>('alpha:community-event', {
              detail: msg as unknown as CommunityEventMsg,
            }),
          )
          return
        }
        if (msg.type === 'community_notify') {
          handleCommunityNotify(msg as unknown as CommunityNotifyMsg)
          return
        }

        if (msg.type === 'instance_sync' && msg.data) {
          handleInstanceSync(msg.data as InstanceSyncData)
          return
        }

        if (msg.type === 'quote' && msg.data) {
          const q = msg.data
          const code = msg.code || q.code || ''
          if (!code) return

          // 선택 종목과 일치 + 가격 유효할 때만 store 갱신
          if (code === selectedCodeRef.current && q.price && q.price > 0) {
            const stock: Stock = {
              code,
              name: q.name || STOCK_NAMES[code] || code,
              price: Math.abs(q.price),
              change: q.change ?? 0,
              changeRate: q.changeRate ?? 0,
              volume: q.volume ?? 0,
            }
            setSelectedStock(stock)
            window.dispatchEvent(new CustomEvent('alpha:tick', { detail: stock }))
          }
        } else if (msg.type === 'orderbook' && msg.data) {
          const code = msg.code
          if (code !== selectedCodeRef.current) return
          const asks = msg.data.asks || []
          const bids = msg.data.bids || []
          if (asks.length === 0 && bids.length === 0) return
          const ob: OrderBook = {
            askPrices: asks.slice(0, 10).map((l) => ({ price: l.price, volume: l.volume })),
            bidPrices: bids.slice(0, 10).map((l) => ({ price: l.price, volume: l.volume })),
          }
          setOrderBook(ob)
        }
      }

      ws.onclose = () => {
        if (pingTimer != null) { clearInterval(pingTimer); pingTimer = null }
        _backendWSConnected = false
        window.dispatchEvent(new CustomEvent('alpha:backend-ws', { detail: { connected: false } }))
        scheduleReconnect()
      }

      ws.onerror = () => {
        try { ws?.close() } catch {}
      }
    }

    // 지수 백오프 — 1s, 2s, 4s, … 최대 30s. 끊긴 동안은 커뮤니티 30초 폴링이 커버.
    const scheduleReconnect = () => {
      if (closed) return
      if (reconnectTimer != null) return
      const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt)
      reconnectAttempt = Math.min(reconnectAttempt + 1, 6)
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        connect()
      }, delay)
    }

    // 외부 종목 구독 요청 처리
    const onSubscribeRequest = (ev: Event) => {
      const detail = (ev as CustomEvent<{ code: string }>).detail
      if (!detail?.code) return
      try { ws?.send(JSON.stringify({ action: 'subscribe', code: detail.code })) } catch {}
    }
    window.addEventListener('alpha:request-subscribe', onSubscribeRequest as EventListener)

    // 로그인↔로그아웃 경계에서만 재연결 — 새 토큰(또는 익명)으로 ?token= 갱신.
    // (backend.ts setAuthToken 이 상태 플립 시에만 'alpha:auth-changed' 발행)
    const onAuthChanged = () => {
      reconnectAttempt = 0
      try { ws?.close() } catch {}
    }
    window.addEventListener('alpha:auth-changed', onAuthChanged)

    connect()

    return () => {
      closed = true
      window.removeEventListener('alpha:request-subscribe', onSubscribeRequest as EventListener)
      window.removeEventListener('alpha:auth-changed', onAuthChanged)
      if (pingTimer != null) clearInterval(pingTimer)
      if (reconnectTimer != null) clearTimeout(reconnectTimer)
      _backendWSConnected = false
      try { ws?.close() } catch {}
    }
  }, [setSelectedStock, setOrderBook])
}
