/**
 * 「이 전략이 **마감 시각에 전량 청산되는가**」를 그 전략을 그리는 PC 화면 전부가
 * 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ˢᵃᶜˡᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `creditStrategyWiring.test.ts`·`scheduledRowNxtWiring.test.ts`
 * 와 **같은 부류**다 — 「판정·문구는 진작부터 있었고 부르는 곳이 모자랐다」.
 * `sellAtCloseSaved` 는 2026-09-27 부터 PC 에 있었고 매매화면 '전략' 탭 **목록**
 * (`StrategyRunList:1042`) 하나만 불렀다. 그런데 같은 탭의 전략 **상세**
 * (`StrategyPanel`)도 같은 전략을 그리면서 「목표선」·cutLabel·「절반매도」 아홉 칸에
 * 자동보유선 배지·반복 바퀴·🕒·⚠·⛔·⊘ 까지 적는데 `sell_at_close` grep **0건** 이었다 —
 * 같은 전략을 바로 옆 「전략」 목록에서 보면 ⚠ 가 섰는데 종목 탭을 눌러 상세로 보면
 * **사라졌다**. 그 두 선에 닿지 않아도 마감 시각이 지나면 보유분 전량이 시장가로
 * 청산되는데, 그 사실을 상세에서 들을 자리가 0곳이었다.
 * 순수 함수 시험(`sellAtCloseSaved.test.ts`)만으로는 그 한 자리가 다시 빠져도 초록이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL,
  SELL_AT_CLOSE_SAVED_DEFAULT_TIME,
  sellAtCloseSavedNote,
} from './sellAtCloseSaved'

/** 예약 전략 하나를 그리는 PC 화면 셋. 모두 같은 사실을 같은 글자로 말해야 한다. */
const FILES = ['StrategyRunList', 'StrategyPanel', 'ScheduledStrategyPanel'] as const

/**
 * 그 화면이 **한 전략을 담아 둔 변수** 이름. 두 목록은 줄마다 도는 `s` 고,
 * 상세는 지금 고른 하나(`selected`)다. 다른 전략의 칸을 넘기면 남의 전략이
 * 마감 시각에 팔린다고 적게 된다.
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
 *
 * ★들여쓰기로 초록·빨강이 갈리면 안 된다★ 같은 코드가 `map` 안에 있으면
 * (`ScheduledStrategyPanel` 의 예약 카드) 들여쓰기가 깊어 글자 수만으로 재던
 * 창(400자)을 넘긴다 — 자리가 옳은데 빨개진다. 재려는 것은 «둘 사이에 다른
 * 줄이 끼지 않았는가» 지 공백의 개수가 아니다.
 */
const compact = (s: string) => body(s).replace(/\s+/g, ' ')

describe('종가청산 — 그 전략을 그리는 PC 화면 셋이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/sellAtCloseSaved'")
      expect(b).toContain('sellAtCloseSavedNote(')
    })

    it(`${n} 은 그 전략의 칸 넷을 **그대로** 넘긴다`, () => {
      const b = body(read(n))
      const v = VAR[n]
      expect(b).toContain(`sellAtClose: ${v}.sell_at_close`)
      expect(b).toContain(`assetClass: ${v}.asset_class`)
      expect(b).toContain(`status: ${v}.status`)
      expect(b).toContain(`closeTimeKst: ${v}.close_time_kst`)
    })

    it(`${n} 은 「위」가 가리킬 이름을 이 화면에 **실제로 찍힌 글자**로 넘긴다`, () => {
      const b = body(read(n))
      //: 「보유선」으로 저장된 전략에 「손절선」을 짚으면 그 화면에 없는 낱말이다.
      //:   두 자리 모두 `exitSavedCutLabel` 이 고른 그 글자를 쓴다.
      expect(b).toMatch(/cutLabel[,:]/)
      expect(b).toContain('exitSavedCutLabel')
    })

    it(`${n} 은 문구를 스스로 짓지 않는다`, () => {
      const b = body(read(n))
      //: 화면이 글자를 다시 적으면 한쪽만 고쳐져 같은 전략을 두 화면으로 본 고객이
      //:   서로 다른 말을 읽는다.
      expect(b).not.toContain('시장가로 청산')
      expect(b).not.toContain('휴장일')
      expect(b).not.toContain(SELL_AT_CLOSE_SAVED_DEFAULT_TIME)
      //: 금액·수익은 이 고지가 한 글자도 말하지 않는다(순수 시험이 못 박는다).
      expect(b).not.toContain('종가청산으로 돌고')
    })

    it(`${n} 은 «모름» 을 «아니다» 로 바꿔 적지 않는다`, () => {
      const b = body(read(n))
      //: `sell_at_close === false` 를 「밤을 넘겨 보유합니다」로 적는 순간 구버전
      //:   서버(`undefined`)에서 단정이 된다 — 판정은 그 한 벌 안에만 있다.
      expect(b).not.toContain('밤을 넘겨')
      expect(b).not.toMatch(/sell_at_close\s*===\s*false/)
      expect(b).not.toMatch(/!\s*\w+\.sell_at_close/)
    })

    it(`${n} 은 그 전략의 「자동보유선」 칸을 그대로 넘긴다 — 없는 목표선을 짚지 않게`, () => {
      const b = body(read(n))
      const v = VAR[n]
      //: 엔진은 자동보유선 분기의 네 갈래가 모두 `return` 이라 정기 익절(위 목표선)에
      //:   한 번도 닿지 않는다(`scheduled_strategy_engine.py:4791`~`:4820`).
      //:   이 칸이 빠지면 그 전략의 고지가 다시 「위 목표선」 을 단정한다 —
      //:   형제 조각 `ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ` 이 `halfSoldNote` 에 걸어 둔 그 한 줄과 같다.
      //: ★「파일 어딘가에 그 낱말이 있다」 로 재지 않는다 — 재 보고 안다★
      //:   형제 고지(`halfSoldNote`·`halfSellTriggerNote`)가 **같은 파일에서 같은 칸**을
      //:   넘기므로, 파일 전역을 `toContain` 으로 세면 이 줄을 지워도 ★초록★ 이었다.
      //:   그래서 「종가청산 고지의 **호출 인자 안**에 있는가」를 잰다.
      //:   `[^)]*` 는 `exitSavedCutLabel({ ... })` 의 닫는 괄호에서 멈추므로 이 칸은
      //:   그 줄 ★위★ 에 서야 한다 — 세 화면 모두 그 자리에 넣었다.
      expect(compact(read(n))).toMatch(
        new RegExp(`sellAtCloseSavedNote\\(\\{[^)]*autoHoldEnabled: ${v}\\.auto_hold_enabled`),
      )
      //: 화면이 글자를 짓지 않는다 — 그 칸을 그대로 넘길 뿐이다.
      expect(b).not.toMatch(/autoHoldEnabled:\s*(true|false)/)
    })

    it(`${n} 은 그 고지를 **자동보유선 배지 위**에 적는다 — 엔진이 보는 순서다`, () => {
      //: 종가청산 분기(`:4595`)가 물타기(`:4608`)·자동보유선(`:4618`)보다 먼저다.
      //:   그래서 자동보유선을 켠 전략에도 이 고지가 참이다 — 셋이 같은 순서로 세운다.
      //:   `AutoHoldBadge` 가 두 번 서는 화면(`ScheduledStrategyPanel` 은 예약·일시정지
      //:   카드에 각각 있다)에서도, 「고지 다음에 오는 첫 배지」가 바로 그 배지여야 한다.
      expect(compact(read(n))).toMatch(/sellAtCloseSavedNote\(.{0,400}?<AutoHoldBadge/)
    })
  }

  it('예약매매 패널은 **일시정지·종료 목록에는 안 건다** — 멈춘 전략은 마감에 아무것도 안 팔린다', () => {
    const c = compact(read('ScheduledStrategyPanel'))
    //: ★0픽셀인 줄을 «그래도 걸어 두기» 가 왜 틀린가★ `paused_items` 는 전부
    //:   `status === 'paused'` 라 그 한 벌이 언제나 침묵한다 — 걸어도 영원히 0픽셀인
    //:   죽은 줄이다. 그리고 그게 옳다: 멈춘 전략은 엔진이 집지 않으니 마감 시각에
    //:   아무것도 팔지 않는다. 「마감에 청산됩니다」를 적으면 거짓이다(§178).
    //:   그래서 이 화면에서 그 고지를 부르는 자리는 **도는 카드 한 곳뿐**이어야 한다.
    expect(c.match(/sellAtCloseSavedNote\(/g) ?? []).toHaveLength(1)
    //: 그 한 곳이 «도는 카드» 임을 못 박는다 — 고지보다 `active_items.map` 이 먼저,
    //:   `paused_items.map` 이 나중에 온다.
    const i = c.indexOf('sellAtCloseSavedNote(')
    expect(c.indexOf('active_items.map(')).toBeGreaterThan(-1)
    expect(c.indexOf('active_items.map(')).toBeLessThan(i)
    expect(c.indexOf('paused_items.map(')).toBeGreaterThan(i)
  })

  it('상세가 적는 한 줄은 목록과 **한 글자도 다르지 않다**', () => {
    //: 같은 전략을 목록에서 보고 상세로 들어온 고객이 다른 문장을 읽으면, 어느 쪽이
    //:   맞는지 판단할 근거가 없다. 두 자리가 부르는 함수가 같은 하나임을 못 박는다.
    const held = sellAtCloseSavedNote({
      sellAtClose: true,
      assetClass: 'stock',
      status: 'entered',
      closeTimeKst: '15:10',
      cutLabel: '보유선',
    })
    expect(held).toContain('15:10')
    expect(held).toContain('위 목표선·보유선')
    //: 이름을 안 넘기면 「손절선」으로 적는다 — 두 화면이 같은 기본값을 쓴다.
    expect(
      sellAtCloseSavedNote({ sellAtClose: true, assetClass: 'stock', status: 'entered' }),
    ).toContain('위 목표선·' + SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL)
  })

  it('상세는 끝난 전략·안 쓰는 전략·구버전 서버에 **0픽셀**이다', () => {
    const base = { sellAtClose: true, assetClass: 'stock', closeTimeKst: '15:20' }
    //: 별도 문을 내지 않는 근거 — 그 한 벌이 `pending_entry`·`entered` 만 보고
    //:   나머지는 스스로 침묵한다. 이웃 줄들의 `TERMINAL_STATUS` 다섯을 다 센다.
    for (const status of ['exited', 'expired', 'cancelled', 'paused', 'failed']) {
      expect(sellAtCloseSavedNote({ ...base, status })).toBeNull()
    }
    expect(sellAtCloseSavedNote({ ...base, sellAtClose: undefined, status: 'entered' })).toBeNull()
    expect(sellAtCloseSavedNote({ ...base, sellAtClose: false, status: 'entered' })).toBeNull()
  })

  it('상세는 국내주식이 아닌 전략에 **엔진이 무시한다**고 적는다 — 지어낸 청산 0건', () => {
    const note = sellAtCloseSavedNote({
      sellAtClose: true,
      assetClass: 'crypto',
      status: 'entered',
      cutLabel: '손절선',
    })
    //: 저장돼 있어도 엔진은 `asset_class == "stock"` 만 태운다(`:4595`).
    expect(note).toContain('돌지 않습니다')
  })
})
