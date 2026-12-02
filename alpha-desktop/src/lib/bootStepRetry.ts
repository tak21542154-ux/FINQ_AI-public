/**
 * bootStepRetry — 부팅 토스트의 **실패한 단계를 고객이 직접 다시 부르는** 자리 (조각 ㋖).
 *
 * 왜 있나 — 실측(2026-09-02 08:0x 회차):
 *   `hydrateRetryPlan`(조각 ㋕‴)이 인스턴스 목록 조회를 3초·8초·20초 세 번 다시 부르게
 *   했지만, 그 셋을 다 쓰고도 실패하면 토스트에 사유만 남고 끝이었다. 다시 부를 길은
 *   앱을 껐다 켜는 것뿐이다:
 *     · `App.tsx:51~56` 이 `screen === 'login' ? <LoginScreen/> : <TradingScreen/>` 인
 *       **조건부 렌더**라 `useInstanceHydrate` 가 다시 도는 경로는 로그아웃→재로그인 하나뿐이고,
 *     · 메인에 머무는 동안 도구 탭은 전부 `TradingScreen` 안쪽이라 화면을 옮겨 다녀도 안 돈다.
 *     · 재로그인해도 `claimBootHydrateOnce()` 가 `false` 라 토스트는 아무것도 안 보여 준다.
 *
 * `bootProgressBus` 는 **단방향 publish** 다(단계 → 토스트). 그래서 되돌아오는 자리를
 * 여기 따로 둔다: 단계를 올리는 쪽이 '다시 부르는 법' 을 등록하고, 토스트는 등록된
 * 단계에만 버튼을 그린다.
 *
 * §178 — 등록이 없는 단계에는 버튼을 그리지 않는다. 누르면 아무 일도 안 일어나는
 *   버튼은 '다시 해 볼 수 있다' 는 거짓말이다.
 */
import type { BootEvent } from './bootProgressState'

type RetryFn = () => void

const handlers = new Map<string, RetryFn>()
const listeners = new Set<(steps: string[]) => void>()

function notify(): void {
  const steps = retryableBootSteps()
  listeners.forEach((fn) => fn(steps))
}

/**
 * 이 단계를 다시 부르는 법을 등록한다. 되돌려 주는 함수를 부르면 등록이 풀린다
 * (훅이 언마운트된 뒤에도 버튼이 남아 죽은 클로저를 부르는 것을 막는다).
 * 같은 step 을 다시 등록하면 **뒤엣것이 이긴다** — 재로그인처럼 훅이 다시 도는 자리에서
 * 낡은 클로저가 남지 않게 한다.
 */
export function registerBootStepRetry(step: string, fn: RetryFn): () => void {
  handlers.set(step, fn)
  notify()
  return () => {
    if (handlers.get(step) === fn) {
      handlers.delete(step)
      notify()
    }
  }
}

/** 등록을 지운다(성공해서 더 부를 일이 없을 때). */
export function unregisterBootStepRetry(step: string): void {
  if (handlers.delete(step)) notify()
}

/** 지금 다시 부를 수 있는 단계들. */
export function retryableBootSteps(): string[] {
  return [...handlers.keys()]
}

/** 그 단계를 다시 부른다. 등록이 없으면 아무 일도 하지 않고 `false`. */
export function runBootStepRetry(step: string): boolean {
  const fn = handlers.get(step)
  if (!fn) return false
  fn()
  return true
}

/** 토스트가 구독한다. 붙는 즉시 현재 목록을 받는다. */
export function subscribeBootStepRetries(fn: (steps: string[]) => void): () => void {
  fn(retryableBootSteps())
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** 테스트 전용 — 모듈 전역 상태 초기화. */
export function resetBootStepRetries(): void {
  handlers.clear()
  listeners.clear()
}

/**
 * 이 이벤트 줄에 [다시 시도] 를 그릴 것인가.
 *
 * **실패로 닫힌 단계에만** 그린다. `pending` 은 아직 자동 재시도가 도는 중이라
 * (`hydrateRetryMessage` 가 '몇 초 뒤 다시 시도합니다' 를 적고 있다) 여기서 또 누르면
 * 같은 조회가 겹쳐 나간다. `ok`/`skip` 은 다시 부를 이유가 없다.
 */
export function canRetryBootStep(event: BootEvent, steps: readonly string[]): boolean {
  return event.status === 'fail' && steps.includes(event.step)
}
