/**
 * 「이 전략은 언제 끝나는가」 — 만료 시각 한 칸과 그 배선 시험
 * (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ)
 *
 * ★왜 필요한가(소스로 셌다 · 추측 0건)★ 서버는 조회마다 `expires_at` 을 내려주고
 * (`routes/scheduled_strategy.py` `_to_dict` · 컬럼이 `nullable=False` 라 등록된
 * 전략에는 **언제나 있다** · `models.py:691`) 폰 카드는 그 값을
 * 「만료 09/30 15:30 KST」 로 적는다(`alpha-mobile/app/(tabs)/scheduled.tsx:1980`).
 * 그런데 PC 매매화면 「전략」 목록은 `expires_at` grep **0건** 이었다 —
 * 같은 전략을 폰으로 보면 끝나는 날이 있고 PC 로 보면 없었다.
 *
 * 순수 함수 시험만으로는 그 자리가 다시 빠져도 초록불이 뜨므로, 형제
 * `scheduledExitReasonWiring.test.ts` 와 같은 부류로 **화면이 그것을 부르는지**도
 * 소스를 읽어 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledExpiresLabel, scheduledFailAtLabel } from './scheduledFailAt'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('scheduledExpiresLabel — 만료 시각은 기기 시간대가 아니라 KST 다', () => {
  it('offset 이 붙은 UTC 를 KST 로 되돌려 적는다', () => {
    expect(scheduledExpiresLabel('2026-09-30T06:30:00+00:00')).toBe('09/30 15:30 KST')
  })

  it('offset 이 없는 값도 UTC 로 읽는다 — 컬럼에 offset 이 없을 수 있다', () => {
    expect(scheduledExpiresLabel('2026-09-30T06:30:00')).toBe('09/30 15:30 KST')
  })

  it('공백으로 구분된 꼴(`YYYY-MM-DD HH:MM:SS`)도 읽는다', () => {
    expect(scheduledExpiresLabel('2026-09-30 06:30:00')).toBe('09/30 15:30 KST')
  })

  it('이미 KST 로 온 값은 그대로 같은 시각이다', () => {
    expect(scheduledExpiresLabel('2026-09-30T15:30:00+09:00')).toBe('09/30 15:30 KST')
  })

  it('자정을 넘는 회에 날짜가 함께 넘어간다', () => {
    expect(scheduledExpiresLabel('2026-09-30T15:10:00+00:00')).toBe('10/01 00:10 KST')
  })

  it('★모르면 침묵한다★ 값이 없으면 빈 문자열 — `-` 로 덮지 않는다', () => {
    //: `-` 는 「만료가 없다」로 읽히는데 그것은 사실이 아니다(컬럼이 `nullable=False`).
    expect(scheduledExpiresLabel(null)).toBe('')
    expect(scheduledExpiresLabel(undefined)).toBe('')
    expect(scheduledExpiresLabel('   ')).toBe('')
  })

  it('★날짜로 못 읽히면 원문 그대로★ — 덮으면 무엇 때문에 끝날 전략인지 못 본다', () => {
    expect(scheduledExpiresLabel('만료 미상')).toBe('만료 미상')
    expect(scheduledExpiresLabel('만료 미상')).not.toBe('Invalid Date')
  })

  it('★폰이 내는 글자와 같은 꼴★ 같은 카드의 거절 시각 줄과 한 벌이다', () => {
    //: 폰 `src/lib/scheduledExpiresAt.ts` 도 `scheduledFailAtLabel` 로 같은 꼴을 낸다.
    const iso = '2026-09-30T06:30:00+00:00'
    expect(scheduledExpiresLabel(iso)).toBe(scheduledFailAtLabel(iso))
  })
})

describe('배선 — 매매화면 「전략」 목록이 그 칸을 그린다', () => {
  const LIST = '../components/trading/StrategyRunList.tsx'

  it('그 한 벌을 부른다 — 화면 안에서 시각을 다시 셈하지 않는다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(read(LIST)).toContain("/lib/scheduledFailAt'")
    expect(body(read(LIST))).toContain('scheduledExpiresLabel(s.expires_at)')
  })

  it('만료 라벨은 폰 카드와 같은 낱말이다 — 새 어휘 0글자', () => {
    expect(body(read(LIST))).toContain('>만료<')
  })

  it('화면이 시각 꼴을 제 손으로 짓지 않는다', () => {
    //: `toLocaleString`·`toLocaleDateString` 으로 적으면 **기기 시간대**가 되어
    //:   같은 카드의 거절·점검 시각(KST)과 어긋난다.
    const near = body(read(LIST))
    const at = near.indexOf('scheduledExpiresLabel(s.expires_at)')
    expect(at).toBeGreaterThan(0)
    expect(near.slice(at - 400, at + 400)).not.toContain('toLocale')
  })

  it('★살아 있는 전략에만 적는다★ 청산·만료·취소된 줄에는 0픽셀이다', () => {
    const src = body(read(LIST))
    expect(src).toContain(
      "scheduledGroup(s.status) === 'active' && !!scheduledExpiresLabel(s.expires_at)",
    )
  })
})
