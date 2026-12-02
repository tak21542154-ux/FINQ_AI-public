/**
 * PC 「전략 등록」 폼 — 종가매수·종가매도 토글의 마감 시각 고지 (조각 `ᵈʳᵛ-ᶜˡˢᵗᵐᶠˣᵈ` ㊂ᵇ, 2026-10-10)
 *
 * PC 폼은 「마감 시각」 을 고르는 칸이 없다 — 늘 백엔드 기본값 15:20 으로 등록된다.
 * 그 사실을 먼저 말하고, 그 시각이 그 날 실제 마감을 따르지 않는다는 결론을 잇는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  strategyFormCloseTimeNote,
  STRATEGY_FORM_CLOSE_TIME_DEFAULT,
  STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE,
} from './strategyFormCloseTimeNote'

describe('strategyFormCloseTimeNote', () => {
  it('국내주식이 아니면 0글자 — 이 시각은 그 자산군에서 돌지 않는다', () => {
    for (const assetClass of ['crypto', 'us_stock', 'futures', '']) {
      expect(strategyFormCloseTimeNote({ assetClass, buyAtClose: true, sellAtClose: false })).toBeNull()
      expect(strategyFormCloseTimeNote({ assetClass, buyAtClose: false, sellAtClose: true })).toBeNull()
    }
  })

  it('국내주식이지만 두 토글이 다 꺼져 있으면 0글자 — 접힌 칸에 거짓을 적지 않는다', () => {
    expect(strategyFormCloseTimeNote({ assetClass: 'stock', buyAtClose: false, sellAtClose: false })).toBeNull()
  })

  it('종가매수만 켜도 말한다', () => {
    expect(strategyFormCloseTimeNote({ assetClass: 'stock', buyAtClose: true, sellAtClose: false })).toBe(
      STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE,
    )
  })

  it('종가매도만 켜도 말한다', () => {
    expect(strategyFormCloseTimeNote({ assetClass: 'stock', buyAtClose: false, sellAtClose: true })).toBe(
      STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE,
    )
  })

  it('★글자를 못 박는다★ — 몇 시로 등록되는지부터 말해야 한다(폰 문장을 그대로 베끼면 가리키는 칸이 없다)', () => {
    expect(STRATEGY_FORM_CLOSE_TIME_DEFAULT).toBe('15:20')
    expect(STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE).toBe(
      '마감 시각은 15:20 으로 등록되고, 그 날 실제 마감이 달라도 그대로입니다.',
    )
  })

  it('금액·손익을 0글자 쓴다', () => {
    expect(STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE).not.toMatch(/원|이자|수수료|세금|슬리피지|손익/)
  })
})

describe('★근거 — PC 폼이 실제로 close_time_kst 를 보내지 않는다★', () => {
  const form = readFileSync(join(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')

  it('등록 요청 빌더에 close_time_kst 를 싣는 자리가 0곳이다', () => {
    // 이 수가 0이 아니게 되면(PC 가 이 칸을 보내게 되면) 기본값 15:20 전제가 깨진다 —
    // 그때는 이 고지도 「항상 15:20」 대신 실제 등록값을 말해야 한다.
    expect(form.split('close_time_kst:').length - 1).toBe(0)
  })
})

describe('★근거 — 엔진은 그 날만 다른 시간표를 보지 않는다★', () => {
  const engine = readFileSync(
    join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
    'utf-8',
  )

  it('엔진이 ⟪그 날 시간표⟫ 를 부르는 자리가 0곳이다 — 이 고지의 근거다', () => {
    // 이 수가 0이 아니게 되면(엔진이 그 날 마감을 보게 되면) 이 고지는 거짓이 된다.
    expect(engine.split('special_hours').length - 1).toBe(0)
    expect(engine).toContain('_within_close_time_only')
    expect(engine).toContain('_past_close_time_only')
  })
})
