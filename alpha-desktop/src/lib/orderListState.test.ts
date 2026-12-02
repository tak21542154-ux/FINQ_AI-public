import { describe, it, expect } from 'vitest'
import {
  orderListState, orderListRowsScopeNote, ORDER_LIST_SCOPE_NOTE,
  orderListScopePanelFor,
  orderListFilledScopeText, orderListScopeText, ORDER_LIST_SCOPE_TAIL_OFFSITE,
} from './orderListState'
import { openOrdersTitle } from './coinOpenOrders'
import { EXECUTIONS_UNLOADED_NOTE } from './profitSummaryState'

describe('orderListState — 체결 탭', () => {
  it('체결내역을 못 읽었으면 "없다" 고 말하지 않고 무엇을 해야 하는지 말한다', () => {
    const s = orderListState({ tab: 'filled', loaded: false, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('unloaded')
    expect(s.note).toBe(EXECUTIONS_UNLOADED_NOTE)
  })

  it('읽었고 당일 체결이 없으면 미연결과 다른 말을 한다', () => {
    const s = orderListState({ tab: 'filled', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.note).not.toBe(EXECUTIONS_UNLOADED_NOTE)
    expect(s.note).toContain('없습니다')
  })

  it('체결이 있으면 빈 줄을 그리지 않는다', () => {
    const s = orderListState({ tab: 'filled', loaded: true, orderCount: 3, visibleCount: 3 })
    expect(s.kind).toBe('ready')
    expect(s.note).toBeNull()
  })

  // ★막는 쪽으로 틀리지 않는다★ 플래그가 안 켜졌어도 줄이 있으면 그대로 보여준다.
  it('플래그가 false 여도 줄이 있으면 빈 상태로 덮지 않는다', () => {
    expect(orderListState({ tab: 'filled', loaded: false, orderCount: 2, visibleCount: 2 }).kind).toBe('ready')
  })
})

describe('orderListState — 미체결 탭', () => {
  // 이 갈래가 이번 조각의 핵심이다. 미체결 0건과 못 읽음은 별개다.
  it('전량 체결된 날은 미체결이 0 이어도 "못 읽었다" 고 말하지 않는다', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 5, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.note).not.toBe(EXECUTIONS_UNLOADED_NOTE)
    expect(s.note).toContain('미체결')
  })

  it('플래그가 false 여도 체결이 들어와 있으면 읽은 것으로 본다', () => {
    const s = orderListState({ tab: 'pending', loaded: false, orderCount: 5, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.note).not.toBe(EXECUTIONS_UNLOADED_NOTE)
  })

  it('체결내역 자체를 못 읽었으면 체결 탭과 같은 말을 한다', () => {
    const pending = orderListState({ tab: 'pending', loaded: false, orderCount: 0, visibleCount: 0 })
    const filled = orderListState({ tab: 'filled', loaded: false, orderCount: 0, visibleCount: 0 })
    expect(pending.kind).toBe('unloaded')
    expect(pending.note).toBe(filled.note)
  })

  it('대기 주문이 있으면 빈 줄을 그리지 않는다', () => {
    expect(orderListState({ tab: 'pending', loaded: true, orderCount: 5, visibleCount: 2 }).note).toBeNull()
  })

  // 두 탭의 '없다' 문구가 같으면 미체결 탭이 체결내역까지 없다고 말하는 셈이 된다.
  it('두 탭의 빈 문구는 서로 다르다', () => {
    const filled = orderListState({ tab: 'filled', loaded: true, orderCount: 0, visibleCount: 0 }).note
    const pending = orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 }).note
    expect(filled).not.toBe(pending)
  })

  // 잔고(`/balance`)와 체결내역(`/executions`)은 따로 논다 — 잔고 탓으로 돌리면 거짓이 된다.
  it('미연결 문구가 잔고를 탓하지 않는다', () => {
    const note = orderListState({ tab: 'filled', loaded: false, orderCount: 0, visibleCount: 0 }).note ?? ''
    expect(note).toContain('체결내역')
    expect(note).not.toContain('잔고')
  })
})

// ★조각 ㋿¹⁹⁵ᵈ² — 「없습니다」가 어느 장부에서 없는 것인지★
// 이 표를 채우는 `setOrders` 호출부는 키움 브리지 둘뿐인데(`/executions` opt10076 ·
// 체잔 WS), 해외주식·코인·파생 주문은 `placeInstanceOrder` 로 가서 여기 안 뜬다.
// 범위를 안 밝히면 방금 낸 코인 주문이 안 보여 한 번 더 내게 된다(실자금 이중주문).
describe('orderListState — 재 본 장부의 범위', () => {
  it('조회해서 0건일 때 범위를 함께 말한다 (미체결 탭)', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.scopeNote).toBe(ORDER_LIST_SCOPE_NOTE)
  })

  it('전량 체결된 날(체결은 읽었고 미체결만 0)에도 범위를 말한다', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 5, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.scopeNote).toBe(ORDER_LIST_SCOPE_NOTE)
  })

  it('체결 탭이 0건일 때도 범위를 말한다', () => {
    const s = orderListState({ tab: 'filled', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('empty')
    expect(s.scopeNote).toBe(ORDER_LIST_SCOPE_NOTE)
  })

  // ★잰 것이 없으면 범위를 말할 것도 없다★ 못 읽은 화면에 '국내주식은 봤다' 로
  // 읽히는 줄을 붙이면 그것 자체가 거짓이 된다(§178).
  it('못 읽은 화면에는 범위를 붙이지 않는다', () => {
    const s = orderListState({ tab: 'pending', loaded: false, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('unloaded')
    expect(s.scopeNote).toBeNull()
  })

  it('그릴 줄이 있으면 범위를 붙이지 않는다', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 5, visibleCount: 2 })
    expect(s.kind).toBe('ready')
    expect(s.scopeNote).toBeNull()
  })

  // ★종전 문구는 글자 그대로 남는다★ 틀렸던 것은 「없습니다」가 아니라
  // 어느 장부에서 없는지 안 밝힌 것이다. 문구를 바꾸면 고객이 읽던 말이 사라진다.
  it('종전 「없습니다」 문구를 건드리지 않았다', () => {
    expect(orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 }).note)
      .toBe('연동된 계좌에 미체결 주문이 없습니다.')
    expect(orderListState({ tab: 'filled', loaded: true, orderCount: 0, visibleCount: 0 }).note)
      .toBe('연동된 계좌에 당일 체결내역이 없습니다.')
  })

  // 안 뜨는 자산군을 하나라도 빠뜨리면 그 고객에겐 여전히 거짓이다.
  it('범위 문구가 안 뜨는 자산군 셋을 모두 짚는다', () => {
    expect(ORDER_LIST_SCOPE_NOTE).toContain('해외주식')
    expect(ORDER_LIST_SCOPE_NOTE).toContain('코인')
    expect(ORDER_LIST_SCOPE_NOTE).toContain('파생')
    expect(ORDER_LIST_SCOPE_NOTE).toContain('국내주식')
  })
})

// ★조각 ㋿¹⁹⁵ᵈ²ᵃ — 줄이 **있을** 때도 재 본 장부를 말한다★
// 채워진 표는 빈 표보다 더 믿긴다. 국내주식 미체결 3건을 보면서 '주문 목록을 다
// 보고 있다' 로 읽으면, 방금 낸 코인 주문이 안 보여 한 번 더 내게 된다.
describe('orderListRowsScopeNote — 채워진 표의 범위', () => {
  it('미체결 줄이 있으면 어느 장부를 봤는지 말한다', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 5, visibleCount: 2 })
    expect(s.kind).toBe('ready')
    expect(orderListRowsScopeNote(s)).toBe(ORDER_LIST_SCOPE_NOTE)
  })

  it('체결 줄이 있어도 같은 말을 한다', () => {
    const s = orderListState({ tab: 'filled', loaded: true, orderCount: 3, visibleCount: 3 })
    expect(orderListRowsScopeNote(s)).toBe(ORDER_LIST_SCOPE_NOTE)
  })

  // ★같은 사실이 두 번 뜨면 안 된다★ 0건 갈래는 `state.scopeNote` 가 이미 말한다.
  it('0건일 때는 여기서 또 내지 않는다 — scopeNote 가 이미 말하고 있다', () => {
    const s = orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(s.scopeNote).toBe(ORDER_LIST_SCOPE_NOTE)
    expect(orderListRowsScopeNote(s)).toBeNull()
  })

  // ★잰 것이 없으면 범위를 말할 것도 없다★ '국내주식은 봤다' 로 읽히면 거짓이다(§178).
  it('못 읽은 화면에는 붙지 않는다', () => {
    const s = orderListState({ tab: 'filled', loaded: false, orderCount: 0, visibleCount: 0 })
    expect(s.kind).toBe('unloaded')
    expect(orderListRowsScopeNote(s)).toBeNull()
  })

  // ★0건일 때와 글자 그대로 같은 말이어야 한다★ 같은 사실을 두 문장으로 말하면
  // 둘 중 하나가 거짓이 된다.
  it('0건 갈래와 한 글자도 다르지 않다', () => {
    const rows = orderListState({ tab: 'pending', loaded: true, orderCount: 9, visibleCount: 4 })
    const empty = orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(orderListRowsScopeNote(rows)).toBe(empty.scopeNote)
  })

  // ★앞 회차가 만든 칸을 한 글자도 안 늘렸다★ `note` 대조로 갈래를 판정하던 자리를
  // 뒤집은 사고(㋿¹⁹⁵ᵈ)를 다시 낼 자리를 안 만들었다.
  it('줄이 있는 갈래의 note·scopeNote 는 여전히 둘 다 null 이다', () => {
    const s = orderListState({ tab: 'filled', loaded: true, orderCount: 2, visibleCount: 2 })
    expect(s.note).toBeNull()
    expect(s.scopeNote).toBeNull()
  })
})

// ── 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁰⁾ — 「여기엔 안 나옵니다」 뒤의 «어디서 보라» ──────────────
describe('orderListScopeText — 막다른 골목을 닫는다', () => {
  it('가리킬 칸이 없으면 바깥 앱을 말한다(빈손으로 보내지 않는다)', () => {
    const t = orderListScopeText(null)
    expect(t.startsWith(ORDER_LIST_SCOPE_NOTE)).toBe(true)
    expect(t.endsWith(ORDER_LIST_SCOPE_TAIL_OFFSITE)).toBe(true)
  })

  it('목록이 선 칸은 그 칸을 가리킨다 — 제목은 화면이 쓰는 함수로 짓는다', () => {
    const panel = orderListScopePanelFor({ kind: 'list', rows: [] }, 'crypto')
    expect(panel).toEqual({ kind: 'ready', title: openOrdersTitle('crypto') })
    expect(orderListScopeText(panel)).toContain(`아래 「${openOrdersTitle('crypto')}」 칸에서 확인하세요.`)
  })

  it('아직 답을 기다리는 칸은 «있다»고 하지 않고 기다리라고 말한다(§178)', () => {
    const panel = orderListScopePanelFor({ kind: 'loading' }, 'us_stock')
    expect(panel).toEqual({ kind: 'asking', title: openOrdersTitle('us_stock') })
    expect(orderListScopeText(panel)).toContain('지금 조회하고 있습니다.')
  })

  // ★못 물어본 회에 그 칸을 가리키면 고객을 빈손으로 보낸다★ 거기 서 있는 것은
  // 목록이 아니라 «사유 문장» 이다.
  it('idle·unknown 은 가리키지 않고 바깥 앱으로 보낸다', () => {
    expect(orderListScopePanelFor({ kind: 'idle' }, 'crypto')).toBeNull()
    expect(orderListScopePanelFor({ kind: 'unknown', note: '키가 없습니다' }, 'crypto')).toBeNull()
    expect(orderListScopeText(orderListScopePanelFor({ kind: 'idle' }, 'crypto')))
      .toBe(`${ORDER_LIST_SCOPE_NOTE} ${ORDER_LIST_SCOPE_TAIL_OFFSITE}`)
  })

  // ★앞부분은 한 글자도 안 바뀐다★ 0건 갈래·줄 있는 갈래가 같은 몸통을 쓴다.
  it('몸통은 0건 갈래의 scopeNote 와 한 글자도 다르지 않다', () => {
    const empty = orderListState({ tab: 'pending', loaded: true, orderCount: 0, visibleCount: 0 })
    expect(orderListScopeText(null).startsWith(empty.scopeNote ?? '')).toBe(true)
  })
})

// ── 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹¹⁾ — 「체결」 탭의 같은 막다른 골목 ──────────────────────
describe('orderListFilledScopeText — 「체결」 탭도 갈 곳을 말한다', () => {
  it('몸통은 미체결 탭과 한 글자도 다르지 않다', () => {
    expect(orderListFilledScopeText().startsWith(ORDER_LIST_SCOPE_NOTE)).toBe(true)
  })

  // ★아래 칸(`renderInstanceFills`)은 예약매매·코인 봇 체결만 읽는다★ 손으로 낸
  // 주문을 찾는 고객에게 그 칸을 가리키면 빈손으로 보낸다(§178).
  it('아래 칸을 가리키지 않고 언제나 바깥 앱으로 보낸다', () => {
    expect(orderListFilledScopeText()).toBe(
      `${ORDER_LIST_SCOPE_NOTE} ${ORDER_LIST_SCOPE_TAIL_OFFSITE}`,
    )
    expect(orderListFilledScopeText()).not.toContain('아래 「')
  })

  it('「…표시되지 않습니다.」 에서 끝나지 않는다(막다른 골목이 아니다)', () => {
    expect(orderListFilledScopeText().endsWith('표시되지 않습니다.')).toBe(false)
    expect(orderListFilledScopeText().endsWith(ORDER_LIST_SCOPE_TAIL_OFFSITE)).toBe(true)
  })
})
