/**
 * bootProgressState — 부팅 토스트(BootProgress)의 '언제 사라져야 하나' 판정.
 *
 * 왜 순수 모듈로 뺐나:
 *   기존 판정(`BootProgress.tsx:64`)은 `ok`/`skip` **아무 단계 하나**에 5초 자동숨김을
 *   걸었다. 그런데 `electron/main.ts:305` 가 `ocx_check ok` 를 보낸 직후 부르는
 *   `startBridge()` 는 `main.ts:183` 에서 **정확히 5000ms** 를 기다린다 — 즉 다음 단계의
 *   결과(`bridge_start ok/fail`)가 도착하는 시각과 숨김 타이머가 정면으로 겹쳤다.
 *   게다가 `fail` 갈래는 타이머만 지우고 `visible` 을 되돌리지 않아서, 한 번 숨은 뒤에
 *   온 'Bridge 서버 시작 실패' 는 화면에 영영 뜨지 않았다.
 *
 * 그래서 판정을 이벤트 목록 전체에서 다시 낸다:
 *   - 아직 끝나지 않았으면(= `boot_complete` 미도착 · `pending` 남음) 숨기지 않는다.
 *   - 하나라도 실패했으면 숨기지 않는다. 고객이 직접 닫아야 한다.
 *   - 전부 `ok`/`skip` 이고 `boot_complete` 까지 왔을 때만 5초 뒤 숨긴다.
 */

export type BootStatus = 'pending' | 'ok' | 'fail' | 'skip'

export interface BootEvent {
  step: string
  status: BootStatus
  message?: string
  at: number
}

/** 부팅이 끝난 뒤 토스트가 남아 있는 시간(ms). 기존 동작 그대로. */
export const BOOT_TOAST_HIDE_MS = 5000

/** 마지막 단계임을 알리는 step 키(`electron/main.ts:326`). */
export const BOOT_COMPLETE_STEP = 'boot_complete'

/**
 * 렌더러가 직접 올리는 단계(`lib/bootProgressBus.ts`). main 프로세스는 이 step 을
 * 보내지 않는다 — hydrate 는 `useInstanceHydrate`, auto_start 는 백엔드가 한다.
 */
export const RENDERER_BOOT_STEPS = ['hydrate', 'auto_start'] as const

/** 같은 step 이 다시 오면 갱신하고(pending → ok 등), 처음이면 뒤에 붙인다. */
export function mergeBootEvent(prev: BootEvent[], event: BootEvent): BootEvent[] {
  const idx = prev.findIndex((e) => e.step === event.step)
  if (idx < 0) return [...prev, event]
  const next = [...prev]
  next[idx] = event
  return next
}

/** 실패한 단계가 하나라도 있나. 있으면 자동으로 숨기지 않는다. */
export function bootHasFailure(events: BootEvent[]): boolean {
  return events.some((e) => e.status === 'fail')
}

/** 아직 결과를 기다리는 단계가 있나. 있으면 '왜 멈춰있나' 를 답하는 중이라 남겨둔다. */
export function bootIsRunning(events: BootEvent[]): boolean {
  return events.some((e) => e.status === 'pending')
}

/**
 * 자동으로 숨길 때까지의 ms. `null` 이면 **숨기지 않는다**(고객이 닫아야 한다).
 *
 * §178 — 아직 안 끝났거나 실패한 부팅을 '끝난 것처럼' 치우지 않는다.
 */
export function bootAutoHideMs(events: BootEvent[]): number | null {
  if (events.length === 0) return null
  if (bootHasFailure(events)) return null
  if (bootIsRunning(events)) return null
  if (!events.some((e) => e.step === BOOT_COMPLETE_STEP)) {
    // main 의 단계가 하나도 없다 = IPC 가 안 붙은 실행(브라우저 dev 등)이다.
    // 그때 `boot_complete` 를 기다리면 렌더러 단계만 뜬 토스트가 **영영 안 사라진다**.
    // 렌더러 단계만 있고 전부 끝났으면(위에서 fail·pending 은 이미 걸렀다) 숨긴다.
    const onlyRenderer = events.every((e) => (RENDERER_BOOT_STEPS as readonly string[]).includes(e.step))
    if (!onlyRenderer) return null
  }
  return BOOT_TOAST_HIDE_MS
}
