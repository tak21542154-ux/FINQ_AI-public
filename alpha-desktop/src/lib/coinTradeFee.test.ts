import { describe, it, expect } from 'vitest'
import {
  COIN_FEE_LABEL,
  COIN_FEE_RATE,
  COIN_FEE_ASSUMED_LABEL,
  COIN_FEE_EXCHANGE_NOTE,
  coinFeeNote,
  coinTradeFee,
  coinBuyTotal,
  coinBuyQtyForBudget,
  coinFeeView,
  coinFeeRateLabel,
  coinFeeNoteFor,
  COIN_FEE_PUBLISHED_NOTE,
  COIN_FEE_PENDING_NOTE,
} from './coinTradeFee'

//  조각 ㋿¹⁹⁵ᶠ′³ᵇ — 요율은 이 앱이 **이미 고객에게 보여 주고 있던** 값이다.
//  새로 지은 숫자가 아니라는 것을 여기서 못박는다(거래소별 표는 만들지 않았다).
describe('coinTradeFee — 표시 줄과 셈이 같은 상수 하나를 읽는다', () => {
  it('요율·라벨은 CoinOrderPanel 이 종전에 하드코딩하던 그 값이다', () => {
    expect(COIN_FEE_RATE).toBe(0.0005)
    expect(COIN_FEE_LABEL).toBe('0.05%')
  })

  it('수수료는 내림하지 않는다 — 잔고 통화가 원화가 아닐 수 있다(USDT)', () => {
    //  종전 표시 줄(`estAmount * 0.0005`)과 같은 수를 낸다.
    expect(coinTradeFee(1234.5678)).toBeCloseTo(1234.5678 * 0.0005, 12)
    expect(coinTradeFee(0)).toBe(0)
    expect(coinTradeFee(-1)).toBe(0)
    expect(coinTradeFee(Number.NaN)).toBe(0)
  })

  it('총 매수금액은 수수료를 얹은 값이다', () => {
    expect(coinBuyTotal(2, 100)).toBeCloseTo(200 + 0.1, 12)
  })

  it('예산으로 살 수 있는 수량은 수수료까지 낸 뒤의 값이다', () => {
    const q = coinBuyQtyForBudget(1_000_000, 100_000_000)
    expect(coinBuyTotal(q, 100_000_000)).toBeCloseTo(1_000_000, 6)
  })

  it('★값을 지어내지 않는다★ 예산·가격이 없으면 0 이다', () => {
    expect(coinBuyQtyForBudget(0, 100)).toBe(0)
    expect(coinBuyQtyForBudget(100, 0)).toBe(0)
    expect(coinBuyQtyForBudget(Number.NaN, 100)).toBe(0)
    expect(coinBuyQtyForBudget(100, Number.NaN)).toBe(0)
    expect(coinBuyQtyForBudget(-1, 100)).toBe(0)
  })
})

//  조각 ㋿¹⁹⁵ᶠ′³ᵇ¹ — 이 요율은 **이 앱의 가정**이지 고객 거래소가 떼는 값이 아니다.
//  저장소에 거래소별 요율이 0줄이라 표를 만들지 않았고(지어내지 않는다), 대신
//  가정임을 화면이 말하게 했다. 그 말이 사라지거나 갈리지 않게 여기서 못박는다.
describe('coinFeeNote — 가정 요율임을 말한다', () => {
  it('라벨은 요율 한 벌에서 파생한다 — 두 벌로 적어 두지 않는다', () => {
    expect(COIN_FEE_ASSUMED_LABEL).toBe('0.05% 가정')
    expect(COIN_FEE_ASSUMED_LABEL.startsWith(COIN_FEE_LABEL)).toBe(true)
  })

  it('안내는 요율을 그대로 싣고, 되돌아오는 이유를 말한다', () => {
    expect(COIN_FEE_EXCHANGE_NOTE).toContain(COIN_FEE_LABEL)
    expect(COIN_FEE_EXCHANGE_NOTE).toContain('거래소가 최종 판정')
    expect(COIN_FEE_EXCHANGE_NOTE).toContain('잔액 부족')
  })

  it('매수 갈래에만 붙는다 — 매도 %는 보유 수량 비율이라 요율이 수량을 넘기지 않는다', () => {
    expect(coinFeeNote({ side: 'buy', estAmount: 1_000_000 })).toBe(COIN_FEE_EXCHANGE_NOTE)
    expect(coinFeeNote({ side: 'sell', estAmount: 1_000_000 })).toBeNull()
  })

  it('예상 금액이 없는 회에는 말하지 않는다 — 되돌아올 주문이 없다', () => {
    expect(coinFeeNote({ side: 'buy', estAmount: 0 })).toBeNull()
    expect(coinFeeNote({ side: 'buy', estAmount: -1 })).toBeNull()
    expect(coinFeeNote({ side: 'buy', estAmount: Number.NaN })).toBeNull()
  })

  it('★값은 한 자도 안 바꿨다★ 요율·수수료 셈은 종전 그대로다', () => {
    expect(COIN_FEE_RATE).toBe(0.0005)
    expect(coinTradeFee(1_000_000)).toBe(500)
    expect(coinBuyTotal(1, 1_000_000)).toBe(1_000_500)
    expect(coinBuyQtyForBudget(1_000_500, 1_000_000)).toBeCloseTo(1, 9)
  })
})

// ── 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ — 거래소가 공시한 요율을 쓰는 회 ─────────────────────────
describe('coinFeeView — 공시 요율과 가정을 가른다', () => {
  it('요율을 못 받은 회는 종전 가정 그대로다(화면이 한 글자도 안 바뀐다)', () => {
    for (const v of [null, undefined, NaN, -0.001, 1, 1.5]) {
      const fee = coinFeeView(v as number | null | undefined)
      expect(fee.known).toBe(false)
      expect(fee.rate).toBe(COIN_FEE_RATE)
      expect(fee.label).toBe(COIN_FEE_ASSUMED_LABEL)
      expect(fee.label).toBe('0.05% 가정')
    }
  })

  it('공시 요율을 받으면 그 값으로 셈하고 「가정」을 떼어 낸다', () => {
    // 실측(2026-09-06 공개 API): 바이낸스 현물 BTC/USDT 테이커 0.001 = 0.1%
    const fee = coinFeeView(0.001)
    expect(fee.known).toBe(true)
    expect(fee.rate).toBe(0.001)
    expect(fee.label).toBe('0.1%')
  })

  it('0% 마켓(수수료 면제)도 공시값이다 — 가정으로 되돌리지 않는다', () => {
    const fee = coinFeeView(0)
    expect(fee.known).toBe(true)
    expect(fee.rate).toBe(0)
    expect(fee.label).toBe('0%')
  })

  it('coinFeeRateLabel — 끝의 0 을 떼어 낸다', () => {
    expect(coinFeeRateLabel(0.0005)).toBe('0.05%')
    expect(coinFeeRateLabel(0.0006)).toBe('0.06%')
    expect(coinFeeRateLabel(0.001)).toBe('0.1%')
    expect(coinFeeRateLabel(0.0025)).toBe('0.25%')
  })
})

describe('요율 인자 — 안 주면 종전 값 그대로다', () => {
  it('coinTradeFee / coinBuyTotal / coinBuyQtyForBudget 기본값이 안 바뀐다', () => {
    expect(coinTradeFee(1_000_000)).toBe(coinTradeFee(1_000_000, COIN_FEE_RATE))
    expect(coinBuyTotal(2, 100)).toBe(coinBuyTotal(2, 100, COIN_FEE_RATE))
    expect(coinBuyQtyForBudget(1000, 10)).toBe(coinBuyQtyForBudget(1000, 10, COIN_FEE_RATE))
  })

  it('요율이 높으면 같은 예산으로 살 수 있는 수량이 준다 — 이것이 되돌아오던 주문이다', () => {
    const assumed = coinBuyQtyForBudget(1_000_000, 100_000_000, COIN_FEE_RATE)
    const real = coinBuyQtyForBudget(1_000_000, 100_000_000, 0.001)
    expect(real).toBeLessThan(assumed)
    // 그 수량으로 실제 요율을 내도 예산을 넘지 않는다(거래소가 되돌리지 않는다).
    expect(real * 100_000_000 * (1 + 0.001)).toBeLessThanOrEqual(1_000_000 + 1e-6)
    // 종전 가정 수량은 실제 요율에서 예산을 **넘는다** — 되돌아오던 그 주문이다.
    expect(assumed * 100_000_000 * (1 + 0.001)).toBeGreaterThan(1_000_000)
  })

  it('이상한 요율은 가정으로 되돌린다 — 지어낸 수로 셈하지 않는다', () => {
    expect(coinTradeFee(1000, NaN)).toBe(coinTradeFee(1000))
    expect(coinBuyQtyForBudget(1000, 10, -1)).toBe(coinBuyQtyForBudget(1000, 10))
  })
})

describe('coinFeeNoteFor — 틀릴 수 있는 방향이 반대라 문장이 갈린다', () => {
  it('가정인 회는 종전 문장 그대로다', () => {
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: false }))
      .toBe(COIN_FEE_EXCHANGE_NOTE)
  })
  it('공시값인 회는 「더 낮을 수 있다」고 말한다(되돌아오지 않는 방향이다)', () => {
    const note = coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: true })
    expect(note).toBe(COIN_FEE_PUBLISHED_NOTE)
    expect(note).toContain('더 낮을 수 있습니다')
    expect(note).not.toContain('잔액 부족')
  })
  it('매도·빈 화면에서 말하지 않는 규칙은 그대로다', () => {
    expect(coinFeeNoteFor({ side: 'sell', estAmount: 1000, known: true })).toBeNull()
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 0, known: true })).toBeNull()
  })
})

// ── 「가정」의 원인 두 갈래 (2026-09-06, 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹) ──────────────────
describe('coinFeeView(source) — 기다리면 오는 값과 영영 안 오는 값을 가른다', () => {
  it('공시 요율을 받은 회는 published — 종전 그대로다', () => {
    expect(coinFeeView(0.001, { expected: true }).source).toBe('published')
    expect(coinFeeView(0.001, { expected: false }).source).toBe('published')
  })

  it('글로벌 + 종목을 고른 회는 pending — 종목바가 지나가면 온다', () => {
    const fee = coinFeeView(null, { expected: true })
    expect(fee.source).toBe('pending')
    // 셈에 쓰는 값은 종전 가정 그대로다 — 수량이 달라지면 안 된다.
    expect(fee.rate).toBe(COIN_FEE_RATE)
    expect(fee.known).toBe(false)
    expect(fee.label).toBe(COIN_FEE_ASSUMED_LABEL)
  })

  it('국내 3사(열쇠가 아예 없는 회)는 unavailable', () => {
    expect(coinFeeView(null, { expected: false }).source).toBe('unavailable')
  })

  it('★안 알려 주면 종전 갈래다★ 이 인자를 모르는 호출부의 화면은 안 바뀐다', () => {
    expect(coinFeeView(null).source).toBe('unavailable')
    expect(coinFeeView(undefined).source).toBe('unavailable')
  })
})

describe('coinFeeNoteFor(source) — 고객이 할 수 있는 일이 다르면 다른 말을 한다', () => {
  it('pending 회는 「아직 받지 못했다 + 다시 누르면 공시 요율」을 말한다', () => {
    const note = coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: false, source: 'pending' })
    expect(note).toBe(COIN_FEE_PENDING_NOTE)
    expect(note).toContain('아직 받지 못해')
    expect(note).toContain('다시 누르면')
    // 되돌아오는 이유는 종전 갈래와 같은 말이다.
    expect(note).toContain('잔액 부족')
  })

  it('★기다리라고 말하지 않는다★ unavailable 회는 종전 문장 그대로다', () => {
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: false, source: 'unavailable' }))
      .toBe(COIN_FEE_EXCHANGE_NOTE)
    expect(COIN_FEE_EXCHANGE_NOTE).not.toContain('다시 누르면')
  })

  it('공시 요율을 받은 회는 pending 문장이 새어 나오지 않는다', () => {
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: true, source: 'published' }))
      .toBe(COIN_FEE_PUBLISHED_NOTE)
  })

  it('★말하지 않는 규칙은 그대로다★ 매도·빈 화면에는 pending 이라도 안 붙는다', () => {
    expect(coinFeeNoteFor({ side: 'sell', estAmount: 1000, known: false, source: 'pending' })).toBeNull()
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 0, known: false, source: 'pending' })).toBeNull()
  })

  it('source 를 안 주면 종전 두 갈래 그대로다', () => {
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: false })).toBe(COIN_FEE_EXCHANGE_NOTE)
    expect(coinFeeNoteFor({ side: 'buy', estAmount: 1000, known: true })).toBe(COIN_FEE_PUBLISHED_NOTE)
  })
})

// ── 조각 ㋿¹⁹⁵ᶠ′³ᵇ¹′ᵃ¹¹ — 요율이 뒤늦게 들어온 회의 수량 칸 ────────────────────
import { coinFeeStaleQtyNote, type CoinPctFill } from './coinTradeFee'

const FILL: CoinPctFill = { qty: '0.01000000', rate: 0.0005, assumed: true, code: 'BTC/USDT' }
const BASE = { fill: FILL, qtyNow: '0.01000000', codeNow: 'BTC/USDT', side: 'buy' as const, rateNow: 0.001, known: true }

describe('coinFeeStaleQtyNote', () => {
  it('가정 요율로 채운 수량이 그대로 있고 공시가 더 높으면 두 요율을 함께 말한다', () => {
    const note = coinFeeStaleQtyNote(BASE)
    expect(note).toContain('0.05% 가정으로')
    expect(note).toContain('0.1%')
    expect(note).toContain('다시 눌러 주세요')
  })

  it('★되돌아오지 않는 일에는 경고하지 않는다★ 요율이 같거나 낮아진 회는 침묵한다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, rateNow: 0.0005 })).toBe('')
    expect(coinFeeStaleQtyNote({ ...BASE, rateNow: 0.0002 })).toBe('')
  })

  it('★손으로 고친 수량에는 서지 않는다★ 그 수는 % 버튼이 넣은 값이 아니다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, qtyNow: '0.02' })).toBe('')
  })

  it('★종목을 바꾼 회에는 서지 않는다★ 그 수량은 이 마켓 이야기가 아니다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, codeNow: 'ETH/USDT' })).toBe('')
    expect(coinFeeStaleQtyNote({ ...BASE, codeNow: null })).toBe('')
  })

  it('아직 공시를 못 받은 회는 pending 안내가 참말이라 이 줄이 겹치지 않는다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, known: false })).toBe('')
  })

  it('매도 갈래는 요율이 셈에 안 들어 서지 않는다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, side: 'sell' })).toBe('')
  })

  it('% 버튼을 누른 적이 없으면 아무 말도 안 한다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, fill: null })).toBe('')
    expect(coinFeeStaleQtyNote({ ...BASE, fill: undefined })).toBe('')
  })

  it('★공시로 채운 값을 가정이라 부르지 않는다★ 공시 → 더 높은 공시로 바뀐 회', () => {
    const note = coinFeeStaleQtyNote({
      ...BASE,
      fill: { ...FILL, rate: 0.0006, assumed: false },
      rateNow: 0.001,
    })
    expect(note).toContain('0.06% 로 계산한 값')
    expect(note).not.toContain('가정')
  })

  it('요율이 수가 아닌 회에는 아무 말도 안 한다', () => {
    expect(coinFeeStaleQtyNote({ ...BASE, rateNow: NaN })).toBe('')
    expect(coinFeeStaleQtyNote({ ...BASE, fill: { ...FILL, rate: NaN } })).toBe('')
  })
})
