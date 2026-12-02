import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface SniperPosition {
  symbol: string
  qty: number
  entry_price: number
  high_price: number
  trailing_armed: boolean
  tp: number
  sl: number
  elapsed_sec: number
}

export interface SniperStats {
  trades_total: number
  trades_win: number
  trades_loss: number
  pnl_today: number
  pnl_total: number
  win_rate: number
}

export interface SniperOwner {
  user_id: number | null
  username: string | null
}

export interface SniperBot {
  instance_id: number
  running: boolean
  halted_reason: string | null
  tracked_symbols: string[]
  positions: SniperPosition[]
  stats: SniperStats
  config: Record<string, any>
  // ★모름과 정상을 구별한다(§178)★ 서버가 인스턴스 행을 못 찾거나 조회에
  //   실패하면 null 이 온다 — 그때는 「정상」이라고 말하지 않는다.
  //   구버전 서버는 이 칸을 아예 안 보내므로 optional 이다.
  owner?: SniperOwner | null
  instance_name?: string | null
  instance_status?: string | null
  account_locked?: boolean | null
  bot_running_on_inactive_instance?: boolean | null
}

export interface SniperActiveResponse {
  bots: SniperBot[]
  owner_lookup_ok?: boolean
  inactive_instance_bots?: number
}

export function useSniperBots() {
  return useQuery<SniperActiveResponse>({
    queryKey: ['admin', 'sniper', 'active'],
    queryFn: () => api.get('/api/sniper/active'),
    refetchInterval: 5_000,
  })
}

/** 인스턴스 상태 코드 → 화면 낱말. ★모르는 코드는 지어내지 않고 그대로 적는다★ */
export function instanceStatusLabel(status: string | null | undefined): string {
  if (!status) return '확인 불가'
  const table: Record<string, string> = {
    running: '실행중',
    paused: '일시정지',
    stopped: '중지',
    error: '오류',
  }
  return table[status] ?? status
}
