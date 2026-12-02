import { describe, it, expect } from 'vitest'
import {
  appendMiss, createPriceAlertMissLog, parseStoredMisses, priceAlertMissKey,
  priceAlertMissLine, priceAlertMissValue, priceAlertShouldLog, serializeMisses,
  PRICE_ALERT_MISS_MAX_AGE_MS, type PriceAlertMiss,
} from './priceAlertMissLog'
import { PRICE_ALERT_KEPT_IN_INBOX } from './priceAlertUndeliveredNotice'
import type { StorageLike } from './recentErrorsStore'

const T0 = Date.UTC(2026, 8, 23, 1, 0, 0)

function memStorage(seed: Record<string, string> = {}): StorageLike & { map: Record<string, string> } {
  const map: Record<string, string> = { ...seed }
  return {
    map,
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = v },
    removeItem: (k) => { delete map[k] },
  }
}

function miss(over: Partial<PriceAlertMiss> = {}): PriceAlertMiss {
  return {
    key: priceAlertMissKey('005930', 10, 'not_delivered'),
    stockName: '삼성전자',
    threshold: 10,
    outcome: 'not_delivered',
    firstAtMs: T0,
    lastAtMs: T0,
    count: 1,
    ...over,
  }
}

describe('priceAlertShouldLog', () => {
  it('세 번을 다 쓰기 전에는 담지 않는다 — 1분 뒤 다시 보는 중이다', () => {
    expect(priceAlertShouldLog({ at: T0, sent: false, attempts: 1 })).toBe(false)
    expect(priceAlertShouldLog({ at: T0, sent: false, attempts: 2 })).toBe(false)
  })
  it('세 번을 다 쓰고도 못 보냈으면 담는다', () => {
    expect(priceAlertShouldLog({ at: T0, sent: false, attempts: 3 })).toBe(true)
  })
  it('보낸 회와 기록이 없는 회는 담을 것이 없다', () => {
    expect(priceAlertShouldLog({ at: T0, sent: true, attempts: 0 })).toBe(false)
    expect(priceAlertShouldLog(null)).toBe(false)
  })
  it('토스트와 갈라져 있다 — 이미 한 번 말했어도 종목마다 담긴다', () => {
    // `priceAlertShouldNotice` 는 `alreadyNoticed` 를 보지만 이쪽은 안 본다.
    expect(priceAlertShouldLog({ at: T0, sent: false, attempts: 4 })).toBe(true)
  })
})

describe('appendMiss', () => {
  it('처음 담는 건은 1번으로 시작한다', () => {
    const out = appendMiss([], { key: 'k', stockName: '삼성전자', threshold: 10, outcome: 'not_delivered' }, T0)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ count: 1, firstAtMs: T0, lastAtMs: T0, stockName: '삼성전자' })
  })

  it('같은 종목·임계값·갈래가 다시 나면 횟수를 올리고 처음 시각을 지킨다', () => {
    const first = appendMiss([], { key: 'k', stockName: '삼성전자', threshold: 10, outcome: 'not_delivered' }, T0)
    const later = appendMiss(first, { key: 'k', stockName: '삼성전자', threshold: 10, outcome: 'not_delivered' }, T0 + 3_600_000)
    expect(later).toHaveLength(1)
    expect(later[0].count).toBe(2)
    expect(later[0].firstAtMs).toBe(T0)
    expect(later[0].lastAtMs).toBe(T0 + 3_600_000)
  })

  it('사유가 바뀌면 다른 일이다 — 열쇠가 갈려 따로 담긴다', () => {
    const a = priceAlertMissKey('005930', 10, 'not_delivered')
    const b = priceAlertMissKey('005930', 10, 'server_error')
    expect(a).not.toBe(b)
    const out = appendMiss(
      appendMiss([], { key: a, stockName: '삼성전자', threshold: 10, outcome: 'not_delivered' }, T0),
      { key: b, stockName: '삼성전자', threshold: 10, outcome: 'server_error' }, T0 + 1000,
    )
    expect(out).toHaveLength(2)
  })

  it('한도를 넘으면 오래된 것부터 밀려난다', () => {
    let items: PriceAlertMiss[] = []
    for (let i = 0; i < 5; i += 1) {
      items = appendMiss(items, { key: `k${i}`, stockName: `종목${i}`, threshold: 2, outcome: 'no_answer' }, T0 + i, 3)
    }
    expect(items.map((i) => i.key)).toEqual(['k2', 'k3', 'k4'])
  })
})

describe('parseStoredMisses', () => {
  it('7일이 지난 줄은 읽을 때 버린다', () => {
    const raw = serializeMisses([miss({ lastAtMs: T0 - PRICE_ALERT_MISS_MAX_AGE_MS - 1 })])
    expect(parseStoredMisses(raw, T0)).toEqual([])
  })

  it('미래 시각은 버리지 않는다 — PC 시계를 바꾼 것일 수 있다', () => {
    const raw = serializeMisses([miss({ lastAtMs: T0 + 86_400_000, firstAtMs: T0 + 86_400_000 })])
    expect(parseStoredMisses(raw, T0)).toHaveLength(1)
  })

  it('깨진 글자·모양이 다른 줄은 지어내지 않고 버린다(§178)', () => {
    expect(parseStoredMisses('{{{', T0)).toEqual([])
    expect(parseStoredMisses(null, T0)).toEqual([])
    expect(parseStoredMisses(JSON.stringify({ v: 1, items: [{ key: 'k' }] }), T0)).toEqual([])
    // 모르는 갈래(옛 버전이 담았거나 손으로 고친 값)는 버린다.
    expect(parseStoredMisses(
      JSON.stringify({ v: 1, items: [{ ...miss(), outcome: 'delivered' }] }), T0,
    )).toEqual([])
  })

  it('뒤집힌 시각은 나중 시각으로 맞춘다 — 「처음」이 마지막보다 늦게 찍히지 않는다', () => {
    const raw = serializeMisses([miss({ firstAtMs: T0 + 5000, lastAtMs: T0 })])
    expect(parseStoredMisses(raw, T0)[0].firstAtMs).toBe(T0)
  })
})

describe('createPriceAlertMissLog', () => {
  it('담고 최근 것부터 돌려준다', () => {
    const log = createPriceAlertMissLog(memStorage())
    log.record({ code: '005930', stockName: '삼성전자', threshold: 2, outcome: 'not_delivered' }, T0)
    log.record({ code: '000660', stockName: 'SK하이닉스', threshold: 5, outcome: 'not_delivered' }, T0 + 1000)
    expect(log.list(T0 + 2000).map((m) => m.stockName)).toEqual(['SK하이닉스', '삼성전자'])
  })

  it('저장소가 막혀도 던지지 않는다 — 기록 때문에 알림이 멈추면 안 된다', () => {
    const blocked: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    const log = createPriceAlertMissLog(blocked)
    expect(() => log.record({ code: 'A', stockName: '가', threshold: 2, outcome: 'no_answer' }, T0)).not.toThrow()
    expect(log.list(T0)).toEqual([])
    expect(() => log.clear()).not.toThrow()
  })

  it('저장소가 아예 없는 환경에서도 조용히 산다', () => {
    const log = createPriceAlertMissLog(null)
    expect(() => log.record({ code: 'A', stockName: '가', threshold: 2, outcome: 'no_answer' }, T0)).not.toThrow()
    expect(log.list(T0)).toEqual([])
  })

  it('지우면 비워진다', () => {
    const s = memStorage()
    const log = createPriceAlertMissLog(s)
    log.record({ code: '005930', stockName: '삼성전자', threshold: 2, outcome: 'not_delivered' }, T0)
    log.clear()
    expect(log.list(T0)).toEqual([])
  })
})

describe('priceAlertMissLine', () => {
  const fmt = (ms: number) => (ms === T0 ? '09/23 10:00' : '09/23 11:00')

  it('한 번이면 횟수를 적지 않는다', () => {
    const line = priceAlertMissLine(miss(), fmt)
    expect(line).toBe('[09/23 10:00] 삼성전자 ±10% 도달 — 텔레그램이 받지 못했습니다.')
  })

  it('되풀이됐으면 몇 번인지와 처음 시각을 적는다', () => {
    const line = priceAlertMissLine(miss({ count: 3, lastAtMs: T0 + 3_600_000 }), fmt)
    expect(line).toContain('(3번 일어남, 처음 09/23 10:00)')
  })

  it('사유는 갈래마다 다르다 — 서버가 말 안 한 회에 연동을 의심하게 만들지 않는다', () => {
    const line = priceAlertMissLine(miss({ outcome: 'server_error' }), fmt)
    expect(line).toContain('서버가 알림 요청을 처리하지 못했습니다.')
    expect(line).not.toContain('텔레그램이 받지 못했습니다')
  })

  // ── 조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ¹ — 「알림함에 남아 있다」를 이 목록도 말한다 ──────────
  it('서버가 「알림함에 남겼다」고 말해 준 회에는 어디 있는지까지 적는다', () => {
    const line = priceAlertMissLine(miss({ savedToInbox: true }), fmt)
    expect(line).toContain('텔레그램이 받지 못했습니다.')
    expect(line).toContain(PRICE_ALERT_KEPT_IN_INBOX)
  })

  it('되풀이된 줄에도 붙는다 — 횟수 뒤에 온다', () => {
    const line = priceAlertMissLine(
      miss({ savedToInbox: true, count: 3, lastAtMs: T0 + 3_600_000 }), fmt,
    )
    expect(line).toContain('(3번 일어남, 처음 09/23 10:00)')
    expect(line.endsWith(PRICE_ALERT_KEPT_IN_INBOX)).toBe(true)
  })

  it('모르는 회에는 한 글자도 안 붙인다 — 빈 알림함을 열게 하지 않는다(§178)', () => {
    expect(priceAlertMissLine(miss(), fmt)).not.toContain('알림함')
    expect(priceAlertMissLine(miss({ savedToInbox: false }), fmt)).not.toContain('알림함')
  })

  it('종전 줄은 글자까지 그대로다 — 이 칸이 없으면 말이 늘지 않는다', () => {
    expect(priceAlertMissLine(miss(), fmt))
      .toBe('[09/23 10:00] 삼성전자 ±10% 도달 — 텔레그램이 받지 못했습니다.')
  })
})

describe('savedToInbox 를 담고 읽는 규칙 (조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ¹)', () => {
  const entry = {
    key: priceAlertMissKey('005930', 10, 'not_delivered' as const),
    stockName: '삼성전자',
    threshold: 10,
    outcome: 'not_delivered' as const,
  }

  it('서버가 말해 준 회만 담는다 — 모르는 회는 칸 자체가 없다', () => {
    expect(appendMiss([], { ...entry, savedToInbox: true }, T0)[0].savedToInbox).toBe(true)
    expect(appendMiss([], entry, T0)[0].savedToInbox).toBeUndefined()
    expect(appendMiss([], { ...entry, savedToInbox: false }, T0)[0].savedToInbox).toBeUndefined()
  })

  it('방금 그 회의 답만 따른다 — 지난번에 남았어도 이번에 모르면 모르는 것이다', () => {
    const once = appendMiss([], { ...entry, savedToInbox: true }, T0)
    const twice = appendMiss(once, entry, T0 + 3_600_000)
    expect(twice).toHaveLength(1)
    expect(twice[0].count).toBe(2)
    expect(twice[0].savedToInbox).toBeUndefined()
  })

  it('담았다 읽어도 그대로다', () => {
    const items = appendMiss([], { ...entry, savedToInbox: true }, T0)
    expect(parseStoredMisses(serializeMisses(items), T0)[0].savedToInbox).toBe(true)
  })

  it('★이 칸이 없던 옛 기록도 그대로 읽힌다 — 고객의 7일치를 버리지 않는다★', () => {
    const old = JSON.stringify({ v: 1, items: [{ ...miss() }] })
    const read = parseStoredMisses(old, T0)
    expect(read).toHaveLength(1)
    expect(read[0].savedToInbox).toBeUndefined()
  })

  it('불리언이 아닌 값은 「남았다」로 안 읽는다', () => {
    const raw = JSON.stringify({ v: 1, items: [{ ...miss(), savedToInbox: 'true' }] })
    expect(parseStoredMisses(raw, T0)[0].savedToInbox).toBeUndefined()
  })

  it('저장소를 거쳐도 같다 — record 가 그 칸을 버리지 않는다', () => {
    const s = memStorage()
    const log = createPriceAlertMissLog(s)
    log.record(
      { code: '005930', stockName: '삼성전자', threshold: 10, outcome: 'not_delivered',
        savedToInbox: true },
      T0,
    )
    expect(log.list(T0)[0].savedToInbox).toBe(true)
    expect(priceAlertMissLine(log.list(T0)[0])).toContain(PRICE_ALERT_KEPT_IN_INBOX)
  })
})

describe('priceAlertMissValue', () => {
  it('없어도 적는다 — 「없다」와 「안 보여 준다」를 고객이 구별할 수 있어야 한다', () => {
    expect(priceAlertMissValue([])).toBe('없음')
    expect(priceAlertMissValue([miss()])).toBe('1건')
  })
})
