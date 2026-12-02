import { describe, it, expect, afterEach } from 'vitest'
import { installGlobalErrorNotice } from './installGlobalErrorNotice'
import { GLOBAL_ERROR_TITLE, GLOBAL_ERROR_REPORT_NOTE } from './globalErrorNotice'
import { createRecentErrorLog } from './recentErrors'

type Shown = { text: string; warning: string }

let uninstall: (() => void) | null = null

function install(now: () => number = () => 0) {
  const shown: Shown[] = []
  uninstall = installGlobalErrorNotice({
    notify: (text, warning) => shown.push({ text, warning }),
    now,
  })
  return shown
}

/** happy-dom 에 `PromiseRejectionEvent` 가 없어도 되게 — 브라우저가 싣는 `reason` 만 흉내낸다. */
function fireRejection(reason: unknown) {
  const ev = new Event('unhandledrejection') as Event & { reason?: unknown }
  ev.reason = reason
  window.dispatchEvent(ev)
}

function fireError(init: { error?: unknown; message?: string; target?: unknown }) {
  const ev = new Event('error') as Event & { error?: unknown; message?: string }
  ev.error = init.error
  ev.message = init.message
  if (init.target !== undefined) Object.defineProperty(ev, 'target', { value: init.target })
  window.dispatchEvent(ev)
}

afterEach(() => {
  uninstall?.()
  uninstall = null
})

describe('installGlobalErrorNotice — 샌 오류를 듣는다', () => {
  it('.catch 없이 샌 거절을 고객에게 알린다(종전에는 아무 말도 없었다)', () => {
    const shown = install()
    fireRejection(new Error('전략을 불러오지 못했습니다'))
    expect(shown).toHaveLength(1)
    expect(shown[0].text).toBe(`${GLOBAL_ERROR_TITLE} — 전략을 불러오지 못했습니다`)
    expect(shown[0].warning).toBe(GLOBAL_ERROR_REPORT_NOTE)
  })

  it('핸들러·setTimeout 안에서 던져진 오류도 알린다', () => {
    const shown = install()
    fireError({ error: new TypeError('x is not a function') })
    expect(shown).toHaveLength(1)
    expect(shown[0].text).toContain('x is not a function')
  })

  it('오류 객체가 없으면 message 라도 읽는다', () => {
    const shown = install()
    fireError({ message: 'Uncaught boom' })
    expect(shown[0].text).toContain('Uncaught boom')
  })

  it('★자원 로딩 실패(img·script)는 알리지 않는다★ 작업이 실패했다고 말할 근거가 없다', () => {
    const shown = install()
    fireError({ target: document.createElement('img') })
    expect(shown).toHaveLength(0)
  })

  it('우리가 끊은 요청은 알리지 않는다', () => {
    const shown = install()
    fireRejection(new DOMException('The operation was aborted.', 'AbortError'))
    expect(shown).toHaveLength(0)
  })

  it('★폴링이 같은 실패를 되풀이해도 한 번만 뜬다★', () => {
    let t = 0
    const shown = install(() => t)
    for (let i = 0; i < 10; i++) {
      t = i * 3_000 // 3초마다 같은 실패
      fireRejection(new Error('Failed to fetch'))
    }
    expect(shown).toHaveLength(1)
  })

  it('알리다가 또 터져도 앱을 세우지 않는다', () => {
    uninstall = installGlobalErrorNotice({
      notify: () => { throw new Error('토스트가 터졌다') },
      now: () => 0,
    })
    expect(() => fireRejection(new Error('boom'))).not.toThrow()
  })

  it('되돌려 준 함수를 부르면 귀를 뗀다', () => {
    const shown = install()
    uninstall?.()
    uninstall = null
    fireRejection(new Error('boom'))
    expect(shown).toHaveLength(0)
  })
})

describe('installGlobalErrorNotice — 사라진 토스트를 담아 둔다(조각 ⓑ-2)', () => {
  it('뜬 오류는 「최근 오류」에 남아 게시판에 옮겨 적을 수 있다', () => {
    const log = createRecentErrorLog()
    uninstall = installGlobalErrorNotice({ notify: () => {}, now: () => 0, log })
    fireRejection(new Error('Failed to fetch'))
    expect(log.list()).toHaveLength(1)
    expect(log.list()[0].text).toContain(GLOBAL_ERROR_TITLE)
  })

  it('★토스트가 문지기에 막혀 안 떠도 일어난 횟수는 센다★', () => {
    const log = createRecentErrorLog()
    let t = 0
    const shown: string[] = []
    uninstall = installGlobalErrorNotice({
      notify: (text) => shown.push(text),
      now: () => t,
      log,
    })
    for (let i = 0; i < 5; i++) {
      t = i * 3_000 // 3초마다 같은 실패 — 60초 문지기에 막힌다
      fireRejection(new Error('Failed to fetch'))
    }
    expect(shown).toHaveLength(1) // 화면은 한 번만
    expect(log.list()[0].count).toBe(5) // 기록은 다섯 번 다
  })

  it('알리지 않기로 한 잡음은 담지도 않는다', () => {
    const log = createRecentErrorLog()
    uninstall = installGlobalErrorNotice({ notify: () => {}, now: () => 0, log })
    fireRejection(new DOMException('The operation was aborted.', 'AbortError'))
    expect(log.list()).toEqual([])
  })

  it('담다가 터져도 알림은 그대로 뜬다', () => {
    const shown: string[] = []
    uninstall = installGlobalErrorNotice({
      notify: (text) => shown.push(text),
      now: () => 0,
      log: {
        record: () => { throw new Error('기록이 터졌다') },
        list: () => [],
        clear: () => {},
      },
    })
    expect(() => fireRejection(new Error('boom'))).not.toThrow()
    expect(shown).toHaveLength(1)
  })
})
