/**
 * 등록 폼의 「주문 접수」 칸이 **누구에게 무엇을 고르게 하는가**.
 *
 * ★무엇을 못박나 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★ PC 등록 폼은 여태 그 칸을
 * **회원 증권사 계좌에만** 열었다. 그래서 회원 목록에 안 뜨는 증권사 고객과
 * `GET /api/venues` 가 한 번 실패한 고객은 장전·장후(08:00~20:00) 예약매매를
 * PC 에서 아예 등록할 수 없었다. 이제 **누구에게나 세 칸**을 세우고 위험은
 * `nxtVenueNote` 경고로 말한다 — 백엔드에 회원 게이트가 없고, 회원 목록은
 * 백엔드가 스스로 «정보용» 이라 적어 둔 것이기 때문이다(§178 — 모르면 단정하지 않는다).
 */
import { describe, it, expect } from 'vitest'
import {
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueChoiceLabel,
  scheduledVenueFormChoices,
  scheduledVenueFormValue,
} from './scheduledVenue'

describe('scheduledVenueFormChoices — 회원 여부와 무관하게 세 칸이다', () => {
  it('NXT 를 언제나 고를 수 있다 — 여태 PC 회원 고객에게만 있던 길이다', () => {
    expect(scheduledVenueFormChoices()).toEqual(['auto', 'krx', 'nxt'])
  })

  it('목록에 없는 증권사·목록을 못 받은 회에도 같은 칸이다 — 막는 대신 경고한다', () => {
    // 종전에는 이 두 갈래가 `['auto','krx']` 였다. 그 잣대로는 «실제로는 회원인데
    // 목록에 빠진» 고객과 조회가 한 번 실패한 고객까지 막힌다.
    expect(scheduledVenueFormChoices()).toContain('nxt')
    expect(scheduledVenueFormChoices()).toHaveLength(3)
  })

  it('부를 때마다 새 배열이다 — 화면이 고친 것이 다음 화면에 새지 않는다', () => {
    const a = scheduledVenueFormChoices()
    a.push('krx')
    expect(scheduledVenueFormChoices()).toEqual(['auto', 'krx', 'nxt'])
  })

  it('기본값은 여태와 같은 auto 다 — 아무것도 안 고른 고객의 전략은 안 바뀐다', () => {
    expect(SCHEDULED_VENUE_DEFAULT).toBe('auto')
    expect(scheduledVenueFormChoices()[0]).toBe('auto')
  })
})

describe('scheduledVenueFormValue — 화면에 없는 값은 보내지 않는다', () => {
  it('고른 nxt 는 그대로 간다 — 이제 어느 계좌에서나 그렇다', () => {
    expect(scheduledVenueFormValue('nxt', scheduledVenueFormChoices())).toBe('nxt')
  })

  it('화면에 없는 값은 기본값으로 돌린다 — 좁힌 칸을 넘겨도 마찬가지다', () => {
    expect(scheduledVenueFormValue('nxt', ['auto', 'krx'])).toBe('auto')
  })

  it('krx 는 어느 계좌에서나 그대로다 — 좁히는 쪽은 언제나 안전하다', () => {
    expect(scheduledVenueFormValue('krx', scheduledVenueFormChoices())).toBe('krx')
  })

  it('모르는 글자·빈 값은 지어내지 않고 기본값으로 둔다', () => {
    const c = scheduledVenueFormChoices()
    expect(scheduledVenueFormValue('nyse', c)).toBe('auto')
    expect(scheduledVenueFormValue('', c)).toBe('auto')
    expect(scheduledVenueFormValue(null, c)).toBe('auto')
    expect(scheduledVenueFormValue(undefined, c)).toBe('auto')
  })
})

describe('scheduledVenueChoiceLabel — 무엇이 달라지는지 시간으로 말한다', () => {
  it('NXT 는 08:00~20:00 이라고 적고 「정규장만」이라고 하지 않는다', () => {
    const t = scheduledVenueChoiceLabel('nxt')
    expect(t).toContain('08:00~20:00')
    expect(t).not.toContain('정규장만')
  })

  it('종전 둘의 글자는 한 자도 안 바뀐다', () => {
    expect(scheduledVenueChoiceLabel('auto')).toBe('자동 라우팅(SOR) 평일 08:00~20:00 · 기본')
    expect(scheduledVenueChoiceLabel('krx')).toBe('한국거래소(KRX) 평일 09:00~15:30 · 정규장만')
  })
})
