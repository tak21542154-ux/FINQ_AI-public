import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_TIMEOUT_MS, AUTH_TOKEN_CHANGED_EVENT, BACKEND_WAKING_EVENT, setAuthToken, timedFetch } from './backend'

/**
 * timedFetch — 콜드스타트 재시도와 **이중주문 방지 가드**.
 *
 * ★왜 이 파일이 가장 먼저 생겼나★ 운영 백엔드(Render 무료)는 15분 놀면 잠들고 깨어나는
 * 데 90초 넘게 걸리는데 평소 타임아웃은 20초다. 그래서 조회는 한 번 더, 넉넉히 기다린다.
 * 그런데 같은 재시도를 주문 POST 에 적용하면 **같은 주문이 증권사에 두 번 나간다** —
 * 타임아웃은 '서버가 못 받았다'가 아니라 '받았는지 모른다'는 뜻이기 때문이다.
 * 그 경계가 무너지면 실계좌에서 중복 체결이 나므로 테스트로 못박는다.
 */

const URL = 'https://example.test/api/thing'

/** 절대 응답하지 않는 fetch — AbortController 가 끊을 때까지 매달린다(콜드스타트 흉내). */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    })
  }))
}

/** n번째 호출까지는 매달리고 그 뒤엔 응답하는 fetch — '깨어나는 서버' 흉내. */
function wakesUpAfter(hangCount: number) {
  let calls = 0
  return vi.fn((_url: string, init?: RequestInit) => {
    calls += 1
    if (calls <= hangCount) {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        })
      })
    }
    return Promise.resolve(new Response('{"ok":true}', { status: 200 }))
  })
}

let originalFetch: typeof globalThis.fetch

beforeEach(() => {
  originalFetch = globalThis.fetch
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

describe('timedFetch — 이중주문 방지 가드', () => {
  it('POST 는 타임아웃돼도 재시도하지 않는다', async () => {
    const f = hangingFetch()
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL, { method: 'POST', body: '{}' })
    const assertion = expect(p).rejects.toThrow(/응답하지 않았습니다/)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await assertion

    expect(f).toHaveBeenCalledTimes(1)   // ★재전송하면 실계좌에서 중복 체결★
  })

  it('POST 타임아웃 메시지는 결과를 먼저 확인하라고 안내한다', async () => {
    globalThis.fetch = hangingFetch() as unknown as typeof fetch

    const p = timedFetch(URL, { method: 'POST' })
    const assertion = expect(p).rejects.toThrow(/처리됐을 수도 있으니/)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await assertion
  })

  it.each(['PUT', 'PATCH', 'DELETE', 'post'])('%s 도 재시도하지 않는다', async (method) => {
    const f = hangingFetch()
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL, { method })
    const assertion = expect(p).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await assertion

    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('timedFetch — 잠든 서버 앞의 로그인', () => {
  const LOGIN = 'https://example.test/api/auth/login'

  /**
   * ★고객이 겪던 일★ Render 백엔드는 놀면 잠들고 깨어나는 데 실측 64.6초가 걸린다.
   * 조회는 120초까지 기다려 서버를 깨우는데, 로그인은 POST 라 그 길을 못 타고 20초 만에
   * 「요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요」로 끝났다.
   * 로그인에는 먼저 확인할 결과가 없다 — 제품이 재시도하지 말라며 문을 닫은 셈이었다.
   */
  it('로그인 POST 는 타임아웃되면 한 번 더 시도해 깨어난 서버에 닿는다', async () => {
    const f = wakesUpAfter(1)
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(LOGIN, { method: 'POST', body: '{}' })
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    const res = await p

    expect(f).toHaveBeenCalledTimes(2)
    expect(res.status).toBe(200)
  })

  it('로그인 재시도 중에는 「서버 깨우는 중」 안내가 켜진다', async () => {
    globalThis.fetch = wakesUpAfter(1) as unknown as typeof fetch
    const seen: boolean[] = []
    const onWaking = (e: Event) => seen.push((e as CustomEvent<{ waking: boolean }>).detail.waking)
    window.addEventListener(BACKEND_WAKING_EVENT, onWaking)

    const p = timedFetch(LOGIN, { method: 'POST' })
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await p
    window.removeEventListener(BACKEND_WAKING_EVENT, onWaking)

    expect(seen).toEqual([true, false])
  })

  it('★주문 POST 는 여전히 재전송하지 않는다★ 경계가 무너지면 실계좌 중복 체결이다', async () => {
    const f = hangingFetch()
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch('https://example.test/api/trading/order', { method: 'POST', body: '{}' })
    const assertion = expect(p).rejects.toThrow(/처리됐을 수도 있으니/)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await assertion

    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('timedFetch — 콜드스타트 재시도', () => {
  it('GET 은 타임아웃되면 한 번 더 시도한다', async () => {
    const f = wakesUpAfter(1)            // 첫 시도는 매달리고, 두 번째에 깨어남
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    const res = await p

    expect(f).toHaveBeenCalledTimes(2)
    expect(res.status).toBe(200)
  })

  it('메서드를 안 주면 GET 으로 보고 재시도한다', async () => {
    const f = wakesUpAfter(1)
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL, { headers: {} })
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await p

    expect(f).toHaveBeenCalledTimes(2)
  })

  it('재시도는 평소보다 훨씬 오래 기다린다 — 콜드스타트가 90초 넘기 때문', async () => {
    const f = wakesUpAfter(1)
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await p

    // 2회차 호출에 넘어간 signal 이 1회차 타임아웃(20초)에는 끊기지 않아야 한다.
    const secondSignal = (f.mock.calls[1][1] as RequestInit).signal!
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    expect(secondSignal.aborted).toBe(false)
  })

  it('두 번째도 실패하면 명확한 메시지로 포기한다', async () => {
    const f = hangingFetch()
    globalThis.fetch = f as unknown as typeof fetch

    const p = timedFetch(URL)
    const assertion = expect(p).rejects.toThrow(/잠시 후 다시 시도/)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await vi.advanceTimersByTimeAsync(120_000 + 10)
    await assertion

    expect(f).toHaveBeenCalledTimes(2)   // 무한 재시도 금지
  })

  it('타임아웃이 아닌 네트워크 오류는 재시도하지 않고 그대로 올린다', async () => {
    const f = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    globalThis.fetch = f as unknown as typeof fetch

    await expect(timedFetch(URL)).rejects.toThrow(/Failed to fetch/)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('호출부가 signal 을 주면 그 취소 로직을 존중해 재시도하지 않는다', async () => {
    const f = hangingFetch()
    globalThis.fetch = f as unknown as typeof fetch
    const ctl = new AbortController()

    const p = timedFetch(URL, { signal: ctl.signal })
    const assertion = expect(p).rejects.toThrow()
    ctl.abort()
    await assertion

    expect(f).toHaveBeenCalledTimes(1)
  })

  it('성공하면 재시도하지 않는다', async () => {
    const f = wakesUpAfter(0)
    globalThis.fetch = f as unknown as typeof fetch

    const res = await timedFetch(URL)
    expect(f).toHaveBeenCalledTimes(1)
    expect(res.status).toBe(200)
  })
})

describe('timedFetch — 서버 깨우는 중 안내', () => {
  /** 이벤트에 실린 waking 값을 순서대로 모은다. */
  function collect(): boolean[] {
    const seen: boolean[] = []
    const h = (e: Event) => seen.push(Boolean((e as CustomEvent).detail?.waking))
    window.addEventListener(BACKEND_WAKING_EVENT, h)
    afterEach(() => window.removeEventListener(BACKEND_WAKING_EVENT, h))
    return seen
  }

  it('콜드스타트 재시도에 들어가면 안내를 켜고, 끝나면 끈다', async () => {
    const seen = collect()
    globalThis.fetch = wakesUpAfter(1) as unknown as typeof fetch

    const p = timedFetch(URL)
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await p

    expect(seen).toEqual([true, false])
  })

  it('재시도까지 실패해도 안내를 반드시 끈다 — 켜진 채로 남으면 배너가 영원히 붙는다', async () => {
    const seen = collect()
    globalThis.fetch = hangingFetch() as unknown as typeof fetch

    const p = timedFetch(URL)
    const assertion = expect(p).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await vi.advanceTimersByTimeAsync(120_000 + 10)
    await assertion

    expect(seen).toEqual([true, false])
  })

  it('POST 는 재시도하지 않으므로 안내도 뜨지 않는다', async () => {
    const seen = collect()
    globalThis.fetch = hangingFetch() as unknown as typeof fetch

    const p = timedFetch(URL, { method: 'POST' })
    const assertion = expect(p).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 10)
    await assertion

    expect(seen).toEqual([])
  })

  it('첫 시도에 성공하면 안내가 뜨지 않는다', async () => {
    const seen = collect()
    globalThis.fetch = wakesUpAfter(0) as unknown as typeof fetch

    await timedFetch(URL)
    expect(seen).toEqual([])
  })
})

/**
 * setAuthToken — 재로그인 신호.
 *
 * ★왜 이 테스트가 생겼나★ 호가창은 「다시 로그인하면 호가가 표시됩니다」라고 말하면서
 * 그 사유일 때 폴링을 5분 쉰다(`lib/orderbookPollPlan.ts`). 되살릴 신호가 기존
 * `alpha:auth-changed` 하나뿐이었는데, 그건 익명↔인증 '플립' 때만 떠서 **만료된 토큰을
 * 들고 있다가 재로그인하는 바로 그 경우에 안 뜬다.** 그래서 고객이 시킨 대로 로그인해도
 * 호가창이 최대 5분 죽어 있었다. 두 이벤트의 조건이 다시 뒤섞이면 그 병이 그대로 돌아온다.
 */
describe('setAuthToken 이벤트', () => {
  function collectEvents() {
    const seen: string[] = []
    const onToken = () => seen.push(AUTH_TOKEN_CHANGED_EVENT)
    const onFlip = () => seen.push('alpha:auth-changed')
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onToken)
    window.addEventListener('alpha:auth-changed', onFlip)
    listeners.push(() => {
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onToken)
      window.removeEventListener('alpha:auth-changed', onFlip)
    })
    return seen
  }
  const listeners: Array<() => void> = []

  beforeEach(() => { setAuthToken(null) })
  afterEach(() => {
    listeners.splice(0).forEach((off) => off())
    setAuthToken(null)
  })

  it('만료된 토큰 → 새 토큰(둘 다 인증)에도 토큰 신호는 뜬다 — 여기서 호가창이 되살아난다', () => {
    setAuthToken('expired-token')
    const seen = collectEvents()

    setAuthToken('fresh-token')

    // 플립 이벤트는 뜨지 않는다(앞뒤가 모두 '인증') — WS 는 그대로 두어야 하므로 이게 맞다.
    expect(seen).toEqual([AUTH_TOKEN_CHANGED_EVENT])
  })

  it('로그인(익명 → 인증)에는 둘 다 뜬다', () => {
    const seen = collectEvents()
    setAuthToken('t1')
    expect(seen).toEqual([AUTH_TOKEN_CHANGED_EVENT, 'alpha:auth-changed'])
  })

  it('로그아웃(인증 → 익명)에도 둘 다 뜬다', () => {
    setAuthToken('t1')
    const seen = collectEvents()
    setAuthToken(null)
    expect(seen).toEqual([AUTH_TOKEN_CHANGED_EVENT, 'alpha:auth-changed'])
  })

  it('같은 토큰을 다시 넣으면 아무 신호도 뜨지 않는다 — 헛조회를 만들지 않는다', () => {
    setAuthToken('t1')
    const seen = collectEvents()
    setAuthToken('t1')
    expect(seen).toEqual([])
  })
})
