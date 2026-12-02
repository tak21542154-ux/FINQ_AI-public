import { describe, it, expect } from 'vitest'
import { licensePriceNotice, licensePriceFailText } from './licensePriceNotice'

describe('licensePriceNotice', () => {
  it('운영이 실제로 주는 응답을 등급 순서대로 옮긴다', () => {
    const n = licensePriceNotice({
      prices: { platinum: 8_000_000, diamond: 11_000_000, gold: 5_000_000 },
      note: '현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장',
    })
    expect(n?.rows.map((r) => r.grade)).toEqual(['gold', 'platinum', 'diamond'])
    expect(n?.rows.map((r) => r.label)).toEqual(['골드', '플래티넘', '다이아'])
    expect(n?.rows[0].amountText).toBe('5,000,000원')
    expect(n?.rows[2].amountText).toBe('11,000,000원')
    expect(n?.note).toBe('현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장')
  })

  it('서버가 안 주면 아무 말도 하지 않는다', () => {
    expect(licensePriceNotice(null)).toBeNull()
    expect(licensePriceNotice(undefined)).toBeNull()
    expect(licensePriceNotice({})).toBeNull()
    expect(licensePriceNotice({ prices: null })).toBeNull()
    expect(licensePriceNotice({ prices: {} })).toBeNull()
  })

  it('금액이 아닌 줄은 「0원」으로 적지 않고 버린다', () => {
    const n = licensePriceNotice({
      prices: { gold: 0, platinum: -1, diamond: 11_000_000, bogus: 'abc' },
    })
    expect(n?.rows.map((r) => r.grade)).toEqual(['diamond'])
  })

  it('버릴 줄만 남으면 표 자체를 그리지 않는다', () => {
    expect(licensePriceNotice({ prices: { gold: 0, platinum: null } })).toBeNull()
  })

  it('모르는 등급은 이름을 지어내지 않고 그대로 두고 금액 오름차순으로 뒤에 붙인다', () => {
    const n = licensePriceNotice({
      prices: { titanium: 2_000_000, gold: 5_000_000, bronze: 1_000_000 },
    })
    expect(n?.rows.map((r) => r.grade)).toEqual(['gold', 'bronze', 'titanium'])
    expect(n?.rows[1].label).toBe('bronze')
  })

  it('안내 문구는 서버가 쓴 그대로 옮기고, 없으면 빈 문자열이다', () => {
    expect(licensePriceNotice({ prices: { gold: 1 }, note: '  안내  ' })?.note).toBe('안내')
    expect(licensePriceNotice({ prices: { gold: 1 } })?.note).toBe('')
    expect(licensePriceNotice({ prices: { gold: 1 }, note: null })?.note).toBe('')
  })

  it('문자열로 온 금액도 값이면 읽는다(서버 직렬화 차이)', () => {
    expect(licensePriceNotice({ prices: { gold: '5000000' } })?.rows[0].amountText).toBe('5,000,000원')
  })

  it('배열은 요금표가 아니다', () => {
    expect(licensePriceNotice({ prices: [1, 2] as unknown as Record<string, unknown> })).toBeNull()
  })
})

describe('licensePriceFailText', () => {
  // ★옛 계약을 뒤집었다(조각 ⓜ-1ᵇ‴)★ 예전 이 테스트는 `toContain('/api/payment/prices')`
  // 로 **내부 API 경로가 고객 화면에 실리는 것**을 계약으로 못박고 있었다.
  it('내부 API 경로와 JSON 껍데기를 싣지 않고 서버가 준 사유만 남긴다', () => {
    const t = licensePriceFailText(
      new Error('/api/payment/prices → 500: {"detail":"요금표를 만들지 못했습니다"}'),
    )
    expect(t).toBe('라이선스 요금 정보를 불러오지 못했습니다 · 요금표를 만들지 못했습니다')
    expect(t).not.toContain('/api/payment/prices')
    expect(t).not.toContain('detail')
  })

  it('사유 없이 상태코드만 온 실패는 코드를 남긴다 — 문의할 때 유일한 단서다', () => {
    expect(licensePriceFailText(new Error('/api/payment/prices → 503: '))).toBe(
      '라이선스 요금 정보를 불러오지 못했습니다 · 사유를 알 수 없습니다 (503)',
    )
  })

  it('서버에 닿지도 못한 실패를 영어로 두지 않는다', () => {
    const t = licensePriceFailText(new TypeError('Failed to fetch'))
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).not.toContain('Failed to fetch')
  })

  it('금액을 대신 적지 않는다', () => {
    expect(licensePriceFailText(new Error('/api/payment/prices → 503: '))).not.toMatch(/원/)
  })

  it('사유가 비어도 빈칸을 남기지 않는다', () => {
    expect(licensePriceFailText(new Error(''))).toContain('사유를 알 수 없습니다')
    expect(licensePriceFailText(null)).toContain('사유를 알 수 없습니다')
  })
})
