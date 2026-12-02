// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  kstDateKey,
  realizedProfitSummary,
  realizedCoverageEndDate,
  realizedAmountText,
  todayMissingNoteText,
  realizedCoverageRange,
  coverageRangeText,
  monthStartKey,
  daysToCoverMonth,
  monthToDateRealized,
  REALIZED_UNLOADED_NOTE,
  REALIZED_UNLOADED_HEAD,
  realizedUnloadedNote,
  REALIZED_TODAY_MISSING_NOTE,
  fxConversionNoteText,
  FX_UNKNOWN_NOTE,
  fxIsQuoted,
  todayPaperNote,
  TODAY_PAPER_NOTE_HEAD,
  windowPaperNote,
  monthPaperNote,
  MONTH_PAPER_NOTE_HEAD,
  WINDOW_PAPER_NOTE_HEAD,
  trendPaperLegend,
  TREND_PAPER_LEGEND_NOTE,
  trendUnconfirmedLegend,
  TREND_UNCONFIRMED_LEGEND_NOTE,
  windowHasExits,
  todayUnconfirmedNote,
  windowUnconfirmedNote,
  monthUnconfirmedNote,
} from './realizedProfitSummary'
import { LIFETIME_FX_UNKNOWN_NOTE, lifetimeUnconfirmedNote } from './lifetimeRealizedCard'
import type { ProfitRecord } from '../api/backend'

const row = (date: string, profit: number): ProfitRecord => ({
  date,
  profit,
  profit_rate: 0,
  cumulative: 0,
})

describe('kstDateKey', () => {
  it('UTC 자정 직후는 이미 한국 날짜로 그 다음 날이다', () => {
    // 예전 화면이 `toISOString().slice(0,10)` 로 UTC 날짜를 만들어 틀렸던 자리다.
    expect(kstDateKey(new Date('2026-08-28T00:10:00Z'))).toBe('2026-08-28')
  })

  it('한국시간 00:30 (= 전날 15:30 UTC) 도 한국 날짜로 오늘이다', () => {
    expect(kstDateKey(new Date('2026-08-27T15:30:00Z'))).toBe('2026-08-28')
  })

  it('한국시간 23:59 는 아직 같은 날이다', () => {
    expect(kstDateKey(new Date('2026-08-28T14:59:00Z'))).toBe('2026-08-28')
  })
})

describe('realizedProfitSummary', () => {
  it('못 불러왔으면 숫자를 내지 않고 사유를 낸다', () => {
    const s = realizedProfitSummary(null, '2026-08-28')
    expect(s.state).toBe('unloaded')
    expect(s.today).toBeNull()
    expect(s.note).toBe(REALIZED_UNLOADED_NOTE)
  })

  it('오늘 레코드의 실현손익을 그대로 낸다', () => {
    const s = realizedProfitSummary(
      [row('2026-08-26', 1000), row('2026-08-27', -500), row('2026-08-28', 32000)],
      '2026-08-28',
    )
    expect(s.state).toBe('ready')
    expect(s.today).toBe(32000)
  })

  it('손실인 날도 부호 그대로 낸다 — 0 으로 눌러 담지 않는다', () => {
    const s = realizedProfitSummary([row('2026-08-28', -74000)], '2026-08-28')
    expect(s.today).toBe(-74000)
  })

  it('창 전체 합과 날 수를 함께 낸다 — 합만으로는 뜻이 안 산다', () => {
    const s = realizedProfitSummary(
      [row('2026-08-26', 1000), row('2026-08-27', -500), row('2026-08-28', 32000)],
      '2026-08-28',
    )
    expect(s.window).toBe(32500)
    expect(s.days).toBe(3)
  })

  it('★오늘이 창에 없으면 0 이 아니라 null 이다★ 못 찾은 것과 0 원은 다른 말이다', () => {
    const s = realizedProfitSummary([row('2026-08-26', 1000)], '2026-08-28')
    expect(s.state).toBe('ready')
    expect(s.today).toBeNull()
    expect(s.window).toBe(1000)
  })

  it('청산이 없어 0 인 날은 0 을 낸다 — 그건 집계 결과다', () => {
    const s = realizedProfitSummary([row('2026-08-28', 0)], '2026-08-28')
    expect(s.today).toBe(0)
  })

  it('빈 배열은 사유가 아니라 결과 없음이다', () => {
    const s = realizedProfitSummary([], '2026-08-28')
    expect(s.state).toBe('ready')
    expect(s.today).toBeNull()
    expect(s.window).toBe(0)
    expect(s.days).toBe(0)
  })

  it('profit 이 빠진 레코드가 와도 NaN 을 만들지 않는다', () => {
    const broken = [{ date: '2026-08-28', profit_rate: 0, cumulative: 0 } as unknown as ProfitRecord]
    const s = realizedProfitSummary(broken, '2026-08-28')
    expect(s.window).toBe(0)
    expect(s.today).toBe(0)
  })

  it('창 합은 cumulative 가 아니라 일별 profit 을 더한 값이다', () => {
    // cumulative 는 창 시작점부터의 누적이라 마지막 값만 보면 창 밖 이력이 섞인 것처럼
    // 읽힐 수 있다. 우리가 말하는 것은 "받은 30일 동안" 이므로 profit 을 더한다.
    const rows: ProfitRecord[] = [
      { date: '2026-08-27', profit: 1000, profit_rate: 0, cumulative: 900000 },
      { date: '2026-08-28', profit: 2000, profit_rate: 0, cumulative: 902000 },
    ]
    expect(realizedProfitSummary(rows, '2026-08-28').window).toBe(3000)
  })
})

describe('realizedCoverageEndDate — 받은 창이 어디까지인가', () => {
  it('받은 날짜 중 가장 늦은 날을 낸다', () => {
    expect(realizedCoverageEndDate(
      [row('2026-08-25', 0), row('2026-08-26', 0), row('2026-08-27', 0)],
      '2026-08-29',
    )).toBe('2026-08-27')
  })

  it('마지막 원소가 아니라 최댓값을 고른다 — 정렬을 보장받은 적이 없다', () => {
    // 순서가 뒤집혀 오면 `rows[rows.length-1]` 은 실제보다 이른 날을 '집계 끝' 이라
    // 말하게 된다. 그건 고객에게 없는 사실을 주는 것이다(§178).
    expect(realizedCoverageEndDate(
      [row('2026-08-27', 0), row('2026-08-26', 0), row('2026-08-25', 0)],
      '2026-08-29',
    )).toBe('2026-08-27')
  })

  it('창의 끝이 오늘이면 null — 스스로 모순되는 두 줄을 나란히 내지 않는다', () => {
    expect(realizedCoverageEndDate([row('2026-08-28', 0)], '2026-08-28')).toBeNull()
  })

  it('못 받았거나 날짜 꼴이 하나도 없으면 null — 지어내지 않는다', () => {
    expect(realizedCoverageEndDate(null, '2026-08-28')).toBeNull()
    expect(realizedCoverageEndDate([], '2026-08-28')).toBeNull()
    expect(realizedCoverageEndDate([{ date: '2026/08/27' }], '2026-08-28')).toBeNull()
  })
})

describe('todayMissingNoteText / summary.todayNote', () => {
  it('창 끝을 알면 거기까지 붙인다', () => {
    expect(todayMissingNoteText('2026-08-27'))
      .toBe('오늘 날짜가 집계에 없습니다 — 집계는 2026-08-27 까지입니다')
  })

  it('모르면 예전과 한 글자도 같다', () => {
    expect(todayMissingNoteText(null)).toBe(REALIZED_TODAY_MISSING_NOTE)
  })

  it('오늘 값이 있으면 todayNote 는 빈 문자열 — 없는 경고를 만들지 않는다', () => {
    const s = realizedProfitSummary([row('2026-08-28', 5000)], '2026-08-28')
    expect(s.today).toBe(5000)
    expect(s.todayNote).toBe('')
  })

  it('오늘이 창에 없으면 창 끝까지 밝힌다', () => {
    const s = realizedProfitSummary([row('2026-08-26', 0), row('2026-08-27', 100)], '2026-08-29')
    expect(s.today).toBeNull()
    expect(s.todayNote).toBe('오늘 날짜가 집계에 없습니다 — 집계는 2026-08-27 까지입니다')
  })

  it('빈 창은 덧붙일 사실이 없어 예전 문구 그대로다', () => {
    expect(realizedProfitSummary([], '2026-08-28').todayNote).toBe(REALIZED_TODAY_MISSING_NOTE)
  })

  it('불러오지 못했으면 todayNote 를 쓰지 않는다 — 그 자리는 note 몫이다', () => {
    const s = realizedProfitSummary(null, '2026-08-28')
    expect(s.note).toBe(REALIZED_UNLOADED_NOTE)
    expect(s.todayNote).toBe('')
  })
})

describe('폰 사본과 문구가 갈라지지 않는다', () => {
  // RN 은 데스크톱 소스를 import 하지 못해 같은 로직을 두 벌로 들고 있다.
  // 같은 계좌를 PC 와 폰으로 보는 고객이 다른 말을 듣지 않도록 **폰 소스를 직접 읽어**
  // 대조한다(개장 카운트다운·수량 표기가 이미 쓰는 방식이다).
  const phone = readFileSync(
    resolve(__dirname, '../../../alpha-mobile/src/lib/realizedScope.ts'),
    'utf-8',
  )

  it('폰도 같은 꼬리말을 쓴다', () => {
    expect(phone).toContain('— 집계는 ${coverageEnd} 까지입니다')
  })

  it('폰도 같은 기본 문구를 쓴다', () => {
    expect(phone).toContain(`'${REALIZED_TODAY_MISSING_NOTE}'`)
  })

  it('폰도 마지막 원소가 아니라 최댓값을 고른다', () => {
    expect(phone).toContain('if (latest === null || r.date > latest) latest = r.date')
    expect(phone).toContain('if (latest === todayKey) return null')
  })
})

describe('realizedCoverageRange / coverageRangeText — 합계가 덮는 구간', () => {
  it('첫 원소·마지막 원소가 아니라 최솟값·최댓값을 고른다', () => {
    // 순서를 뒤섞어 준다 — 정렬을 보장받은 적이 없다.
    const r = realizedCoverageRange([
      { date: '2026-08-27' }, { date: '2026-08-25' }, { date: '2026-08-26' },
    ])
    expect(r).toEqual({ start: '2026-08-25', end: '2026-08-27', count: 3 })
  })

  it('날짜 꼴이 아닌 줄은 세지도, 구간에 넣지도 않는다', () => {
    const r = realizedCoverageRange([
      { date: '2026-08-26' }, { date: '2026/08/27' }, { date: null }, { date: '2026-08-28' },
    ])
    expect(r).toEqual({ start: '2026-08-26', end: '2026-08-28', count: 2 })
  })

  it('날짜를 하나도 못 읽으면 null — 화면은 아무 말도 하지 않는다', () => {
    expect(realizedCoverageRange([])).toBeNull()
    expect(realizedCoverageRange([{ date: '어제' }])).toBeNull()
    expect(realizedCoverageRange(null)).toBeNull()
  })

  it('빈틈 없이 채워진 창은 두 날짜만 적는다', () => {
    expect(coverageRangeText({ start: '2026-07-30', end: '2026-08-28', count: 30 }))
      .toBe('집계 구간 2026-07-30 ~ 2026-08-28')
  })

  it('★연속이라고 단정하지 않는다★ 달력 일수와 받은 날 수가 다르면 밝힌다', () => {
    expect(coverageRangeText({ start: '2026-07-30', end: '2026-08-28', count: 12 }))
      .toBe('집계 구간 2026-07-30 ~ 2026-08-28 중 12일치')
  })

  it('하루짜리 창은 날짜 하나만 적는다', () => {
    expect(coverageRangeText({ start: '2026-08-28', end: '2026-08-28', count: 1 }))
      .toBe('집계 구간 2026-08-28 (1일)')
  })

  it('구간을 모르면 빈 문자열 — 그 자리는 예전과 한 글자도 같다', () => {
    expect(coverageRangeText(null)).toBe('')
  })
})

describe('summary.windowNote', () => {
  it('창을 받으면 구간이 실린다', () => {
    const s = realizedProfitSummary(
      [row('2026-08-26', 0), row('2026-08-27', 1000), row('2026-08-28', -500)],
      '2026-08-28',
    )
    expect(s.window).toBe(500)
    expect(s.windowNote).toBe('집계 구간 2026-08-26 ~ 2026-08-28')
  })

  it('★집계가 밀린 창도 있는 그대로 말한다★ 오늘까지라고 계산해 적지 않는다', () => {
    const s = realizedProfitSummary([row('2026-08-24', 0), row('2026-08-25', 0)], '2026-08-28')
    expect(s.windowNote).toBe('집계 구간 2026-08-24 ~ 2026-08-25')
  })

  it('빈 창이면 구간 줄이 없다 — 없는 날짜를 만들지 않는다', () => {
    expect(realizedProfitSummary([], '2026-08-28').windowNote).toBe('')
  })

  it('불러오지 못했으면 구간도 말하지 않는다 — 그 자리는 note 몫이다', () => {
    expect(realizedProfitSummary(null, '2026-08-28').windowNote).toBe('')
  })
})

// ── 이번달 실현손익 ─────────────────────────────────────────────────────────
// 종전에는 낼 수 없던 값이다(창 30 고정 → 31일인 달의 말일에 1일이 밀림).
// 여는 대신 ★못 덮었을 때 0 을 그리지 않는 것★ 을 여기서 못 박는다.

describe('daysToCoverMonth', () => {
  it('그 달 N일이면 최소 30 을 지키되 N 일까지 늘린다', () => {
    expect(daysToCoverMonth('2026-08-01')).toBe(30)
    expect(daysToCoverMonth('2026-08-28')).toBe(30)
    expect(daysToCoverMonth('2026-08-30')).toBe(30)
    // ★이 하루 때문에 열었다★ 31일인 달의 말일 — 30 이면 1일이 창 밖으로 밀린다.
    expect(daysToCoverMonth('2026-08-31')).toBe(31)
    expect(daysToCoverMonth('2026-12-31')).toBe(31)
  })

  it('날짜 꼴이 아니면 종전과 같은 30 을 요청한다 — 이상한 창을 만들지 않는다', () => {
    expect(daysToCoverMonth('')).toBe(30)
    expect(daysToCoverMonth('2026-08')).toBe(30)
    expect(daysToCoverMonth('오늘')).toBe(30)
  })

  it('백엔드 상한(366) 안이다', () => {
    for (const d of ['2026-01-31', '2026-02-28', '2026-06-30']) {
      expect(daysToCoverMonth(d)).toBeLessThanOrEqual(366)
      expect(daysToCoverMonth(d)).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('monthStartKey', () => {
  it('그 달 1일을 낸다', () => {
    expect(monthStartKey('2026-08-31')).toBe('2026-08-01')
    expect(monthStartKey('2026-01-01')).toBe('2026-01-01')
  })
  it('날짜 꼴이 아니면 null — 지어내지 않는다', () => {
    expect(monthStartKey('2026-8-1')).toBeNull()
    expect(monthStartKey('')).toBeNull()
  })
})

describe('monthToDateRealized', () => {
  it('1일을 덮은 창이면 그 달치만 더한다 — 지난달 몫은 안 섞인다', () => {
    const r = monthToDateRealized(
      [row('2026-07-30', 999_999), row('2026-07-31', 111), row('2026-08-01', 1000), row('2026-08-02', -300)],
      '2026-08-02',
    )
    expect(r.amount).toBe(700)
    expect(r.rangeText).toBe('집계 구간 2026-08-01 ~ 2026-08-02')
    expect(r.note).toBe('')
  })

  it('오늘이 1일이면 하루짜리 구간으로 적는다', () => {
    const r = monthToDateRealized([row('2026-07-30', 5), row('2026-08-01', 2500)], '2026-08-01')
    expect(r.amount).toBe(2500)
    expect(r.rangeText).toBe('집계 구간 2026-08-01 (1일)')
  })

  it('★1일을 못 덮으면 숫자를 내지 않는다★ 구버전 백엔드가 30일만 줬을 때', () => {
    // 8/31 에 30일 창 → 8/2 부터다. 8/1 이 빠진 합계를 '이번달' 이라 부르면 그게 거짓.
    const rows = Array.from({ length: 30 }, (_, i) => row(`2026-08-${String(i + 2).padStart(2, '0')}`, 100))
    const r = monthToDateRealized(rows, '2026-08-31')
    expect(r.amount).toBeNull()
    expect(r.note).toBe('이번달 1일까지 덮지 못했습니다 — 집계는 2026-08-02 부터입니다')
    expect(r.rangeText).toBe('')
  })

  it('★창이 통째로 지난달에서 끝났으면 0 이 아니라 사유다★ 집계가 밀린 경우', () => {
    const r = monthToDateRealized([row('2026-08-30', 10), row('2026-08-31', 20)], '2026-09-01')
    expect(r.amount).toBeNull()
    expect(r.note).toBe('이번달 집계가 아직 없습니다 — 집계는 2026-08-31 까지입니다')
  })

  it('날짜를 하나도 못 읽으면 아무 말도 하지 않는다', () => {
    expect(monthToDateRealized([], '2026-08-28')).toEqual({ amount: null, rangeText: '', note: '' })
    expect(monthToDateRealized(null, '2026-08-28')).toEqual({ amount: null, rangeText: '', note: '' })
    expect(monthToDateRealized([row('2026-08-28', 1)], '오늘')).toEqual({ amount: null, rangeText: '', note: '' })
  })

  it('숫자가 아닌 profit 은 0 으로 세되 합계를 버리지 않는다', () => {
    const r = monthToDateRealized(
      [row('2026-08-01', 100), { date: '2026-08-02', profit: null } as unknown as ProfitRecord],
      '2026-08-02',
    )
    expect(r.amount).toBe(100)
  })
})

describe('summary.month', () => {
  it('요약에 이번달 값과 구간이 함께 실린다', () => {
    const s = realizedProfitSummary(
      [row('2026-07-31', 5000), row('2026-08-01', 700), row('2026-08-02', 300)],
      '2026-08-02',
    )
    expect(s.month).toBe(1000)
    expect(s.monthNote).toBe('집계 구간 2026-08-01 ~ 2026-08-02')
    expect(s.monthMissingNote).toBe('')
    // ★옆 칸은 그대로다★ 창 전체 합계는 지난달 몫까지 센다.
    expect(s.window).toBe(6000)
  })

  it('불러오지 못했으면 이번달도 숫자가 아니다', () => {
    const s = realizedProfitSummary(null, '2026-08-02')
    expect(s.month).toBeNull()
    expect(s.monthNote).toBe('')
    expect(s.monthMissingNote).toBe('')
    expect(s.note).toBe(REALIZED_UNLOADED_NOTE)
  })

  it('★못 덮었으면 사유가 실리고 숫자는 없다★', () => {
    const s = realizedProfitSummary([row('2026-08-05', 100), row('2026-08-06', 100)], '2026-08-06')
    expect(s.month).toBeNull()
    expect(s.monthMissingNote).toBe('이번달 1일까지 덮지 못했습니다 — 집계는 2026-08-05 부터입니다')
    expect(s.monthNote).toBe('')
  })
})

// ── 수익추이 차트가 쓰던 '기간 수익' 산식이 왜 틀렸나 ────────────────────────
//
// `ProfitTrendChart` 는 합계를 `cumulative[마지막] − cumulative[0]` 으로 냈다.
// 백엔드는 `cumulative` 를 **창의 시작에서 0 으로 놓고** 누적하므로
// (`profit_aggregator.compute_user_daily_profit`) `cumulative[0]` 은 곧 **창 첫날의
// 실현손익**이다 — 그 뺄셈은 가장 오래된 날의 손익을 통째로 지운다.
// 아래는 그 날 청산이 있었던 창으로, `window` 가 첫날을 **세는지** 못 박는다.
describe('창 합계는 가장 오래된 날의 손익을 빼지 않는다', () => {
  /** 백엔드처럼 창의 시작부터 누적한 레코드를 만든다. */
  const windowRows = (profits: [string, number][]): ProfitRecord[] => {
    let acc = 0
    return profits.map(([date, profit]) => {
      acc += profit
      return { date, profit, profit_rate: 0, cumulative: acc }
    })
  }

  it('첫날에 청산이 있으면 옛 산식과 값이 갈린다 — 창 합계가 맞다', () => {
    const rows = windowRows([
      ['2026-08-01', 2_000_000], // ★이 날이 옛 산식에서 통째로 빠졌다★
      ['2026-08-02', 0],
      ['2026-08-03', 50_000],
    ])
    const s = realizedProfitSummary(rows, '2026-08-03')
    expect(s.window).toBe(2_050_000)
    // 옛 산식이 내던 값(= 첫날이 빠진 값). 같아지면 회귀다.
    const oldFormula = rows[rows.length - 1].cumulative - rows[0].cumulative
    expect(oldFormula).toBe(50_000)
    expect(s.window).not.toBe(oldFormula)
  })

  it('첫날이 0 이면 두 산식이 같다 — 그래서 결함이 오래 안 보였다', () => {
    const rows = windowRows([['2026-08-01', 0], ['2026-08-02', 30_000]])
    const s = realizedProfitSummary(rows, '2026-08-02')
    expect(s.window).toBe(30_000)
    expect(rows[rows.length - 1].cumulative - rows[0].cumulative).toBe(30_000)
  })

  it('창 합계와 함께 낼 구간 한 줄이 있다 — 차트가 이걸 카드 아래 적는다', () => {
    const s = realizedProfitSummary(windowRows([
      ['2026-08-01', 10], ['2026-08-02', 20], ['2026-08-03', 30],
    ]), '2026-08-03')
    expect(s.windowNote).toBe('집계 구간 2026-08-01 ~ 2026-08-03')
  })
})

describe('realizedAmountText — 실현손익 카드의 단위', () => {
  // ★이 값은 백엔드가 원화로 환산해 내려준다★
  // (`profit_aggregator.py:167`·`:255` — `detect_currency` → `to_krw`).
  // 그 전에는 맨몸 `toLocaleString()` 이라 단위가 한 글자도 없었고,
  // 「수익현황」 탭에는 화면 어디에도 단위 단서가 없어 미국주식 고객이
  // `+45` 를 달러로 읽었다.
  it('양수에는 부호와 원을 붙인다', () => {
    expect(realizedAmountText(1234567)).toBe('+1,234,567원')
  })

  it('음수는 부호가 하나뿐이다', () => {
    expect(realizedAmountText(-980000)).toBe('-980,000원')
  })

  // 집계된 0 은 감추지 않는다 — '못 찾음'(null)은 호출부가 이미 사유로 가른다.
  it('0 은 +0원 이다', () => {
    expect(realizedAmountText(0)).toBe('+0원')
  })

  // ★자릿수를 반올림하지 않는다★ 환산값이라 소수가 실제로 온다.
  // `Math.round` 를 태우면 1원 미만 환산분이 `0원` 으로 사라진다(§178).
  it('소수를 반올림해 지우지 않는다', () => {
    expect(realizedAmountText(0.4)).toBe('+0.4원')
    expect(realizedAmountText(-0.4)).toBe('-0.4원')
    expect(realizedAmountText(13500.25)).toBe('+13,500.25원')
  })

  it('숫자가 아니면 값을 지어내지 않는다', () => {
    expect(realizedAmountText(Number.NaN)).toBe('—')
  })
})

// ── 환산 고지 ───────────────────────────────────────────────────────────────
//
// ★왜 여기서 고정하는가★ 이 한 줄은 고객이 **증권사 명세와 검산**하는 근거다.
// 종전에는 `ProfitTrendChart` 안에 인라인으로만 있어서 같은 값을 내는
// 「수익현황」 탭이 환산 사실도 환율도 말하지 못했다. 이제 두 화면이 이 한 벌을
// 부르므로, 여기가 깨지면 두 화면이 같이 깨진다 — 갈리지 않는다.
const fxRow = (
  date: string,
  profit: number,
  fx: number | null,
  source?: string | null,
): ProfitRecord => ({
  date,
  profit,
  profit_rate: 0,
  cumulative: 0,
  fx_usd_krw: fx,
  ...(source === undefined ? {} : { fx_source: source }),
})

describe('fxConversionNoteText', () => {
  it('환산이 한 날도 없으면 한 글자도 내지 않는다', () => {
    // ★국내주식만 굴린 고객에게 '환산했습니다' 는 그 자체가 거짓이다(§178).★
    expect(fxConversionNoteText([row('2026-09-01', 1000), row('2026-09-02', -500)])).toBe('')
    expect(fxConversionNoteText([fxRow('2026-09-01', 1000, null)])).toBe('')
  })

  it('못 불러왔으면(null) 빈 문자열이다', () => {
    expect(fxConversionNoteText(null)).toBe('')
  })

  it('환산된 날 수와 **가장 최근** 적용 환율을 밝힌다', () => {
    // 환율은 날마다 다르고 우리는 날별 금액 내역이 없어 가중평균을 낼 수 없다.
    // 그래서 최근 날의 환율을 그대로 보이고 며칠치가 섞였는지를 함께 말한다.
    const rows = [
      fxRow('2026-09-01', 1000, 1380),
      fxRow('2026-09-02', -500, null),
      fxRow('2026-09-03', 2000, 1392.5),
    ]
    expect(fxConversionNoteText(rows)).toBe(
      '해외 실현손익 2일치를 원화로 환산했습니다 · 1 USD=1,392.5원',
    )
  })

  it('환율 0 은 환산으로 세지 않는다', () => {
    // 0 은 환산이 아니라 값이 비었다는 뜻이다 — 그것으로 곱셈을 안내하면 거짓이다.
    expect(fxConversionNoteText([fxRow('2026-09-01', 1000, 0)])).toBe('')
  })

  // ── 그 환율이 «시세» 였는지 (2026-09-04 조각 ㋿¹⁰⁵) ──────────────────────────
  // 백엔드는 원/달러를 아무 데서도 못 구하면 하드코딩 상수 1,350 을 실측치와 같은
  // 모양으로 돌려준다. 그 값을 「1 USD=1,350원」이라 찍으면 고객은 그 문구로 증권사
  // 명세와 검산하다가 왜 어긋나는지도 모른 채 틀린다(§178).

  it('출처가 폴백이면 환율 숫자 대신 사유를 낸다 — 환산 일수는 그대로 말한다', () => {
    const rows = [
      fxRow('2026-09-01', 1000, 1350, 'fallback'),
      fxRow('2026-09-03', 2000, 1350, 'fallback'),
    ]
    expect(fxConversionNoteText(rows)).toBe(
      `해외 실현손익 2일치를 원화로 환산했습니다 · ${FX_UNKNOWN_NOTE}`,
    )
    // ★환산 사실과 일수는 지우지 않는다★ 청산은 실제로 있었고 그 원화도 실데이터다.
    expect(fxConversionNoteText(rows)).toContain('2일치를 원화로 환산했습니다')
    expect(fxConversionNoteText(rows)).not.toContain('1,350')
  })

  it('시세로 구한 환율(live·cache·env)은 종전 그대로 숫자를 낸다', () => {
    for (const src of ['live', 'cache', 'env']) {
      expect(fxConversionNoteText([fxRow('2026-09-03', 2000, 1392.5, src)])).toBe(
        '해외 실현손익 1일치를 원화로 환산했습니다 · 1 USD=1,392.5원',
      )
    }
  })

  it('구버전 백엔드(출처 없음)는 종전과 한 글자도 같다', () => {
    // 판정할 근거가 없는데 이미 보여 주던 것을 지우면 그것도 없는 근거로 말하는 것이다.
    expect(fxConversionNoteText([fxRow('2026-09-03', 2000, 1392.5)])).toBe(
      '해외 실현손익 1일치를 원화로 환산했습니다 · 1 USD=1,392.5원',
    )
    expect(fxConversionNoteText([fxRow('2026-09-03', 2000, 1392.5, null)])).toBe(
      '해외 실현손익 1일치를 원화로 환산했습니다 · 1 USD=1,392.5원',
    )
  })

  it('판정은 **가장 최근 환산일**의 출처를 본다 — 화면이 내는 환율이 그 날 것이다', () => {
    const rows = [
      fxRow('2026-09-01', 1000, 1392.5, 'live'),
      fxRow('2026-09-03', 2000, 1350, 'fallback'),
    ]
    expect(fxConversionNoteText(rows)).toContain(FX_UNKNOWN_NOTE)
  })

  it('전 기간 카드와 **같은 문장**을 쓴다 — 같은 화면의 두 줄이 다른 말을 하지 않게', () => {
    expect(LIFETIME_FX_UNKNOWN_NOTE).toBe(FX_UNKNOWN_NOTE)
  })
})

describe('fxIsQuoted', () => {
  it("'fallback' 만 시세가 아니다", () => {
    expect(fxIsQuoted('fallback')).toBe(false)
    for (const src of ['live', 'cache', 'env', undefined, null]) {
      expect(fxIsQuoted(src)).toBe(true)
    }
  })
})

describe('realizedProfitSummary 의 fxNote', () => {
  it('두 탭이 같은 한 줄을 쓴다 — 요약이 그 문구를 그대로 들고 있다', () => {
    const rows = [fxRow('2026-09-03', 2000, 1392.5)]
    expect(realizedProfitSummary(rows, '2026-09-03').fxNote).toBe(fxConversionNoteText(rows))
  })

  it('환산이 없으면 빈 문자열이라 화면이 줄을 안 그린다', () => {
    expect(realizedProfitSummary([row('2026-09-03', 2000)], '2026-09-03').fxNote).toBe('')
  })

  it('못 불러온 상태에서도 환산 문구를 지어내지 않는다', () => {
    expect(realizedProfitSummary(null, '2026-09-03').fxNote).toBe('')
  })
})

// ── 오늘 실현손익에 섞인 모의투자 몫(BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵃ) ──────────────────────
// 폰(`alpha-mobile/src/lib/realizedScope.test.ts`)과 같은 경우를 같은 기대값으로 센다.
describe('todayPaperNote — 연습으로 낸 돈을 빼지 않고 갈라 적는다', () => {
  const T = '2026-09-17'

  it('오늘 연습 청산이 있으면 건수와 금액을 밝힌다', () => {
    const rows = [{ date: T, paper_profit: 500_000, paper_exit_count: 2 }]
    expect(todayPaperNote(rows, T)).toBe(`${TODAY_PAPER_NOTE_HEAD} 2건 · +500,000원 포함`)
  })

  it('연습분이 손실이면 부호를 그대로 적는다', () => {
    const rows = [{ date: T, paper_profit: -12_000, paper_exit_count: 1 }]
    expect(todayPaperNote(rows, T)).toBe(`${TODAY_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`)
  })

  it('연습 청산이 0건이면 한 글자도 내지 않는다 — 대다수 고객의 화면이 안 바뀐다', () => {
    expect(todayPaperNote([{ date: T, paper_profit: 0, paper_exit_count: 0 }], T)).toBe('')
  })

  it('백엔드가 못 갈랐으면(null) 「0건」 이라 말하지 않는다', () => {
    expect(todayPaperNote([{ date: T, paper_profit: null, paper_exit_count: null }], T)).toBe('')
  })

  it('구버전 백엔드(필드 없음)도 말할 것이 없다', () => {
    expect(todayPaperNote([{ date: T }], T)).toBe('')
  })

  it('오늘 레코드가 창에 없으면 어제 것을 오늘로 적지 않는다', () => {
    const rows = [{ date: '2026-09-16', paper_profit: 700_000, paper_exit_count: 3 }]
    expect(todayPaperNote(rows, T)).toBe('')
  })

  it('배열을 못 받았으면 빈 문자열이다', () => {
    expect(todayPaperNote(null, T)).toBe('')
    expect(todayPaperNote(undefined, T)).toBe('')
  })

  it('금액을 못 갈랐어도 건수는 밝힌다 — 건수는 잰 값이다', () => {
    expect(todayPaperNote([{ date: T, paper_exit_count: 1 }], T)).toBe(
      `${TODAY_PAPER_NOTE_HEAD} 1건 포함`,
    )
  })
})

// ── 「오늘 실현손익」 이 ⟪확정된 수인가⟫ (2026-10-08 · 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ) ────
// ★문장은 서버가 짓는다★ 이 시험은 화면이 **건수를 보고 글자를 짓지 않는다**는 것을
// 못질한다 — 지으면 전 기간 카드·폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·
// AI 코파일럿과 갈려 한 고객이 봇과 PC 에서 다른 말을 읽는다.
describe('todayUnconfirmedNote — 확정 전 청산을 빼지 않고 갈라 적는다', () => {
  const T = '2026-10-08'
  const SERVER = '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.'

  it('서버가 지은 문장을 글머리 ⚠ 와 함께 그대로 그린다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: SERVER }], T)).toBe(`⚠ ${SERVER}`)
  })

  it('확정뿐인 날은 한 글자도 내지 않는다 — 대다수 고객의 화면이 안 바뀐다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: '' }], T)).toBe('')
  })

  it('구버전 백엔드(칸 없음)는 0픽셀이다 — 「확정됐습니다」 로 바꿔 적지 않는다', () => {
    expect(todayUnconfirmedNote([{ date: T }], T)).toBe('')
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: null }], T)).toBe('')
  })

  it('꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다', () => {
    const rows = [{ date: T, unconfirmed_notice: 3 as unknown as string }]
    expect(todayUnconfirmedNote(rows, T)).toBe('')
  })

  it('공백뿐인 문장도 말할 것이 없다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: '   ' }], T)).toBe('')
  })

  it('오늘 레코드가 창에 없으면 어제 것을 오늘로 적지 않는다', () => {
    const rows = [{ date: '2026-10-07', unconfirmed_notice: SERVER }]
    expect(todayUnconfirmedNote(rows, T)).toBe('')
  })

  it('배열을 못 받았으면 빈 문자열이다', () => {
    expect(todayUnconfirmedNote(null, T)).toBe('')
    expect(todayUnconfirmedNote(undefined, T)).toBe('')
  })

  it('★화면이 문장을 짓지 않는다★ — ⟪주석을 걷어낸⟫ 코드에 그 문구가 0건이다', () => {
    // 주석에는 예시로 적혀 있다(그건 문서다) — 걷어내고 **코드만** 센다.
    const code = readFileSync(resolve(__dirname, 'realizedProfitSummary.ts'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(code).not.toContain('청산 체결 확인 중')
    expect(code).not.toContain('바뀔 수 있습니다')
    // 걷어내기가 통째로 빈 문자열을 만들어 시험이 공짜로 통과하지 않게 못질한다.
    expect(code).toContain('export function todayUnconfirmedNote')
  })

  it('글머리가 전 기간 카드(`lifetimeUnconfirmedNote`)와 한 글자도 같다', () => {
    const mine = todayUnconfirmedNote([{ date: T, unconfirmed_notice: SERVER }], T)
    expect(mine).toBe(lifetimeUnconfirmedNote({ realized_notice: SERVER } as never))
  })
})

describe('realizedProfitSummary 의 todayUnconfirmedNote — 숫자는 한 원도 안 바뀐다', () => {
  const T = '2026-10-08'
  const SERVER = '청산 체결 확인 중인 1건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.'
  const unconfRow = (date: string, profit: number, notice: string): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0,
    unconfirmed_exits: notice ? 1 : 0, unconfirmed_notice: notice,
  })

  it('타일의 금액은 종전과 같고 줄만 붙는다', () => {
    const s = realizedProfitSummary([unconfRow(T, 500_000, SERVER)], T)
    expect(s.today).toBe(500_000)
    expect(s.window).toBe(500_000)
    expect(s.todayUnconfirmedNote).toBe(`⚠ ${SERVER}`)
  })

  it('확정뿐인 고객의 요약은 그 칸이 빈 문자열이다', () => {
    const s = realizedProfitSummary([unconfRow(T, 500_000, '')], T)
    expect(s.today).toBe(500_000)
    expect(s.todayUnconfirmedNote).toBe('')
  })

  it('못 불러온 회(unloaded)에도 그 칸이 있다 — 화면이 undefined 를 그리지 않는다', () => {
    expect(realizedProfitSummary(null, T).todayUnconfirmedNote).toBe('')
  })

  it('수익현황 타일이 그 줄을 실제로 그린다 — 집계만 고치고 끝내지 않았다', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/trading/PortfolioPanel.tsx'), 'utf-8',
    )
    expect(src).toContain('realized.todayUnconfirmedNote')
  })
})

describe('realizedProfitSummary 의 todayPaperNote — 숫자는 한 원도 안 바뀐다', () => {
  const T = '2026-09-17'
  const paperRow = (date: string, profit: number, paper: number, n: number): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0, paper_profit: paper, paper_exit_count: n,
  })

  it('화면이 쓰는 한 줄은 헬퍼와 같은 한 벌이다', () => {
    const rows = [paperRow(T, 500_000, 500_000, 1)]
    const s = realizedProfitSummary(rows, T)
    expect(s.todayPaperNote).toBe(todayPaperNote(rows, T))
    expect(s.todayPaperNote).toContain('+500,000원')
  })

  it('★빼지 않는다★ 타일의 오늘 숫자는 연습분을 포함한 그대로다', () => {
    const s = realizedProfitSummary([paperRow(T, 500_000, 500_000, 1)], T)
    expect(s.today).toBe(500_000)
  })

  it('연습분이 없는 계좌의 요약은 빈 문자열이라 줄이 안 그려진다', () => {
    expect(realizedProfitSummary([row(T, 2000)], T).todayPaperNote).toBe('')
  })

  it('못 불러온 상태에서 연습분을 지어내지 않는다', () => {
    expect(realizedProfitSummary(null, T).todayPaperNote).toBe('')
  })
})

// ── 「최근 N일 실현손익」 에 섞인 연습분 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ) ────
describe('windowPaperNote — 창 합계에 섞인 «연습으로 낸 돈»', () => {
  const day = (
    date: string,
    profit: number,
    paper: number | null = 0,
    n: number | null = 0,
  ): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0, paper_profit: paper, paper_exit_count: n,
  })

  it('★날짜별 값을 더해 창 전체의 연습분을 말한다★ — 창 합계용 필드는 백엔드에 없다', () => {
    const rows = [
      day('2026-09-16', 300_000, 200_000, 2),
      day('2026-09-17', 500_000, 300_000, 1),
      day('2026-09-18', 0, 0, 0),
    ]
    expect(windowPaperNote(rows)).toBe(
      `최근 3일 ${WINDOW_PAPER_NOTE_HEAD} 3건 · +500,000원 포함`,
    )
  })

  it('★N 은 타일의 `days` 와 같은 수다★ 한 칸과 그 아래 줄이 다른 창을 말하면 안 된다', () => {
    const rows = [day('2026-09-16', 0, 1_000, 1), day('2026-09-17', 0, 0, 0)]
    const s = realizedProfitSummary(rows, '2026-09-17')
    expect(s.windowPaperNote).toContain(`최근 ${s.days}일`)
  })

  it('★한 날이라도 못 갈랐으면(null) 한 글자도 안 낸다★ — 아는 날만 더해 «창 전체» 라 부르지 않는다(§178)', () => {
    const rows = [day('2026-09-16', 300_000, 200_000, 2), day('2026-09-17', 500_000, null, null)]
    expect(windowPaperNote(rows)).toBe('')
  })

  it('필드를 모르는 구버전 백엔드에서도 아무 말도 하지 않는다', () => {
    expect(windowPaperNote([row('2026-09-17', 400_000)])).toBe('')
  })

  it('연습분이 창 전체에서 0건이면 침묵한다 — 실계좌만 굴린 고객의 화면은 종전 그대로', () => {
    expect(windowPaperNote([day('2026-09-17', 400_000), day('2026-09-18', 0)])).toBe('')
  })

  it('연습으로 잃은 돈도 그대로 적는다 — 부호를 감추면 검산이 안 된다', () => {
    expect(windowPaperNote([day('2026-09-17', -12_000, -12_000, 1)])).toBe(
      `최근 1일 ${WINDOW_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`,
    )
  })

  it('연습분이 서로 상쇄돼 0 원이면 금액은 「0원」 이다 — 잰 값이라 숨기지 않는다', () => {
    const rows = [day('2026-09-16', 0, 5_000, 1), day('2026-09-17', 0, -5_000, 1)]
    expect(windowPaperNote(rows)).toBe(`최근 2일 ${WINDOW_PAPER_NOTE_HEAD} 2건 · 0원 포함`)
  })

  it('못 받았거나 창이 비었으면 빈 문자열', () => {
    expect(windowPaperNote(null)).toBe('')
    expect(windowPaperNote(undefined)).toBe('')
    expect(windowPaperNote([])).toBe('')
  })

  it('화면이 쓰는 한 줄은 헬퍼와 같은 한 벌이다', () => {
    const rows = [day('2026-09-17', 500_000, 500_000, 1)]
    expect(realizedProfitSummary(rows, '2026-09-17').windowPaperNote).toBe(windowPaperNote(rows))
  })

  it('★빼지 않는다★ 타일의 창 합계는 연습분을 포함한 그대로다', () => {
    const rows = [day('2026-09-16', 300_000, 200_000, 2), day('2026-09-17', 500_000, 300_000, 1)]
    expect(realizedProfitSummary(rows, '2026-09-17').window).toBe(800_000)
  })

  it('못 불러온 상태에서 연습분을 지어내지 않는다', () => {
    expect(realizedProfitSummary(null, '2026-09-17').windowPaperNote).toBe('')
  })

  it('오늘 칸과 같은 어휘를 쓴다 — 두 줄이 한 화면에 나란히 선다', () => {
    expect(TODAY_PAPER_NOTE_HEAD).toContain(WINDOW_PAPER_NOTE_HEAD)
  })
})

// ── 「이번달 실현손익」 에 섞인 연습분 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ²) ────
describe('monthPaperNote — 이번달 합계에 섞인 «연습으로 낸 돈»', () => {
  const day = (
    date: string,
    profit: number,
    paper: number | null = 0,
    n: number | null = 0,
  ): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0, paper_profit: paper, paper_exit_count: n,
  })

  it('★그 달 1일부터의 연습분만 더해 말한다★ — 창이 지난달까지 걸쳐 있어도', () => {
    const rows = [
      day('2026-08-31', 900_000, 900_000, 9),
      day('2026-09-01', 300_000, 200_000, 2),
      day('2026-09-02', 500_000, 300_000, 1),
    ]
    expect(monthPaperNote(rows, '2026-09-02')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 3건 · +500,000원 포함`,
    )
  })

  it('★타일이 사유를 내는 갈래엔 한 글자도 안 붙인다★ — 없는 수를 두고 «그중 얼마» 를 말하지 않는다(§178)', () => {
    const rows = [day('2026-09-05', 300_000, 200_000, 2), day('2026-09-06', 0, 0, 0)]
    const s = realizedProfitSummary(rows, '2026-09-06')
    expect(s.month).toBeNull()
    expect(s.monthMissingNote).not.toBe('')
    expect(s.monthPaperNote).toBe('')
  })

  it('창이 통째로 지난달에서 끝난 갈래도 침묵한다', () => {
    const rows = [day('2026-08-30', 10_000, 10_000, 1), day('2026-08-31', 0, 0, 0)]
    expect(monthPaperNote(rows, '2026-09-02')).toBe('')
  })

  it('날짜를 못 읽는 갈래도 침묵한다', () => {
    expect(monthPaperNote([day('2026-09-01', 0, 1_000, 1)], '오늘')).toBe('')
  })

  it('★그 달의 한 날이라도 못 갈랐으면(null) 한 글자도 안 낸다★ — 아는 날만 더해 «이번달 전부» 라 부르지 않는다', () => {
    const rows = [day('2026-09-01', 300_000, 200_000, 2), day('2026-09-02', 500_000, null, null)]
    expect(monthPaperNote(rows, '2026-09-02')).toBe('')
  })

  it('★못 가른 날이 지난달이면 이번달 말에는 영향이 없다★ — 그 날은 타일도 안 더한다', () => {
    const rows = [day('2026-08-31', 900_000, null, null), day('2026-09-01', 300_000, 200_000, 2)]
    expect(monthPaperNote(rows, '2026-09-01')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 2건 · +200,000원 포함`,
    )
  })

  it('필드를 모르는 구버전 백엔드에서도 아무 말도 하지 않는다', () => {
    expect(monthPaperNote([row('2026-09-01', 400_000)], '2026-09-01')).toBe('')
  })

  it('이번달 연습분이 0건이면 침묵한다 — 실계좌만 굴린 고객의 화면은 종전 그대로', () => {
    expect(monthPaperNote([day('2026-09-01', 400_000), day('2026-09-02', 0)], '2026-09-02')).toBe('')
  })

  it('연습으로 잃은 돈도 그대로 적는다 — 부호를 감추면 검산이 안 된다', () => {
    expect(monthPaperNote([day('2026-09-01', -12_000, -12_000, 1)], '2026-09-01')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`,
    )
  })

  it('연습분이 서로 상쇄돼 0 원이면 금액은 「0원」 이다 — 잰 값이라 숨기지 않는다', () => {
    const rows = [day('2026-09-01', 0, 5_000, 1), day('2026-09-02', 0, -5_000, 1)]
    expect(monthPaperNote(rows, '2026-09-02')).toBe(`${MONTH_PAPER_NOTE_HEAD} 2건 · 0원 포함`)
  })

  it('화면이 쓰는 한 줄은 헬퍼와 같은 한 벌이다', () => {
    const rows = [day('2026-09-01', 500_000, 500_000, 1)]
    expect(realizedProfitSummary(rows, '2026-09-01').monthPaperNote)
      .toBe(monthPaperNote(rows, '2026-09-01'))
  })

  it('★빼지 않는다★ 타일의 이번달 합계는 연습분을 포함한 그대로다', () => {
    const rows = [day('2026-09-01', 300_000, 200_000, 2), day('2026-09-02', 500_000, 300_000, 1)]
    expect(realizedProfitSummary(rows, '2026-09-02').month).toBe(800_000)
  })

  it('못 불러온 상태에서 연습분을 지어내지 않는다', () => {
    expect(realizedProfitSummary(null, '2026-09-02').monthPaperNote).toBe('')
    expect(monthPaperNote(null, '2026-09-02')).toBe('')
    expect(monthPaperNote([], '2026-09-02')).toBe('')
  })

  it('오늘·창 칸과 같은 어휘를 쓴다 — 세 줄이 한 화면에 나란히 선다', () => {
    expect(MONTH_PAPER_NOTE_HEAD).toContain(WINDOW_PAPER_NOTE_HEAD)
  })
})

// ── PC 의 두 탭이 같은 창 합계를 같은 말로 낸다 ──────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ)★ 「수익현황」 탭의 「최근 N일 실현손익」 과
// 「수익추이」 탭의 「집계 구간 실현손익」 은 **같은 응답(`GET /api/account/profit`)을
// 같은 창 길이(`daysToCoverMonth`)로 받아 같은 헬퍼(`realizedProfitSummary`)로 더한
// 한 숫자**다. 그런데 연습분 고지는 앞 탭에만 붙어 있어서, 같은 수를 놓고 한 탭은
// 「그중 모의투자 N건 포함」 이라 말하고 다른 탭은 아무 말도 안 했다(§178).
// 값을 여기서 다시 계산하지 않고 **같은 `realized.windowPaperNote` 한 줄**을 쓰는지,
// 그리고 **빈 문자열이면 줄 자체가 안 그려지게** 가려 놨는지를 소스로 못질한다.
describe('창 합계 연습분 고지는 PC 두 탭에 다 선다', () => {
  const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf-8')
  const chart = read('../components/trading/ProfitTrendChart.tsx')
  const panel = read('../components/trading/PortfolioPanel.tsx')

  it('수익추이 차트가 창 합계 카드에서 그 한 줄을 그린다', () => {
    expect(chart).toContain('{realized.windowPaperNote && (')
    expect(chart).toContain('{realized.windowPaperNote}')
  })

  it('수익현황 탭도 같은 한 줄을 그린다 — 한쪽만 남으면 다시 갈린다', () => {
    expect(panel).toContain('{realized.windowPaperNote && (')
  })

  it('차트는 연습분을 제 손으로 다시 세지 않는다 — 두 탭이 갈릴 자리를 안 만든다', () => {
    expect(chart).not.toContain('paper_exit_count')
    expect(chart).not.toContain('paper_profit')
  })

  it('그 줄은 창 합계 카드 안에 선다 — 전 기간 카드 밑이 아니다', () => {
    const cardHead = chart.indexOf('집계 구간 실현손익')
    const lifetimeHead = chart.indexOf('전 기간 누적 실현손익', cardHead)
    const note = chart.indexOf('{realized.windowPaperNote}')
    expect(cardHead).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(cardHead)
    expect(note).toBeLessThan(lifetimeHead)
  })
})

// ── 수익추이 «곡선» 이 품은 연습분 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ) ──────────
//
// 카드는 갈라 말하는데 바로 아래 곡선은 같은 연습분을 그려 넣고도 한 글자도 말하지
// 않던 자리다. 곡선이 그리는 값(`cumulative`)은 한 점도 안 바뀐다 — 말만 붙인다.
describe('trendPaperLegend — 곡선이 품은 «연습으로 낸 돈»', () => {
  const day = (
    date: string,
    profit: number,
    paper: number | null = 0,
    n: number | null = 0,
  ): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0, paper_profit: paper, paper_exit_count: n,
  })

  it('연습 청산이 하루라도 있으면 곡선 옆에 사실 한 줄을 세운다', () => {
    const rows = [day('2026-09-16', 300_000, 200_000, 2), day('2026-09-17', 100_000, 0, 0)]
    expect(trendPaperLegend(rows)).toBe(TREND_PAPER_LEGEND_NOTE)
  })

  it('실계좌만 굴린 창에서는 줄이 안 선다 — 화면이 예전과 한 글자도 같다', () => {
    expect(trendPaperLegend([day('2026-09-16', 300_000, 0, 0)])).toBe('')
  })

  it('구버전 백엔드(못 가름)는 「포함」 이라고도 「없음」 이라고도 말하지 않는다', () => {
    expect(trendPaperLegend([day('2026-09-16', 300_000, null, null)])).toBe('')
  })

  it('★카드와 판정이 다르다 — 일부러다★ 못 가른 날이 섞여도 «확실한 하루» 가 있으면 선다', () => {
    // 카드(`windowPaperNote`)는 «그중 얼마» 라는 수를 말하므로 침묵하지만,
    // 곡선이 연습분을 품은 것은 확실하다 — 그 사실만 말한다.
    const rows = [day('2026-09-16', 300_000, 200_000, 2), day('2026-09-17', 100_000, null, null)]
    expect(windowPaperNote(rows)).toBe('')
    expect(trendPaperLegend(rows)).toBe(TREND_PAPER_LEGEND_NOTE)
  })

  it('못 불러온 상태에서 지어내지 않는다', () => {
    expect(trendPaperLegend(null)).toBe('')
    expect(trendPaperLegend(undefined)).toBe('')
    expect(trendPaperLegend([])).toBe('')
  })

  it('수를 말하지 않는다 — 금액·건수는 위 카드의 몫이다', () => {
    expect(TREND_PAPER_LEGEND_NOTE).not.toMatch(/[0-9]/)
    expect(TREND_PAPER_LEGEND_NOTE).not.toContain('건')
    expect(TREND_PAPER_LEGEND_NOTE).not.toContain('원')
  })

  it('차트가 그 한 줄을 범례에 그린다 — 판정을 제 손으로 다시 하지 않는다', () => {
    const chart = readFileSync(
      resolve(__dirname, '../components/trading/ProfitTrendChart.tsx'), 'utf-8',
    )
    expect(chart).toContain('trendPaperLegend(rows)')
    expect(chart).toContain('{paperLegend && (')
    expect(chart).toContain('{paperLegend}')
    // 범례 안에 선다 — 카드 밑이 아니다.
    const legend = chart.indexOf('실현손익 (원)')
    expect(legend).toBeGreaterThan(-1)
    expect(chart.indexOf('{paperLegend}')).toBeGreaterThan(legend)
  })
})

// ── 수익추이 «곡선» 이 품은 ⟪확정 전 청산⟫ (2026-10-08 · 조각 ᵈʳᵛ-ᵗʳⁿᵈᵘⁿᶜ) ───
//
// [수익현황] 탭의 숫자 칸 셋은 「이 수에 확인 중인 N건이 섞여 있다」 고 밝히는데,
// 바로 옆 탭의 곡선은 같은 `cumulative` 를 그려 놓고 한 글자도 말하지 않던 자리다.
// 곡선이 그리는 값은 한 점도 안 바뀐다 — 말만 붙인다.
describe('trendUnconfirmedLegend — 곡선이 품은 ⟪확정 전 청산⟫', () => {
  const day = (date: string, profit: number, unconf: number | null = 0): ProfitRecord => ({
    date, profit, profit_rate: 0, cumulative: 0, unconfirmed_exits: unconf,
  })

  it('확정 전 청산이 하루라도 있으면 곡선 옆에 사실 한 줄을 세운다', () => {
    const rows = [day('2026-10-07', 300_000, 2), day('2026-10-08', 100_000, 0)]
    expect(trendUnconfirmedLegend(rows)).toBe(TREND_UNCONFIRMED_LEGEND_NOTE)
  })

  it('확정뿐인 창에서는 줄이 안 선다 — 화면이 예전과 한 글자도 같다', () => {
    expect(trendUnconfirmedLegend([day('2026-10-08', 300_000, 0)])).toBe('')
  })

  it('구버전 백엔드(칸 없음)는 「포함」 이라고도 「없음」 이라고도 말하지 않는다', () => {
    expect(trendUnconfirmedLegend([day('2026-10-08', 300_000, null)])).toBe('')
    expect(trendUnconfirmedLegend([row('2026-10-08', 300_000)])).toBe('')
  })

  it('★카드와 판정이 다르다 — 일부러다★ 창 합계 문장이 없어도 «확실한 하루» 가 있으면 선다', () => {
    // 카드(`windowUnconfirmedNote`)는 서버가 지은 창 합계 문장만 그리므로 침묵하지만,
    // 곡선이 확정 전 청산을 품은 것은 확실하다 — 그 사실만 말한다.
    const rows = [day('2026-10-07', 300_000, 2), day('2026-10-08', 100_000, 0)]
    expect(windowUnconfirmedNote(rows)).toBe('')
    expect(trendUnconfirmedLegend(rows)).toBe(TREND_UNCONFIRMED_LEGEND_NOTE)
  })

  it('못 불러온 상태에서 지어내지 않는다', () => {
    expect(trendUnconfirmedLegend(null)).toBe('')
    expect(trendUnconfirmedLegend(undefined)).toBe('')
    expect(trendUnconfirmedLegend([])).toBe('')
  })

  it('수를 말하지 않는다 — 건수는 위 카드의 몫이다', () => {
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toMatch(/[0-9]/)
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toContain('건')
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toContain('원')
  })

  it('★숫자 칸의 규약을 깨지 않는다★ 서버가 짓는 그 문장의 글자가 한 조각도 없다', () => {
    // 숫자 칸들은 서버 문장(`unconfirmed_notice`)을 글자 그대로 그린다 — 이 상수는
    // ⟪선⟫ 을 가리키는 다른 말이라, 그 문장을 화면이 지은 것으로 오인될 수 없다.
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toContain('청산 체결 확인 중')
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toContain('바뀔 수 있습니다')
  })

  it('연습분 줄과 ⟪같은 꼴⟫ 이다 — 새 꼴을 만들지 않았다', () => {
    expect(TREND_UNCONFIRMED_LEGEND_NOTE.startsWith('이 선에는')).toBe(true)
    expect(TREND_UNCONFIRMED_LEGEND_NOTE.endsWith('청산이 포함되어 있습니다')).toBe(true)
    expect(TREND_PAPER_LEGEND_NOTE.startsWith('이 선에는')).toBe(true)
    expect(TREND_PAPER_LEGEND_NOTE.endsWith('청산이 포함되어 있습니다')).toBe(true)
    // 두 줄이 같은 창에 함께 설 수 있으므로 서로 달라야 한다.
    expect(TREND_UNCONFIRMED_LEGEND_NOTE).not.toBe(TREND_PAPER_LEGEND_NOTE)
  })

  it('차트가 그 한 줄을 범례에 그린다 — 판정을 제 손으로 다시 하지 않는다', () => {
    const chart = readFileSync(
      resolve(__dirname, '../components/trading/ProfitTrendChart.tsx'), 'utf-8',
    )
    expect(chart).toContain('trendUnconfirmedLegend(rows)')
    expect(chart).toContain('{unconfirmedLegend && (')
    expect(chart).toContain('{unconfirmedLegend}')
    // 범례 안에 선다 — 카드 밑이 아니다 · 연습분 줄 뒤다.
    const legend = chart.indexOf('실현손익 (원)')
    expect(legend).toBeGreaterThan(-1)
    expect(chart.indexOf('{unconfirmedLegend}')).toBeGreaterThan(legend)
    expect(chart.indexOf('{unconfirmedLegend}')).toBeGreaterThan(chart.indexOf('{paperLegend}'))
    // ★경고 색이다★ 숫자 칸의 ⚠ 줄과 같은 `text-warn` — 연습분 줄의 회색이 아니다.
    expect(chart).toContain('text-xxs text-warn">{unconfirmedLegend}')
  })
})

// ── 빈 상태를 «건수» 로 가른다 (BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ′ᵇ) ────────────────────────
//
// 종전 판정은 `rows.some(r => r.profit !== 0 || r.cumulative !== 0)` 금액 하나였다.
// 0 원 청산(본전 · `realized_pnl` NULL)이 있는 창에서 [수익추이] 탭이
// 「이 집계 구간에는 청산이 없습니다」라고 단정했고, 바로 옆 [수익현황] 탭은 같은
// 응답을 놓고 `paper_exit_count` 로 「… 모의투자 청산 2건 … 포함」 이라 적었다(§178).
describe('windowHasExits — 금액이 아니라 건수로 가른다', () => {
  it('받은 게 없으면 false — 없는 창을 두고 「있다」고 하지 않는다', () => {
    expect(windowHasExits(null)).toBe(false)
    expect(windowHasExits(undefined)).toBe(false)
    expect(windowHasExits([])).toBe(false)
  })

  it('★0원 청산이 있는 창은 «있다»★ — 이 회차가 닫은 자리', () => {
    expect(windowHasExits([
      { date: '2026-09-17', profit: 0, cumulative: 0, exit_count: 0 },
      { date: '2026-09-18', profit: 0, cumulative: 0, exit_count: 1 },
    ] as never)).toBe(true)
  })

  it('상쇄돼 합이 0 인 날도 «있다»', () => {
    expect(windowHasExits([
      { date: '2026-09-18', profit: 0, cumulative: 0, exit_count: 2 },
    ] as never)).toBe(true)
  })

  it('건수를 다 아는데 전부 0 이면 빈 상태다', () => {
    expect(windowHasExits([
      { date: '2026-09-17', profit: 0, cumulative: 0, exit_count: 0 },
      { date: '2026-09-18', profit: 0, cumulative: 0, exit_count: 0 },
    ] as never)).toBe(false)
  })

  it('`exit_count` 가 없어도 `paper_exit_count` 를 알면 «있다» — 옆 탭과 같은 판정', () => {
    // 바로 이 창에서 windowPaperNote 는 「… 모의투자 청산 2건 … 포함」 이라 적는다.
    const rows = [
      { date: '2026-09-18', profit: 0, cumulative: 0, paper_exit_count: 2, paper_profit: 0 },
    ] as never
    expect(windowHasExits(rows)).toBe(true)
    expect(windowPaperNote(rows)).toContain('2건')
  })

  it('★구버전 백엔드(건수 없음)는 종전 금액 판정 그대로★ — 화면이 한 글자도 안 바뀐다', () => {
    expect(windowHasExits([
      { date: '2026-09-18', profit: 50_000, cumulative: 50_000 },
    ] as never)).toBe(true)
    expect(windowHasExits([
      { date: '2026-09-18', profit: 0, cumulative: 120_000 },
    ] as never)).toBe(true)
    expect(windowHasExits([
      { date: '2026-09-18', profit: 0, cumulative: 0 },
    ] as never)).toBe(false)
  })

  it('`null`(못 갈랐다) 을 「0건」 으로 읽지 않는다 — 금액으로 되돌아간다', () => {
    expect(windowHasExits([
      { date: '2026-09-18', profit: 70_000, cumulative: 70_000, exit_count: null, paper_exit_count: null },
    ] as never)).toBe(true)
    expect(windowHasExits([
      { date: '2026-09-18', profit: 0, cumulative: 0, exit_count: null, paper_exit_count: null },
    ] as never)).toBe(false)
  })

  it('숫자가 아닌 값·빈 줄에 걸려 넘어지지 않는다', () => {
    expect(windowHasExits([
      null, undefined,
      { date: '2026-09-18', profit: NaN, cumulative: NaN, exit_count: NaN },
    ] as never)).toBe(false)
  })

  it('화면이 이 한 벌을 쓴다 — 차트가 제 손으로 다시 세지 않는다', () => {
    const chart = readFileSync(
      resolve(__dirname, '../components/trading/ProfitTrendChart.tsx'), 'utf-8',
    )
    expect(chart).toContain('windowHasExits(rows)')
    // 종전 금액 판정이 차트 안에 남아 있으면 두 판정이 갈린다.
    expect(chart).not.toContain('rows.some((r) => r.profit !== 0')
  })
})

/* ── 못 불러온 회에 «원인을 고르지» 않는다 (2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ²′) ───────
   옛 한 벌은 무슨 일이 있었는지 모르는 자리에서 「네트워크·로그인 상태를 확인해
   주세요」라고 단정했다 — 세션이 만료된 날에도 고객은 공유기를 껐다 켰다. */
describe('realizedUnloadedNote', () => {
  it('아는 회에는 사유를 **그대로** 싣는다', () => {
    const reason = '세션이 만료되었습니다. 다시 로그인해주세요.'
    expect(realizedUnloadedNote(reason)).toBe(`${REALIZED_UNLOADED_HEAD} ${reason}`)
    expect(realizedUnloadedNote(reason)).toContain(reason)
  })

  it('모르는 회에만 한 벌이 뜨고, 그 한 벌도 원인을 고르지 않는다', () => {
    expect(realizedUnloadedNote(null)).toBe(REALIZED_UNLOADED_NOTE)
    expect(realizedUnloadedNote(undefined)).toBe(REALIZED_UNLOADED_NOTE)
    expect(realizedUnloadedNote('   ')).toBe(REALIZED_UNLOADED_NOTE)
    expect(REALIZED_UNLOADED_NOTE).not.toContain('네트워크')
    expect(REALIZED_UNLOADED_NOTE).not.toContain('로그인')
  })

  it('두 화면이 이 한 벌을 쓴다 — 제 손으로 원인을 적지 않는다', () => {
    for (const f of ['../components/trading/ProfitTrendChart.tsx',
                     '../components/trading/PortfolioPanel.tsx']) {
      const src = readFileSync(resolve(__dirname, f), 'utf-8')
      expect(src).toContain('realizedUnloadedNote(')
      // 화면 문장(주석이 아니라 **JSX 문자열**)에 옛 단정이 남아 있으면 안 된다.
      expect(src).not.toContain('네트워크·로그인 상태를 확인해 주세요. 추정치로')
    }
  })
})

// ── 창 합계·이번달이 ⟪확정된 수인가⟫ (조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ · 2026-10-08) ──────────
// ★문장은 서버가 짓는다★ 아래 시험들이 넘기는 문장은 백엔드
// (`profit_aggregator` → `portfolio_pnl_text.today_pnl_unconfirmed_note`)가 지은
// 그 글자다 — 화면은 글머리 `⚠ ` 만 붙인다.
describe('windowUnconfirmedNote — 창 합계에 섞인 확정 전 청산', () => {
  const W = '청산 체결 확인 중인 3건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.'

  it('서버가 지은 문장을 글머리만 붙여 그대로 적는다', () => {
    const rows = [
      { date: '2026-10-07', window_unconfirmed_notice: W },
      { date: '2026-10-08', window_unconfirmed_notice: W },
    ]
    expect(windowUnconfirmedNote(rows)).toBe(`⚠ ${W}`)
  })

  it('★창의 어느 레코드에서 읽어도 같다★ 서버가 모든 줄에 같은 값을 싣는다', () => {
    expect(windowUnconfirmedNote([
      { date: '2026-10-07' },
      { date: '2026-10-08', window_unconfirmed_notice: W },
    ])).toBe(`⚠ ${W}`)
  })

  it('0건이면 아무 말도 하지 않는다 — 확정뿐인 고객의 화면은 종전과 같다', () => {
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: '' }])).toBe('')
  })

  it('구버전 백엔드(칸 없음)는 0픽셀이다 — 「확정됐습니다」 로 바꿔 적지 않는다', () => {
    expect(windowUnconfirmedNote([{ date: '2026-10-08' }])).toBe('')
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: null }])).toBe('')
  })

  it('꼴을 모르는 값·공백뿐인 문장으로 「확인 중이다」 를 단정하지 않는다', () => {
    const odd = [{ date: '2026-10-08', window_unconfirmed_notice: 3 as unknown as string }]
    expect(windowUnconfirmedNote(odd)).toBe('')
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: '   ' }])).toBe('')
  })

  it('배열을 못 받았거나 창이 비면 빈 문자열이다', () => {
    expect(windowUnconfirmedNote(null)).toBe('')
    expect(windowUnconfirmedNote(undefined)).toBe('')
    expect(windowUnconfirmedNote([])).toBe('')
  })
})

describe('monthUnconfirmedNote — 이번달 합계에 섞인 확정 전 청산', () => {
  const T = '2026-10-08'
  const M = '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.'

  it('서버가 지은 이번달 문장을 그대로 적는다', () => {
    const rows = [
      { date: '2026-10-01', profit: 0, month_unconfirmed_notice: M },
      { date: T, profit: 0, month_unconfirmed_notice: M },
    ]
    expect(monthUnconfirmedNote(rows, T)).toBe(`⚠ ${M}`)
  })

  it('★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙는다★ (1일을 못 덮은 창)', () => {
    const rows = [
      { date: '2026-10-05', profit: 0, month_unconfirmed_notice: M },
      { date: T, profit: 0, month_unconfirmed_notice: M },
    ]
    expect(monthToDateRealized(rows, T).amount).toBeNull()
    expect(monthUnconfirmedNote(rows, T)).toBe('')
  })

  it('0건·구버전 백엔드는 0픽셀이다', () => {
    const rows = [
      { date: '2026-10-01', profit: 0, month_unconfirmed_notice: '' },
      { date: T, profit: 0 },
    ]
    expect(monthUnconfirmedNote(rows, T)).toBe('')
  })
})

describe('★화면이 창 합계 문장도 짓지 않는다★', () => {
  it('⟪주석을 걷어낸⟫ 코드에 창·이번달 문구가 0건이다', () => {
    const code = readFileSync(resolve(__dirname, 'realizedProfitSummary.ts'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(code).not.toContain('포함된 수')
    expect(code).toContain('export function windowUnconfirmedNote')
    expect(code).toContain('export function monthUnconfirmedNote')
  })
})

// ── 창 합계 ⟪확정 전 청산⟫ 고지도 PC 두 탭에 다 선다 (조각 ᵈʳᵛ-ᵗʳⁿʷⁿᵘⁿᶜ · 2026-10-08) ──
// ★근거★ 바로 위 연습분 블록이 센 그대로 「수익현황」 탭의 「최근 N일 실현손익」 과
// 「수익추이」 탭의 「집계 구간 실현손익」 은 **같은 응답을 같은 창 길이로 받아 같은
// 헬퍼로 더한 한 숫자**다. 확정 전 청산 고지(`ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ`)는 앞 탭에만 붙어서,
// 같은 수를 놓고 한 탭은 ⚠ 를 세우고 다른 탭은 아무 말도 안 했다 — 그 탭의 ★곡선
// 범례★(`trendUnconfirmedLegend`)조차 같은 사실을 적는데 그 선의 끝점과 같은 수를
// 적는 카드만 0글자였다(§178).
describe('창 합계 확정 전 청산 고지는 PC 두 탭에 다 선다', () => {
  const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf-8')
  const chart = read('../components/trading/ProfitTrendChart.tsx')
  const panel = read('../components/trading/PortfolioPanel.tsx')

  it('수익추이 차트가 창 합계 카드에서 그 한 줄을 그린다', () => {
    expect(chart).toContain('{realized.windowUnconfirmedNote && (')
    expect(chart).toContain('{realized.windowUnconfirmedNote}')
  })

  it('수익현황 패널도 같은 한 줄을 그린다 — 두 탭이 같은 값을 쓴다', () => {
    expect(panel).toContain('{realized.windowUnconfirmedNote && (')
    expect(panel).toContain('{realized.windowUnconfirmedNote}')
  })

  it('★빈 문자열이면 줄 자체가 안 그려진다★ 두 탭 다 `&&` 로 가려 둔다', () => {
    for (const src of [chart, panel]) {
      expect(src).toContain('{realized.windowUnconfirmedNote && (')
    }
  })

  it('★경고 색은 두 탭이 같다★ 연습분 줄(사실 고지)과 달리 `text-warn` 이다', () => {
    for (const src of [chart, panel]) {
      const at = src.indexOf('{realized.windowUnconfirmedNote && (')
      expect(at).toBeGreaterThan(-1)
      // 그 바로 다음 줄의 className 에 `text-warn` 이 있어야 한다.
      expect(src.slice(at, at + 220)).toContain('text-warn')
    }
  })

  it('★화면이 문장을 짓지 않는다★ 주석을 걷어낸 두 소스에 그 문구가 0건이다', () => {
    for (const src of [chart, panel]) {
      const code = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
      expect(code).not.toContain('포함된 수')
      expect(code).not.toContain('체결 확인 중')
      // 걷어내기가 공짜로 통과하지 않는 것도 잠근다 — 실제 JSX 가 남아 있어야 한다.
      expect(code).toContain('{realized.windowUnconfirmedNote}')
    }
  })

  it('판정을 화면이 다시 하지 않는다 — 두 탭 다 `realized.` 에서 읽는다', () => {
    for (const src of [chart, panel]) {
      expect(src).not.toContain('windowUnconfirmedNote(rows')
    }
  })
})
