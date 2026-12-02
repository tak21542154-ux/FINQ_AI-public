import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setVisibleInterval } from './visibleInterval'

/**
 * setVisibleInterval — 저사양 PC 대응의 핵심 primitive.
 *
 * 18곳에서 쓰이는데 테스트가 없었다. 여기서 깨지면 화면이 낡은 채로 남거나
 * (다시 보일 때 안 맞추면) 최소화해도 CPU 를 계속 먹는다(안 멈추면).
 */
function setHidden(v: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => v,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('setVisibleInterval', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('보이는 동안에는 주기대로 돈다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    vi.advanceTimersByTime(3000)
    expect(fn).toHaveBeenCalledTimes(3)
    stop()
  })

  it('시작 시점에는 즉시 부르지 않는다 — 호출부가 초기 로드를 따로 한다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    expect(fn).not.toHaveBeenCalled()
    stop()
  })

  it('★가려지면 멈춘다★ 최소화한 창이 CPU 를 계속 먹으면 안 된다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)

    setHidden(true)
    vi.advanceTimersByTime(10_000)
    expect(fn).toHaveBeenCalledTimes(1)   // 10초가 지나도 한 번 그대로
    stop()
  })

  it('★다시 보이면 즉시 한 번 맞춘다★ 안 그러면 화면이 낡은 채로 남는다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    setHidden(true)
    vi.advanceTimersByTime(5000)
    expect(fn).toHaveBeenCalledTimes(0)

    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(1)   // 주기를 기다리지 않고 곧바로
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(2)
    stop()
  })

  it('숨김 상태에서 시작하면 타이머를 만들지 않는다', () => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    vi.advanceTimersByTime(5000)
    expect(fn).not.toHaveBeenCalled()
    stop()
  })

  it('stop() 뒤에는 보였다 가려져도 다시 돌지 않는다 — 리스너까지 정리한다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    stop()
    setHidden(true)
    setHidden(false)                       // 정리가 덜 됐으면 여기서 1회 호출된다
    vi.advanceTimersByTime(5000)
    expect(fn).not.toHaveBeenCalled()
  })

  it('짧게 가렸다 복귀하면 주기가 안 지났으므로 다시 실행하지 않는다', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)

    setHidden(true)
    vi.advanceTimersByTime(300)
    setHidden(false)                       // 마지막 실행(1000) 이후 300ms — 주기(1000) 미달
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
  })

  it('길게 가렸다 복귀하면 밀린 걸 1회만 맞춘다(겹쳐 쌓이지 않는다)', () => {
    const fn = vi.fn()
    const stop = setVisibleInterval(fn, 1000)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)

    setHidden(true)
    vi.advanceTimersByTime(5000)            // 5주기만큼 밀림
    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(2)      // 밀린 5번이 아니라 1번만
    stop()
  })

  it('느린 비동기 fn 은 끝나기 전까지 다음 틱과 겹쳐 돌지 않는다', async () => {
    let resolveFn: () => void = () => {}
    const fn = vi.fn(() => new Promise<void>((resolve) => { resolveFn = resolve }))
    const stop = setVisibleInterval(fn, 1000)

    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(1)      // 1틱: 호출됐지만 아직 안 끝남

    await vi.advanceTimersByTimeAsync(2000)
    expect(fn).toHaveBeenCalledTimes(1)      // 2·3틱: 겹쳐 돌지 않고 건너뜀

    resolveFn()
    await vi.advanceTimersByTimeAsync(0)     // finally() 가 돌 microtask 흐름

    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(2)      // 끝난 뒤 다음 틱부터 재개
    stop()
  })

  it('여러 개를 겹쳐 써도 서로 간섭하지 않는다', () => {
    const a = vi.fn()
    const b = vi.fn()
    const stopA = setVisibleInterval(a, 1000)
    const stopB = setVisibleInterval(b, 2000)
    vi.advanceTimersByTime(4000)
    expect(a).toHaveBeenCalledTimes(4)
    expect(b).toHaveBeenCalledTimes(2)

    stopA()
    vi.advanceTimersByTime(2000)
    expect(a).toHaveBeenCalledTimes(4)     // 멈춘 쪽만 멈춘다
    expect(b).toHaveBeenCalledTimes(3)
    stopB()
  })
})
