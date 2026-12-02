/**
 * 「왜 청산됐는가」를 **청산된 전략을 보여 주는 화면 전부**가 말하는지 — 배선 시험
 * (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵗʳˢⁿˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `scheduledExitPendingWiring.test.ts` 와 **같은 부류**다 —
 * 「서버는 진작부터 내려주고 있었고 부르는 곳이 모자랐다」. 서버는 조회마다
 * `exit_reason` 을 함께 내려주고(`routes/scheduled_strategy.py` `_to_dict`), 말표
 * (`lib/scheduledExitReasonLabel`)도 2026-09-26 부터 있었는데 그것을 **부르는 PC
 * 화면은 예약매매 패널 하나** 였다. 매매화면 「전략」 목록과 전략 상세는 둘 다
 * 청산된 전략의 실현손익·수익률을 계속 찍으면서 그 수가 ⟪목표가 도달⟫ 인지
 * ⟪손절⟫ 인지 ⟪급락 안전장치⟫ 인지는 0글자였다 — 폰 카드는 적고 있었다.
 * 순수 함수 시험(`scheduledExitReasonLabel.test.ts`)만으로는 그 자리가 다시 빠져도
 * 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 청산된 전략을 고객에게 보여 주는 PC 화면들. `recv` 는 그 화면이 줄을 쥔 이름이다 —
 * 목록 둘은 `s`, 전략 상세는 `selected` 다.
 */
const SCREENS = [
  { name: 'ScheduledStrategyPanel', path: '../components/trading/ScheduledStrategyPanel.tsx', recv: 's' },
  { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx', recv: 's' },
  { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
] as const

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('청산 사유 — 청산된 전략을 그리는 화면들이 같은 한 벌을 쓴다', () => {
  for (const { name, path, recv } of SCREENS) {
    it(`${name} 은 그 말표를 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/scheduledExitReasonLabel'")
      expect(body(read(path))).toContain(`scheduledExitReasonLabel(${recv}.exit_reason)`)
    })

    it(`${name} 은 사유 말을 여기서 다시 짓지 않는다`, () => {
      //: 두 벌로 적으면 같은 청산을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
      const b = body(read(path))
      expect(b).not.toContain('목표가 도달(TP)')
      expect(b).not.toContain('손절가 도달(SL)')
      expect(b).not.toContain('서킷브레이커 정지(주문 연속 실패)')
      expect(b).not.toContain('종가 청산')
    })
  }

  it('StrategyRunList 는 **청산된 회에만** 적는다 — 감시 중인 줄에 청산 사유를 붙이지 않는다', () => {
    const src = body(read('../components/trading/StrategyRunList.tsx'))
    const at = src.indexOf('scheduledExitReasonLabel(s.exit_reason)')
    expect(at).toBeGreaterThan(0)
    //: 그 줄은 `s.status === 'exited'` 문 **안쪽** 이어야 한다 — 실현손익을 찍는 그 문이다.
    const gate = src.lastIndexOf("s.status === 'exited'", at)
    expect(gate).toBeGreaterThan(0)
    //: 그 문과 이 줄 사이에 다른 상태 문이 끼지 않았고(바로 그 블록이다),
    //:   같은 블록에서 곧 실현손익 두 칸이 이어진다 ⇒ 청산된 회의 상자다.
    expect(src.slice(gate, at)).not.toContain('scheduledGroup(')
    expect(src.slice(at, at + 2000)).toContain('실현손익')
  })

  it('StrategyPanel 은 **청산된 회에만** 적는다', () => {
    const src = body(read('../components/trading/StrategyPanel.tsx'))
    expect(src).toContain("selected.status === 'exited' && !!scheduledExitReasonLabel(selected.exit_reason)")
  })

  it('세 화면 모두 사유가 비면 0픽셀이다 — 상태 이름으로 되돌리지 않는 두 자리', () => {
    //: 말표는 모르는 사유를 원문 그대로 남기고, 빈 사유에는 빈 문자열을 준다.
    //:   그래서 `!!` 또는 `||` 한 글자로 침묵이 결정된다 — 두 목록·상세는 `!!` 를 쓴다.
    for (const name of ['StrategyRunList', 'StrategyPanel'] as const) {
      const path = `../components/trading/${name}.tsx`
      expect(body(read(path))).toContain('!!scheduledExitReasonLabel(')
    }
  })
})
