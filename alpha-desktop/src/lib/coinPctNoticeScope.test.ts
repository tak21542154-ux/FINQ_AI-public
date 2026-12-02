import { describe, it, expect } from 'vitest'
import {
  coinBalanceBasisKey,
  coinPctNoticeAboutBalance,
  coinPctNoticeSurvivesOrder,
  coinPctNoticeText,
} from './coinPctNoticeScope'
import { COIN_PCT_NO_PRICE_NOTE, COIN_PCT_NO_STOCK_NOTE, coinPctQty, coinHoldPctQty } from './coinPctQty'
import { coinPctBudget } from './coinPctBudget'

// 실제로 화면에 서는 문장으로 못박는다 — 문자열을 여기 다시 적으면 제품이 문구를
// 고칠 때 테스트만 옛말을 지켜 통과한다.
function noteOf(r: { kind: string; note?: string }): string {
  expect(r.kind).toBe('notice')
  return r.note as string
}

describe('coinPctNoticeAboutBalance', () => {
  it('잔고 값을 실은 사유는 잔고 이야기다 — 매수', () => {
    const r = coinPctBudget({
      side: 'buy', assetClass: 'crypto', canAsk: true, availState: 'ok',
      avail: 0, availNote: null, totalAsset: 1_000_000, holdings: [], code: 'KRW-BTC',
    })
    expect(coinPctNoticeAboutBalance(noteOf(r as never))).toBe(true)
  })

  it('잔고 값을 실은 사유는 잔고 이야기다 — 매도(매도가능 0)', () => {
    const r = coinPctBudget({
      side: 'sell', assetClass: 'crypto', canAsk: true, availState: 'ok',
      avail: 1000, availNote: null, totalAsset: 0,
      holdings: [{ currency: 'BTC', balance: 0.5, available: 0 }] as never,
      code: 'KRW-BTC',
    })
    expect(coinPctNoticeAboutBalance(noteOf(r as never))).toBe(true)
  })

  it('1틱 미만 사유도 잔고 값을 싣는다', () => {
    const r = coinPctQty({ budget: 1, pct: 10, price: 100_000_000, hasStock: true, quote: 'KRW' })
    expect(coinPctNoticeAboutBalance(noteOf(r as never))).toBe(true)
  })

  it('보유 1틱 미만 사유도 잔고 이야기다', () => {
    const r = coinHoldPctQty({ held: 0.5, pct: 0.0000001, symbol: 'BTC' })
    expect(coinPctNoticeAboutBalance(noteOf(r as never))).toBe(true)
  })

  it('현재가를 못 받았다는 사유는 잔고와 무관하다', () => {
    const r = coinPctQty({ budget: 1_000_000, pct: 10, price: 0, hasStock: true, quote: 'KRW' })
    expect(noteOf(r as never)).toBe(COIN_PCT_NO_PRICE_NOTE)
    expect(coinPctNoticeAboutBalance(COIN_PCT_NO_PRICE_NOTE)).toBe(false)
  })

  it('종목을 안 골랐다는 사유도 잔고와 무관하다', () => {
    expect(coinPctNoticeAboutBalance(COIN_PCT_NO_STOCK_NOTE)).toBe(false)
  })

  it('빈 줄은 서 있는 줄이 아니다', () => {
    expect(coinPctNoticeAboutBalance('')).toBe(false)
  })
})

describe('coinPctNoticeSurvivesOrder', () => {
  const balanceNote = noteOf(
    coinPctQty({ budget: 1, pct: 10, price: 100_000_000, hasStock: true, quote: 'KRW' }) as never,
  )

  it('접수된 회에는 잔고 사유를 거둔다', () => {
    expect(coinPctNoticeSurvivesOrder(balanceNote, 'accepted')).toBe(false)
  })

  it('접수돼도 잔고와 무관한 사유는 그대로 둔다 — 여전히 참이다', () => {
    expect(coinPctNoticeSurvivesOrder(COIN_PCT_NO_PRICE_NOTE, 'accepted')).toBe(true)
  })

  it('거부된 회는 잔고가 그대로라 사유가 아직 참이다', () => {
    expect(coinPctNoticeSurvivesOrder(balanceNote, 'rejected')).toBe(true)
  })

  it('접수됐는지 모르는 회(타임아웃)에는 지우지 않는다', () => {
    expect(coinPctNoticeSurvivesOrder(balanceNote, 'unknown')).toBe(true)
  })

  it('보내지도 못한 회는 말할 것도 없다', () => {
    expect(coinPctNoticeSurvivesOrder(balanceNote, 'not_sent')).toBe(true)
  })

  it('빈 줄은 어느 갈래에서도 건드릴 것이 없다', () => {
    expect(coinPctNoticeSurvivesOrder('', 'accepted')).toBe(true)
  })
})

// ── 잔고가 15초 폴링으로 다시 읽힌 회 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹) ────────────────────
//  주문을 안 내도 같은 병이 있다 — 상자만 새 값으로 바뀌고 아래 사유줄은 옛 값을
//  근거로 「입금하라」고 계속 시켰다. 근거가 **실제로** 달라진 회에만 거둔다.

/** 화면이 실제로 세우는 문장을 그대로 가져온다 — 문자열을 여기 다시 적지 않는다. */
function zeroBalanceNote(avail: number): string {
  const r = coinPctBudget({
    side: 'buy', assetClass: 'crypto', canAsk: true, availState: 'ok',
    avail, availNote: null, totalAsset: 1_000_000, holdings: [], code: 'KRW-BTC',
  })
  return noteOf(r as never)
}

describe('coinBalanceBasisKey', () => {
  it('같은 잔고는 같은 글자다 — 폴링이 돌기만 한 회는 사유가 아직 참이다', () => {
    const a = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    const b = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    expect(a).toBe(b)
  })

  it('매매가능이 달라지면 다른 글자다', () => {
    const a = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    const b = coinBalanceBasisKey({ availState: 'ok', avail: 1_200_000, holdings: [] })
    expect(a).not.toBe(b)
  })

  it('보유 수량이 달라지면 다른 글자다', () => {
    const a = coinBalanceBasisKey({
      availState: 'ok', avail: 1000, holdings: [{ currency: 'BTC', balance: 0.5, available: 0 }],
    })
    const b = coinBalanceBasisKey({
      availState: 'ok', avail: 1000, holdings: [{ currency: 'BTC', balance: 0.5, available: 0.5 }],
    })
    expect(a).not.toBe(b)
  })

  it('순서만 바뀐 보유 목록은 달라진 것이 아니다 — 참인 안내가 깜빡이면 안 된다', () => {
    const a = coinBalanceBasisKey({
      availState: 'ok', avail: 1000,
      holdings: [{ currency: 'BTC', balance: 0.5 }, { currency: 'ETH', balance: 2 }],
    })
    const b = coinBalanceBasisKey({
      availState: 'ok', avail: 1000,
      holdings: [{ currency: 'ETH', balance: 2 }, { currency: 'BTC', balance: 0.5 }],
    })
    expect(a).toBe(b)
  })

  it("'못 받았다'(null)와 '받아 보니 0'은 같은 글자가 아니다", () => {
    const unknown = coinBalanceBasisKey({ availState: 'error', avail: null, holdings: null })
    const zero = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    expect(unknown).not.toBe(zero)
  })

  it('조회 상태·실패 사유가 달라지면 다른 글자다 — 401 이 타임아웃으로 바뀐 회', () => {
    const base = { availState: 'error' as const, avail: null, holdings: null }
    expect(coinBalanceBasisKey({ ...base, availNote: '인증이 만료되었습니다' }))
      .not.toBe(coinBalanceBasisKey({ ...base, availNote: '서버가 응답하지 않습니다' }))
    expect(coinBalanceBasisKey({ ...base, availNote: null }))
      .not.toBe(coinBalanceBasisKey({ availState: 'loading', avail: null, holdings: null, availNote: null }))
  })
})

describe('coinPctNoticeText — 잔고가 다시 읽힌 회', () => {
  it('잔고가 그대로면 사유도 아직 참이다 — 15초마다 깜빡이지 않는다', () => {
    const key = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    const note = zeroBalanceNote(0)
    expect(coinPctNoticeText({ note, basis: key }, key)).toBe(note)
  })

  it('입금이 들어와 잔고가 달라지면 옛 사유는 거둔다', () => {
    const raisedAt = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    const now = coinBalanceBasisKey({ availState: 'ok', avail: 1_200_000, holdings: [] })
    expect(coinPctNoticeText({ note: zeroBalanceNote(0), basis: raisedAt }, now)).toBe('')
  })

  it('잔고와 무관한 사유는 잔고가 바뀌어도 그대로다 — 참인 안내를 지우지 않는다', () => {
    const raisedAt = coinBalanceBasisKey({ availState: 'ok', avail: 1000, holdings: [] })
    const now = coinBalanceBasisKey({ availState: 'ok', avail: 2000, holdings: [] })
    expect(coinPctNoticeText({ note: COIN_PCT_NO_PRICE_NOTE, basis: raisedAt }, now))
      .toBe(COIN_PCT_NO_PRICE_NOTE)
    expect(coinPctNoticeText({ note: COIN_PCT_NO_STOCK_NOTE, basis: raisedAt }, now))
      .toBe(COIN_PCT_NO_STOCK_NOTE)
  })

  it('사유가 없으면 빈 문자열이다 — 줄 자체가 안 그려진다', () => {
    const key = coinBalanceBasisKey({ availState: 'ok', avail: 0, holdings: [] })
    expect(coinPctNoticeText(null, key)).toBe('')
    expect(coinPctNoticeText({ note: '', basis: key }, key)).toBe('')
  })
})
