import { describe, it, expect } from 'vitest'
import { accountDeleteNotice, SUPPORT_PHONE } from './accountDeleteNotice'

describe('accountDeleteNotice', () => {
  it('deleted 가 true 가 아니면 성공이 아니다 → null', () => {
    expect(accountDeleteNotice({ deleted: false })).toBeNull()
    expect(accountDeleteNotice({})).toBeNull()
    expect(accountDeleteNotice(null)).toBeNull()
    expect(accountDeleteNotice(undefined)).toBeNull()
    // 문자열 'true' 를 참으로 읽지 않는다
    expect(accountDeleteNotice({ deleted: 'true' })).toBeNull()
  })

  it('매매 엔진을 끊었으면 성공 — 흘려보내도 된다', () => {
    const n = accountDeleteNotice({ deleted: true, trading_halted: true })!
    expect(n.level).toBe('success')
    expect(n.mustAcknowledge).toBe(false)
    expect(n.message).toContain('매매 엔진도 모두 중단')
  })

  it('못 끊었으면 경고 — 고객이 읽고 누를 때까지 남긴다', () => {
    const n = accountDeleteNotice({ deleted: true, trading_halted: false })!
    expect(n.level).toBe('danger')
    expect(n.mustAcknowledge).toBe(true)
    expect(n.message).toContain('고객센터')
    expect(n.message).toContain('미체결 주문')
  })

  it('서버가 준 사유가 있으면 그 문장을 그대로 쓴다', () => {
    const warning = '계정은 삭제됐지만 매매 엔진 2건을 끊지 못했습니다. 고객센터로 알려주세요.'
    const n = accountDeleteNotice({ deleted: true, trading_halted: false, warning })!
    expect(n.message).toBe(warning)
  })

  it('서버 사유가 빈 문자열/공백/비문자열이면 기본 문구로 대체한다', () => {
    for (const warning of ['', '   ', 123 as unknown as string, null as unknown as string]) {
      const n = accountDeleteNotice({ deleted: true, trading_halted: false, warning })!
      expect(n.message).toContain('매매 엔진을 끊지 못했습니다')
    }
  })

  it('★필드가 없으면 모른다★ 중단됐다고 말하지 않는다 (구버전 백엔드)', () => {
    const n = accountDeleteNotice({ deleted: true })!
    expect(n.level).toBe('success')
    expect(n.mustAcknowledge).toBe(false)
    expect(n.message).not.toContain('중단')
  })

  it('trading_halted 가 boolean 이 아니면 모름으로 다룬다 — 거짓 경보를 울리지 않는다', () => {
    for (const v of [null, undefined, 0, 'false']) {
      const n = accountDeleteNotice({ deleted: true, trading_halted: v })!
      expect(n.level).toBe('success')
      expect(n.message).not.toContain('중단')
    }
  })
  it('★할 일이 있을 때만 연락처를 준다★ 로그인 없이 닿는 채널이어야 한다', () => {
    // 못 끊었다 = 고객이 지금 전화해야 한다. 문구가 「고객센터로」라고 말하므로
    // 그 길이 같은 화면에 있어야 한다(탈퇴 뒤엔 앱 안 문의 게시판을 못 쓴다).
    const bad = accountDeleteNotice({ deleted: true, trading_halted: false })!
    expect(bad.contact?.phone).toBe(SUPPORT_PHONE)
    expect(bad.contact?.telHref).toBe(`tel:${SUPPORT_PHONE}`)
    expect(bad.contact?.label).toContain(SUPPORT_PHONE)
    expect(bad.contact?.note).toContain('로그인')

    // 반대로 할 일이 없는 탈퇴를 사고처럼 보이게 하지 않는다.
    expect(accountDeleteNotice({ deleted: true, trading_halted: true })!.contact).toBeNull()
    // 모름(구버전 백엔드)도 마찬가지 — 없는 사고를 만들지 않는다.
    expect(accountDeleteNotice({ deleted: true })!.contact).toBeNull()
  })
})
