/**
 * 조각 ㋿¹³⁹ — 「오늘의 매매 동의」의 '오늘' 이 한 벌인지 못박는다.
 *
 * 종전 결함: 저장은 `DailyLaunchModal` 의 로컬 날짜, 판정은 `consent.ts` 의 UTC 날짜라
 * **00:00~09:00 KST 구간에서 하루 어긋났다.** 그 구간에 동의한 고객은 동의창이 다시 뜨지
 * 않는데도 전략 등록에서 거절당했다. 아래 케이스는 그 구간 안에서 통과해야 한다.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { CONSENT_KEY, consentDateKey, getDailyConsent, consentSignature, shouldShowDailyConsent } from './consent'

function stubLocalStorage() {
  const map = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  })
  return map
}

/** 「오늘의 매매 시작」 [예] 가 하는 일 — 모달과 같은 함수로 같은 키에 쓴다. */
function pressYes(store: Map<string, string>, now: Date) {
  store.set(CONSENT_KEY, consentDateKey(now))
}

describe('consentDateKey — KST 한 벌', () => {
  it('KST 08:00 은 아직 그날이다 (UTC 로는 전날)', () => {
    // 2026-09-04 08:00 KST = 2026-09-03 23:00 UTC
    const now = new Date('2026-09-03T23:00:00Z')
    expect(consentDateKey(now)).toBe('2026-09-04')
    expect(now.toISOString().slice(0, 10)).toBe('2026-09-03') // 종전 판정이 쓰던 값
  })

  it('KST 자정 직후·직전이 서로 다른 날이다', () => {
    expect(consentDateKey(new Date('2026-09-03T14:59:59Z'))).toBe('2026-09-03') // 23:59:59 KST
    expect(consentDateKey(new Date('2026-09-03T15:00:00Z'))).toBe('2026-09-04') // 00:00:00 KST
  })
})

describe('getDailyConsent — 동의한 그 시각에 바로 유효하다', () => {
  beforeEach(() => { vi.unstubAllGlobals() })

  it('★회귀★ 07:00 KST 에 동의하면 07:10 KST 에도 동의로 읽힌다', () => {
    const store = stubLocalStorage()
    const pressed = new Date('2026-09-03T22:00:00Z') // 2026-09-04 07:00 KST
    pressYes(store, pressed)
    const later = new Date('2026-09-03T22:10:00Z') // 같은 날 07:10 KST
    expect(getDailyConsent(later).consentedToday).toBe(true)
    expect(consentSignature(later)).toBe('일일동의:2026-09-04')
  })

  it('★회귀★ 09:00 KST 를 넘어도 같은 동의가 계속 유효하다', () => {
    const store = stubLocalStorage()
    pressYes(store, new Date('2026-09-03T22:00:00Z')) // 07:00 KST
    const afterOpen = new Date('2026-09-04T00:30:00Z') // 09:30 KST — 장 시작 뒤
    expect(getDailyConsent(afterOpen).consentedToday).toBe(true)
  })

  it('전날 동의는 KST 자정을 넘기면 무효다 — 매일 다시 받는다', () => {
    const store = stubLocalStorage()
    pressYes(store, new Date('2026-09-03T05:00:00Z')) // 09-03 14:00 KST
    const nextDay = new Date('2026-09-03T23:00:00Z') // 09-04 08:00 KST
    expect(getDailyConsent(nextDay).consentedToday).toBe(false)
    expect(consentSignature(nextDay)).toBe('일일동의:미확인')
  })

  it('동의한 적이 없으면 미확인이고 날짜도 null 이다', () => {
    stubLocalStorage()
    const now = new Date('2026-09-03T23:00:00Z')
    expect(getDailyConsent(now)).toEqual({ consentedToday: false, date: null })
    expect(consentSignature(now)).toBe('일일동의:미확인')
  })

  it('localStorage 를 못 읽어도 던지지 않는다 — 미동의로 본다', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    })
    const now = new Date('2026-09-03T23:00:00Z')
    expect(() => getDailyConsent(now)).not.toThrow()
    expect(getDailyConsent(now).consentedToday).toBe(false)
  })
})

/**
 * 조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ′ — 「오늘의 매매 시작」 창이 **날이 바뀌면 다시 뜨는가**.
 *
 * 종전 결함: 창은 마운트 때 한 번만 쟀다. 밤새 켜 둔 PC 가 자정을 넘기면
 * `consentDateKey()` 는 다음 날인데 창은 그대로 닫혀 있어, 아침에 전략을 걸려 하면
 * 「오늘의 매매 동의가 필요합니다」로 거절당하고 **동의를 줄 창이 없었다.**
 * 아래가 그 자정 넘김을 못박는다 — 그리고 되살리는 쪽으로 고칠 때 새로 생기는
 * 「저장이 막힌 PC 에서 창에 갇히는 일」도 함께 못박는다.
 */
describe('shouldShowDailyConsent — 날이 바뀌면 다시 띄운다', () => {
  it('오늘 저장돼 있으면 안 띄운다', () => {
    expect(shouldShowDailyConsent({
      storedDate: '2026-09-10', acceptedInSession: null, today: '2026-09-10',
    })).toBe(false)
  })

  it('★자정을 넘겼다 — 어제 동의는 오늘이 아니므로 다시 띄운다★', () => {
    expect(shouldShowDailyConsent({
      storedDate: '2026-09-09', acceptedInSession: '2026-09-09', today: '2026-09-10',
    })).toBe(true)
  })

  it('한 번도 동의한 적이 없으면 띄운다', () => {
    expect(shouldShowDailyConsent({
      storedDate: null, acceptedInSession: null, today: '2026-09-10',
    })).toBe(true)
  })

  it('★저장이 막힌 PC — 오늘 [예] 를 눌렀으면 저장이 없어도 다시 띄우지 않는다★', () => {
    // localStorage 가 던지는 PC 에서 창이 60초마다 되살아나면 고객이 갇힌다.
    expect(shouldShowDailyConsent({
      storedDate: null, acceptedInSession: '2026-09-10', today: '2026-09-10',
    })).toBe(false)
  })

  it('저장이 막힌 채 자정을 넘기면 그때는 다시 띄운다', () => {
    expect(shouldShowDailyConsent({
      storedDate: null, acceptedInSession: '2026-09-09', today: '2026-09-10',
    })).toBe(true)
  })

  it('실제 KST 자정 경계와 물려 있다 — 23:59 은 그대로, 00:00 은 다시 뜬다', () => {
    const stored = consentDateKey(new Date('2026-09-03T05:00:00Z')) // 14:00 KST 에 동의
    const before = consentDateKey(new Date('2026-09-03T14:59:59Z')) // 23:59:59 KST
    const after = consentDateKey(new Date('2026-09-03T15:00:00Z'))  // 00:00:00 KST
    expect(shouldShowDailyConsent({ storedDate: stored, acceptedInSession: stored, today: before })).toBe(false)
    expect(shouldShowDailyConsent({ storedDate: stored, acceptedInSession: stored, today: after })).toBe(true)
  })
})
