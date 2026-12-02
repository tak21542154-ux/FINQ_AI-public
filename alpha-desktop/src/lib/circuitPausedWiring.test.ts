/**
 * 「이 전략은 **엔진이 스스로** 멈춘 것인가」를 그 전략을 그리는 PC 화면 전부가
 * 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᶜᵇᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `creditStrategyWiring.test.ts`·`scheduledVenueWiring.test.ts`
 * 와 **같은 부류**다 — 「서버는 진작부터 내려주고 있었고 읽는 곳이 모자랐다」.
 * 주문이 연속 3회 최종실패하면 엔진은 전략을 `status='paused'` +
 * `exit_reason='circuit_breaker'` 로 바꾸고 **자동 재개를 하지 않는다**
 * (`scheduled_strategy_engine.py:1636` `_apply_circuit_breaker`). 매매화면 「전략」
 * 목록과 예약매매 패널의 일시정지 카드는 그 사실을 ⛔ 배지와 📌 마지막 실패 사유로
 * 적는데, 같은 전략을 **전략 상세**(`StrategyPanel`)로 열면 「일시정지」 넉 자뿐이라
 * 제 손으로 멈춘 전략과 한 글자도 다르지 않았다 — `circuit_breaker` grep **0건**.
 * 그 둘은 전혀 다르다: 앞의 것은 누르면 도로 돌고, 뒤의 것은 원인을 안 고치면
 * 재개해도 또 멈춘다.
 *
 * ★순수 함수 시험으로는 못 잡는다★ 판정이 세 화면에 **인라인**이라(공통 한 벌이
 * 없다) 어느 한 화면에서 지워져도 다른 시험은 전부 초록이다. 그래서 소스를 읽는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** 예약 전략 하나를 그리는 PC 화면 셋. 전부 같은 사실을 같은 글자로 말해야 한다. */
const FILES = ['StrategyRunList', 'StrategyPanel', 'ScheduledStrategyPanel'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 상수를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('긴급정지(연속실패) — 그 전략을 그리는 PC 화면 셋이 같은 글자로 적는다', () => {
  for (const n of FILES) {
    it(`${n} 은 \`circuit_breaker\` 를 가려낸다`, () => {
      expect(body(read(n))).toContain("exit_reason === 'circuit_breaker'")
    })

    it(`${n} 은 ⛔ 긴급정지(연속실패) 를 적는다`, () => {
      expect(body(read(n))).toContain('⛔ 긴급정지(연속실패)')
    })

    it(`${n} 은 브로커가 준 마지막 실패 사유를 그대로 보여준다`, () => {
      const b = body(read(n))
      expect(b).toContain('📌 마지막 실패 사유:')
      expect(b).toContain('last_fail_reason')
    })

    it(`${n} 은 그 거절이 **몇 시**에 났는지 같은 한 벌로 적는다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledFailAt'")
      expect(b).toContain('scheduledFailAtLabel(')
      expect(b).toContain('last_fail_at')
      expect(b).toContain('거절)')
    })

    it(`${n} 은 「원인 확인 후 재개하세요」 를 적는다`, () => {
      expect(body(read(n))).toContain('원인 확인 후 재개하세요.')
    })
  }

  /**
   * ★상세는 «지금 고른 한 전략»(`selected`)의 칸만 읽어야 한다★ 다른 전략의 칸을
   * 넘기면 남의 거절 사유를 이 전략 것으로 적게 된다.
   */
  it('StrategyPanel 은 지금 고른 전략의 칸만 읽는다', () => {
    const b = body(read('StrategyPanel'))
    expect(b).toContain("selected.status === 'paused'")
    expect(b).toContain("selected.exit_reason === 'circuit_breaker'")
    expect(b).toContain('selected.last_fail_reason')
    expect(b).toContain('scheduledFailAtLabel(selected.last_fail_at)')
    expect(b).toContain('cleanPauseNote(selected.note)')
  })

  /**
   * ★멈추지 **않은** 전략에는 0픽셀★ 판정이 `paused` 를 빼면 청산·만료·취소된
   * 전략에도 ⛔ 가 서게 된다 — 끝난 전략에 「재개하세요」 는 거짓이다(§178).
   */
  it('StrategyPanel 의 ⛔ 는 `paused` 한 상태에만 걸려 있다', () => {
    const b = body(read('StrategyPanel'))
    const i = b.indexOf("selected.exit_reason === 'circuit_breaker'")
    expect(i).toBeGreaterThan(-1)
    //: 같은 판정식 안에서 `paused` 를 함께 본다 — 앞 200자 안에 있어야 한다.
    expect(b.slice(Math.max(0, i - 200), i)).toContain("selected.status === 'paused'")
  })
})
