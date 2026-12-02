// PC 예약매매 폼 ‹유효기간› 칸 판정 — 다섯 갈래 전부에 못 박는다 (2026-10-04)
//
// 폰 짝(`alpha-mobile/src/lib/expireDaysEntry.test.ts`)과 ★같은 값들★ 을 센다.
// 갈라지면 둘 중 하나가 고객에게 거짓말을 하고 있다는 뜻이다.

import { describe, it, expect } from 'vitest'
import {
  scheduledExpireDaysVerdict,
  scheduledExpireDaysSentValue,
  scheduledExpireDaysNote,
  scheduledExpireDaysError,
  SCHEDULED_EXPIRE_DAYS_DEFAULT,
  SCHEDULED_EXPIRE_DAYS_MAX,
  SCHEDULED_EXPIRE_DAYS_MIN,
} from './scheduledExpireDaysEntry'

describe('scheduledExpireDaysSentValue — 폼이 싣는 식 그대로', () => {
  it('화면 기본값 5 는 5 그대로 실린다', () => {
    expect(scheduledExpireDaysSentValue('5')).toBe(5)
  })
  it('빈칸은 `Number("")===0` → `Math.max(1,0)` = 1 로 실린다 (★5 가 아니다★)', () => {
    expect(scheduledExpireDaysSentValue('')).toBe(1)
  })
  it('45 는 상한에 깎여 30 으로 실린다', () => {
    expect(scheduledExpireDaysSentValue('45')).toBe(30)
  })
  it('0.5 는 하한에 깎여 1 로 실린다', () => {
    expect(scheduledExpireDaysSentValue('0.5')).toBe(1)
  })
  it('숫자로 안 읽히는 값은 NaN 으로 실린다 (JSON `null` → 422)', () => {
    expect(Number.isNaN(scheduledExpireDaysSentValue('.'))).toBe(true)
    expect(Number.isNaN(scheduledExpireDaysSentValue('abc'))).toBe(true)
  })
  it('7.5 는 범위 안이라 깎이지 않고 7.5 로 실린다 (`int` 필드 → 422)', () => {
    expect(scheduledExpireDaysSentValue('7.5')).toBe(7.5)
  })
})

describe('scheduledExpireDaysVerdict — 다섯 갈래', () => {
  it('runs — 1·5·30 은 통과하고 한 글자도 말하지 않는다', () => {
    for (const v of ['1', '5', '30', 5, 30]) {
      const r = scheduledExpireDaysVerdict(v)
      expect(r.kind).toBe('runs')
      expect(r.ok).toBe(true)
      expect(r.note).toBeNull()
      expect(r.field).toBeNull()
    }
  })

  it('shortened — ★빈칸★ 은 422 가 아니라 1일짜리 등록이라고 말한다', () => {
    const r = scheduledExpireDaysVerdict('')
    expect(r.kind).toBe('shortened')
    expect(r.ok).toBe(false)
    expect(r.field).toBe('유효기간')
    // 화면 기본 5 와 실제로 서는 1 을 ★둘 다★ 적어야 고객이 무슨 일인지 안다.
    expect(r.note).toContain(`${SCHEDULED_EXPIRE_DAYS_DEFAULT}일이 아니라`)
    expect(r.note).toContain(`★${SCHEDULED_EXPIRE_DAYS_MIN}일★`)
    expect(r.note).toContain('진입 전에 만료')
    expect(r.note).toContain('적으세요')
  })

  it('shortened — 공백만 찍은 칸도 빈칸과 같이 센다', () => {
    expect(scheduledExpireDaysVerdict('   ').kind).toBe('shortened')
    expect(scheduledExpireDaysVerdict(null).kind).toBe('shortened')
    expect(scheduledExpireDaysVerdict(undefined).kind).toBe('shortened')
  })

  it('shortened — 0·0.5·-3 은 조용히 1일로 깎인다고 말한다', () => {
    for (const v of ['0', '0.5', '-3']) {
      const r = scheduledExpireDaysVerdict(v)
      expect(r.kind).toBe('shortened')
      expect(r.note).toContain(`★${SCHEDULED_EXPIRE_DAYS_MIN}일★`)
    }
    // ★값을 몰래 바꾸지 않는다★ 고객이 적은 그 수를 그대로 되읽어 준다.
    expect(scheduledExpireDaysVerdict('0.5').note).toContain('0.5일이 아니라')
  })

  it('capped — 31 이상은 30일짜리로 등록된다고 말한다', () => {
    const r = scheduledExpireDaysVerdict('45')
    expect(r.kind).toBe('capped')
    expect(r.ok).toBe(false)
    expect(r.note).toContain('45일이 아니라')
    expect(r.note).toContain(`★${SCHEDULED_EXPIRE_DAYS_MAX}일★`)
    expect(scheduledExpireDaysVerdict('31').kind).toBe('capped')
    // 상한 자체는 정상이다 — 경계 한 칸을 못 박는다.
    expect(scheduledExpireDaysVerdict('30').kind).toBe('runs')
  })

  it('not_number — 숫자로 안 읽히면 서버가 거절한다고 말한다', () => {
    for (const v of ['.', 'abc', '-']) {
      const r = scheduledExpireDaysVerdict(v)
      expect(r.kind).toBe('not_number')
      expect(r.note).toContain('서버가 거절')
    }
  })

  it('not_integer — 범위 안의 소수는 `int` 라 거절된다고 말한다', () => {
    const r = scheduledExpireDaysVerdict('7.5')
    expect(r.kind).toBe('not_integer')
    expect(r.note).toContain('7.5일')
    expect(r.note).toContain('소수점을 빼고')
  })

  it('★영문 칸 이름을 고객 화면에 쓰지 않는다★ — 다섯 갈래 전부', () => {
    for (const v of ['', '45', '0.5', '.', '7.5']) {
      const note = scheduledExpireDaysNote(v)
      expect(note).not.toContain('expires_in_days')
      expect(note).not.toContain('expireDays')
      expect(note).toContain('유효기간')
    }
  })

  it('★금액·손익을 한 글자도 말하지 않는다★ (컴플라이언스 · §178)', () => {
    for (const v of ['', '45', '0.5', '.', '7.5']) {
      const note = scheduledExpireDaysNote(v) ?? ''
      for (const banned of ['원', '수익', '손실', '손익', '자동매매', '보장']) {
        expect(note).not.toContain(banned)
      }
    }
  })
})

describe('scheduledExpireDaysError — 등록 직전 마지막 문', () => {
  it('정상 값은 막지 않는다 (`null`)', () => {
    expect(scheduledExpireDaysError('5')).toBeNull()
    expect(scheduledExpireDaysError('1')).toBeNull()
    expect(scheduledExpireDaysError('30')).toBeNull()
  })
  it('다섯 갈래 전부를 막고, 막을 때는 반드시 고칠 방법을 한 마디 적는다', () => {
    for (const v of ['', '   ', '0', '0.5', '45', '.', '7.5']) {
      const msg = scheduledExpireDaysError(v)
      expect(msg).toBeTruthy()
      expect(/적으세요|빼고|이하로/.test(msg as string)).toBe(true)
    }
  })
})

describe('폰 짝과 같은 셈인가 — 갈라지면 둘 중 하나가 거짓말이다', () => {
  it('폰이 센 그 여섯 값의 ★실리는 수★ 가 PC 에서도 같다', () => {
    // `alpha-mobile/src/lib/expireDaysEntry.ts` 머리글의 그 표 그대로.
    expect(scheduledExpireDaysSentValue('')).toBe(1)
    expect(scheduledExpireDaysSentValue('45')).toBe(30)
    expect(scheduledExpireDaysSentValue('0.5')).toBe(1)
    expect(scheduledExpireDaysSentValue('7.5')).toBe(7.5)
    expect(scheduledExpireDaysSentValue('5')).toBe(5)
    expect(Number.isNaN(scheduledExpireDaysSentValue('.'))).toBe(true)
  })
})
