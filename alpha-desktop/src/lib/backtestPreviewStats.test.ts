import { describe, it, expect } from 'vitest'
import {
  NO_TRADE_STAT_NOTE,
  UNMEASURABLE,
  avgReturnText,
  hasNoCountedTrades,
  noTradeStatNote,
  unmeasurableColor,
  nearMissText,
  winRateText,
  backtestPriceText,
  backtestPriceUnit,
  backtestPriceHeader,
} from './backtestPreviewStats'

// 백엔드 `_stats([], [1.0]*30, '1d')` 를 실제로 불러 받은 값 그대로다(2026-08-28 실측).
const ZERO_TRADE_RESULT = {
  status: 'ok',
  trade_count: 0,
  win_count: 0,
  loss_count: 0,
  win_rate: 0.0,
  total_return_pct: 0.0,
  avg_return_pct: 0.0,
  mdd_pct: 0.0,
  sharpe: null,
}

describe('hasNoCountedTrades', () => {
  it('거래 0건이라고 분명히 말한 응답에만 참이다', () => {
    expect(hasNoCountedTrades(ZERO_TRADE_RESULT)).toBe(true)
  })

  it('거래가 있으면 거짓이다', () => {
    expect(hasNoCountedTrades({ trade_count: 1 })).toBe(false)
    expect(hasNoCountedTrades({ trade_count: 37 })).toBe(false)
  })

  it('★필드를 안 주는 구버전 백엔드의 결과를 지우지 않는다★', () => {
    // 없는 근거로 고객의 승률을 `-` 로 뺏으면 그것도 §178 위반이다.
    expect(hasNoCountedTrades({ win_rate: 62.5 })).toBe(false)
    expect(hasNoCountedTrades({ trade_count: null })).toBe(false)
    expect(hasNoCountedTrades(null)).toBe(false)
    expect(hasNoCountedTrades(undefined)).toBe(false)
  })
})

describe('winRateText — ★핵심 회귀★', () => {
  it('거래 0건이면 0.0% 가 아니라 `-` 다', () => {
    // 예전 코드는 `(win_rate ?? 0).toFixed(1)%` 로 '0.0%' 를 찍었고, 고객은 그것을
    // '한 번도 못 이기는 전략' 으로 읽었다. 사실은 한 번도 사지 않았다.
    expect(winRateText(ZERO_TRADE_RESULT)).toBe(UNMEASURABLE)
    expect(winRateText(ZERO_TRADE_RESULT)).not.toContain('0.0')
  })

  it('거래가 있으면 예전과 한 글자도 같다', () => {
    expect(winRateText({ trade_count: 8, win_rate: 62.5 })).toBe('62.5%')
    expect(winRateText({ trade_count: 4, win_rate: 0 })).toBe('0.0%')  // 4번 사서 4번 다 진 것 — 진짜 0%
    expect(winRateText({ trade_count: 3, win_rate: 100 })).toBe('100.0%')
  })
})

describe('avgReturnText — ★핵심 회귀★', () => {
  it('거래 0건이면 +0.00% 가 아니라 `-` 다', () => {
    expect(avgReturnText(ZERO_TRADE_RESULT)).toBe(UNMEASURABLE)
  })

  it('거래가 있으면 예전 fmtPct 와 한 글자도 같다', () => {
    expect(avgReturnText({ trade_count: 5, avg_return_pct: 1.234 })).toBe('+1.23%')
    expect(avgReturnText({ trade_count: 5, avg_return_pct: -2.5 })).toBe('-2.50%')
    expect(avgReturnText({ trade_count: 2, avg_return_pct: 0 })).toBe('+0.00%')  // 진짜 본전
  })
})

describe('unmeasurableColor — 안 잰 값을 물들이지 않는다', () => {
  it('거래 0건이면 무채색으로 못 박는다', () => {
    expect(unmeasurableColor(ZERO_TRADE_RESULT)).toBe('text-slate-500')
  })

  it('거래가 있으면 null — 호출부의 손익 색 규칙을 그대로 쓴다', () => {
    expect(unmeasurableColor({ trade_count: 5 })).toBeNull()
    expect(unmeasurableColor(null)).toBeNull()
  })
})

describe('noTradeStatNote — `-` 를 설명 없이 두지 않는다', () => {
  it('거래 0건일 때만 붙는다', () => {
    expect(noTradeStatNote(ZERO_TRADE_RESULT)).toBe(NO_TRADE_STAT_NOTE)
    expect(noTradeStatNote({ trade_count: 5 })).toBeNull()
    expect(noTradeStatNote(null)).toBeNull()
  })

  it("'0% 가 아니다' 를 명시한다 — 이 말이 없으면 `-` 를 고장으로 읽는다", () => {
    expect(NO_TRADE_STAT_NOTE).toContain('0% 가 아니라')
    expect(NO_TRADE_STAT_NOTE).toContain(UNMEASURABLE)
  })

  it('나머지 칸의 0 은 진짜라고 함께 밝힌다 — 표 전체를 못 믿게 만들지 않는다', () => {
    expect(NO_TRADE_STAT_NOTE).toContain('실제로 0')
  })

  it('전략이 나쁘다고 단정하지 않는다 — 우리가 아는 것은 진입이 없었다는 것뿐이다', () => {
    expect(NO_TRADE_STAT_NOTE).not.toContain('손실')
    expect(NO_TRADE_STAT_NOTE).not.toContain('실패')
  })
})

/**
 * `near_miss` — "안 샀다" 다음에 고객이 실제로 할 수 있는 일.
 * 백엔드 `_near_miss()`(`tests/test_backtest_near_miss.py` 로 실측 고정)가 주는 모양.
 */
describe('nearMissText — 기준까지 얼마나 모자랐는가', () => {
  const BELOW = {
    trade_count: 0,
    near_miss: { metric: 'close', op: 'below', threshold: 50, value: 100, gap: 50, date: '2026-08-01' },
  }

  it('날짜·값·기준·모자란 만큼을 한 줄로 말한다', () => {
    const t = nearMissText(BELOW)!
    expect(t).toContain('2026-08-01')
    expect(t).toContain('종가 100')
    expect(t).toContain('50 이하')
    expect(t).toContain('50 모자랐습니다')
  })

  it('기준 이상 전략이면 방향이 뒤집힌다', () => {
    const t = nearMissText({
      trade_count: 0,
      near_miss: { metric: 'close', op: 'above', threshold: 500, value: 129, gap: 371, date: '2026-08-30' },
    })!
    expect(t).toContain('500 이상')
    expect(t).toContain('371 모자랐습니다')
  })

  it('RSI 는 소수 한 자리로 — 가격 자릿수를 쓰지 않는다', () => {
    const t = nearMissText({
      trade_count: 0,
      near_miss: { metric: 'rsi', op: 'below', threshold: 30, value: 42.37, gap: 12.37, date: '2026-08-15' },
    })!
    expect(t).toContain('RSI 42.4')
    expect(t).toContain('30.0 이하')
    expect(t).toContain('12.4 모자랐습니다')
  })

  it('국내 주가는 천단위로 끊어 읽힌다', () => {
    const t = nearMissText({
      trade_count: 0,
      near_miss: { metric: 'close', op: 'below', threshold: 68000, value: 71500, gap: 3500, date: '2026-08-14' },
    })!
    expect(t).toContain('71,500')
    expect(t).toContain('68,000')
  })

  it('코인처럼 작은 값도 뭉개지 않는다', () => {
    const t = nearMissText({
      trade_count: 0,
      near_miss: { metric: 'close', op: 'below', threshold: 0.00012, value: 0.00034, gap: 0.00022, date: '2026-08-14' },
    })!
    expect(t).toContain('0.00034')
    expect(t).toContain('0.00012')
  })

  it('★근거가 없으면 아무 말도 안 한다★ — 예전 화면과 한 글자도 같다', () => {
    expect(nearMissText(null)).toBeNull()
    expect(nearMissText({ trade_count: 0 })).toBeNull()                      // 구버전 백엔드
    expect(nearMissText({ trade_count: 0, near_miss: null })).toBeNull()     // 조건식·즉시진입
    expect(nearMissText({ trade_count: 5, near_miss: BELOW.near_miss })).toBeNull()  // 거래가 있다
  })

  it('숫자가 아닌 값이 와도 지어내지 않는다', () => {
    expect(nearMissText({ trade_count: 0, near_miss: { value: null, threshold: 50 } })).toBeNull()
    expect(nearMissText({ trade_count: 0, near_miss: { value: 100, threshold: null } })).toBeNull()
    expect(nearMissText({ trade_count: 0, near_miss: { value: NaN, threshold: 50 } })).toBeNull()
  })

  it('gap 이 없으면 값과 기준으로 직접 센다 — 빈칸을 남기지 않는다', () => {
    const t = nearMissText({
      trade_count: 0,
      near_miss: { metric: 'close', op: 'below', threshold: 50, value: 100, date: '2026-08-01' },
    })!
    expect(t).toContain('50 모자랐습니다')
  })

  it('전략이 나쁘다고 단정하지 않는다 — 우리가 아는 것은 안 닿았다는 것뿐이다', () => {
    const t = nearMissText(BELOW)!
    expect(t).not.toContain('손실')
    expect(t).not.toContain('실패')
    expect(t).not.toContain('추천')
  })
})

describe('backtestPriceText — 자산군마다 통화가 다르다', () => {
  it('코인 선물(USDT)의 저가 코인을 0 이라고 쓰지 않는다 — 고치기 전 결함', () => {
    // 고치기 전: 주식 표기(소수 4자리)라 `0` 이었다.
    expect(backtestPriceText(0.00004509, 'futures')).not.toBe('0')
    expect(backtestPriceText(0.00004509, 'futures')).toContain('0.0000450')
  })

  it('코인 선물의 큰 값에서 소수점을 지우지 않는다 — 받은 값을 우리가 지우지 않는다', () => {
    // 고치기 전: `n >= 1000` 이라 반올림돼 `82,151` 이었다.
    expect(backtestPriceText(82150.5, 'futures')).toBe('82,150.5')
  })

  it('업비트 원화(crypto)는 KRW 호가단위 표 그대로다', () => {
    expect(backtestPriceText(0.000401, 'crypto')).toBe('0.000401')
    expect(backtestPriceText(110997000, 'crypto')).toBe('110,997,000')
  })

  it('주식 표기는 한 글자도 바뀌지 않았다', () => {
    expect(backtestPriceText(71500, 'stock')).toBe('71,500')
    expect(backtestPriceText(234.5678, 'us_stock')).toBe('234.5678')
    expect(backtestPriceText(999.5, 'stock')).toBe('999.5')
  })

  it('모르는 자산군에 통화를 지어내지 않는다 — 주식 표기 그대로', () => {
    expect(backtestPriceText(0.00004509, 'spot')).toBe(backtestPriceText(0.00004509, undefined))
  })
})

describe('backtestPriceUnit / backtestPriceHeader — 「원」·「USDT」가 화면에 없던 자리', () => {
  it('자릿수는 맞았지만 통화 글자가 없어 71,500 과 82,150.5 가 같아 보였다 — 고치기 전 결함', () => {
    // 고치기 전: 헤더가 그냥 「진입가」라 국내주식(원)과 코인 선물(USDT)이 구분되지 않았다.
    expect(backtestPriceHeader('진입가', 'stock')).toBe('진입가(원)')
    expect(backtestPriceHeader('청산가', 'futures')).toBe('청산가(USDT)')
  })

  it('백엔드 캔들 소스대로 통화를 갈라 적는다', () => {
    expect(backtestPriceUnit('stock')).toBe('원')      // FDR 국내 종목코드
    expect(backtestPriceUnit('crypto')).toBe('원')     // _fetch_crypto 가 KRW- 마켓으로 강제
    expect(backtestPriceUnit('us_stock')).toBe('달러') // FDR 해외 티커
    expect(backtestPriceUnit('futures')).toBe('USDT')  // ccxt(binance) USDT 선물
  })

  it('모르는 값에 통화를 지어내지 않는다 — 단위를 아예 붙이지 않는다(§178)', () => {
    expect(backtestPriceUnit('spot')).toBeNull()
    expect(backtestPriceUnit(undefined)).toBeNull()
    expect(backtestPriceUnit(null)).toBeNull()
    expect(backtestPriceUnit('')).toBeNull()
    expect(backtestPriceHeader('진입가', 'spot')).toBe('진입가')
    expect(backtestPriceHeader('진입가', undefined)).toBe('진입가')
  })

  it('대소문자·공백이 섞여 와도 같은 통화다', () => {
    expect(backtestPriceUnit(' US_STOCK ')).toBe('달러')
    expect(backtestPriceUnit('Futures')).toBe('USDT')
  })
})
