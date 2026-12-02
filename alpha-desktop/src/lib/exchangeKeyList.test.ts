import { describe, it, expect } from 'vitest'
import {
  parseExchangeKeyList,
  exchangeKeyListView,
  exchangeKeyHintText,
  exchangeKeyDateText,
  exchangeKeyUnreadableText,
} from './exchangeKeyList'

describe('parseExchangeKeyList', () => {
  it('서버가 주는 {ok, keys:[…]} 를 푼다 — 이것이 안 풀려 목록이 한 번도 안 떴다', () => {
    const got = parseExchangeKeyList({
      ok: true,
      keys: [{ exchange: 'upbit', access_key_hint: 'dR8kQ1***', created_at: '2026-09-01T04:05:06' }],
    })
    expect(got).toEqual([
      {
        exchange: 'upbit',
        access_key_hint: 'dR8kQ1***',
        created_at: '2026-09-01T04:05:06',
        unreadable: false,
        reason: null,
      },
    ])
  })

  it('배열이 그대로 와도 받는다(옛 응답 하위호환)', () => {
    expect(parseExchangeKeyList([{ exchange: 'coinone' }])).toEqual([
      { exchange: 'coinone', access_key_hint: null, created_at: null, unreadable: false, reason: null },
    ])
  })

  it('모르는 모양은 빈 목록이다 — 항목을 지어내지 않는다', () => {
    expect(parseExchangeKeyList(null)).toEqual([])
    expect(parseExchangeKeyList({ ok: false })).toEqual([])
    expect(parseExchangeKeyList('upbit')).toEqual([])
  })

  it('거래소를 모르는 항목은 버린다 — [삭제] 가 어디로 갈지 모른다', () => {
    expect(parseExchangeKeyList({ keys: [{ access_key_hint: 'a***' }, { exchange: '  ' }, null] }))
      .toEqual([])
  })
})

describe('exchangeKeyListView', () => {
  it('항목이 있으면 loaded 가 false 여도 그린다 — 걸린 키를 숨기지 않는다', () => {
    const v = exchangeKeyListView({
      loaded: false,
      authed: true,
      entries: [{ exchange: 'upbit' }],
    })
    expect(v.kind).toBe('ready')
  })

  it('못 읽은 것과 읽었고 없는 것을 가른다(§178)', () => {
    const unread = exchangeKeyListView({ loaded: false, authed: true, entries: [] })
    const empty = exchangeKeyListView({ loaded: true, authed: true, entries: [] })
    expect(unread.kind).toBe('unread')
    expect(empty.kind).toBe('empty')
    expect(unread.kind !== 'ready' && empty.kind !== 'ready' && unread.message).not.toBe(
      empty.kind !== 'ready' ? empty.message : '',
    )
  })

  it('조회가 실패한 회에는 **서버가 준 사유**를 싣는다 — 원인을 단정하지 않는다', () => {
    const v = exchangeKeyListView({
      loaded: false,
      authed: true,
      entries: [],
      reason: '로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.',
    })
    expect(v.kind).toBe('unread')
    expect(v.kind === 'unread' && v.message).toContain('로그인이 필요합니다')
  })

  it('고객 탓으로 단정하지 않는다 — 「네트워크 상태를 확인」을 말하지 않는다', () => {
    // ★종전 결함★ 이 자리는 401·403·500 어느 갈래든 「네트워크 상태를 확인해주세요」
    //   한 마디였다. 서버가 답을 한 날에도 고객이 제 공유기를 붙잡는 말이다(§178).
    const failed = exchangeKeyListView({
      loaded: false,
      authed: true,
      entries: [],
      reason: '서버 오류 (HTTP 500)',
    })
    const inflight = exchangeKeyListView({ loaded: false, authed: true, entries: [] })
    for (const v of [failed, inflight]) {
      expect(v.kind !== 'ready' && v.message).not.toContain('네트워크 상태를 확인')
    }
  })

  it('«아직 실패하지 않은 회»(조회 중)와 «못 읽은 회»를 가른다', () => {
    const inflight = exchangeKeyListView({ loaded: false, authed: true, entries: [] })
    const failed = exchangeKeyListView({
      loaded: false,
      authed: true,
      entries: [],
      reason: '서버 오류 (HTTP 500)',
    })
    expect(inflight.kind !== 'ready' && inflight.message).not.toBe(
      failed.kind !== 'ready' ? failed.message : '',
    )
    expect(inflight.kind !== 'ready' && inflight.message).toContain('불러오는 중')
  })

  it('미로그인은 못 읽은 것이고 사유가 다르다', () => {
    const v = exchangeKeyListView({ loaded: false, authed: false, entries: [] })
    expect(v.kind).toBe('unread')
    expect(v.kind === 'unread' && v.message).toContain('로그인')
  })
})

describe('힌트·등록일', () => {
  it('힌트가 없으면 null 이다 — *** 만 찍어 있는 척하지 않는다', () => {
    expect(exchangeKeyHintText({ exchange: 'upbit', access_key_hint: 'dR8kQ1***' })).toBe('dR8kQ1***')
    expect(exchangeKeyHintText({ exchange: 'upbit', access_key_hint: null })).toBeNull()
    expect(exchangeKeyHintText({ exchange: 'upbit' })).toBeNull()
  })

  it('등록일은 날짜까지만, 못 읽으면 null(서버 문자열을 그대로 뱉지 않는다)', () => {
    expect(exchangeKeyDateText({ exchange: 'upbit', created_at: '2026-09-01T04:05:06' })).toBe('2026-09-01')
    expect(exchangeKeyDateText({ exchange: 'upbit', created_at: 'unknown' })).toBeNull()
    expect(exchangeKeyDateText({ exchange: 'upbit', created_at: null })).toBeNull()
  })
})

// ★조각 ᵈʳᵛ-ᵉˣᵏʸᵘⁿʳᵈ★ 서버가 **못 읽는 키**를 멀쩡한 키와 구별해 그리게 한다.
//   서버는 그 행에 `unreadable:true` + `reason`(사람이 읽을 한 문장)을 싣는다
//   (`alpha-backend/app/api/routes/crypto.py:443`). 종전 PC 는 이 두 칸을
//   **파싱 단계에서 버렸고**, 안 풀린 행은 `access_key_hint:null` + 등록일만 남아
//   ⟪2026-09-02 에 등록된 멀쩡한 업비트⟫ 로 읽혔다.
describe('못 읽는 키(unreadable·reason)', () => {
  const SERVER_REASON =
    '업비트에 등록된 API 키를 서버가 읽지 못했습니다. 보안상 풀리지 않은 키로는 ' +
    '거래소를 부르지 않습니다. 거래소 연결에서 기존 키를 삭제하고 다시 등록해 주세요. ' +
    '다시 등록한 뒤에도 같은 안내가 나오면 문의해 주세요.'

  it('서버가 실은 두 칸을 끌고 온다 — 종전에는 파싱에서 버렸다', () => {
    const got = parseExchangeKeyList({
      ok: true,
      keys: [
        {
          exchange: 'upbit',
          access_key_hint: null,
          created_at: '2026-09-02T01:00:00',
          unreadable: true,
          reason: SERVER_REASON,
        },
      ],
    })
    expect(got[0].unreadable).toBe(true)
    expect(got[0].reason).toBe(SERVER_REASON)
  })

  it('옛 서버(칸 0개)는 «못 읽는다» 가 아니다 — 모르는 것을 단정하지 않는다(§178)', () => {
    const got = parseExchangeKeyList([{ exchange: 'upbit', access_key_hint: 'dR8kQ1***' }])
    expect(got[0].unreadable).toBe(false)
    expect(got[0].reason).toBeNull()
    expect(exchangeKeyUnreadableText(got[0])).toBeNull()
  })

  it('`true` 가 아닌 참값은 켜진 것으로 세지 않는다 — 멀쩡한 키에 ⚠ 를 세우지 않는다', () => {
    for (const v of [1, 'true', 'false', {}, [], 'yes']) {
      const got = parseExchangeKeyList([{ exchange: 'upbit', unreadable: v }])
      expect(got[0].unreadable).toBe(false)
      expect(exchangeKeyUnreadableText(got[0])).toBeNull()
    }
  })

  it('서버가 지은 사유를 그대로 적는다 — 화면에서 문장을 짓지 않는다', () => {
    expect(
      exchangeKeyUnreadableText({ exchange: 'upbit', unreadable: true, reason: SERVER_REASON }),
    ).toBe(SERVER_REASON)
    // 끝에 «할 일» 이 남아 있어야 한다 — 이 문장의 값은 그 대목이다.
    expect(exchangeKeyUnreadableText({ exchange: 'upbit', unreadable: true, reason: SERVER_REASON }))
      .toContain('삭제하고 다시 등록')
  })

  it('사유 칸만 빈 회에도 ⟪할 일⟫ 은 적는다 — 까닭은 단정하지 않는다', () => {
    const txt = exchangeKeyUnreadableText({ exchange: 'upbit', unreadable: true, reason: null })
    expect(txt).toBe('서버가 이 키를 읽지 못했습니다. 삭제하고 다시 등록해 주세요.')
    expect(txt).toContain('삭제하고 다시 등록')
    // 추측 어휘 0글자
    expect(txt).not.toContain('키가 바뀌')
    expect(txt).not.toContain('만료')
    expect(txt).not.toContain('네트워크')
  })

  it('안 풀린 행도 목록에서 사라지지 않는다 — 사라지면 [삭제] 를 누를 자리가 없다', () => {
    const entries = parseExchangeKeyList({
      keys: [
        { exchange: 'upbit', access_key_hint: null, unreadable: true, reason: SERVER_REASON },
        { exchange: 'bithumb', access_key_hint: 'aB3dE5***' },
      ],
    })
    expect(entries.map((e) => e.exchange)).toEqual(['upbit', 'bithumb'])
    expect(exchangeKeyListView({ loaded: true, entries, authed: true })).toEqual({
      kind: 'ready',
      entries,
    })
    // 멀쩡한 쪽에는 0픽셀이다
    expect(exchangeKeyUnreadableText(entries[1])).toBeNull()
  })
})
