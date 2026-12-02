/**
 * 「일시정지 중에도 유효기간은 흐른다」 를 **멈춘 전략을 그리는 PC 화면 셋**이
 * 같은 한 벌로 말하는지 — 배선 시험 (2026-10-04 · 조각 ᵈʳᵛ-ᵖˢᵉˣᵖⁿᵗ)
 *
 * ★왜 소스를 읽어 재나★ 순수 함수 시험은 **부르는 자리가 통째로 빠져도 초록**이다.
 * 이 부류가 이 레인에서 반복해 터진 자리다 — 판정은 있는데 한 화면만 부르고,
 * 같은 전략을 어느 화면으로 보느냐로 글자가 갈린다. 게다가 이 판정은 자리까지
 * 중요하다: `StrategyRunList` 의 「일시정지 사유」 상자는 `pauseReason ||
 * isCircuit || s.last_check_note` 중 하나라도 있어야 열리는데, 고객이 **손수**
 * [일시정지] 를 누른 전략은 사유가 빈 문자열이라 그 상자가 안 열린다 — 그 안에
 * 넣으면 가장 흔한 회에 줄째 사라진다. 그래서 상자 «밖» 임을 소스로 못 박는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 멈춘 예약 전략을 그리는 PC 화면 **셋**.
 *
 * ★`StrategyPanel`(「전략매매」 탭의 전략 **상세**)은 2026-10-04 조각
 * `ᵈʳᵛ-ᵖˢᵉˣᵖᵈᵗ` 에서 들어왔다★ 그때까지 이 파일은 `expires_at` grep **0건** 이어서,
 * 같은 전략을 바로 옆 목록에서 보면 「유효기간은 그대로 흐른다」 가 섰는데 종목 탭을
 * 눌러 상세로 보면 「일시정지」 넉 자로 줄었다.
 */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList', 'StrategyPanel'] as const

/** 그 화면이 판정에 넘기는 행 변수 이름 — 목록은 `s`, 상세는 `selected` 단건이다. */
const ROW: Record<(typeof FILES)[number], string> = {
  ScheduledStrategyPanel: 's',
  StrategyRunList: 's',
  StrategyPanel: 'selected',
}

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const flat = (s: string) => s.replace(/\s+/g, ' ')

describe('일시정지 유효기간 고지 — PC 세 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledPausedExpiry'")
      expect(body(read(n))).toContain('scheduledPausedExpiryLine(')
    })

    it(`${n} 은 만료 판정을 화면에서 **직접 세지 않는다**`, () => {
      const b = flat(body(read(n)))
      //: 규칙이 두 벌이 되면 화면과 백엔드 400 이 서로 다른 집합에 말한다.
      expect(b).not.toContain('paused_from=')
      expect(b).not.toContain(`new Date(${ROW[n]}.expires_at`)
      expect(b).not.toContain(`Date.parse(${ROW[n]}.expires_at`)
    })

    it(`${n} 은 색을 판정이 고른 대로 쓴다 — 지난 쪽이 더 센 색이다`, () => {
      const b = flat(body(read(n)))
      //: 세 화면의 className 꼴은 다르다(목록·카드는 한 줄, 상세는 테두리·배경이
      //:   붙은 상자다) — 그래서 «토막» 이 아니라 «판정이 고른 대로 갈리는가» 를 센다.
      expect(b).toMatch(/\.tone === 'loss' \? '[^']*text-loss[^']*' : '[^']*text-warn[^']*'/)
    })
  }
})

describe('StrategyRunList — 「일시정지 사유」 상자 «밖» 에 선다', () => {
  const src = body(read('StrategyRunList'))

  it('사유 상자가 열리는 조건과 무관한 자리다', () => {
    const gate = src.indexOf("(isPaused || checkNoteWhileWatching(s.status))")
    const call = src.indexOf('scheduledPausedExpiryLine(')
    expect(gate).toBeGreaterThan(-1)
    expect(call).toBeGreaterThan(-1)
    //: 상자 뒤에 서야 「사유가 빈 전략」(손수 멈춘 회)에도 그려진다.
    expect(call).toBeGreaterThan(gate)
  })

  it('[재개] 단추보다 **위** 다 — 누른 뒤에 읽으면 늦다', () => {
    const call = src.indexOf('scheduledPausedExpiryLine(')
    const resume = src.indexOf('handleResume(s)')
    expect(resume).toBeGreaterThan(-1)
    expect(call).toBeLessThan(resume)
  })
})

describe('ScheduledStrategyPanel — 일시정지 카드 안, [재개] 단추보다 위', () => {
  const src = body(read('ScheduledStrategyPanel'))

  it('일시정지 카드 안이다 — 「진행 중」 목록이 아니다', () => {
    const pausedCard = src.indexOf('paused_items.map(')
    const call = src.indexOf('scheduledPausedExpiryLine(')
    expect(pausedCard).toBeGreaterThan(-1)
    expect(call).toBeGreaterThan(pausedCard)
  })

  it('그 카드의 매수정지 줄보다 먼저 선다 — 「재개가 막힌다」 가 더 센 사실이다', () => {
    const call = src.indexOf('scheduledPausedExpiryLine(')
    //: 매수정지 줄은 「진행 중」 목록에도 있어 `indexOf` 는 그쪽을 집는다 —
    //:   일시정지 카드의 것은 마지막 것이다.
    const halt = src.lastIndexOf('buyHaltedLineText(s.status, s.buy_halted)')
    expect(halt).toBeGreaterThan(-1)
    expect(call).toBeLessThan(halt)
  })

  it('[재개] 단추보다 **위** 다 — 누른 뒤에 읽으면 늦다', () => {
    const call = src.indexOf('scheduledPausedExpiryLine(')
    const resume = src.indexOf('onResume(s)')
    expect(resume).toBeGreaterThan(-1)
    expect(call).toBeLessThan(resume)
  })
})

describe('StrategyPanel(전략 상세) — ⛔ 긴급정지 상자 «밖», 그 아래에 선다', () => {
  const src = body(read('StrategyPanel'))

  it('판정이 ⛔ 사유와 **무관하게** 돈다 — 손수 멈춘 전략에도 그려진다', () => {
    //: 상자 안에 넣으면 `exit_reason === 'circuit_breaker'` 가 아닌 회(가장 흔한
    //:   회 — 고객이 손수 [일시정지] 를 누른 전략)에 줄째 사라진다.
    expect(src).toContain('const pausedExpiry = scheduledPausedExpiryLine(selected)')
    expect(flat(src)).toContain('{pausedExpiry && (')
    expect(flat(src)).not.toContain('circuitNote && pausedExpiry')
  })

  it('⛔ 상자보다 **아래** 다 — 「지금 돌지 않는다」 가 더 센 사실이다', () => {
    const circuit = src.indexOf('{circuitNote && (')
    const call = src.indexOf('{pausedExpiry && (')
    expect(circuit).toBeGreaterThan(-1)
    expect(call).toBeGreaterThan(circuit)
  })

  it('⛔ 계좌 미연결 상자보다 **위** 다 — 세 화면이 같은 순서다', () => {
    const call = src.indexOf('{pausedExpiry && (')
    const dead = src.indexOf('{deadNote && (')
    expect(dead).toBeGreaterThan(-1)
    //: 자리를 재기 전에 «있는가» 를 센다 — 없으면 `-1` 이 그냥 «위» 로 통과한다.
    expect(call).toBeGreaterThan(-1)
    expect(call).toBeLessThan(dead)
  })

  it('이 상세에는 [재개] 단추가 0개다 — 그래서 «단추보다 위» 를 재지 않는다', () => {
    //: 재개는 예약매매 패널·「전략」 목록에서 한다(위 두 describe 가 그 순서를 쥔다).
    //:   여기 단추가 생기는 날에는 이 시험이 먼저 빨강으로 알려 준다.
    expect(src).not.toContain('resumeScheduled')
    expect(src).not.toContain('handleResume')
  })
})
