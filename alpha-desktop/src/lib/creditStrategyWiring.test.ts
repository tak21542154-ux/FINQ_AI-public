/**
 * 「이 전략이 **빌린 돈**(신용융자)으로 사는가」를 그 전략을 그리는 PC 화면 전부가
 * 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᶜʳᵈᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `scheduledVenueWiring.test.ts`·`scheduledRowNxtWiring.test.ts`
 * 와 **같은 부류**다 — 「판정·문구는 진작부터 있었고 부르는 곳이 모자랐다」.
 * `creditStrategyNote` 는 2026-09-27 부터 PC 에 있었고 매매화면 '전략' 탭
 * **목록**(`StrategyRunList:648`) 하나만 불렀다. 그런데 같은 탭의 전략 **상세**
 * (`StrategyPanel`)도 같은 전략을 그리면서 배지·진입 현황·회차·목표선·⛔·⊘·🕒·⚠ 까지
 * 적는데 `use_credit` grep **0건** 이었다 — 같은 전략을 바로 옆 「전략」 목록에서 보면
 * 「⚠️ 신용융자」가 섰는데 종목 탭을 눌러 상세로 보면 **사라졌다**. 신용융자는 이자가
 * 붙고 반대매매가 걸리는데, 그 사실을 상세에서 들을 자리가 0곳이었다.
 * 순수 함수 시험(`creditStrategyNote.test.ts`)만으로는 그 한 자리가 다시 빠져도 초록이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CREDIT_STRATEGY_LABEL, CREDIT_STRATEGY_RISK, creditStrategyNote } from './creditStrategyNote'

/**
 * 예약 전략 하나를 그리는 PC 화면 **셋**. 전부 같은 사실을 같은 글자로 말해야 한다.
 *
 * ★`ScheduledStrategyPanel` 을 2026-10-03 에 더했다(조각 ᵈʳᵛ-ᶜʳᵈᵖⁿˡ)★ 이 패널은
 * ⛔·⊘·🕒·⚠·종가청산까지 적으면서 `use_credit` grep **0건** 이었다 — 같은 전략을
 * 폰 카드·「전략」 목록·전략 상세에서 보면 ⚠️ 가 섰는데 예약매매 카드에서만 사라졌다.
 */
const FILES = ['StrategyRunList', 'StrategyPanel', 'ScheduledStrategyPanel'] as const

/**
 * 그 화면이 **한 전략을 담아 둔 변수** 이름. 목록은 줄마다 도는 `s` 고,
 * 상세는 지금 고른 하나(`selected`)다. 다른 전략의 칸을 넘기면 남의 전략이
 * 빌린 돈으로 산다고 적게 된다.
 */
const VAR: Record<(typeof FILES)[number], string> = {
  StrategyRunList: 's',
  StrategyPanel: 'selected',
  //: 예약매매 패널은 두 카드(진행 중·일시정지)가 같은 컴포넌트 `CreditRowNote` 를
  //:   부르고, 그 안에서 한 전략을 담은 변수는 `s` 다.
  ScheduledStrategyPanel: 's',
}

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('신용융자 — 그 전략을 그리는 PC 화면 셋이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/creditStrategyNote'")
      expect(b).toContain('creditStrategyNote(')
    })

    it(`${n} 은 그 전략의 칸을 **그대로** 넘긴다`, () => {
      const b = body(read(n))
      expect(b).toContain(`useCredit: ${VAR[n]}.use_credit`)
    })

    it(`${n} 은 문구를 스스로 짓지 않는다`, () => {
      const b = body(read(n))
      //: 화면이 글자를 다시 적으면 한쪽만 고쳐져 같은 계좌를 두 화면으로 본 고객이
      //:   서로 다른 말을 읽는다. 두 상수는 폰 등록 폼 스위치 글자 그대로다.
      expect(b).not.toContain(CREDIT_STRATEGY_LABEL)
      expect(b).not.toContain(CREDIT_STRATEGY_RISK)
      //: 백엔드가 한 칸도 안 싣는 것을 지어내지 않는다(§178).
      expect(b).not.toContain('이자율')
      expect(b).not.toContain('반대매매')
    })

    it(`${n} 은 «모름» 을 «아니다» 로 바꿔 적지 않는다`, () => {
      const b = body(read(n))
      //: `use_credit === false` 를 「현금 매수」로 적는 순간 구버전 서버(`undefined`)
      //:   에서 단정이 된다 — 판정은 `creditStrategyApplies` 한 곳뿐이다.
      expect(b).not.toContain('현금 매수')
      expect(b).not.toMatch(/use_credit\s*===\s*false/)
      expect(b).not.toMatch(/!\s*\w+\.use_credit/)
    })
  }

  it('StrategyPanel 은 이웃 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyPanel'))
    //: `TERMINAL_STATUS` 다섯의 여집합 = 목록이 이 배지에 쓰는 `scheduledGroup` 의
    //:   다섯(`strategyRunPausedSummary.ts:311`). 새 판정 0개.
    expect(b).toMatch(
      /!TERMINAL_STATUS\.has\(selected\.status\)[\s\S]{0,200}?creditStrategyNote\(/,
    )
  })

  it('예약매매 패널은 폰 카드와 **같은 문** 을 쓴다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('ScheduledStrategyPanel'))
    //: 폰 카드가 이 줄에 쓰는 문 그대로(`scheduled.tsx:1509`)이고, 「전략」 목록이
    //:   `creditStrategyBadgeText` 안에서 쓰는 그 다섯과 같은 집합이다. 새 판정 0개.
    expect(b).toMatch(
      /scheduledGroup\(s\.status\)\s*!==\s*'active'[\s\S]{0,200}?creditStrategyNote\(/,
    )
  })

  it('예약매매 패널은 **두 카드 모두** 그 줄을 세운다 — 일시정지에도 이자는 붙는다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    //: 「진행 중」 목록과 「일시정지」 목록은 서로 다른 `map` 이라 한쪽만 걸면
    //:   멈춰 둔 전략에서 이 사실을 읽을 자리가 다시 0곳이 된다
    //:   (`scheduledGroup('paused') === 'active'` — 근거는 `creditStrategyNote.ts` 머리말).
    expect(b.match(/<CreditRowNote s=\{s\} \/>/g)?.length).toBe(2)
  })

  it('상세가 적는 한 줄은 목록 툴팁과 **한 글자도 다르지 않다**', () => {
    //: 같은 전략을 목록에서 보고 상세로 들어온 고객이 다른 문장을 읽으면, 어느 쪽이
    //:   맞는지 판단할 근거가 없다. 두 자리가 부르는 함수가 같은 하나임을 못 박는다.
    const note = creditStrategyNote({ useCredit: true })
    expect(note).toBe(`${CREDIT_STRATEGY_LABEL} — ${CREDIT_STRATEGY_RISK}`)
    expect(creditStrategyNote({ useCredit: undefined })).toBeNull()
    expect(creditStrategyNote({ useCredit: false })).toBeNull()
  })
})
