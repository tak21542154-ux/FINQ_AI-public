import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AVG_LOSS_LABEL,
  AVG_WIN_LABEL,
  NO_LOSS_SUB,
  NO_WIN_SUB,
  paperAvgTradeRows,
} from './paperAvgTradeRows'

describe('paperAvgTradeRows — 평균 이익·평균 손실', () => {
  it('둘 다 있으면 두 줄을 이익 → 손실 순서로 낸다', () => {
    const rows = paperAvgTradeRows({ wins: 7, losses: 3, avg_win: 120_500, avg_loss: -48_200 })
    expect(rows).toEqual([
      { label: AVG_WIN_LABEL, amount: 120_500, sub: '7건 평균' },
      { label: AVG_LOSS_LABEL, amount: -48_200, sub: '3건 평균' },
    ])
  })

  it('★부호를 만지지 않는다★ avg_loss 는 음수로 와서 음수로 나간다', () => {
    const rows = paperAvgTradeRows({ wins: 1, losses: 1, avg_win: 10, avg_loss: -10 })
    expect(rows![1].amount).toBe(-10)
  })

  it('★이긴 거래 0건은 «0원» 이 아니다★ 금액 대신 「이익 청산 없음」', () => {
    // 백엔드는 n_wins 가 0 이면 avg_win 을 0.0 으로 준다(paper_account.py:1589).
    const rows = paperAvgTradeRows({ wins: 0, losses: 4, avg_win: 0, avg_loss: -9_000 })
    expect(rows).toEqual([
      { label: AVG_WIN_LABEL, amount: null, sub: NO_WIN_SUB },
      { label: AVG_LOSS_LABEL, amount: -9_000, sub: '4건 평균' },
    ])
  })

  it('★진 거래 0건도 같다★ 금액 대신 「손실 청산 없음」', () => {
    const rows = paperAvgTradeRows({ wins: 2, losses: 0, avg_win: 5_000, avg_loss: 0 })
    expect(rows).toEqual([
      { label: AVG_WIN_LABEL, amount: 5_000, sub: '2건 평균' },
      { label: AVG_LOSS_LABEL, amount: null, sub: NO_LOSS_SUB },
    ])
  })

  it('둘 다 0건이면 두 줄 모두 「없음」 이다 — 0원이라고 적지 않는다', () => {
    const rows = paperAvgTradeRows({ wins: 0, losses: 0, avg_win: 0, avg_loss: 0 })
    expect(rows!.every((r) => r.amount === null)).toBe(true)
  })

  it('★구버전 서버는 침묵한다★ 칸이 없으면 null', () => {
    expect(paperAvgTradeRows({})).toBeNull()
    expect(paperAvgTradeRows({ wins: undefined, losses: undefined })).toBeNull()
    expect(paperAvgTradeRows(null)).toBeNull()
    expect(paperAvgTradeRows(undefined)).toBeNull()
  })

  it('건수만 오고 평균이 없으면 그 줄을 지어내지 않는다', () => {
    const rows = paperAvgTradeRows({ wins: 5, losses: 2, avg_loss: -100 })
    expect(rows).toEqual([{ label: AVG_LOSS_LABEL, amount: -100, sub: '2건 평균' }])
  })

  it('★수가 아닌 것은 수가 아니다★ 문자열·NaN·무한대·boolean·객체', () => {
    expect(paperAvgTradeRows({ wins: 3, avg_win: '12000' as unknown as number })).toBeNull()
    expect(paperAvgTradeRows({ wins: 3, avg_win: NaN })).toBeNull()
    expect(paperAvgTradeRows({ wins: 3, avg_win: Infinity })).toBeNull()
    expect(paperAvgTradeRows({ wins: true as unknown as number, avg_win: 1 })).toBeNull()
    expect(paperAvgTradeRows({ wins: {} as unknown as number, avg_win: 1 })).toBeNull()
    expect(paperAvgTradeRows({ wins: '0' as unknown as number, avg_win: 0 })).toBeNull()
  })

  it('건수가 음수·소수면 셈이 아니다 — 말하지 않는다', () => {
    expect(paperAvgTradeRows({ wins: -1, avg_win: 100 })).toBeNull()
    expect(paperAvgTradeRows({ wins: 2.5, avg_win: 100 })).toBeNull()
  })

  it('건수가 크면 자릿점을 찍는다 — 옆 「거래내역 N건」 과 같은 꼴이다', () => {
    const rows = paperAvgTradeRows({ wins: 1234, losses: 1, avg_win: 10, avg_loss: -10 })
    expect(rows![0].sub).toBe(`${(1234).toLocaleString()}건 평균`)
  })

  it('★소수 금액을 반올림하지 않는다★ 표기는 화면의 paperMoney 가 정한다', () => {
    // 달러 자산군은 $0.42 도 뜻이 있다 — 판정이 미리 깎으면 그 사실이 사라진다.
    const rows = paperAvgTradeRows({ wins: 1, losses: 1, avg_win: 0.42, avg_loss: -0.17 })
    expect(rows![0].amount).toBe(0.42)
    expect(rows![1].amount).toBe(-0.17)
  })
})

describe('새 어휘를 0글자 지었다 — 폰 소스와 글자까지 같은가', () => {
  // 두 기기가 같은 사실을 두 말로 하면 고객이 둘 중 하나를 의심한다.
  const phone = readFileSync(
    resolve(__dirname, '../../../alpha-mobile/app/paper-performance.tsx'),
    'utf-8',
  )

  it('라벨 둘이 폰 화면 글자 그대로다', () => {
    expect(phone).toContain(`label="${AVG_WIN_LABEL}"`)
    expect(phone).toContain(`label="${AVG_LOSS_LABEL}"`)
  })

  it('「청산 없음」 곁말 둘도 폰 글자 그대로다', () => {
    expect(phone).toContain(`'${NO_WIN_SUB}'`)
    expect(phone).toContain(`'${NO_LOSS_SUB}'`)
  })

  it('「N건 평균」 꼴도 폰 글자 그대로다', () => {
    expect(phone).toContain('건 평균`')
  })
})
