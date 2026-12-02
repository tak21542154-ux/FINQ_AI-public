/**
 * 「증권사가 **접수만** 했고 체결은 아직 확인 안 됐다」를 그 전략을 그리는 PC 화면들이
 * 다 갈라 적는지 — 배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 「판정이 틀렸다」가 아니라 **「그 칸을 아예 안 읽었다」**
 * 였다 — 전략 상세(`StrategyPanel`)는 `grep entry_fill_confirmed` ★0건★ 이라 판정이
 * `avgPrice > 0` 하나였고, 접수만 된 회도 초록 「✓ 체결」 로 단정해 그렸다. 순수 시험은
 * 「안 읽는 화면」을 영원히 못 잡는다(함수를 안 부르니 빨강이 날 자리가 없다).
 *
 * ★왜 이 단정이 네 칸을 거짓으로 만드나★ 접수만 된 회의 `entry_fill_price` 는 그 시점
 * 현재가를 **가정한 값**이고(서버 DTO 머리말), 이 상세가 그 값으로 평단·목표선·손절
 * 예상가·손익을 그린다. 즉 한 칸의 단정이 네 칸의 숫자를 거짓으로 만든다(§178).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ENTRY_FILL_PENDING_AVG_NOTE,
  ENTRY_FILL_PENDING_BADGE,
  ENTRY_FILL_PENDING_DERIVED_NOTE,
  ENTRY_FILL_PENDING_HINT,
  ENTRY_FILL_PENDING_PREFIX,
} from './entryFillPending'

/**
 * 이 사실을 갈라 적는 PC 화면 셋 — 그리고 각 화면이 전략 객체를 받는 **변수 이름**.
 * 목록·패널은 `map((s) => …)` 안이라 `s` 지만, 상세는 한 번에 한 전략만 그려 `selected` 다.
 *
 * ★`StrategyRunList` 가 2026-10-07 에 들어왔다(조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐˡˢᵗ)★ 매매화면을 열면
 * **가장 먼저 보이는** 목록인데 `grep entry_fill_confirmed` ★0건★ 이라 판정이
 * `s.entry_fill_price > 0` 하나였다 — 접수만 된 회도 초록 「✓ 체결」 과 「100 @ 73,500원」
 * 으로 단정해, 그 줄을 읽은 고객이 샀다고 믿고 창을 닫았다.
 */
const WIRED = [
  { name: 'ScheduledStrategyPanel', recv: 's' },
  { name: 'StrategyPanel', recv: 'selected' },
  { name: 'StrategyRunList', recv: 's' },
] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('진입 체결 미확정 — PC 예약매매 패널·전략 상세가 잣대 한 벌을 쓴다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 서버가 실어 준 그 칸을 읽는다`, () => {
      expect(body(read(n))).toContain(`${recv}.entry_fill_confirmed`)
    })

    it(`${n} 은 판정을 화면에서 손으로 쓰지 않는다 — \`entryFillPending\` 한 벌이다`, () => {
      //: `=== false` 를 화면마다 따로 쓰면 한쪽이 `!confirmed` 로 바뀌는 날
      //:   구버전 서버(`undefined`)의 회가 통째로 「접수됨」 으로 넘어간다.
      //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ) — 부르는 이름이 ⟪둘⟫ 이 됐다★ 「접수됨」 과
      //:   ⟪체결은 알고 가격만 모른다⟫ 를 가르게 되면서, 「보유 중」 으로 읽히는 자리는
      //:   `entryFillQtyPending(확정, 출처)` 를 쓴다. 둘 다 **그 한 벌의 함수**이므로
      //:   여기서는 ⟪둘 중 하나를 부르는가⟫ 와 ⟪손으로 안 쓰는가⟫ 를 같이 센다.
      const b = body(read(n))
      const wired =
        b.includes(`entryFillPending(${recv}.entry_fill_confirmed)`)
        || b.includes(`entryFillQtyPending(${recv}.entry_fill_confirmed, ${recv}.entry_fill_source)`)
      expect(wired).toBe(true)
      expect(b).not.toContain(`${recv}.entry_fill_confirmed === false`)
      expect(b).not.toContain(`!${recv}.entry_fill_confirmed`)
    })

    it(`${n} 은 서버가 실어 준 **출처** 칸도 읽는다 — 이 칸을 읽는 화면이 0곳이었다`, () => {
      //: ★이 결함의 꼴이 그것이었다(2026-10-09 · 조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ)★ 서버는
      //:   `entry_fill_source` 를 2026-09 부터 줄마다 실어 보냈는데
      //:   (`routes/scheduled_strategy.py:299`) PC·폰 컴포넌트 전체 grep 이 ★0건★
      //:   이었다 — 잔고 교차확인으로 **이미 산 것을 아는** 회까지 「접수됨」 이었다.
      expect(body(read(n))).toContain(`${recv}.entry_fill_source`)
    })

    it(`${n} 은 글자를 화면에서 짓지 않는다 — 글자도 그 한 벌에서 온다`, () => {
      const b = body(read(n))
      expect(b).not.toContain(`'${ENTRY_FILL_PENDING_BADGE}`)
      expect(b).not.toContain(`>${ENTRY_FILL_PENDING_BADGE} `)
      expect(b).not.toContain(ENTRY_FILL_PENDING_HINT)
    })
  }

  it('전략 상세는 「✓ 체결」 을 손으로 박아 두지 않는다 — 그것이 이 결함의 꼴이었다', () => {
    const b = body(read('StrategyPanel'))
    expect(b).not.toContain('✓ 체결')
    expect(b).toContain('entryFillBadgeText(selected.entry_fill_confirmed, selected.entry_fill_source)')
  })

  it('전략 상세는 접수만 된 회의 가격을 「@ 」 로 단정하지 않는다', () => {
    //: 가격 앞 글자를 상수로 고르지 않고 `@ ` 를 박아 두면, 가정값이 체결가와
    //:   한 글자도 다르지 않게 보인다.
    const b = body(read('StrategyPanel'))
    expect(b).toContain('entryFillAtText(selected.entry_fill_confirmed)')
  })

  it('전략 상세는 접수만 된 회에 초록 점을 찍지 않는다 — 「보유 중」 으로 읽힌다', () => {
    //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ) — 가르는 잣대가 더 좁아졌다★ 이 점은 「체결돼서
    //:   보유 중」 으로 읽힌다. 잔고 교차확인·체결폴링·대사로 **체결이 확정된** 회는
    //:   주식이 실제로 들어와 있으므로 그 회에 점을 빼면 그것이 거짓이 된다 —
    //:   그래서 ⟪샀는지 자체를 모르는⟫ 회(`entryFillQtyPending`)에만 뺀다.
    const b = body(read('StrategyPanel')).replace(/\s+/g, ' ')
    expect(b).toContain('isEntered && !entryQtyPending &&')
    expect(b).not.toContain('isEntered && !entryPending &&')
  })

  it('「전략」 목록은 「✓ 체결」 을 손으로 박아 두지 않는다 — 그것이 이 결함의 꼴이었다', () => {
    //: 이 줄은 매매화면을 열면 가장 먼저 보이는 자리다. 여기서 단정하면 고객은
    //:   상세를 열어 보지도 않고 창을 닫는다.
    const b = body(read('StrategyRunList'))
    expect(b).not.toContain('✓ 체결')
    expect(b).toContain('entryFillBadgeText(s.entry_fill_confirmed, s.entry_fill_source)')
  })

  it('「전략」 목록은 접수만 된 회의 가격을 「@ 」 로 단정하지 않는다', () => {
    const b = body(read('StrategyRunList'))
    expect(b).toContain('entryFillAtText(s.entry_fill_confirmed)')
    //: 종전 꼴(`'@ '` 를 박아 둔 삼항)이 남아 있으면 가정값이 체결가와 한 글자도
    //:   다르지 않게 보인다.
    expect(b).not.toContain("} @ ` : '@ '")
  })
})

/**
 * 「평단」 칸을 **따로 그리는** PC 화면 둘 — 그리고 그 칸에 넘기는 가격 식.
 *
 * ★배지를 갈라 적게 됐는데 평단 칸이 다시 단정했다(2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵃᵛᵍ)★
 * 두 화면 다 `진입 현황` 줄은 「접수됨 (체결 확인 중)」 으로 갈라 적으면서, 몇 줄 아래
 * 「평단」 칸은 `entry_fill_confirmed` 를 **0건** 읽고 같은 가정값을 평단으로 단정해
 * 찍었다(상세는 `font-bold`). **한 화면이 한 값을 두 가지로** 말한 꼴이다 — 나중에
 * 서버가 진짜 체결가로 되쓰면 그 수가 말없이 바뀐다(§178).
 *
 * ★예약매매 패널은 이 목록에 없다★ `grep entry_fill_price` 3건이 전부 배지 줄이고
 * 「평단」 칸을 아예 안 그린다 — 없는 칸을 재지 않는다.
 * ★폰도 0파일이다★ `alpha-mobile/app/(tabs)/scheduled.tsx` 는 「평단」 칸 없이 체결
 * 줄 하나만 그리고, 그 줄은 2026-09 부터 「약 」 을 붙여 왔다(이 「약 」 의 출처다).
 */
const AVG_WIRED = [
  { name: 'StrategyPanel', recv: 'selected', price: 'avgPrice' },
  { name: 'StrategyRunList', recv: 's', price: 's.entry_fill_price' },
] as const

/** 줄바꿈·들여쓰기를 지운 본문 — 객체 인자가 여러 줄에 걸쳐 있어도 한 꼴로 센다. */
const flat = (s: string) => body(s).replace(/\s+/g, '')

describe('「평단」 칸도 «접수만 됐다» 를 단정하지 않는다', () => {
  for (const { name: n, recv, price } of AVG_WIRED) {
    it(`${n} 의 평단 칸은 잣대 한 벌로 「약 」 을 고른다`, () => {
      //: 이 칸은 「@ 」 를 안 쓰는 자리라 `entryFillAtText` 가 안 맞는다. 접두사를
      //:   화면에서 삼항으로 손수 쓰면 네 화면이 다섯 가지로 말하기 시작한다.
      expect(flat(read(n))).toContain(
        `entryFillAvgPrefix({entryFillConfirmed:${recv}.entry_fill_confirmed,entryFillPrice:${price},})`,
      )
    })

    it(`${n} 의 평단 칸은 확정 전임을 한 문장으로도 말한다`, () => {
      expect(flat(read(n))).toContain(
        `entryFillAvgNote({entryFillConfirmed:${recv}.entry_fill_confirmed,entryFillPrice:${price},})`,
      )
    })

    it(`${n} 의 평단 칸은 확정 전 값을 확정 색으로 찍지 않는다`, () => {
      //: 글자만 「약 」 으로 바꾸고 색을 그대로 두면, 옆 칸들과 같은 밝기라
      //:   훑어보는 고객에게는 한 글자 차이가 안 보인다.
      const f = flat(read(n))
      expect(f).toContain(
        `entryFillAvgPending({entryFillConfirmed:${recv}.entry_fill_confirmed,entryFillPrice:${price},})`,
      )
      expect(f).toContain("?'text-slate-400'")
    })

    it(`${n} 은 「약 」·그 한 문장을 화면에서 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain(`'${ENTRY_FILL_PENDING_PREFIX}'`)
      expect(b).not.toContain(ENTRY_FILL_PENDING_AVG_NOTE)
    })
  }

  it('전략 상세의 평단 칸은 꼬리말을 줄로 붙이지 않는다 — 고정 300px 의 반폭이다', () => {
    //: 그 칸은 `grid-cols-2` 안이라 145% 에서 72px 까지 줄어든다(화면 머리말의
    //:   실측). `(체결 확인 중)` 을 아래 줄에 두면 패널이 조용히 가로 스크롤된다 —
    //:   그래서 한 문장은 `title` 로 간다. 이 시험은 그 선택이 되돌려지는 것을 막는다.
    const avgBlock = body(read('StrategyPanel')).split('평단')[1]?.slice(0, 900) ?? ''
    expect(avgBlock).not.toContain(ENTRY_FILL_PENDING_HINT)
    expect(avgBlock).toContain('title={entryFillAvgNote(')
  })
})

/**
 * 「평단」 은 갈라 적게 됐는데 **그 평단으로 곱해 만든 수들**은 확정 글씨로 섰다
 * (2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵈʳᵛ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함도 「판정이 틀렸다」가 아니라 **「그 상자가 아무 말도
 * 안 했다」** 다 — 순수 시험은 부르지 않는 함수의 침묵을 영원히 못 잡는다.
 *
 * ★어느 화면이 대상인가 — 상세 하나다★ 「전략」 목록(`StrategyRunList`)의 목표·손절은
 * **퍼센트**를 찍는다(`exitSavedTpPctText`·`exitSavedCutPctText` — 평단과 무관) ·
 * 예약매매 패널은 그 칸을 아예 안 그린다 · 폰은 목표·손절을 **가격으로 안 그린다**.
 * 없는 칸을 재지 않는다.
 */
describe('전략 상세 — 확정 전 평단으로 셈한 수들에 한 줄을 세운다', () => {
  const panel = () => body(read('StrategyPanel'))

  it('그 한 줄을 잣대 한 벌에서 가져온다 — 화면에서 짓지 않는다', () => {
    expect(panel()).toContain('entryFillDerivedNote({')
    expect(panel()).not.toContain(ENTRY_FILL_PENDING_DERIVED_NOTE)
  })

  it('꾸며진 네 수를 **그 함수에 세어 넘긴다** — 하나라도 빠지면 침묵 판정이 어긋난다', () => {
    //: 넷이 전부 `—` 인 회에 이 줄만 서면 **없는 수를 가리키는 경고**가 된다.
    //:   그래서 상자에 실제로 찍히는 파생값 넷을 그대로 넘겨 세게 한다.
    expect(flat(read('StrategyPanel'))).toContain(
      'derived:[targetPrice,cutPrice,profit,profitRate]',
    )
  })

  it('판정은 평단 칸과 같은 칸을 읽는다 — `avgPrice` 와 그 `confirmed` 다', () => {
    expect(flat(read('StrategyPanel'))).toContain(
      'entryFillDerivedNote({entryFillConfirmed:selected.entry_fill_confirmed,entryFillPrice:avgPrice,',
    )
  })

  it('청산된 회에는 세우지 않는다 — 그 회의 손익은 평단을 안 거친다(§178)', () => {
    //: `exited` 면 평가손익·수익률이 `realized_pnl`·`realized_pnl_pct` 로 바뀐다 —
    //:   안 꾸민 수를 꾸몄다고 적으면 안 된다. 그 수의 미확정은 `exitPnlNote` 가 맡는다.
    expect(flat(read('StrategyPanel'))).toContain(
      "constentryDerivedNote=selected.status==='exited'?null:entryFillDerivedNote({",
    )
  })

  it('그 한 줄은 꾸며진 수들 **아래**, 같은 상자 안에 선다', () => {
    //: 상자 밖으로 나가면 어느 수를 가리키는 말인지 잃고, 목표·손절 줄 위에 서면
    //:   아직 안 읽은 수를 가리킨다. 목표·손절 줄 다음이 그 상자의 마지막이다.
    const f = flat(read('StrategyPanel'))
    const cut = f.indexOf('{cutLabel}')
    const note = f.indexOf('{entryDerivedNote&&(')
    expect(cut).toBeGreaterThan(0)
    expect(note).toBeGreaterThan(cut)
    //: 그 사이에 새 상자가 열리지 않았는지 — 이 둘은 같은 상자의 이웃이다.
    expect(f.slice(cut, note)).not.toContain('bg-navy-800')
  })

  it('칸마다 「약 」 을 더 붙이지 않았다 — 한 상자에 「약」 이 다섯이면 가정을 되레 잃는다', () => {
    //: 그리고 목표·손절은 고정 300px 안 `justify-between` 한 줄에 나란히 서 있어
    //:   접두사 두 개가 그 줄을 넘긴다. 이 시험은 그 선택이 되돌려지는 것을 막는다.
    const f = flat(read('StrategyPanel'))
    for (const call of ['entryFillAvgPrefix({entryFillConfirmed:selected.entry_fill_confirmed,entryFillPrice:targetPrice', 'entryFillAvgPrefix({entryFillConfirmed:selected.entry_fill_confirmed,entryFillPrice:cutPrice']) {
      expect(f).not.toContain(call)
    }
  })
})
