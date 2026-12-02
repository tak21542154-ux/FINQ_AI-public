import { describe, it, expect } from 'vitest'
import {
  canResetMockInstance,
  DEFAULT_START_LABEL,
  DEFAULT_STOP_LABEL,
  isDbBackedMockAccount,
  mockResetConfirmText,
  mockResetVerdict,
} from './mockResetVerdict'

describe('canResetMockInstance — 실계좌에는 아예 그리지 않는다', () => {
  it('모의투자 계좌 + 백엔드 번호가 있을 때만 참', () => {
    expect(canResetMockInstance({ isMock: true, backendId: 12 })).toBe(true)
  })
  it('실계좌는 거짓 — 눌러도 백엔드가 400 으로 막는 버튼을 그리지 않는다', () => {
    expect(canResetMockInstance({ isMock: false, backendId: 12 })).toBe(false)
  })
  it('is_mock 을 모르면(옛 서버·미하이드레이트) 실계좌로 본다', () => {
    expect(canResetMockInstance({ backendId: 12 })).toBe(false)
    expect(canResetMockInstance({ isMock: null, backendId: 12 })).toBe(false)
  })
  it('백엔드 번호가 없으면 부를 경로가 없다', () => {
    expect(canResetMockInstance({ isMock: true })).toBe(false)
    expect(canResetMockInstance({ isMock: true, backendId: null })).toBe(false)
  })
  it('계좌 자체가 없으면 거짓', () => {
    expect(canResetMockInstance(null)).toBe(false)
    expect(canResetMockInstance(undefined)).toBe(false)
  })
})

describe('mockResetConfirmText — 지워지는 것을 백엔드와 같게 적는다', () => {
  it('예수금 액수·지워지는 것·되살릴 수 없음을 말한다', () => {
    const t = mockResetConfirmText('테스트계좌', false)
    expect(t).toContain('테스트계좌')
    expect(t).toContain('10,000,000원')
    expect(t).toContain('보유 종목')
    expect(t).toContain('되살릴 수 없습니다')
  })
  it('이름이 비면 지어내지 않고 「이 계좌」로 부른다', () => {
    expect(mockResetConfirmText('   ', false)).toContain('이 계좌')
  })
  it('멈춰 있으면 실행중 경고를 붙이지 않는다', () => {
    expect(mockResetConfirmText('A', false)).not.toContain('실행중입니다')
  })
  it('가동 중이면 「멈추지 않는다」를 반드시 말한다 — §178', () => {
    const t = mockResetConfirmText('A', true)
    expect(t).toContain('실행중입니다')
    expect(t).toContain('멈추지 않고')
    expect(t).toContain('[⏹ 중지]')
  })
  it('가동 중인 «코인» 모의 계좌에는 「멈춘 뒤 되돌려라」고 말하지 않는다 — ᵈʳᵛ-a⁴', () => {
    const t = mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, 'crypto')
    // 실행중 사실은 그대로 말한다.
    expect(t).toContain('실행중입니다')
    expect(t).toContain('멈추지 않고')
    // ★거꾸로 시키던 그 말만 사라진다★
    expect(t).not.toContain('멈춘 뒤 되돌리려면')
    expect(t).toContain('멈춰 있는 동안에는 되돌릴 수 없으므로')
    expect(t).toContain('되돌린 뒤에 멈춰 주세요.')
    expect(t).toContain(DEFAULT_STOP_LABEL)
  })
  // ★멈춰 있는 코인 계좌는 «지워진다»고 약속하면 안 된다 — ᵈʳᵛ-a⁴ᵃ★
  //   그 회에 라우트는 지우기 **전에** 거절한다(`instances.py:2052`).
  it('멈춰 있는 코인 계좌에는 지워진다고 약속하지 않는다 — ᵈʳᵛ-a⁴ᵃ', () => {
    const t = mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto')
    // 일어나지 않을 세 가지를 하나도 말하지 않는다.
    expect(t).not.toContain('보유 종목과 주문 내역이 모두 지워지고')
    expect(t).not.toContain('10,000,000원')
    expect(t).not.toContain('되살릴 수 없습니다')
    // 대신 일어나는 일과 되는 길을 말한다(백엔드가 이미 하는 그 말이다).
    expect(t).toContain('지금 멈춰 있어 되돌릴 수 없습니다')
    expect(t).toContain('지워지지 않습니다')
    expect(t).toContain(DEFAULT_START_LABEL)
    expect(t).toContain('다시 [초기화] 를 눌러 주세요')
    // 멈춰 있는 회에 멈추라고 하지 않는다.
    expect(t).not.toContain('실행중입니다')
  })
  it('멈춰 있어도 코인이 아니면 종전과 글자 하나 다르지 않다', () => {
    const before = mockResetConfirmText('A', false)
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'stock')).toBe(before)
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, undefined)).toBe(before)
  })
  it('가리킬 [시작] 은 그 앱에 실제로 있는 것을 쓴다 — 빈 값이면 기본값', () => {
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto', '인스턴스 화면의 [시작]'))
      .toContain('인스턴스 화면의 [시작]')
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto', '   '))
      .toContain(DEFAULT_START_LABEL)
  })
  it('이름이 비면 여기서도 지어내지 않고 「이 계좌」로 부른다', () => {
    expect(mockResetConfirmText('  ', false, DEFAULT_STOP_LABEL, 'crypto')).toContain('이 계좌')
  })
  it('코인이 아닌 자산군·모르는 회는 종전 그대로다', () => {
    const before = mockResetConfirmText('A', true)
    expect(mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, 'stock')).toBe(before)
    expect(mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, undefined)).toBe(before)
    expect(before).toContain('멈춘 뒤 되돌리려면')
  })
  it('isDbBackedMockAccount 는 백엔드와 같은 자산군만 집는다', () => {
    expect(isDbBackedMockAccount('crypto')).toBe(true)
    expect(isDbBackedMockAccount(' CRYPTO ')).toBe(true)
    expect(isDbBackedMockAccount('stock')).toBe(false)
    expect(isDbBackedMockAccount(null)).toBe(false)
    expect(isDbBackedMockAccount(undefined)).toBe(false)
  })
})

describe('mockResetVerdict — 예외가 안 났다고 성공으로 읽지 않는다', () => {
  it('ok:true 면 서버가 준 message 를 그대로 쓴다', () => {
    const v = mockResetVerdict({ ok: true, message: '모의투자 state 리셋 완료 — 잔고 10,000,000원' })
    expect(v.reset).toBe(true)
    expect(v.text).toBe('모의투자 state 리셋 완료 — 잔고 10,000,000원')
  })
  it('ok:true 인데 message 가 없으면 지어내지 않고 사실만 말한다', () => {
    const v = mockResetVerdict({ ok: true })
    expect(v.reset).toBe(true)
    expect(v.text).toContain('되돌렸습니다')
  })
  it('ok:false 는 되돌린 것으로 읽지 않는다', () => {
    const v = mockResetVerdict({ ok: false, message: '실거래 인스턴스는 리셋할 수 없습니다.' })
    expect(v.reset).toBe(false)
    expect(v.text).toContain('실거래 인스턴스는 리셋할 수 없습니다.')
  })
  it('빈 응답·모르는 응답은 모른다고 말한다', () => {
    for (const res of [null, undefined, {}, { ok: 'yes' }]) {
      const v = mockResetVerdict(res as never)
      expect(v.reset).toBe(false)
      expect(v.text).toContain('알 수 없습니다')
    }
  })
})
