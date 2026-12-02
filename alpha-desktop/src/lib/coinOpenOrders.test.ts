// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
// 코인 미체결 칸 — «물어보지 못했다»와 «없다»를 뭉치지 않는다 (§178).
//
// 배경(2026-09-16 · 조각 ᵒᵐᶜ-b¹ᵇ¹): 접수 문구는 「되돌리려면 거래소 앱에서」라고
// 말해 주지만(`76ae8652c`) 무엇이 걸려 있는지는 이 프로그램 안에서 볼 곳이 없었다.
import { describe, it, expect } from 'vitest'
import {
  COIN_OPEN_ORDERS_EMPTY_TEXT,
  COIN_OPEN_ORDERS_READONLY_NOTE,
  coinOpenOrdersState,
  openOrderPriceText,
  openOrderQtyText,
  openOrderSideLabel,
  openOrdersEmptyText,
  openOrdersReadonlyNote,
  openOrdersReasonNote,
  openOrdersThrownNote,
  openOrdersTitle,
  openOrdersVenueLabel,
  instanceOpenOrdersAskable,
  stockOpenOrdersAskable,
  type CoinOpenOrderRow,
} from './coinOpenOrders'
import { isCoinAssetClass, type AssetClass } from '../types'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { serverErrorSaid } from './serverErrorReason'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

const row = (o: Partial<CoinOpenOrderRow> = {}): CoinOpenOrderRow => ({
  order_id: 'A1', symbol: 'KRW-BTC', side: 'bid', order_type: 'limit',
  price: 1000, quantity: 2, remaining_quantity: 2,
  created_at: '2026-09-16T23:00:00', state: 'wait', ...o,
})

describe('coinOpenOrdersState — 빈 목록과 모름을 가른다', () => {
  it('빈 배열은 「걸린 주문이 없다」이지 「모른다」가 아니다', () => {
    const s = coinOpenOrdersState({ supported: true, items: [], reason: null })
    expect(s.kind).toBe('list')
    if (s.kind === 'list') expect(s.rows).toEqual([])
  })

  it('items 가 null 이면 사유를 적는다 — 「없음」으로 그리지 않는다', () => {
    const s = coinOpenOrdersState({ supported: true, items: null, reason: 'no_keys' })
    expect(s.kind).toBe('unknown')
    if (s.kind === 'unknown') expect(s.note).toContain('API 키')
  })

  it('응답 자체를 못 받아도 「없음」이 아니다', () => {
    expect(coinOpenOrdersState(null).kind).toBe('unknown')
  })

  it('줄이 있으면 그대로 싣는다', () => {
    const s = coinOpenOrdersState({ supported: true, items: [row()], reason: null })
    expect(s.kind === 'list' && s.rows.length).toBe(1)
  })
})

describe('openOrdersReasonNote — 사유마다 다른 말을 한다', () => {
  it('지원하지 않는 자산군은 「확인할 수 없다」이지 「실패」가 아니다', () => {
    const t = openOrdersReasonNote('unsupported_asset_class')
    expect(t).toContain('확인할 수 없습니다')
    expect(t).not.toContain('실패')
  })

  it('키 없음은 고객이 스스로 풀 수 있는 갈래라 따로 말한다', () => {
    expect(openOrdersReasonNote('no_keys')).toContain('API 키')
  })

  it('모의 계좌는 조회 실패가 아니라고 말한다', () => {
    expect(openOrdersReasonNote('mock_adapter')).toContain('모의 계좌')
  })

  it('거래소 오류는 원문을 버리지 않는다', () => {
    expect(openOrdersReasonNote('error: RuntimeError: error_code=40300 IP not allowed'))
      .toContain('error_code=40300 IP not allowed')
  })

  // ★예외 이름은 고객에게 뜻이 없다(조각 ᵝ¹ᵅ¹ᵃ)★ 같은 저장소의 다른 세 자리는
  //   이미 버리기로 했다(`instanceAssetNote`·`stockBalanceLink`·`connectCheck`).
  //   이 칸만 「(TimeoutError)」 를 남겨 고객이 제품 오류로 읽었다.
  it('꺼낼 원문이 없으면 예외 이름을 한 글자도 안 남긴다', () => {
    const t = openOrdersReasonNote('error: TimeoutError')
    expect(t).not.toContain('TimeoutError')
    expect(t).toContain('확인하지 못했습니다')
    expect(t).toContain('거래소 앱에서')
  })

  it('원문을 꺼내는 일은 연결 확인과 같은 한 벌이 한다', () => {
    const reason = 'error: RuntimeError: EGW00123 기간이 만료된 토큰입니다'
    expect(openOrdersReasonNote(reason)).toContain(serverErrorSaid(reason))
    expect(openOrdersReasonNote(reason)).not.toContain('RuntimeError')
  })

  it('모르는 사유도 지우지 않고 그대로 옮긴다', () => {
    expect(openOrdersReasonNote('weird_thing')).toContain('weird_thing')
  })

  it('사유가 없으면 「없다」고 단정하지 않는다', () => {
    const t = openOrdersReasonNote(null)
    expect(t).toContain('확인하지 못했습니다')
    expect(t).not.toBe(COIN_OPEN_ORDERS_EMPTY_TEXT)
  })
})

describe('줄 포맷', () => {
  it('국내 거래소 bid/ask 와 ccxt buy/sell 을 같은 말로 옮긴다', () => {
    expect(openOrderSideLabel('bid')).toBe('매수')
    expect(openOrderSideLabel('buy')).toBe('매수')
    expect(openOrderSideLabel('ask')).toBe('매도')
    expect(openOrderSideLabel('sell')).toBe('매도')
  })

  it('모르는 side 는 지어내지 않는다', () => {
    expect(openOrderSideLabel('weird')).toBe('')
    expect(openOrderSideLabel(null)).toBe('')
  })

  it('부분 체결이면 「남은 / 주문」 둘 다 적는다', () => {
    expect(openOrderQtyText(row({ quantity: 2, remaining_quantity: 0.5 }))).toBe('0.5 / 2')
  })

  it('하나도 안 체결됐으면 수량 하나만 적는다', () => {
    expect(openOrderQtyText(row({ quantity: 2, remaining_quantity: 2 }))).toBe('2')
  })

  it('시장가(가격 0)를 「0원」이라고 적지 않는다', () => {
    expect(openOrderPriceText(row({ price: 0 }))).toBe('시장가')
  })

  it('지정가는 값을 그대로 적는다', () => {
    expect(openOrderPriceText(row({ price: 1234567 }))).toBe('1,234,567')
  })
})


// ── 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ¹ (2026-09-17) — PC 해외주식 칸이 «증권사» 라고 말한다 ──────────
//
// ★왜★ PC 의 해외주식 주문은 `OrderPanel` 갈래라 이 칸이 아예 없었다(코인 패널의
//   문은 `hasCryptoBalanceRoute` 라 해외주식이 못 들어간다). 그 칸을 다는 김에,
//   한국투자 계좌에 걸린 주문을 「거래소 앱에서 취소하세요」라고 보내면 고객이
//   없는 앱을 찾는다 — 폰이 `adb2a8a7f` 로 이미 가른 그 갈래를 PC 도 탄다.
describe('openOrdersVenueLabel — 고객을 엉뚱한 앱으로 보내지 않는다', () => {
  it('해외주식은 증권사다', () => {
    expect(openOrdersVenueLabel('us_stock')).toBe('증권사')
    expect(openOrdersVenueLabel(' US_STOCK ')).toBe('증권사')
  })

  it('코인·글로벌은 종전대로 거래소다', () => {
    expect(openOrdersVenueLabel('crypto')).toBe('거래소')
    expect(openOrdersVenueLabel('spot')).toBe('거래소')
    expect(openOrdersVenueLabel('futures')).toBe('거래소')
  })

  it('모르면 종전 그대로 거래소다 — 새 갈래를 지어내지 않는다', () => {
    expect(openOrdersVenueLabel(null)).toBe('거래소')
    expect(openOrdersVenueLabel(undefined)).toBe('거래소')
    expect(openOrdersVenueLabel('')).toBe('거래소')
  })
})

describe('자산군별 문구 — 코인 화면은 한 글자도 안 바뀐다', () => {
  it('코인 문구가 종전 상수와 글자까지 같다', () => {
    expect(openOrdersEmptyText('crypto')).toBe(COIN_OPEN_ORDERS_EMPTY_TEXT)
    expect(openOrdersReadonlyNote('crypto')).toBe(COIN_OPEN_ORDERS_READONLY_NOTE)
    expect(openOrdersEmptyText(undefined)).toBe(COIN_OPEN_ORDERS_EMPTY_TEXT)
    expect(openOrdersReadonlyNote(undefined)).toBe(COIN_OPEN_ORDERS_READONLY_NOTE)
  })

  it('해외주식은 증권사로 보낸다', () => {
    expect(openOrdersTitle('us_stock')).toBe('증권사 미체결 주문')
    expect(openOrdersEmptyText('us_stock')).toBe('증권사에 걸려 있는 미체결 주문이 없습니다.')
    expect(openOrdersReadonlyNote('us_stock')).toContain('증권사 앱에서')
    expect(openOrdersReadonlyNote('us_stock')).not.toContain('거래소')
  })

  it('제목도 코인은 종전대로 거래소다', () => {
    expect(openOrdersTitle('crypto')).toBe('거래소 미체결 주문')
  })
})

describe('openOrdersReasonNote — 사유 문장도 곳 이름을 갈라 쓴다', () => {
  it('해외주식 실패 사유가 증권사로 간다', () => {
    expect(openOrdersReasonNote('no_keys', 'us_stock')).toContain('증권사 API 키')
    expect(openOrdersReasonNote('no_adapter', 'us_stock')).toContain('증권사에 연결하지 못해')
    expect(openOrdersReasonNote('adapter_no_open_orders', 'us_stock')).toContain('증권사 앱에서')
    expect(openOrdersReasonNote('error: TimeoutError', 'us_stock')).toContain('증권사 조회가 실패해')
    expect(openOrdersReasonNote('error: TimeoutError', 'us_stock')).toContain('증권사 앱에서')
  })

  it('자산군을 안 주면 코인 문장이 종전과 같다', () => {
    expect(openOrdersReasonNote('no_keys')).toBe('거래소 API 키가 연결되어 있지 않아 미체결 주문을 확인하지 못했습니다.')
    expect(openOrdersReasonNote('no_adapter')).toBe('거래소에 연결하지 못해 미체결 주문을 확인하지 못했습니다.')
  })

  it('자산군과 무관한 사유는 한 벌 그대로다', () => {
    expect(openOrdersReasonNote('mock_adapter', 'us_stock')).toBe(openOrdersReasonNote('mock_adapter'))
    expect(openOrdersReasonNote('unsupported_asset_class', 'us_stock'))
      .toBe(openOrdersReasonNote('unsupported_asset_class'))
  })
})

describe('coinOpenOrdersState — 사유의 곳 이름은 서버가 실어 준 자산군으로 정한다', () => {
  it('해외주식 응답이면 증권사로 적는다(화면이 다시 따지지 않는다)', () => {
    const st = coinOpenOrdersState({ supported: true, items: null, reason: 'no_keys', asset_class: 'us_stock' })
    expect(st.kind).toBe('unknown')
    if (st.kind === 'unknown') expect(st.note).toContain('증권사 API 키')
  })

  it('자산군이 안 실려 오면 종전 그대로다', () => {
    const st = coinOpenOrdersState({ supported: true, items: null, reason: 'no_keys' })
    if (st.kind === 'unknown') expect(st.note).toContain('거래소 API 키')
  })

  it('빈 목록은 해외주식에서도 「없다」다 — 못 물어본 것이 아니다', () => {
    const st = coinOpenOrdersState({ supported: true, items: [], reason: null, asset_class: 'us_stock' })
    expect(st.kind).toBe('list')
    if (st.kind === 'list') expect(st.rows).toEqual([])
  })
})

// ── 국내주식(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹) ────────────────────────────────────────────────
// 서버가 `stock` 을 답하게 된 뒤(`f83940892`) PC 주문 패널이 «누구에게» 이 칸을
// 켜는가. 키움 계좌는 옆의 브리지 「미체결」 표가 그 장부라 켜지 않는다.
describe('stockOpenOrdersAskable — 같은 사실을 말하는 자리를 둘로 만들지 않는다', () => {
  it('해외주식은 증권사에만 걸려 있다 — 언제나 묻는다', () => {
    expect(stockOpenOrdersAskable('us_stock', 'kis_us')).toBe(true)
    expect(stockOpenOrdersAskable('us_stock', 'alpaca')).toBe(true)
    // 키움이라는 이름이 와도 해외주식이면 브리지 장부와 무관하다
    expect(stockOpenOrdersAskable('us_stock', 'kiwoom')).toBe(true)
  })

  it('국내주식 OpenAPI 계좌는 묻는다 — 브리지 표에 그 주문이 구조적으로 없다', () => {
    expect(stockOpenOrdersAskable('stock', 'korea')).toBe(true)
    expect(stockOpenOrdersAskable('stock', 'ebest')).toBe(true)
    expect(stockOpenOrdersAskable('stock', 'db')).toBe(true)
    expect(stockOpenOrdersAskable('stock', 'mock')).toBe(true)
  })

  it('★키움만 묻지 않는다★ 그 계좌는 옆 브리지 표가 이미 걸린 주문을 그린다', () => {
    expect(stockOpenOrdersAskable('stock', 'kiwoom')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'KIWOOM')).toBe(false)
    expect(stockOpenOrdersAskable('stock', ' kiwoom ')).toBe(false)
  })

  it('이 패널이 다루지 않는 자산군은 묻지 않는다 — 코인은 제 패널이 묻는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(stockOpenOrdersAskable(ac, 'upbit')).toBe(false)
    }
  })

  it('★모르면 안 묻는다(§178)★ 자산군을 못 받은 회에는 켜지 않는다', () => {
    expect(stockOpenOrdersAskable(undefined, 'korea')).toBe(false)
    expect(stockOpenOrdersAskable(null, 'korea')).toBe(false)
    expect(stockOpenOrdersAskable('', 'korea')).toBe(false)
  })

  it('증권사 이름을 못 받아도 국내주식이면 묻는다 — 키움이라고 단정할 근거가 없다', () => {
    expect(stockOpenOrdersAskable('stock', undefined)).toBe(true)
    expect(stockOpenOrdersAskable('stock', '')).toBe(true)
  })
})

// ── 연결 방식이 가른다(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹ᵇ) ──────────────────────────────────────
// PC 는 국내주식 계좌에 OpenAPI·OCX 를 **모두** 내준다
// (`brokerCatalog.loginMethodsForBroker` → `['openapi','ocx']`). 그래서 증권사
// 이름은 「브리지 장부가 있는가」를 못 말한다 — 서버가 갈라 보는 값으로 판정한다.
describe('stockOpenOrdersAskable — 이름이 아니라 «연결 방식» 으로 가른다', () => {
  it('★한국투자·LS·DB 를 HTS(OCX) 로 붙인 계좌는 묻지 않는다★ 옆 브리지 표가 그 장부다', () => {
    // 종전 판정(`brokerType !== 'kiwoom'`)은 여기서 칸을 켰고, 서버는
    // `adapter_no_open_orders` 로 답해 «주문이 든 표» 옆에 「확인하지 못했습니다」가 섰다.
    expect(stockOpenOrdersAskable('stock', 'korea', 'ocx')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'ls', 'ocx')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'db', 'ocx')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'toss', 'OCX')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'korea', ' ocx ')).toBe(false)
  })

  it('★키움을 앱키(OpenAPI)로 붙인 계좌는 묻는다★ 브리지를 안 쓰니 옆 표가 구조적으로 비어 있다', () => {
    expect(stockOpenOrdersAskable('stock', 'kiwoom', 'openapi')).toBe(true)
    expect(stockOpenOrdersAskable('stock', 'KIWOOM', 'OpenAPI')).toBe(true)
  })

  it('키움 HTS(OCX) 계좌는 종전 그대로 묻지 않는다 — 고치려던 것은 그 갈래가 아니다', () => {
    expect(stockOpenOrdersAskable('stock', 'kiwoom', 'ocx')).toBe(false)
  })

  it('OpenAPI 계좌는 증권사를 가리지 않고 묻는다 — 그 칸이 유일한 창이다', () => {
    for (const bt of ['korea', 'ebest', 'db', 'mock']) {
      expect(stockOpenOrdersAskable('stock', bt, 'openapi')).toBe(true)
    }
  })

  it('★모르면 짐작을 «바꾸지» 않는다★ 연결 방식이 비면 종전 판정 그대로다', () => {
    expect(stockOpenOrdersAskable('stock', 'kiwoom', undefined)).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'kiwoom', null)).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'kiwoom', '')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'korea', undefined)).toBe(true)
    expect(stockOpenOrdersAskable('stock', 'korea', '')).toBe(true)
  })

  it('해외주식·코인은 연결 방식이 무엇이든 종전 그대로다 — 이 가름은 국내주식 것이다', () => {
    expect(stockOpenOrdersAskable('us_stock', 'kis_us', 'ocx')).toBe(true)
    expect(stockOpenOrdersAskable('us_stock', 'kiwoom', 'ocx')).toBe(true)
    for (const ac of ['crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(stockOpenOrdersAskable(ac, 'upbit', 'openapi')).toBe(false)
    }
  })

  it('모르는 값은 «모른다» 로 다룬다 — 새 낱말을 지어 켜지 않는다', () => {
    expect(stockOpenOrdersAskable('stock', 'kiwoom', 'rest')).toBe(false)
    expect(stockOpenOrdersAskable('stock', 'korea', 'bridge')).toBe(true)
  })
})

describe('국내주식 문구 — 걸려 있는 곳은 거래소가 아니라 증권사다', () => {
  it('곳 이름·제목·빈상태·꼬리말이 모두 증권사로 간다', () => {
    expect(openOrdersVenueLabel('stock')).toBe('증권사')
    expect(openOrdersTitle('stock')).toBe('증권사 미체결 주문')
    expect(openOrdersEmptyText('stock')).toBe('증권사에 걸려 있는 미체결 주문이 없습니다.')
    expect(openOrdersReadonlyNote('stock')).toContain('증권사 앱에서 해주세요')
  })

  it('해외주식과 한 글자도 다르지 않다 — 두 자산군이 갈린 말을 하면 안 된다', () => {
    expect(openOrdersTitle('stock')).toBe(openOrdersTitle('us_stock'))
    expect(openOrdersEmptyText('stock')).toBe(openOrdersEmptyText('us_stock'))
    expect(openOrdersReasonNote('no_keys', 'stock')).toBe(openOrdersReasonNote('no_keys', 'us_stock'))
  })

  it('★코인 문구는 한 글자도 안 바뀐다★', () => {
    expect(openOrdersVenueLabel('crypto')).toBe('거래소')
    expect(openOrdersEmptyText('crypto')).toBe(COIN_OPEN_ORDERS_EMPTY_TEXT)
    expect(openOrdersReadonlyNote('crypto')).toBe(COIN_OPEN_ORDERS_READONLY_NOTE)
    expect(openOrdersVenueLabel(undefined)).toBe('거래소')
  })

  it('키움 계좌가 그래도 서버 답을 받아 들면 증권사로 적는다 — 라벨은 자산군이 정한다', () => {
    const st = coinOpenOrdersState({ supported: true, items: null, reason: 'adapter_no_open_orders', asset_class: 'stock' })
    if (st.kind === 'unknown') expect(st.note).toBe('이 증권사 연결에는 미체결 조회가 없어 확인하지 못했습니다 — 증권사 앱에서 보세요.')
  })
})

// ── 「미체결」 표가 서버에 물을 계좌인가 (2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³) ──────────
//
// 표(`PortfolioPanel`)는 키움 OCX 브리지 국내주식 장부 한 벌이라, 코인·해외주식·
// 앱키 국내주식 주문은 **구조적으로 한 줄도 안 담긴다.** 전략매매 탭에는 주문
// 패널이 아예 없어(그 탭은 `PortfolioPanel`+`StrategyPanel` 둘뿐이다) 그 표가
// 유일한 창인 화면이 실재한다.
describe('instanceOpenOrdersAskable — 표가 서버에 물을 계좌', () => {
  it('코인 셋은 묻는다 — 브리지 장부에 행이 구조적으로 0줄이다', () => {
    expect(instanceOpenOrdersAskable('crypto', 'upbit')).toBe(true)
    expect(instanceOpenOrdersAskable('spot', 'binance')).toBe(true)
    expect(instanceOpenOrdersAskable('futures', 'bybit')).toBe(true)
  })

  it('★코인 집합이 앱의 다른 한 벌과 갈리지 않는다★', () => {
    const all: AssetClass[] = ['crypto', 'spot', 'futures', 'stock', 'us_stock']
    for (const ac of all) {
      if (isCoinAssetClass(ac)) expect(instanceOpenOrdersAskable(ac, 'whatever')).toBe(true)
    }
  })

  it('해외주식은 묻는다 · 키움 OCX 국내주식은 안 묻는다 — 그 표가 이미 그린다', () => {
    expect(instanceOpenOrdersAskable('us_stock', 'kis')).toBe(true)
    expect(instanceOpenOrdersAskable('stock', 'kiwoom', 'ocx')).toBe(false)
    expect(instanceOpenOrdersAskable('stock', 'kis', 'ocx')).toBe(false)
  })

  it('앱키(OpenAPI) 국내주식은 묻는다 — 브리지 장부에 행이 없다', () => {
    expect(instanceOpenOrdersAskable('stock', 'kis', 'openapi')).toBe(true)
    expect(instanceOpenOrdersAskable('stock', 'kiwoom', 'openapi')).toBe(true)
  })

  it('주식 갈래는 주문 패널과 «같은 함수»를 탄다 — 두 화면이 갈리면 안 된다', () => {
    const cases: [string, string, string | undefined][] = [
      ['stock', 'kiwoom', 'ocx'], ['stock', 'kis', 'openapi'], ['stock', 'kiwoom', undefined],
      ['us_stock', 'kis', undefined], ['kr_futures', 'kis', undefined], ['', '', undefined],
    ]
    for (const [ac, bt, ct] of cases) {
      expect(instanceOpenOrdersAskable(ac, bt, ct)).toBe(stockOpenOrdersAskable(ac, bt, ct))
    }
  })

  it('파생·모르는 자산군은 안 묻는다 — 서버가 unsupported_asset_class 로 답한다', () => {
    expect(instanceOpenOrdersAskable('kr_futures', 'kis')).toBe(false)
    expect(instanceOpenOrdersAskable('kr_options', 'kis')).toBe(false)
    expect(instanceOpenOrdersAskable(undefined, undefined)).toBe(false)
    expect(instanceOpenOrdersAskable(null, null)).toBe(false)
  })
})

// ★조회가 깨진 회의 사유는 «거래소가 말한 것»을 옮긴다★ (2026-09-19)
// 종전에는 서버가 `error: RuntimeError` 만 보냈고 이 줄은 그것을 괄호에 넣어
// 「… 확인하지 못했습니다 (RuntimeError).」 라고 적었다 — 고객은 왜 못 봤는지
// (키 만료·IP 미등록·호출 제한) 읽을 수 없어 같은 주문을 한 번 더 냈다.
describe('openOrdersReasonNote — 거래소 원문', () => {
  it('원문이 실려 오면 그것을 적는다 (예외 이름은 안 적는다)', () => {
    const note = openOrdersReasonNote(
      'error: RuntimeError: Coinone open orders error: error_code=4 잘못된 API 키입니다',
    )
    expect(note).toContain('거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 —')
    expect(note).toContain('error_code=4 잘못된 API 키입니다')
    expect(note).not.toContain('RuntimeError')
  })

  // ★2026-09-19 조각 ᵝ¹ᵅ¹ᵃ — 예외 이름을 버린다★ 같은 저장소의 다른 세 자리가
  //   이미 버리기로 한 것이라(`f08883c15`) 이 칸만 남길 이유가 없다. 대신 고객이
  //   지금 할 수 있는 일(거래소 앱에서 보기)을 적는다 — 없는 사유를 짓지 않는다.
  it('원문이 없으면 예외 이름 대신 어디서 볼지를 적는다', () => {
    expect(openOrdersReasonNote('error: RuntimeError')).toBe(
      '거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 — 걸린 주문은 거래소 앱에서 확인해 주세요.',
    )
  })

  it('곳 이름은 자산군을 따른다 — 해외주식은 「증권사」다', () => {
    const note = openOrdersReasonNote('error: RuntimeError: 토큰이 만료되었습니다', 'us_stock')
    expect(note).toContain('증권사 조회가 실패해')
    expect(note).toContain('토큰이 만료되었습니다')
  })
})

// 던져진 예외 — 고객이 읽는 것은 JSON 도 영어도 아니다 (2026-09-19 조각 ᵝ¹ᵅ¹ᵃ)
//
// ★지어낸 문제가 아니다★ 미체결 칸을 그리는 세 패널은 `catch` 에서 사유를 손수
//   `error: ${err.message}` 로 지어 넘겼는데, `apiFetch` 가 던지는 말은
//   `<경로> → <상태코드>: <본문>` 이라 첫 `:` 에서 자르면 **JSON 그대로**가 남았다.
describe('openOrdersThrownNote — 던져진 예외를 고객 말로 옮긴다', () => {
  const thrown = (m: string) => new Error(m)

  it('서버가 준 사유만 싣는다 — 내부 경로·상태코드·JSON 껍데기는 버린다', () => {
    const t = openOrdersThrownNote(
      thrown('/api/instances/7/open-orders → 500: {"detail":"거래소 키가 만료되었습니다"}'),
    )
    expect(t).toContain('거래소 키가 만료되었습니다')
    expect(t).not.toContain('{')
    expect(t).not.toContain('/api/')
    expect(t).not.toContain('500')
  })

  it('서버에 닿지 못한 회는 영어를 안 보여 준다', () => {
    const t = openOrdersThrownNote(thrown('Failed to fetch'))
    expect(t).not.toContain('Failed to fetch')
    expect(t).toContain(NETWORK_FAIL_TEXT)
  })

  it('사유가 없으면 사유 자리를 통째로 뺀다 — 지어내지 않는다(§178)', () => {
    expect(openOrdersThrownNote(thrown(''))).toBe('미체결 주문을 확인하지 못했습니다.')
    expect(openOrdersThrownNote(null)).toBe('미체결 주문을 확인하지 못했습니다.')
  })

  it('★곳 이름을 안 붙인다★ 거래소가 거절한 것이 아니다', () => {
    const t = openOrdersThrownNote(thrown('Failed to fetch'))
    expect(t).not.toContain('거래소 조회가 실패해')
    expect(t).not.toContain('증권사 조회가 실패해')
  })

  it('「없다」고 단정하지 않는다', () => {
    expect(openOrdersThrownNote(thrown('Failed to fetch'))).not.toBe(COIN_OPEN_ORDERS_EMPTY_TEXT)
  })
})

// 세 패널이 «제 사본» 으로 되돌아가지 못하게 못질한다 — 소스를 직접 센다.
describe('미체결 칸 세 패널은 사유를 손수 짓지 않는다', () => {
  const PANELS = [
    'CoinOrderPanel.tsx',
    'OrderPanel.tsx',
    'PortfolioPanel.tsx',
  ] as const

  it('`error: ${err.message}` 를 지어 넘기는 자리가 0곳이다', () => {
    const dir = resolve(__dirname, '../components/trading') + '/'
    let seen = 0
    for (const f of PANELS) {
      const src = readFileSync(dir + f, 'utf-8')
      expect(src).toContain('openOrdersThrownNote(err)')  // ★범위를 먼저 잰다★
      expect(src).not.toContain('`error: ${err.message}`')
      seen += 1
    }
    expect(seen).toBe(PANELS.length)
  })
})
