import { describe, it, expect } from 'vitest'
import {
  unvaluedQty,
  isAllUnvalued,
  unvaluedMark,
  unvaluedNote,
  unvaluedOnlyRows,
  unvaluedOnlyRowsByCurrency,
  unvaluedSymbolCount,
  showCoinTable,
  coinDonutFallbackNote,
  emptyDonutHeadline,
} from './coinUnvalued'

const h = (balance: number, eval_krw: number) => ({ balance, eval_krw })

describe('unvaluedQty — 평가금액에 못 들어간 수량', () => {
  it('전부 평가된 흔한 행은 0 (화면 변화 없음)', () => {
    expect(unvaluedQty([h(0.5, 40_000_000), h(0.25, 20_000_000)])).toBe(0)
  })

  it('평가 0 인 건의 수량만 더한다', () => {
    // 업비트 BTC 는 평가되고, 빗썸의 에어드랍 토큰 수량은 평가 0
    expect(unvaluedQty([h(0.5, 40_000_000), h(1200, 0)])).toBe(1200)
  })

  it('평가 0 이 여럿이면 합산한다', () => {
    expect(unvaluedQty([h(1200, 0), h(800, 0)])).toBe(2000)
  })

  it('보유 수량이 0 이하인 건은 세지 않는다', () => {
    expect(unvaluedQty([h(0, 0), h(-1, 0)])).toBe(0)
  })

  it('빈 배열은 0', () => {
    expect(unvaluedQty([])).toBe(0)
  })
})

describe('isAllUnvalued — 표에서 통째로 사라지던 행인가', () => {
  it('전부 평가 0 이면 true', () => {
    expect(isAllUnvalued([h(1200, 0), h(800, 0)])).toBe(true)
  })

  it('하나라도 평가됐으면 false (도넛 슬라이스가 생긴다)', () => {
    expect(isAllUnvalued([h(0.5, 40_000_000), h(1200, 0)])).toBe(false)
  })

  it('보유가 하나도 없으면 false — 없는 행을 만들지 않는다', () => {
    expect(isAllUnvalued([])).toBe(false)
    expect(isAllUnvalued([h(0, 0)])).toBe(false)
  })
})

describe('unvaluedMark / unvaluedNote — 없는 각주를 만들지 않는다', () => {
  it('평가 못한 수량이 없으면 표식도 각주도 없다', () => {
    expect(unvaluedMark([h(0.5, 40_000_000)])).toBeNull()
    expect(unvaluedNote(false)).toBeNull()
  })

  it('있으면 ‡ 와 사유가 선다', () => {
    expect(unvaluedMark([h(0.5, 40_000_000), h(1200, 0)])).toBe('‡')
    expect(unvaluedNote(true)).toContain('평가하지 못한 수량')
  })

  it('표식 글자는 ㋔⁵ 의 * · ㋔⁸ 의 † 와 겹치지 않는다', () => {
    const mark = unvaluedMark([h(1200, 0)])
    expect(mark).not.toBe('*')
    expect(mark).not.toBe('†')
  })
})


const hc = (currency: string, balance: number, eval_krw: number) => ({ currency, balance, eval_krw })

describe('unvaluedOnlyRows — 도넛에 안 잡힌 심볼을 수량만이라도 그린다', () => {
  it('도넛에 그려지는 심볼은 다시 내지 않는다 (행이 겹치지 않는다)', () => {
    const rows = unvaluedOnlyRows([hc('BTC', 0.5, 40_000_000), hc('BTC', 0.1, 0)], new Set(['BTC']))
    expect(rows).toEqual([])
  })

  it('전부 평가 0 인 심볼만 골라 수량을 합산한다', () => {
    const rows = unvaluedOnlyRows(
      [hc('AIRD', 1200, 0), hc('AIRD', 800, 0), hc('MIX', 3, 0), hc('MIX', 1, 5000)],
      new Set(['BTC']),
    )
    expect(rows).toEqual([{ currency: 'AIRD', qty: 2000 }])
  })

  it('심볼 오름차순으로 낸다', () => {
    const rows = unvaluedOnlyRows([hc('ZZZ', 1, 0), hc('AAA', 2, 0)], new Set())
    expect(rows.map((r) => r.currency)).toEqual(['AAA', 'ZZZ'])
  })

  it('보유가 전부 평가 0 이면 도넛이 비어도 행이 전부 선다 (조각 ㋔¹⁰ 의 갈래)', () => {
    const rows = unvaluedOnlyRows([hc('AIRD', 1200, 0), hc('DEAD', 7, 0)], new Set())
    expect(rows).toEqual([
      { currency: 'AIRD', qty: 1200 },
      { currency: 'DEAD', qty: 7 },
    ])
  })
})

describe('showCoinTable — 표 게이트는 도넛 게이트와 갈라져 있다', () => {
  it('평가된 코인이 하나도 없어도 되살린 행이 있으면 표를 켠다', () => {
    // 종전에는 도넛 슬라이스 0 → 표 블록 전체가 안 그려져 가진 코인이 사라졌다.
    expect(showCoinTable(0, 2)).toBe(true)
  })

  it('평가된 코인이 있으면 종전대로 켠다', () => {
    expect(showCoinTable(3, 0)).toBe(true)
    expect(showCoinTable(3, 1)).toBe(true)
  })

  it('그릴 행이 하나도 없으면 켜지 않는다 — 빈 표를 만들지 않는다', () => {
    expect(showCoinTable(0, 0)).toBe(false)
  })
})

describe('coinDonutFallbackNote — 도넛이 코인별이 아닌 이유를 말한다 (조각 ㋔¹¹)', () => {
  it('평가 못한 코인이 있으면 종수와 함께 표를 가리킨다', () => {
    const note = coinDonutFallbackNote(2)
    expect(note).toContain('2종')
    expect(note).toContain('보유 코인 상세')
  })

  it("표 아래 `‡` 각주의 사유 문장을 다시 말하지 않는다", () => {
    // 겹치면 도넋 쪽은 가리키기만 한다 — 조각 ㋔¹¹ 이 못박은 것이다.
    const note = coinDonutFallbackNote(1) as string
    expect(note).not.toContain('시세와 매수가')
    expect(unvaluedNote(true)).toContain('시세와 매수가')
  })

  it('평가 못한 코인이 없으면 각주를 만들지 않는다 — 화면 변화 0', () => {
    expect(coinDonutFallbackNote(0)).toBeNull()
    expect(coinDonutFallbackNote(-1)).toBeNull()
  })
})

describe('emptyDonutHeadline — 코인을 가진 고객에게 없다고 말하지 않는다', () => {
  it("되살린 행이 있으면 '보유 자산이 없습니다' 를 쓰지 않는다", () => {
    // 아래 표가 바로 그 수량을 찍고 있다 — 두 곳이 모순되면 §178 위반이다.
    expect(emptyDonutHeadline(1)).toBe('코인별 비중을 낼 수 없습니다.')
  })

  it('진짜로 보유가 없으면 종전 문구 그대로다', () => {
    expect(emptyDonutHeadline(0)).toBe('보유 자산이 없습니다.')
  })
})

describe('unvaluedOnlyRowsByCurrency — 평가 0 뿐인 심볼을 통화별로 고른다 (조각 ㋿¹¹²)', () => {
  it('★회귀★ 원화에서 평가된 심볼의 달러 계좌 평가 0 수량이 사라지지 않는다', () => {
    // 업비트(원)에서 BTC 가 평가되고, 바이낸스(USDT)의 BTC 는 시세·매수가를 둘 다 못 가져와 평가 0.
    // 통화를 안 보는 합집합(`new Set(['BTC'])`)을 한 번 넘기면 이 수량이 어느 행에도 안 잡힌다.
    const byCurrency = { KRW: [hc('BTC', 0.5, 40_000_000)], USD: [hc('BTC', 0.1, 0)] }
    expect(unvaluedOnlyRows([...byCurrency.KRW, ...byCurrency.USD], new Set(['BTC']))).toEqual([])
    expect(
      unvaluedOnlyRowsByCurrency(byCurrency, { KRW: new Set(['BTC']), USD: new Set() }),
    ).toEqual([{ settle: 'USD', rows: [{ currency: 'BTC', qty: 0.1 }] }])
  })

  it('행이 없는 통화는 묶음 자체를 내지 않는다 (없는 머리 행을 만들지 않는다)', () => {
    expect(
      unvaluedOnlyRowsByCurrency(
        { KRW: [hc('BTC', 0.5, 40_000_000)], USD: [hc('ETH', 2, 6_000)] },
        { KRW: new Set(['BTC']), USD: new Set(['ETH']) },
      ),
    ).toEqual([])
  })

  it('통화가 하나인 고객은 종전(`unvaluedOnlyRows` 한 번)과 같은 배열이다', () => {
    const krw = [hc('AIRD', 1200, 0), hc('DEAD', 7, 0), hc('BTC', 0.5, 40_000_000)]
    const drawn = new Set(['BTC'])
    expect(unvaluedOnlyRowsByCurrency({ KRW: krw, USD: [] }, { KRW: drawn, USD: new Set() })).toEqual([
      { settle: 'KRW', rows: unvaluedOnlyRows(krw, drawn) },
    ])
  })

  it('통화 순서는 원화 먼저다 (도넛·「총 평가금액」 타일과 같다)', () => {
    expect(
      unvaluedOnlyRowsByCurrency(
        { KRW: [hc('AIRD', 1200, 0)], USD: [hc('ZZZ', 5, 0)] },
        { KRW: new Set(), USD: new Set() },
      ).map((g) => g.settle),
    ).toEqual(['KRW', 'USD'])
  })
})

describe('unvaluedSymbolCount — 각주가 말하는 「N종」은 행 수가 아니다 (조각 ㋿¹¹²)', () => {
  it('같은 토큰을 두 통화 계좌에 들면 행은 둘이어도 1종이다', () => {
    const groups = unvaluedOnlyRowsByCurrency(
      { KRW: [hc('AIRD', 1200, 0)], USD: [hc('AIRD', 300, 0)] },
      { KRW: new Set(), USD: new Set() },
    )
    expect(groups.reduce((a, g) => a + g.rows.length, 0)).toBe(2)
    expect(unvaluedSymbolCount(groups)).toBe(1)
    expect(coinDonutFallbackNote(unvaluedSymbolCount(groups))).toContain('코인 1종')
  })

  it('행이 하나도 없으면 0 — 각주가 서지 않는다', () => {
    expect(unvaluedSymbolCount([])).toBe(0)
    expect(coinDonutFallbackNote(0)).toBeNull()
  })
})
