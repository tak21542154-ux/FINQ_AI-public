import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { scheduledExitMinOrderNote } from './scheduledEntry'

/**
 * `scheduledExitMinOrderNote` — ★청산 조각이 거래소 최소 주문금액에 못 미치는 회★.
 *
 * ★무엇을 지키는 시험인가★ 이 줄이 사라지면 코인·글로벌 계좌의 고객이
 * ⟨사이즈 20,000원 × 분할매도 5회⟩ 를 등록해 두고, 손절선을 지나는 날 ⟪조각마다
 * 거래소가 거절해 포지션이 그대로 남는 것⟫ 을 아무 말도 없이 겪는다
 * (엔진은 `split_sell_done` 을 늘리지 않고 다음 폴링에 또 같은 조각을 던진다).
 * 문턱 수는 백엔드 `paper_trading_service.MARKETS` 그대로다 — 그쪽이 바뀌면
 * 형제 시험(`scheduledEntryMinOrder.test.ts`)과 함께 먼저 빨강이 되어야 한다.
 */
describe('scheduledExitMinOrderNote — 청산 조각이 문턱 미만이면 등록 자리에서 말한다', () => {
  it('코인 20,000원 × 분할매도 5회 — 한 조각 4,000원 이라 말한다', () => {
    const note = scheduledExitMinOrderNote('krw', '20000', 'crypto', 5)
    expect(note).toContain('분할매도 5회')
    expect(note).toContain('4,000원')
    expect(note).toContain('5,000원')
    expect(note).toContain('거부')
  })

  it('조각이 ⟪진입가 기준⟫ 임을 적는다 — 청산가는 등록 시점에 모른다(§178)', () => {
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5)).toContain('진입가 기준')
  })

  it('문턱을 넘는 데 필요한 상승률을 적는다 — 4,000원 → 5,000원 은 25%', () => {
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5)).toContain('25% 이상')
  })

  it('고치는 법 둘을 적는다 — 조각 수를 줄이거나 사이즈를 올리거나', () => {
    const note = scheduledExitMinOrderNote('krw', '20000', 'crypto', 5) ?? ''
    expect(note).toContain('4회 이하')          // 20,000 ÷ 5,000 = 4조각까지 된다
    expect(note).toContain('25,000원 이상')      // 5,000 × 5회
  })

  it('조각 수를 1 로 줄여야 하는 회는 ⟪4회 이하⟫ 같은 거짓을 적지 않는다', () => {
    const note = scheduledExitMinOrderNote('krw', '7000', 'crypto', 5) ?? ''
    expect(note).toContain('1회로 두거나')
    expect(note).not.toContain('0회')
  })

  it('경계 — 한 조각이 정확히 문턱이면 0픽셀이다(⟪미만⟫ 만 거절된다)', () => {
    expect(scheduledExitMinOrderNote('krw', '25000', 'crypto', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '24999', 'crypto', 5)).not.toBeNull()
  })

  it('분할매도 1회·0·빈칸·글자는 0픽셀 — 전량청산은 조각이 없다', () => {
    for (const c of [1, 0, -3, null, undefined, '', 'abc', 0.5] as Array<number | string | null | undefined>) {
      expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', c)).toBeNull()
    }
  })

  it('차수 물타기가 도는 회는 침묵한다 — 보유가 늘면 조각도 커진다(§178)', () => {
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5, true)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5, false)).not.toBeNull()
  })

  it('글로벌 현물 10 USDT · 선물 5 USDT 를 각각 센다', () => {
    expect(scheduledExitMinOrderNote('usdt', '20', 'spot', 3)).toContain('10USDT')
    expect(scheduledExitMinOrderNote('usdt', '30', 'spot', 3)).toBeNull()
    expect(scheduledExitMinOrderNote('usdt', '12', 'futures', 3)).toContain('5USDT')
    expect(scheduledExitMinOrderNote('usdt', '15', 'futures', 3)).toBeNull()
  })

  it('문턱이 없는 자산군·처음 보는 자산군은 0픽셀이다', () => {
    expect(scheduledExitMinOrderNote('krw', '1000', 'stock', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '1000', 'us_stock', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '1000', 'kr_futures', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '1000', 'new_market', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '1000', null, 5)).toBeNull()
  })

  it('단위가 문턱의 통화와 다르면 셀 수 없어 0픽셀이다', () => {
    expect(scheduledExitMinOrderNote('usdt', '20', 'crypto', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('krw', '20000', 'spot', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('shares', '1', 'crypto', 5)).toBeNull()
    expect(scheduledExitMinOrderNote('percent_balance', '10', 'crypto', 5)).toBeNull()
  })

  it('사이즈가 빈칸·0·음수·글자인 회는 ⟪사는 쪽 앞문⟫ 몫이라 침묵한다', () => {
    for (const v of ['', '0', '-5000', 'abc', '.']) {
      expect(scheduledExitMinOrderNote('krw', v, 'crypto', 5)).toBeNull()
    }
  })

  it('컴플라이언스 — 금지표현이 0건이다', () => {
    const note = scheduledExitMinOrderNote('krw', '20000', 'crypto', 5) ?? ''
    for (const bad of ['자동매매', '수익보장', '보장', '추천', '자문', '일임', '원금', '안전']) {
      expect(note).not.toContain(bad)
    }
  })

  it('배선 — 등록 화면이 이 한 벌을 실제로 부른다', () => {
    const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
    expect(src).toContain('scheduledExitMinOrderNote(')
    expect(src).toContain('exitMinOrderNote')
    expect(src).toContain('...exitMinOrderNotes')
  })
})
