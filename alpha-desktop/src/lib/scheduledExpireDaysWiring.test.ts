/**
 * PC 예약매매 ‹유효기간› 칸 — 배선 시험 (2026-10-04 · 조각 ᵈʳᵛ-ᵉˣᵖᵈʸˢ ㊀)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `trailingSavedGateWiring.test.ts`·
 * `splitNextAtWiring.test.ts` 와 **같은 부류**이면서 한 가지가 더 있다 —
 * 판정 한 벌(`scheduledExpireDaysSentValue`)이 ⟪폼이 실제로 싣는 식⟫ 을 손으로
 * 베껴 둔 것이라, 패널의 그 한 줄이 바뀌면 ★판정이 고객에게 거짓말을 시작한다★.
 * 순수 함수 시험만으로는 그때도 초록불이 뜬다. 그래서 ⑴ 부르는지 ⑵ 싣는 식이
 * 아직 그 식인지 둘 다 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledExpireDaysSentValue } from './scheduledExpireDaysEntry'
import { formSentExpiresInDays } from './scheduledEntry'

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*(\/\/|\/\/:).*$/gm, '')

describe('ScheduledStrategyPanel — ‹유효기간› 판정을 쓴다', () => {
  it('그 판정 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(read('ScheduledStrategyPanel')).toContain("/lib/scheduledExpireDaysEntry'")
  })

  it('칸 아래에 고지를 그린다', () => {
    expect(body(read('ScheduledStrategyPanel'))).toContain('scheduledExpireDaysNote(expireDays)')
  })

  it('★등록 직전에 막는다★ — 고지만 그리고 통과시키면 1일짜리가 그대로 선다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    expect(b).toContain('scheduledExpireDaysError(expireDays)')
    // 판정만 불러 놓고 `return` 을 안 하면 막는 것이 아니다.
    expect(b).toMatch(/scheduledExpireDaysError\(expireDays\)[\s\S]{0,120}?return/)
  })
})

describe('판정이 베껴 둔 ⟪싣는 식⟫ 이 패널에 아직 그대로인가', () => {
  it('패널은 여전히 `Math.max(1, Math.min(30, Number(expireDays)))` 로 싣는다', () => {
    //: 이 식이 바뀌면(예: `|| 5` 가 붙으면) 판정의 `…SentValue` 가 거짓이 된다 —
    //:   그때는 이 시험이 빨강으로 서서 ★둘을 같이 고치게★ 한다.
    expect(body(read('ScheduledStrategyPanel'))).toContain(
      'expires_in_days: Math.max(1, Math.min(30, Number(expireDays)))',
    )
    // 그 식이 빈칸에 내놓는 수를 판정도 같은 1 로 센다.
    expect(scheduledExpireDaysSentValue('')).toBe(1)
  })

  it('★형제 폼 `StrategyForm` 에는 이 판정을 붙이지 않는다★ — 싣는 식이 다르다', () => {
    //: ★2026-10-08 에 이 시험의 제목이 바뀌었다(조각 ᵈʳᵛ-ᵉˣᵖᶠᵒʳᵐ)★ 종전 제목은
    //:   「★형제 폼 `StrategyForm` 은 멀쩡하다★」 였는데 ★그 말은 빈칸 갈래에서만
    //:   참이었다★ — 그 폼도 「45」 를 ★30일★ 로, 「7.5」 를 ★8일★ 로 깎아 싣고
    //:   그 사실을 0글자로 두고 있었다(미리보기 사유는 원값으로 「실제 전략은 등록 후
    //:   45일이 지나면 끝납니다」 라고 ★거짓★ 까지 적었다). 그래서 그 폼은 제 몫의
    //:   한 벌(`scheduledEntry.formSentExpiresInDays`)로 따로 고쳤다.
    //: ★그래도 이 판정을 그 폼에 붙이면 안 된다는 것은 종전 그대로다★ 두 폼이
    //:   ⟪다른 수⟫ 를 싣는다 — 빈칸에서 패널은 1일, 그 폼은 화면 기본값 5일이다.
    //:   한 판정으로 묶으면 둘 중 하나가 고객에게 거짓말을 한다.
    const form = body(read('StrategyForm'))
    expect(form).not.toContain('scheduledExpireDaysNote')
    expect(form).not.toContain('scheduledExpireDaysError')
    // 두 폼이 ⟪같은 빈칸⟫ 에 다른 수를 싣는다 — 이것이 묶지 않는 근거다.
    expect(scheduledExpireDaysSentValue('')).toBe(1)
    expect(formSentExpiresInDays('')).toBe(5)
    // 그 폼은 제 한 벌을 쓴다(옛 인라인 식이 되살아나면 거기 시험이 빨강이다).
    expect(form).toContain('formSentExpiresInDays(expireDays)')
  })
})
