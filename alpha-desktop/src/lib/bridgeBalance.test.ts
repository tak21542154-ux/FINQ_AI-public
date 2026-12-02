import { describe, it, expect } from 'vitest'
import { parseBridgeBalance, parseBridgeAccounts, accountProfit, normalizeAccountNo, pickBridgeAccount } from './bridgeBalance'

// 브리지가 실제로 내보내는 모양(`bridge_server.py:343`) — snake_case + `holdings`.
const REAL_BRIDGE_PAYLOAD = {
  ok: true,
  account_no: '1234567890',
  deposit: 5_000_000,
  total_buy: 10_100_000,
  total_eval: 9_150_000,
  total_profit: -950_000,
  total_profit_rate: -9.41,
  holdings: [
    { shcode: '005930', hname: '삼성전자', qty: 2, avg_price: 50_000, current_price: 75_000, profit: 50_000, profit_rate: 50.0, eval_amount: 150_000 },
    { shcode: '000660', hname: 'SK하이닉스', qty: 100, avg_price: 100_000, current_price: 90_000, profit: -1_000_000, profit_rate: -10.0, eval_amount: 9_000_000 },
  ],
}

describe('parseBridgeBalance', () => {
  it('브리지의 holdings(snake_case) 를 보유목록으로 읽는다 — 이게 안 돼서 잔고가 영영 안 들어왔다', () => {
    const r = parseBridgeBalance(REAL_BRIDGE_PAYLOAD)
    expect(r.positions).not.toBeNull()
    expect(r.positions).toHaveLength(2)
    expect(r.positions![0]).toEqual({
      code: '005930', name: '삼성전자', quantity: 2, avgPrice: 50_000,
      currentPrice: 75_000, profit: 50_000, profitRate: 50.0, evalAmount: 150_000,
    })
  })

  it('camelCase `positions` 로 주는 브리지도 그대로 읽는다 — 고객 PC 의 exe 는 버전이 섞인다', () => {
    const r = parseBridgeBalance({
      ok: true,
      positions: [{ code: '005930', name: '삼성전자', quantity: 2, avgPrice: 50_000, currentPrice: 75_000, profitLoss: 50_000, profitRate: 50.0, evalAmount: 150_000 }],
    })
    expect(r.positions).toHaveLength(1)
    expect(r.positions![0].profit).toBe(50_000)
  })

  it('보유목록 키가 아예 없으면 null 이다 — 빈 배열로 덮으면 "못 읽음"이 "보유 없음"으로 둔갑한다', () => {
    expect(parseBridgeBalance({ ok: true, deposit: 100 }).positions).toBeNull()
    expect(parseBridgeBalance(null).positions).toBeNull()
  })

  it('읽었는데 보유가 없으면 빈 배열이다', () => {
    expect(parseBridgeBalance({ ok: true, holdings: [] }).positions).toEqual([])
  })

  it('평가금액이 없으면 수량×현재가로 둔다 — 지어낸 값이 아니라 같은 정의의 계산이다', () => {
    const r = parseBridgeBalance({ holdings: [{ shcode: '005930', qty: 3, current_price: 70_000 }] })
    expect(r.positions![0].evalAmount).toBe(210_000)
    expect(r.positions![0].name).toBe('005930') // 종목명이 없으면 코드로 대신한다
  })

  it('종목코드 없는 줄은 버린다', () => {
    const r = parseBridgeBalance({ holdings: [{ hname: '이름만', qty: 1 }, { shcode: '005930', qty: 1 }] })
    expect(r.positions).toHaveLength(1)
  })

  it('합계가 하나도 없으면 totals 는 null 이다', () => {
    expect(parseBridgeBalance({ holdings: [] }).totals).toBeNull()
    expect(parseBridgeBalance(REAL_BRIDGE_PAYLOAD).totals).toEqual({
      totalBuy: 10_100_000, totalEval: 9_150_000, totalProfit: -950_000, totalProfitRate: -9.41,
    })
  })
})

describe('accountProfit', () => {
  it('증권사가 준 총수익률을 그대로 쓴다 — 우리가 다시 더하면 수수료·세금이 빠진다', () => {
    const { positions, totals } = parseBridgeBalance(REAL_BRIDGE_PAYLOAD)
    const r = accountProfit({ totals, positions: positions! })
    expect(r.source).toBe('broker')
    expect(r.rate).toBe(-9.41)
    expect(r.profit).toBe(-950_000)
  })

  it('★단순평균이 아니다★ +50%(10만) 와 −10%(1,000만) 은 +20% 가 아니라 마이너스다', () => {
    const { positions } = parseBridgeBalance(REAL_BRIDGE_PAYLOAD)
    const r = accountProfit({ totals: null, positions: positions! })
    expect(r.source).toBe('weighted')
    // 단순평균이면 +20.00% 였다. 실제는 −950,000 / 10,100,000.
    expect(r.rate).toBeCloseTo(-9.41, 2)
    expect(r.rate!).toBeLessThan(0)
    expect(r.profit).toBe(-950_000)
  })

  it('총손익 부호와 수익률 부호가 어긋나지 않는다 — 한 화면 안에서 모순되던 자리다', () => {
    const { positions } = parseBridgeBalance(REAL_BRIDGE_PAYLOAD)
    const r = accountProfit({ totals: null, positions: positions! })
    expect(Math.sign(r.profit!)).toBe(Math.sign(r.rate!))
  })

  it('총매입금액이 0 인 캐시 합계는 믿지 않는다 — 보유가 있는 계좌에 +0.00% 가 찍힌다', () => {
    const { positions } = parseBridgeBalance(REAL_BRIDGE_PAYLOAD)
    const r = accountProfit({
      totals: { totalBuy: 0, totalEval: 0, totalProfit: 0, totalProfitRate: 0 },
      positions: positions!,
    })
    expect(r.source).toBe('weighted')
    expect(r.rate!).toBeLessThan(0)
  })

  it('매입금액을 못 읽으면 수익률을 내지 않는다 — 틀린 수익률보다 없는 편이 낫다', () => {
    const r = accountProfit({
      totals: null,
      positions: [{ code: '005930', name: '삼성전자', quantity: 0, avgPrice: 0, currentPrice: 0, profit: 0, profitRate: 0 }],
    })
    expect(r.source).toBe('none')
    expect(r.rate).toBeNull()
  })

  it('보유가 없으면 손익도 null 이다 — 빈 계좌에 +0 을 찍지 않는다', () => {
    const r = accountProfit({ totals: null, positions: [] })
    expect(r).toEqual({ profit: null, rate: null, source: 'none' })
  })
})

// ── 조각 ㋿¹²³ — 브리지가 실어 보내는 계좌번호로 '키움 계좌가 둘' 인 고객의 몫을 가른다 ──
describe('parseBridgeBalance — account_no', () => {
  it('브리지가 실은 원문 계좌번호를 꺼낸다 (이걸 버려서 계좌를 못 갈랐다)', () => {
    expect(parseBridgeBalance(REAL_BRIDGE_PAYLOAD).accountNo).toBe('1234567890')
  })

  it('camelCase 도 받는다 — 브리지 버전이 섞여 돌아다닌다', () => {
    expect(parseBridgeBalance({ ok: true, accountNo: '8012345611' }).accountNo).toBe('8012345611')
  })

  it('없으면 null — 모르면 모른다고 둔다(§178)', () => {
    expect(parseBridgeBalance({ ok: true, deposit: 0 }).accountNo).toBeNull()
    expect(parseBridgeBalance({ ok: true, account_no: '' }).accountNo).toBeNull()
  })
})

describe('normalizeAccountNo', () => {
  it('하이픈·공백을 지운다 — 고객이 손으로 적은 값과 키움 원문이 같은 계좌다', () => {
    expect(normalizeAccountNo('80123456-11')).toBe('8012345611')
    expect(normalizeAccountNo(' 8012345611 ')).toBe('8012345611')
  })

  it('너무 짧거나 문자열이 아니면 null — 빈 값끼리 "같은 계좌" 가 되면 안 된다', () => {
    expect(normalizeAccountNo('')).toBeNull()
    expect(normalizeAccountNo('-')).toBeNull()
    expect(normalizeAccountNo('12345')).toBeNull()
    expect(normalizeAccountNo(undefined)).toBeNull()
    expect(normalizeAccountNo(null)).toBeNull()
    expect(normalizeAccountNo(12345678)).toBeNull()
  })
})

describe('pickBridgeAccount', () => {
  const real = { id: 'a', accountNo: '80123456-11' }
  const mock = { id: 'b', accountNo: '8099999901' }

  it('브리지가 로그인한 계좌 하나를 집는다 — 실계좌+모의계좌를 함께 둔 고객이 여기서 막혔다', () => {
    expect(pickBridgeAccount([real, mock], '8012345611')?.id).toBe('a')
    expect(pickBridgeAccount([real, mock], '8099999901')?.id).toBe('b')
  })

  it('브리지가 계좌번호를 안 실었으면 null — 짐작으로 배분하지 않는다', () => {
    expect(pickBridgeAccount([real, mock], null)).toBeNull()
    expect(pickBridgeAccount([real, mock], undefined)).toBeNull()
    expect(pickBridgeAccount([real, mock], '')).toBeNull()
  })

  it('맞는 것이 없거나 둘 이상이면 null', () => {
    expect(pickBridgeAccount([real, mock], '8000000000')).toBeNull()
    expect(pickBridgeAccount([{ id: 'a', accountNo: '8012345611' }, { id: 'b', accountNo: '80123456-11' }], '8012345611')).toBeNull()
  })

  it('인스턴스에 계좌번호가 안 적혀 있으면 그 후보는 안 집는다', () => {
    expect(pickBridgeAccount([{ id: 'a', accountNo: '' }, { id: 'b' }], '8012345611')).toBeNull()
  })
})

describe('parseBridgeBalance — 매매가능수량(조각 ㋿¹⁹³′ᵃ)', () => {
  it('브리지가 실어 보내면 그대로 옮긴다(두 이름 다 받는다)', () => {
    const a = parseBridgeBalance({ holdings: [{ shcode: '005930', qty: 10, sellable_qty: 3 }] })
    expect(a.positions?.[0].sellableQty).toBe(3)
    const b = parseBridgeBalance({ positions: [{ code: '005930', quantity: 10, sellableQty: 0 }] })
    expect(b.positions?.[0].sellableQty).toBe(0)
  })

  it('안 실어 보내면 키를 만들지 않는다 — 0 으로 채우면 「팔 게 없다」로 둔갑한다', () => {
    const r = parseBridgeBalance({ holdings: [{ shcode: '005930', qty: 10 }] })
    expect('sellableQty' in (r.positions?.[0] ?? {})).toBe(false)
  })

  it('음수·비수치는 못 읽은 것으로 본다', () => {
    const r = parseBridgeBalance({ holdings: [{ shcode: '005930', qty: 10, sellable_qty: -1 }] })
    expect('sellableQty' in (r.positions?.[0] ?? {})).toBe(false)
    const t = parseBridgeBalance({ holdings: [{ shcode: '005930', qty: 10, sellable_qty: '3' }] })
    expect('sellableQty' in (t.positions?.[0] ?? {})).toBe(false)
  })
})

describe('parseBridgeBalance — 예수금 이름표(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹)', () => {
  it('브리지가 실은 이름표를 그대로 옮긴다', () => {
    const p = parseBridgeBalance({ ok: true, deposit: 100, deposit_field: '주문가능금액' })
    expect(p.deposit).toBe(100)
    expect(p.depositField).toBe('주문가능금액')
  })

  it('★기본값을 지어 넣지 않는다★ 옛 브리지는 이름표가 없다 — null 이 그 사실이다', () => {
    expect(parseBridgeBalance({ ok: true, deposit: 5_000_000 }).depositField).toBeNull()
  })

  it('camelCase 도 받는다 — 보유목록·합계와 같은 사정(버전이 섞여 돈다)', () => {
    expect(parseBridgeBalance({ deposit: 1, depositField: '주문가능금액' }).depositField)
      .toBe('주문가능금액')
  })

  it('빈 문자열은 이름표가 아니다', () => {
    expect(parseBridgeBalance({ deposit: 1, deposit_field: '' }).depositField).toBeNull()
  })
})

describe('parseBridgeBalance — 장 마감 표식(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)', () => {
  it('브리지가 밝힌 값을 그대로 읽는다', () => {
    expect(parseBridgeBalance({ deposit: 100, market_closed: true }).marketClosed).toBe(true)
    expect(parseBridgeBalance({ deposit: 100, market_closed: false }).marketClosed).toBe(false)
  })

  it('★표식이 없는 옛 브리지는 null 이다 — 「장중이다」라고 단정하지 않는다★', () => {
    expect(parseBridgeBalance({ deposit: 100 }).marketClosed).toBeNull()
  })

  it('boolean 이 아니면 믿지 않는다', () => {
    expect(parseBridgeBalance({ market_closed: 'true' }).marketClosed).toBeNull()
    expect(parseBridgeBalance({ market_closed: 1 }).marketClosed).toBeNull()
  })

  it('camelCase 로 오는 모양도 받는다(브리지 버전이 섞여 돌아다닌다)', () => {
    expect(parseBridgeBalance({ marketClosed: true }).marketClosed).toBe(true)
  })

  // ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ — 장 구간 ──────────────────────────────────────────
  // ★위 표식으로는 「개장 전」을 가릴 수 없다★ 개장 전에는 TR 이 그대로 나가
  //   `market_closed` 가 `false` 인데, 돌아오는 값은 직전 정규장이 남긴 것이다.
  it('브리지가 밝힌 장 구간을 그대로 읽는다', () => {
    for (const s of ['pre_open', 'open', 'closed'] as const) {
      expect(parseBridgeBalance({ deposit: 100, market_session: s }).marketSession).toBe(s)
    }
  })

  it('★구간을 안 싣는 옛 브리지는 null 이다 — 아무 말도 하지 않는다★', () => {
    expect(parseBridgeBalance({ deposit: 100 }).marketSession).toBeNull()
  })

  it('아는 값 셋이 아니면 믿지 않는다', () => {
    for (const bad of ['PRE_OPEN', 'preopen', '', 0, true, null, {}]) {
      expect(parseBridgeBalance({ market_session: bad }).marketSession).toBeNull()
    }
  })

  it('camelCase 로 오는 모양도 받는다', () => {
    expect(parseBridgeBalance({ marketSession: 'pre_open' }).marketSession).toBe('pre_open')
  })

  it('구간과 마감 표식은 서로를 덮지 않는다', () => {
    const r = parseBridgeBalance({ deposit: 100, market_closed: false, market_session: 'pre_open' })
    expect(r.marketClosed).toBe(false)
    expect(r.marketSession).toBe('pre_open')
    expect(r.deposit).toBe(100)
  })

  it('표식을 읽어도 나머지 값은 한 글자도 안 바뀐다', () => {
    const a = parseBridgeBalance({ deposit: 5000, deposit_field: 'x', holdings: [] })
    const b = parseBridgeBalance({ deposit: 5000, deposit_field: 'x', holdings: [], market_closed: true })
    expect(b.deposit).toBe(a.deposit)
    expect(b.depositField).toBe(a.depositField)
    expect(b.positions).toEqual(a.positions)
  })
})

// 조각 ᵃ²′² — `/health` 만이 계좌 목록을 싣는다(`bridge_server.py:1062`).
describe('parseBridgeAccounts', () => {
  it('`/health` 응답의 계좌 목록을 읽는다', () => {
    const r = parseBridgeAccounts({
      ok: true, connected: true, accounts: ['8012345611', '8012345622'], account_no: '8012345611',
    })
    expect(r).toEqual(['8012345611', '8012345622'])
  })

  it('★배열이 없으면 null — 옛 브리지와 「계좌 없음」을 섞지 않는다(§178)★', () => {
    expect(parseBridgeAccounts({ ok: true, connected: true })).toBeNull()
    expect(parseBridgeAccounts({ accounts: '8012345611' })).toBeNull()
    expect(parseBridgeAccounts(null)).toBeNull()
    expect(parseBridgeAccounts('nope')).toBeNull()
  })

  it('로그인 전 빈 목록은 그대로 빈 배열이다', () => {
    expect(parseBridgeAccounts({ ok: true, connected: false, accounts: [] })).toEqual([])
  })

  it('문자열이 아닌 칸·빈 칸은 버린다 — 계좌 수를 부풀리지 않는다', () => {
    expect(parseBridgeAccounts({ accounts: ['8012345611', '', '  ', 123, null] }))
      .toEqual(['8012345611'])
  })
})
