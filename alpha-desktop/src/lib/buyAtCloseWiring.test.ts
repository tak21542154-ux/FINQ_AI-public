/**
 * 「이 전략이 **진입조건을 평가하지 않고 마감 시각에 시장가로 사는가**」를 그 전략을
 * 그리는 PC 화면 전부가 말하는지 — 배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᵇᵃᶜˡᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `sellAtCloseWiring.test.ts`·`buyHaltedWiring.test.ts` 와
 * **같은 부류**다 — 「판정·문구는 진작부터 있었고 부르는 곳이 모자랐다」.
 * `buyAtCloseSaved` 는 2026-10-07 에 PC 에 섰고 매매화면 '전략' 탭 **목록**
 * (`StrategyRunList`) 하나만 불렀다. 그런데 같은 전략을 그리는 **상세**
 * (`StrategyPanel`)와 **예약매매 패널**(`ScheduledStrategyPanel`)은 둘 다 저장된
 * 진입조건을 그대로 찍으면서 `buy_at_close` grep **0건** 이었다 — 종가매수가 켜진
 * 국내주식 전략에서 엔진은 그 조건을 한 번도 평가하지 않는데(`engine:4417~`),
 * 그 사실을 들을 자리가 두 화면에 0곳이었다.
 * ★순수 함수 시험만으로는 못 잡는다★ `buyAtCloseSaved.test.ts` 는 판정이 옳은지만
 * 본다 — 부르는 자리 하나가 다시 빠져도 초록이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  BUY_AT_CLOSE_SAVED_DEFAULT_TIME,
  BUY_AT_CLOSE_SAVED_WINDOW_MIN,
} from './buyAtCloseSaved'

/** 예약 전략 하나를 그리는 PC 화면 셋. 모두 같은 사실을 같은 글자로 말해야 한다. */
const FILES = ['StrategyRunList', 'StrategyPanel', 'ScheduledStrategyPanel'] as const

/**
 * 그 화면이 **한 전략을 담아 둔 변수** 이름. 두 목록은 줄마다 도는 `s` 고,
 * 상세는 지금 고른 하나(`selected`)다. 다른 전략의 칸을 넘기면 남의 전략이
 * 마감 시각에 사들인다고 적게 된다.
 */
const VAR: Record<(typeof FILES)[number], string> = {
  StrategyRunList: 's',
  StrategyPanel: 'selected',
  ScheduledStrategyPanel: 's',
}

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * 공백을 한 칸으로 줄인 본문 — «순서» 를 재는 자리에만 쓴다.
 * 들여쓰기로 초록·빨강이 갈리면 안 된다(형제 `sellAtCloseWiring` 과 같은 까닭).
 */
const compact = (s: string) => body(s).replace(/\s+/g, ' ')

describe('종가매수 — 그 전략을 그리는 PC 화면 셋이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/buyAtCloseSaved'")
      expect(b).toContain('buyAtCloseSavedNote(')
    })

    it(`${n} 은 그 전략의 칸 넷을 **그대로** 넘긴다`, () => {
      const b = body(read(n))
      const v = VAR[n]
      expect(b).toContain(`buyAtClose: ${v}.buy_at_close`)
      expect(b).toContain(`assetClass: ${v}.asset_class`)
      expect(b).toContain(`status: ${v}.status`)
      expect(b).toContain(`closeTimeKst: ${v}.close_time_kst`)
    })

    it(`${n} 은 「위 진입조건」이 가리킬 이름을 이 화면에 **실제로 찍힌 글자**로 넘긴다`, () => {
      const b = body(read(n))
      //: ★없는 낱말을 짚으면 안 된다★ 조건검색식으로 건 전략에 「RSI」 를 짚거나,
      //:   이름이 내려온 전략에 「조건검색식 충족」 을 짚으면 그 화면에 없는 글자다.
      //:   세 자리 모두 `finqConditionSavedLabel(scheduledEntryLabel(…))` 이 고른
      //:   그 글자를 쓴다 — 바로 위 줄에 찍혀 있는 그것이다.
      expect(b).toMatch(/entryConditionLabel[,:]/)
      expect(b).toContain('finqConditionSavedLabel')
      expect(b).toContain('scheduledEntryLabel')
      //: 넘기는 값이 «그 화면이 찍은 라벨» 임을 못 박는다 — 고지 바로 앞에서 만든다.
      expect(compact(read(n))).toMatch(
        /const entryLabel = finqConditionSavedLabel\(.{0,400}?buyAtCloseSavedNote\(/,
      )
    })

    it(`${n} 은 문구를 스스로 짓지 않는다`, () => {
      const b = body(read(n))
      //: 화면이 글자를 다시 적으면 한쪽만 고쳐져 같은 전략을 두 화면으로 본 고객이
      //:   서로 다른 말을 읽는다.
      expect(b).not.toContain('종가매수로 돌고')
      expect(b).not.toContain('시장가로 삽니다')
      expect(b).not.toContain('평가되지 않습니다')
      expect(b).not.toContain('다음 개장일')
      expect(b).not.toContain(BUY_AT_CLOSE_SAVED_DEFAULT_TIME)
      expect(b).not.toContain(`${BUY_AT_CLOSE_SAVED_WINDOW_MIN}분 안에`)
    })

    it(`${n} 은 «모름» 을 «아니다» 로 바꿔 적지 않는다`, () => {
      const b = body(read(n))
      //: `buy_at_close === false` 를 「조건대로 삽니다」로 적는 순간 구버전
      //:   서버(`undefined`)에서 단정이 된다 — 판정은 그 한 벌 안에만 있다.
      expect(b).not.toMatch(/buy_at_close\s*===\s*false/)
      expect(b).not.toMatch(/!\s*\w+\.buy_at_close/)
      //: 화면이 자산군·상태를 **스스로** 갈라 적어도 같은 일이 난다 — 그 셋을 보는
      //:   곳은 판정 한 벌뿐이어야 한다.
      expect(b).not.toMatch(/buy_at_close\s*&&/)
    })

    it(`${n} 은 그 고지를 **진입조건 줄 아래**에 적는다 — 거짓말이 되는 글자 바로 밑이다`, () => {
      //: ★자리를 왜 재나★ 이 줄이 가리키는 「위 진입조건」 이 화면에서 **위에** 없으면
      //:   문장이 허공을 짚는다. 셋 다 그 라벨을 찍은 뒤에 이 고지가 온다.
      const c = compact(read(n))
      const label = c.indexOf('finqConditionSavedLabel(')
      const note = c.indexOf('buyAtCloseSavedNote(')
      expect(label).toBeGreaterThan(-1)
      expect(note).toBeGreaterThan(label)
    })

    it(`${n} 은 매수정지와 두 말 하지 않는다 — 그 사실은 다른 한 벌이 적는다`, () => {
      const b = body(read(n))
      //: `buy_halted` 가 켜져 있으면 엔진이 종가매수 분기에 **닿지도 않는다**
      //:   (`engine:4403~4414`). 그 사실을 이 고지가 또 적으면 같은 화면이 두 번
      //:   말한다 — 세 화면 모두 `strategyRunPausedSummary` 한 벌이 이미 쥐고 있다
      //:   (목록은 배지 `buyHaltedBadgeText`, 상세·패널은 한 줄 `buyHaltedLineText`).
      expect(b).not.toMatch(/buyAtCloseSavedNote\([\s\S]{0,300}buy_halted/)
      expect(b).toMatch(/buyHalted(BadgeText|LineText)\(/)
    })
  }

  it('예약매매 패널은 **일시정지·종료 목록에는 안 건다** — 멈춘 전략은 마감에 아무것도 안 산다', () => {
    const c = compact(read('ScheduledStrategyPanel'))
    //: ★0픽셀인 줄을 «그래도 걸어 두기» 가 왜 틀린가★ `paused_items` 는 전부
    //:   `status === 'paused'` 라 그 한 벌이 언제나 침묵한다 — 걸어도 영원히 0픽셀인
    //:   죽은 줄이다. 그리고 그게 옳다: 멈춘 전략은 엔진이 집지 않으니 마감 시각에
    //:   아무것도 사지 않는다. 「마감에 삽니다」를 적으면 거짓이다(§178).
    expect(c.match(/buyAtCloseSavedNote\(/g) ?? []).toHaveLength(1)
  })

  it('세 화면이 **같은 색·같은 머리글자**로 적는다 — 한 화면만 세게 보이지 않는다', () => {
    for (const n of FILES) {
      const c = compact(read(n))
      //: 이웃 ⚠ 줄들이 쓰는 그 색(`text-warn`)과 그 머리글자(⚠)다 — 새 색 0개.
      expect(c).toMatch(/buyAtCloseSavedNote\(.{0,400}?text-warn/)
      expect(c).toMatch(/buyAtCloseSavedNote\(.{0,500}?⚠ \{note\}/)
    }
  })

  it('종가매도 고지와 같은 줄에 서지 않는다 — 서버가 둘을 함께 저장하지 못하게 막는다', () => {
    //: `scheduled_strategy.py:1628` 이 400 으로 거부한다. 그래서 두 고지가 한 회에
    //:   함께 서는 일은 없고, 두 판정이 한 함수로 합쳐져 있으면 안 된다.
    for (const n of FILES) {
      const b = body(read(n))
      expect(b).not.toContain('sellAtCloseSavedNote({ buyAtClose')
    }
  })
})
