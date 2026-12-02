/**
 * setVisibleInterval — 화면이 보이는 동안에만 도는 setInterval.
 *
 * 저사양 고객 PC 대응: 트레이딩 화면은 호가·잔고·전략 패널이 그리드에 동시에 떠 있어
 * 폴링 타이머가 수십 개 겹친다. 창을 최소화하거나 다른 창에 가려 놓아도 계속 돌면
 * CPU·네트워크를 그대로 먹어 사양이 낮은 PC에서 체감 렉으로 이어진다.
 *
 * window.setInterval 자리에 그대로 끼워 넣고, clearInterval(id) 대신 반환된 stop() 을
 * 부르면 된다. 다시 보이는 순간, 주기가 실제로 지났을 때만 즉시 1회 실행해 가려진 동안
 * 밀린 화면을 맞춘다 — 잠깐 가렸다 바로 돌아온 경우까지 매번 다시 실행하지는 않는다.
 *
 * fn 이 Promise 를 반환하면 끝나기 전까지 다음 틱을 건너뛴다(겹침 방지, 기본 on) —
 * 느린 응답이 쌓여 겹쳐 돌면 저사양 PC 에서 오히려 더 무겁다.
 *
 * 주문·체결에는 영향이 없다 — 매매 실행은 백엔드 예약매매(사전동의) 엔진이 담당하고
 * 여기서 멈추는 것은 화면 표시용 조회뿐이다. 접속 유지용 WS ping/health 타이머에는
 * 쓰지 말 것(끊기면 재연결 비용이 더 크다).
 *
 * @returns 타이머와 visibilitychange 리스너를 함께 정리하는 stop 함수
 */
export interface VisibleIntervalOptions {
  /** fn 이 Promise 를 반환할 때 끝날 때까지 다음 실행을 건너뛴다. 기본 true. */
  skipOverlap?: boolean
}

export function setVisibleInterval(
  fn: () => void | Promise<void>,
  intervalMs: number,
  options?: VisibleIntervalOptions,
): () => void {
  const skipOverlap = options?.skipOverlap ?? true
  let timer: number | undefined
  let lastRunAt = Date.now()
  let running = false

  const runNow = () => {
    if (skipOverlap && running) return
    const result = fn()
    if (result && typeof result.then === 'function') {
      running = true
      result.finally(() => {
        running = false
        lastRunAt = Date.now()
      })
    } else {
      lastRunAt = Date.now()
    }
  }

  const start = () => {
    if (timer !== undefined) return
    timer = window.setInterval(runNow, intervalMs)
  }

  const clear = () => {
    if (timer === undefined) return
    window.clearInterval(timer)
    timer = undefined
  }

  const onVisibilityChange = () => {
    if (document.hidden) {
      clear()
    } else {
      // 가려진 동안 주기가 실제로 지났을 때만 먼저 한 번 맞추고 재개한다.
      if (Date.now() - lastRunAt >= intervalMs) {
        runNow()
      }
      start()
    }
  }

  if (!document.hidden) start()
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clear()
  }
}
