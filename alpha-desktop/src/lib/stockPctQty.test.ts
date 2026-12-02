import { describe, it, expect } from 'vitest'
import { DEPOSIT_FIELD_ORDERABLE, depositFieldNote } from './depositFieldTrust'
import { balanceUnloadedActionNote, balanceUnloadedNote } from './balanceSummaryState'
import { stockPctQty, heldQtyOf, sellableQtyOf, type StockPctInput } from './stockPctQty'
import { STOCK_FEE_SCOPE_NOTE } from './stockTradeFee'

const base: StockPctInput = {
  side: 'buy',
  pct: 50,
  price: 70000,
  deposit: 1_000_000,
  // ★기본은 「읽은 값」이다★ 못 읽은 갈래는 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹‴ 블록에서 따로 센다.
  depositLoaded: true,
  // ★기본은 「이름을 확인한 값」이다★ 아래 종전 케이스들이 못박는 문구는 새 브리지가
  // 붙은 화면의 것이고, 이름표가 없을 때의 갈래는 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′ 블록에서 따로 센다.
  depositField: DEPOSIT_FIELD_ORDERABLE,
  heldQty: 10,
  hasStock: true,
  isUsStock: false,
}

describe('stockPctQty — 매수(종전 동작을 못박는다)', () => {
  it('예수금 × % 안에서 수수료까지 내고 남는 주수를 내림한다', () => {
    // 1,000,000 × 50% = 500,000. 70,000 짜리 7주 + 수수료 73원 = 490,073 ≤ 500,000.
    expect(stockPctQty(base)).toEqual({ kind: 'ok', qty: '7' })
  })

  it('해외주식은 원화 예수금으로 셈하지 않는다', () => {
    const r = stockPctQty({ ...base, isUsStock: true })
    expect(r).toEqual({ kind: 'notice', note: '해외주식은 원화 예수금으로 비중을 계산할 수 없습니다. 수량을 직접 입력해 주세요.' })
  })

  it('예수금을 못 읽었으면 지어내지 않고 사유를 낸다', () => {
    expect(stockPctQty({ ...base, deposit: null, depositLoaded: false })).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    })
    expect(stockPctQty({ ...base, deposit: 0, depositLoaded: false }).kind).toBe('notice')
  })

  it('예수금이 현재가보다 작으면 1주도 못 산다고 말한다', () => {
    expect(stockPctQty({ ...base, deposit: 10_000 })).toEqual({
      kind: 'notice',
      note: '예수금 대비 현재가가 높아 1주도 매수할 수 없습니다.',
    })
  })

  it('★[100%] 가 예수금을 넘치지 않는다 — 수수료를 센다(조각 ㋿¹⁹⁵ᶠ′³)★', () => {
    // 종전: floor(1,000,000 / 10,000) = 100주. 같은 화면이 그 아래에서 수수료 150원을
    // 더 얹어 보여 줬다 — 합계 1,000,150원 > 예수금. 증권사가 되돌리는 주문이었다.
    expect(stockPctQty({ ...base, pct: 100, price: 10_000 })).toMatchObject({
      kind: 'ok',
      qty: '99',
    })
  })

  // ────────────────────────────────────────────────────────────────────────
  // 조각 ⓟ¹ᵐ²ᶠ¹ — [100%] 가 «이 앱의 요율로 딱 맞게» 채운다는 사실을 고객에게 적는다.
  // 확인창에 같은 사정을 적은 `50253b733` 의 짝이다. 확인창의 넘침 경고는
  // «최대보다 많을 때»만 서는데 이 버튼은 정확히 그 최대를 채워, 지금까지 이 사정이
  // 서는 자리가 0곳이었다.
  // ────────────────────────────────────────────────────────────────────────
  describe('[100%] 매수 — 요율 사정을 함께 낸다(조각 ⓟ¹ᵐ²ᶠ¹)', () => {
    it('★[100%] 로 채운 회에는 요율 사정이 함께 온다★', () => {
      const r = stockPctQty({ ...base, pct: 100, price: 10_000 }) as {
        kind: 'ok'
        qty: string
        basisNote?: string
      }
      expect(r.qty).toBe('99')
      expect(r.basisNote).toBe(STOCK_FEE_SCOPE_NOTE)
    })

    it('★문장을 한 벌 더 적지 않는다★ 확인창·폰이 쓰는 그 상수 그대로다', () => {
      const r = stockPctQty({ ...base, pct: 100, price: 10_000 }) as { basisNote?: string }
      expect(r.basisNote).toContain('증권사 실제 요율이 이보다 높으면 한 주가 모자랄 수 있고')
    })

    it('★[10%]~[50%] 에는 한 글자도 안 붙는다 — 남은 예수금이 요율 차이보다 크다★', () => {
      expect(stockPctQty({ ...base, pct: 10, price: 10_000 })).toEqual({ kind: 'ok', qty: '9' })
      expect(stockPctQty({ ...base, pct: 50, price: 10_000 })).toEqual({ kind: 'ok', qty: '49' })
      expect('basisNote' in stockPctQty({ ...base, pct: 50, price: 70_000 })).toBe(false)
    })

    it('★매도 [100%] 에는 안 붙는다 — 그 수는 증권사가 준 주수다★', () => {
      expect(stockPctQty({ ...base, side: 'sell', pct: 100 })).toEqual({ kind: 'ok', qty: '10' })
    })

    it('★채우지 못한 회는 종전 그대로다★ 이 줄은 «수량을 채운» 회에만 선다', () => {
      expect(stockPctQty({ ...base, pct: 100, price: 2_000_000 })).toEqual({
        kind: 'notice',
        note: '예수금 대비 현재가가 높아 1주도 매수할 수 없습니다.',
      })
    })

    it('★다른 사유가 이미 있는 회에는 그 뒤에 이어 붙는다 — 어느 쪽도 안 지운다★', () => {
      const r = stockPctQty({
        ...base,
        pct: 100,
        price: 10_000,
        depositField: null,
      }) as { basisNote?: string }
      expect(r.basisNote).toContain('「증권사 잔고 (항목 미확인)」')
      expect(r.basisNote?.endsWith(STOCK_FEE_SCOPE_NOTE)).toBe(true)
    })
  })

  it('수수료가 한 주를 깎지 않는 계좌는 종전과 같은 주수다', () => {
    // 1,000,000 × 50% ÷ 70,000 = 7.14… → 7주. 수수료 73원을 더해도 예산 안이다.
    expect(stockPctQty({ ...base, pct: 50, price: 70_000 })).toEqual({ kind: 'ok', qty: '7' })
    expect(stockPctQty({ ...base, pct: 10, price: 70_000 })).toEqual({ kind: 'ok', qty: '1' })
  })

  it('★수수료 때문에 못 사는 것을 「현재가가 높아」로 뭉개지 않는다(§178)★', () => {
    // 예수금 = 주가 정확히 1주 값. 주식 값은 되는데 수수료 1원이 모자란다.
    expect(stockPctQty({ ...base, pct: 100, price: 1_000_000 })).toEqual({
      kind: 'notice',
      note: '예수금의 100% 로는 수수료(0.015%)까지 내면 1주가 모자랍니다.',
    })
    // 주가 자체가 예산을 넘으면 종전 문구 그대로다.
    expect(stockPctQty({ ...base, pct: 100, price: 2_000_000 })).toEqual({
      kind: 'notice',
      note: '예수금 대비 현재가가 높아 1주도 매수할 수 없습니다.',
    })
  })

  it('현재가가 없으면 조용히 빠져나가지 않고 사유를 낸다', () => {
    // 종전에는 `if (p <= 0) return` 으로 아무 일도 안 일어났다.
    expect(stockPctQty({ ...base, price: 0 })).toEqual({
      kind: 'notice',
      note: '현재가를 아직 받지 못했습니다. 지정가 칸에 가격을 입력하면 그 가격으로 수량을 계산합니다.',
    })
  })
})

describe('stockPctQty — 매도(조각 ㋿¹⁹³′ 가 고친 자리)', () => {
  it('예수금이 아니라 보유 주수를 기준으로 잡는다', () => {
    // 예수금 1,000,000 / 70,000 = 14주였다. 보유는 10주다.
    expect(stockPctQty({ ...base, side: 'sell' })).toEqual({ kind: 'ok', qty: '5' })
  })

  it('[100%] 는 보유 전량이다', () => {
    expect(stockPctQty({ ...base, side: 'sell', pct: 100 })).toEqual({ kind: 'ok', qty: '10' })
  })

  it('보유보다 많이 넣지 않는다 — 내림이다', () => {
    // 3주의 50% = 1.5 → 1주. 반올림하면 2주가 된다.
    expect(stockPctQty({ ...base, side: 'sell', pct: 50, heldQty: 3 })).toEqual({ kind: 'ok', qty: '1' })
    // 1주의 50% = 0.5 → 반올림하면 1주(=전량)로 올라간다.
    expect(stockPctQty({ ...base, side: 'sell', pct: 50, heldQty: 1 })).toEqual({
      kind: 'notice',
      note: '보유 1주의 50% 는 1주 미만이라 계산할 수 없습니다.',
    })
  })

  it('현재가를 못 받아도 매도 %는 계산된다 — 금액을 나누지 않기 때문이다', () => {
    expect(stockPctQty({ ...base, side: 'sell', price: 0, pct: 100 })).toEqual({ kind: 'ok', qty: '10' })
  })

  it('예수금이 0이어도 매도는 막히지 않는다', () => {
    expect(stockPctQty({ ...base, side: 'sell', deposit: 0, pct: 100 })).toEqual({ kind: 'ok', qty: '10' })
  })

  it('「잔고를 못 읽었다」와 「안 들고 있다」를 가른다(§178)', () => {
    expect(stockPctQty({ ...base, side: 'sell', heldQty: null })).toEqual({
      kind: 'notice',
      note: '보유 수량을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    })
    expect(stockPctQty({ ...base, side: 'sell', heldQty: 0 })).toEqual({
      kind: 'notice',
      note: '이 종목의 보유 수량이 없어 매도 수량을 계산할 수 없습니다.',
    })
  })

  it('해외주식 매도는 원화 예수금 문구를 쓰지 않는다 — 보유를 못 보는 것이지 없는 게 아니다', () => {
    expect(stockPctQty({ ...base, side: 'sell', isUsStock: true, heldQty: 0 })).toEqual({
      kind: 'notice',
      note: '해외주식 보유 수량은 이 화면에서 조회하지 못합니다. 수량을 직접 입력해 주세요.',
    })
  })
})

describe('stockPctQty — 종목 선택', () => {
  it('종목을 안 골랐으면 양쪽 다 사유를 낸다', () => {
    for (const side of ['buy', 'sell'] as const) {
      expect(stockPctQty({ ...base, side, hasStock: false })).toEqual({
        kind: 'notice',
        note: '종목을 먼저 선택해 주세요.',
      })
    }
  })
})

describe('heldQtyOf', () => {
  const positions = [
    { code: '005930', quantity: 10 },
    { code: '000660', quantity: 3 },
  ]

  it('종목코드가 같은 줄의 주수를 센다', () => {
    expect(heldQtyOf(positions, '005930')).toBe(10)
  })

  it('없는 종목은 0이다 — 「모른다」는 부르는 쪽이 null 로 넘긴다', () => {
    expect(heldQtyOf(positions, '035420')).toBe(0)
  })

  it('종목코드가 없으면 0이다', () => {
    expect(heldQtyOf(positions, null)).toBe(0)
    expect(heldQtyOf(positions, '')).toBe(0)
    expect(heldQtyOf(positions, '  ')).toBe(0)
  })

  it('공백은 다듬고 대소문자는 무시한다', () => {
    expect(heldQtyOf([{ code: ' 005930 ', quantity: 4 }], '005930')).toBe(4)
    expect(heldQtyOf([{ code: 'q123456', quantity: 4 }], 'Q123456')).toBe(4)
  })

  it('같은 종목이 여러 줄로 오면 합친다', () => {
    expect(heldQtyOf([{ code: '005930', quantity: 4 }, { code: '005930', quantity: 6 }], '005930')).toBe(10)
  })

  it('음수·비수치 주수는 세지 않는다', () => {
    expect(heldQtyOf([{ code: '005930', quantity: -5 }], '005930')).toBe(0)
    expect(heldQtyOf([{ code: '005930', quantity: Number.NaN }], '005930')).toBe(0)
  })
})

describe('stockPctQty — 매도 기준은 「팔 수 있는 주수」다(조각 ㋿¹⁹³′ᵃ)', () => {
  const sell: StockPctInput = { ...base, side: 'sell', heldQty: 10 }

  it('매매가능수량이 오면 보유가 아니라 그것을 기준으로 잡는다', () => {
    // 보유 10주인데 7주가 미체결 매도로 묶였다 → 팔 수 있는 것은 3주.
    expect(stockPctQty({ ...sell, pct: 100, sellableQty: 3 })).toEqual({ kind: 'ok', qty: '3' })
    expect(stockPctQty({ ...sell, pct: 50, sellableQty: 3 })).toEqual({ kind: 'ok', qty: '1' })
  })

  it('매매가능수량이 안 오면(구버전 브리지) 종전대로 보유 주수가 기준이다', () => {
    expect(stockPctQty({ ...sell, pct: 100 })).toEqual({ kind: 'ok', qty: '10' })
    expect(stockPctQty({ ...sell, pct: 100, sellableQty: null })).toEqual({ kind: 'ok', qty: '10' })
  })

  it('보유는 있는데 전부 묶였으면 「보유 수량이 없다」고 말하지 않는다(§178)', () => {
    expect(stockPctQty({ ...sell, pct: 100, sellableQty: 0 })).toEqual({
      kind: 'notice',
      note: '보유 10주 중 지금 매도할 수 있는 수량이 0주입니다(증권사가 알려준 매매가능수량).',
    })
  })

  it('정말로 안 들고 있으면 종전 문구 그대로다', () => {
    expect(stockPctQty({ ...sell, heldQty: 0, pct: 100, sellableQty: 0 })).toEqual({
      kind: 'notice',
      note: '이 종목의 보유 수량이 없어 매도 수량을 계산할 수 없습니다.',
    })
  })

  it('1주 미만이면 기준이 무엇인지 밝힌다', () => {
    expect(stockPctQty({ ...sell, pct: 10, sellableQty: 3 })).toEqual({
      kind: 'notice',
      note: '매도가능 3주의 10% 는 1주 미만이라 계산할 수 없습니다.',
    })
    expect(stockPctQty({ ...sell, heldQty: 3, pct: 10 })).toEqual({
      kind: 'notice',
      note: '보유 3주의 10% 는 1주 미만이라 계산할 수 없습니다.',
    })
  })

  it('매매가능이 보유보다 크게 와도 보유를 넘기지 않는다', () => {
    expect(stockPctQty({ ...sell, heldQty: 4, pct: 100, sellableQty: 99 })).toEqual({ kind: 'ok', qty: '4' })
  })

  it('잔고 자체를 못 읽었으면 매매가능이 와도 종전 사유가 먼저다', () => {
    expect(stockPctQty({ ...sell, heldQty: null, sellableQty: 3 })).toEqual({
      kind: 'notice',
      note: '보유 수량을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    })
  })

  it('매수 갈래는 매매가능수량을 아예 보지 않는다', () => {
    expect(stockPctQty({ ...base, sellableQty: 0 })).toEqual({ kind: 'ok', qty: '7' })
  })
})

describe('sellableQtyOf — 「모른다」와 「0주」를 가른다', () => {
  it('브리지가 실어 보낸 값만 센다', () => {
    expect(sellableQtyOf([{ code: '005930', quantity: 10, sellableQty: 3 }], '005930')).toBe(3)
    expect(sellableQtyOf([{ code: '005930', quantity: 10, sellableQty: 0 }], '005930')).toBe(0)
  })

  it('칸이 없으면 0 이 아니라 null 이다', () => {
    expect(sellableQtyOf([{ code: '005930', quantity: 10 }], '005930')).toBeNull()
  })

  it('보유하지 않는 종목도 null 이다(0 으로 단정하지 않는다)', () => {
    expect(sellableQtyOf([{ code: '000660', quantity: 10, sellableQty: 5 }], '005930')).toBeNull()
    expect(sellableQtyOf([], '005930')).toBeNull()
    expect(sellableQtyOf([{ code: '005930', quantity: 10, sellableQty: 3 }], null)).toBeNull()
  })

  it('여러 줄이면 합치되, 한 줄이라도 값이 빠지면 통째로 null 이다', () => {
    const rows = [
      { code: '005930', quantity: 4, sellableQty: 4 },
      { code: '005930', quantity: 6, sellableQty: 2 },
    ]
    expect(sellableQtyOf(rows, '005930')).toBe(6)
    expect(sellableQtyOf([rows[0], { code: '005930', quantity: 6 }], '005930')).toBeNull()
  })

  it('공백·대소문자는 heldQtyOf 와 같은 규칙이다', () => {
    expect(sellableQtyOf([{ code: ' 005930 ', quantity: 4, sellableQty: 1 }], '005930')).toBe(1)
  })
})

describe('stockPctQty — 매수 기준의 이름표(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′)', () => {
  // 옛 브리지: `deposit` 자리에 주문가능금액이 아니라 계좌 총액이 온다. 이름표는 없다.
  const oldBridge: StockPctInput = { ...base, depositField: null }

  it('★막지 않는다★ 이름표가 없어도 수량은 종전과 **같은 수**로 채운다', () => {
    const r = stockPctQty(oldBridge)
    expect(r.kind).toBe('ok')
    // 이름표만 다를 뿐 셈은 한 줄도 안 바뀌었다 — 확인된 값일 때와 같은 7주다.
    expect(r).toMatchObject({ kind: 'ok', qty: '7' })
    expect((stockPctQty(base) as { qty: string }).qty).toBe('7')
  })

  it('★채우되 말한다★ 이름표가 없으면 기준이 무엇이었는지 한 줄이 함께 온다', () => {
    const r = stockPctQty(oldBridge) as { kind: 'ok'; qty: string; basisNote?: string }
    expect(r.basisNote).toBe(
      '이 수량은 위 「증권사 잔고 (항목 미확인)」 값을 기준으로 계산했습니다. ' +
        depositFieldNote(null),
    )
    // ★단정하지 않는다★ 「계좌 총액입니다」라고 말하지 않는다 — 우리가 확인한 적이 없다.
    expect(r.basisNote).toContain('클 수 있습니다')
    expect(r.basisNote).not.toContain('이 숫자는 계좌 총액입니다')
  })

  it('이름표를 확인한 값이면 **한 글자도 얹지 않는다**(종전 화면 그대로)', () => {
    expect(stockPctQty(base)).toEqual({ kind: 'ok', qty: '7' })
    expect('basisNote' in stockPctQty(base)).toBe(false)
  })

  it('모르는 이름표가 오면 받은 말을 그대로 옮긴다 — 바꿔 부르지 않는다', () => {
    const r = stockPctQty({ ...base, depositField: '추정예탁자산' }) as { basisNote?: string }
    expect(r.basisNote).toContain('「추정예탁자산」')
  })

  it('빈 문자열은 이름표로 치지 않는다(옛 브리지와 같은 갈래)', () => {
    const r = stockPctQty({ ...base, depositField: '' }) as { basisNote?: string }
    expect(r.basisNote).toBe((stockPctQty(oldBridge) as { basisNote?: string }).basisNote)
  })

  it('★못 채운 사유도 이름을 단정하지 않는다★ 1주도 못 살 때 「예수금」이라 부르지 않는다', () => {
    const poor = stockPctQty({ ...oldBridge, deposit: 10_000 })
    expect(poor).toEqual({
      kind: 'notice',
      note: '증권사 잔고 (항목 미확인) 대비 현재가가 높아 1주도 매수할 수 없습니다.',
    })
    // 확인된 값이면 종전 문구 그대로다.
    expect(stockPctQty({ ...base, deposit: 10_000 })).toEqual({
      kind: 'notice',
      note: '예수금 대비 현재가가 높아 1주도 매수할 수 없습니다.',
    })
  })

  it('★매도 갈래는 예수금을 안 쓴다 — 이름표가 없어도 한 글자도 안 바뀐다★', () => {
    const sell = { ...base, side: 'sell' as const, pct: 100, heldQty: 10 }
    expect(stockPctQty({ ...sell, depositField: null })).toEqual(
      stockPctQty({ ...sell, depositField: DEPOSIT_FIELD_ORDERABLE }),
    )
    expect(stockPctQty({ ...sell, depositField: null })).toEqual({ kind: 'ok', qty: '10' })
  })
})

describe('stockPctQty — 못 읽은 예수금과 0원 예수금(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹‴)', () => {
  it('★못 읽었을 때의 앞 토막(무엇을 못 읽었는가)은 한 글자도 안 바뀐다★', () => {
    // 스토어 초기값 그대로(`deposit: 0`·`depositLoaded: false`) — 브리지가 안 붙은 화면이다.
    expect(stockPctQty({ ...base, deposit: 0, depositLoaded: false })).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    })
    // 이름표가 없어도 이 갈래는 같다 — 「증권사 잔고 (항목 미확인)을 아직…」이라 하지 않는다.
    expect(stockPctQty({ ...base, deposit: 0, depositLoaded: false, depositField: null })).toEqual(
      stockPctQty({ ...base, deposit: 0, depositLoaded: false }),
    )
    // `null`·NaN 도 같은 갈래다 — 플래그가 true 여도 숫자가 아니면 읽은 것이 아니다.
    expect(stockPctQty({ ...base, deposit: null })).toEqual(
      stockPctQty({ ...base, deposit: 0, depositLoaded: false }),
    )
    expect(stockPctQty({ ...base, deposit: Number.NaN })).toEqual(
      stockPctQty({ ...base, deposit: 0, depositLoaded: false }),
    )
  })

  it('★읽어 보니 0원이면 「못 불러왔다」고 하지 않는다(§178)★', () => {
    // 현금을 다 써서 주문가능금액이 0 인 계좌. 브리지는 멀쩡하고 값도 실제로 왔다 —
    // 종전에는 여기서 「증권사 연결 상태를 확인해 주세요」가 떠, 고칠 것 없는 연결을
    // 의심하게 만들었다.
    const r = stockPctQty({ ...base, deposit: 0 })
    expect(r).toEqual({
      kind: 'notice',
      note: '증권사가 알려준 예수금 값이 0원이라 매수 수량을 계산할 수 없습니다.',
    })
    expect((r as { note: string }).note).not.toContain('아직 불러오지 못했습니다')
    // ★행동 지시를 지어내지 않는다★ 0원인 사정을 우리는 모른다.
    expect((r as { note: string }).note).not.toContain('연결 상태를 확인')
  })

  it('0원 갈래도 이름을 단정하지 않는다 — 상자와 같은 라벨을 부른다', () => {
    expect(stockPctQty({ ...base, deposit: 0, depositField: null })).toEqual({
      kind: 'notice',
      note: '증권사가 알려준 증권사 잔고 (항목 미확인) 값이 0원이라 매수 수량을 계산할 수 없습니다.',
    })
    expect(stockPctQty({ ...base, deposit: 0, depositField: '추정예탁자산' })).toEqual(
      stockPctQty({ ...base, deposit: 0, depositField: null }),
    )
  })

  it('음수(미수 등)도 읽은 값 그대로 말한다 — 0 으로 바꿔 부르지 않는다', () => {
    expect(stockPctQty({ ...base, deposit: -12_345 })).toEqual({
      kind: 'notice',
      note: '증권사가 알려준 예수금 값이 -12,345원이라 매수 수량을 계산할 수 없습니다.',
    })
  })

  it('★매도 갈래는 이 플래그를 안 본다 — 한 글자도 안 바뀐다★', () => {
    const sell = { ...base, side: 'sell' as const, pct: 100, heldQty: 10 }
    expect(stockPctQty({ ...sell, deposit: 0, depositLoaded: false })).toEqual(
      stockPctQty({ ...sell, deposit: 1_000_000, depositLoaded: true }),
    )
    expect(stockPctQty({ ...sell, deposit: 0, depositLoaded: false })).toEqual({ kind: 'ok', qty: '10' })
  })

  it('읽은 값이 있으면 셈은 종전 그대로다', () => {
    expect(stockPctQty(base)).toEqual({ kind: 'ok', qty: '7' })
  })
})

describe('stockPctQty — 못 읽은 사정별 할 일(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗)', () => {
  const unloadedBuy = { ...base, deposit: null, depositLoaded: false }
  const unloadedSell = { ...base, side: 'sell' as const, pct: 100, heldQty: null }

  it('★브리지도 로그인도 멀쩡한 계좌에 「연결을 확인하라」고 하지 않는다★', () => {
    // 잔고 TR 응답만 기다리는 중이다(`no_data`). 고칠 것이 없는 연결을 확인하러 보내면
    // 고객은 멀쩡한 브리지를 다시 깐다 — 바로 아래 기준 상자는 이미 「기다리는 중」이라 적었다.
    const buy = stockPctQty({ ...unloadedBuy, unloadedReason: 'no_data' })
    expect(buy).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 증권사의 잔고 조회 응답을 기다리는 중입니다.',
    })
    expect((buy as { note: string }).note).not.toContain('확인해')
    const sell = stockPctQty({ ...unloadedSell, unloadedReason: 'no_data' })
    expect(sell).toEqual({
      kind: 'notice',
      note: '보유 수량을 아직 불러오지 못했습니다. 증권사의 잔고 조회 응답을 기다리는 중입니다.',
    })
    expect((sell as { note: string }).note).not.toContain('확인해')
  })

  it('브리지가 안 떠 있는 것과 로그인 전인 것을 가른다', () => {
    expect(stockPctQty({ ...unloadedBuy, unloadedReason: 'bridge_down' })).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 키움 브리지 프로그램이 실행 중인지 확인해주세요.',
    })
    expect(stockPctQty({ ...unloadedBuy, unloadedReason: 'not_connected' })).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 브리지 창에서 로그인해주세요.',
    })
  })

  it('★새 어휘를 짓지 않았다 — 뒤 토막은 기준 상자가 쓰는 그 문장 그대로다★', () => {
    for (const reason of ['bridge_down', 'not_connected', 'no_data', null] as const) {
      const note = (stockPctQty({ ...unloadedBuy, unloadedReason: reason }) as { note: string }).note
      const action = balanceUnloadedActionNote(reason)
      expect(note.endsWith(action)).toBe(true)
      // 그 뒤 토막은 상자가 내는 한 문장(`balanceUnloadedNote`)의 끝과 같은 글자다.
      expect(balanceUnloadedNote(reason).endsWith(action)).toBe(true)
    }
  })

  it('사정을 모르면 없는 원인을 만들지 않는다(§178)', () => {
    // 생략과 `null` 이 같아야 한다 — 안 넘긴 호출자에게 사정을 지어내 주지 않는다.
    expect(stockPctQty({ ...unloadedBuy, unloadedReason: null })).toEqual(stockPctQty(unloadedBuy))
    expect(stockPctQty(unloadedBuy)).toEqual({
      kind: 'notice',
      note: '예수금을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    })
  })

  it('★값을 읽은 화면은 이 사정을 아예 안 본다 — 한 글자도 안 바뀐다★', () => {
    // 읽어 보니 0원인 계좌(㋿¹⁹⁵ᶠ′³ᶜ¹‴)와 정상 계좌 둘 다.
    for (const reason of ['bridge_down', 'not_connected', 'no_data', null] as const) {
      expect(stockPctQty({ ...base, deposit: 0, unloadedReason: reason })).toEqual(
        stockPctQty({ ...base, deposit: 0 }),
      )
      expect(stockPctQty({ ...base, unloadedReason: reason })).toEqual({ kind: 'ok', qty: '7' })
    }
  })
})

describe('% 버튼 — 예수금 칸만 안 온 응답의 할 일(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗′)', () => {
  it('★멀쩡한 연결을 확인하러 보내지 않는다★', () => {
    const r = stockPctQty({
      side: 'buy', pct: 100, price: 10000,
      // 값을 못 받았으면 이름표도 함께 없다 — 브리지는 둘을 같이 싣고 같이 지운다.
      deposit: 0, depositLoaded: false, depositField: null, heldQty: 10,
      hasStock: true, isUsStock: false,
      unloadedReason: 'deposit_missing',
    })
    expect(r.kind).toBe('notice')
    expect(r.kind === 'notice' && r.note).toBe(
      '예수금을 아직 불러오지 못했습니다. 증권사의 예수금 조회 응답을 기다리는 중입니다.',
    )
    expect(r.kind === 'notice' && r.note).not.toContain('연결 상태를 확인')
  })

  it('사정을 모르는 갈래는 종전 문구 그대로다', () => {
    const r = stockPctQty({
      side: 'buy', pct: 100, price: 10000,
      // 값을 못 받았으면 이름표도 함께 없다 — 브리지는 둘을 같이 싣고 같이 지운다.
      deposit: 0, depositLoaded: false, depositField: null, heldQty: 10,
      hasStock: true, isUsStock: false,
    })
    expect(r.kind === 'notice' && r.note).toBe(
      '예수금을 아직 불러오지 못했습니다. 키움 브리지 연결을 확인해주세요.',
    )
  })
})


// ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″ ──
describe('stockPctQty — 값은 읽었는데 최신 응답에만 예수금 칸이 빠진 회', () => {
  const AT = new Date(2026, 0, 2, 9, 5, 30).getTime()

  it('수량은 그대로 채운다 — 막으면 고객은 버튼이 고장 난 줄 안다', () => {
    const r = stockPctQty({ ...base, unloadedReason: 'deposit_missing', depositUpdatedAt: AT })
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    // 종전과 **같은 주수**다 — 사정을 말할 뿐 셈은 한 줄도 바뀌지 않았다.
    expect(r.qty).toBe('7')
  })

  it('그 수량이 언제 기준의 값으로 계산됐는지 남긴다(§178)', () => {
    const r = stockPctQty({ ...base, unloadedReason: 'deposit_missing', depositUpdatedAt: AT })
    if (r.kind !== 'ok') throw new Error('ok 여야 한다')
    expect(r.basisNote).toBe('이 수량은 09:05 기준 예수금으로 계산했습니다 — 그 뒤 응답에는 그 칸이 없었습니다.')
  })

  it('아직 한 번도 못 읽은 회와 섞지 않는다 — 그때는 종전 문장 그대로다', () => {
    const r = stockPctQty({ ...base, depositLoaded: false, unloadedReason: 'deposit_missing' })
    expect(r).toEqual({
      kind: 'notice',
      note: `예수금을 아직 불러오지 못했습니다. ${balanceUnloadedActionNote('deposit_missing')}`,
    })
  })

  it('그 칸이 온 회에는 아무 말도 더 하지 않는다 — 종전과 같다', () => {
    expect(stockPctQty({ ...base, unloadedReason: null, depositUpdatedAt: AT }))
      .toEqual({ kind: 'ok', qty: '7' })
  })

  it('이름표까지 못 믿는 계좌면 두 사실을 **둘 다** 낸다', () => {
    const r = stockPctQty({
      ...base, depositField: null, unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    if (r.kind !== 'ok') throw new Error('ok 여야 한다')
    expect(r.basisNote).toContain('09:05 기준')
    // 이름을 확인 못 했으므로 「예수금」이라 부르지 않는다 — 상자와 같은 말을 쓴다.
    expect(r.basisNote).toContain('증권사 잔고 (항목 미확인)')
  })

  it('매도 % 는 이 사정과 무관하다 — 예수금이 기준이 아니다', () => {
    const r = stockPctQty({
      ...base, side: 'sell', pct: 100, unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r).toEqual({ kind: 'ok', qty: '10' })
  })
})

describe('stockPctQty — 장 마감 뒤 % 매수(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)', () => {
  const buy: StockPctInput = { ...base, side: 'buy', pct: 100, price: 10_000, deposit: 1_000_000, depositLoaded: true }

  it('★수량은 그대로 채우되 무엇으로 셌는지 말한다★', () => {
    const open = stockPctQty({ ...buy })
    const closed = stockPctQty({ ...buy, marketClosed: true })
    expect(open.kind).toBe('ok')
    expect(closed.kind).toBe('ok')
    // 셈은 한 줄도 안 바뀐다 — 같은 입력에 같은 주수다.
    if (open.kind === 'ok' && closed.kind === 'ok') {
      expect(closed.qty).toBe(open.qty)
      // ★[100%] 라 요율 사정 한 줄은 양쪽에 있다(조각 ⓟ¹ᵐ²ᶠ¹) — 여기서 세는 것은
      //   **장 마감 사정**이 장중에는 한 글자도 안 붙는다는 것이다.
      expect(open.basisNote).toBe(STOCK_FEE_SCOPE_NOTE)
      expect(closed.basisNote).toContain('장중 마지막으로 읽은')
      expect(closed.basisNote).toContain('장 마감 뒤에는 갱신되지 않습니다')
    }
  })

  it('장중(false)·표식 없음(null)에는 한 글자도 안 붙는다', () => {
    const a = stockPctQty({ ...buy, marketClosed: false })
    const b = stockPctQty({ ...buy, marketClosed: null })
    // ★요율 사정 한 줄은 [100%] 라 선다(조각 ⓟ¹ᵐ²ᶠ¹). 장 마감 사정만 안 붙는 것을 센다.
    if (a.kind === 'ok') expect(a.basisNote).toBe(STOCK_FEE_SCOPE_NOTE)
    if (b.kind === 'ok') expect(b.basisNote).toBe(STOCK_FEE_SCOPE_NOTE)
  })

  it('칸이 빠진 회가 우선이다 — 두 사유를 겹쳐 말하지 않는다', () => {
    const r = stockPctQty({ ...buy, unloadedReason: 'deposit_missing', depositUpdatedAt: 1_757_000_000_000, marketClosed: true })
    if (r.kind === 'ok') {
      expect(r.basisNote).toContain('그 뒤 응답에는 그 칸이 없었습니다')
      expect(r.basisNote).not.toContain('장중 마지막으로 읽은')
    }
  })

  it('★매도 갈래는 예수금이 기준이 아니다 — 한 글자도 안 바뀐다★', () => {
    const r = stockPctQty({ ...base, side: 'sell', pct: 100, price: 10_000, heldQty: 7, marketClosed: true })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      expect(r.qty).toBe('7')
      expect(r.basisNote).toBeUndefined()
    }
  })

  it('예수금을 못 읽은 회는 종전 문장 그대로다', () => {
    const r = stockPctQty({ ...buy, deposit: 0, depositLoaded: false, marketClosed: true })
    expect(r.kind).toBe('notice')
    if (r.kind === 'notice') expect(r.note).toContain('예수금을 아직 불러오지 못했습니다')
  })
})
