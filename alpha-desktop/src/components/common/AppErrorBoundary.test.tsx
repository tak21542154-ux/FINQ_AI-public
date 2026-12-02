import { describe, it, expect, vi } from 'vitest'
import AppErrorBoundary from './AppErrorBoundary'
import { createRecentErrorLog } from '../../lib/recentErrors'
import {
  CRASH_TITLE,
  CRASH_KEPT_NOTE,
  CRASH_RELOAD_FAILED_NOTE,
  CRASH_RESTART_FAILED_NOTE,
  crashRepeatNote,
  crashReloadFailedNote,
  crashRestartFailedNote,
} from '../../lib/appCrashNotice'
import { SUPPORT_OPEN_REQUEST_KEY, takeSupportBoardRequest } from '../../lib/supportOpenRequest'
import { CRASH_RELOAD_MARK_KEY, markCrashReload } from '../../lib/crashReloadMark'
import { CRASH_SEEN_MARK_KEY, markCrashSeen } from '../../lib/crashSeenMark'

// ★렌더 테스트는 못 한다★ 이 저장소에 `@testing-library/react` 가 없다(package.json
// 실측). 의존성을 새로 들이는 것은 이 조각의 일이 아니라, 화면을 흰 종이에서
// 안내문으로 바꾸는 **분기 자체**만 못박는다 — `render()` 는 `state.error === null`
// 일 때만 children 을 그린다.

describe('AppErrorBoundary — 오류를 붙잡는다', () => {
  it('getDerivedStateFromError 가 오류를 상태에 넣는다(= children 대신 안내문)', () => {
    const e = new TypeError('boom')
    const next = AppErrorBoundary.getDerivedStateFromError(e)
    expect(next.error).toBe(e)
  })

  it('오류가 난 시각을 그때 적는다 — 고객이 붙여 넣는 때가 아니다', () => {
    const next = AppErrorBoundary.getDerivedStateFromError(new Error('x'))
    expect(typeof next.at).toBe('string')
    expect(Number.isNaN(Date.parse(next.at as string))).toBe(false)
  })
})

// ★[다시 시도] 뒤에도 말할 수 있어야 한다★ 이 화면의 오류는 지금까지 어디에도
// 안 담겼다 — [오류 내용 복사] 를 안 누르고 [다시 시도] 를 누르면, 게시판에
// 적을 수 있는 것이 「그냥 안 됩니다」뿐이었다.
describe('AppErrorBoundary — 게시판에서 다시 꺼낼 수 있게 담아 둔다', () => {
  function boundary(log: ReturnType<typeof createRecentErrorLog>, at: string | null = null) {
    const b = new AppErrorBoundary({ children: null, log })
    b.state = { error: null, componentStack: null, at, appVersion: null, copied: null, repeatCount: null, boardAsked: null, reloadFailed: false, restartFailed: false, submitStage: 'idle', submitNote: null, submittedPostId: null }
    // ★마운트하지 않은 인스턴스의 `setState` 는 아무 일도 안 한다★(React 의 noop
    //   updater). 그래서 상태로 흘러 들어가는 값을 보려면 직접 받아 적어야 한다.
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    return b
  }

  it('경계가 잡은 오류가 「최근 오류」에 한 줄로 담긴다', () => {
    const log = createRecentErrorLog()
    boundary(log).componentDidCatch(new TypeError('x is not a function'), { componentStack: '  at Foo' })
    const items = log.list()
    expect(items).toHaveLength(1)
    expect(items[0].text).toContain(CRASH_TITLE)
    expect(items[0].text).toContain('x is not a function')
  })

  it('사유를 못 뽑아도 「화면이 멈췄다」는 사실은 담는다', () => {
    const log = createRecentErrorLog()
    boundary(log).componentDidCatch(null, {})
    expect(log.list()[0].text).toBe(CRASH_TITLE)
  })

  it('같은 사고가 되풀이되면 줄을 늘리지 않고 횟수만 올린다', () => {
    const log = createRecentErrorLog()
    const b = boundary(log)
    b.componentDidCatch(new TypeError('boom'), {})
    b.componentDidCatch(new TypeError('boom'), {})
    expect(log.list()).toHaveLength(1)
    expect(log.list()[0].count).toBe(2)
  })

  it('담는 시각은 오류가 난 그때다 — 고객이 게시판을 여는 때가 아니다', () => {
    const log = createRecentErrorLog()
    const at = '2026-09-10T01:02:03.000Z'
    boundary(log, at).componentDidCatch(new Error('boom'), {})
    expect(log.list()[0].lastAtMs).toBe(Date.parse(at))
  })

  it('담다가 터져도 이 마지막 화면까지 죽이지 않는다', () => {
    const broken = { record() { throw new Error('log down') }, list: () => [], clear() {} }
    const b = new AppErrorBoundary({ children: null, log: broken })
    b.state = { error: null, componentStack: null, at: null, appVersion: null, copied: null, repeatCount: null, boardAsked: null, reloadFailed: false, restartFailed: false, submitStage: 'idle', submitNote: null, submittedPostId: null }
    expect(() => b.componentDidCatch(new Error('boom'), {})).not.toThrow()
  })

  // ★조각 ⓐ-1ᵃ★ 세는 일은 이미 `recentErrors` 가 하고 있었고, 경계가 **되읽지
  // 않았을 뿐**이다. 되읽지 않으면 화면은 몇 번째인지 끝내 말하지 못한다.
  it('두 번째부터는 몇 번째인지를 화면이 읽을 수 있게 담아 둔다', () => {
    const log = createRecentErrorLog()
    const b = boundary(log)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(b.state.repeatCount).toBe(1)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(b.state.repeatCount).toBe(2)
    // 처음 한 번은 화면이 아무 말도 안 한다 — 「반복됩니다」가 아니기 때문이다.
    expect(crashRepeatNote(1)).toBeNull()
    expect(crashRepeatNote(2)).toContain('2번째')
  })

  it('다른 오류의 횟수를 제 것처럼 세지 않는다', () => {
    const log = createRecentErrorLog()
    const b = boundary(log)
    b.componentDidCatch(new TypeError('boom'), {})
    b.componentDidCatch(new TypeError('boom'), {})
    b.componentDidCatch(new RangeError('other'), {})
    expect(b.state.repeatCount).toBe(1)
  })

  it('담다가 터지면 횟수를 지어내지 않는다 — null 그대로다', () => {
    const broken = { record() { throw new Error('log down') }, list: () => [], clear() {} }
    const b = new AppErrorBoundary({ children: null, log: broken })
    b.state = { error: null, componentStack: null, at: null, appVersion: null, copied: null, repeatCount: null, boardAsked: null, reloadFailed: false, restartFailed: false, submitStage: 'idle', submitNote: null, submittedPostId: null }
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    b.componentDidCatch(new Error('boom'), {})
    expect(b.state.repeatCount).toBeNull()
    expect(crashRepeatNote(b.state.repeatCount)).toBeNull()
  })

  // 조각 ⓑ-2‴ 로 «사라진다» 가 거짓이 됐다 — 이제 이 PC 에 남는다. 문구도 같이 뒤집혔다.
  it('없는 것을 약속하지 않는다 — 한 줄뿐이고, 어디에 얼마나 남는지 적는다', () => {
    expect(CRASH_KEPT_NOTE).toContain('한 줄')
    expect(CRASH_KEPT_NOTE).toContain('이 PC')
    expect(CRASH_KEPT_NOTE).toContain('7일')
    expect(CRASH_KEPT_NOTE).not.toContain('접수')
    // 이제 안 사라지므로 사라진다고 적으면 안 된다.
    expect(CRASH_KEPT_NOTE).not.toContain('사라집니다')
  })
})

// ★게시판으로 «가는» 손잡이(조각 ⓐ-2)★ 게시판은 라우트가 아니라 매매 화면 상단줄의
// 모달이라, 이 화면이 떠 있을 때 그 줄은 언마운트돼 있다. 그래서 쪽지를 남기고 앱을
// 다시 띄운다 — **쪽지를 못 남기면 새로고침도 하지 않는다**(화면만 날아간다).
describe('AppErrorBoundary — [고객 게시판 열기]', () => {
  function boundaryFor(): AppErrorBoundary {
    const b = new AppErrorBoundary({ children: null })
    b.state = {
      error: new Error('boom'), componentStack: null, at: null, appVersion: null,
      copied: null, repeatCount: null, boardAsked: null, reloadFailed: false,
      restartFailed: false,
      submitStage: 'idle', submitNote: null, submittedPostId: null,
    }
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    return b
  }

  it('쪽지를 남기면 boardAsked=true 이고, 다시 뜬 상단줄이 그것을 집어 간다', () => {
    localStorage.removeItem(SUPPORT_OPEN_REQUEST_KEY)
    const b = boundaryFor()
    const reload = vi.fn()
    const openBoard = (b as unknown as { handleOpenBoard: () => void }).handleOpenBoard
    // 새로고침은 이 테스트의 관심이 아니다 — 쪽지가 남았는지만 본다.
    try {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...window.location, reload },
      })
      openBoard()
    } finally {
      // happy-dom 의 location 을 되돌릴 수 없는 환경이면 그대로 둔다(다음 테스트가 안 쓴다).
    }
    expect(b.state.boardAsked).toBe(true)
    expect(takeSupportBoardRequest(Date.now())).toBe(true)
  })

  it('쪽지를 못 남기면 boardAsked=false — 새로고침하지 않는다', () => {
    const b = boundaryFor()
    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    })
    const setItem = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    try {
      ;(b as unknown as { handleOpenBoard: () => void }).handleOpenBoard()
    } finally {
      setItem.mockRestore()
    }
    expect(b.state.boardAsked).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})

// ★시킨 대로 [앱 새로고침] 을 눌렀는데 또 터진 고객(조각 ⓐ-1ᵃ²)★
// 그 버튼은 `location.reload()` 라 렌더러가 통째로 다시 뜬다 — 메모리에는 아무것도
// 안 남으므로 「눌렀다」는 사실만 저장소에 담아 두었다가 다음 크래시에서 집는다.
describe('AppErrorBoundary — [앱 새로고침] 이 안 통했다는 사실', () => {
  function boundaryFor(error: unknown): AppErrorBoundary {
    const b = new AppErrorBoundary({ children: null, log: createRecentErrorLog() })
    b.state = {
      error, componentStack: null, at: null, appVersion: null,
      copied: null, repeatCount: null, boardAsked: null, reloadFailed: false,
      restartFailed: false,
      submitStage: 'idle', submitNote: null, submittedPostId: null,
    }
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    return b
  }

  function stubReload() {
    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    })
    return reload
  }

  it('[앱 새로고침] 은 누른 사실을 담고, 새로고침도 그대로 한다', () => {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    const b = boundaryFor(new TypeError('x is not a function'))
    const reload = stubReload()
    ;(b as unknown as { handleReload: () => void }).handleReload()
    expect(reload).toHaveBeenCalled()
    expect(localStorage.getItem(CRASH_RELOAD_MARK_KEY)).not.toBeNull()
  })

  it('[앱 새로고침] 을 누른 뒤 다시 뜬 경계가 같은 오류를 잡으면 reloadFailed=true 다', () => {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    const err = new TypeError('x is not a function')
    stubReload()
    // ① 고객이 오류 화면에서 [앱 새로고침] 을 누른다.
    ;(boundaryFor(err) as unknown as { handleReload: () => void }).handleReload()
    // ② 렌더러가 다시 뜨고(= 새 경계 인스턴스), 같은 오류가 또 난다.
    const after = boundaryFor(null)
    after.componentDidCatch(err, {})
    expect(after.state.reloadFailed).toBe(true)
  })

  it('새로고침 뒤 «다른» 오류가 나면 거짓이다 — 그것은 다른 사고다', () => {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    markCrashReload('crash:TypeError: x is not a function', Date.now())
    const after = boundaryFor(null)
    after.componentDidCatch(new RangeError('nope'), {})
    expect(after.state.reloadFailed).toBe(false)
  })

  it('한 번 쓰고 버린다 — 다음 크래시에서 또 「눌렀는데도」라고 하지 않는다', () => {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    markCrashReload('crash:TypeError: boom', Date.now())
    const first = boundaryFor(null)
    first.componentDidCatch(new TypeError('boom'), {})
    expect(first.state.reloadFailed).toBe(true)
    const second = boundaryFor(null)
    second.componentDidCatch(new TypeError('boom'), {})
    expect(second.state.reloadFailed).toBe(false)
  })

  it('누른 적이 없으면 거짓이다 — 안 한 일을 했다고 적지 않는다', () => {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(b.state.reloadFailed).toBe(false)
  })

  it('저장소가 막혀도 이 마지막 화면까지 죽이지 않는다', () => {
    const getItem = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    try {
      const b = boundaryFor(null)
      expect(() => b.componentDidCatch(new TypeError('boom'), {})).not.toThrow()
      expect(b.state.reloadFailed).toBe(false)
    } finally {
      getItem.mockRestore()
    }
  })
})


// ★게시판까지 «가지 않고» 이 자리에서 접수한다 (2026-09-16)★
// 여태 이 화면이 시킨 일은 여섯 걸음이었다 — 복사 → 새로고침 → 로그인 → 게시판 열기
// → 글쓰기 → 붙여 넣기. 보낼 곳은 이미 있었고 없던 것은 이 자리의 버튼 하나였다.
describe('AppErrorBoundary — 오류를 이 화면에서 바로 접수한다', () => {
  function crashed(props: Partial<ConstructorParameters<typeof AppErrorBoundary>[0]> = {}) {
    const b = new AppErrorBoundary({ children: null, log: createRecentErrorLog(), ...props } as never)
    b.state = { ...b.state, error: new TypeError('boom'), at: '2026-09-16T00:00:00.000Z' }
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    return b
  }
  const submit = (b: AppErrorBoundary) =>
    (b as unknown as { handleSubmitReport: () => void }).handleSubmitReport()

  it('누르기 전에는 한 글자도 안 보낸다', () => {
    const submitPost = vi.fn()
    crashed({ submitPost })
    expect(submitPost).not.toHaveBeenCalled()
  })

  it('누르면 고객이 복사하던 그 원문을 게시판 글로 보낸다', async () => {
    const submitPost = vi.fn().mockResolvedValue({ id: 7 })
    const b = crashed({ submitPost })
    submit(b)
    await new Promise((r) => setTimeout(r, 0))
    expect(submitPost).toHaveBeenCalledTimes(1)
    const body = submitPost.mock.calls[0][0]
    expect(body.kind).toBe('bug')
    expect(body.platform).toBe('desktop')
    expect(body.content).toContain('핀큐AI 앱 오류 보고')
    expect(body.content).toContain('TypeError')
    expect(b.state.submitStage).toBe('done')
    expect(b.state.submitNote).toContain('7번 글')
  })

  it('서버가 답하기 «전»에는 접수했다고 말하지 않는다(§178)', () => {
    const submitPost = vi.fn(() => new Promise<{ id: number }>(() => {}))
    const b = crashed({ submitPost })
    submit(b)
    expect(b.state.submitStage).toBe('sending')
    expect(b.state.submitNote).toBeNull()
  })

  it('실패하면 실패라고 적고 여태 쓰던 복사 길을 남긴다', async () => {
    const submitPost = vi.fn().mockRejectedValue(new Error('서버가 응답하지 않습니다'))
    const b = crashed({ submitPost })
    submit(b)
    await new Promise((r) => setTimeout(r, 0))
    expect(b.state.submitStage).toBe('failed')
    expect(b.state.submitNote).toContain('접수하지 못했습니다')
    expect(b.state.submitNote).toContain('오류 내용 복사')
  })

  it('같은 사고를 여러 글로 쌓지 않는다 — 보내는 중·끝난 뒤에는 다시 안 보낸다', async () => {
    const submitPost = vi.fn().mockResolvedValue({ id: 3 })
    const b = crashed({ submitPost })
    submit(b)
    submit(b)
    await new Promise((r) => setTimeout(r, 0))
    submit(b)
    expect(submitPost).toHaveBeenCalledTimes(1)
  })

  it('[다시 시도] 로 돌아가면 접수 상태도 함께 지워진다 — 다음 사고는 따로 접수한다', async () => {
    const submitPost = vi.fn().mockResolvedValue({ id: 3 })
    const b = crashed({ submitPost })
    submit(b)
    await new Promise((r) => setTimeout(r, 0))
    ;(b as unknown as { handleRetry: () => void }).handleRetry()
    expect(b.state.submitStage).toBe('idle')
    expect(b.state.submitNote).toBeNull()
  })
})

// ★창을 닫고 다시 연 고객 (조각 ⓐ-1ᵃ²′)★ 위 쪽지는 [앱 새로고침] 의 `onClick` 에만
// 붙어 있었다. 그런데 이 화면은 「앱을 껐다 켜도 …」(`CRASH_KEPT_NOTE`)라고 그 길을
// 먼저 말하고, 이 앱은 창틀을 직접 그려 창 닫기 버튼이 늘 떠 있다. 그 길로 돌아온
// 고객에게는 아무 말도 못 했다 — 눌린 버튼이 없어서다.
describe('AppErrorBoundary — 앱이 다시 뜬 뒤에도 같은 오류가 날 때', () => {
  function boundaryFor(error: unknown): AppErrorBoundary {
    const b = new AppErrorBoundary({ children: null, log: createRecentErrorLog() })
    b.state = {
      error, componentStack: null, at: null, appVersion: null,
      copied: null, repeatCount: null, boardAsked: null, reloadFailed: false,
      restartFailed: false,
      submitStage: 'idle', submitNote: null, submittedPostId: null,
    }
    b.setState = ((patch: Partial<typeof b.state>) => Object.assign(b.state, patch)) as never
    return b
  }

  function clear() {
    localStorage.removeItem(CRASH_RELOAD_MARK_KEY)
    localStorage.removeItem(CRASH_SEEN_MARK_KEY)
  }

  it('★핵심★ 다른 판에서 이 오류 화면을 봤으면 restartFailed=true 다', () => {
    clear()
    markCrashSeen('crash:TypeError: boom', Date.now(), undefined, '지난-판')
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(b.state.restartFailed).toBe(true)
    expect(crashRestartFailedNote(b.state.restartFailed, b.state.reloadFailed))
      .toBe(CRASH_RESTART_FAILED_NOTE)
  })

  it('★[다시 시도] 는 «앱이 다시 뜬 것»이 아니다 — 같은 판이라 거짓이다', () => {
    clear()
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('boom'), {})   // ① 처음 잡힌다(이 판에 담긴다)
    expect(b.state.restartFailed).toBe(false)
    const again = boundaryFor(null)                  // ② [다시 시도] → 같은 판에서 또 난다
    again.componentDidCatch(new TypeError('boom'), {})
    expect(again.state.restartFailed).toBe(false)
  })

  it('이 회도 담아 둔다 — 다음 판에서 말할 수 있게', () => {
    clear()
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(localStorage.getItem(CRASH_SEEN_MARK_KEY)).not.toBeNull()
  })

  it('다시 열어 «다른» 오류가 나면 거짓이다 — 다른 사고다', () => {
    clear()
    markCrashSeen('crash:TypeError: boom', Date.now(), undefined, '지난-판')
    const b = boundaryFor(null)
    b.componentDidCatch(new RangeError('nope'), {})
    expect(b.state.restartFailed).toBe(false)
  })

  it('★[앱 새로고침] 을 누르고 온 회에는 이 줄을 세우지 않는다★ 그 줄이 더 정확하다', () => {
    clear()
    markCrashReload('crash:TypeError: boom', Date.now())
    markCrashSeen('crash:TypeError: boom', Date.now(), undefined, '지난-판')
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('boom'), {})
    expect(b.state.reloadFailed).toBe(true)
    expect(b.state.restartFailed).toBe(true)
    // 두 줄이 같은 말을 나란히 하지 않는다 — 화면에 뜨는 것은 새로고침 줄 하나다.
    expect(crashRestartFailedNote(b.state.restartFailed, b.state.reloadFailed)).toBeNull()
    expect(crashReloadFailedNote(b.state.reloadFailed)).toBe(CRASH_RELOAD_FAILED_NOTE)
  })

  it('본 적이 없으면 거짓이다 — 안 일어난 일을 적지 않는다(§178)', () => {
    clear()
    const b = boundaryFor(null)
    b.componentDidCatch(new TypeError('처음 보는 오류'), {})
    expect(b.state.restartFailed).toBe(false)
    expect(crashRestartFailedNote(b.state.restartFailed)).toBeNull()
  })

  it('저장소가 막혀도 이 마지막 화면까지 죽이지 않는다', () => {
    const getItem = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    try {
      const b = boundaryFor(null)
      expect(() => b.componentDidCatch(new TypeError('boom'), {})).not.toThrow()
      expect(b.state.restartFailed).toBe(false)
    } finally {
      getItem.mockRestore()
    }
  })

  it('앱이 다시 뜬 뒤에는 되풀이 줄이 [앱 새로고침] 을 또 시키지 않는다', () => {
    const note = crashRepeatNote(3, { restartFailed: true })
    expect(note).toContain('3번째')
    expect(note).not.toContain('[앱 새로고침]')
  })
})
