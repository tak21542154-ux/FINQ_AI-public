/**
 * backtestRun.test.ts — 트레이닝 시스템 백테스트 결과가 정직한가.
 *
 * 회귀로 못 박는 것(전부 실제로 틀려 있던 것들):
 *  ① 엔진이 내는 'sell_target'/'stop_loss' 가 화면에 영어 그대로 나가던 것
 *  ② 매도가가 항상 0 으로 찍히던 것('sell_target' !== 'sell' 비교)
 *  ③ 손절 건수가 losing_trades 를 두고 0 으로 고정돼 있던 것
 *  ④ 실데이터가 없어 엔진이 빈 결과를 냈는데 0 을 결과처럼 그리던 것
 *  ⑤ 거래 0건에서 승률이 NaN% 으로 찍히던 것
 */
import { describe, it, expect } from 'vitest'
import {
  avgProfitText,
  avgLossText,
  profitFactorText,
  profitFactorTone,
  backtestAvgStatNote,
  hasNoWinTrade,
  hasNoLossTrade,
  AVG_UNMEASURABLE,
  PROFIT_FACTOR_UNDEFINED,
  sharpeVerdict,
  sharpeRatioText,
  sharpeRatioSubText,
  sharpeRatioTone,
  SHARPE_FLAT_SUB,
  SHARPE_ABSENT_SUB,
  exitReasonText,
  hasRealResult,
  toTrainingTrades,
  toTrainingOutcome,
  insertByInputOrder,
  winRateText,
  winRateTone,
  winRateSubText,
  httpFailureReason,
  networkFailureReason,
  timeoutFailureReason,
  singleRunTimeoutReason,
  splitEnteredCodes,
  duplicateMergeNotice,
  unsendableFailureReason,
  isSendableStockCode,
  TRAINING_REQUEST_TIMEOUT_MS,
  displayName,
  progressPercent,
  progressLabel,
  summaryScopeLabel,
  resultOrderNote,
  failureCountLabel,
  failureOrderNote,
  backtestDaysFromRange,
  backtestRangeNote,
  BACKTEST_MIN_DAYS,
  BACKTEST_MAX_DAYS,
  BACKTEST_FALLBACK_DAYS,
} from './backtestRun'

describe('exitReasonText — 엔진 식별자를 고객 말로', () => {
  it('sell_target 은 목표가다', () => {
    expect(exitReasonText('sell_target')).toBe('목표가')
  })
  it('stop_loss 는 손절이다', () => {
    expect(exitReasonText('stop_loss')).toBe('손절')
  })
  it('사유가 없으면 지어내지 않는다', () => {
    expect(exitReasonText(undefined)).toBe('-')
    expect(exitReasonText('')).toBe('-')
  })
  it('모르는 값은 감추지 않고 그대로 보인다', () => {
    expect(exitReasonText('liquidation')).toBe('liquidation')
  })
})

describe('hasRealResult — 실데이터로 돈 결과인가', () => {
  it("data_source='real' 은 통과한다", () => {
    expect(hasRealResult({ data_source: 'real' })).toBe(true)
  })
  it("data_source='provided'(호출자가 시세를 준 경우)도 통과한다", () => {
    expect(hasRealResult({ data_source: 'provided' })).toBe(true)
  })
  it("data_source='none' 은 막는다", () => {
    expect(hasRealResult({ data_source: 'none' })).toBe(false)
  })
  it('data_source 가 없는 구버전 백엔드는 막지 않는다', () => {
    expect(hasRealResult({ total_trades: 3 })).toBe(true)
  })
  it('응답 자체가 없으면 결과가 아니다', () => {
    expect(hasRealResult(null)).toBe(false)
  })
})

describe('toTrainingTrades — 매도 기록 한 줄', () => {
  const trades = [
    { date: '2026-03-04', type: 'sell_target', price: 1234500, qty: 3, profit: 51000, pnl_pct: 5.12 },
    { date: '2026-04-01', type: 'stop_loss', price: 68900, qty: 12, profit: -83000, pnl_pct: -7.04 },
  ]

  it('매도가는 엔진이 준 체결가 그대로다 — 0 이 아니다', () => {
    const out = toTrainingTrades(trades)
    expect(out[0].sell_price).toBe(1234500)
    expect(out[1].sell_price).toBe(68900)
  })

  it('사유는 한글이다', () => {
    const out = toTrainingTrades(trades)
    expect(out.map((t) => t.reason)).toEqual(['목표가', '손절'])
  })

  it('손익·수량·수익률을 그대로 옮긴다', () => {
    const out = toTrainingTrades(trades)
    expect(out[1].profit).toBe(-83000)
    expect(out[1].qty).toBe(12)
    expect(out[1].pnl_pct).toBe(-7.04)
  })

  it('trades 가 없으면 빈 배열이다', () => {
    expect(toTrainingTrades(undefined)).toEqual([])
    expect(toTrainingTrades([])).toEqual([])
  })

  it('값이 빠진 원소에 숫자를 지어내지 않는다', () => {
    const [t] = toTrainingTrades([{ type: 'sell_target' }])
    expect(t.sell_price).toBe(0)
    expect(t.qty).toBe(0)
    expect(t.date).toBe('-')
  })
})

describe('toTrainingOutcome — 결과인가 사유인가', () => {
  const real = {
    data_source: 'real',
    total_trades: 9,
    winning_trades: 6,
    losing_trades: 3,
    total_return: 412000,
    total_return_pct: 8.24,
    max_drawdown: -5.5,
    trades: [{ date: '2026-03-04', type: 'stop_loss', price: 68900, qty: 12, profit: -83000, pnl_pct: -7.04 }],
  }

  it('실데이터 결과는 그 종목 코드로 그대로 나온다', () => {
    const out = toTrainingOutcome('000660', real)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.row.shcode).toBe('000660')
    expect(out.row.total_trades).toBe(9)
    expect(out.row.profit).toBe(412000)
    expect(out.row.profit_rate).toBe(8.24)
  })

  it('★손절 건수는 losing_trades 다 — 0 으로 고정하지 않는다★', () => {
    const out = toTrainingOutcome('000660', real)
    if (!out.ok) throw new Error('결과여야 한다')
    expect(out.row.cut_count).toBe(3)
  })

  it('상세 내역이 함께 실린다', () => {
    const out = toTrainingOutcome('000660', real)
    if (!out.ok) throw new Error('결과여야 한다')
    expect(out.row.detail).toHaveLength(1)
    expect(out.row.detail[0].reason).toBe('손절')
  })

  it('★실데이터가 없으면 숫자를 하나도 내지 않고 사유만 낸다★', () => {
    const out = toTrainingOutcome('999999', {
      data_source: 'none',
      note: '실데이터를 조회할 수 없어 백테스트를 실행하지 않았습니다(§178 — 가짜 수익 미생성).',
      total_trades: 0,
      total_return: 0,
    })
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(out.shcode).toBe('999999')
    expect(out.reason).toContain('실데이터를 조회할 수 없어')
    expect(out).not.toHaveProperty('row')
  })

  it('사유 문구가 없으면 기본 사유를 낸다 — 빈 말로 두지 않는다', () => {
    const out = toTrainingOutcome('999999', { data_source: 'none' })
    if (out.ok) throw new Error('사유여야 한다')
    expect(out.reason.length).toBeGreaterThan(0)
    expect(out.reason).toContain('시세')
  })

  it('응답이 없으면 사유다', () => {
    const out = toTrainingOutcome('005930', null)
    expect(out.ok).toBe(false)
  })
})

describe('winRateText — 거래 0건', () => {
  it('거래가 0건이면 NaN% 이 아니라 - 다', () => {
    expect(winRateText(0, 0)).toBe('-')
  })
  it('거래가 있으면 반올림한 백분율이다', () => {
    expect(winRateText(6, 9)).toBe('67%')
  })
})

describe('실패 사유 문구', () => {
  it('HTTP 실패는 상태코드를 감추지 않는다', () => {
    expect(httpFailureReason(500)).toContain('500')
  })
  it('연결 실패는 다음 행동을 알려준다', () => {
    expect(networkFailureReason()).toContain('다시 실행')
  })
})

describe('displayName — 표의 종목 칸', () => {
  it('백엔드가 이름을 주면 이름을 쓴다', () => {
    expect(displayName('005930', '삼성전자')).toBe('삼성전자')
  })
  it('이름이 빈 문자열이면 코드를 그대로 쓴다 (지어내지 않는다)', () => {
    expect(displayName('999999', '')).toBe('999999')
  })
  it('구버전 백엔드(필드 없음)도 코드를 그대로 쓴다', () => {
    expect(displayName('000660', undefined)).toBe('000660')
  })
  it('공백만 온 이름은 이름이 아니다', () => {
    expect(displayName('035720', '   ')).toBe('035720')
  })
})

describe('toTrainingOutcome — 종목명이 결과에 실린다', () => {
  it('성공한 종목은 표에 이름이 찍힌다', () => {
    const o = toTrainingOutcome('005930', {
      data_source: 'real',
      total_trades: 4,
      winning_trades: 3,
      stock_name: '삼성전자',
    })
    expect(o.ok).toBe(true)
    if (!o.ok) return
    expect(o.hname).toBe('삼성전자')
    expect(o.row.hname).toBe('삼성전자')
    expect(o.row.shcode).toBe('005930')
  })
  it('이름을 못 받으면 코드가 그대로 남는다', () => {
    const o = toTrainingOutcome('005930', { data_source: 'real', total_trades: 1 })
    expect(o.ok).toBe(true)
    if (!o.ok) return
    expect(o.row.hname).toBe('005930')
  })
  it('실데이터가 없어 사유만 내는 종목에도 이름은 붙는다', () => {
    const o = toTrainingOutcome('005930', {
      data_source: 'none',
      note: '실데이터를 조회할 수 없어 백테스트를 실행하지 않았습니다.',
      stock_name: '삼성전자',
    })
    expect(o.ok).toBe(false)
    if (o.ok) return
    expect(o.hname).toBe('삼성전자')
    expect(o.reason).toContain('실데이터를 조회할 수 없어')
  })
  it('응답 자체가 없으면 이름 자리에 코드가 온다', () => {
    const o = toTrainingOutcome('999999', null)
    expect(o.ok).toBe(false)
    if (o.ok) return
    expect(o.hname).toBe('999999')
  })
})

describe('timeoutFailureReason — 기다리기를 멈춘 종목', () => {
  it('서버 미연결과 다른 말을 한다 — 고객이 할 일이 다르다', () => {
    expect(timeoutFailureReason()).not.toBe(networkFailureReason())
  })
  it('몇 초를 기다렸는지 밝힌다', () => {
    expect(timeoutFailureReason(45_000)).toContain('45초')
  })
  it('나머지 종목 결과는 나온다고 말한다 — 전부 실패한 줄 알게 두지 않는다', () => {
    expect(timeoutFailureReason()).toContain('다른 종목 결과는 그대로 나옵니다')
  })
  it('상한은 60일 일봉 한 건에 넉넉한 값이다(느린 응답을 실패로 만들지 않는다)', () => {
    expect(TRAINING_REQUEST_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000)
  })
})

describe('singleRunTimeoutReason — 종목이 하나뿐인 백테스트 모달의 상한 사유', () => {
  it('몇 초를 기다렸는지 밝힌다', () => {
    expect(singleRunTimeoutReason(45_000)).toContain('45초')
  })
  it('나올 리 없는 «다른 종목 결과» 를 기다리라고 하지 않는다(§178)', () => {
    expect(singleRunTimeoutReason()).not.toContain('다른 종목')
    expect(singleRunTimeoutReason()).not.toContain('이 종목')
  })
  it('서버가 받았는지 모른다는 사실을 숨기지 않는다 — 실패로 단정하지 않는다', () => {
    expect(singleRunTimeoutReason()).toContain('받았는지는 알 수 없습니다')
  })
  it('무엇을 하면 되는지 말한다', () => {
    expect(singleRunTimeoutReason()).toContain('다시 실행')
  })
  it('서버 미연결 사유와 다른 문장이다 — 고객이 할 일이 다르다', () => {
    expect(singleRunTimeoutReason()).not.toBe(networkFailureReason())
    expect(singleRunTimeoutReason()).not.toBe(timeoutFailureReason())
  })
  it('기본값은 형제 화면과 같은 상한을 쓴다', () => {
    expect(singleRunTimeoutReason()).toBe(singleRunTimeoutReason(TRAINING_REQUEST_TIMEOUT_MS))
  })
})

describe('progressPercent / progressLabel — 진행률은 끝난 종목 수다(§178)', () => {
  it('아무것도 안 끝났으면 0% 다 — 예전처럼 2.6초 만에 90 으로 뛰지 않는다', () => {
    expect(progressPercent(0, 5)).toBe(0)
  })
  it('절반 끝나면 절반이다', () => {
    expect(progressPercent(5, 10)).toBe(50)
  })
  it('다 끝나야 100 이다', () => {
    expect(progressPercent(10, 10)).toBe(100)
  })
  it('실행할 종목이 없으면 0 이다 — 0 으로 나누지 않는다', () => {
    expect(progressPercent(0, 0)).toBe(0)
  })
  it('끝난 수가 전체를 넘어도 100 을 넘지 않는다', () => {
    expect(progressPercent(12, 10)).toBe(100)
  })
  it('몇 개 중 몇 개가 끝났는지 개수로 말한다', () => {
    expect(progressLabel(3, 10)).toBe('3/10 종목 완료')
  })
  it('실행할 종목이 없으면 그 사실을 말한다 — 진행 중인 척하지 않는다', () => {
    expect(progressLabel(0, 0)).toBe('실행할 종목이 없습니다')
  })
})

describe('summaryScopeLabel — 요약 4칸이 몇 종목을 더한 값인지', () => {
  it('실행 중에는 최종값이 아니라고 말한다', () => {
    expect(summaryScopeLabel(true, 3, 10)).toBe('집계 중 · 3/10 종목 — 아직 최종값이 아닙니다')
  })
  it('실행 중이면 아직 한 종목도 안 왔어도 집계 중이라고 말한다', () => {
    expect(summaryScopeLabel(true, 0, 5)).toBe('집계 중 · 0/5 종목 — 아직 최종값이 아닙니다')
  })
  it('다 끝나고 전 종목이 집계됐으면 붙일 말이 없다 — 군말을 달지 않는다', () => {
    expect(summaryScopeLabel(false, 10, 10)).toBeNull()
  })
  it('다 끝났는데 사유로 빠진 종목이 있으면 그 사실을 밝힌다', () => {
    expect(summaryScopeLabel(false, 8, 10)).toBe(
      '결과가 나온 8종목만 더한 값입니다 — 2종목은 집계에서 빠졌습니다',
    )
  })
  it('요청한 종목이 없으면 붙일 말이 없다 — 0 종목을 두고 말하지 않는다', () => {
    expect(summaryScopeLabel(false, 0, 0)).toBeNull()
  })
  it('실행 중 집계 수가 요청 수를 넘어도 요청 수를 넘겨 세지 않는다', () => {
    expect(summaryScopeLabel(true, 12, 10)).toBe('집계 중 · 10/10 종목 — 아직 최종값이 아닙니다')
  })
})

describe('resultOrderNote — 표의 줄 순서가 무엇인지', () => {
  it('실행 중에는 줄이 아래로 밀릴 수 있다는 것까지 말한다', () => {
    expect(resultOrderNote(true, 5)).toBe(
      '입력한 종목 순서대로 놓입니다 — 먼저 끝난 종목이 먼저 보이고, 앞선 종목이 도착하면 그 줄은 아래로 밀립니다',
    )
  })
  it('다 끝나면 밀린다는 말을 빼고 순서만 말한다 — 안 일어나는 일을 말하지 않는다', () => {
    expect(resultOrderNote(false, 5)).toBe('입력한 종목 순서대로입니다')
  })
  it('한 종목뿐이면 붙일 말이 없다 — 순서가 없는데 순서를 말하지 않는다', () => {
    expect(resultOrderNote(false, 1)).toBeNull()
    expect(resultOrderNote(true, 1)).toBeNull()
  })
  it('요청한 종목이 없으면 붙일 말이 없다', () => {
    expect(resultOrderNote(false, 0)).toBeNull()
    expect(resultOrderNote(true, 0)).toBeNull()
  })
  it('두 종목부터는 순서가 생기므로 말한다', () => {
    expect(resultOrderNote(false, 2)).toBe('입력한 종목 순서대로입니다')
  })

  // ★문구가 `insertByInputOrder` 의 실제 동작과 어긋나지 않는지 못 박는다★
  // "먼저 끝난 종목이 먼저 보인다" 와 "앞선 종목이 도착하면 아래로 밀린다" 는
  // 둘 다 사실이어야 한다. 말만 바꾸고 동작이 다르면 그게 §178 위반이다.
  it('문구가 말하는 대로 — 늦게 온 앞 종목이 들어오면 먼저 보이던 줄이 아래로 밀린다', () => {
    const codes = ['005930', '000660', '035720']
    let rows: { shcode: string }[] = []
    rows = insertByInputOrder(rows, { shcode: '035720' }, codes) // 먼저 끝난 종목이 먼저 보인다
    expect(rows.map((r) => r.shcode)).toEqual(['035720'])
    rows = insertByInputOrder(rows, { shcode: '005930' }, codes) // 앞선 종목이 도착
    expect(rows.map((r) => r.shcode)).toEqual(['005930', '035720']) // 보던 줄이 아래로 밀렸다
    rows = insertByInputOrder(rows, { shcode: '000660' }, codes)
    expect(rows.map((r) => r.shcode)).toEqual(['005930', '000660', '035720'])
  })
})

// ── 기간 설정이 실제로 요청에 실리는가 ───────────────────────────────────────
// 예전에는 `days: 60` 이 상수로 박혀 있어 시작일을 언제로 잡든 최근 60일이었다.
// 오늘을 인자로 받게 만들어 놨다 — 테스트가 달력에 흔들리지 않게.
const TODAY = new Date(Date.UTC(2026, 7, 28)) // 2026-08-28

describe('backtestDaysFromRange', () => {
  it('시작일부터 오늘까지의 일수를 낸다', () => {
    expect(backtestDaysFromRange('2026-05-30', TODAY)).toBe(90)
  })
  it('1년 구간이면 60이 아니라 365를 낸다 — 이게 예전에 안 되던 것이다', () => {
    expect(backtestDaysFromRange('2025-08-28', TODAY)).toBe(365)
  })
  it('읽을 수 없는 날짜면 예전과 같은 60으로 돌린다', () => {
    expect(backtestDaysFromRange('', TODAY)).toBe(BACKTEST_FALLBACK_DAYS)
    expect(backtestDaysFromRange('2026/08/01', TODAY)).toBe(BACKTEST_FALLBACK_DAYS)
    expect(backtestDaysFromRange('2026-02-30', TODAY)).toBe(BACKTEST_FALLBACK_DAYS)
  })
  it('시작일이 오늘이거나 미래면 60으로 돌린다 — 음수 구간을 보내지 않는다', () => {
    expect(backtestDaysFromRange('2026-08-28', TODAY)).toBe(BACKTEST_FALLBACK_DAYS)
    expect(backtestDaysFromRange('2027-01-01', TODAY)).toBe(BACKTEST_FALLBACK_DAYS)
  })
  it('지표 계산에 필요한 최소 일수보다 짧으면 최소치로 올린다', () => {
    expect(backtestDaysFromRange('2026-08-20', TODAY)).toBe(BACKTEST_MIN_DAYS)
  })
  it('상한을 넘는 구간은 상한까지만 요청한다', () => {
    expect(backtestDaysFromRange('1990-01-01', TODAY)).toBe(BACKTEST_MAX_DAYS)
  })
})

describe('backtestRangeNote', () => {
  it('실제로 도는 구간을 날짜로 말한다', () => {
    expect(backtestRangeNote('2025-08-28', '2026-08-28', TODAY)).toBe(
      '실제 백테스트 구간: 2025-08-28 ~ 2026-08-28 (365일)',
    )
  })
  it('종료일이 오늘보다 과거면 그것이 반영되지 않는다고 밝힌다', () => {
    expect(backtestRangeNote('2025-01-01', '2025-12-31', TODAY)).toContain(
      '종료일(2025-12-31)은 아직 반영되지 않습니다 — 결과는 오늘까지입니다.',
    )
  })
  it('종료일이 오늘이면 군말을 달지 않는다', () => {
    expect(backtestRangeNote('2025-08-28', '2026-08-28', TODAY)).not.toContain('종료일')
  })
  it('시작일을 읽을 수 없으면 60일로 돈다고 밝힌다', () => {
    expect(backtestRangeNote('', '2026-08-28', TODAY)).toContain(
      `시작일을 읽을 수 없어 최근 ${BACKTEST_FALLBACK_DAYS}일로 실행합니다.`,
    )
  })
  it('시작일이 미래면 그 사실을 밝힌다', () => {
    expect(backtestRangeNote('2027-01-01', '2027-12-31', TODAY)).toContain(
      `시작일이 오늘 이후라 최근 ${BACKTEST_FALLBACK_DAYS}일로 실행합니다.`,
    )
  })
  it('구간이 최소치보다 짧으면 올려서 돈다고 밝힌다', () => {
    expect(backtestRangeNote('2026-08-20', '2026-08-28', TODAY)).toContain(
      `지표 계산에 최소 ${BACKTEST_MIN_DAYS}일이 필요해`,
    )
  })
  it('구간이 상한을 넘으면 잘라서 돈다고 밝힌다', () => {
    expect(backtestRangeNote('1990-01-01', '2026-08-28', TODAY)).toContain(
      `최대 구간이 ${BACKTEST_MAX_DAYS}일이라`,
    )
  })
  it('말머리는 언제나 실제 구간이다 — 사유가 붙어도 구간이 먼저 온다', () => {
    expect(backtestRangeNote('2025-01-01', '2025-12-31', TODAY)).toMatch(
      /^실제 백테스트 구간: /,
    )
  })
})

// ── 보낼 수 있는 코드 모양 (isSendableStockCode) ──────────────────────────────
// ★기준은 실측이다★ 아래 모양들은 백테스트 엔진의 시세 소스(FinanceDataReader)를
// 직접 불러 결과가 나오는지 확인한 것이다(2026-08-28). 길이가 아니라 모양이 기준이다.
describe('isSendableStockCode', () => {
  it('실측에서 실데이터를 낸 해외 티커는 길이와 상관없이 보낸다', () => {
    // 'F'(1) · 'KO'(2) · 'AAPL'(4) · 'TSLA'(4) · 'BF-B'(4) · 'BRK-B'(5) · 'GOOGL'(5)
    // 전부 84봉을 냈다 — 예전 5자 기준은 이 가운데 다섯을 막고 있었다.
    for (const t of ['F', 'KO', 'AAPL', 'TSLA', 'BF-B', 'BRK-B', 'GOOGL']) {
      expect(isSendableStockCode(t)).toBe(true)
    }
  })

  it('6자리 국내 코드는 보낸다', () => {
    expect(isSendableStockCode('005930')).toBe(true)
    expect(isSendableStockCode('000660')).toBe(true)
  })

  it('숫자만 있고 6자리가 아니면 보내지 않는다 — 실측에서 한 건도 결과가 없었다', () => {
    // '0059'(4) · '00593'(5) · '12345'(5) · '7203'(4) · '0700'(4) 404, '0059301'(7) 0봉.
    for (const t of ['0059', '00593', '12345', '7203', '0700', '0059301']) {
      expect(isSendableStockCode(t)).toBe(false)
    }
  })

  it('종목코드로 읽을 수 없는 글자는 보내지 않는다', () => {
    expect(isSendableStockCode('삼성전자')).toBe(false)
    expect(isSendableStockCode('!!!')).toBe(false)
    expect(isSendableStockCode('')).toBe(false)
    expect(isSendableStockCode('   ')).toBe(false)
  })
})

// ── 종목 입력칸 가르기 (splitEnteredCodes) ────────────────────────────────────
// 예전 화면은 `filter(s => s.length >= 5)` 한 줄로 짧은 입력을 **말없이** 버렸다.
// 여기서 못 박는 것은 "무엇이 실행되는가는 그대로, 무엇이 안 갔는지는 드러난다".
describe('splitEnteredCodes', () => {
  it('★실제로 결과가 나오는 해외 티커를 더는 막지 않는다★', () => {
    const r = splitEnteredCodes('005930, AAPL, 000660', 10)
    expect(r.codes).toEqual(['005930', 'AAPL', '000660'])
    expect(r.unsendable).toEqual([])
    expect(r.overLimit).toEqual([])
    expect(r.entered).toBe(3)
  })

  it('한 자리 빠뜨린 국내 코드도 사라지지 않는다', () => {
    const r = splitEnteredCodes('0059\n000660', 10)
    expect(r.codes).toEqual(['000660'])
    expect(r.unsendable).toEqual(['0059'])
  })

  it('★결과를 낸 적 없는 숫자 코드로 고객을 기다리게 하지 않는다★', () => {
    const r = splitEnteredCodes('12345 GOOGL 005930', 10)
    expect(r.codes).toEqual(['GOOGL', '005930'])
    expect(r.unsendable).toEqual(['12345'])
  })

  it('쉼표·줄바꿈·공백을 섞어도 같은 결과다', () => {
    const r = splitEnteredCodes(' 005930 ,\n000660\t035720 ', 10)
    expect(r.codes).toEqual(['005930', '000660', '035720'])
    expect(r.entered).toBe(3)
  })

  it('상한을 넘은 것은 overLimit 으로 갈라 놓는다', () => {
    const r = splitEnteredCodes('111111 222222 333333', 2)
    expect(r.codes).toEqual(['111111', '222222'])
    expect(r.overLimit).toEqual(['333333'])
    expect(r.unsendable).toEqual([])
  })

  it('못 보내는 입력은 상한을 잡아먹지 않는다', () => {
    const r = splitEnteredCodes('1234 111111 삼성전자 222222', 2)
    expect(r.codes).toEqual(['111111', '222222'])
    expect(r.unsendable).toEqual(['1234', '삼성전자'])
    expect(r.overLimit).toEqual([])
  })

  it('빈 칸·공백만 있으면 entered 가 0 이다', () => {
    expect(splitEnteredCodes('', 10).entered).toBe(0)
    expect(splitEnteredCodes('   \n\t ', 10).entered).toBe(0)
    expect(splitEnteredCodes('  ', 10).codes).toEqual([])
  })

  it('못 보내는 입력만 넣었어도 entered 는 0 이 아니다 — 안 넣은 것이 아니다', () => {
    const r = splitEnteredCodes('0059', 10)
    expect(r.entered).toBe(1)
    expect(r.codes).toEqual([])
    expect(r.unsendable).toEqual(['0059'])
  })

  it('상한이 0 이면 아무것도 보내지 않고 전부 overLimit 이다', () => {
    const r = splitEnteredCodes('005930 000660', 0)
    expect(r.codes).toEqual([])
    expect(r.overLimit).toEqual(['005930', '000660'])
  })
})

describe('splitEnteredCodes — 중복 합치기', () => {
  it('같은 코드를 두 번 적으면 한 번만 돌린다', () => {
    const r = splitEnteredCodes('005930 000660 005930', 10)
    expect(r.codes).toEqual(['005930', '000660'])
    expect(r.duplicates).toEqual(['005930'])
  })

  it('세 번 적으면 두 건을 합친다', () => {
    const r = splitEnteredCodes('005930\n005930\n005930', 10)
    expect(r.codes).toEqual(['005930'])
    expect(r.duplicates).toEqual(['005930', '005930'])
  })

  it('중복은 상한을 잡아먹지 않는다 — 합친 뒤에 상한을 센다', () => {
    const r = splitEnteredCodes('111111 111111 222222', 2)
    expect(r.codes).toEqual(['111111', '222222'])
    expect(r.overLimit).toEqual([])
    expect(r.duplicates).toEqual(['111111'])
  })

  it('고객이 적은 개수(entered)는 합치기 전 그대로다', () => {
    const r = splitEnteredCodes('005930 005930', 10)
    expect(r.entered).toBe(2)
    expect(r.codes.length).toBe(1)
  })

  // ★실측하고 나서 합친다★ 백테스트 엔진의 시세 소스(FinanceDataReader)를 직접 불러
  // 'GOOGL'/'googl'/'Googl' 이 같은 봉 개수·같은 종가를 내는 것을 확인했다. 같은 종목이므로
  // 두 번 돌리면 결과 표에 똑같은 줄이 둘 생기고 실행 상한도 두 칸을 먹는다.
  it('대소문자만 다른 입력은 같은 종목이라 합친다', () => {
    const r = splitEnteredCodes('GOOGL googl', 10)
    expect(r.codes).toEqual(['GOOGL'])
    expect(r.duplicates).toEqual(['GOOGL'])
  })

  it('보내는 글자는 고객이 먼저 적은 그대로다 — 대문자로 바꿔 보내지 않는다', () => {
    const r = splitEnteredCodes('googl GOOGL Googl', 10)
    expect(r.codes).toEqual(['googl'])
    expect(r.duplicates).toEqual(['googl', 'googl'])
  })

  it('대소문자 중복도 상한을 잡아먹지 않는다', () => {
    const r = splitEnteredCodes('GOOGL googl 005930', 2)
    expect(r.codes).toEqual(['GOOGL', '005930'])
    expect(r.overLimit).toEqual([])
  })

  it('국내 코드는 숫자라 대소문자 접기에 영향받지 않는다', () => {
    const r = splitEnteredCodes('005930 000660', 10)
    expect(r.codes).toEqual(['005930', '000660'])
    expect(r.duplicates).toEqual([])
  })

  it('중복이 없으면 duplicates 는 빈 배열이다', () => {
    expect(splitEnteredCodes('005930 000660', 10).duplicates).toEqual([])
    expect(splitEnteredCodes('', 10).duplicates).toEqual([])
  })

  it('못 보내는 입력의 중복은 합치기 대상이 아니다', () => {
    const r = splitEnteredCodes('1234 1234 005930', 10)
    expect(r.unsendable).toEqual(['1234', '1234'])
    expect(r.duplicates).toEqual([])
  })
})

describe('duplicateMergeNotice', () => {
  it('몇 건을 합쳤는지와 어떤 코드였는지를 함께 말한다', () => {
    const msg = duplicateMergeNotice(['005930'])
    expect(msg).toContain('1건')
    expect(msg).toContain('005930')
  })

  it('같은 코드를 여러 번 합쳐도 코드는 한 번만 적는다', () => {
    const msg = duplicateMergeNotice(['005930', '005930'])
    expect(msg).toContain('2건')
    expect(msg.match(/005930/g)?.length).toBe(1)
  })

  it('합칠 것이 없으면 빈 문자열이다 — 화면에 아무것도 띄우지 않는다', () => {
    expect(duplicateMergeNotice([])).toBe('')
  })
})

describe('unsendableFailureReason', () => {
  it('자릿수가 틀린 국내 코드에는 자릿수를 말한다', () => {
    const msg = unsendableFailureReason('0059')
    expect(msg).toContain('6자리')
    expect(msg).toContain('005930')
    expect(msg).toContain('다시 실행해 주세요')
  })

  it('해외 종목을 적는 법도 같이 말한다 — 길이 때문에 막힌 줄 알던 고객이 있다', () => {
    expect(unsendableFailureReason('12345')).toContain('AAPL')
  })

  it('종목코드로 읽을 수 없는 글자는 다른 말을 한다', () => {
    const msg = unsendableFailureReason('삼성전자')
    expect(msg).toContain('읽을 수 없는 글자')
    expect(msg).not.toContain('자릿수')
  })

  it("'없는 종목' 이라고 단정하지 않는다 — 우리가 아는 것은 모양뿐이다", () => {
    expect(unsendableFailureReason('삼성전자')).not.toContain('없는 종목')
    expect(unsendableFailureReason('0059')).not.toContain('없는 종목')
  })
})

describe('insertByInputOrder', () => {
  const codes = ['005930', '000660', 'AAPL', 'TSLA']
  const row = (shcode: string) => ({ shcode })

  it('도착 순서와 무관하게 입력한 종목 순서로 앉는다', () => {
    // 빠른 종목부터 도착한다고 가정 — TSLA → 005930 → AAPL → 000660
    let rows: { shcode: string }[] = []
    for (const c of ['TSLA', '005930', 'AAPL', '000660']) {
      rows = insertByInputOrder(rows, row(c), codes)
    }
    expect(rows.map((r) => r.shcode)).toEqual(codes)
  })

  it('도착 순서가 달라도 같은 표가 나온다 — 두 실행을 나란히 비교할 수 있다', () => {
    const build = (arrival: string[]) =>
      arrival
        .reduce<{ shcode: string }[]>((rows, c) => insertByInputOrder(rows, row(c), codes), [])
        .map((r) => r.shcode)
    expect(build(['AAPL', 'TSLA', '000660', '005930'])).toEqual(
      build(['005930', 'AAPL', 'TSLA', '000660']),
    )
  })

  it('도착한 줄을 늦추지 않는다 — 나중 종목이 먼저 오면 그 줄부터 보인다', () => {
    const rows = insertByInputOrder([], row('TSLA'), codes)
    expect(rows.map((r) => r.shcode)).toEqual(['TSLA'])
  })

  it('입력 목록에 없는 줄은 자리를 옮기지 않는다 — 실행 전 사유는 맨 앞에 남는다', () => {
    // '자릿수 오류'·'상한 초과' 는 여러 코드를 한 줄에 묶어 놓아 순서를 매길 수 없다.
    const upfront = [{ shcode: '0059, 12345' }, { shcode: '-' }]
    let rows: { shcode: string }[] = [...upfront]
    rows = insertByInputOrder(rows, row('AAPL'), codes)
    rows = insertByInputOrder(rows, row('005930'), codes)
    expect(rows.map((r) => r.shcode)).toEqual(['0059, 12345', '-', '005930', 'AAPL'])
  })

  it('입력 목록에 없는 줄이 새로 오면 맨 뒤에 붙는다', () => {
    const rows = insertByInputOrder([row('005930')], { shcode: '알 수 없음' }, codes)
    expect(rows.map((r) => r.shcode)).toEqual(['005930', '알 수 없음'])
  })

  it('원본 배열을 바꾸지 않는다 — React state 를 제자리에서 고치면 안 그려진다', () => {
    const before = [row('AAPL')]
    const after = insertByInputOrder(before, row('005930'), codes)
    expect(before.map((r) => r.shcode)).toEqual(['AAPL'])
    expect(after).not.toBe(before)
  })

  it('종목이 하나뿐이면 예전과 같다', () => {
    expect(insertByInputOrder([], row('005930'), ['005930'])).toEqual([{ shcode: '005930' }])
  })
})

describe('failureCountLabel — 상자가 세는 것은 줄이 아니라 종목이다', () => {
  it('한 줄 = 한 종목이면 예전과 같은 문구다', () => {
    expect(failureCountLabel([{}, {}, {}])).toBe('결과를 내지 못한 종목 3개')
  })

  it('묶음 줄은 묶인 종목 수만큼 센다 — 이게 예전에 거짓이던 자리다', () => {
    // 12종목 입력 → 상한 2종목이 한 줄로 잘리고, 보낸 10종목 중 2종목이 실패.
    // 줄은 3개지만 결과를 못 낸 종목은 4개다.
    expect(failureCountLabel([{ count: 2 }, {}, {}])).toBe('결과를 내지 못한 종목 4개')
  })

  it('자릿수 오류 묶음과 상한 초과 묶음이 같이 있어도 다 센다', () => {
    expect(failureCountLabel([{ count: 2 }, { count: 3 }, {}])).toBe('결과를 내지 못한 종목 6개')
  })

  it('아무것도 입력하지 않았으면 없는 숫자를 적지 않는다', () => {
    // 안내 줄 한 줄뿐이다. 예전에는 '1개' 라고 적었다 — 0종목인데.
    expect(failureCountLabel([{ count: 0 }])).toBe('결과를 내지 못했습니다')
  })

  it('빈 목록에도 숫자를 지어내지 않는다', () => {
    expect(failureCountLabel([])).toBe('결과를 내지 못했습니다')
  })

  it('count 가 숫자가 아니면 한 줄 한 종목으로 본다 — 없는 근거로 개수를 부풀리지 않는다', () => {
    expect(failureCountLabel([{ count: undefined }, { count: NaN }])).toBe(
      '결과를 내지 못한 종목 2개',
    )
  })
})

describe('failureOrderNote — 어디부터 입력 순서인지', () => {
  it('묶음 줄이 없으면 전부 입력 순서라고 말한다', () => {
    expect(failureOrderNote(false, 3, 0)).toBe('입력한 종목 순서대로입니다')
  })

  it('실행 중에는 앞선 종목이 늦게 오면 줄이 밀린다는 것까지 말한다', () => {
    expect(failureOrderNote(true, 3, 0)).toBe(
      '입력한 종목 순서대로 놓입니다 — 앞선 종목의 사유가 나중에 정해지면 그 줄은 아래로 밀립니다',
    )
  })

  it('묶음 줄이 있으면 몇 줄까지가 입력 순서가 아닌지 밝힌다', () => {
    expect(failureOrderNote(false, 3, 2)).toBe(
      '맨 위 2줄은 실행 전에 걸러진 종목이고, 그 아래는 입력한 종목 순서대로입니다',
    )
  })

  it('입력 순서 줄이 하나뿐이면 한 글자도 붙이지 않는다 — 순서라고 할 것이 없다', () => {
    expect(failureOrderNote(false, 1, 2)).toBeNull()
    expect(failureOrderNote(true, 1, 0)).toBeNull()
  })

  it('묶음 줄만 있으면 아무 말도 하지 않는다 — 그 줄에는 입력 순서가 없다', () => {
    expect(failureOrderNote(false, 0, 3)).toBeNull()
  })
})

describe('★핵심 회귀★ 매매화면 백테스트 모달의 승률 칸', () => {
  // 백엔드 `/api/backtest/run` 의 win_rate 는 이미 퍼센트(8승 5패 → 61.5)인데
  // 모달은 그 값에 다시 100 을 곱해 「6150.0%」 를 그렸고, 색 기준도 `>= 0.5` 라
  // 거래가 하나라도 있으면 전부 초록이었다. 이제 승/총 개수로 직접 센다.
  it('8승 5패는 62% 다 — 6150% 가 아니다', () => {
    expect(winRateText(8, 13)).toBe('62%')
    expect(winRateText(8, 13)).not.toContain('6150')
  })

  it('승률이 절반에 못 미치면 손실 색이다 — 예전에는 전부 수익 색이었다', () => {
    expect(winRateTone(1, 100)).toBe('loss')   // 승률 1% — 예전 기준(1.0 >= 0.5)으로는 초록이었다
    expect(winRateTone(6, 13)).toBe('loss')    // 46%
    expect(winRateTone(8, 13)).toBe('profit')  // 61.5%
    expect(winRateTone(1, 2)).toBe('profit')   // 딱 50% 는 수익 쪽 — 예전 경계와 같다
  })

  it('거래 0건이면 색을 입히지 않는다 — 잰 적 없는 값이다', () => {
    expect(winRateTone(0, 0)).toBe('none')
    expect(winRateText(0, 0)).toBe('-')
  })

  it('거래 0건의 「0승 0패」는 성과가 아니라 자리표라고 말한다', () => {
    expect(winRateSubText(0, 0, 0)).not.toContain('0승')
    expect(winRateSubText(0, 0, 0)).toContain('거래가 없어')
  })

  it('거래가 있으면 승패 줄은 예전과 한 글자도 같다', () => {
    expect(winRateSubText(8, 5, 13)).toBe('8승 5패')
  })

  it('숫자가 아닌 값이 와도 NaN 을 그리지 않는다 (구버전 백엔드·필드 누락)', () => {
    expect(winRateText(NaN, 13)).toBe('-')
    expect(winRateText(8, NaN)).toBe('-')
    expect(winRateText(8, Infinity)).toBe('-')
    expect(winRateTone(NaN, 13)).toBe('none')
    expect(winRateSubText(NaN, NaN, 13)).toBe('0승 0패')
  })
})

/**
 * ⑥ 트레이닝 시스템 상세가 전 구간을 뭉친 숫자 하나만 보여 주던 것.
 *    기준값을 만지다 보면 과거에만 맞는 규칙이 나오는데, 잘 나온 결과일수록
 *    화면에 의심할 근거가 없었다. 이제 종목마다 앞/뒤 구간을 갈라 함께 낸다.
 */
describe('toTrainingOutcome — 종목마다 앞/뒤 구간이 결과에 실린다', () => {
  const marksAll = (n: number, pnl: (i: number) => number) =>
    Array.from({ length: n }, (_, i) => ({
      entry_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      pnl_pct: pnl(i),
    }))

  it('표식과 기간이 오면 두 구간을 다 잰다', () => {
    const marks = [
      ...marksAll(6, () => 5), // 1~6일 진입 — 전부 이익
      ...Array.from({ length: 6 }, (_, i) => ({
        entry_date: `2026-03-${String(i + 1).padStart(2, '0')}`,
        pnl_pct: -4,
      })),
    ]
    const out = toTrainingOutcome('005930', {
      data_source: 'real',
      total_trades: marks.length,
      winning_trades: 6,
      losing_trades: 6,
      period: { start: '2026-01-01', end: '2026-03-31' },
      trade_marks: marks,
      trades: [{ date: '2026-01-10', entry_date: '2026-01-01', type: 'sell_target', price: 100, qty: 1, profit: 1, pnl_pct: 5 }],
    })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.row.holdout.kind).toBe('ok')
    expect(out.row.holdout.front?.tradeCount).toBeGreaterThan(0)
    expect(out.row.holdout.back?.tradeCount).toBeGreaterThan(0)
    // 뒤 구간이 나빠졌다는 사실을 말한다 — 좋아진 쪽도 같은 잣대로 말한다.
    expect(out.row.holdout.note).toBeTruthy()
  })

  it('구버전 백엔드(기간·표식 없음)는 가른 척하지 않는다', () => {
    const out = toTrainingOutcome('005930', {
      data_source: 'real',
      total_trades: 1,
      winning_trades: 1,
      losing_trades: 0,
      trades: [{ date: '2026-01-10', type: 'sell_target', price: 100, qty: 1, profit: 1, pnl_pct: 5 }],
    })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.row.holdout.kind).toBe('unmeasurable')
    expect(out.row.holdout.front).toBeNull()
    expect(out.row.holdout.back).toBeNull()
  })

  it('거래가 0건이면 아무 말도 안 한다 — 화면이 이미 0건을 말한다', () => {
    const out = toTrainingOutcome('005930', {
      data_source: 'real',
      total_trades: 0,
      winning_trades: 0,
      losing_trades: 0,
      period: { start: '2026-01-01', end: '2026-03-31' },
      trade_marks: [],
      trades: [],
    })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.row.holdout.kind).toBe('unmeasurable')
    expect(out.row.holdout.note).toBeNull()
  })

  it('체결 기록이 잘려 왔고 표식도 없으면 사유를 낸다 — 온 것만 세지 않는다', () => {
    const out = toTrainingOutcome('005930', {
      data_source: 'real',
      total_trades: 120,
      winning_trades: 60,
      losing_trades: 60,
      period: { start: '2026-01-01', end: '2026-03-31' },
      trades: [{ date: '2026-01-10', entry_date: '2026-01-01', type: 'sell_target', price: 100, qty: 1, profit: 1, pnl_pct: 5 }],
    })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.row.holdout.kind).toBe('unmeasurable')
    expect(out.row.holdout.note).toContain('120')
  })
})

/**
 * 세부 통계 세 칸 — 엔진의 자리표(0·999)를 성과로 그리지 않는가.
 *
 * ★근거는 `app/engine/backtester.py:377~379` 다(판정 모듈 머리주석에 전문)★
 *   `avg_profit    = round(sum(profits)/len(profits)) if profits else 0`
 *   `avg_loss      = round(sum(losses)/len(losses))   if losses  else 0`
 *   `profit_factor = round(sum(profits)/sum(losses),2) if losses and sum(losses) > 0 else 999`
 */
describe('세부 통계 — 평균 수익 · 평균 손실 · 수익 팩터', () => {
  const measured = { total_trades: 13, avg_profit: 120_000, avg_loss: 45_000, profit_factor: 2.67 }

  it('이익·손실이 둘 다 있는 회는 종전과 한 글자도 같다', () => {
    expect(avgProfitText(measured)).toBe('120,000원')
    expect(avgLossText(measured)).toBe('45,000원')
    expect(profitFactorText(measured)).toBe('2.67')
    expect(profitFactorTone(measured)).toBe('profit')
    // 말할 것이 없으면 0픽셀이다.
    expect(backtestAvgStatNote(measured)).toBeNull()
    expect(hasNoWinTrade(measured)).toBe(false)
    expect(hasNoLossTrade(measured)).toBe(false)
  })

  it('수익 팩터가 1.5 미만이면 경고색 — 종전 잣대 그대로', () => {
    expect(profitFactorTone({ ...measured, profit_factor: 1.2 })).toBe('warn')
    expect(profitFactorText({ ...measured, profit_factor: 1.2 })).toBe('1.20')
  })

  it('거래 0건 — 세 칸 전부 자리표라 수를 적지 않는다', () => {
    const none = { total_trades: 0, avg_profit: 0, avg_loss: 0, profit_factor: 999 }
    expect(avgProfitText(none)).toBe(AVG_UNMEASURABLE)
    expect(avgLossText(none)).toBe(AVG_UNMEASURABLE)
    expect(profitFactorText(none)).toBe(PROFIT_FACTOR_UNDEFINED)
    expect(profitFactorTone(none)).toBe('none')
    const note = backtestAvgStatNote(none)
    expect(note).toContain('체결된 거래가 없어')
    expect(note).toContain('나눌 거래가 없음')
  })

  it('★999 를 그대로 적지 않는다★ 손실 청산이 0건이면 「정의 불가」·회색이다', () => {
    // 전승 — 엔진이 `losses` 가 비어 `profit_factor = 999` 를 넣는 그 회다.
    const allWin = { total_trades: 4, avg_profit: 80_000, avg_loss: 0, profit_factor: 999 }
    expect(profitFactorText(allWin)).toBe(PROFIT_FACTOR_UNDEFINED)
    expect(profitFactorTone(allWin)).toBe('none')   // 종전에는 999 >= 1.5 라 초록이었다
    expect(avgLossText(allWin)).toBe(AVG_UNMEASURABLE)
    // 잰 값은 지우지 않는다 — 평균 수익은 그대로 선다.
    expect(avgProfitText(allWin)).toBe('80,000원')
    expect(backtestAvgStatNote(allWin)).toContain('손실 청산이 없어')
    expect(backtestAvgStatNote(allWin)).not.toContain('이익 청산이 없어')
  })

  it('전패 — 평균 수익만 「-」 이고 평균 손실·수익 팩터는 잰 값 그대로다', () => {
    const allLoss = { total_trades: 3, avg_profit: 0, avg_loss: 52_000, profit_factor: 0 }
    expect(avgProfitText(allLoss)).toBe(AVG_UNMEASURABLE)
    expect(avgLossText(allLoss)).toBe('52,000원')
    expect(profitFactorText(allLoss)).toBe('0.00')
    expect(profitFactorTone(allLoss)).toBe('warn')
    expect(backtestAvgStatNote(allLoss)).toContain('이익 청산이 없어')
  })

  it('★`losing_trades` 로 가르지 않는다★ 본전 청산만 있는 회도 손실 청산 0건이다', () => {
    // 엔진은 `if profit > 0: winning else: losing` 이라 profit === 0 이 losing_trades 에
    // 들어가지만 `losses` 에는 안 들어간다 — 그 회에도 손익비는 정의되지 않는다.
    const breakEven = { total_trades: 2, winning_trades: 0, losing_trades: 2, avg_profit: 0, avg_loss: 0, profit_factor: 999 }
    expect(hasNoLossTrade(breakEven)).toBe(true)
    expect(profitFactorText(breakEven)).toBe(PROFIT_FACTOR_UNDEFINED)
  })

  it('못 받은 값에 NaN원 을 적지 않는다 — 구버전 백엔드', () => {
    expect(avgProfitText({ total_trades: 5 })).toBe(AVG_UNMEASURABLE)
    expect(avgLossText({ total_trades: 5 })).toBe(AVG_UNMEASURABLE)
    expect(profitFactorText({ total_trades: 5, avg_loss: 1_000 })).toBe(AVG_UNMEASURABLE)
    expect(profitFactorTone({ total_trades: 5, avg_loss: 1_000 })).toBe('none')
    expect(avgProfitText(null)).toBe(AVG_UNMEASURABLE)
    expect(profitFactorText(undefined)).toBe(AVG_UNMEASURABLE)
  })
})


/**
 * 요약 카드의 「샤프 비율」 — 엔진의 `0` 이 ⟪잰 값⟫ 인가 ⟪자리표⟫ 인가.
 *
 * ★근거는 `app/engine/backtester.py:367~372` 다(판정 모듈 머리주석에 전문)★
 *   `if len(portfolio_values) > 1:`
 *     `result.sharpe_ratio = round((avg_ret / std_ret * (252 ** 0.5)) if std_ret > 0 else 0, 2)`
 * 그리고 같은 응답의 `holdout_curve` 앞/뒤 샤프는 형제 한 벌
 * (`app/services/backtest/engine.py:_sharpe`)이 ★`std <= 0` 이면 `null`★ 로 낸다.
 */
describe('요약 카드 — 샤프 비율', () => {
  const curveMeasured = { split_date: '2026-02-20', front: { mdd_pct: 4.2, sharpe: 1.1 }, back: { mdd_pct: 2.0, sharpe: 0.4 } }
  const curveFlat = { split_date: '2026-02-20', front: { mdd_pct: 0, sharpe: null }, back: { mdd_pct: 0, sharpe: null } }

  it('잰 회는 값·사유·색이 종전과 한 글자도 같다', () => {
    const good = { sharpe_ratio: 1.42, holdout_curve: curveMeasured }
    expect(sharpeVerdict(good)).toBe('measured')
    expect(sharpeRatioText(good)).toBe('1.42')
    expect(sharpeRatioSubText(good)).toBe('양호 (≥1.0)')
    expect(sharpeRatioTone(good)).toBe('profit')

    const soso = { sharpe_ratio: 0.35, holdout_curve: curveMeasured }
    expect(sharpeRatioText(soso)).toBe('0.35')
    expect(sharpeRatioSubText(soso)).toBe('보통 (<1.0)')
    expect(sharpeRatioTone(soso)).toBe('warn')
  })

  it('★0 을 성적으로 적지 않는다★ 곡선이 안 움직인 회는 「정의 불가」·회색이다', () => {
    // 한 주도 안 산 회 — 자산곡선이 초기금액 그대로라 `std_ret === 0` 이다.
    const flat = { sharpe_ratio: 0, holdout_curve: curveFlat }
    expect(sharpeVerdict(flat)).toBe('flat')
    expect(sharpeRatioText(flat)).toBe(PROFIT_FACTOR_UNDEFINED)
    expect(sharpeRatioSubText(flat)).toBe(SHARPE_FLAT_SUB)
    expect(sharpeRatioTone(flat)).toBe('none')   // 종전에는 0 >= 1 이 거짓이라 노랑이었다
  })

  it('음수 샤프는 잰 값이다 — 자리표로 읽지 않는다', () => {
    const neg = { sharpe_ratio: -0.8, holdout_curve: curveFlat }
    expect(sharpeVerdict(neg)).toBe('measured')
    expect(sharpeRatioText(neg)).toBe('-0.80')
    expect(sharpeRatioTone(neg)).toBe('warn')
  })

  it('★모르면 침묵한다★ `holdout_curve` 가 없으면 0 을 종전 그대로 적는다', () => {
    const noCurve = { sharpe_ratio: 0 }
    expect(sharpeVerdict(noCurve)).toBe('measured')
    expect(sharpeRatioText(noCurve)).toBe('0.00')
    expect(sharpeRatioSubText(noCurve)).toBe('보통 (<1.0)')
    expect(sharpeRatioTone(noCurve)).toBe('warn')
    // 반쪽만 온 회도 가를 근거가 없다.
    expect(sharpeVerdict({ sharpe_ratio: 0, holdout_curve: { split_date: '2026-02-20', front: { sharpe: null }, back: null } })).toBe('measured')
  })

  it('한쪽이라도 샤프를 쟀으면 곡선은 움직인 것이다 — 자리표가 아니다', () => {
    const half = { sharpe_ratio: 0, holdout_curve: { split_date: '2026-02-20', front: { mdd_pct: 0, sharpe: null }, back: { mdd_pct: 3.1, sharpe: 0.9 } } }
    expect(sharpeVerdict(half)).toBe('measured')
    expect(sharpeRatioText(half)).toBe('0.00')
  })

  it('못 받은 값에 0.00 을 지어내지 않는다 — 구버전 백엔드', () => {
    expect(sharpeVerdict({ holdout_curve: curveFlat })).toBe('absent')
    expect(sharpeRatioText({})).toBe(AVG_UNMEASURABLE)
    expect(sharpeRatioSubText({})).toBe(SHARPE_ABSENT_SUB)
    expect(sharpeRatioTone({})).toBe('none')
    expect(sharpeRatioText(null)).toBe(AVG_UNMEASURABLE)
    expect(sharpeRatioText({ sharpe_ratio: Number.NaN })).toBe(AVG_UNMEASURABLE)
  })
})
