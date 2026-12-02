// 조각 `ᵈʳᵛ-ʰˢᶜᵗ¹ᑫᵗʸ` — PC 전략 등록폼이 ⟪절반매도가 영영 0계약인 투입금⟫ 을 말하는가.
// 폰 짝(`alpha-mobile/src/lib/halfSellQtyFloor.test.ts` · `f79722bd0`)과 같은 꼴로 센다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { formHalfSellQtyFloorNotes, FORM_HALF_SELL_MIN_HOLD_QTY } from './formHalfSellQtyFloor'

/** 국내 선물 계좌로 폼을 열었을 때의 기본값 — `strategyFormSizeValue('kr_futures')` = '1'. */
const BASE = {
  holdQty: '50',
  holdLineMode: '목표가보유선',
  takeProfitPctSent: 2,
  sizeType: 'shares',
  sizeValue: '1',
  assetClass: 'kr_futures',
} as const

describe('말해야 하는 한 가지', () => {
  it('국내 선물 1계약 + 절반익절 — 한 줄이 선다', () => {
    const notes = formHalfSellQtyFloorNotes({ ...BASE })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('1계약')
    expect(notes[0]).toContain('절반매도는 한 번도 나가지 않습니다')
    expect(notes[0]).toContain('0계약으로')
    expect(notes[0]).toContain('2계약 이상')
  })

  it('국내 옵션도 같다 — `shares` 를 받는 자산군 둘 다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, assetClass: 'kr_options' })).toHaveLength(1)
  })

  it('1.9 계약도 같다 — 엔진이 `int()` 로 1 로 내린다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, sizeValue: '1.9' })).toHaveLength(1)
  })

  it('보유수량 25%·75% 에서도 선다 — 절반익절이 실리는 세 값 전부', () => {
    for (const holdQty of ['25', '50', '75']) {
      expect(formHalfSellQtyFloorNotes({ ...BASE, holdQty })).toHaveLength(1)
    }
  })

  it('★막지 않는다★ 「거절」·「등록되지 않습니다」 를 적지 않는다', () => {
    const note = formHalfSellQtyFloorNotes({ ...BASE })[0]
    expect(note).not.toContain('거절')
    expect(note).not.toContain('등록되지 않습니다')
    // 익절·손절이 멈춘다고 적으면 거짓이다(`_half_sell_qty_zero` 가 통과시킨다).
    expect(note).toContain('익절·손절은 계속 감시')
  })
})

describe('침묵해야 하는 회 — 어제와 0픽셀이다', () => {
  it('2계약 이상이면 침묵', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, sizeValue: '2' })).toEqual([])
    expect(formHalfSellQtyFloorNotes({ ...BASE, sizeValue: 2 })).toEqual([])
  })

  it('보유수량 100%(저장소 기본값) — 절반익절이 안 실린다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, holdQty: '100' })).toEqual([])
  })

  it('자동보유선 — 백엔드가 절반매도를 대신한다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, holdLineMode: '자동보유선' })).toEqual([])
  })

  it('목표선이 비었거나 서버 범위 밖 — `half_sell_pct` 가 null 로 실린다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, takeProfitPctSent: NaN })).toEqual([])
    expect(formHalfSellQtyFloorNotes({ ...BASE, takeProfitPctSent: 0 })).toEqual([])
    expect(formHalfSellQtyFloorNotes({ ...BASE, takeProfitPctSent: 101 })).toEqual([])
  })

  it('차수 물타기·분할매수가 돌면 보유가 늘 수 있다 — 「영영」 을 적을 수 없다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, dcaAdds: true })).toEqual([])
    expect(formHalfSellQtyFloorNotes({ ...BASE, splitAdds: true })).toEqual([])
  })

  it('금액 단위(krw·usdt)는 체결가에 달려 있어 등록 자리에서 셀 수 없다', () => {
    expect(formHalfSellQtyFloorNotes({ ...BASE, sizeType: 'krw', assetClass: 'stock' })).toEqual([])
    expect(formHalfSellQtyFloorNotes({ ...BASE, sizeType: 'usdt', assetClass: 'us_stock' })).toEqual([])
  })

  it('앞문(`scheduledEntrySizeError`)이 막는 값에는 두 말을 겹치지 않는다', () => {
    for (const sizeValue of ['', '  ', 'abc', '0', '0.5', '-3', null, undefined]) {
      expect(formHalfSellQtyFloorNotes({ ...BASE, sizeValue })).toEqual([])
    }
  })
})

describe('§178 — 이 문장이 기대는 사실을 소스로 다시 센다', () => {
  const desktopRoot = join(__dirname, '..', '..')
  const repoRoot = join(desktopRoot, '..')
  const engine = () =>
    readFileSync(join(repoRoot, 'alpha-backend', 'app', 'engine', 'scheduled_strategy_engine.py'), 'utf-8')

  it('절반매도는 보유의 절반을 정수로 내려 판다 — 1계약이면 0 이다', () => {
    expect(engine()).toContain('sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2')
    expect(FORM_HALF_SELL_MIN_HOLD_QTY).toBe(2)
  })

  it('국내 파생은 `_STOCK_LIKE` 라 진입 수량도 정수로 내려간다', () => {
    expect(engine()).toContain('_STOCK_LIKE = ("stock", "us_stock", "kr_futures", "kr_options")')
  })

  it('‹수량› 단위의 주문 수량은 칸의 값 그대로다', () => {
    expect(engine()).toContain('elif st == "shares":')
  })

  it('이 폼이 국내 파생에 `shares` 를 주고 그 칸을 `1` 로 미리 채운다', () => {
    const src = readFileSync(join(desktopRoot, 'src', 'lib', 'marketplaceSizePrefill.ts'), 'utf-8')
    expect(src).toContain("if (ac === 'kr_futures' || ac === 'kr_options') return 'shares'")
    expect(src).toContain("case 'shares': return '1'")
  })

  it('말하는 자리가 0곳이 아니다 — 폼이 이 한 벌을 부른다', () => {
    const src = readFileSync(join(desktopRoot, 'src', 'components', 'trading', 'StrategyForm.tsx'), 'utf-8')
    expect(src).toContain('formHalfSellQtyFloorNotes(')
    expect(src).toContain('...holdQtyFloorNotes')
  })
})
