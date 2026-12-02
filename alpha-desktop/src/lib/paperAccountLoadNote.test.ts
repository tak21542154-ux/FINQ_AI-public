// 모의투자 패널의 세 조회가 **따로 실패하는** 회 — 전제와 결과를 같이 못 박는다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PAPER_PORTFOLIO_FAIL_TAIL,
  PAPER_RELOAD_ACTION_LABEL,
  PAPER_SECTION_SUBJECT,
  paperAccountFailLines,
  paperSectionFailText,
} from './paperAccountLoadNote'

const ok = (v: unknown): PromiseSettledResult<unknown> => ({ status: 'fulfilled', value: v })
const no = (reason: unknown): PromiseSettledResult<unknown> => ({ status: 'rejected', reason })

const PANEL = readFileSync(
  join(__dirname, '..', 'components', 'trading', 'PaperTradingPanel.tsx'),
  'utf-8',
)

describe('못 불러온 칸만 제 이름으로 말한다', () => {
  it('다 받은 회는 한 줄도 안 낸다', () => {
    expect(paperAccountFailLines([
      { section: 'portfolio', result: ok({}) },
      { section: 'performance', result: ok({}) },
      { section: 'trades', result: ok({}) },
    ])).toEqual([])
  })

  it('★하나만 죽은 회에도 그 한 줄이 나온다★ — 이 한 벌을 만든 이유다', () => {
    const lines = paperAccountFailLines([
      { section: 'portfolio', result: ok({}) },
      { section: 'performance', result: no(new Error('timeout')) },
      { section: 'trades', result: ok({}) },
    ])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('모의투자 성과를 불러오지 못했습니다')
    expect(lines[0]).toContain('timeout')
  })

  it('성과만 죽은 회에 「계좌를 불러오지 못했습니다」 라고 하지 않는다(§178)', () => {
    const lines = paperAccountFailLines([
      { section: 'portfolio', result: ok({}) },
      { section: 'performance', result: no(new Error('boom')) },
      { section: 'trades', result: ok({}) },
    ])
    expect(lines.join('\n')).not.toContain('계좌를 불러오지 못했습니다')
  })

  it('여럿이 죽으면 준 차례대로 한 줄씩', () => {
    expect(paperAccountFailLines([
      { section: 'portfolio', result: no(new Error('a')) },
      { section: 'performance', result: ok({}) },
      { section: 'trades', result: no(new Error('b')) },
    ])).toEqual([
      `계좌를 불러오지 못했습니다 — a ${PAPER_PORTFOLIO_FAIL_TAIL}`,
      '체결 내역을 불러오지 못했습니다 — b',
    ])
  })

  it('사유를 못 받은 회에는 지어내지 않고 종전 대체어를 쓴다', () => {
    expect(paperSectionFailText('trades', {})).toBe('체결 내역을 불러오지 못했습니다 — 알 수 없는 오류')
  })
})

/*
  ★잔고를 못 받은 회 — 이 패널은 주문을 넣는 자리다★
  `portfolio` 가 `null` 이면 예수금 블록이 사라지는데 주문 버튼은 그대로 눌린다.
  폰의 같은 화면은 그 회에 「주문을 넣지 말라」고 말하는데 PC 에만 그 말이 없었다.
*/
describe('잔고가 빠진 회에는 주문을 넣지 말라고 말한다', () => {
  it('잔고 줄에 그 한 마디가 붙는다', () => {
    expect(paperSectionFailText('portfolio', new Error('timeout')))
      .toBe(`계좌를 불러오지 못했습니다 — timeout ${PAPER_PORTFOLIO_FAIL_TAIL}`)
  })

  it('★성과·체결에는 안 붙는다★ — 주문에 쓰는 수가 아니다(§178)', () => {
    expect(paperSectionFailText('performance', new Error('x'))).not.toContain(PAPER_PORTFOLIO_FAIL_TAIL)
    expect(paperSectionFailText('trades', new Error('x'))).not.toContain(PAPER_PORTFOLIO_FAIL_TAIL)
  })

  it('폰과 한 글자도 다르지 않다 — 새 어휘 0줄', () => {
    const phone = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-mobile', 'src', 'lib', 'paperAccountLoadState.ts'),
      'utf-8',
    )
    expect(phone).toContain(PAPER_PORTFOLIO_FAIL_TAIL)
  })

  it('전제 — 잔고 블록은 `portfolio` 게이트 안이고 주문 버튼은 그것을 안 본다', () => {
    expect(PANEL).toContain('{portfolio && (')
    expect(PANEL).toContain('disabled={submitting || !code}')
  })
})

describe('전제 — 주어는 화면이 이미 그리는 글자다(새 어휘 0줄)', () => {
  it('「체결 내역」 은 이 패널이 실제로 그리는 머리글이다', () => {
    expect(PANEL).toContain('>체결 내역<')
    expect(PAPER_SECTION_SUBJECT.trades).toBe('체결 내역을')
  })

  it('「모의투자 성과」 는 자산곡선이 이미 쓰는 말이다', () => {
    const chart = readFileSync(
      join(__dirname, '..', 'components', 'trading', 'PaperEquityChart.tsx'),
      'utf-8',
    )
    expect(chart).toContain('모의투자 성과를 불러오지 못했습니다')
    expect(PAPER_SECTION_SUBJECT.performance).toBe('모의투자 성과를')
  })
})

describe('화면이 이 한 벌을 쓴다', () => {
  it('셋을 Promise.allSettled 로 따로 받는다 — 통째로 죽지 않는다', () => {
    expect(PANEL).toContain('Promise.allSettled([')
    expect(PANEL).not.toContain('await Promise.all([\n        fetchPaperPortfolio')
  })

  it('성공한 칸은 그대로 그리고, 죽은 칸만 null 로 둔다', () => {
    expect(PANEL).toContain("setPortfolio(p.status === 'fulfilled' ? p.value : null)")
    expect(PANEL).toContain("setPerf(pf.status === 'fulfilled' ? pf.value : null)")
  })

  it('★지난 회의 체결 줄을 남기지 않는다★ — 종전 catch 는 setTrades 를 안 건드렸다', () => {
    expect(PANEL).toContain("setTrades(t.status === 'fulfilled' ? t.value.trades : [])")
  })

  it('사유 줄과 다시 시도가 같은 자리에 선다', () => {
    expect(PANEL).toContain('paperAccountFailLines([')
    expect(PANEL).toContain('loadFails.length > 0')
    expect(PANEL).toContain('PAPER_RELOAD_ACTION_LABEL')
    expect(PANEL).toContain('void reload()')
  })

  it('다시 시도 글자는 새로 짓지 않았다', () => {
    expect(PAPER_RELOAD_ACTION_LABEL).toBe('다시 시도')
  })
})
