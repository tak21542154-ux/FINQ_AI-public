import { describe, it, expect } from 'vitest'
import { stockOrderBasis } from './stockOrderBasis'
import { NO_STOCK_NOTE, US_STOCK_BUY_NOTE, US_STOCK_SELL_NOTE } from './stockPctQty'
import { BALANCE_UNLOADED_NOTE, depositMarketClosedNote } from './balanceSummaryState'
import {
  DEPOSIT_FIELD_ORDERABLE,
  DEPOSIT_FIELD_UNNAMED_LABEL,
  DEPOSIT_FIELD_UNNAMED_NOTE,
} from './depositFieldTrust'

const base = {
  side: 'buy' as const,
  hasStock: true,
  isUsStock: false,
  deposit: 0,
  depositLoaded: false,
  // 새 브리지가 붙은 계좌 — 이름표가 함께 온다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹).
  depositField: DEPOSIT_FIELD_ORDERABLE as string | null,
  heldQty: null as number | null,
}

describe('stockOrderBasis — 매수', () => {
  it('예수금을 한 번도 못 받았으면 0원이라 말하지 않는다(§178)', () => {
    const r = stockOrderBasis({ ...base, deposit: 0, depositLoaded: false })
    expect(r.value).toBe('— 원')
    expect(r.known).toBe(false)
    expect(r.note).toBe(BALANCE_UNLOADED_NOTE)
  })

  it('못 읽은 사정을 알면 그 사정에 맞는 문장을 낸다', () => {
    const r = stockOrderBasis({ ...base, depositLoaded: false, unloadedReason: 'not_connected' })
    expect(r.note).toContain('로그인')
  })

  it('읽어서 정말 0원이면 0원이라고 말한다', () => {
    const r = stockOrderBasis({ ...base, deposit: 0, depositLoaded: true })
    expect(r.value).toBe('0 원')
    expect(r.known).toBe(true)
    expect(r.note).toBeNull()
  })

  it('예수금을 천단위로 그린다', () => {
    const r = stockOrderBasis({ ...base, deposit: 12345678, depositLoaded: true })
    expect(r.value).toBe('12,345,678 원')
    expect(r.label).toBe('매수가능 (예수금)')
  })

  it('소수 예수금은 올려 그리지 않는다 — 없는 돈이 생기면 안 된다', () => {
    const r = stockOrderBasis({ ...base, deposit: 10999.9, depositLoaded: true })
    expect(r.value).toBe('10,999 원')
  })

  it('해외주식은 원화 예수금을 기준이라 말하지 않는다 — % 버튼과 같은 문장', () => {
    const r = stockOrderBasis({ ...base, isUsStock: true, deposit: 999, depositLoaded: true })
    expect(r.value).toBe('— 원')
    expect(r.note).toBe(US_STOCK_BUY_NOTE)
  })
})

describe('stockOrderBasis — 예수금의 이름표(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹)', () => {
  const loaded = { ...base, deposit: 10_000_000, depositLoaded: true }

  it('이름표가 없으면(옛 브리지) 「매수가능」이라 부르지 않는다', () => {
    const r = stockOrderBasis({ ...loaded, depositField: null })
    expect(r.label).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(r.label).not.toContain('매수가능')
  })

  it('★숫자를 지우지 않는다★ 이름을 몰라도 받은 값은 그대로 보여 준다', () => {
    const r = stockOrderBasis({ ...loaded, depositField: null })
    expect(r.value).toBe('10,000,000 원')
    expect(r.known).toBe(true)
  })

  it('무엇을 하면 되는지 함께 낸다 — 브리지 최신 설치', () => {
    const r = stockOrderBasis({ ...loaded, depositField: null })
    expect(r.note).toBe(DEPOSIT_FIELD_UNNAMED_NOTE)
    expect(r.note).toContain('최신')
  })

  it('빈 문자열도 이름표가 아니다', () => {
    expect(stockOrderBasis({ ...loaded, depositField: '' }).label).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
  })

  it('모르는 이름이면 받은 말을 그대로 옮긴다 — 바꿔 부르지 않는다', () => {
    const r = stockOrderBasis({ ...loaded, depositField: '추정예탁자산' })
    expect(r.label).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(r.note).toContain('추정예탁자산')
  })

  it('이름표가 「주문가능금액」이면 종전 그대로다 — 한 줄도 더 붙지 않는다', () => {
    const r = stockOrderBasis({ ...loaded, depositField: DEPOSIT_FIELD_ORDERABLE })
    expect(r.label).toBe('매수가능 (예수금)')
    expect(r.note).toBeNull()
  })

  it('아직 못 읽은 값에는 이름표 이야기를 꺼내지 않는다 — 사정은 하나만 말한다', () => {
    const r = stockOrderBasis({ ...base, depositLoaded: false, depositField: null })
    expect(r.value).toBe('— 원')
    expect(r.note).toBe(BALANCE_UNLOADED_NOTE)
  })

  it('매도 갈래는 예수금을 안 쓴다 — 이름표가 없어도 문장이 안 바뀐다', () => {
    const r = stockOrderBasis({
      ...base, side: 'sell', depositField: null, heldQty: 10, depositLoaded: true,
    })
    expect(r.label).toBe('보유')
    expect(r.note).toBeNull()
  })
})

describe('stockOrderBasis — 매도', () => {
  const sell = { ...base, side: 'sell' as const }

  it('잔고를 못 읽었으면 보유 0주라 말하지 않는다(§178)', () => {
    const r = stockOrderBasis({ ...sell, heldQty: null, unloadedReason: 'bridge_down' })
    expect(r.value).toBe('— 주')
    expect(r.known).toBe(false)
    expect(r.note).toContain('브리지 프로그램')
  })

  it('읽어서 0주면 0주라고 말한다', () => {
    const r = stockOrderBasis({ ...sell, heldQty: 0 })
    expect(r.value).toBe('0 주')
    expect(r.known).toBe(true)
    expect(r.label).toBe('보유')
  })

  it('매매가능수량이 안 왔으면 보유 주수를 그대로 낸다', () => {
    const r = stockOrderBasis({ ...sell, heldQty: 10, sellableQty: null })
    expect(r.label).toBe('보유')
    expect(r.value).toBe('10 주')
    expect(r.note).toBeNull()
  })

  it('묶인 주수가 있으면 % 버튼과 같은 기준(매도가능)을 그린다', () => {
    const r = stockOrderBasis({ ...sell, heldQty: 10, sellableQty: 3 })
    expect(r.label).toBe('매도가능')
    expect(r.value).toBe('3 주')
    expect(r.note).toContain('보유 10주')
  })

  it('매매가능 = 보유면 군말을 붙이지 않는다', () => {
    const r = stockOrderBasis({ ...sell, heldQty: 10, sellableQty: 10 })
    expect(r.label).toBe('매도가능')
    expect(r.note).toBeNull()
  })

  it('매매가능이 보유보다 크게 와도 보유를 넘겨 그리지 않는다', () => {
    const r = stockOrderBasis({ ...sell, heldQty: 5, sellableQty: 99 })
    expect(r.value).toBe('5 주')
  })

  it('종목을 안 골랐으면 기준이 없다고 말한다', () => {
    const r = stockOrderBasis({ ...sell, hasStock: false, heldQty: 7 })
    expect(r.value).toBe('— 주')
    expect(r.note).toBe(NO_STOCK_NOTE)
  })

  it('해외주식 매도는 키움 보유목록이 기준이 못 된다 — % 버튼과 같은 문장', () => {
    const r = stockOrderBasis({ ...sell, isUsStock: true, heldQty: 0 })
    expect(r.value).toBe('— 주')
    expect(r.note).toBe(US_STOCK_SELL_NOTE)
  })
})

describe('예수금 칸만 안 온 응답 — 「잔고를 못 읽었다」고 하지 않는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗′)', () => {
  it('★보유종목이 떠 있는 화면에서 잔고를 못 읽었다고 말하지 않는다★', () => {
    // `/balance` 가 `{ok:true, holdings:[…]}` 를 주면서 `deposit` 키만 빠뜨린 회다
    // (`bridge_server.py:330~333` → `balance_cache.py:69`). `depositLoaded` 만 false 고
    // 보유목록은 들어와 있다.
    const b = stockOrderBasis({
      side: 'buy', hasStock: true, isUsStock: false,
      deposit: 0, depositLoaded: false, heldQty: 10,
      unloadedReason: 'deposit_missing',
    })
    expect(b.known).toBe(false)
    expect(b.value).toBe('— 원')
    expect(b.note).toBe(
      '증권사 잔고는 읽었지만 그 응답에 예수금(주문가능금액) 칸이 없었습니다 — 증권사의 예수금 조회 응답을 기다리는 중입니다.',
    )
    expect(b.note).not.toContain('잔고를 아직 읽지 못했습니다')
    expect(b.note).not.toContain('연결을 확인')
  })

  it('사정을 모르는 갈래는 종전 문구 그대로다', () => {
    const b = stockOrderBasis({
      side: 'buy', hasStock: true, isUsStock: false,
      deposit: 0, depositLoaded: false, heldQty: 10,
    })
    expect(b.note).toBe('잔고를 아직 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요.')
  })
})


// ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″ ──
// 예수금을 한 번 읽어 둔 뒤 **그 칸만 빠진 응답**이 온 회. 종전에는 화면이 직전 회의
// 숫자를 「매수가능 (예수금)」이라 말없이 계속 찍었다 — 그 사이 30초 동안(브리지에
// 자동 주기 refresh 가 없다) 같은 응답이 반복되는 것을 소스에서 셌다.
describe('stockOrderBasis — 값은 읽었는데 최신 응답에만 예수금 칸이 빠진 회', () => {
  const AT = new Date(2026, 0, 2, 9, 5, 30).getTime()

  it('숫자를 지우지 않는다 — 지우면 고객은 프로그램이 고장 난 줄 안다', () => {
    const r = stockOrderBasis({
      ...base, deposit: 1_234_567, depositLoaded: true,
      unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r.value).toBe('1,234,567 원')
    expect(r.known).toBe(true)
    expect(r.label).toBe('매수가능 (예수금)')
  })

  it('언제 기준인지 말한다 — 옛 값을 지금 값처럼 두지 않는다(§178)', () => {
    const r = stockOrderBasis({
      ...base, deposit: 1_234_567, depositLoaded: true,
      unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r.note).toContain('09:05 기준')
    expect(r.note).toContain('증권사의 예수금 조회 응답을 기다리는 중입니다.')
  })

  it('연결을 확인하라고 하지 않는다 — 브리지도 로그인도 멀쩡하다', () => {
    const r = stockOrderBasis({
      ...base, deposit: 100, depositLoaded: true,
      unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r.note).not.toContain('연결을 확인')
  })

  it('이름표까지 못 믿는 계좌면 두 사실을 **둘 다** 낸다', () => {
    const r = stockOrderBasis({
      ...base, deposit: 100, depositLoaded: true, depositField: null,
      unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r.label).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(r.note).toContain('09:05 기준')
    expect(r.note).toContain(DEPOSIT_FIELD_UNNAMED_NOTE)
  })

  it('시각을 모르면 지어내지 않는다', () => {
    const r = stockOrderBasis({
      ...base, deposit: 100, depositLoaded: true, unloadedReason: 'deposit_missing',
    })
    expect(r.note).not.toContain('기준입니다')
    expect(r.note).toContain('예수금(주문가능금액) 칸이 없었습니다')
  })

  it('그 칸이 온 회에는 아무 말도 더 하지 않는다 — 종전과 같다', () => {
    const r = stockOrderBasis({
      ...base, deposit: 100, depositLoaded: true, unloadedReason: null, depositUpdatedAt: AT,
    })
    expect(r.note).toBeNull()
  })

  it('매도 기준은 이 사정과 무관하다 — 예수금이 기준이 아니다', () => {
    const r = stockOrderBasis({
      ...base, side: 'sell', heldQty: 10, depositLoaded: true,
      unloadedReason: 'deposit_missing', depositUpdatedAt: AT,
    })
    expect(r.value).toBe('10 주')
    expect(r.note).toBeNull()
  })
})

describe('stockOrderBasis — 장 마감 뒤 예수금(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)', () => {
  const loaded = { ...base, deposit: 1_000_000, depositLoaded: true }

  it('★장이 마감되면 숫자는 그대로 두고 언제 것인지 말한다★', () => {
    const r = stockOrderBasis({ ...loaded, marketClosed: true })
    // 값을 지우지 않는다 — 지우면 고객은 프로그램이 고장 난 줄 안다.
    expect(r.value).toBe('1,000,000 원')
    expect(r.known).toBe(true)
    expect(r.note).toBe(depositMarketClosedNote())
    expect(r.note).toContain('장중 마지막으로 읽은 값')
    expect(r.note).toContain('다음 장이 시작되면')
  })

  it('★시각을 말하지 않는다(§178)★ 이 회에도 setDeposit 은 매초 돌아 시각이 지금으로 갱신된다', () => {
    const r = stockOrderBasis({ ...loaded, marketClosed: true, depositUpdatedAt: 1_757_000_000_000 })
    expect(r.note).not.toMatch(/\d{2}:\d{2} 기준/)
  })

  it('장중(false)·표식 없음(null)에는 한 글자도 안 붙는다', () => {
    expect(stockOrderBasis({ ...loaded, marketClosed: false }).note).toBeNull()
    expect(stockOrderBasis({ ...loaded, marketClosed: null }).note).toBeNull()
    expect(stockOrderBasis({ ...loaded }).note).toBeNull()
  })

  it('예수금 칸이 빠진 회와 겹치면 「기다리는 중」이 아니라 「다음 장」이라고 말한다', () => {
    const r = stockOrderBasis({
      ...loaded, unloadedReason: 'deposit_missing', depositUpdatedAt: 1_757_000_000_000, marketClosed: true,
    })
    expect(r.note).toContain('예수금(주문가능금액) 칸이 없었습니다')
    expect(r.note).toContain('기준입니다')
    expect(r.note).toContain('다음 장이 시작되면')
    // 마감 뒤에는 아무리 기다려도 그 회에는 오지 않는다 — 틀린 지시를 하지 않는다.
    expect(r.note).not.toContain('기다리는 중입니다')
  })

  it('이름표를 못 믿는 계좌면 두 사실을 둘 다 낸다', () => {
    const r = stockOrderBasis({ ...loaded, depositField: null, marketClosed: true })
    expect(r.label).toBe(DEPOSIT_FIELD_UNNAMED_LABEL)
    expect(r.note).toContain('장중 마지막으로 읽은 값')
    expect(r.note).toContain(DEPOSIT_FIELD_UNNAMED_NOTE)
  })

  it('★매도 갈래는 예수금이 기준이 아니다 — 한 글자도 안 바뀐다★', () => {
    const r = stockOrderBasis({ ...loaded, side: 'sell', heldQty: 10, marketClosed: true })
    expect(r.value).toBe('10 주')
    expect(r.note).toBeNull()
  })

  it('값을 아직 못 읽은 회는 종전 문장 그대로다', () => {
    const r = stockOrderBasis({ ...base, depositLoaded: false, marketClosed: true })
    expect(r.value).toBe('— 원')
    expect(r.note).toBe(BALANCE_UNLOADED_NOTE)
  })
})
