// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  stockPriceLabel,
  PRICE_BAND_LABEL,
  PRICE_BAND_LABEL_MARKET_CLOSED,
  PRICE_BAND_TITLE_MARKET_CLOSED,
  PRICE_BAND_TITLE_PRE_OPEN,
  PRICE_BAND_TITLE_DAILY_CLOSE,
  PRICE_SOURCE_FDR_DAILY,
} from './stockPriceLabel'
import { MARKET_CLOSED_ACTION } from './balanceSummaryState'

describe('stockPriceLabel — 장 마감 갈래만 이름표를 바꾼다', () => {
  it('국내주식 · 마감 · 브리지 살아 있음 → 「마지막 시세」 + 설명', () => {
    const r = stockPriceLabel({ assetClass: 'stock', marketClosed: true, bridgeReason: null })
    expect(r.kind).toBe('market_closed')
    expect(r.text).toBe(PRICE_BAND_LABEL_MARKET_CLOSED)
    expect(r.title).toBe(PRICE_BAND_TITLE_MARKET_CLOSED)
  })

  it('마감이어도 잔고를 못 읽은 사유가 no_data·deposit_missing 이면 여전히 마감으로 말한다', () => {
    for (const reason of ['no_data', 'deposit_missing'] as const) {
      expect(stockPriceLabel({ assetClass: 'stock', marketClosed: true, bridgeReason: reason }).kind)
        .toBe('market_closed')
    }
  })

  // ★모순되는 지시를 하지 않는다★ 표식은 마지막으로 성공한 응답의 것이라
  //   브리지가 죽은 뒤에도 true 로 남는다 — 그 회에는 종전 그대로여야 한다.
  it('브리지가 죽었거나 키움 로그인이 안 된 회에는 종전 「현재가」 그대로', () => {
    for (const reason of ['bridge_down', 'not_connected'] as const) {
      const r = stockPriceLabel({ assetClass: 'stock', marketClosed: true, bridgeReason: reason })
      expect(r.kind).toBe('live')
      expect(r.text).toBe(PRICE_BAND_LABEL)
      expect(r.title).toBeNull()
    }
  })

  it('장중(false)·표식 없음(null·미전달)은 종전 그대로', () => {
    expect(stockPriceLabel({ assetClass: 'stock', marketClosed: false }).text).toBe(PRICE_BAND_LABEL)
    expect(stockPriceLabel({ assetClass: 'stock', marketClosed: null }).text).toBe(PRICE_BAND_LABEL)
    expect(stockPriceLabel({ assetClass: 'stock' }).text).toBe(PRICE_BAND_LABEL)
    expect(stockPriceLabel({}).text).toBe(PRICE_BAND_LABEL)
  })

  // ★FID 215 는 KRX 것이다★ 미국장·코인에 갖다 붙이면 없는 사실을 만드는 것이다.
  it('미국주식·미설정(코인 포함)에는 마감을 말하지 않는다', () => {
    expect(stockPriceLabel({ assetClass: 'us_stock', marketClosed: true }).text).toBe(PRICE_BAND_LABEL)
    expect(stockPriceLabel({ assetClass: null, marketClosed: true }).text).toBe(PRICE_BAND_LABEL)
    expect(stockPriceLabel({ assetClass: 'us_stock', marketClosed: true }).title).toBeNull()
  })

  it('어휘를 두 벌로 만들지 않는다 — 뒤 토막은 잔고·호가가 쓰는 그 한 벌이다', () => {
    expect(PRICE_BAND_TITLE_MARKET_CLOSED.endsWith(MARKET_CLOSED_ACTION)).toBe(true)
  })

  // ★「종가」라고 단정하지 않는다★ 마감 뒤에도 시간외 체결이 실시간으로 들어올 수 있어
  //   출처가 하나가 아니다 — 우리가 아는 만큼만 말한다(§178).
  it('단정하는 말(종가·정지)을 쓰지 않는다', () => {
    expect(PRICE_BAND_LABEL_MARKET_CLOSED).not.toContain('종가')
    expect(PRICE_BAND_TITLE_MARKET_CLOSED).not.toContain('종가')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ — 개장 **전**
//
// 브리지는 FID 215 의 `4`/`8`/`9` 만 `market_closed=True` 로 접고 `0`(장시작전)은
// 아무 데도 싣지 않았다. 개장 전에는 TR 이 그대로 나가 `marketClosed` 가 `false` 라
// 위 갈래에 한 번도 걸리지 않았고, 화면은 직전 정규장이 남긴 값을 「현재가」라 불렀다.
// ─────────────────────────────────────────────────────────────────────────────
describe('stockPriceLabel — 개장 전 갈래', () => {
  it('국내주식 · 개장 전 → 「마지막 시세」 + 개장 전 설명', () => {
    const r = stockPriceLabel({ assetClass: 'stock', marketClosed: false, marketSession: 'pre_open' })
    expect(r.kind).toBe('pre_open')
    expect(r.text).toBe(PRICE_BAND_LABEL_MARKET_CLOSED)
    expect(r.title).toBe(PRICE_BAND_TITLE_PRE_OPEN)
  })

  // ★새 이름표를 만들지 않았다★ 값의 정체는 두 회 모두 「마지막 시세」로 같다 —
  //   갈리는 것은 **왜 그런가**뿐이다.
  it('이름표는 마감 갈래와 같은 글자이고 설명만 다르다', () => {
    const pre = stockPriceLabel({ assetClass: 'stock', marketSession: 'pre_open' })
    const closed = stockPriceLabel({ assetClass: 'stock', marketClosed: true })
    expect(pre.text).toBe(closed.text)
    expect(pre.title).not.toBe(closed.title)
  })

  it('장중·마감·표식 없음은 개장 전이라 말하지 않는다', () => {
    for (const session of ['open', 'closed', null] as const) {
      expect(stockPriceLabel({ assetClass: 'stock', marketClosed: false, marketSession: session }).kind)
        .toBe('live')
    }
  })

  // ★「끝났다」가 「아직 안 시작했다」보다 강한 사실이다★ 두 표식은 같은 응답에서
  //   오지만 구간은 신호가 와야 바뀌므로 어긋난 회가 있을 수 있다.
  it('마감 표식이 켜져 있으면 구간이 pre_open 이어도 마감으로 말한다', () => {
    const r = stockPriceLabel({ assetClass: 'stock', marketClosed: true, marketSession: 'pre_open' })
    expect(r.kind).toBe('market_closed')
    expect(r.title).toBe(PRICE_BAND_TITLE_MARKET_CLOSED)
  })

  // ★모순되는 지시를 하지 않는다★ 마감 갈래와 **같은 규칙**이다 — 구간 표식도
  //   마지막으로 성공한 `/balance` 응답의 것이라 브리지가 죽은 뒤에도 남는다.
  it('브리지가 죽었거나 키움 로그인이 안 된 회에는 종전 「현재가」 그대로', () => {
    for (const reason of ['bridge_down', 'not_connected'] as const) {
      const r = stockPriceLabel({ assetClass: 'stock', marketSession: 'pre_open', bridgeReason: reason })
      expect(r.kind).toBe('live')
      expect(r.text).toBe(PRICE_BAND_LABEL)
      expect(r.title).toBeNull()
    }
  })

  // ★FID 215 는 KRX 것이다★
  it('미국주식·코인(미설정)에는 개장 전을 말하지 않는다', () => {
    expect(stockPriceLabel({ assetClass: 'us_stock', marketSession: 'pre_open' }).kind).toBe('live')
    expect(stockPriceLabel({ assetClass: null, marketSession: 'pre_open' }).kind).toBe('live')
  })

  it('어휘를 두 벌로 만들지 않는다 · 「어제 종가」라고 단정하지 않는다', () => {
    expect(PRICE_BAND_TITLE_PRE_OPEN.endsWith(MARKET_CLOSED_ACTION)).toBe(true)
    expect(PRICE_BAND_TITLE_PRE_OPEN).not.toContain('종가')
    expect(PRICE_BAND_TITLE_PRE_OPEN).not.toContain('어제')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 백로그 조각 ᵒᵇᵏ-c¹ᶜ²ᵃ — PC 는 `price_source` 를 안 읽어, 브리지를 깐 적 없는
// 클라우드 고객이 **마지막 거래일 일봉 종가**를 아무 이름표 없는 「현재가」로 읽었다.
// (폰은 `45ea0cc96` 이 같은 칸으로 초록 「실시세」 배지를 걷어냈다.)
// ─────────────────────────────────────────────────────────────────────────────
describe('stockPriceLabel — 서버가 「일봉 종가」라고 말해 준 회', () => {
  it('국내주식 · price_source=fdr_daily → 「마지막 시세」 + 일봉 종가 설명', () => {
    const r = stockPriceLabel({ assetClass: 'stock', priceSource: PRICE_SOURCE_FDR_DAILY })
    expect(r.kind).toBe('daily_close')
    expect(r.text).toBe(PRICE_BAND_LABEL_MARKET_CLOSED)
    expect(r.title).toBe(PRICE_BAND_TITLE_DAILY_CLOSE)
  })

  // ★이 회차의 핵심★ 브리지 가드는 «낡을 수 있는» 표식을 위한 것이다. 이 칸은 그린
  //   숫자와 같은 응답에서 온 서술이라 낡을 수가 없다 — 가드에 삼켜지면, 정작
  //   브리지가 없어 **항상** 일봉 종가를 받는 클라우드 고객만 아무 말도 못 듣는다.
  it('브리지가 죽었거나 키움 로그인이 안 된 회에도 이 갈래는 말한다', () => {
    for (const reason of ['bridge_down', 'not_connected'] as const) {
      const r = stockPriceLabel({
        assetClass: 'stock', bridgeReason: reason, priceSource: PRICE_SOURCE_FDR_DAILY,
      })
      expect(r.kind).toBe('daily_close')
      expect(r.title).toBe(PRICE_BAND_TITLE_DAILY_CLOSE)
    }
  })

  it('마감·개장 전 표식이 함께 와도 «그 숫자에 대한» 서술이 이긴다', () => {
    expect(stockPriceLabel({
      assetClass: 'stock', marketClosed: true, priceSource: PRICE_SOURCE_FDR_DAILY,
    }).kind).toBe('daily_close')
    expect(stockPriceLabel({
      assetClass: 'stock', marketSession: 'pre_open', priceSource: PRICE_SOURCE_FDR_DAILY,
    }).kind).toBe('daily_close')
  })

  // ★모르면 종전 그대로다(§178)★ 칸이 없는 옛 서버·빈 값·모르는 값에 「실시간 아님」을
  //   씌우면, 브리지 체결가를 받는 고객의 **진짜 실시세**까지 경고를 뒤집어쓴다.
  it('칸 없음 · null · 빈 문자열 · bridge · 모르는 값은 종전 그대로', () => {
    for (const v of [undefined, null, '', '   ', 'bridge', 'kis', 'none', 'FDR_DAILY']) {
      const r = stockPriceLabel({ assetClass: 'stock', priceSource: v })
      expect(r.kind).toBe('live')
      expect(r.text).toBe(PRICE_BAND_LABEL)
      expect(r.title).toBeNull()
    }
  })

  // ★KRX 이야기가 아니다 — 그래도 자산군 문은 그대로 지킨다★ 이 라우트는 국내주식
  //   현재가의 것이고, 미국주식·코인 셀은 애초에 다른 경로로 값을 얻는다.
  it('미국주식·코인(미설정)에는 이 말도 하지 않는다', () => {
    expect(stockPriceLabel({ assetClass: 'us_stock', priceSource: PRICE_SOURCE_FDR_DAILY }).kind)
      .toBe('live')
    expect(stockPriceLabel({ assetClass: null, priceSource: PRICE_SOURCE_FDR_DAILY }).kind)
      .toBe('live')
  })

  // ★말하지 «않는» 것(§178)★
  it('「장이 끝났다」·「브리지를 확인하라」고 하지 않는다', () => {
    for (const word of ['장 마감', '마감되', '브리지', '브릿지', '자동매매']) {
      expect(PRICE_BAND_TITLE_DAILY_CLOSE).not.toContain(word)
    }
    // 이 갈래는 서버가 직접 말해 준 회라 「종가」가 **사실**이다 — 위 두 갈래와 다르다.
    expect(PRICE_BAND_TITLE_DAILY_CLOSE).toContain('일봉 종가')
  })

  it('값은 백엔드·폰과 한 벌이다', () => {
    expect(PRICE_SOURCE_FDR_DAILY).toBe('fdr_daily')
  })
})

// 순수함수만 본다 — 호출부가 실제로 넘기는지는 소스로 못질한다
// (`stockOrderbookState.test.ts` 가 `serverNotice` 에 박은 것과 같은 못).
describe('★멀티호가 셀이 서버가 말한 현재가 출처를 실제로 넘긴다★', () => {
  const src = () =>
    readFileSync(resolve(__dirname, '..', 'components', 'trading', 'MultiOrderbook.tsx'), 'utf-8')

  it('멀티호가 셀(MultiOrderbook.tsx)이 넘긴다', () => {
    expect(src()).toContain('priceSource: ob.price_source')
  })

  // ★이제 넓은 호가창도 넘긴다(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹ — 닫았다)★ 안 넘겼던 이유는
  //   밴드 숫자가 store 의 `selectedStock.price` 라 출처를 몰랐기 때문이다. store 에
  //   그 숫자와 **짝인** 출처 칸(`selectedStockPriceSource`)이 생겨 전제가 바뀌었다.
  it('넓은 호가창(OrderBook.tsx)이 store 의 출처 칸을 넘긴다', () => {
    const wide = readFileSync(
      resolve(__dirname, '..', 'components', 'trading', 'OrderBook.tsx'), 'utf-8')
    expect(wide).toContain('priceSource: selectedStockPriceSource')
  })

  // ★그 칸이 «채워지는» 자리도 함께 못질한다★ 넓은 호가창이 읽기만 하고 아무도 안
  //   채우면 이 갈래는 영영 안 뜬다 — 더블클릭이 숫자와 서술을 **짝으로** 넘겨야 한다.
  it('멀티호가 셀 더블클릭이 숫자와 «함께» 출처를 넘긴다', () => {
    expect(src()).toContain('}, quote.priceSource)}')
    expect(src()).toContain('priceSource: ob.price_source ?? null')
  })
})
