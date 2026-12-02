/**
 * ★전략 등록 폼의 «일일 매수 한도» 한 줄 — 순수 판정 + 배선 (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`)★
 *
 * 왜 이 줄이 따로 필요한가: 분할매수는 차수마다 **따로** 주문을 내므로, 차수별
 * 금액이 ⟪종목당 한도를 한 번도 안 넘으면서⟫ 같은 날 누계로는 ⟪일일 한도를 넘는⟫
 * 회가 있다(체험판: 종목당 50만 · 일일 100만). 그 회에 종전 한 줄은 0픽셀이었다.
 *
 * 배선 시험이 함께 있는 이유: 이 줄의 값은 ⟪폼이 그 함수를 실제로 부르고 그린다⟫
 * 는 사실에 전부 걸려 있다. 판정만 초록이고 화면이 안 그리면 고객에게는 0픽셀이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  strategyDailyOrderLimitNote,
  DAILY_ORDER_LIMIT_BLOCK_REASON,
} from './strategyOrderLimitNote'

const PER_STOCK = 500_000   // 체험판 종목당
const DAILY = 1_000_000     // 체험판 일일

/** 40만원 × 3차수 — 차수별로는 종목당(50만)을 한 번도 안 넘는다. */
const base = {
  tierAmounts: [400_000, 400_000, 400_000],
  amountKnown: true,
  sizeType: 'krw' as const,
  perStockLimit: PER_STOCK,
  dailyLimit: DAILY,
  isMock: false,
}

describe('strategyDailyOrderLimitNote — 누계가 넘을 때만 말한다', () => {
  it('★종목당은 한 번도 안 넘는데 누계가 넘는 회를 잡는다★ (종전 0픽셀)', () => {
    const note = strategyDailyOrderLimitNote(base)
    expect(note).toContain('3차(400,000원)')
    expect(note).toContain('누계가 1,200,000원')
    expect(note).toContain('일일 매수 한도(1,000,000원)')
    expect(note).toContain(DAILY_ORDER_LIMIT_BLOCK_REASON)
  })

  it('★단정하지 않는다★ 「오늘 쓴 금액」을 못 받은 회는 바닥(0원)을 밝혀 적는다', () => {
    expect(strategyDailyOrderLimitNote(base)).toContain('오늘 다른 주문이 0원이어도')
  })

  it('★「영영 못 산다」로 읽히지 않게 한다★ 한도가 날마다 다시 선다는 사실을 같은 줄에 적는다', () => {
    expect(strategyDailyOrderLimitNote(base)).toContain('날마다 다시 셉니다')
  })

  it('한도 안이면 0픽셀 — 「안전하다」로 바꿔 적지 않는다', () => {
    expect(strategyDailyOrderLimitNote({
      ...base, tierAmounts: [400_000, 400_000],
    })).toBeNull()
  })

  it('딱 한도면 0픽셀 — 엔진은 `>` 로 막는다(같은 식이다)', () => {
    expect(strategyDailyOrderLimitNote({
      ...base, tierAmounts: [500_000, 500_000],
    })).toBeNull()
  })

  it('1차 하나가 이미 일일 한도를 넘으면 1차를 가리킨다', () => {
    const note = strategyDailyOrderLimitNote({
      ...base, tierAmounts: [400_000], dailyLimit: 300_000,
    })
    expect(note).toContain('1차(400,000원)')
    expect(note).toContain('누계가 400,000원')
  })

  it('★종목당에 막히는 차수는 누계에 쌓지 않는다★ 보내지지 않은 돈은 한도를 못 쓴다', () => {
    // 1차 900,000(>종목당 500,000 → 엔진이 먼저 막는다) · 2·3차 400,000.
    // 누계는 800,000 뿐이라 일일(1,000,000)을 넘지 않는다 → 0픽셀.
    expect(strategyDailyOrderLimitNote({
      ...base, tierAmounts: [900_000, 400_000, 400_000],
    })).toBeNull()
  })

  it('종목당에 막히는 차수를 뺀 나머지만으로 넘으면 그 차수를 가리킨다', () => {
    const note = strategyDailyOrderLimitNote({
      ...base, tierAmounts: [900_000, 400_000, 400_000, 400_000],
    })
    expect(note).toContain('4차(400,000원)')
    expect(note).toContain('누계가 1,200,000원')
  })
})

describe('strategyDailyOrderLimitNote — 모르면 침묵한다(§178)', () => {
  it('일일 한도 칸이 없으면 0픽셀 — 낡은 백엔드다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: null })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: undefined })).toBeNull()
  })

  it('종목당 한도를 모르면 0픽셀 — 어느 차수가 전송되는지를 모른다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, perStockLimit: null })).toBeNull()
  })

  it('한도가 0 이하거나 수가 아니면 0픽셀', () => {
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: 0 })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, dailyLimit: -1 })).toBeNull()
    expect(strategyDailyOrderLimitNote({
      ...base, dailyLimit: Number.NaN,
    })).toBeNull()
  })

  it('금액을 모르는 회(국내 선물·옵션의 계약 수)는 0픽셀', () => {
    expect(strategyDailyOrderLimitNote({ ...base, amountKnown: false })).toBeNull()
  })

  it('원이 아니면 0픽셀 — 환율을 지어내지 않는다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, sizeType: 'usdt' })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, sizeType: 'shares' })).toBeNull()
  })

  it('모의계좌는 0픽셀 — 엔진이 면제한다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, isMock: true })).toBeNull()
  })

  it('모의인지 모르면 0픽셀 — 계좌 목록이 아직 없는 회다', () => {
    expect(strategyDailyOrderLimitNote({ ...base, isMock: null })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, isMock: undefined })).toBeNull()
  })

  it('차수가 0개면 0픽셀', () => {
    expect(strategyDailyOrderLimitNote({ ...base, tierAmounts: [] })).toBeNull()
  })

  it('★한도 숫자를 앱에 적어 두지 않았다★ 한 벌에 500000·1000000 이 0건이다', () => {
    const src = readFileSync(join(__dirname, 'strategyOrderLimitNote.ts'), 'utf-8')
    expect(src).not.toContain('500_000')
    expect(src).not.toContain('1_000_000')
  })

  it('★「올려·상향」은 0글자다★ 등급 상향은 사람이 정할 몫이다', () => {
    const note = strategyDailyOrderLimitNote(base) ?? ''
    expect(note).not.toContain('상향')
    expect(note).not.toContain('업그레이드')
  })
})

describe('배선 — 폼이 이 줄을 실제로 부르고 그린다', () => {
  const form = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'StrategyForm.tsx'), 'utf-8',
  )

  it('폼이 이 한 벌을 불러온다', () => {
    expect(form).toContain('strategyDailyOrderLimitNote')
  })

  it('일일 한도를 서버에서 읽는다 — 폼이 숫자를 들고 있지 않다', () => {
    expect(form).toContain('limits?.order_limits?.daily')
    expect(form).not.toContain('dailyLimit: 1000000')
  })

  it('두 줄이 ★같은 입력★ 을 본다 — 갈라지면 한 화면이 서로 다른 말을 한다', () => {
    expect(form).toContain('strategyOrderLimitNote(limitNoteInput)')
    expect(form).toContain('strategyDailyOrderLimitNote(limitNoteInput)')
  })

  it('그 줄을 JSX 로 그린다', () => {
    expect(form).toContain('{dailyLimitNote && (')
  })

  it('★접히는 자리에 두지 않는다★ 종목당 줄 바로 아래 · 상세설정 블록 밖이다', () => {
    const perStockAt = form.indexOf('{orderLimitNote && (')
    const at = form.indexOf('{dailyLimitNote && (')
    const detailAt = form.indexOf('{detailOpen && (')
    expect(perStockAt).toBeGreaterThan(0)
    expect(at).toBeGreaterThan(perStockAt)
    expect(detailAt).toBeGreaterThan(0)
    expect(at).toBeLessThan(detailAt)
  })

  it('등록을 막지 않는다 — 제출 게이트에 이 판정이 0건이다', () => {
    const gateAt = form.indexOf('strategySubmitGate(')
    expect(gateAt).toBeGreaterThan(0)
    expect(form.slice(gateAt, gateAt + 600)).not.toContain('dailyLimitNote')
  })

  it('저장되는 값이 0글자 바뀌지 않는다 — 등록 바디에 이 낱말이 0건이다', () => {
    expect(form).not.toContain('daily_limit:')
    expect(form).not.toContain('dailyLimitNote,')
  })
})
