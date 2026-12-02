import { describe, it, expect } from 'vitest'
import {
  licensePurchaseGuide,
  PURCHASE_CONSULT_URL,
  PURCHASE_HEADLINE,
  SUPPORT_PHONE,
  SUPPORT_BOARD_NAME,
} from './licensePurchaseGuide'

describe('licensePurchaseGuide — 「그래서 어디서 사나」 (조각 ㉡-3ᵃ⁵)', () => {
  it('앱에서 결제를 받지 않는다는 사실은 서버 문장이 없어도 말한다', () => {
    const g = licensePurchaseGuide(null)
    expect(g.headline).toBe(PURCHASE_HEADLINE)
    expect(g.headline).toContain('결제가 이루어지지 않습니다')
  })

  it('★홈페이지 루트가 아니라 요금 상담 페이지를 연다★ 루트에는 요금·결제가 없다', () => {
    const g = licensePurchaseGuide(null)
    expect(g.cta.url).toBe(PURCHASE_CONSULT_URL)
    expect(g.cta.url).toContain('/consult.php')
    expect(g.cta.url).toContain('cat=pricing')
    // 폰이 열던 루트(`https://한국ai투자센터.com/`)를 그대로 베끼지 않는다.
    expect(g.cta.url).not.toMatch(/\.com\/?$/)
  })

  it('★PC 에 실재하는 이름으로 적는다★ 폰의 「설정 › 고객 지원」은 PC 에 없다', () => {
    const body = licensePurchaseGuide(null).lines.join('\n')
    expect(body).toContain(SUPPORT_BOARD_NAME)
    expect(body).not.toContain('설정 › 고객 지원')
  })

  it('서버가 준 결제 방식 문장은 그대로 옮긴다', () => {
    const g = licensePurchaseGuide('현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장')
    expect(g.lines[0]).toBe('현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장')
  })

  it('★결제 방식을 대신 지어내지 않는다★ 서버가 안 주면 그 줄이 아예 없다', () => {
    const g = licensePurchaseGuide('   ')
    expect(g.lines.some((l) => l.includes('계좌이체') || l.includes('수기'))).toBe(false)
    // 그래도 어디에 물어야 하는지는 남는다 — 그건 우리가 아는 사실이다.
    expect(g.lines).toHaveLength(1)
  })

  it('고객센터 번호는 상태바와 같은 번호 한 벌이다', () => {
    expect(SUPPORT_PHONE).toBe('010-4694-5203')
    expect(licensePurchaseGuide(null).phoneText).toBe('고객센터 010-4694-5203')
  })
})
