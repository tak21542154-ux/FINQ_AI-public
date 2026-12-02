/**
 * mainBootRetry — main 프로세스가 올리는 부팅 단계를 `bootStepRetry` 에 이어 붙인다 (조각 ㋗).
 *
 * 왜 있나 — 실측(2026-09-02 08:0x 회차):
 *   조각 ㋖(`2f9622a2d`)이 만든 `bootStepRetry` 는 **렌더러가 등록한 단계에만** [다시 시도]
 *   버튼을 준다. `electron/main.ts` 가 올리는 `ocx_check`·`bridge_start` 는 등록이 없어
 *   버튼이 안 떴고, 「🌉 Bridge 서버 시작 실패」를 본 고객은 앱을 껐다 켜는 것 말고 길이
 *   없었다. 키움 OCX·Bridge 는 **국내주식 주문이 나가는 경로**라 이게 죽으면 매매 자체가
 *   안 된다.
 *
 * 다시 부르는 것이 안전한지부터 셌다:
 *   `startBridge()`(`electron/main.ts`)는 `if (bridgeProcess && !bridgeProcess.killed) return true`
 *   로 이미 이중 시작을 막고, `on('exit')` 가 핸들을 비운다 — 두 번 불러도 Bridge 프로세스가
 *   둘 뜨지 않는다. main 쪽에도 `bootBusy` 로 겹쳐 도는 것을 막아 뒀다.
 *
 * §178 — `electronAPI.retryBootStep` 이 없는 실행(구버전 preload · 브라우저 dev)에서는
 *   **등록하지 않는다.** 눌러도 아무 일이 안 나는 버튼은 '다시 해 볼 수 있다' 는 거짓말이다.
 */
import type { BootEvent } from './bootProgressState'
import { registerBootStepRetry, unregisterBootStepRetry } from './bootStepRetry'

/**
 * main 프로세스만 다시 부를 수 있는 단계(`electron/main.ts` 의 `bootSend` 가 올린다).
 * `boot_complete` 는 결과가 아니라 표식이라 다시 부를 것이 없다.
 */
export const MAIN_RETRY_STEPS = ['ocx_check', 'bridge_start'] as const

export function isMainRetryableStep(step: string): boolean {
  return (MAIN_RETRY_STEPS as readonly string[]).includes(step)
}

/** preload 가 되돌아오는 채널을 실제로 열어 줬을 때만 참. */
export function canAskMainToRetry(api: unknown): boolean {
  return typeof (api as { retryBootStep?: unknown } | null | undefined)?.retryBootStep === 'function'
}

/**
 * main 이 보낸 단계 하나를 보고 등록을 맞춘다.
 *
 * - `fail` → 등록한다(버튼은 `canRetryBootStep` 이 `fail` 줄에만 그린다).
 * - `ok`/`skip` → 등록을 거둔다. 끝난 단계에 버튼이 남아 있으면 안 된다.
 * - `pending` → 그대로 둔다. 다시 시도가 도는 중이라 곧 `ok` 나 `fail` 이 온다.
 */
export function syncMainBootRetry(event: BootEvent, api: unknown): void {
  if (!isMainRetryableStep(event.step)) return
  if (!canAskMainToRetry(api)) return
  if (event.status === 'fail') {
    const send = (api as { retryBootStep: (step: string) => void }).retryBootStep
    registerBootStepRetry(event.step, () => send(event.step))
  } else if (event.status === 'ok' || event.status === 'skip') {
    unregisterBootStepRetry(event.step)
  }
}

/** 토스트가 사라질 때 남은 등록을 거둔다(죽은 클로저를 부르는 버튼을 남기지 않는다). */
export function clearMainBootRetries(): void {
  MAIN_RETRY_STEPS.forEach(unregisterBootStepRetry)
}
