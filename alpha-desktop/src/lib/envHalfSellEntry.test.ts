import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envHalfSellApplies, envHoldQtyPct, envSentHalfSellPct } from './envHalfSellEntry'
import { FORM_SERVER_RANGES } from './scheduledEntry'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ` — 환경설정 「목표선 › 보유수량」(절반익절)을 전략 폼만 싣고
   나머지 세 경로는 ⟪한 번도⟫ 안 보냈다(백엔드 기본값 `None` = 목표가에 전량 청산).
   이 파일은 ⑴ 우리가 돌려주는 값이 전략 폼이 싣는 값과 ★같은지★ ·
   ⑵ 고치지 않은 고객에게 ★0바이트★ 인지 · ⑶ 세 경로가 실제로 그 한 벌을 부르는지를 센다. */

/** 소스를 읽어 배선을 센다 — 워킹트리 줄끝(CRLF)과 무관해야 한다(`core.autocrlf=true`). */
const src = (rel: string) =>
  readFileSync(resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n')

/** 전략 폼이 싣는 식 그대로(`StrategyForm.tsx:641`·`:978`). */
const asFormSends = (holdQty: unknown, target: unknown): number | null => {
  const holdQtyNum = Number(holdQty) || 100
  const halfSellPct = holdQtyNum < 100 ? Number(target) : null
  return halfSellPct != null && halfSellPct >= 0.1 ? halfSellPct : null
}

describe('envHoldQtyPct — 못 읽은 칸은 전량(100)이다', () => {
  it('환경설정 select 의 네 갈래를 그대로 읽는다', () => {
    expect(envHoldQtyPct({ holdQty: '100' })).toBe(100)
    expect(envHoldQtyPct({ holdQty: '75' })).toBe(75)
    expect(envHoldQtyPct({ holdQty: '50' })).toBe(50)
    expect(envHoldQtyPct({ holdQty: '25' })).toBe(25)
  })

  it('빈칸·숫자아님·없음·0 은 100 이다 — 전략 폼의 `Number(v) || 100` 과 같은 식', () => {
    for (const v of ['', '   ', 'abc', null, undefined, 0, '0', NaN]) {
      expect(envHoldQtyPct({ holdQty: v as string })).toBe(100)
    }
  })
})

describe('envHalfSellApplies', () => {
  it('100% 는 절반익절이 아니다 — 저장소 기본값이다', () => {
    expect(envHalfSellApplies({ holdQty: '100' })).toBe(false)
    expect(envHalfSellApplies({})).toBe(false)
  })

  it('100 미만은 절반익절이다', () => {
    expect(envHalfSellApplies({ holdQty: '75' })).toBe(true)
    expect(envHalfSellApplies({ holdQty: '50' })).toBe(true)
    expect(envHalfSellApplies({ holdQty: '25' })).toBe(true)
  })

  it('자동보유선이면 끈다 — 전략 폼과 같은 규약이다', () => {
    expect(envHalfSellApplies({ holdQty: '50', holdLineMode: '자동보유선' })).toBe(false)
    expect(envHalfSellApplies({ holdQty: '50', holdLineMode: '목표가보유선' })).toBe(true)
    expect(envHalfSellApplies({ holdQty: '50', holdLineMode: '손절선사용' })).toBe(true)
  })
})

describe('envSentHalfSellPct — 전략 폼이 싣는 값과 한 글자도 다르지 않다', () => {
  it('세 경로가 싣는 목표선 범위 안에서는 폼과 같은 값이다', () => {
    const holds: unknown[] = ['100', '75', '50', '25', '', 'abc', null, undefined, 0]
    const targets = [0.1, 1, 5, 7.5, 50, 100]
    for (const h of holds) {
      for (const t of targets) {
        expect(envSentHalfSellPct({ holdQty: h as string }, t)).toBe(asFormSends(h, t))
      }
    }
  })

  it('★고치지 않은 고객은 0바이트다★ 100% 면 언제나 `null`', () => {
    for (const t of [0.1, 5, 100]) {
      expect(envSentHalfSellPct({ holdQty: '100' }, t)).toBeNull()
      expect(envSentHalfSellPct({}, t)).toBeNull()
    }
  })

  it('서버가 거절할 목표선에는 절반익절을 빼고 조용히 전량으로 둔다 — 깎아 싣지 않는다', () => {
    const { minPct, maxPct } = FORM_SERVER_RANGES.halfSell
    expect(envSentHalfSellPct({ holdQty: '50' }, minPct)).toBe(minPct)
    expect(envSentHalfSellPct({ holdQty: '50' }, maxPct)).toBe(maxPct)
    expect(envSentHalfSellPct({ holdQty: '50' }, minPct - 0.01)).toBeNull()
    expect(envSentHalfSellPct({ holdQty: '50' }, maxPct + 0.01)).toBeNull()
    expect(envSentHalfSellPct({ holdQty: '50' }, 0)).toBeNull()
    expect(envSentHalfSellPct({ holdQty: '50' }, -5)).toBeNull()
    expect(envSentHalfSellPct({ holdQty: '50' }, NaN)).toBeNull()
  })

  it('범위는 백엔드와 같은 한 곳에서만 읽는다', () => {
    expect(FORM_SERVER_RANGES.halfSell).toEqual({ minPct: 0.1, maxPct: 100 })
  })
})

describe('배선 — 네 경로가 모두 보유수량을 싣는다(종전에는 하나뿐이었다)', () => {
  const PATHS = [
    'components/condition/RegisterConfirmModal.tsx',
    'components/trading/AIRecommendations.tsx',
    'components/modals/ImageProposeModal.tsx',
  ]

  it('세 경로가 한 벌을 import 해서 `half_sell_pct` 로 싣는다', () => {
    for (const p of PATHS) {
      const body = src(p)
      expect(body).toContain("from '../../lib/envHalfSellEntry'")
      expect(body).toContain('half_sell_pct: envSentHalfSellPct(env, takeProfit)')
    }
  })

  it('전략 폼도 여전히 그 칸을 싣는다 — 넷이 된 것이지 옮긴 것이 아니다', () => {
    expect(src('components/trading/StrategyForm.tsx')).toContain('half_sell_pct:')
  })

  it('환경설정 모달에 그 칸이 ⟪있다⟫ — 고객이 고를 수 있는 값이다', () => {
    const env = src('components/modals/EnvSettingsModal.tsx')
    expect(env).toContain("'holdQty'")
    expect(env).toContain("['100', '75', '50', '25']")
  })
})
