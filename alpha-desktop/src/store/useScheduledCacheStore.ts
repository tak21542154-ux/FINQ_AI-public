/**
 * useScheduledCacheStore — 예약매매(전략) 목록 로컬 캐시 (2026-07)
 *
 * 배경(회장님 결정: 하이브리드):
 *   서버 엔진(ScheduledStrategy 30초 루프)이 조건 도달/장 시작 시 자동으로 매수한다
 *   (앱이 꺼져 있어도 실행). 알파의 장점 = "장 끝난 뒤 전략을 입력해도 다음날 장 시작 시
 *   자동 매수". 실행은 서버가 하고, 여기서는 그 사실을 즉시 보여주기 위한 **로컬 캐시**만 둔다.
 *
 * 역할:
 *   - 서버 응답(listScheduled)을 그대로 미러링해 localStorage 에 캐시.
 *   - 앱 재실행/오프라인 시 서버 응답을 기다리지 않고 **직전 목록을 즉시 표시**.
 *   - 서버 동기화(fetch) 성공 시 캐시를 최신값으로 갱신.
 *
 * ⚠️ 실데이터만 저장한다(서버 응답 미러). 가짜/합성 데이터 금지.
 * ⚠️ 이 저장소는 주문 API 를 호출하지 않는다 — 표시/캐시 전용.
 */
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { ScheduledStrategyDto } from '../api/backend'

export interface ScheduledCacheState {
  /** 마지막으로 서버에서 받은 예약매매 목록(실데이터 미러) */
  items: ScheduledStrategyDto[]
  /** 캐시가 마지막으로 갱신된 시각(epoch ms). 0 = 아직 동기화 전 */
  updatedAt: number
  /** 서버 응답으로 캐시 갱신 — 실데이터만 전달할 것 */
  setItems: (items: ScheduledStrategyDto[]) => void
  /** 캐시 비우기(로그아웃 등) */
  clear: () => void
}

export const useScheduledCacheStore = create<ScheduledCacheState>()(
  persist(
    (set) => ({
      items: [],
      updatedAt: 0,
      setItems: (items) => set({ items: items ?? [], updatedAt: Date.now() }),
      clear: () => set({ items: [], updatedAt: 0 }),
    }),
    {
      name: 'alpha-scheduled-cache-v1', // localStorage key
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ items: s.items, updatedAt: s.updatedAt }),
    },
  ),
)

// ★세션이 끝나면 버린다★ 이 캐시는 persist 로 localStorage 에 남아, 로그아웃해도
//   지워지지 않으면 같은 PC 의 다음 계정이 앞 계정의 예약매매 목록을 그대로 본다
//   (Q-171 — 형제 스토어 useWebhookCreatedStore·useWebhookSavedBodyStore 와 같은 패턴).
//   `alpha:auth-changed` 는 익명↔인증 '플립' 에만 뜨고 토큰 자동 갱신에는 뜨지 않으므로
//   (그쪽은 `alpha:auth-token-changed`) 갱신 주기마다 목록이 비는 일은 없다.
if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useScheduledCacheStore.getState().clear()
  })
}

// Q-209 — useAccessibilityStore(Q-196)/useEnvSettingsStore(Q-206)/useChartSettingsStore(Q-207)/
// useLayoutStore(Q-208) 와 같은 공백: 같은 origin 에 창이 둘 이상 뜨면(싱글 인스턴스 락 없음)
// 한 창에서 예약매매 목록이 갱신돼도 다른 창은 자신의 다음 서버 재조회 전까지 옛 캐시를
// 계속 보여줬다. `storage` 이벤트는 이 변경을 일으킨 창에는 안 오고 **다른** 창에만 온다 —
// 자기 자신을 되읽어 무한루프가 될 걱정은 없다. partialize 가 저장하는 필드(items·updatedAt)
// 만 있을 때 반영하고, 파싱 실패·state 없음·개별 저장 필드 없음이면 그 필드의 기존 값을 유지한다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-scheduled-cache-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as {
        state?: Partial<Pick<ScheduledCacheState, 'items' | 'updatedAt'>>
      }
      const s = parsed.state
      if (!s) return
      const patch: Partial<ScheduledCacheState> = {}
      if (s.items !== undefined) patch.items = s.items
      if (s.updatedAt !== undefined) patch.updatedAt = s.updatedAt
      if (Object.keys(patch).length > 0) useScheduledCacheStore.setState(patch)
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}
if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useScheduledCacheStore.getState().clear()
  })
}
// ★세션이 끝나면 버린다★ 이 캐시는 persist 로 localStorage 에 남아, 로그아웃해도
//   지워지지 않으면 같은 PC 의 다음 계정이 앞 계정의 예약매매 목록을 그대로 본다
//   (Q-171 — 형제 스토어 useWebhookCreatedStore·useWebhookSavedBodyStore 와 같은 패턴).
//   `alpha:auth-changed` 는 익명↔인증 '플립' 에만 뜨고 토큰 자동 갱신에는 뜨지 않으므로
//   (그쪽은 `alpha:auth-token-changed`) 갱신 주기마다 목록이 비는 일은 없다.
if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useScheduledCacheStore.getState().clear()
  })
}

// Q-209 — useAccessibilityStore(Q-196)/useEnvSettingsStore(Q-206)/useChartSettingsStore(Q-207)/
// useLayoutStore(Q-208) 와 같은 공백: 같은 origin 에 창이 둘 이상 뜨면(싱글 인스턴스 락 없음)
// 한 창에서 예약매매 목록이 갱신돼도 다른 창은 자신의 다음 서버 재조회 전까지 옛 캐시를
// 계속 보여줬다. `storage` 이벤트는 이 변경을 일으킨 창에는 안 오고 **다른** 창에만 온다 —
// 자기 자신을 되읽어 무한루프가 될 걱정은 없다. partialize 가 저장하는 필드(items·updatedAt)
// 만 있을 때 반영하고, 파싱 실패·state 없음·개별 저장 필드 없음이면 그 필드의 기존 값을 유지한다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-scheduled-cache-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as {
        state?: Partial<Pick<ScheduledCacheState, 'items' | 'updatedAt'>>
      }
      const s = parsed.state
      if (!s) return
      const patch: Partial<ScheduledCacheState> = {}
      if (s.items !== undefined) patch.items = s.items
      if (s.updatedAt !== undefined) patch.updatedAt = s.updatedAt
      if (Object.keys(patch).length > 0) useScheduledCacheStore.setState(patch)
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}
