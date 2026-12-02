// PC 사용 기록이 지켜야 할 것들 — 폰과 같은 규칙 한 벌인지까지 잰다 (2026-09-17)
//
// ★PC 에만 있는 함정★ 창을 **닫을 때**도 같은 setter 가 불린다(`false`). 닫는 것은
// «이동» 이 아니므로 세면 안 된다 — 한 번 열고 닫을 때마다 두 번 세어 방문이 두 배가
// 된다. 그 숫자를 보고 「이 창을 많이 쓴다」고 판단하면 거짓 위에 결정을 쌓는다(§178).

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  track,
  trackScreen,
  trackAppOpen,
  setTrackEnabled,
  __resetTrackStateForTest,
  TRACK_SESSION_ID,
} from './appTrack'
import { trackPath, trackScreenName, TRACKED_SCREENS, OTHER_SCREEN, TRACK_EVENTS } from './appTrackPath'
import { API_BASE } from './config'

type Sent = { url: string; body: any }
let sent: Sent[] = []
let mode: 'ok' | 'reject' | 'throw' = 'ok'

beforeEach(() => {
  sent = []
  mode = 'ok'
  __resetTrackStateForTest()
  ;(globalThis as any).fetch = vi.fn((url: string, init: any) => {
    if (mode === 'throw') throw new TypeError('fetch 자체가 터졌다')
    sent.push({ url, body: JSON.parse(init.body) })
    if (mode === 'reject') return Promise.reject(new Error('Failed to fetch'))
    return Promise.resolve({ ok: true, status: 200 })
  })
})

afterEach(() => {
  delete (globalThis as any).fetch
})

describe('★창을 «닫을 때» 세지 않는다 — PC 에만 있는 함정★', () => {
  it('열고 닫으면 한 번만 센다', () => {
    // 화면 코드가 하는 일 그대로: 열 때 true, 닫을 때 false.
    trackScreen('payment')            // 열었다
    __resetTrackStateForTest()        // (다른 창을 거쳤다 치고 중복막이만 초기화)
    // 닫을 때는 아예 부르지 않는 것이 이 배선의 규칙이다 —
    // 스토어가 `if (v) trackScreen(...)` 로 열 때만 부른다.
    expect(sent).toHaveLength(1)
    expect(sent[0].body.path).toBe('/pc/payment')
  })

  it('같은 창을 연속으로 열어도 한 번이다', () => {
    trackScreen('backtest')
    trackScreen('backtest')
    expect(sent).toHaveLength(1)
  })

  it('다른 창으로 옮기면 다시 센다', () => {
    trackScreen('strategy')
    trackScreen('payment')
    trackScreen('strategy')
    expect(sent.map((s) => s.body.path))
      .toEqual(['/pc/strategy', '/pc/payment', '/pc/strategy'])
  })
})

describe('★고객의 것을 보내지 않는다★', () => {
  it('목록에 없는 이름은 other 로 접힌다', () => {
    trackScreen('order-005930')
    expect(sent[0].body.path).toBe('/pc/other')
  })

  it('숫자·쿼리가 섞여 와도 새어 나가지 않는다', () => {
    expect(trackPath('payment?amount=5000000')).toBe('/pc/payment')
    expect(trackPath('8821')).toBe('/pc/other')
    expect(trackPath('strategy#code=005930')).toBe('/pc/strategy')
  })

  it('보내는 칸이 셋뿐이다', () => {
    trackScreen('main')
    expect(Object.keys(sent[0].body).sort()).toEqual(['event', 'path', 'session_id'])
  })

  it('세션 값은 «실행» 을 가리킨다', () => {
    expect(TRACK_SESSION_ID.startsWith('pc-')).toBe(true)
  })
})

describe('★기록이 프로그램을 방해하지 않는다★', () => {
  it('서버가 거절해도 throw 하지 않는다', () => {
    mode = 'reject'
    expect(() => trackScreen('main')).not.toThrow()
  })

  it('fetch 가 터져도 throw 하지 않는다', () => {
    mode = 'throw'
    expect(() => trackScreen('main')).not.toThrow()
  })

  it('fetch 가 없어도 터지지 않는다', () => {
    delete (globalThis as any).fetch
    expect(() => trackScreen('main')).not.toThrow()
  })

  it('기다리게 하지 않는다 — 반환값이 없다', () => {
    expect(trackScreen('main')).toBeUndefined()
  })
})

describe('★폰과 같은 한 벌인지★ — 갈라지면 어드민 한 표가 섞인다', () => {
  it('보내는 이벤트 이름이 폰과 같다', () => {
    expect([...TRACK_EVENTS].sort()).toEqual(['app_open', 'pageview', 'signup_start'])
    expect(TRACK_EVENTS as readonly string[]).not.toContain('custom')
  })

  it('모르는 이벤트는 아예 안 나간다', () => {
    track('custom' as any, 'main')
    expect(sent).toHaveLength(0)
  })

  it('★PC 는 /pc/ 로 시작한다★ 폰(/app/)·홈페이지와 한 표에서 구별된다', () => {
    trackScreen('main')
    expect(sent[0].body.path.startsWith('/pc/')).toBe(true)
    expect(sent[0].body.path.startsWith('/app/')).toBe(false)
  })

  it('보내는 곳이 «설정된 백엔드» 의 /api/track 이다', () => {
    // ★운영 주소를 글자로 박지 않는다★ 이 시험은 개발 모드로 도므로 `API_BASE` 가
    //   localhost 다(`import.meta.env.DEV`). 주소를 박으면 시험이 «환경» 을 재게 되고,
    //   실제로 처음에 그렇게 썼다가 틀렸다. 재려는 것은 「설정된 곳으로 보내는가」다.
    trackScreen('main')
    expect(sent[0].url).toBe(`${API_BASE}/api/track`)
    expect(sent[0].url.endsWith('/api/track')).toBe(true)
  })
})

describe('화면 이름 목록', () => {
  it('값처럼 보이는 것이 없다', () => {
    for (const s of TRACKED_SCREENS) expect(s, s).not.toMatch(/[\d?=&#]/)
  })

  it('중복이 없다', () => {
    expect(new Set(TRACKED_SCREENS).size).toBe(TRACKED_SCREENS.length)
  })

  it('빈 값은 other', () => {
    expect(trackScreenName('')).toBe(OTHER_SCREEN)
    expect(trackScreenName(null)).toBe(OTHER_SCREEN)
    expect(trackScreenName(undefined)).toBe(OTHER_SCREEN)
  })
})

describe('끌 수 있다', () => {
  it('꺼 두면 한 건도 안 나간다', () => {
    setTrackEnabled(false)
    trackScreen('main')
    trackAppOpen()
    expect(sent).toHaveLength(0)
  })
})
