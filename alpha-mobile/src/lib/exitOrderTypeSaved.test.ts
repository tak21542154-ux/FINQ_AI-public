/**
 * 예약매매 카드의 «청산 주문(`use_market_exit`)» 한 줄 — 폰 (2026-10-15 · ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵖʰⁿ)
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ ⟪위험한 쪽(지정가)⟫ 이 켜진 회만 적는다 — 시장가·모름·끝난 전략은 0픽셀.
 *  ⑵ 글자가 **마켓 상세 표 한 벌**에서 나온다(새 낱말 0글자).
 *  ⑶ PC 사본(`alpha-desktop/src/lib/exitOrderTypeSaved.ts`)과 **같은 말**을 적는다.
 *  ⑷ 카드가 그 판정을 실제로 부르고, 문이 이웃과 같은 한 벌(`scheduledGroup`)이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EXIT_ORDER_TYPE_LABEL,
  exitOrderTypeSavedApplies,
  exitOrderTypeSavedNote,
  exitOrderTypeSavedVerdict,
} from './exitOrderTypeSaved'
import { marketExitRowVerdict } from './marketplaceMarketExitRow'
import { scheduledGroup } from './scheduledPausedView'

const ACTIVE = ['pending_entry', 'entered', 'entering', 'exiting', 'paused']
const DEAD = ['exited', 'expired', 'cancelled']

describe('exitOrderTypeSavedVerdict — 위험한 쪽만 적는다', () => {
  it('★지정가 청산이면 적는다★ 돌고 있는 다섯 상태 전부', () => {
    for (const status of ACTIVE) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: false, status })
      expect(v.kind).toBe('limit')
      expect(v.note).toBeTruthy()
    }
  })

  it('★일시정지도 적는다★ 멈춰 둬도 보유분은 그 방식으로 팔린다', () => {
    expect(exitOrderTypeSavedApplies({ useMarketExit: false, status: 'paused' })).toBe(true)
    expect(scheduledGroup('paused')).toBe('active')
  })

  it('★시장가(기본값)는 0픽셀★ 적을 위험이 없다', () => {
    for (const status of ACTIVE) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: true, status })
      expect(v.kind).toBe('market')
      expect(v.note).toBeNull()
    }
  })

  it('★모르면 침묵한다(§178)★ 구버전 서버가 칸을 안 주면 0픽셀', () => {
    for (const v of [undefined, null, 'false', 'true', 0, 1, {}, []]) {
      const r = exitOrderTypeSavedVerdict({ useMarketExit: v, status: 'entered' })
      expect(r.kind).toBe('absent')
      expect(r.note).toBeNull()
    }
  })

  it('★끝난 전략에는 0픽셀★ 더 팔 것이 없는 전략에 앞날을 적지 않는다', () => {
    for (const status of DEAD) {
      const r = exitOrderTypeSavedVerdict({ useMarketExit: false, status })
      expect(r.kind).toBe('closed')
      expect(r.note).toBeNull()
      expect(scheduledGroup(status)).toBe('closed')
    }
  })

  it('★상태를 모르면 적지 않는다★ status 가 없으면 끝난 쪽으로 센다', () => {
    expect(exitOrderTypeSavedApplies({ useMarketExit: false })).toBe(false)
  })
})

describe('글자가 마켓 상세 표 한 벌에서 나온다 — 새 낱말 0글자', () => {
  const note = exitOrderTypeSavedNote({ useMarketExit: false, status: 'entered' })!
  const row = marketExitRowVerdict({ useMarketExit: false })

  it('행 이름 · 값 · 고지가 그 표의 글자 그대로다', () => {
    expect(note).toContain(EXIT_ORDER_TYPE_LABEL)
    expect(note).toContain(row.value!)
    expect(note).toContain(row.note!)
    expect(note).toBe(`${EXIT_ORDER_TYPE_LABEL} — ${row.value}. ${row.note}`)
  })

  it('★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다', () => {
    expect(/[0-9]/.test(note)).toBe(false)
    for (const banned of ['원', '%', '수익', '보장']) {
      expect(note.includes(banned)).toBe(false)
    }
  })
})

describe('★PC 사본과 같은 말을 적는다★ 갈라지면 두 기기가 다른 청산 방식을 읽는다', () => {
  const pc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/exitOrderTypeSaved.ts'),
    'utf-8',
  )

  it('행 이름이 PC 사본과 한 글자도 같다', () => {
    expect(pc).toContain(`export const EXIT_ORDER_TYPE_LABEL = '${EXIT_ORDER_TYPE_LABEL}'`)
  })

  it('한 줄을 짜는 꼴이 PC 사본과 같다', () => {
    expect(pc).toContain('`${EXIT_ORDER_TYPE_LABEL} — ${row.value}. ${row.note}`')
  })

  it('★모름·시장가를 가르는 규칙이 PC 사본과 같다★', () => {
    expect(pc).toContain(
      "input.useMarketExit === true ? true : input.useMarketExit === false ? false : undefined",
    )
    expect(pc).toContain("if (row.kind !== 'limit' || !row.value || !row.note)")
  })
})

describe('예약매매 카드가 그 줄을 실제로 그린다', () => {
  const src = readFileSync(resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'), 'utf-8')

  it('판정을 부르고, 그 값을 그리는 자리가 있다', () => {
    expect(src).toContain("from '../../src/lib/exitOrderTypeSaved'")
    expect(src).toContain('exitOrderTypeSavedNote({')
    expect(src).toContain('useMarketExit: s.use_market_exit,')
  })

  it('★같은 판정을 화면이 다시 쓰지 않는다★ use_market_exit 직접 비교가 0건', () => {
    expect(src.includes('s.use_market_exit ===')).toBe(false)
    expect(src.includes('s.use_market_exit ?')).toBe(false)
    expect(src.includes('!s.use_market_exit')).toBe(false)
  })

  it('★자리가 PC 전략 상세와 같다★ 청산 주문 줄이 신용융자 줄 위다', () => {
    const exitAt = src.indexOf('exitOrderTypeSavedNote({')
    const creditAt = src.indexOf('creditStrategyNote({ useCredit: s.use_credit })')
    expect(exitAt).toBeGreaterThan(0)
    expect(creditAt).toBeGreaterThan(exitAt)
  })

  it('★이웃 ⚠️ 줄과 같은 꼴을 쓴다★ 새 색·새 스타일 0개', () => {
    const at = src.indexOf('exitOrderTypeSavedNote({')
    const tail = src.slice(at, at + 600)
    expect(tail).toContain('styles.dcaGateNote, dcaGateLH')
  })
})
