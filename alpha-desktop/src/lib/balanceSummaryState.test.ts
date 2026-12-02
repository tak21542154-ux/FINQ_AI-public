import { describe, it, expect } from 'vitest'
import {
  balanceSummaryState,
  balanceUnloadedActionNote,
  balanceUnloadedNote,
  BALANCE_UNLOADED_NOTE,
  depositCarriedOverNote,
  depositCarriedOverQtyNote,
  balanceFreshnessState,
  POSITIONS_MARKET_CLOSED_LABEL,
  POSITIONS_MARKET_CLOSED_NOTE,
  MARKET_CLOSED_ACTION,
  MARKET_CLOSED_LABEL,
  ordersFreshnessState,
  ORDERS_MARKET_CLOSED_NOTE,
  POSITIONS_PRE_OPEN_NOTE,
} from './balanceSummaryState'
import { freshnessState, STALE_AFTER_MS } from './dataFreshness'

describe('balanceSummaryState', () => {
  it('브리지가 한 번도 응답하지 않았으면 요약 수치를 그리지 않는다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 0 })
    expect(s.kind).toBe('unloaded')
    expect(s.showStats).toBe(false)
  })

  it('못 읽은 상태에서는 무엇을 해야 값이 나오는지 안내한다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 0 })
    expect(s.note).toContain('브리지')
  })

  it('읽었지만 보유 종목이 0 이면 "없다" 로 말한다 — 못 읽은 것과 다른 문구', () => {
    const s = balanceSummaryState({ loaded: true, positionCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.showStats).toBe(false)
    expect(s.note).not.toBe(balanceSummaryState({ loaded: false, positionCount: 0 }).note)
  })

  it('보유 종목이 있으면 요약을 그리고 안내 문구는 내지 않는다', () => {
    const s = balanceSummaryState({ loaded: true, positionCount: 3 })
    expect(s.kind).toBe('ready')
    expect(s.showStats).toBe(true)
    expect(s.note).toBeNull()
  })

  it('★플래그보다 데이터가 우선★ 종목이 들어와 있으면 loaded 가 false 여도 그린다', () => {
    // 스토어를 다른 경로로 채우는 코드가 생겨도 실제 보유분을 숨기면 안 된다.
    const s = balanceSummaryState({ loaded: false, positionCount: 2 })
    expect(s.kind).toBe('ready')
    expect(s.showStats).toBe(true)
  })
  // ── '못 읽음' 안의 세 가지 사정 ──────────────────────────────────────────────
  // 고객이 해야 할 일이 저마다 다르다: 프로그램 켜기 / 증권사 로그인 / 그냥 기다리기.

  it('사정을 모르면 종전 문구 그대로다 — 없는 원인을 만들지 않는다(§178)', () => {
    expect(balanceSummaryState({ loaded: false, positionCount: 0 }).note).toBe(BALANCE_UNLOADED_NOTE)
    expect(balanceSummaryState({ loaded: false, positionCount: 0, unloadedReason: null }).note)
      .toBe(BALANCE_UNLOADED_NOTE)
  })

  it('세 사정의 문구가 서로 다르다 — 같은 말이면 구분한 의미가 없다', () => {
    const notes = (['bridge_down', 'not_connected', 'no_data'] as const).map(
      (r) => balanceSummaryState({ loaded: false, positionCount: 0, unloadedReason: r }).note,
    )
    expect(new Set(notes).size).toBe(3)
    for (const n of notes) expect(n).toBeTruthy()
  })

  it('브리지 미실행 — 프로그램을 켜라고 말한다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 0, unloadedReason: 'bridge_down' })
    expect(s.kind).toBe('unloaded')
    expect(s.showStats).toBe(false)
    expect(s.note).toContain('실행')
  })

  it('브리지는 떴는데 증권사 미로그인 — 로그인하라고 말한다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 0, unloadedReason: 'not_connected' })
    expect(s.note).toContain('로그인')
  })

  it('★연결은 정상이고 응답만 안 왔으면 기다리라고 말한다★ 연결을 다시 확인시키지 않는다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 0, unloadedReason: 'no_data' })
    expect(s.note).toContain('기다리는 중')
    // 이미 정상인 연결을 반복 확인시키던 것이 이 조각이 고친 결함이다.
    expect(s.note).not.toContain('확인해주세요')
  })

  it('사정이 무엇이든 보유분이 들어와 있으면 안내가 아니라 요약을 그린다', () => {
    const s = balanceSummaryState({ loaded: false, positionCount: 2, unloadedReason: 'bridge_down' })
    expect(s.kind).toBe('ready')
    expect(s.note).toBeNull()
  })

  it('읽었고 보유 0 이면 사정이 남아 있어도 "없다" 가 이긴다', () => {
    const s = balanceSummaryState({ loaded: true, positionCount: 0, unloadedReason: 'no_data' })
    expect(s.kind).toBe('empty')
    expect(s.note).toContain('보유 종목이 없습니다')
  })
})

describe('balanceUnloadedNote / balanceUnloadedActionNote — 토막을 나눠도 문장은 그대로다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗)', () => {
  it('★붙인 문장이 종전과 한 글자도 다르지 않다★', () => {
    // 잔고 탭·주문패널 기준 상자가 그리는 그 문장이다 — 토막을 나눈 것이 화면에
    // 새어 나오면 안 된다.
    expect(BALANCE_UNLOADED_NOTE).toBe('잔고를 아직 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요.')
    expect(balanceUnloadedNote(null)).toBe(BALANCE_UNLOADED_NOTE)
    expect(balanceUnloadedNote('bridge_down'))
      .toBe('잔고를 아직 읽지 못했습니다 — 키움 브리지 프로그램이 실행 중인지 확인해주세요.')
    expect(balanceUnloadedNote('not_connected'))
      .toBe('키움 브리지는 실행 중이지만 증권사에 로그인되어 있지 않습니다 — 브리지 창에서 로그인해주세요.')
    expect(balanceUnloadedNote('no_data'))
      .toBe('키움 브리지에 연결됐습니다 — 증권사의 잔고 조회 응답을 기다리는 중입니다.')
  })

  it('뒤 토막은 전문의 끝과 같은 글자다 — 어휘가 두 벌이 되지 않는다', () => {
    for (const reason of ['bridge_down', 'not_connected', 'no_data', null] as const) {
      expect(balanceUnloadedNote(reason).endsWith(balanceUnloadedActionNote(reason))).toBe(true)
    }
  })

  it('★연결이 멀쩡한 사정에는 「확인하라」고 하지 않는다★', () => {
    expect(balanceUnloadedActionNote('no_data')).toBe('증권사의 잔고 조회 응답을 기다리는 중입니다.')
    expect(balanceUnloadedActionNote('no_data')).not.toContain('확인해')
  })
})

describe('deposit_missing — 「잔고는 읽었는데 예수금 칸만 안 온 응답」(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗′)', () => {
  // 근거는 브리지 소스다(추측 0건): `opw00001` 이 「주문가능금액」 칸을 못 읽으면
  // `_cache["balance"].pop("deposit")`(`bridge_server.py:330~333`), 뒤이은 `opw00018` 은
  // 보유목록만 얹는다(`balance_cache.py:69` 는 `deposit` 을 되살리지 않는다).
  // 그래서 `/balance` 가 `{ok:true, holdings:[…]}` 에 `deposit` 키만 없이 나간다.
  it('★「잔고를 못 읽었다」고 말하지 않는다 — 보유종목은 같은 화면에 떠 있다★', () => {
    const note = balanceUnloadedNote('deposit_missing')
    expect(note).toBe(
      '증권사 잔고는 읽었지만 그 응답에 예수금(주문가능금액) 칸이 없었습니다 — 증권사의 예수금 조회 응답을 기다리는 중입니다.',
    )
    expect(note).not.toContain('잔고를 아직 읽지 못했습니다')
  })

  it('★연결이 멀쩡하므로 「확인하라」고 하지 않는다★', () => {
    // 브리지도 키움도 붙어 있다 — 고칠 것이 없는 연결을 확인하러 보내면 틀린 지시다.
    expect(balanceUnloadedActionNote('deposit_missing')).toBe('증권사의 예수금 조회 응답을 기다리는 중입니다.')
    expect(balanceUnloadedActionNote('deposit_missing')).not.toContain('확인해')
  })

  it('뒤 토막은 전문의 끝과 같은 글자다 — 어휘가 두 벌이 되지 않는다', () => {
    expect(
      balanceUnloadedNote('deposit_missing').endsWith(balanceUnloadedActionNote('deposit_missing')),
    ).toBe(true)
  })

  it('네 사정의 문구가 서로 다르다 — 같은 말이면 갈래를 나눈 의미가 없다', () => {
    const notes = (['bridge_down', 'not_connected', 'no_data', 'deposit_missing'] as const).map(
      (r) => balanceUnloadedNote(r),
    )
    expect(new Set(notes).size).toBe(4)
  })

  it('★종전 네 갈래의 문장은 한 글자도 안 바뀐다★', () => {
    // 갈래를 하나 더한다고 잔고 탭·상자의 종전 화면이 움직이면 안 된다.
    expect(balanceUnloadedNote(null)).toBe('잔고를 아직 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요.')
    expect(balanceUnloadedNote('bridge_down'))
      .toBe('잔고를 아직 읽지 못했습니다 — 키움 브리지 프로그램이 실행 중인지 확인해주세요.')
    expect(balanceUnloadedNote('not_connected'))
      .toBe('키움 브리지는 실행 중이지만 증권사에 로그인되어 있지 않습니다 — 브리지 창에서 로그인해주세요.')
    expect(balanceUnloadedNote('no_data'))
      .toBe('키움 브리지에 연결됐습니다 — 증권사의 잔고 조회 응답을 기다리는 중입니다.')
  })
})


// ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″ — 예수금을 한 번 읽어 둔 뒤 그 칸만 빠진 회 ──
describe('depositCarriedOverNote / depositCarriedOverQtyNote', () => {
  // 2026-01-02 09:05 KST 로컬 시각. `hhmm` 은 로컬 시:분을 쓰므로 로컬로 만든다.
  const AT = new Date(2026, 0, 2, 9, 5, 30).getTime()

  it('값이 언제 기준인지 말한다 — 숫자를 지우라고 하지 않는다', () => {
    const note = depositCarriedOverNote(AT)
    expect(note).toContain('09:05 기준')
    expect(note).toContain('예수금(주문가능금액) 칸이 없었습니다')
    // 뒤 토막은 `deposit_missing` 의 것 그대로 — 연결을 확인하라고 하지 않는다.
    expect(note).toContain('증권사의 예수금 조회 응답을 기다리는 중입니다.')
    expect(note).not.toContain('연결을 확인')
  })

  it('시각을 모르면 지어내지 않고 종전 문장 그대로다(§178)', () => {
    expect(depositCarriedOverNote(null)).toBe(balanceUnloadedNote('deposit_missing'))
  })

  it('% 버튼 줄은 진단을 되풀이하지 않고 무엇으로 셌는지만 말한다', () => {
    const note = depositCarriedOverQtyNote('예수금', AT)
    expect(note).toBe('이 수량은 09:05 기준 예수금으로 계산했습니다 — 그 뒤 응답에는 그 칸이 없었습니다.')
    // 상자가 이미 말한 진단(앞 토막)을 여기서 또 말하지 않는다.
    expect(note).not.toContain('증권사 잔고는 읽었지만')
  })

  it('이름을 확인 못 한 값이면 그 이름을 그대로 받아 쓴다 — 「예수금」이라 단정하지 않는다', () => {
    const note = depositCarriedOverQtyNote('증권사 잔고 (항목 미확인)', AT)
    expect(note).toContain('증권사 잔고 (항목 미확인)으로 계산했습니다')
    expect(note).not.toContain('예수금으로')
  })

  it('시각을 모르면 「이전에 읽은」이라고만 한다', () => {
    expect(depositCarriedOverQtyNote('예수금', null)).toContain('이전에 읽은 예수금으로')
  })
})

// ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁗ — 장 마감 뒤 잔고 탭의 「기준」 줄 ────────────────────────
describe('balanceFreshnessState — 장 마감 뒤에는 시각을 말하지 않는다', () => {
  // 09:05 에 읽었고 지금은 그로부터 10초 뒤(=폴링은 멀쩡히 돌고 있다).
  const READ_AT = new Date(2026, 8, 4, 9, 5, 30).getTime()
  const NOW = READ_AT + 10_000

  it('★이 회차가 고친 것★ 마감 표식이 true 면 시각 대신 사정을 말한다', () => {
    const s = balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: true })
    expect(s.label).toBe(POSITIONS_MARKET_CLOSED_LABEL)
    // 매초 갱신되는 거짓 시각을 찍지 않는다(§178).
    expect(s.label).not.toContain('기준')
    expect(s.label).not.toMatch(/\d{2}:\d{2}/)
    expect(s.note).toBe(POSITIONS_MARKET_CLOSED_NOTE)
  })

  it('할 일은 예수금 쪽과 같은 한 벌이다 — 두 벌로 갈리지 않는다', () => {
    expect(POSITIONS_MARKET_CLOSED_NOTE).toContain(MARKET_CLOSED_ACTION)
    // 「기다리세요」가 아니다 — 브리지가 TR 을 안 내보내므로 그 회에는 영영 안 온다.
    expect(POSITIONS_MARKET_CLOSED_NOTE).not.toContain('기다')
  })

  it('★값을 숨기지 않는다★ 이 판정은 문구만 낸다 — 보유목록을 지우라고 하지 않는다', () => {
    const s = balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: true })
    expect(s.kind).toBe('stale')
    expect(Object.keys(s).sort()).toEqual(['kind', 'label', 'note'])
  })

  it('장중이면 종전 그대로다 — 한 글자도 바뀌지 않는다', () => {
    expect(balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: false }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
  })

  it('★표식이 없는 옛 브리지(null)도 종전 그대로다 — 「장중이다」라고 단정하지 않는다★', () => {
    expect(balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: null }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
    expect(balanceFreshnessState({ updatedAt: READ_AT, now: NOW }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
  })

  it('한 번도 못 읽었으면 아무 말도 하지 않는다 — balanceSummaryState 가 이미 말한다', () => {
    const s = balanceFreshnessState({ updatedAt: null, now: NOW, marketClosed: true })
    expect(s.kind).toBe('unknown')
    expect(s.label).toBeNull()
  })

  it('★폴링까지 멈춘 회는 마감 탓으로 돌리지 않는다★ 그때 할 일은 연결 확인이다', () => {
    // 마감 표식은 마지막으로 성공한 응답의 것이라 브리지가 죽은 뒤에도 true 로 남는다.
    const stalled = { updatedAt: READ_AT, now: READ_AT + STALE_AFTER_MS + 1_000 }
    const s = balanceFreshnessState({ ...stalled, marketClosed: true })
    expect(s).toEqual(freshnessState(stalled))
    expect(s.note).toContain('키움 브리지 연결을 확인해주세요')
    expect(s.label).toContain('기준')
  })
})

// ── 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁵ — 장 마감 뒤 체결/미체결/수익현황 탭의 「기준」 줄 ──────────
describe('ordersFreshnessState — 체결내역도 마감 뒤에는 시각을 말하지 않는다', () => {
  const READ_AT = new Date(2026, 8, 4, 9, 5, 30).getTime()
  const NOW = READ_AT + 10_000

  it('★이 회차가 고친 것★ 마감 표식이 true 면 시각 대신 사정을 말한다', () => {
    const s = ordersFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: true })
    expect(s.label).toBe(MARKET_CLOSED_LABEL)
    // `setOrders` 가 1초마다 도는 탓에 매초 갱신되는 거짓 시각을 찍지 않는다(§178).
    expect(s.label).not.toContain('기준')
    expect(s.label).not.toMatch(/\d{2}:\d{2}/)
    expect(s.note).toBe(ORDERS_MARKET_CLOSED_NOTE)
  })

  it('★라벨은 잔고 탭과 같은 한 벌이다★ 같은 화면의 두 표가 다른 말을 하면 안 된다', () => {
    expect(MARKET_CLOSED_LABEL).toBe(POSITIONS_MARKET_CLOSED_LABEL)
  })

  it('★뒤 토막은 잔고 것을 그대로 옮기지 않는다★ 이 표들에 「입출금」은 없다', () => {
    expect(ORDERS_MARKET_CLOSED_NOTE).not.toContain('입출금')
    expect(POSITIONS_MARKET_CLOSED_NOTE).toContain('입출금')
  })

  it('★「체결은 반영되지 않았습니다」라고 단정하지 않는다★ 실시간 체잔은 게이트 밖이다', () => {
    // `useBridgeWS` → `mergeLiveOrders` → `setOrders` 로 마감 뒤에도 들어올 수 있다.
    expect(ORDERS_MARKET_CLOSED_NOTE).not.toContain('체결은 반영되지')
    // 우리가 확실히 아는 것만 말한다 — 증권사에 다시 묻지 않았다.
    expect(ORDERS_MARKET_CLOSED_NOTE).toContain('증권사에 다시 묻지 않았습니다')
  })

  it('★이중주문을 막는 말이 들어 있다★ 다른 경로 주문이 빠질 수 있음을 알린다', () => {
    expect(ORDERS_MARKET_CLOSED_NOTE).toContain('HTS')
    expect(ORDERS_MARKET_CLOSED_NOTE).toContain('정정·취소')
  })

  it('할 일은 잔고·예수금과 같은 한 벌이다 — 「기다리세요」가 아니다', () => {
    expect(ORDERS_MARKET_CLOSED_NOTE).toContain(MARKET_CLOSED_ACTION)
    expect(ORDERS_MARKET_CLOSED_NOTE).not.toContain('기다')
  })

  it('★목록을 지우라고 하지 않는다★ 이 판정은 문구만 낸다', () => {
    const s = ordersFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: true })
    expect(s.kind).toBe('stale')
    expect(Object.keys(s).sort()).toEqual(['kind', 'label', 'note'])
  })

  it('장중이면 종전 그대로다 — 한 글자도 바뀌지 않는다', () => {
    expect(ordersFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: false }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
  })

  it('★표식이 없는 옛 브리지(null)도 종전 그대로다★', () => {
    expect(ordersFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: null }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
    expect(ordersFreshnessState({ updatedAt: READ_AT, now: NOW }))
      .toEqual(freshnessState({ updatedAt: READ_AT, now: NOW }))
  })

  it('한 번도 못 읽었으면 아무 말도 하지 않는다 — orderListState 가 이미 말한다', () => {
    const s = ordersFreshnessState({ updatedAt: null, now: NOW, marketClosed: true })
    expect(s.kind).toBe('unknown')
    expect(s.label).toBeNull()
    expect(s.note).toBeNull()
  })

  it('★폴링까지 멈춘 회는 마감 탓으로 돌리지 않는다★ 그때 할 일은 연결 확인이다', () => {
    const stalled = { updatedAt: READ_AT, now: READ_AT + STALE_AFTER_MS + 1_000 }
    const s = ordersFreshnessState({ ...stalled, marketClosed: true })
    expect(s).toEqual(freshnessState(stalled))
    expect(s.note).toContain('키움 브리지 연결을 확인해주세요')
    expect(s.label).toContain('기준')
  })

  it('★잔고 판정과 갈래가 어긋나지 않는다★ 같은 입력이면 같은 kind 다', () => {
    for (const mc of [true, false, null] as const) {
      for (const at of [READ_AT, null]) {
        const o = ordersFreshnessState({ updatedAt: at, now: NOW, marketClosed: mc })
        const b = balanceFreshnessState({ updatedAt: at, now: NOW, marketClosed: mc })
        expect(o.kind).toBe(b.kind)
      }
    }
  })
})

describe('balanceFreshnessState — 개장 전은 마감과 다른 회다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ¹)', () => {
  const READ_AT = new Date('2026-09-07T08:50:00+09:00').getTime()
  const NOW = READ_AT + 3_000
  const preOpen = { updatedAt: READ_AT, now: NOW, marketClosed: false, marketSession: 'pre_open' as const }

  it('★기준시각을 지우지 않는다★ 개장 전에는 TR 이 단락되지 않아 정말로 방금 읽었다', () => {
    const s = balanceFreshnessState(preOpen)
    expect(s.kind).toBe('fresh')
    expect(s.label).toBe(freshnessState({ updatedAt: READ_AT, now: NOW }).label)
    expect(s.label).not.toBe(POSITIONS_MARKET_CLOSED_LABEL)
  })

  it('시세에서 나오는 칸만 직전 정규장 값이라고 밝힌다', () => {
    const s = balanceFreshnessState(preOpen)
    expect(s.note).toBe(POSITIONS_PRE_OPEN_NOTE)
    expect(s.note).toContain('정규장이 아직 시작되지 않았습니다')
    expect(s.note).toContain('보유수량·매입가는 지금 값이지만')
    expect(s.note).toContain('평가금액·평가손익·수익률')
  })

  it('★새 어휘를 짓지 않았다★ 뒤 토막은 예수금·잔고가 쓰는 그 한 벌 그대로다', () => {
    expect(POSITIONS_PRE_OPEN_NOTE.endsWith(MARKET_CLOSED_ACTION)).toBe(true)
  })

  it('★마감이 켜져 있으면 마감을 앞세운다★ 호가 이름표와 같은 우선순위다', () => {
    const s = balanceFreshnessState({ ...preOpen, marketClosed: true })
    expect(s.label).toBe(POSITIONS_MARKET_CLOSED_LABEL)
    expect(s.note).toBe(POSITIONS_MARKET_CLOSED_NOTE)
  })

  it('장중·구간 미상(옛 브리지)에는 종전과 한 글자도 다르지 않다', () => {
    const base = freshnessState({ updatedAt: READ_AT, now: NOW })
    for (const ms of ['open', 'closed', null] as const) {
      expect(balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: false, marketSession: ms }))
        .toEqual(base)
    }
    expect(balanceFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: false })).toEqual(base)
  })

  it('한 번도 못 읽은 회·폴링이 멈춘 회에는 겹쳐 말하지 않는다', () => {
    expect(balanceFreshnessState({ ...preOpen, updatedAt: null }))
      .toEqual(freshnessState({ updatedAt: null, now: NOW }))
    const stalled = { updatedAt: READ_AT, now: READ_AT + STALE_AFTER_MS + 1_000 }
    expect(balanceFreshnessState({ ...stalled, marketClosed: false, marketSession: 'pre_open' }))
      .toEqual(freshnessState(stalled))
  })

  it('★체결·미체결·수익현황 세 탭은 개장 전에도 종전 그대로다★ 시세에서 나오는 칸이 없다', () => {
    const base = freshnessState({ updatedAt: READ_AT, now: NOW })
    expect(ordersFreshnessState({ updatedAt: READ_AT, now: NOW, marketClosed: false, marketSession: 'pre_open' }))
      .toEqual(base)
    expect(ORDERS_MARKET_CLOSED_NOTE).not.toBe(POSITIONS_PRE_OPEN_NOTE)
  })
})
