import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SCHEDULED_SIZE_LABEL,
  scheduledSizeUnitLabel,
  scheduledSizeUnitSwitchPlan,
  type ScheduledSizeType,
} from './scheduledSizeUnitSwitch'
import {
  SCHEDULED_SWITCH_FIELD_LABEL,
  scheduledFormSizeChoices,
  scheduledFormSizeType,
  scheduledFormSizeValue,
} from './scheduledAssetSwitch'
import { scheduledQtyText, scheduledQtyUnit } from '../api/backend'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

describe('★고객이 겪던 실패 — 단위 버튼만 눌렀는데 프리필 숫자가 다른 것을 세기 시작했다★', () => {
  it('국내주식 프리필 「KRW 100000」 → ‹잔고 %› 면 숫자를 비운다 (종전엔 「잔고의 100,000%」였다)', () => {
    const p = scheduledSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '100000')
    expect(p.clearEntrySize).toBe(true)
    expect(p.notice).not.toBeNull()
  })

  it('★타자 0글자로도 난다★ — 폼을 열면 그 칸에 프리필이 들어 있다', () => {
    const prefilled = scheduledFormSizeValue('stock')
    expect(prefilled.trim()).not.toBe('')
    const p = scheduledSizeUnitSwitchPlan(scheduledFormSizeType('stock'), 'percent_balance', 'stock', prefilled)
    expect(p.clearEntrySize).toBe(true)
  })

  it('‹잔고 %› 20 → ‹KRW› 면 비운다 (종전엔 「20원」 → 수량 0 이었다)', () => {
    expect(scheduledSizeUnitSwitchPlan('percent_balance', 'krw', 'stock', '20').clearEntrySize).toBe(true)
  })

  it('★이 폼에만 있는 셋째 단위★ 「KRW 100000」 → ‹수량(주)› 도 비운다 (10만원 ≠ 10만주)', () => {
    const p = scheduledSizeUnitSwitchPlan('krw', 'shares', 'stock', '100000')
    expect(p.clearEntrySize).toBe(true)
    expect(p.notice ?? '').toContain('수량(주)')
  })

  it('‹수량(주)› 1 → ‹잔고 %› 도 비운다', () => {
    expect(scheduledSizeUnitSwitchPlan('shares', 'percent_balance', 'kr_futures', '1').clearEntrySize).toBe(true)
  })

  it('★버튼 줄의 세 단위는 어느 쌍을 눌러도 뜻이 바뀐다★ — 모든 자산군에서 센다', () => {
    for (const ac of ALL) {
      const choices = scheduledFormSizeChoices(ac)
      for (const from of choices) {
        for (const to of choices) {
          if (from === to) continue
          expect(scheduledSizeUnitSwitchPlan(from, to, ac, '100000').clearEntrySize).toBe(true)
        }
      }
    }
  })
})

describe('★왜 비었는지 말한다 — 그리고 이 폼의 말로 말한다★', () => {
  it('두 단위 글자와 비운 칸 이름이 다 적힌다', () => {
    const n = scheduledSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '100000').notice ?? ''
    expect(n).toContain('KRW')
    expect(n).toContain('잔고 %')
    expect(n).toContain(SCHEDULED_SWITCH_FIELD_LABEL.entrySize)
    expect(n).toContain('다시 입력해 주세요')
  })

  it('★「계좌를 바꿨습니다」라고 말하지 않는다★ — 고객이 움직인 것은 단위 버튼이다', () => {
    const n = scheduledSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '100000').notice ?? ''
    expect(n).toContain('단위를 바꿨습니다')
    expect(n).not.toContain('계좌를 바꿨습니다')
    expect(n).not.toContain('자산군')
  })

  it('★웹훅 폼의 칸 이름을 쓰지 않는다★ — 이 폼은 그 칸을 「사이즈」라고 부른다', () => {
    const n = scheduledSizeUnitSwitchPlan('krw', 'shares', 'stock', '100000').notice ?? ''
    expect(n).not.toContain('1회 투입')
  })

  it('해외주식 금액은 ↺ 줄에 ★USD($)★ 라고 적는다 (USDT 가 아니다)', () => {
    const n = scheduledSizeUnitSwitchPlan('usdt', 'percent_balance', 'us_stock', '500').notice ?? ''
    expect(n).toContain('USD($)')
    expect(n).not.toContain('USDT')
  })

  it('자산군을 모르는 회에는 종전 그대로 USDT 다 (§178 — 달러라고 단정하지 않는다)', () => {
    expect(scheduledSizeUnitLabel('usdt', null)).toBe('USDT')
    expect(scheduledSizeUnitLabel('usdt', undefined)).toBe('USDT')
  })
})

describe('★0줄 바뀜 — 아무 일도 안 했는데 말하지 않는다(§178)★', () => {
  it('같은 단위를 다시 누르면 아무것도 안 한다', () => {
    expect(scheduledSizeUnitSwitchPlan('krw', 'krw', 'stock', '100000')).toEqual({ clearEntrySize: false, notice: null })
  })

  it('칸이 비어 있으면 아무것도 안 한다 (공백만 적힌 회도)', () => {
    expect(scheduledSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '').clearEntrySize).toBe(false)
    expect(scheduledSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '   ').notice).toBeNull()
  })

  it('두 단위의 글자가 같으면 숫자의 뜻도 같다 — 비우지 않는다', () => {
    for (const ac of ALL) {
      const types: ScheduledSizeType[] = ['krw', 'usdt', 'shares', 'percent_balance']
      for (const a of types) {
        for (const b of types) {
          if (scheduledSizeUnitLabel(a, ac) !== scheduledSizeUnitLabel(b, ac)) continue
          expect(scheduledSizeUnitSwitchPlan(a, b, ac, '100').clearEntrySize).toBe(false)
        }
      }
    }
  })
})

describe('★단위 글자는 이 폼이 종전에 버튼에 찍던 그 말 그대로다★', () => {
  it('종전 패널 표와 한 글자도 다르지 않다', () => {
    expect(SCHEDULED_SIZE_LABEL).toEqual({
      krw: 'KRW', usdt: 'USDT', shares: '수량(주)', percent_balance: '잔고 %',
    })
    expect(scheduledSizeUnitLabel('usdt', 'us_stock')).toBe('USD($)')
  })

  it('★웹훅 폼 글자로 갈리지 않는다★ — 그쪽은 「원 (KRW)」·「주/계약」 이다', () => {
    expect(SCHEDULED_SIZE_LABEL.krw).not.toBe('원 (KRW)')
    expect(SCHEDULED_SIZE_LABEL.shares).not.toBe('주/계약')
  })

  it('기본 단위는 반드시 버튼 줄 안에 있고, 그 글자가 비어 있지 않다', () => {
    for (const ac of ALL) {
      expect(scheduledFormSizeChoices(ac)).toContain(scheduledFormSizeType(ac))
      for (const t of scheduledFormSizeChoices(ac)) {
        expect(scheduledSizeUnitLabel(t, ac).trim()).not.toBe('')
      }
    }
  })
})

describe('★「주」 는 주식만의 말이다 — 단위 버튼이 1계약을 1주라고 적었다★ (조각 ᵈʳᵛ-ˢᶜʰˢʰʳᵘⁿ)', () => {
  it('★이 조각의 본체★ 국내 선물·옵션의 ‹수량› 버튼은 「수량(계약)」 이다 (종전엔 「수량(주)」였다)', () => {
    expect(scheduledSizeUnitLabel('shares', 'kr_futures')).toBe('수량(계약)')
    expect(scheduledSizeUnitLabel('shares', 'kr_options')).toBe('수량(계약)')
  })

  it('★그 계좌에서 `shares` 는 **기본값**이고 칸에 `1` 이 미리 차 있다★ — 그래서 타자 0글자로 읽힌다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as AssetClass[]) {
      expect(scheduledFormSizeType(ac)).toBe('shares')
      expect(scheduledFormSizeValue(ac)).toBe('1')
      expect(scheduledSizeUnitLabel(scheduledFormSizeType(ac), ac)).toBe('수량(계약)')
    }
  })

  it('코인 계좌는 BTC 를 「주」로 세지 않는다 — 「수량(개)」 다', () => {
    expect(scheduledSizeUnitLabel('shares', 'crypto')).toBe('수량(개)')
    expect(scheduledSizeUnitLabel('shares', 'spot')).toBe('수량(개)')
    expect(scheduledSizeUnitLabel('shares', 'futures')).toBe('수량(개)')
  })

  it('★참인 글자는 0건 바뀌지 않는다★ 주식 계좌는 종전 그대로 「수량(주)」 다', () => {
    expect(scheduledSizeUnitLabel('shares', 'stock')).toBe('수량(주)')
    expect(scheduledSizeUnitLabel('shares', 'us_stock')).toBe('수량(주)')
  })

  it('★자산군을 못 읽은 회는 종전 글자 그대로다(§178)★', () => {
    expect(scheduledSizeUnitLabel('shares', null)).toBe('수량(주)')
    expect(scheduledSizeUnitLabel('shares', undefined)).toBe('수량(주)')
    expect(scheduledSizeUnitLabel('shares', '   ')).toBe('수량(주)')
  })

  it('★표가 두 벌이 아니다★ — 괄호 속 글자는 체결·보유 줄이 쓰는 그 한 벌이 정한다', () => {
    for (const ac of ALL) {
      const unit = scheduledQtyUnit(ac)
      expect(scheduledSizeUnitLabel('shares', ac)).toBe(`수량(${unit})`)
      // 같은 전략의 체결·보유 줄이 1 을 적을 때 쓰는 그 글자와 같은가.
      expect(scheduledQtyText(1, ac).endsWith(unit)).toBe(true)
    }
  })

  it('★이제 「수량 → 잔고 %」 ↺ 줄도 켜진 버튼과 같은 말을 한다★', () => {
    const p = scheduledSizeUnitSwitchPlan('shares', 'percent_balance', 'kr_futures', '1')
    expect(p.clearEntrySize).toBe(true)
    expect(p.notice ?? '').toContain('수량(계약)')
    expect(p.notice ?? '').not.toContain('수량(주)')
  })
})

describe('★패널 배선 — 이 판정을 실제로 부른다★', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('단위 버튼이 `changeSizeType` 을 부른다 (종전 `setSizeType(t)` 한 줄이 아니다)', () => {
    expect(src).toContain('onClick={() => changeSizeType(t)}')
    expect(src).not.toContain('onClick={() => setSizeType(t)}')
  })

  it('`changeSizeType` 이 판정을 부르고 비우고 말한다', () => {
    expect(src).toContain('scheduledSizeUnitSwitchPlan(sizeType, next, ac, entrySize)')
    expect(src).toContain('if (plan.clearEntrySize) setEntrySize(\'\')')
    expect(src).toContain('if (plan.notice) setSwitchNotice(plan.notice)')
  })

  it('★단위 글자 표가 두 벌이 아니다★ — 패널은 한 벌을 부른다', () => {
    expect(src).not.toContain('SIZE_TYPE_LABEL')
    expect(src).toContain('scheduledSizeUnitLabel(sizeType, ac)')
    expect(src).toContain('scheduledSizeUnitLabel(t, ac)')
  })

  it('★서버로 가는 칸은 0줄 바뀜★ — 단위·값은 여전히 그 상태 그대로 실린다', () => {
    expect(src).toContain('entry_size_type: sizeType')
    expect(src).toContain('entry_size_value: Number(entrySize)')
  })
})
