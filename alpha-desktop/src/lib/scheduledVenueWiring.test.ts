/**
 * 「이 전략이 어느 거래소로 **몇 시까지** 주문을 내는가」를 그 전략을 그리는 PC 화면
 * 전부가 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵛⁿᵘˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `recursiveCycleWiring.test.ts`·`scheduledRowDeadWiring.test.ts`
 * 와 **같은 부류**다 — 「판정·문구는 진작부터 있었고 부르는 곳이 모자랐다」.
 * `scheduledVenueText`·`scheduledVenueLine` 은 2026-09-11 부터 PC 에 있었고
 * `ScheduledStrategyPanel`(예약매매 패널)의 `VenueRow` 하나만 불렀다. 그런데 같은
 * 전략을 그리는 PC 화면은 **둘**이다 — 매매화면 '전략' 탭 목록(`StrategyRunList`)은
 * `venue` grep **0건** 이라, 상태바가 15:30 부터 「장 마감」이라 적는 동안에도
 * 20:00 까지 주문을 내는 `auto` 전략을 고객이 여기서 가릴 자리가 0곳이었다
 * (폰 카드는 적고 있었다). 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록이다.
 *
 * ★셋째가 2026-10-03 에 늘었다 (조각 ᵈʳᵛ-ᵈᵉᵃᵈᵈᵉᵗ 의 ㊁)★ 같은 탭의 전략 **상세**
 * (`StrategyPanel`)도 같은 전략을 그리면서 배지·진입 현황·회차·목표선·⛔·⊘ 까지
 * 적는데 `scheduledVenue` grep **0건** 이었다 — 같은 전략을 바로 옆 「전략」 목록에서
 * 보면 「거래소 … 평일 08:00~20:00 접수」가 섰는데 종목 탭을 눌러 상세로 보면
 * **사라졌다**. 형제 `scheduledRowDeadWiring`·`scheduledRowLiveOrderWiring` 이 같은
 * 파일에서 같은 이유로 셋째를 늘린 것과 같은 꼴이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledVenueText, scheduledVenueLine } from './scheduledVenue'

/** 예약 전략 하나를 그리는 PC 화면 셋. 셋 다 같은 사실을 같은 글자로 말해야 한다. */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList', 'StrategyPanel'] as const

/**
 * 그 화면이 **한 전략을 담아 둔 변수** 이름. 목록 둘은 줄마다 도는 `s` 고,
 * 상세는 지금 고른 하나(`selected`)다. 한 전략의 두 칸(`asset_class`·`venue`)을
 * **그대로** 넘기는지 보려고 적는다 — 한쪽만 다른 전략에서 가져오면 다른 전략의
 * 시간표를 적게 된다.
 */
const VAR: Record<(typeof FILES)[number], string> = {
  ScheduledStrategyPanel: 's',
  StrategyRunList: 's',
  StrategyPanel: 'selected',
}

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('거래소·접수 시간대 — 그 전략을 그리는 PC 화면 셋이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledVenue'")
      expect(b).toContain('scheduledVenueText(')
    })

    it(`${n} 은 그 한 줄도 같은 한 벌로 짓는다`, () => {
      const b = body(read(n))
      expect(b).toContain('scheduledVenueLine(')
      //: 시간표를 화면에서 다시 적으면 백엔드 `app/core/venues.py` 가 바뀌어도
      //:   한쪽만 따라가 두 화면이 서로 다른 시각을 말한다.
      expect(b).not.toContain('09:00~15:30')
      expect(b.replace(/nxt\/auto 08:00~20:00/g, '')).not.toContain('08:00~20:00')
      expect(b).not.toContain('한국거래소(KRX)')
      expect(b).not.toContain('자동 라우팅(SOR)')
    })

    it(`${n} 은 자산군·구버전 서버 판정을 스스로 하지 않는다`, () => {
      const b = body(read(n))
      //: `asset_class !== 'stock'` 을 화면이 따로 세면 판정이 두 벌이 된다 —
      //:   `scheduledVenueText` 첫 줄이 이미 그 문이다.
      expect(b).not.toMatch(/asset_class\s*!==\s*'stock'[\s\S]{0,120}?venue/)
      //: 한 전략의 **두 칸을 그대로** 넘긴다(상세는 `selected`, 나머지는 `s`).
      //:   한쪽만 다른 전략에서 가져오면 다른 전략의 시간표를 적게 된다.
      expect(b).toContain(`scheduledVenueText(${VAR[n]}.asset_class, ${VAR[n]}.venue)`)
    })
  }

  it('StrategyRunList 는 이웃 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    //: 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다. 그 문 밖에서
    //:   말하면 다시 주문할 일이 없는 줄에 현재형 「접수」가 서서, 지나간 일을
    //:   지금 일처럼 적게 된다(§178 · 폰 카드가 적어 둔 것과 같은 까닭).
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{\s*\n\s*const v = scheduledVenueText\(/,
    )
  })

  it('StrategyRunList 는 **읽기 한 줄**만 덧붙였다 — 거래소를 바꾸는 길은 0개다', () => {
    const b = body(read('StrategyRunList'))
    //: 패널의 `VenueRow` 는 `<select>` 로 `retargetScheduledVenue` 를 부르는데,
    //:   그 길은 비회원 증권사에서 전략을 죽일 수 있어 묻는 절차(`scheduledRowNxtNote`)가
    //:   딸려 있다. 그 절차 없이 바꾸는 칸이 이 목록에 생기면 안 된다.
    expect(b).not.toContain('retargetScheduledVenue')
    expect(b).not.toContain('scheduledVenueEditChoices')
    expect(b).not.toContain('ScheduledVenueId')
  })

  it('StrategyPanel 은 **끝나지 않은 전략에만** 말한다 — 청산·만료·취소엔 0픽셀', () => {
    const b = body(read('StrategyPanel'))
    //: 이 상세는 청산된 전략도 계속 열어 보여준다(평가손익이 실현손익으로 바뀐다).
    //:   그 회에 「평일 08:00~20:00 접수」를 적으면 다시 주문할 일이 없는 전략에
    //:   현재형을 적는 것이 된다(§178). 이 집합은 목록이 이 줄에 쓰는
    //:   `scheduledGroup(...) === 'active'` 와 같은 다섯이고, 같은 패널의 이웃
    //:   네 줄(반복 회차·매수상한·하락 트리거·트레일링)이 쓰는 문과 **같은 하나**다.
    const at = b.indexOf('const v = scheduledVenueText(selected.asset_class')
    expect(at).toBeGreaterThan(-1)
    const gate = b.slice(Math.max(0, at - 160), at)
    expect(gate).toContain('!TERMINAL_STATUS.has(selected.status)')
  })

  it('StrategyPanel 도 **읽기 한 줄**만 덧붙였다 — 거래소를 바꾸는 길은 0개다', () => {
    const b = body(read('StrategyPanel'))
    //: 목록과 같은 까닭이다 — 묻는 절차(`scheduledRowNxtNote`) 없이 바꾸는 칸이
    //:   생기면 비회원 증권사 계좌에서 전략이 영구 정지될 수 있다.
    expect(b).not.toContain('retargetScheduledVenue')
    expect(b).not.toContain('scheduledVenueEditChoices')
    expect(b).not.toContain('ScheduledVenueId')
  })

  it('StrategyPanel 은 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('StrategyPanel'))
    //: ⛔·⊘ 와 반복 회차 줄은 앞선 조각들이 세운 것이다. 이 조각이 그 자리를
    //:   건드렸으면 같은 상세가 다른 사실을 잃는다.
    expect(b).toContain('scheduledRowDeadNotice(')
    expect(b).toContain('scheduledRowLiveOrderNote(')
    expect(b).toContain('recursiveCycleNote(')
    expect(b).toContain('<AutoHoldBadge s={selected} />')
  })

  it('StrategyPanel 은 그 줄을 ⛔·⊘ 보다 **뒤에** 둔다 — 더 센 사실이 먼저다', () => {
    const b = body(read('StrategyPanel'))
    const venue = b.indexOf('const v = scheduledVenueText(selected.asset_class')
    expect(venue).toBeGreaterThan(-1)
    //: ⛔(계좌가 안 붙어 감시조차 못 함)·⊘(조건이 맞아도 주문 미전송)는 「몇 시까지
    //:   접수하는가」를 무의미하게 만드는 사실이다 — 패널·목록의 순서와 같다.
    expect(venue).toBeGreaterThan(b.indexOf('{deadNote && ('))
    expect(venue).toBeGreaterThan(b.indexOf('{liveOrderNote && ('))
    //: 「몇 바퀴 더」 바로 다음이다(목록도 그 순서다).
    expect(venue).toBeGreaterThan(b.indexOf('recursiveCycleNote('))
  })

  it('StrategyRunList 는 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('StrategyRunList'))
    expect(b).toContain('<AutoHoldBadge s={s} />')
    expect(b).toContain('recursiveCycleNote(')
    expect(b).toContain('scheduledRowDeadNotice(')
    expect(b).toContain('{!!s.instance_notice && (')
  })
})

describe('판정 한 벌 — 이 배선이 참이 되는 조건', () => {
  it('값이 없거나 빈 값이면 `auto` 다 — 엔진과 같은 규칙', () => {
    const v = scheduledVenueText('stock', null)
    expect(v && scheduledVenueLine(v))
      .toBe('자동 라우팅(SOR) · 평일 08:00~20:00 접수 · 증시 휴장일 제외')
  })

  it('`krx` 로 좁혀 둔 전략은 15:30 까지라고 적는다', () => {
    const v = scheduledVenueText('stock', 'krx')
    expect(v && scheduledVenueLine(v))
      .toBe('한국거래소(KRX) · 평일 09:00~15:30 접수 · 증시 휴장일 제외')
  })

  it('국내주식이 아니면 한 글자도 안 적는다 — 없는 장을 열어 주지 않는다', () => {
    expect(scheduledVenueText('crypto', 'auto')).toBeNull()
    expect(scheduledVenueText('us_stock', 'auto')).toBeNull()
  })

  it('구버전 서버가 필드를 안 주면 침묵한다(§178)', () => {
    expect(scheduledVenueText('stock', undefined)).toBeNull()
  })
})
