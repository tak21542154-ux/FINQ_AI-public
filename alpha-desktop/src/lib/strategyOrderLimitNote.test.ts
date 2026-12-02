/**
 * ★전략 등록 폼의 «종목당 주문 한도» 한 줄 — 순수 판정 + 배선★
 *
 * 배선 시험이 함께 있는 이유: 이 줄의 값은 ⟪폼이 그 함수를 실제로 부르고 그린다⟫
 * 는 사실에 전부 걸려 있다. 판정만 초록이고 화면이 안 그리면 고객에게는 0픽셀이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strategyOrderLimitNote, ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote'

const TRIAL = 500_000

const base = {
  tierAmounts: [1_000_000],
  amountKnown: true,
  sizeType: 'krw' as const,
  perStockLimit: TRIAL,
  isMock: false,
}

describe('strategyOrderLimitNote — 넘을 때만 말한다', () => {
  it('한 회차뿐이고 그것이 한도를 넘으면 «모두» 로 적는다', () => {
    const note = strategyOrderLimitNote(base)
    expect(note).toContain('1차 투입 금액 1,000,000원')
    expect(note).toContain('종목당 주문 한도(500,000원)')
    expect(note).toContain('1개 회차가 모두')
    expect(note).toContain(ORDER_LIMIT_BLOCK_REASON)
  })

  it('한도 안이면 0픽셀 — 「안전하다」로 바꿔 적지 않는다', () => {
    expect(strategyOrderLimitNote({ ...base, tierAmounts: [500_000] })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, tierAmounts: [499_999, 100] })).toBeNull()
  })

  it('딱 한도와 같은 금액은 넘은 것이 아니다 — 엔진과 같은 부등호(>)다', () => {
    expect(strategyOrderLimitNote({ ...base, tierAmounts: [TRIAL] })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, tierAmounts: [TRIAL + 1] })).not.toBeNull()
  })

  it('일부 회차만 넘으면 ⟪처음 걸리는 회차⟫ 와 개수를 적는다', () => {
    const note = strategyOrderLimitNote({
      ...base, tierAmounts: [300_000, 600_000, 1_200_000],
    })
    expect(note).toContain('2차 투입 금액 600,000원')
    expect(note).toContain('3개 회차 중 2개가')
    expect(note).not.toContain('모두')
  })

  it('배수가 1 미만이어도 ⟪처음 걸리는 회차⟫ 를 그대로 짚는다(「~부터」라 하지 않는다)', () => {
    const note = strategyOrderLimitNote({
      ...base, tierAmounts: [1_200_000, 600_000, 300_000],
    })
    expect(note).toContain('1차 투입 금액 1,200,000원')
    expect(note).toContain('3개 회차 중 2개가')
    expect(note).not.toContain('부터')
  })
})

describe('strategyOrderLimitNote — 모르면 침묵한다(§178)', () => {
  it('한도 칸이 없는 낡은 백엔드는 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, perStockLimit: null })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, perStockLimit: undefined })).toBeNull()
  })

  it('한도가 수로 읽히지 않거나 0 이하면 0픽셀 — 「무제한」도 「0원」도 아니다', () => {
    expect(strategyOrderLimitNote({ ...base, perStockLimit: 0 })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, perStockLimit: -1 })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, perStockLimit: Number.NaN })).toBeNull()
    expect(strategyOrderLimitNote({
      ...base, perStockLimit: '500000' as unknown as number,
    })).toBeNull()
  })

  it('모의계좌는 0픽셀 — 엔진이 면제한다(`is_mock`)', () => {
    expect(strategyOrderLimitNote({ ...base, isMock: true })).toBeNull()
  })

  it('모의인지 아닌지를 모르면 0픽셀 — 계좌 목록이 아직 없는 회', () => {
    expect(strategyOrderLimitNote({ ...base, isMock: null })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, isMock: undefined })).toBeNull()
  })

  it('금액을 모르는 회(계약 수 입력)는 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, amountKnown: false })).toBeNull()
  })

  it('원이 아닌 계좌는 0픽셀 — 환율을 지어내지 않는다', () => {
    expect(strategyOrderLimitNote({ ...base, sizeType: 'usdt' })).toBeNull()
    expect(strategyOrderLimitNote({ ...base, sizeType: 'shares' })).toBeNull()
  })

  it('회차가 0개면 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, tierAmounts: [] })).toBeNull()
  })

  it('금액이 수로 안 읽히는 회차는 셈에서 빠진다(0 으로 넘겨짚지 않는다)', () => {
    expect(strategyOrderLimitNote({
      ...base, tierAmounts: [Number.NaN, 0, -5],
    })).toBeNull()
  })
})

describe('strategyOrderLimitNote — 새 어휘를 짓지 않는다', () => {
  const src = readFileSync(join(__dirname, 'strategyOrderLimitNote.ts'), 'utf-8')

  it('차단 사유는 엔진·검증기가 쓰는 그 낱말 그대로다', () => {
    expect(ORDER_LIMIT_BLOCK_REASON).toBe('종목당 주문 한도 초과')
  })

  it('한도 숫자를 파일 안에 적어 두지 않는다 — 서버가 준 값만 쓴다', () => {
    expect(src).not.toContain('500_000')
    expect(src).not.toContain('500,000')
  })

  it('등급을 올리라고 말하지 않는다(사람이 정할 몫)', () => {
    const note = strategyOrderLimitNote(base) ?? ''
    for (const word of ['상향', '업그레이드', '즉시 올']) expect(note).not.toContain(word)
  })
})

describe('배선 — 등록 폼이 그 줄을 실제로 그린다', () => {
  const form = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'StrategyForm.tsx'), 'utf-8',
  )

  it('폼이 이 한 벌을 불러온다', () => {
    expect(form).toContain(`strategyOrderLimitNote }${' '}from '..${'/'}..${'/'}lib${'/'}strategyOrderLimitNote'`)
  })

  it('한도를 서버에서 읽는다 — 폼이 숫자를 들고 있지 않다', () => {
    expect(form).toContain('fetchMyLicense()')
    expect(form).toContain('limits?.order_limits?.per_stock')
  })

  it('회차별 금액으로 견준다 — 합계(totalAmount)로 견주지 않는다', () => {
    expect(form).toContain('tierAmounts: preview.rows.map((r) => r.amount)')
    expect(form).toContain('amountKnown: preview.amountKnown')
  })

  it('모의 여부를 활성 계좌에서 넘기고, 계좌가 없으면 null 로 넘긴다', () => {
    expect(form).toContain('isMock: activeInst ? activeInst.isMock : null')
  })

  it('그 줄을 JSX 로 그린다', () => {
    expect(form).toContain('{orderLimitNote && (')
  })

  it('★접히는 자리에 두지 않는다★ 1회 투입금 칸 아래 · 상세설정 블록 밖이다', () => {
    const at = form.indexOf('{orderLimitNote && (')
    const detailAt = form.indexOf('{detailOpen && (')
    expect(at).toBeGreaterThan(0)
    expect(detailAt).toBeGreaterThan(0)
    expect(at).toBeLessThan(detailAt)
  })

  it('등록을 막지 않는다 — 제출 게이트에 이 판정이 0건이다', () => {
    const gateAt = form.indexOf('strategySubmitGate(')
    expect(gateAt).toBeGreaterThan(0)
    expect(form.slice(gateAt, gateAt + 600)).not.toContain('orderLimitNote')
  })
})
