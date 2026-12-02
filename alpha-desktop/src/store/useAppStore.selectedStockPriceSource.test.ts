// ─────────────────────────────────────────────────────────────────────────────
// `selectedStockPriceSource` — 「밴드의 숫자가 어디서 왔나」를 store 가 말하게 한 칸.
// (백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹)
//
// ★무엇을 막는 시험인가★ 멀티호가 셀은 자기 REST 응답의 `current_price` 옆에
// 「마지막 시세 — 마지막 거래일의 일봉 종가입니다」라고 적어 둔다. 그 셀을
// 더블클릭하면 **그 숫자 그대로** 넓은 호가창으로 넘어가는데, 저쪽 밴드는 같은
// 숫자를 「현재가」라 불렀다 — 방금 읽은 경고가 한 번의 더블클릭으로 사라졌다.
//
// ★반대쪽이 더 위험하다★ 그렇다고 출처를 붙들고 있으면, 그 뒤 브리지 WS 체결가가
// 같은 자리를 덮었을 때 **새 숫자에 옛 서술**이 붙는다 — 진짜 실시간 체결가를
// 「일봉 종가」라 부르는 셈이다(§178). 그래서 기본값이 `null` 이고, 그냥 부르는
// 쪽(= WS 갈래 전부)은 이 칸을 **비운다**. 아래 시험이 두 방향을 다 잰다.
// ─────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from './useAppStore'
import { PRICE_SOURCE_FDR_DAILY, stockPriceLabel } from '../lib/stockPriceLabel'

const stock = (price: number) => ({
  code: '005930', name: '삼성전자', price, change: 0, changeRate: 0, volume: 0,
})

describe('selectedStockPriceSource — 숫자와 그 숫자에 대한 서술은 «짝»으로 움직인다', () => {
  beforeEach(() => {
    useAppStore.setState({ selectedStock: null, selectedStockPriceSource: null })
  })

  it('처음에는 비어 있다 — 아무 말도 안 한다', () => {
    expect(useAppStore.getState().selectedStockPriceSource).toBeNull()
  })

  it('출처를 함께 넘기면 그대로 들어간다 (멀티호가 셀 더블클릭 갈래)', () => {
    useAppStore.getState().setSelectedStock(stock(71_000), PRICE_SOURCE_FDR_DAILY)
    expect(useAppStore.getState().selectedStockPriceSource).toBe(PRICE_SOURCE_FDR_DAILY)
  })

  it('★그냥 부르면 비운다 — WS 체결가가 덮은 회에 옛 서술이 남으면 거짓이다★', () => {
    useAppStore.getState().setSelectedStock(stock(71_000), PRICE_SOURCE_FDR_DAILY)
    // 브리지 WS `handleQuote` 는 출처를 안 넘긴다(넘길 것이 없다).
    useAppStore.getState().setSelectedStock(stock(71_500))
    expect(useAppStore.getState().selectedStockPriceSource).toBeNull()
  })

  it('명시적으로 null 을 넘겨도 비운다', () => {
    useAppStore.getState().setSelectedStock(stock(71_000), PRICE_SOURCE_FDR_DAILY)
    useAppStore.getState().setSelectedStock(stock(71_500), null)
    expect(useAppStore.getState().selectedStockPriceSource).toBeNull()
  })

  it('종목을 비워도(null) 서술이 남지 않는다', () => {
    useAppStore.getState().setSelectedStock(stock(71_000), PRICE_SOURCE_FDR_DAILY)
    useAppStore.getState().setSelectedStock(null)
    expect(useAppStore.getState().selectedStockPriceSource).toBeNull()
  })
})

describe('orderBook — 종목이 바뀌면 지난 호가가 한 줄도 안 남아야 한다', () => {
  // ★무엇을 막는 시험인가★ `OrderBook.tsx` 는 `orderBook`(브리지 WS 가 미는 호가)을
  // 선택종목이 바뀌어도 스스로 지우지 않는다 — `AIRecommendations`·`MultiOrderbook`
  // 더블클릭·`PortfolioPanel` 관심종목·`ThemePanel`·`WChartPanel` 다섯 곳이 `setSelectedStock`
  // 만 부르고 `setOrderBook` 으로 지우는 것을 빠뜨렸다(`StockInfoBar` 만 직접 비웠다).
  // 다섯 곳마다 손으로 지우게 하면 또 빠뜨릴 수 있어, `setSelectedStock` 자체가
  // 코드가 바뀔 때만 지우게 옮겼다.
  beforeEach(() => {
    useAppStore.setState({ selectedStock: null, orderBook: { askPrices: [], bidPrices: [] } })
  })

  it('다른 종목으로 바꾸면 지난 호가가 비워진다', () => {
    useAppStore.getState().setSelectedStock(stock(71_000))
    useAppStore.getState().setOrderBook({
      askPrices: [{ price: 71_100, volume: 10 }],
      bidPrices: [{ price: 70_900, volume: 5 }],
    })
    useAppStore.getState().setSelectedStock({ ...stock(0), code: '000660', name: 'SK하이닉스' })
    expect(useAppStore.getState().orderBook).toEqual({ askPrices: [], bidPrices: [] })
  })

  it('같은 종목의 시세 틱(코드 동일)은 호가를 비우지 않는다 — 틱마다 비우면 깜빡인다', () => {
    useAppStore.getState().setSelectedStock(stock(71_000))
    const book = {
      askPrices: [{ price: 71_100, volume: 10 }],
      bidPrices: [{ price: 70_900, volume: 5 }],
    }
    useAppStore.getState().setOrderBook(book)
    useAppStore.getState().setSelectedStock(stock(71_500))  // code 는 그대로 '005930'
    expect(useAppStore.getState().orderBook).toEqual(book)
  })

  it('종목을 비우면(null) 지난 호가가 남지 않는다', () => {
    useAppStore.getState().setSelectedStock(stock(71_000))
    useAppStore.getState().setOrderBook({ askPrices: [{ price: 71_100, volume: 10 }], bidPrices: [] })
    useAppStore.getState().setSelectedStock(null)
    expect(useAppStore.getState().orderBook).toEqual({ askPrices: [], bidPrices: [] })
  })
})

describe('그 칸이 실제로 밴드의 말을 바꾼다 — 화면이 부르는 것과 같은 조합', () => {
  it('일봉 종가로 채워진 회: 「현재가」가 아니라 「마지막 시세」 + 사유 한 줄', () => {
    const r = stockPriceLabel({
      assetClass: 'stock', marketClosed: null, marketSession: null, bridgeReason: null,
      priceSource: PRICE_SOURCE_FDR_DAILY,
    })
    expect(r.kind).toBe('daily_close')
    expect(r.title).toContain('일봉 종가')
  })

  it('WS 가 덮어 칸이 빈 회: 종전 그대로 「현재가」 — 없는 경고를 만들지 않는다', () => {
    const r = stockPriceLabel({
      assetClass: 'stock', marketClosed: null, marketSession: null, bridgeReason: null,
      priceSource: null,
    })
    expect(r.kind).toBe('live')
    expect(r.title).toBeNull()
  })

  it('★코인·미국주식 셀에서 넘어온 회에는 이 말을 하지 않는다★ 마감 표식은 KRX 것이다', () => {
    const r = stockPriceLabel({
      assetClass: 'us_stock', marketClosed: null, marketSession: null, bridgeReason: null,
      priceSource: PRICE_SOURCE_FDR_DAILY,
    })
    expect(r.kind).toBe('live')
  })
})
