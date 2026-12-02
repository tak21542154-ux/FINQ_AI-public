import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { scheduledHalfSellMinOrderNote } from './scheduledEntry'

/**
 * `scheduledHalfSellMinOrderNote` — ★절반익절이 파는 ⟪보유의 절반⟫ 이 문턱 미만인 회★.
 *
 * ★무엇을 지키는 시험인가★ 이 줄이 사라지면 코인 계좌의 고객이 ⟨사이즈 8,000원 ·
 * 목표선 +5% · 보유수량 50%⟩ 를 등록해 두고, 값이 +5% 에 닿는 날 ⟪절반매도 4,200원 이
 * 거래소 문턱 5,000원 에 걸려 거부되는 것⟫ 을 아무 말도 없이 겪는다 — 그리고 거부된
 * 회에는 엔진이 ⟪3) 청산⟫ 블록에 닿지 못해 ★익절·트레일링이 평가조차 되지 않는다★
 * (`half_sold` 가 True 가 되지 못해 다음 점검에도 같은 자리에서 멈춘다).
 * 문턱 수는 백엔드 `paper_trading_service.MARKETS` 그대로다.
 */
describe('scheduledHalfSellMinOrderNote — 절반이 문턱 미만이면 등록 자리에서 말한다', () => {
  it('코인 8,000원 × 목표선 +5% — ⟪4,200원⟫ 이 ⟪5,000원⟫ 에 못 미친다고 말한다', () => {
    const note = scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5) ?? ''
    expect(note).toContain('4,200원')
    expect(note).toContain('5,000원')
    expect(note).toContain('거부')
  })

  it('★익절·트레일링이 평가조차 되지 않는다★ 는 사실을 적는다 — 이게 형제 둘과 다른 점이다', () => {
    const note = scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5) ?? ''
    expect(note).toContain('익절·트레일링이 평가조차 되지 않아')
    // ★손절·보유선은 ⟪그대로 나간다⟫ — 적으면 거짓이다(§178 · 머리말 ⑸)★
    expect(note).not.toContain('손절')
  })

  it('금액이 ⟪진입가 기준⟫ 임을 적는다 — 청산가는 등록 시점에 모른다(§178)', () => {
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5)).toContain('진입가 기준')
  })

  it('필요 상승률은 ⟪2 × 문턱 ÷ 사이즈⟫ 이고 ★언제나 목표선보다 크다★', () => {
    // 2 × 5,000 ÷ 8,000 = 1.25 ⟹ 25% (목표선 5% 보다 크다)
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5)).toContain('25% 이상 오른 뒤')
  })

  it('고치는 법 둘을 적는다 — ⟪보유수량 100%⟫ 와 ⟪사이즈 올림⟫', () => {
    const note = scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5) ?? ''
    expect(note).toContain('보유수량을 100%(전량익절)로 두거나')
    // 2 × 5,000 ÷ 1.05 = 9,523.8… ⟹ 고객이 적는 자리(100원)로 ★올림★ 해 9,600원
    expect(note).toContain('9,600원 이상')
  })

  it('★그 사이즈는 실제로 문턱을 넘는다 — 올림이 거짓이 아니다★', () => {
    expect(scheduledHalfSellMinOrderNote('krw', '9600', 'crypto', 5)).toBeNull()
    // 한 자리 아래는 아직 못 넘는다(9,500 ÷ 2 × 1.05 = 4,987.5) — 올림이 필요한 까닭이다.
    expect(scheduledHalfSellMinOrderNote('krw', '9500', 'crypto', 5)).not.toBeNull()
  })

  it('글로벌 현물·선물도 ⟪각자의 문턱⟫ 으로 센다 — 지어낸 수 0개', () => {
    // spot 10 USDT: 15 ÷ 2 × 1.05 = 7.875 < 10
    const spot = scheduledHalfSellMinOrderNote('usdt', '15', 'spot', 5) ?? ''
    expect(spot).toContain('7.875USDT')
    expect(spot).toContain('10USDT')
    // futures 5 USDT: 8 ÷ 2 × 1.05 = 4.2 < 5
    expect(scheduledHalfSellMinOrderNote('usdt', '8', 'futures', 5)).toContain('4.2USDT')
    // 그 문턱을 넘는 사이즈는 0픽셀이다.
    expect(scheduledHalfSellMinOrderNote('usdt', '30', 'spot', 5)).toBeNull()
  })
})

describe('모르면 침묵한다(§178) — 0픽셀이어야 하는 회', () => {
  it('절반익절이 안 실리는 회는 0줄이다 — 부르는 쪽이 `null` 을 넘긴다', () => {
    // 보유수량 100%·자동보유선·목표선 범위 밖 ⟹ `envSentHalfSellPct` 가 `null` 이다.
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', null)).toBeNull()
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', undefined)).toBeNull()
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 0)).toBeNull()
  })

  it('차수 물타기가 도는 회는 침묵한다 — 보유가 늘면 절반도 커진다', () => {
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'crypto', 5, true)).toBeNull()
  })

  it('문턱이 없는 자산군은 0픽셀이다 — 국내주식·해외주식', () => {
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'stock', 5)).toBeNull()
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'us_stock', 5)).toBeNull()
  })

  it('‹수량› 단위 계좌는 0픽셀이다 — 그 실패는 ⟪0계약⟫ 이라 형제 몫이다', () => {
    // 국내 파생은 표에 키가 없고, 단위가 어긋난 회도 센다고 하지 않는다.
    expect(scheduledHalfSellMinOrderNote('shares', '1', 'kr_futures', 5)).toBeNull()
    expect(scheduledHalfSellMinOrderNote('krw', '8000', 'spot', 5)).toBeNull()
  })

  it('빈칸·글자·0 이하는 ⟪사는 쪽 앞문⟫ 이 말한다 — 같은 회에 두 마디를 하지 않는다', () => {
    for (const v of ['', '   ', 'abc', '0', '-5000']) {
      expect(scheduledHalfSellMinOrderNote('krw', v, 'crypto', 5)).toBeNull()
    }
  })
})

describe('근거가 ⟪지금 소스⟫ 와 어긋나면 먼저 빨강이 된다', () => {
  it('엔진은 ⟪보유의 절반⟫ 을 팔고 금액 단위는 `int()` 가 없다', () => {
    const eng = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    )
    expect(eng).toContain('sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2')
  })

  it('★거부된 회는 ⟪3) 청산⟫ 에 닿지 못한다 — ⟪수량 0⟫ 갈래 하나만 통과한다★', () => {
    const eng = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    )
    // 이 게이트가 느슨해지면(거절도 통과시키면) 이 줄의 「평가조차 되지 않아」 가 거짓이 된다.
    expect(eng).toContain('if not getattr(strategy, "_half_sell_qty_zero", False):')
  })

  it('폼은 ⟪같은 목표선⟫ 을 트리거와 익절선에 싣는다 — 그래서 익절이 막힌다', () => {
    const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
    expect(src).toContain('const halfSellPct = holdQtyNum < 100 ? Number(target) : null')
    expect(src).toContain('take_profit_pct: Math.abs(num(target)) || 2')
  })
})

describe('배선 — 등록 화면이 이 줄을 실제로 그린다', () => {
  it('PC 「➕ 새 전략 등록」 가 그 함수를 부르고 ⚠ 상자에 펼친다', () => {
    const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
    expect(src).toContain('scheduledHalfSellMinOrderNote')
    // ★부르기만 하고 ⟪그리지 않는⟫ 배선을 잡는다★
    expect(src).toContain('...halfSellMinOrderNotes')
    // ★등록이 싣는 그 트리거로 센다★ 원값으로 세면 서버가 받지도 않는 수로 말한다.
    expect(src).toContain('envSentHalfSellPct({ holdQty, holdLineMode }, Number(target))')
  })
})
