import { describe, it, expect } from 'vitest'
import {
  DEPOSIT_FIELD_ORDERABLE,
  DEPOSIT_FIELD_UNNAMED_LABEL,
  DEPOSIT_FIELD_UNNAMED_NOTE,
  depositBudgetWord,
  depositFieldNote,
  depositFieldOtherNote,
  depositFieldQtyNote,
  depositFieldTrust,
  isOrderableDeposit,
} from './depositFieldTrust'

describe('depositFieldTrust — 이름표 판정', () => {
  it('브리지가 밝힌 「주문가능금액」만 확인된 값이다', () => {
    expect(depositFieldTrust(DEPOSIT_FIELD_ORDERABLE)).toBe('orderable')
    expect(isOrderableDeposit(DEPOSIT_FIELD_ORDERABLE)).toBe(true)
  })

  it('★없음이 곧 정보다★ 옛 브리지는 이름표를 안 싣는다 — 기본값을 지어내지 않는다', () => {
    expect(depositFieldTrust(null)).toBe('unnamed')
    expect(depositFieldTrust(undefined)).toBe('unnamed')
    expect(depositFieldTrust('')).toBe('unnamed')
    expect(isOrderableDeposit(null)).toBe(false)
  })

  it('모르는 이름을 「주문가능금액」으로 승격하지 않는다', () => {
    expect(depositFieldTrust('추정예탁자산')).toBe('other')
    expect(depositFieldTrust('예수금')).toBe('other')
    expect(isOrderableDeposit('예수금')).toBe(false)
  })

  it('브리지가 쓰는 글자와 한 글자도 다르지 않다', () => {
    // `broker_bridge/balance_cache.py` 의 `DEPOSIT_FIELD_ORDERABLE` 과 같아야 한다 —
    // 갈라지면 새 브리지를 쓰는 고객이 「항목 미확인」 안내를 받는다.
    expect(DEPOSIT_FIELD_ORDERABLE).toBe('주문가능금액')
  })
})

describe('depositFieldTrust — 한 줄 안내', () => {
  it('확인된 값에는 아무 말도 만들지 않는다 — 종전 화면 그대로다', () => {
    expect(depositFieldNote(DEPOSIT_FIELD_ORDERABLE)).toBeNull()
  })

  it('이름표가 없으면 왜 못 믿는지와 무엇을 하면 되는지를 함께 낸다', () => {
    const note = depositFieldNote(null)
    expect(note).toBe(DEPOSIT_FIELD_UNNAMED_NOTE)
    expect(note).toContain('계좌 총액')
    expect(note).toContain('최신 버전')
  })

  it('★단정하지 않는다(§178)★ 「이건 계좌 총액입니다」라고 말하지 않는다', () => {
    const note = depositFieldNote(null) as string
    expect(note).toContain('클 수 있습니다')
    expect(note).not.toContain('계좌 총액입니다')
  })

  it('★없는 링크·버전을 만들지 않는다★ URL 도 버전 번호도 문장에 없다', () => {
    const note = depositFieldNote(null) as string
    expect(note).not.toMatch(/https?:\/\//)
    expect(note).not.toMatch(/v?\d+\.\d+\.\d+/)
  })

  it('모르는 이름은 받은 말을 그대로 옮긴다', () => {
    expect(depositFieldNote('추정예탁자산')).toContain('「추정예탁자산」')
  })
})

describe('depositBudgetWord / depositFieldQtyNote (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′)', () => {
  it('확인한 값만 「예수금」이라 부른다', () => {
    expect(depositBudgetWord(DEPOSIT_FIELD_ORDERABLE)).toBe('예수금')
    expect(depositBudgetWord(null)).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(depositBudgetWord('')).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(depositBudgetWord('추정예탁자산')).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
  })

  it('★위아래가 갈리지 않는다★ 수량 한 줄이 부르는 이름은 화면 상자의 라벨과 같은 글자다', () => {
    const note = depositFieldQtyNote(null)
    expect(note).toContain(`「${DEPOSIT_FIELD_UNNAMED_LABEL}」`)
  })

  it('★새 문장을 짓지 않는다★ 뒷문장은 기존 안내 한 벌 그대로다', () => {
    expect(depositFieldQtyNote(null)?.endsWith(DEPOSIT_FIELD_UNNAMED_NOTE)).toBe(true)
    expect(depositFieldQtyNote('추정예탁자산')?.endsWith(depositFieldOtherNote('추정예탁자산'))).toBe(true)
  })

  it('확인한 값이면 아무 말도 만들지 않는다', () => {
    expect(depositFieldQtyNote(DEPOSIT_FIELD_ORDERABLE)).toBeNull()
  })

  it('★없는 링크·버전을 짓지 않는다★', () => {
    const note = depositFieldQtyNote(null) as string
    expect(note).not.toMatch(/https?:\/\//)
    expect(note).not.toMatch(/\d+\.\d+\.\d+/)
  })
})
