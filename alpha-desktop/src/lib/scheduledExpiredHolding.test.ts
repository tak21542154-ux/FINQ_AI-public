import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledExpiredHoldingLine } from './scheduledExpiredHolding'
import { scheduledPausedExpiryLine } from './scheduledPausedExpiry'

/** 2026-09-30 15:30 KST = 06:30Z. */
const EXP = '2026-09-30T06:30:00Z'
const AFTER = Date.parse('2026-10-01T00:00:00Z')
const BEFORE = Date.parse('2026-09-29T00:00:00Z')

describe('scheduledExpiredHoldingLine — 판정', () => {
  it('진입한 전략이 유효기간을 지나면 말한다', () => {
    const line = scheduledExpiredHoldingLine({ status: 'entered', expires_at: EXP }, AFTER)
    expect(line).not.toBeNull()
    expect(line!.tone).toBe('warn')
    expect(line!.text).toContain('유효기간이 지났습니다')
    //: 꼴은 같은 카드의 다른 시각 줄과 한 벌이다 — 새 포맷 0개.
    expect(line!.text).toContain('09/30 15:30 KST')
    //: ⟪무엇이 멈췄는가⟫ 와 ⟪무엇이 계속되는가⟫ 를 둘 다 적는다.
    expect(line!.text).toContain('추가 매수')
    expect(line!.text).toContain('손절·익절은 계속 관리')
  })

  it('분할매수 중(entering)·청산 중(exiting)도 같다 — 막히는 자리가 그 둘이다', () => {
    for (const status of ['entering', 'exiting']) {
      expect(scheduledExpiredHoldingLine({ status, expires_at: EXP }, AFTER)).not.toBeNull()
    }
  })

  it('아직 안 지났으면 0글자다', () => {
    expect(scheduledExpiredHoldingLine({ status: 'entered', expires_at: EXP }, BEFORE)).toBeNull()
  })

  it('진입 전(pending_entry)은 0글자다 — 그 회는 엔진이 expired 로 바꾼다', () => {
    expect(scheduledExpiredHoldingLine({ status: 'pending_entry', expires_at: EXP }, AFTER)).toBeNull()
  })

  it('끝난 전략(exited·expired·cancelled)은 0글자다', () => {
    for (const status of ['exited', 'expired', 'cancelled']) {
      expect(scheduledExpiredHoldingLine({ status, expires_at: EXP }, AFTER)).toBeNull()
    }
  })

  it('보유분을 들고 멈춘 전략(paused · 재개 자리 entered)은 말한다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=entered]' }
    expect(scheduledExpiredHoldingLine(row, AFTER)).not.toBeNull()
    //: 마커가 없으면 보유 수량으로 보정한다 — 형제 한 벌과 같은 규칙.
    expect(
      scheduledExpiredHoldingLine({ status: 'paused', expires_at: EXP, entry_fill_qty: 3 }, AFTER),
    ).not.toBeNull()
  })

  it('★같은 사실을 두 번 말하지 않는다★ 재개 자리가 pending_entry 인 paused 는 형제 한 벌 몫이다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=pending_entry]' }
    expect(scheduledExpiredHoldingLine(row, AFTER)).toBeNull()
    //: 그 회는 형제 줄이 이미 말한다 — 둘 중 ★정확히 하나★ 가 선다.
    expect(scheduledPausedExpiryLine(row, AFTER)).not.toBeNull()
  })

  it('보유분을 들고 멈춘 회에는 형제 줄이 0글자다 — 그래서 이 줄이 필요했다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=entered]' }
    expect(scheduledPausedExpiryLine(row, AFTER)).toBeNull()
  })

  it('모르면 침묵한다 — 값이 없거나 날짜로 안 읽히면 0글자', () => {
    expect(scheduledExpiredHoldingLine({ status: 'entered' }, AFTER)).toBeNull()
    expect(scheduledExpiredHoldingLine({ status: 'entered', expires_at: '' }, AFTER)).toBeNull()
    expect(scheduledExpiredHoldingLine({ status: 'entered', expires_at: '만료없음' }, AFTER)).toBeNull()
  })
})

describe('scheduledExpiredHoldingLine — 배선(순수함수 시험만으로는 자리가 빠져도 초록이다)', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyRunList.tsx'), 'utf-8')

  it('「전략」 목록이 이 한 벌을 부른다', () => {
    expect(src).toMatch(/import\s*\{[^}]*scheduledExpiredHoldingLine[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/scheduledExpiredHolding'/)
    expect(src).toContain('scheduledExpiredHoldingLine(s)')
  })

  it('문장을 화면에서 다시 짓지 않는다 — 글말은 그 한 벌만 낸다', () => {
    expect(src).not.toContain('유효기간이 지났습니다')
  })

  it('형제 「멈춘 동안에도 흐른다」 줄 ★바로 아래★ 에 선다 — 같은 사실끼리 모은다', () => {
    const a = src.indexOf('scheduledPausedExpiryLine(s)')
    const b = src.indexOf('scheduledExpiredHoldingLine(s)')
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
  })
})

describe('scheduledExpiredHoldingLine — 배선 · 전략 ★상세★ (조각 ㊅-ⓐ)', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyPanel.tsx'), 'utf-8')

  it('전략 상세도 이 한 벌을 부른다 — 「전략」 목록에만 서던 줄이다', () => {
    expect(src).toMatch(
      /import\s*\{[^}]*scheduledExpiredHoldingLine[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/scheduledExpiredHolding'/,
    )
    expect(src).toContain('scheduledExpiredHoldingLine(selected)')
  })

  it('문장·시각 꼴을 화면에서 다시 짓지 않는다 — 글말은 그 한 벌만 낸다', () => {
    expect(src).not.toContain('유효기간이 지났습니다')
    expect(src).not.toContain('추가 매수(진입·물타기·분할매수)')
  })

  it('형제 「멈춘 동안에도 흐른다」 줄 ★바로 아래★ 에 그린다 — 목록과 같은 순서다', () => {
    const a = src.indexOf('{pausedExpiry && (')
    const b = src.indexOf('{expiredHolding && (')
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
  })

  it('★그 줄이 서는 자리는 상세에 ⟪정확히 하나⟫ 다★ — 같은 사실을 두 번 적지 않는다', () => {
    expect(src.split('{expiredHolding && (').length - 1).toBe(1)
    expect(src.split('scheduledExpiredHoldingLine(selected)').length - 1).toBe(1)
  })

  it('이 줄은 ⛔ 서킷브레이커 상자 ★밖★ 이다 — 손수 멈춘 전략·돌고 있는 전략에도 서야 한다', () => {
    //: `circuitNote` 상자는 `exit_reason === 'circuit_breaker'` 인 회에만 열린다.
    //  그 안에 넣으면 ★가장 흔한 회(돌고 있는 전략)에 줄째 사라진다★.
    const box = src.indexOf('{circuitNote && (')
    const line = src.indexOf('{expiredHolding && (')
    expect(box).toBeGreaterThan(0)
    expect(line).toBeGreaterThan(box)
  })
})

describe('scheduledExpiredHoldingLine — 배선 · 예약매매 패널 카드 (조각 ㊅-ⓐ)', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'), 'utf-8')

  it('예약매매 패널도 이 한 벌을 부른다 — 「전략」 목록·전략 상세에만 서던 줄이다', () => {
    expect(src).toMatch(
      /import\s*\{[^}]*scheduledExpiredHoldingLine[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/scheduledExpiredHolding'/,
    )
    expect(src).toContain('scheduledExpiredHoldingLine(s)')
  })

  it('문장·시각 꼴을 화면에서 다시 짓지 않는다 — 글말은 그 한 벌만 낸다', () => {
    expect(src).not.toContain('유효기간이 지났습니다')
    expect(src).not.toContain('추가 매수(진입·물타기·분할매수)')
  })

  it('★두 카드 다 그린다★ 「진행 중」 과 「일시정지」 — 보유분을 들고 멈춘 전략도 이 줄이 필요하다', () => {
    expect(src.split('scheduledExpiredHoldingLine(s)').length - 1).toBe(2)
  })

  it('「진행 중」 카드에서는 「만료 …」 줄 ★바로 아래★ 다 — 세 화면이 둔 순서 그대로다', () => {
    const a = src.indexOf('만료 {scheduledExpiresLabel(s.expires_at)}')
    const b = src.indexOf('scheduledExpiredHoldingLine(s)')
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
  })

  it('「일시정지」 카드에서는 형제 「멈춘 동안에도 흐른다」 줄 ★바로 아래★ 다', () => {
    const a = src.indexOf('scheduledPausedExpiryLine(s)')
    //: 두 번째 호출이 일시정지 카드 몫이다(첫 번째는 「진행 중」 카드).
    const b = src.indexOf('scheduledExpiredHoldingLine(s)', a)
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
  })

  it('★「종료 내역」 쪽에는 0곳이다★ 끝난 전략에 「추가 매수가 멈췄다」 를 적으면 거짓이다', () => {
    //: 자리가 곧 판정이다 — `closed_items` 쪽 map 뒤에 이 호출이 서면 안 된다.
    const closed = src.indexOf('closed_items.slice(0, closedShown).map')
    expect(closed).toBeGreaterThan(0)
    expect(src.indexOf('scheduledExpiredHoldingLine(s)', closed)).toBe(-1)
  })
})
