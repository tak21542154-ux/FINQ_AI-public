/**
 * 「🎯 AI 포착종목」 간편등록 — ⟪등록되는 목표선·손절선⟫ 한 벌과, 그 수로 세우는
 * ⟪절반익절 고지⟫ 의 배선. (2026-10-12 · 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉠)
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { aiPickExitPlan } from './aiPickOrderPlan'
import { envHalfSellRegisterNote } from './envHalfSellNote'

/** 소스를 읽어 배선을 센다 — 워킹트리 줄끝(CRLF)과 무관해야 한다(`core.autocrlf=true`). */
const src = (rel: string) =>
  readFileSync(resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n')

describe('aiPickExitPlan — 종전 `handleRegister` 의 두 줄과 같은 식이다', () => {
  it('서버 제안이 있으면 그 값을 쓴다', () => {
    const plan = aiPickExitPlan({
      suggestedTakeProfitPct: 7.4,
      suggestedStopLossPct: 11.2,
      envTargetPct: '3',
      envStopLossPct: '4',
    })
    expect(plan).toEqual({ takeProfitPct: 7.4, stopLossPct: 11.2 })
  })

  it('서버 제안이 없으면 환경설정 → 안전 기본값(목표 5 · 손절 7)으로 내려간다', () => {
    expect(aiPickExitPlan({ envTargetPct: '12', envStopLossPct: '9' }))
      .toEqual({ takeProfitPct: 12, stopLossPct: 9 })
    // 빈칸·숫자아님·없음은 `Number(v) || N` 이라 안전 기본값이다.
    expect(aiPickExitPlan({})).toEqual({ takeProfitPct: 5, stopLossPct: 7 })
    expect(aiPickExitPlan({ envTargetPct: '', envStopLossPct: '약간' }))
      .toEqual({ takeProfitPct: 5, stopLossPct: 7 })
  })

  it('0 은 ⟪적지 않은 것⟫ 으로 읽는다 — 종전 `Number(v) || 5` 와 같다', () => {
    expect(aiPickExitPlan({ envTargetPct: '0', envStopLossPct: '0' }))
      .toEqual({ takeProfitPct: 5, stopLossPct: 7 })
  })

  it('백엔드 범위(0.1~100) 밖은 깎아 싣는다 — 서버가 거절할 값을 만들지 않는다', () => {
    expect(aiPickExitPlan({ suggestedTakeProfitPct: 0, suggestedStopLossPct: 0 }))
      .toEqual({ takeProfitPct: 0.1, stopLossPct: 0.1 })
    expect(aiPickExitPlan({ suggestedTakeProfitPct: 400, suggestedStopLossPct: 999 }))
      .toEqual({ takeProfitPct: 100, stopLossPct: 100 })
  })

  it('★오늘 화면에 보이는 수는 안 바뀐다★ — 서버가 보내는 범위 전부가 이 안이다', () => {
    // `_suggest_strategy` 는 목표 3~10 · 손절 3~15 로 클램프해 늘 채워 보낸다.
    for (const tp of [3, 5.5, 7.1, 10]) {
      for (const sl of [3, 8.4, 15]) {
        expect(aiPickExitPlan({ suggestedTakeProfitPct: tp, suggestedStopLossPct: sl }))
          .toEqual({ takeProfitPct: tp, stopLossPct: sl })
      }
    }
  })
})

describe('배선 — AI 포착 간편등록이 [등록] 전에 절반익절을 말한다', () => {
  const REL = 'components/trading/AIRecommendations.tsx'

  it('화면과 제출 경로가 ⟪같은 한 벌⟫ 로 목표선을 셈한다', () => {
    const body = src(REL)
    expect(body).toContain("from '../../lib/aiPickOrderPlan'")
    expect(body).toContain('aiPickExitPlan')
    // 제출 경로가 그 한 벌에서 받는다 — 제 자리에서 다시 셈하지 않는다.
    expect(body).toContain('const { takeProfitPct: takeProfit, stopLossPct: stopLoss } = aiPickExitPlan({')
    expect(body).not.toContain('clamp(s?.take_profit_pct')
    expect(body).not.toContain('clamp(s?.stop_loss_pct')
  })

  it('그 수로 고지를 세운다 — 싣는 값과 갈라지지 않는다', () => {
    const body = src(REL)
    expect(body).toContain("from '../../lib/envHalfSellNote'")
    expect(body).toContain('const halfSellNote = envHalfSellRegisterNote(env, exitPlan.takeProfitPct)')
    // 싣는 자리도 같은 `takeProfit`(= `aiPickExitPlan` 의 그 수)이다.
    expect(body).toContain('half_sell_pct: envSentHalfSellPct(env, takeProfit)')
  })

  it('그 줄을 실제로 그린다 — 셈만 하고 안 그리면 0픽셀이다', () => {
    expect(src(REL)).toContain('{halfSellNote}')
  })

  it('「목표선 +N%」 를 적은 줄보다 ★아래★ 에 선다', () => {
    const body = src(REL)
    const summary = body.indexOf('목표선 +{exitPlan.takeProfitPct}%')
    const note = body.indexOf('{halfSellNote}</p>')
    expect(summary).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(summary)
  })

  it('요약 줄이 ⟪날것⟫ 을 적지 않는다 — 창과 등록이 같은 선을 말한다', () => {
    const body = src(REL)
    expect(body).not.toContain('목표선 +{sug.take_profit_pct}%')
    expect(body).not.toContain('-{sug.stop_loss_pct}%')
  })

  it('등록을 막지 않는다 — 이 줄로 가로막는 자리가 0곳이다', () => {
    const body = src(REL)
    expect(body).not.toContain('if (halfSellNote)')
    expect(body).not.toContain('!halfSellNote')
    expect(body).not.toContain('disabled={!!halfSellNote')
  })

  it('★고치지 않은 고객은 0픽셀★ — 보유수량 100%(저장소 기본값)면 줄이 0개다', () => {
    expect(envHalfSellRegisterNote({ holdQty: '100' }, 7.4)).toBeNull()
    expect(envHalfSellRegisterNote({}, 7.4)).toBeNull()
  })

  it('켠 고객에게는 ⟪등록되는 그 목표선⟫ 이 적힌다', () => {
    const plan = aiPickExitPlan({ suggestedTakeProfitPct: 7.4 })
    const note = envHalfSellRegisterNote({ holdQty: '50' }, plan.takeProfitPct) as string
    expect(note).toContain('목표선 +7.4% 도달 시')
    expect(note).toContain('보유의 절반만 매도하고 나머지는 계속 보유합니다')
  })
})
