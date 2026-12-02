// ★이 파일은 alpha-desktop/src/lib/marketCountdown.test.ts 의 사본이다★
// 로직(marketCountdown.ts)이 두 벌이라 `check_countdown_parity.py` 가 소스가
// 갈라지지 않았는지 본다. 하지만 파일이 같다고 **폰에서 실제로 도는지**까지
// 확인되는 것은 아니다 — 이 사본은 그것을 본다. 파일 대조는 지우지 말 것.
/**
 * 장이 닫혀 있을 때 **고객이 언제 열리는지 알 수 있는가**를 고정한다.
 *
 * ★수정 전에 실제로 있었던 것★ 화면에는 백엔드가 준 절대 시각 한 줄뿐이었다.
 * 추석 연휴 첫날 저녁에 뜨는 문구는 "휴장 — 추석 연휴 (다음 개장 09/28 09:00)".
 * 그게 나흘 뒤라는 것은 고객이 달력을 세야 알았다. 개장 5분 전에도 화면은
 * '장 마감' 이라고만 했다.
 *
 * 문구를 통째로 박아두지 않고 **뜻**을 본다 — 남은 시간이 줄어드는가,
 * 코앞이면 코앞이라고 말하는가, 모르면 입을 다무는가.
 */
import { describe, expect, it } from 'vitest'
import { IMMINENT_MINUTES, openCountdown } from './marketCountdown'

/** 실제 백엔드 출력(2026 달력 반영분)을 그대로 쓴다. */
const CHUSEOK_NEXT_OPEN = '2026-09-28T09:00:00+09:00'   // 추석 연휴 뒤 첫 개장
const US_NEXT_OPEN = '2026-11-27T23:30:00+09:00'        // 추수감사절 뒤 첫 개장(한국시간)

const at = (iso: string) => new Date(iso)

describe('연휴 중에 며칠 남았는지 세지 않아도 된다', () => {
  it('추석 연휴 첫날 저녁 — 나흘 가까이 남았다고 말한다', () => {
    const r = openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-24T20:00:00+09:00'))
    expect(r?.kind).toBe('countdown')
    expect(r).toMatchObject({ text: '3일 13시간 뒤 개장', imminent: false })
  })

  it('해외주식 — 오늘 밤인지 내일 밤인지가 남은 시간으로 드러난다', () => {
    const tonight = openCountdown(US_NEXT_OPEN, at('2026-11-27T21:00:00+09:00'))
    expect(tonight).toMatchObject({ text: '2시간 30분 뒤 개장', imminent: false })

    const yesterday = openCountdown(US_NEXT_OPEN, at('2026-11-26T21:00:00+09:00'))
    expect(yesterday).toMatchObject({ text: '1일 2시간 뒤 개장' })
  })

  it('가까워질수록 남은 시간이 줄어든다 — 값이 아니라 방향을 고정한다', () => {
    const mins = [
      '2026-09-24T20:00:00+09:00',
      '2026-09-26T20:00:00+09:00',
      '2026-09-28T08:00:00+09:00',
      '2026-09-28T08:55:00+09:00',
    ].map((t) => {
      const r = openCountdown(CHUSEOK_NEXT_OPEN, at(t))
      expect(r?.kind).toBe('countdown')
      return r?.kind === 'countdown' ? r.minutes : NaN
    })
    expect(mins).toEqual([...mins].sort((a, b) => b - a))
    expect(new Set(mins).size).toBe(mins.length)
  })
})

describe('개장이 코앞이면 코앞이라고 말한다', () => {
  it('5분 전 — 강조하고 분으로 말한다', () => {
    const r = openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T08:55:00+09:00'))
    expect(r).toMatchObject({ text: '5분 뒤 개장', imminent: true })
  })

  it('경계 안쪽은 강조하고 바깥은 강조하지 않는다', () => {
    const inside = openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T08:30:00+09:00'))
    expect(inside).toMatchObject({ minutes: IMMINENT_MINUTES, imminent: true })
    const outside = openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T08:29:00+09:00'))
    expect(outside).toMatchObject({ imminent: false })
  })

  it('1분도 안 남았으면 0분이라고 하지 않는다', () => {
    const r = openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T08:59:30+09:00'))
    expect(r).toMatchObject({ text: '1분 안에 개장', imminent: true })
  })
})

describe('§178 — 모르는 것을 지어내지 않는다', () => {
  it('개장 시각이 지났으면 남은 시간을 만들어 내지 않는다', () => {
    // 화면 데이터가 낡은 것이지 장이 열린 것이 아니다. 음수를 띄우면 거짓말이다.
    expect(openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T09:00:00+09:00'))?.kind).toBe('due')
    expect(openCountdown(CHUSEOK_NEXT_OPEN, at('2026-09-28T09:05:00+09:00'))?.kind).toBe('due')
  })

  it('고객 PC 시계가 어긋나 말이 안 되는 값이 나오면 입을 다문다', () => {
    // 백엔드 `_next_open_day` 는 30일까지만 센다 — 그보다 멀면 근거가 틀린 것이다.
    expect(openCountdown(CHUSEOK_NEXT_OPEN, at('2020-01-01T00:00:00+09:00'))).toBeNull()
  })

  it('24시간 자산군·구버전 백엔드는 아무 말도 하지 않는다', () => {
    expect(openCountdown(null)).toBeNull()
    expect(openCountdown(undefined)).toBeNull()
    expect(openCountdown('')).toBeNull()
    expect(openCountdown('그날 언젠가')).toBeNull()
  })
})
