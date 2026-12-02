/**
 * `applyLogsPage` — 「내 기록」 [더 보기] 가 다음에 보낼 `offset`.
 *
 * ★여기서 재는 것★ 겹친 줄을 거르는 표에서 `offset` 을 «거른 뒤 남은 줄 수» 로 보내면
 * 어긋남이 쌓여 끝내 [더 보기] 가 사라진다는 것, 그리고 «서버가 준 줄의 끝자리» 로
 * 보내면 쌓이지 않는다는 것. 가짜 응답이 아니라 **서버의 offset 페이징을 그대로
 * 흉내 낸 배열**로 잰다(§178 — 화면에 가짜 줄을 그리는 것이 아니라 계산을 재는 틀이다).
 */
import { describe, it, expect } from 'vitest'
import { applyLogsPage } from './logsPaging'
import { appendTradeLogs } from './tradeLogView'

type Row = { id: number }
const merge = (prev: Row[], incoming: Row[]) => appendTradeLogs(prev, incoming)

describe('applyLogsPage — 다음 offset 은 «서버가 준 줄의 끝자리» 다', () => {
  it('첫 쪽은 받은 줄 수가 그대로 다음 offset 이 된다', () => {
    const r = applyLogsPage({ prev: [{ id: 1 }], offset: 0, incoming: [{ id: 9 }, { id: 8 }], total: 10, merge })
    expect(r.served).toBe(2)
    // 첫 쪽은 이어 붙이지 않는다 — 필터가 바뀌어 다시 받은 것이다.
    expect(r.items).toEqual([{ id: 9 }, { id: 8 }])
  })

  it('겹친 줄을 걸러 한 줄만 늘어도 offset 은 «받은» 두 줄만큼 나아간다', () => {
    const r = applyLogsPage({
      prev: [{ id: 9 }, { id: 8 }], offset: 2, incoming: [{ id: 8 }, { id: 7 }], total: 10, merge,
    })
    expect(r.items.map((x) => x.id)).toEqual([9, 8, 7])   // 화면은 셋
    expect(r.served).toBe(4)                               // 서버는 넷을 줬다
  })

  it('기간·구분을 바꿔 다시 받으면(offset 0) 되돌리는 자리가 따로 없다', () => {
    const first = applyLogsPage({ prev: [], offset: 0, incoming: [{ id: 9 }], total: 5, merge })
    const more = applyLogsPage({ prev: first.items, offset: first.served, incoming: [{ id: 8 }], total: 5, merge })
    expect(more.served).toBe(2)
    const refiltered = applyLogsPage({ prev: more.items, offset: 0, incoming: [{ id: 3 }], total: 1, merge })
    expect(refiltered.served).toBe(1)
    expect(refiltered.items).toEqual([{ id: 3 }])
  })

  it('서버가 0줄을 주면 [더 보기] 를 접는다', () => {
    const r = applyLogsPage({ prev: [{ id: 9 }], offset: 1, incoming: [], total: 99, merge })
    expect(r.hasMore).toBe(false)
  })

  it('다 봤으면(total 에 닿았으면) 접는다', () => {
    const r = applyLogsPage({ prev: [{ id: 9 }], offset: 1, incoming: [{ id: 8 }], total: 2, merge })
    expect(r.hasMore).toBe(false)
  })

  it('아직 남았으면 [더 보기] 를 그린다', () => {
    const r = applyLogsPage({ prev: [{ id: 9 }], offset: 1, incoming: [{ id: 8 }], total: 50, merge })
    expect(r.hasMore).toBe(true)
  })

  it('받은 줄이 전부 겹친 줄이면 접는다 — offset 을 무시하는 서버를 만났을 때의 안전장치', () => {
    const r = applyLogsPage({
      prev: [{ id: 9 }, { id: 8 }], offset: 2, incoming: [{ id: 9 }, { id: 8 }], total: 99, merge,
    })
    expect(r.hasMore).toBe(false)
  })
})

/**
 * ★쌓이는가★ 서버의 offset 페이징을 그대로 흉내 낸다 — 쪽을 넘길 때마다 새 체결이
 * K 줄 머리에 붙고(`created_at desc` 라 id 가 큰 쪽이 머리), 서버는 그 순간의 목록에서
 * `[offset, offset+limit)` 을 잘라 준다.
 */
function runPaging(nextOffset: (held: number, served: number) => number, K: number, pages: number) {
  const LIMIT = 50
  let head = 1_000_000            // 다음에 붙을 새 체결의 id
  let rows: Row[] = Array.from({ length: 5000 }, (_, i) => ({ id: 5000 - i }))
  let held: Row[] = []
  let served = 0
  let refetched = 0               // 이미 손에 든 줄을 다시 받아 온 횟수
  let collapsed = -1              // [더 보기] 가 사라진 쪽 번호

  for (let p = 0; p < pages; p++) {
    if (p > 0) {
      rows = [...Array.from({ length: K }, (_, i) => ({ id: head + K - i })), ...rows]
      head += K
    }
    const offset = p === 0 ? 0 : nextOffset(held.length, served)
    const incoming = rows.slice(offset, offset + LIMIT)
    const before = held.length
    const r = applyLogsPage({ prev: held, offset, incoming, total: rows.length, merge })
    refetched += incoming.length - (r.items.length - (p === 0 ? 0 : before))
    held = r.items
    served = r.served
    if (!r.hasMore && collapsed < 0) collapsed = p
  }
  return { shown: held.length, refetched, collapsed }
}

describe('쪽을 넘길수록 어긋남이 쌓이는가 — 종전(items.length) ↔ 지금(served)', () => {
  const K = 3   // 쪽을 넘기는 사이 새로 붙는 체결 수

  it('종전 규칙은 겹쳐 받는 줄이 쪽마다 커지고, 결국 [더 보기] 가 사라진다', () => {
    const old = runPaging((held) => held, K, 20)
    // (n-1)K 가 한 쪽(50줄)을 넘는 쪽에서 받은 줄이 전부 겹친 줄이 된다.
    expect(old.collapsed).toBeGreaterThan(0)
    expect(old.collapsed).toBeLessThan(20)
  })

  it('지금 규칙은 쪽마다 K 줄만 겹치고, 스무 쪽을 넘겨도 안 사라진다', () => {
    const now = runPaging((_held, served) => served, K, 20)
    expect(now.collapsed).toBe(-1)
    expect(now.refetched).toBe(K * 19)      // 쪽마다 정확히 K 줄. 쌓이지 않는다.
  })

  it('같은 스무 쪽에서 지금 규칙이 줄을 더 많이 보여 주고 헛걸음은 더 적다', () => {
    const old = runPaging((held) => held, K, 20)
    const now = runPaging((_held, served) => served, K, 20)
    expect(now.shown).toBeGreaterThan(old.shown)
    expect(now.refetched).toBeLessThan(old.refetched)
  })

  it('새 체결이 없으면(K=0) 두 규칙이 똑같다 — 평소에는 아무것도 안 바뀐다', () => {
    const old = runPaging((held) => held, 0, 10)
    const now = runPaging((_held, served) => served, 0, 10)
    expect(now).toEqual(old)
    expect(now.refetched).toBe(0)
  })
})
