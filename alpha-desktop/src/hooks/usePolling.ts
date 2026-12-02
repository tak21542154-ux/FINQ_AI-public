import { useEffect, useRef } from 'react'
import { setVisibleInterval } from '../lib/visibleInterval'

/**
 * usePolling — 화면이 보이는 동안에만 도는 폴링 타이머의 훅 판.
 *
 * 저사양 고객 PC 대응 배경과 주의사항은 lib/visibleInterval.ts 주석 참고.
 * 이펙트 안에서 tick 을 직접 만들어 쓰는 곳은 setVisibleInterval 을,
 * useCallback 으로 뽑아 둔 load/poll 을 그대로 돌리는 곳은 이 훅을 쓴다.
 */
export interface UsePollingOptions {
  /** false 면 타이머를 돌리지 않는다 (조건부 폴링). 기본 true */
  enabled?: boolean
  /** 마운트 시 즉시 1회 실행할지. 기본 true */
  immediate?: boolean
}

export function usePolling(
  fn: () => void | Promise<void>,
  intervalMs: number,
  { enabled = true, immediate = true }: UsePollingOptions = {},
): void {
  // 콜백은 매 렌더 새로 만들어지는 경우가 많다 — ref 로 최신본만 들고 가서
  // 타이머가 불필요하게 재생성되는 것을 막는다.
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return

    const run = () => { void fnRef.current() }
    if (immediate) run()
    return setVisibleInterval(run, intervalMs)
  }, [enabled, intervalMs, immediate])
}
