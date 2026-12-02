/**
 * 조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ` ㉠ — 「보유수량」의 네 값 중 ⟪25·75⟫ 는 엔진이 지키지 않는다는
 * 사실을 화면이 말하는가. ★근거 두 개(선택지 넷 · 엔진의 `total / 2`)를 소스로 다시
 * 센다★ — 그 둘 중 하나가 바뀌면 이 문장이 거짓이 되므로 시험이 빨개져야 한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HALF_SELL_ENGINE_PCT, envHoldQtyFractionNotes } from './envHoldQtyFractionNote'

const ENV = { holdLineMode: '목표가보유선' as string }

describe('envHoldQtyFractionNotes — 적어 둔 비율과 엔진이 파는 비율', () => {
  it('25% 를 고르면 ⟪언제나 보유의 절반⟫ 이라고 말한다', () => {
    const notes = envHoldQtyFractionNotes({ ...ENV, holdQty: '25' }, 5)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('보유수량 25%')
    expect(notes[0]).toContain('보유의 절반')
    expect(notes[0]).toContain('25%·50%·75% 중 무엇을 골라도 같은 수량')
  })

  it('75% 도 같은 말을 받는다 — 둘 다 적어 둔 것과 다른 수량이 나간다', () => {
    const notes = envHoldQtyFractionNotes({ ...ENV, holdQty: '75' }, 5)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('보유수량 75%')
  })

  it('50% 는 엔진이 하는 그대로라 0줄이다(맞는 값에는 침묵한다)', () => {
    expect(envHoldQtyFractionNotes({ ...ENV, holdQty: '50' }, 5)).toEqual([])
  })

  it('100%(저장소 기본값)는 절반익절 자체가 안 실려 0줄이다', () => {
    expect(envHoldQtyFractionNotes({ ...ENV, holdQty: '100' }, 5)).toEqual([])
  })

  it('빈칸·숫자아님·없음은 100(전량)으로 읽혀 0줄이다', () => {
    for (const v of ['', 'abc', null, undefined]) {
      expect(envHoldQtyFractionNotes({ ...ENV, holdQty: v }, 5)).toEqual([])
    }
  })

  it('자동보유선이면 백엔드가 절반매도를 대체하므로 0줄이다', () => {
    expect(envHoldQtyFractionNotes({ holdLineMode: '자동보유선', holdQty: '25' }, 5)).toEqual([])
  })

  it('목표선이 비었거나 서버 범위 밖이면 절반익절이 안 실려 0줄이다 — ⟪절반이 나간다⟫ 가 거짓이 된다', () => {
    for (const tp of [0, 0.05, -3, 101, Number.NaN]) {
      expect(envHoldQtyFractionNotes({ ...ENV, holdQty: '25' }, tp)).toEqual([])
    }
  })

  it('고치라고 짚는 두 값이 ⟪실제로 되는 값⟫ 이다 — 50% 와 100%', () => {
    const note = envHoldQtyFractionNotes({ ...ENV, holdQty: '25' }, 5)[0]
    expect(note).toContain('**50%**')
    expect(note).toContain('**100%**')
    expect(note).toContain('전량 청산')
  })

  it('[적용]·[등록] 을 막는 말을 하지 않는다 — 서버가 거절하는 값이 아니다', () => {
    const note = envHoldQtyFractionNotes({ ...ENV, holdQty: '75' }, 5)[0]
    expect(note).not.toContain('거절')
    expect(note).not.toContain('등록되지 않습니다')
  })
})

describe('§178 — 이 문장이 기대는 두 사실을 소스로 다시 센다', () => {
  const desktopRoot = join(__dirname, '..', '..')
  const repoRoot = join(desktopRoot, '..')

  it('엔진은 보유의 절반을 판다 — `_execute_half_sell` 의 `total / 2`', () => {
    const src = readFileSync(
      join(repoRoot, 'alpha-backend', 'app', 'engine', 'scheduled_strategy_engine.py'),
      'utf-8',
    )
    expect(src).toContain('async def _execute_half_sell(')
    expect(src).toContain('sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2')
    // 「절반」 이 50% 라는 것이 이 한 벌의 전제다.
    expect(HALF_SELL_ENGINE_PCT).toBe(50)
  })

  it('고객이 고르는 값은 넷이고 그중 둘은 50 도 100 도 아니다 — 두 화면 전부', () => {
    for (const rel of [
      ['src', 'components', 'modals', 'EnvSettingsModal.tsx'],
      ['src', 'components', 'trading', 'StrategyForm.tsx'],
    ]) {
      const src = readFileSync(join(desktopRoot, ...rel), 'utf-8')
      expect(src).toContain("['100', '75', '50', '25']")
    }
  })

  it('두 화면이 이 한 벌을 부른다 — 말하는 자리가 0곳이 아니다', () => {
    for (const rel of [
      ['src', 'components', 'modals', 'EnvSettingsModal.tsx'],
      ['src', 'components', 'trading', 'StrategyForm.tsx'],
    ]) {
      const src = readFileSync(join(desktopRoot, ...rel), 'utf-8')
      expect(src).toContain('envHoldQtyFractionNotes(')
    }
  })
})
