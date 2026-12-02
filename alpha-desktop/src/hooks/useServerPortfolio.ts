import { useEffect, useState } from 'react'
import { getStockBalance } from '../api/backend'
import { serverPortfolioState, type ServerPortfolioState } from '../lib/serverStockBalance'
import { setVisibleInterval } from '../lib/visibleInterval'

// READ-ONLY 조회라 1초 폴링(`useBridgePortfolio`)만큼 자주 되물을 이유가 없다 —
// 저사양 PC 원칙(창이 가려지면 멈춘다)은 `setVisibleInterval` 이 그대로 지킨다.
const POLL_MS = 10_000

const IDLE: ServerPortfolioState = {
  deposit: null,
  depositLoaded: false,
  positions: null,
  positionsLoaded: false,
  reason: null,
  isMock: null,
  updatedAt: null,
}

/**
 * 서버 경로(KIS 등 OpenAPI) 국내주식 인스턴스의 잔고 — `GET /api/instances/{id}/stock-balance`
 * 를 직접 묻는다(조각 WO-D1 · Q-180). 키움 OCX 브리지(`useBridgePortfolio`)는 이
 * 인스턴스를 모르므로, 브리지 폴링과는 **완전히 분리된** 소스다.
 *
 * `enabled` 가 false 면 묻지 않고 `IDLE` 을 낸다 — 부르는 쪽(`OrderPanel`)이 이
 * 인스턴스가 서버 경로·국내주식·가동 중인지를 먼저 가린다.
 */
export function useServerPortfolio(
  backendId: number | null | undefined,
  enabled: boolean,
): ServerPortfolioState {
  const [state, setState] = useState<ServerPortfolioState>(IDLE)

  useEffect(() => {
    if (!enabled || !backendId) {
      setState(IDLE)
      return
    }
    let cancelled = false
    const tick = async () => {
      try {
        const r = await getStockBalance(backendId)
        if (!cancelled) {
          // ★기준 시각은 **값을 실제로 받은 회**에만 채운다★ `not_running` 응답은
          //   「방금 읽었다」가 아니다 — 시각을 찍으면 화면이 그 값을 현재로 읽는다(§178).
          const next = serverPortfolioState(r)
          setState((prev) => ({
            ...next,
            updatedAt: next.positionsLoaded || next.depositLoaded ? Date.now() : prev.updatedAt,
          }))
        }
      } catch {
        // 호출 자체가 던졌다(네트워크·타임아웃·401 등) — 아는 값을 지우지 않는다
        // (§178 — `useBridgePortfolio` 의 `catch {}` 와 같은 방향). 사정은 '못 읽음'
        // 으로 두고, 이미 읽은 값은 다음 회에 새 응답이 올 때까지 그대로 둔다.
        if (!cancelled) setState((s) => ({ ...s, reason: 'unreadable' }))
      }
    }
    tick()
    const stop = setVisibleInterval(tick, POLL_MS)
    return () => { cancelled = true; stop() }
  }, [backendId, enabled])

  return state
}
