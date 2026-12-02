/**
 * manualOrderConfirm — 수동 매수 확인창 문구.
 *
 * 고정하는 것은 셋이다.
 * 1. 확인창이 말하는 금액은 **실제로 나갈 돈**(현재가 × 수량)이지 투입 한도가 아니다.
 * 2. 반올림으로 값이 커지지 않는다(예전 `toFixed(0)` 은 15,000원을 「약 2만원」으로,
 *    4,999원을 「약 0만원」으로 만들었다).
 * 3. 계좌 종류를 말한다 — 이 버튼은 실계좌에서도 뜬다.
 */
import { describe, it, expect } from 'vitest'
import {
  manualBuyConfirmText,
  manualBuyTooSmallText,
  manualBuyNoPriceText,
  manualOrderScopeNote,
  manualSellConfirmText,
} from './manualOrderConfirm'

describe('manualBuyConfirmText', () => {
  it('묻는 금액은 투입 한도가 아니라 현재가 × 수량이다', () => {
    // 투입금 100,000원 · 현재가 70,000원 → 1주(70,000원)만 나간다
    const t = manualBuyConfirmText({
      name: '삼성전자', qty: 1, currentPrice: 70000,
      entrySizeType: 'krw', entrySizeValue: 100000, assetClass: 'stock', isMock: false,
    })
    expect(t).toContain('약 70,000원')
    expect(t).toContain('현재가 70,000원 × 1주')
    // 한도는 따로 적는다 — 주문 금액과 섞지 않는다
    expect(t).toContain('전략 투입 한도 100,000원')
  })

  it('반올림으로 금액이 부풀지 않는다 — 예전 표기는 15,000원을 「약 2만원」이라 했다', () => {
    const t = manualBuyConfirmText({
      name: '테스트', qty: 1, currentPrice: 15000,
      entrySizeType: 'krw', entrySizeValue: 15000, assetClass: 'stock', isMock: true,
    })
    expect(t).toContain('약 15,000원')
    expect(t).not.toContain('2만원')
  })

  it('1만원 미만이 「0만원」으로 사라지지 않는다', () => {
    const t = manualBuyConfirmText({
      name: '테스트', qty: 1, currentPrice: 4999,
      entrySizeType: 'krw', entrySizeValue: 9000, assetClass: 'stock', isMock: true,
    })
    expect(t).toContain('약 4,999원')
    expect(t).not.toContain('0만원')
  })

  /**
   * ★옛 계약을 뒤집었다(조각 46)★ 여기 있던 테스트는 「isMock 이면 모의계좌라고
   * 말한다」를 못박고 있었다. 그런데 이 주문은 `orderBuy` → 브리지 `/order/buy` 로
   * 나가고 그 요청에 계좌번호가 없다 — 계좌를 정하는 것은 브리지 로그인이다.
   * 「모의계좌」라고 적어 놓고 실계좌로 나갈 수 있었으므로 그 말을 못 하게 한다.
   */
  it('실계좌 표시가 붙은 인스턴스면 실계좌 경고를 낸다', () => {
    const real = manualBuyConfirmText({
      name: 'A', qty: 2, currentPrice: 1000, entrySizeType: 'krw', entrySizeValue: 3000,
      assetClass: 'stock', isMock: false,
    })
    expect(real).toContain('실계좌입니다')
  })

  it('★모의라고 안심시키지 않는다(§178)★ 계좌를 정하는 것은 브리지 로그인이다', () => {
    const mock = manualBuyConfirmText({
      name: 'A', qty: 2, currentPrice: 1000, entrySizeType: 'krw', entrySizeValue: 3000,
      assetClass: 'stock', isMock: true,
    })
    expect(mock).not.toContain('모의계좌')
    expect(mock).not.toContain('실제 자금은 나가지 않습니다')
    expect(mock).toContain('키움 브리지에 로그인한 계좌가 정합니다')
  })

  it('계좌 칸이 종목·금액보다 **먼저** 온다 — 계좌는 여기서만 잡힌다', () => {
    const t = manualBuyConfirmText({
      name: '삼성전자', qty: 1, currentPrice: 70000,
      entrySizeType: 'krw', entrySizeValue: 100000, assetClass: 'stock', isMock: false,
      account: { name: '키움 실전', brokerType: 'kiwoom', accountNo: '5011111111', isMock: false },
      bridgeAccountNo: '5011111111',
    })
    expect(t.indexOf('계좌:')).toBeLessThan(t.indexOf('삼성전자 수동 매수'))
    expect(t).toContain('5011111111')
  })

  it('탭의 계좌와 브리지가 로그인한 계좌가 다르면 그것을 경고한다', () => {
    const t = manualBuyConfirmText({
      name: '삼성전자', qty: 1, currentPrice: 70000,
      entrySizeType: 'krw', entrySizeValue: 100000, assetClass: 'stock', isMock: false,
      account: { name: '키움 실전', brokerType: 'kiwoom', accountNo: '5011111111', isMock: false },
      bridgeAccountNo: '8022222222',
    })
    expect(t).toContain('8022222222')
    expect(t).toContain('다른 계좌입니다')
  })

  it('투입 규모가 금액이 아니면 «원» 을 붙이지 않는다(웹훅 잔고 % 전략)', () => {
    const t = manualBuyConfirmText({
      name: 'A', qty: 1, currentPrice: 50,
      entrySizeType: 'percent_balance', entrySizeValue: 20, assetClass: 'stock', isMock: false,
    })
    expect(t).toContain('전략 투입 한도 잔고 20%')
    expect(t).not.toContain('한도 20원')
  })

  it('투입 규모를 못 받으면 그 줄을 아예 안 적는다 — 0 으로 위장하지 않는다', () => {
    const t = manualBuyConfirmText({
      name: 'A', qty: 1, currentPrice: 1000,
      entrySizeType: 'krw', entrySizeValue: null, assetClass: 'stock', isMock: false,
    })
    expect(t).not.toContain('전략 투입 한도')
    expect(t).toContain('약 1,000원')
  })

  it('시장가라 체결가가 다를 수 있다는 사실을 말한다', () => {
    const t = manualBuyConfirmText({
      name: 'A', qty: 1, currentPrice: 1000,
      entrySizeType: 'krw', entrySizeValue: 1000, assetClass: 'stock', isMock: false,
    })
    expect(t).toContain('체결가는 달라질 수 있습니다')
  })
})

describe('manualBuyTooSmallText', () => {
  it('금액 사이징이면 얼마가 모자란지 두 값을 다 적는다', () => {
    expect(
      manualBuyTooSmallText({
        entrySizeType: 'krw', entrySizeValue: 5000, assetClass: 'stock', currentPrice: 70000,
      }),
    ).toBe('투입금 5,000원 이 현재가 70,000원 보다 작아 1주도 살 수 없습니다')
  })

  it('금액이 아닌 사이징을 «투입금» 이라 부르지 않는다', () => {
    const t = manualBuyTooSmallText({
      entrySizeType: 'percent_balance', entrySizeValue: 20, assetClass: 'stock', currentPrice: 70000,
    })
    expect(t).toContain('잔고 20%')
    expect(t).not.toContain('투입금')
  })
})

// ── 어긋난 자산군 — 계정 전체 전략 목록 + 국내주식 전용 버튼 ────────────────────
describe('manualOrderScopeNote / manualBuyNoPriceText', () => {
  it('코인 전략이면 어디로 나가는 주문인지 말한다', () => {
    const n = manualOrderScopeNote({ assetClass: 'crypto', symbol: 'KRW-BTC' })
    expect(n).toContain('코인(원화)')
    expect(n).toContain('키움 브리지')
  })

  it('미국주식 전략도 어긋난 것으로 본다', () => {
    expect(manualOrderScopeNote({ assetClass: 'us_stock', symbol: 'AAPL' })).toContain('미국주식')
  })

  it('국내주식 전략이면 아무 말도 하지 않는다', () => {
    expect(manualOrderScopeNote({ assetClass: 'stock', symbol: '005930' })).toBeNull()
  })

  it('★모르면 어긋났다고 말하지 않는다(§178)★ 구 백엔드 + 판별 불가 심볼', () => {
    expect(manualOrderScopeNote({ assetClass: null, symbol: 'AAPL' })).toBeNull()
  })

  it('서버 asset_class 가 없어도 심볼로 갈린다 — KRW-BTC', () => {
    expect(manualOrderScopeNote({ assetClass: null, symbol: 'KRW-BTC' })).toContain('코인(원화)')
  })

  it('현재가 사유 — 코인이면 브리지 탓을 하지 않는다', () => {
    const t = manualBuyNoPriceText({ name: '비트코인', assetClass: 'crypto', symbol: 'KRW-BTC' })
    expect(t).toContain('브리지 문제가 아닙니다')
    expect(t).not.toContain('연결을 확인')
  })

  it('현재가 사유 — 국내주식이면 지금까지대로 브리지 연결을 묻는다', () => {
    expect(manualBuyNoPriceText({ name: '삼성전자', assetClass: 'stock', symbol: '005930' })).toBe(
      '현재가 조회 불가 — 키움 브리지 연결을 확인해주세요',
    )
  })
})

/**
 * 분할매도·강제손절 확인창 — 고정하는 것은 셋이다.
 * 1. **계좌 종류**를 말한다(이 두 버튼도 실계좌에서 뜬다).
 * 2. 자산군이 어긋나면 **어디로 나가는 주문인지** 말한다. 모르면 말하지 않는다(§178).
 * 3. 수량 단위는 새로 만들지 않고 `scheduledQtyText` 한 벌을 쓴다 — 코인은 '주' 가 아니다.
 */
describe('manualSellConfirmText', () => {
  it('실계좌라고 말한다 — 모의인 줄 알고 전량 손절을 누르면 안 된다', () => {
    const t = manualSellConfirmText({
      name: '삼성전자', qty: 10, kind: 'all',
      assetClass: 'stock', symbol: '005930', isMock: false,
    })
    expect(t).toContain('실계좌입니다')
    expect(t).not.toContain('모의계좌')
    expect(t).toContain('되돌릴 수 없습니다')
  })

  /**
   * ★옛 계약을 뒤집었다(조각 46) — 여기가 가장 위험한 한 줄이었다★
   * 「모의계좌」라고 적어 놓고 **전량 강제손절**이 실계좌로 나갈 수 있었다.
   * `orderSell` 은 계좌번호를 안 싣는다 — 계좌를 정하는 것은 브리지 로그인이다.
   */
  it('★모의 인스턴스라도 「모의계좌」라고 단정하지 않는다★ 전량 손절은 되돌릴 수 없다', () => {
    const t = manualSellConfirmText({
      name: '삼성전자', qty: 4, kind: 'half',
      assetClass: 'stock', symbol: '005930', isMock: true,
    })
    expect(t).not.toContain('모의계좌')
    expect(t).not.toContain('실제 자금은 나가지 않습니다')
    expect(t).toContain('키움 브리지에 로그인한 계좌가 정합니다')
    expect(t).toContain('분할매도')
    // 절반 매도는 되돌릴 수 없다는 말을 하지 않는다 — 전량만 그렇다
    expect(t).not.toContain('되돌릴 수 없습니다')
  })

  it('강제손절도 계좌를 **먼저** 말한다', () => {
    const t = manualSellConfirmText({
      name: '삼성전자', qty: 10, kind: 'all',
      assetClass: 'stock', symbol: '005930', isMock: false,
      account: { name: '키움 실전', brokerType: 'kiwoom', accountNo: '5011111111', isMock: false },
      bridgeAccountNo: '8022222222',
    })
    expect(t.indexOf('계좌:')).toBeLessThan(t.indexOf('삼성전자 전량 강제손절'))
    expect(t).toContain('다른 계좌입니다')
    expect(t).toContain('되돌릴 수 없습니다')
  })

  it('국내주식 수량은 「주」다', () => {
    expect(
      manualSellConfirmText({
        name: '삼성전자', qty: 10, kind: 'half',
        assetClass: 'stock', symbol: '005930', isMock: false,
      }),
    ).toContain('10주 시장가')
  })

  it('코인 수량을 「주」라고 부르지 않는다 — 0.0031 BTC 가 0.003주가 되던 병', () => {
    const t = manualSellConfirmText({
      name: '비트코인', qty: 0.0031, kind: 'all',
      assetClass: 'crypto', symbol: 'KRW-BTC', isMock: false,
    })
    expect(t).toContain('0.0031개')
    expect(t).not.toContain('주 시장가')
  })

  it('자산군이 어긋나면 어디로 나가는 주문인지 말한다', () => {
    const t = manualSellConfirmText({
      name: '비트코인', qty: 0.5, kind: 'all',
      assetClass: 'crypto', symbol: 'KRW-BTC', isMock: false,
    })
    expect(t).toContain('코인(원화)')
    expect(t).toContain('키움 브리지')
  })

  // ★계좌 칸에도 「키움 브리지」가 나온다★ 어긋남 판정은 그 낱말이 아니라
  //   «… 전략인데 이 주문은» 이라는 문장으로 잰다(조각 46 이후).
  it('국내주식 전략이면 어긋났다는 말을 하지 않는다', () => {
    expect(
      manualSellConfirmText({
        name: '삼성전자', qty: 10, kind: 'all',
        assetClass: 'stock', symbol: '005930', isMock: false,
      }),
    ).not.toContain('전략인데 이 주문은')
  })

  it('★모르면 어긋났다고 말하지 않는다(§178)★ 구 백엔드 + 판별 불가 심볼', () => {
    const t = manualSellConfirmText({
      name: 'AAPL', qty: 3, kind: 'half',
      assetClass: null, symbol: 'AAPL', isMock: false,
    })
    expect(t).not.toContain('전략인데 이 주문은')
    expect(t).toContain('실계좌입니다')
  })
})

/**
 * ★세 버튼이 «어느 서버» 로 나가는지(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ)★
 * 판정은 `orderAccountLine` 한 벌이고, 여기서 못박는 것은 **그 값이 실제로 전달되는가** 다 —
 * 강제손절은 보유 전량을 시장가로 던지므로 이 칸이 빠지면 「안 나가는 줄 알고」 누른다.
 */
describe('수동 주문 확인창 — 브리지가 밝힌 서버 종류', () => {
  it('실서버면 수동 매수 확인창이 실제 자금이 나간다고 말한다', () => {
    const t = manualBuyConfirmText({
      name: '삼성전자', qty: 1, currentPrice: 70000,
      isMock: true, account: { name: '키움 모의', isMock: true },
      bridgeAccountNo: '8012345611', bridgeServerKind: 'real',
    })
    expect(t).toContain('실서버에 로그인해 있습니다')
    expect(t).toContain('실제 자금으로 나갑니다')
  })

  it('강제손절도 모의투자 서버면 그 서버로 나간다고 말한다', () => {
    const t = manualSellConfirmText({
      name: '삼성전자', qty: 10, kind: 'all',
      assetClass: 'stock', symbol: '005930',
      isMock: false, account: { name: '키움 실전', isMock: false },
      bridgeAccountNo: '8012345611', bridgeServerKind: 'mock',
    })
    expect(t).toContain('모의투자 서버에 로그인해 있습니다')
    // 탭 표시와 어긋난 것도 그대로 적는다.
    expect(t).toContain('실계좌로 적혀 있지만')
  })

  it('★모르면 종전 문구 그대로다★ — 옛 브리지', () => {
    const args = {
      name: '삼성전자', qty: 10, kind: 'half' as const,
      assetClass: 'stock', symbol: '005930',
      isMock: true, account: { name: '키움 모의', isMock: true },
      bridgeAccountNo: '8012345611',
    }
    expect(manualSellConfirmText({ ...args, bridgeServerKind: null })).toBe(manualSellConfirmText(args))
    expect(manualSellConfirmText(args)).toContain('이 화면이 알 수 없습니다')
  })
})

/**
 * ★브리지에 못 닿는 동안 그 서버 종류는 «지금» 이 아니다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ)★
 * 판정은 `orderAccountLine` 한 벌이고, 여기서 못박는 것은 **사정이 실제로 전달되는가** 다.
 * 키움에서 로그아웃한 고객이 다른 서버로 다시 로그인해 둔 채 강제손절을 누를 수 있다.
 */
describe('수동 주문 확인창 — 브리지에 못 닿는 회', () => {
  it('강제손절 — 마지막으로 본 것이 모의투자 서버였다고 과거형으로 말한다', () => {
    const t = manualSellConfirmText({
      name: '삼성전자', qty: 10, kind: 'all',
      assetClass: 'stock', symbol: '005930',
      isMock: true, account: { name: '키움 모의', isMock: true },
      bridgeAccountNo: '8012345611', bridgeServerKind: 'mock',
      balanceUnloadedReason: 'not_connected',
    })
    expect(t).toContain('마지막으로 확인했을 때 키움 브리지는 모의투자 서버에 로그인해 있었습니다')
    expect(t).toContain('서버가 바뀌었는지 알 수 없습니다')
    expect(t).not.toContain('지금 키움 브리지는 모의투자 서버에 로그인해 있습니다')
  })

  it('수동 매수 — 마지막으로 본 것이 실서버면 그렇게 적는다', () => {
    const t = manualBuyConfirmText({
      name: '삼성전자', qty: 1, currentPrice: 70000,
      isMock: true, account: { name: '키움 모의', isMock: true },
      bridgeAccountNo: '8012345611', bridgeServerKind: 'real',
      balanceUnloadedReason: 'bridge_down',
    })
    expect(t).toContain('마지막으로 확인했을 때 키움 브리지는 실서버에 로그인해 있었습니다')
    expect(t).toContain('그대로라면 실제 자금으로 나갑니다')
  })

  it('★브리지가 ok 로 답한 회는 종전 그대로다★', () => {
    const args = {
      name: '삼성전자', qty: 10, kind: 'half' as const,
      assetClass: 'stock', symbol: '005930',
      isMock: false, account: { name: '키움 실전', isMock: false },
      bridgeAccountNo: '8012345611', bridgeServerKind: 'real' as const,
    }
    expect(manualSellConfirmText({ ...args, balanceUnloadedReason: 'no_data' })).toBe(manualSellConfirmText(args))
    expect(manualSellConfirmText({ ...args, balanceUnloadedReason: null })).toBe(manualSellConfirmText(args))
  })
})
