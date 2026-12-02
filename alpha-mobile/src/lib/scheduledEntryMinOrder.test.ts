import { describe, expect, it } from 'vitest';
import { scheduledEntryMinOrderError, scheduledEntrySizeError } from './scheduledEntrySize';

/**
 * `scheduledEntryMinOrderError` — ★거래소 최소 주문금액에 못 미치는 ‹사이즈›★.
 *
 * ★무엇을 지키는 시험인가★ 이 문이 사라지면 코인·글로벌 계좌의 고객이
 * ⟪등록은 되는데 조건에 닿는 날 주문이 전부 거절되는⟫ 전략을 세워 두고 카드의
 * 「감시중」 을 읽는다. 문턱 수는 백엔드 `paper_trading_service.MARKETS` 의
 * `min_order_amount` 그대로다 — 그쪽이 바뀌면 이 시험이 먼저 빨강이 되어야 한다.
 */
describe('scheduledEntryMinOrderError — 거래소가 거절할 금액은 등록 전에 막는다', () => {
  it('코인(원화마켓) 5,000원 미만은 막는다', () => {
    const err = scheduledEntryMinOrderError('krw', '3000', 'crypto')
    expect(err).toContain('5,000원');
    expect(err).toContain('거부됩니다');
  })

  it('코인 5,000원 이상은 통과한다 — 문턱은 ⟪미만⟫ 이다', () => {
    expect(scheduledEntryMinOrderError('krw', '5000', 'crypto')).toBeNull();
    expect(scheduledEntryMinOrderError('krw', '500000', 'crypto')).toBeNull();
  })

  it('글로벌 현물 10 USDT · 선물 5 USDT 를 각각 센다', () => {
    expect(scheduledEntryMinOrderError('usdt', '9', 'spot')).toContain('10USDT');
    expect(scheduledEntryMinOrderError('usdt', '10', 'spot')).toBeNull();
    expect(scheduledEntryMinOrderError('usdt', '4', 'futures')).toContain('5USDT');
    expect(scheduledEntryMinOrderError('usdt', '5', 'futures')).toBeNull();
  })

  it('★분할매수는 문턱을 나눠서 넘는다★ 한 조각이 문턱 미만이면 막는다', () => {
    // 20,000원 ÷ 5회 = 한 조각 4,000원 — 조각마다 거절된다(`engine:3625`).
    const err = scheduledEntryMinOrderError('krw', '20000', 'crypto', 5)
    expect(err).toContain('한 조각 4,000원');
    expect(err).toContain('분할매수 횟수');
    expect(err).toContain('25,000원');
    // 25,000 ÷ 5 = 5,000 — 딱 문턱이라 통과한다.
    expect(scheduledEntryMinOrderError('krw', '25000', 'crypto', 5)).toBeNull();
  })

  it('★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 막지 않는다(§178)', () => {
    for (const bad of [null, undefined, '', 'abc', 0, -3, 1] as const) {
      // 6,000원은 1회로는 통과한다 — 지어낸 횟수로 나누면 빨강이 된다.
      expect(scheduledEntryMinOrderError('krw', '6000', 'crypto', bad)).toBeNull();
    }
  })
})

describe('scheduledEntryMinOrderError — 침묵해야 하는 회(§178)', () => {
  it('문턱이 0 인 자산군은 0픽셀이다 — 국내·해외주식은 최소 주문금액 규정이 없다', () => {
    expect(scheduledEntryMinOrderError('krw', '1000', 'stock')).toBeNull();
    expect(scheduledEntryMinOrderError('usdt', '1', 'us_stock')).toBeNull();
  })

  it('★단위가 문턱의 통화와 다르면 셀 수가 없다★ — 0픽셀이다', () => {
    // 코인의 5,000 은 ⟪원⟫ 이다 — USDT 로 고른 회에 그 수로 막으면 거짓이다.
    expect(scheduledEntryMinOrderError('usdt', '3', 'crypto')).toBeNull();
    // 글로벌의 10·5 는 ⟪USDT⟫ 다.
    expect(scheduledEntryMinOrderError('krw', '3000', 'spot')).toBeNull();
    expect(scheduledEntryMinOrderError('krw', '3000', 'futures')).toBeNull();
  })

  it('금액이 아닌 단위는 보지 않는다 — `shares`·`percent_balance`', () => {
    expect(scheduledEntryMinOrderError('shares', '0.001', 'crypto')).toBeNull();
    expect(scheduledEntryMinOrderError('percent_balance', '1', 'crypto')).toBeNull();
  })

  it('처음 보는·빈 자산군은 0픽셀이다 — 지어낸 문턱으로 막지 않는다', () => {
    for (const ac of ['', '   ', null, undefined, 'kr_futures', 'nasdaq_mini'] as const) {
      expect(scheduledEntryMinOrderError('krw', '10', ac)).toBeNull();
    }
  })

  it('빈칸·글자·0 이하는 형제 문이 말한다 — 같은 회에 두 마디를 하지 않는다', () => {
    for (const raw of ['', '   ', 'abc', '.', '0', '-3000']) {
      expect(scheduledEntryMinOrderError('krw', raw, 'crypto')).toBeNull();
    }
  })
})

describe('배선 — 세 화면이 부르는 앞문이 이 말을 실어 보낸다', () => {
  it('`scheduledEntrySizeError` 가 코인 3,000원을 막는다', () => {
    expect(scheduledEntrySizeError('krw', '3000', 'crypto')).toContain('거래소 최소 주문금액');
  })

  it('★종전 문장은 한 글자도 안 바뀐다★ 주식류 1 미만·빈칸은 그대로다', () => {
    expect(scheduledEntrySizeError('shares', '', 'stock')).toBe('사이즈 입력');
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).toContain('수량은 1주 이상이어야 합니다');
    // 국내주식 금액 사이즈는 문턱이 없어 종전처럼 통과한다.
    expect(scheduledEntrySizeError('krw', '1000', 'stock')).toBeNull();
  })
})
