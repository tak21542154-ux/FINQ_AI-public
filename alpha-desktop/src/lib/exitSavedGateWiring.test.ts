/**
 * 「목표·손절이 0(또는 음수)으로 저장돼 그 숫자가 안 돈다」를 **그 두 칸을 찍는 PC
 * 화면 전부**가 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵗˢᵛᵈᵍᵃᵗᵉ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `dcaDropGateWiring.test.ts` 와 **같은 부류**
 * 다 — 「문구는 있는데 부르는 곳이 모자랐다」. `exitSavedGateApplies`·`…Short`·
 * `…Note` 는 PC 에 진작부터 있었고 `ScheduledStrategyPanel`(`ExitGateBadge`) 하나만
 * 불렀다. 그런데 목표선·손절 두 칸을 찍는 화면은 **둘**이다 — PC 매매화면 '전략'
 * 탭 목록(`StrategyRunList`)도 `exitSavedTpPctText`·`exitSavedCutPctText` 로
 * 「목표선 +0%」·「손절 -0%」 를 그려 놓고 그 사실을 한 글자도 말하지 않았다.
 * 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  exitSavedGateApplies,
  exitSavedGateNote,
  exitSavedGateShort,
} from './exitGate'

/** 목표·손절 두 칸을 찍는 PC 화면. 둘 다 같은 사실을 말해야 한다. */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('목표·손절 0 게이트 — 그 두 칸을 찍는 PC 두 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/exitGate'")
      //: 두 화면이 «무엇으로» 거르는지는 다르다 — 패널은 `…Short` 가 `null` 이면
      //:   배지를 안 그리고(`ExitGateBadge`), 목록은 회차 ⚠ 줄과 같은 꼴로
      //:   `…Applies` 를 문에 건다. 판정 한 벌을 쓴다는 사실만 센다.
      expect(b).toMatch(/exitSavedGate(Applies|Short)\(/)
    })

    it(`${n} 은 한 줄 요약을 띄우고 긴 안내를 title 로 단다`, () => {
      const b = body(read(n))
      expect(b).toContain('exitSavedGateShort(')
      expect(b).toContain('title={exitSavedGateNote(')
    })

    it(`${n} 은 보유선을 함께 넘긴다 — 보유선 전략의 손절 0 은 결함이 아니다`, () => {
      const b = body(read(n))
      expect(b).toMatch(/holdLinePct:\s*s\.hold_line_pct/)
    })

    it(`${n} 은 그 문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain('익절이 실행되지 않음')
      expect(b).not.toContain('손절률 0 —')
      expect(b).not.toContain('진입 직후 곧바로 익절 청산됨')
    })
  }

  it('StrategyRunList 는 회차 막대 ⚠ 줄과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    // 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다(`s.status === 'exited'`
    // 갈래가 같은 격자 안에 있다). 그 문 밖에서 말하면 이미 끝난 전략에
    // 「익절이 실행되지 않습니다」가 서서 지나간 일을 지금 일처럼 적는다(§178).
    // 형제 `dcaDropGate` 줄과 같은 문·같은 색 토큰이다.
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active'\s*&&\s*exitSavedGateApplies\(/,
    )
    expect(b).toContain('text-warn text-xxs mt-1 leading-relaxed')
  })

  it('StrategyRunList 는 숫자 칸을 한 글자도 안 바꿨다 — 저장된 값은 그대로 찍는다(§178)', () => {
    const b = body(read('StrategyRunList'))
    expect(b).toContain('exitSavedTpPctText({ takeProfitPct: s.take_profit_pct })')
    expect(b).toContain(
      'exitSavedCutPctText({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })',
    )
    expect(b).toContain(
      'exitSavedCutLabel({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })',
    )
  })

  it('자동보유선 배지를 대신하지 않는다 — 두 줄은 서로 다른 사실이다', () => {
    const b = body(read('StrategyRunList'))
    //: 「정규 익절 분기를 통째로 건너뛴다」와 「저장된 숫자가 0 이라 안 걸린다」는
    //:   서로를 대신하지 못한다. 패널도 두 줄을 따로 띄운다.
    expect(b).toContain('<AutoHoldBadge s={s} />')
  })
})

describe('판정 한 벌 — 이 배선이 참이 되는 조건', () => {
  it('목표가 0 이면 말한다 — 엔진의 `or 999`', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 0, stopLossPct: 1.5 })).toBe(true)
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 }))
      .toBe('목표 수익률 0 — 익절이 실행되지 않음')
    expect(exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 1.5 }))
      .toContain('취소하고 다시 등록')
  })

  it('손절이 0 이고 보유선이 없으면 말한다', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0 })).toBe(true)
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 0 }))
      .toBe('손절률 0 — 손절이 실행되지 않음')
  })

  it('보유선이 켜진 전략의 손절 0 은 침묵한다 — 엔진이 그 선으로 끊는다', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 5 })).toBe(false)
  })

  it('음수 목표는 「진입 직후 곧바로 익절」 이라고 말한다', () => {
    expect(exitSavedGateShort({ takeProfitPct: -5, stopLossPct: 1.5 }))
      .toBe('목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨')
  })

  it('둘 다 어긋나면 한 줄에 이어 붙인다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0 }))
      .toBe('목표 수익률 0 — 익절이 실행되지 않음 · 손절률 0 — 손절이 실행되지 않음')
  })

  it('제대로 등록한 기본값(2.0/1.5)은 침묵한다 — 멀쩡한 전략에 경고하지 않는다', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 2.0, stopLossPct: 1.5 })).toBe(false)
    expect(exitSavedGateShort({ takeProfitPct: 2.0, stopLossPct: 1.5 })).toBeNull()
  })

  it('구버전 서버가 값을 안 주면 침묵한다(§178)', () => {
    expect(exitSavedGateApplies({ takeProfitPct: undefined, stopLossPct: undefined })).toBe(false)
    expect(exitSavedGateApplies({ takeProfitPct: null, stopLossPct: null })).toBe(false)
  })
})

describe('자동보유선이 켜진 전략 — ⟪목표⟫ 쪽은 침묵하고 ⟪손절⟫ 쪽은 그대로 센다', () => {
  //: 엔진은 `auto_hold_enabled` 가지 끝에서 `return` 으로 정규 매도 로직을 통째로
  //:   건너뛴다(`app/engine/scheduled_strategy_engine.py:4820`) ⇒ `take_profit` 문이
  //:   한 번도 불리지 않는다. 그런데 같은 가지 안의 급락 안전장치(`:4815`)는
  //:   `stop_loss_pct` 를 `-abs()` 로 그대로 쓴다 ⇒ 손절 쪽 사실은 바뀌지 않는다.
  it('음수 목표에 「곧바로 익절 청산됨」 을 적지 않는다 — 그 전략에는 거짓이다', () => {
    expect(exitSavedGateShort({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: true }))
      .toBeNull()
    expect(exitSavedGateApplies({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: true }))
      .toBe(false)
  })

  it('목표 0 에도 「0보다 크게 다시 등록하라」 를 적지 않는다 — 크게 넣어도 안 돈다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5, autoHoldEnabled: true }))
      .toBeNull()
    expect(exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 1.5, autoHoldEnabled: true }))
      .toBeNull()
  })

  it('손절 0 은 ★그대로★ 말한다 — 급락 안전장치가 같은 값을 쓴다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 0, autoHoldEnabled: true }))
      .toBe('손절률 0 — 손절이 실행되지 않음')
  })

  it('손절 음수도 ★그대로★ 말한다 — 그 가지도 `-abs()` 다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: -1.5, autoHoldEnabled: true }))
      .toBe('손절률이 음수 — 꺼지지 않고 같은 크기로 손절됨')
  })

  it('둘 다 어긋난 전략에서는 ⟪손절 쪽만⟫ 남는다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0, autoHoldEnabled: true }))
      .toBe('손절률 0 — 손절이 실행되지 않음')
  })

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    for (const v of [false, null, undefined] as const) {
      expect(exitSavedGateShort({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: v }))
        .toBe('목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨')
    }
    //: `true` ★그 값일 때만★ 센다 — `1`·`'true'` 는 켜진 것으로 세지 않는다(§178).
    expect(exitSavedGateShort({
      takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: 1 as unknown as boolean,
    })).toBe('목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨')
  })

  it('형제 `trailingSavedGate` 와 ★같은 한 줄★ 로 판정한다 — 두 벌을 만들지 않았다', () => {
    const src = readFileSync(resolve(__dirname, './exitGate.ts'), 'utf-8')
    expect(src).toContain('s.autoHoldEnabled !== true')
  })
})

describe('배선 — 그 칸을 넘기는 자리가 세 화면 전부다', () => {
  //: 순수함수 시험만으로는 화면이 그 칸을 ⟪안 넘겨도⟫ 초록이다. 그래서 ⟪그 칸을
  //:   넘기는가⟫ 를 화면마다 ★그 화면이 입력을 만드는 꼴 그대로★ 센다.
  it('ScheduledStrategyPanel — ExitGateBadge 의 input 에 그 칸이 있다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    //: 이 화면은 입력을 `const input = {...}` 한 벌로 만들어 세 번 쓴다.
    expect(b).toMatch(
      /holdLinePct: s\.hold_line_pct,\s*autoHoldEnabled: s\.auto_hold_enabled,/,
    )
  })

  it('StrategyRunList — exitSavedGate* 호출 ★인자 안★ 전부에 그 칸이 있다', () => {
    const b = body(read('StrategyRunList'))
    const calls = b.match(/exitSavedGate(?:Applies|Note|Short)\(\{[^}]*\}/g) ?? []
    //: 이 화면은 세 호출(`…Applies`·`…Note`·`…Short`)이 각자 객체를 적는다 —
    //:   하나만 빠져도 ⚠ 줄의 ⟪뜨는 조건⟫ 과 ⟪적는 글자⟫ 가 어긋난다.
    expect(calls.length).toBe(3)
    for (const c of calls) expect(c).toMatch(/autoHoldEnabled: s\.auto_hold_enabled/)
  })

  it('WebhookPanel — exitSavedGate* 호출 ★인자 안★ 전부에 그 칸이 있다', () => {
    const src = readFileSync(resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf-8')
    const b = body(src)
    const calls = b.match(/exitSavedGate(?:Note|Short)\(\{[^}]*\}/g) ?? []
    expect(calls.length).toBe(3)
    for (const c of calls) expect(c).toMatch(/autoHoldEnabled: cfg\.auto_hold_enabled/)
  })
})
