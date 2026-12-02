/**
 * 「내 라이선스」가 **주문 한도**를 말하는지 잰다 (2026-10-01 · 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐).
 *
 * ★고객이 겪던 일★ 앞 조각(`7d52c115f`)이 고친 것은 **주문 거부 사유**라, 고객은
 * ⑴ 주문을 내고 ⑵ 막힌 뒤에야 자기 한도를 알았다. 이 화면의 「한도와 사용량」은
 * 인스턴스·AI·백테스트뿐이고 ★주문 금액 한도는 한 칸도 없었다★.
 *
 * ★§178★ 서버가 안 준 칸은 줄을 만들지 않는다 — 우리가 표를 들고 있지 않다.
 */
import { describe, it, expect } from 'vitest'
import {
  licenseOrderLimitRows,
  licenseUnknownGradeNote,
  type MyLicenseViewDto,
} from './myLicenseView'

const NOTE =
  '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
  ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.'

/** 서버(`account.py`)가 실제로 보내는 꼴. 이 시험이 지어낸 모양이 아니다. */
const withOrderLimits = (extra: Record<string, unknown> = {}): MyLicenseViewDto => ({
  ok: true,
  has_license: true,
  license_type: 'paid',
  limits: {
    max_instances: 1,
    order_limits: {
      per_stock: 500_000,
      daily: 1_000_000,
      max_stocks: 3,
      daily_loss: 100_000,
      unknown_grade: 'paid',
      unknown_grade_note: NOTE,
      ...extra,
    },
  },
})

describe('licenseOrderLimitRows', () => {
  it('네 줄을 순서대로 만든다 — 서버가 준 수 그대로', () => {
    const rows = licenseOrderLimitRows(withOrderLimits())
    expect(rows.map((r) => r.key)).toEqual(['per_stock', 'daily', 'max_stocks', 'daily_loss'])
    expect(rows[0].label).toBe('종목당 주문 한도')
    expect(rows[0].valueText).toBe('500,000원')
    expect(rows[1].valueText).toBe('1,000,000원')
    expect(rows[2].valueText).toBe('3종목')
    expect(rows[3].valueText).toBe('100,000원')
  })

  it('★낡은 백엔드는 이 칸이 없다 = 모름★ 줄을 하나도 만들지 않는다', () => {
    expect(licenseOrderLimitRows({ ok: true, limits: { max_instances: 1 } })).toEqual([])
    expect(licenseOrderLimitRows({ ok: true, limits: null })).toEqual([])
    expect(licenseOrderLimitRows(null)).toEqual([])
    expect(licenseOrderLimitRows(undefined)).toEqual([])
  })

  it('★반쪽을 0 으로 채우지 않는다★ 아는 칸만 줄이 된다', () => {
    const rows = licenseOrderLimitRows({
      ok: true,
      limits: { order_limits: { per_stock: 5_000_000, daily: null } },
    })
    expect(rows.map((r) => r.key)).toEqual(['per_stock'])
  })

  it('숫자가 아닌 값·음수는 모르는 것으로 둔다', () => {
    const rows = licenseOrderLimitRows({
      ok: true,
      limits: {
        order_limits: {
          per_stock: '500000' as unknown as number,
          daily: -1,
          max_stocks: Number.NaN,
          daily_loss: 100_000,
        },
      },
    })
    expect(rows.map((r) => r.key)).toEqual(['daily_loss'])
  })
})

describe('licenseUnknownGradeNote', () => {
  it('표에 없는 등급이면 서버가 준 문장을 그대로 싣는다', () => {
    expect(licenseUnknownGradeNote(withOrderLimits())).toBe(NOTE)
  })

  it('★새로 시끄러워진 회 0건★ 표에 있는 등급에는 아무 말도 없다', () => {
    const dto = withOrderLimits({ unknown_grade: null, unknown_grade_note: null })
    expect(licenseUnknownGradeNote(dto)).toBeNull()
  })

  it('빈 문자열·공백은 «말할 것이 없다»와 같다', () => {
    expect(licenseUnknownGradeNote(withOrderLimits({ unknown_grade_note: '' }))).toBeNull()
    expect(licenseUnknownGradeNote(withOrderLimits({ unknown_grade_note: '   ' }))).toBeNull()
  })

  it('칸 자체가 없거나 문자열이 아니면 지어내지 않는다', () => {
    expect(licenseUnknownGradeNote({ ok: true, limits: { max_instances: 1 } })).toBeNull()
    expect(
      licenseUnknownGradeNote(withOrderLimits({ unknown_grade_note: 42 as unknown as string })),
    ).toBeNull()
    expect(licenseUnknownGradeNote(null)).toBeNull()
  })

  it('★문장을 우리가 짓지 않는다★ 서버 문장이 없으면 대체 문구도 없다', () => {
    const dto = withOrderLimits({ unknown_grade: 'paid', unknown_grade_note: null })
    // `unknown_grade` 만 와도 우리가 문장을 만들어 붙이지 않는다(§178).
    expect(licenseUnknownGradeNote(dto)).toBeNull()
  })
})

describe('scopeNote — 한도가 실제로 어디에 걸리는지(조각 ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ, 2026-10-11)', () => {
  it('종목당·일일 한도는 「예약매매(전략)만」 꼬리말이다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits())
    const perStock = rows.find((r) => r.key === 'per_stock')!
    const daily = rows.find((r) => r.key === 'daily')!
    expect(perStock.scopeNote).toContain('예약매매(전략) 주문에만')
    expect(perStock.scopeNote).toContain('손으로 낸 주문에는 적용되지 않습니다')
    expect(daily.scopeNote).toBe(perStock.scopeNote)
  })

  it('동시보유종목·일일손실 한도는 「지금은 어떤 주문에도 안 걸린다」 꼬리말이다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits())
    const maxStocks = rows.find((r) => r.key === 'max_stocks')!
    const dailyLoss = rows.find((r) => r.key === 'daily_loss')!
    expect(maxStocks.scopeNote).toBe('지금은 어떤 주문에도 적용되지 않습니다.')
    expect(dailyLoss.scopeNote).toBe(maxStocks.scopeNote)
  })

  it('★「한도가 없습니다」라고 단정하지 않는다★ — 지금 그렇다는 사실만 말한다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits())
    for (const r of rows) {
      expect(r.scopeNote).not.toContain('한도가 없습니다')
      expect(r.scopeNote).not.toContain('무제한')
    }
  })
})
