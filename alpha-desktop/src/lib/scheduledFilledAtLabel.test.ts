/**
 * 「진입」 — 이 포지션을 **언제부터 들고 있는가** (2026-10-14 · 조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ)
 *
 * ★왜 생겼나★ 서버는 조회마다 `entry_filled_at` 을 내려주는데
 * (`routes/scheduled_strategy.py` `_to_dict`:287) 그 값을 **그리는 화면이 PC·폰
 * 통틀어 0곳** 이었다 — 양쪽 다 타입 선언에만 있었다. 고객은 평단·투입금·수익률·
 * 만료까지 보면서 「언제 들어갔나」만 이 앱 어디서도 읽을 수 없었다.
 *
 * 순수 함수 시험(여기)과 배선 시험(`scheduledExpiresWiring.test.ts`)이 짝이다 —
 * 이 파일만으로는 화면에서 그 줄이 다시 빠져도 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledFilledAtLabel, scheduledExpiresLabel, scheduledFailAtLabel } from './scheduledFailAt'

describe('scheduledFilledAtLabel — 진입 체결 시각 한 칸', () => {
  it('ISO(UTC)를 KST 로 적는다 — 폰·만료 줄과 한 글자도 다르지 않은 꼴이다', () => {
    // 2026-09-30T06:30Z = KST 15:30
    expect(scheduledFilledAtLabel('2026-09-30T06:30:00+00:00')).toBe('09/30 15:30 KST')
  })

  it('offset 이 없는 값도 UTC 로 읽는다 — 서버가 그렇게 넣는다', () => {
    expect(scheduledFilledAtLabel('2026-09-30T06:30:00')).toBe('09/30 15:30 KST')
  })

  it('날짜가 바뀌는 회(KST +9)를 밀리지 않고 넘긴다', () => {
    expect(scheduledFilledAtLabel('2026-09-30T20:00:00Z')).toBe('10/01 05:00 KST')
  })

  it('★모르면 침묵한다★ 아직 진입 전인 전략은 0픽셀이다 — 「-」 로 덮지 않는다', () => {
    for (const v of [null, undefined, '', '   ']) {
      expect(scheduledFilledAtLabel(v)).toBe('')
    }
  })

  it('★지어내지 않는다★ 날짜로 못 읽히면 원문 그대로 돌려준다', () => {
    expect(scheduledFilledAtLabel('언제인지 모름')).toBe('언제인지 모름')
  })

  it('만료 줄과 **같은 한 벌**이다 — 두 칸이 같은 값에 다른 글자를 내면 안 된다', () => {
    for (const v of ['2026-09-30T06:30:00+00:00', '', 'zzz', '2026-01-01T00:00:00Z']) {
      expect(scheduledFilledAtLabel(v)).toBe(scheduledExpiresLabel(v))
    }
  })

  it('꼴을 내는 자리는 `scheduledFailAtLabel` 한 곳뿐이다 — 새 포맷 규칙 0개', () => {
    expect(scheduledFilledAtLabel('2026-09-30T06:30:00Z'))
      .toBe(scheduledFailAtLabel('2026-09-30T06:30:00Z'))
  })

  it('★두 벌로 갈라지지 않았다★ 두 export 가 같은 내부 한 벌(`kstStampOrRaw`)을 거친다', () => {
    const src = readFileSync(resolve(__dirname, './scheduledFailAt.ts'), 'utf-8')
    expect(src).toContain('function kstStampOrRaw(')
    for (const fn of ['scheduledExpiresLabel', 'scheduledFilledAtLabel']) {
      const i = src.indexOf(`export function ${fn}(`)
      expect(i).toBeGreaterThan(-1)
      // 그 함수 본문이 내부 한 벌로 **바로** 넘긴다(제 손으로 꼴을 짓지 않는다).
      expect(src.slice(i, i + 160)).toContain('return kstStampOrRaw(iso)')
    }
  })
})
