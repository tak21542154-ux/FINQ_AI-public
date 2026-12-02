// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  stockOrderbookState, NO_BOOK_NOTE_KR, NO_BOOK_NOTE_PLAIN, NO_BOOK_NOTE_KR_MARKET_CLOSED,
  stockStaleBookLabel, STALE_BOOK_LABEL_MARKET_CLOSED, STALE_BOOK_LABEL_UNKNOWN,
  stockStaleBookAsOf,
} from './stockOrderbookState'

describe('stockOrderbookState — 없는 호가를 지어내지 않는다', () => {
  it('현재가만 있고 실호가가 0단계면 줄을 그리지 않는다(예전에는 20단계를 지어냈다)', () => {
    const s = stockOrderbookState({ hasStock: true, price: 71_000, realLevelCount: 0, assetClass: 'stock' })
    expect(s.kind).toBe('no_book')
    expect(s.showRows).toBe(false)
    expect(s.note).toBe(NO_BOOK_NOTE_KR)
  })

  it('국내주식은 무엇을 해야 값이 나오는지 말한다 — 키움 브리지', () => {
    const s = stockOrderbookState({ hasStock: true, price: 1, realLevelCount: 0, assetClass: 'stock' })
    expect(s.note).toContain('키움 브리지')
  })

  it('★미국주식에는 키움을 말하지 않는다★ 원인을 모르면 아는 것만 말한다', () => {
    const s = stockOrderbookState({ hasStock: true, price: 190.5, realLevelCount: 0, assetClass: 'us_stock' })
    expect(s.kind).toBe('no_book')
    expect(s.note).toBe(NO_BOOK_NOTE_PLAIN)
    expect(s.note).not.toContain('키움')
  })

  it('자산군을 모르면(인스턴스 없음) 원인을 지어내지 않는다', () => {
    const s = stockOrderbookState({ hasStock: true, price: 100, realLevelCount: 0 })
    expect(s.note).toBe(NO_BOOK_NOTE_PLAIN)
  })
})

describe('stockOrderbookState — 실제로 받은 호가는 절대 숨기지 않는다', () => {
  it('한 단계라도 있으면 ready 다', () => {
    const s = stockOrderbookState({ hasStock: true, price: 71_000, realLevelCount: 1, assetClass: 'stock' })
    expect(s.kind).toBe('ready')
    expect(s.showRows).toBe(true)
    expect(s.note).toBeNull()
  })

  it('★플래그보다 데이터가 우선★ 현재가가 아직 0 이어도 호가가 있으면 그린다', () => {
    const s = stockOrderbookState({ hasStock: true, price: 0, realLevelCount: 20, assetClass: 'stock' })
    expect(s.kind).toBe('ready')
    expect(s.showRows).toBe(true)
  })

  it('종목 선택 전이라도 호가가 들어와 있으면 그린다', () => {
    const s = stockOrderbookState({ hasStock: false, price: 0, realLevelCount: 4 })
    expect(s.kind).toBe('ready')
  })
})

describe('stockOrderbookState — 종전 두 빈상태는 그대로다', () => {
  it('종목 미선택', () => {
    const s = stockOrderbookState({ hasStock: false, price: 0, realLevelCount: 0 })
    expect(s.kind).toBe('no_stock')
    expect(s.note).toBe('종목을 선택하면 호가가 표시됩니다.')
  })

  it('시세 수신 전 — 문구는 화면이 그대로 그린다(note 없음)', () => {
    const s = stockOrderbookState({ hasStock: true, price: 0, realLevelCount: 0, assetClass: 'stock' })
    expect(s.kind).toBe('no_quote')
    expect(s.showRows).toBe(false)
    expect(s.note).toBeNull()
  })

  it('음수 현재가도 시세 없음으로 본다', () => {
    expect(stockOrderbookState({ hasStock: true, price: -1, realLevelCount: 0 }).kind).toBe('no_quote')
  })
})

describe('stockOrderbookState — 조회 실패 사유를 버리지 않는다', () => {
  // ★근거★ `OrderBook.tsx:130` 의 `catch { /* 미연결 — 조용히 */ }` 가 사유를 통째로
  // 버려서, 로그인이 만료된 고객에게도 화면이 '키움 브리지 연결을 확인해주세요' 를
  // 냈다. 브리지를 아무리 켜도 안 풀리는 자리다.
  it('현재가가 있어도 조회가 실패했으면 브리지 안내 대신 사유를 낸다', () => {
    const s = stockOrderbookState({
      hasStock: true, price: 71_000, realLevelCount: 0, assetClass: 'stock',
      fail: { ok: false, reason: 'auth' },
    })
    expect(s.kind).toBe('fetch_failed')
    expect(s.showRows).toBe(false)
    expect(s.fail).toEqual({ ok: false, reason: 'auth' })
    // 그 자리의 옛 문구가 나오면 안 된다 — 엉뚱한 곳을 뒤지게 만든다.
    expect(s.note).toBeNull()
  })

  it("현재가가 아직 없어도 사유를 먼저 말한다 — '시세 수신 중...' 은 거짓이다", () => {
    const s = stockOrderbookState({
      hasStock: true, price: 0, realLevelCount: 0,
      fail: { ok: false, reason: 'not_deployed' },
    })
    expect(s.kind).toBe('fetch_failed')
    expect(s.fail).toEqual({ ok: false, reason: 'not_deployed' })
  })

  it('★실호가가 한 단계라도 있으면 사유를 띄우지 않는다★ REST 는 보조 경로다', () => {
    const s = stockOrderbookState({
      hasStock: true, price: 71_000, realLevelCount: 1,
      fail: { ok: false, reason: 'unreachable' },
    })
    expect(s.kind).toBe('ready')
    expect(s.showRows).toBe(true)
    expect(s.fail).toBeNull()
  })

  it('종목을 안 골랐으면 사유가 남아 있어도 종목 선택 안내가 먼저다', () => {
    const s = stockOrderbookState({
      hasStock: false, price: 0, realLevelCount: 0,
      fail: { ok: false, reason: 'server_error', status: 500 },
    })
    expect(s.kind).toBe('no_stock')
    expect(s.fail).toBeNull()
  })

  it('조회는 됐고 단계만 비었으면(실패 아님) 종전 브리지 안내 그대로다', () => {
    const s = stockOrderbookState({
      hasStock: true, price: 71_000, realLevelCount: 0, assetClass: 'stock', fail: null,
    })
    expect(s.kind).toBe('no_book')
    expect(s.note).toBe(NO_BOOK_NOTE_KR)
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶ — 장 마감이라 호가가 안 오는 회를 「브리지 연결을 확인해주세요」로
 * 뭉개지 않는지 못박는다. ★종전 갈래가 한 글자도 안 바뀌는 것을 함께 못박는다★
 */
describe('stockOrderbookState — 장 마감 갈래', () => {
  const BASE = { hasStock: true, price: 71_000, realLevelCount: 0, assetClass: 'stock' as const, fail: null }

  it('마감 표식이 true 이고 브리지가 응답 중이면 마감 사유를 말한다', () => {
    const s = stockOrderbookState({ ...BASE, marketClosed: true, bridgeReason: null })
    expect(s.kind).toBe('no_book')
    expect(s.showRows).toBe(false)
    expect(s.note).toBe(NO_BOOK_NOTE_KR_MARKET_CLOSED)
  })

  it('예수금 칸만 빠진 회도 브리지는 응답 중이다 — 마감 사유를 말한다', () => {
    const s = stockOrderbookState({ ...BASE, marketClosed: true, bridgeReason: 'deposit_missing' })
    expect(s.note).toBe(NO_BOOK_NOTE_KR_MARKET_CLOSED)
  })

  it('★브리지가 죽은 회에는 마감 탓으로 돌리지 않는다★ 종전 문구 그대로다', () => {
    const s = stockOrderbookState({ ...BASE, marketClosed: true, bridgeReason: 'bridge_down' })
    expect(s.note).toBe(NO_BOOK_NOTE_KR)
  })

  it('★키움 로그인이 안 된 회도 마찬가지다★ 고객이 할 일은 연결 확인이다', () => {
    const s = stockOrderbookState({ ...BASE, marketClosed: true, bridgeReason: 'not_connected' })
    expect(s.note).toBe(NO_BOOK_NOTE_KR)
  })

  it('★옛 브리지(null)를 「장중」으로 단정하지 않는다★ 종전 문구 그대로다', () => {
    expect(stockOrderbookState({ ...BASE, marketClosed: null }).note).toBe(NO_BOOK_NOTE_KR)
    expect(stockOrderbookState({ ...BASE, marketClosed: false }).note).toBe(NO_BOOK_NOTE_KR)
  })

  it('★미국주식에는 KRX 마감 표식을 갖다 붙이지 않는다★', () => {
    const s = stockOrderbookState({ ...BASE, assetClass: 'us_stock', marketClosed: true, bridgeReason: null })
    expect(s.note).toBe(NO_BOOK_NOTE_PLAIN)
  })

  it('★실호가가 한 단계라도 오면 마감이어도 아무 말도 안 한다★ 실시간은 게이트 밖이다', () => {
    const s = stockOrderbookState({ ...BASE, realLevelCount: 2, marketClosed: true, bridgeReason: null })
    expect(s.kind).toBe('ready')
    expect(s.note).toBeNull()
  })

  it('★조회 자체가 실패한 회는 마감보다 그 사유가 먼저다★', () => {
    const s = stockOrderbookState({
      ...BASE, fail: { ok: false, reason: 'unreachable' }, marketClosed: true, bridgeReason: null,
    })
    expect(s.kind).toBe('fetch_failed')
    expect(s.note).toBeNull()
  })

  it('종목을 안 골랐거나 현재가도 없으면 마감 표식이 있어도 종전 갈래 그대로다', () => {
    expect(stockOrderbookState({ ...BASE, hasStock: false, marketClosed: true }).kind).toBe('no_stock')
    expect(stockOrderbookState({ ...BASE, price: 0, marketClosed: true }).kind).toBe('no_quote')
  })
})

// ── 서버가 말한 사유를 쓴다 (조각 ᵒᵇᵏ-b · 2026-09-17) ────────────────────────
//
// ★근거★ 백엔드는 호가가 비면 `orderbook_notice` 로 이유를 실어 보낸다
// (`schemas.OrderbookResponse`). PC 는 그 칸을 **한 번도 읽지 않고** 국내주식이면
// 무조건 「키움 브리지 연결을 확인해주세요」라고 했다 — 브리지가 애초에 없는
// 클라우드 고객에게는 아무리 해도 안 풀리는 지시다.
describe('stockOrderbookState — 서버가 준 사유(serverNotice)', () => {
  const BASE = { hasStock: true, price: 71_000, realLevelCount: 0, assetClass: 'stock' as const }
  const SERVER = 'KIS 시세 키가 설정돼 있지 않습니다.'

  it('★국내주식: 서버 사유가 있으면 「키움 브리지」 지시를 대신한다★', () => {
    const s = stockOrderbookState({ ...BASE, serverNotice: SERVER })
    expect(s.kind).toBe('no_book')
    expect(s.note).toBe(SERVER)
    expect(s.note).not.toContain('키움 브리지')
  })

  it('서버가 사유를 안 주면 종전 문구 그대로다 — 우리가 지어내지 않는다', () => {
    expect(stockOrderbookState({ ...BASE }).note).toBe(NO_BOOK_NOTE_KR)
    expect(stockOrderbookState({ ...BASE, serverNotice: null }).note).toBe(NO_BOOK_NOTE_KR)
  })

  it('★빈 문자열·공백뿐이면 없는 것으로 친다★ 빈 줄을 안내라고 내밀지 않는다', () => {
    expect(stockOrderbookState({ ...BASE, serverNotice: '' }).note).toBe(NO_BOOK_NOTE_KR)
    expect(stockOrderbookState({ ...BASE, serverNotice: '   ' }).note).toBe(NO_BOOK_NOTE_KR)
  })

  it('앞뒤 공백은 털어서 그대로 전한다 — 문자열을 해석하지 않는다(§178)', () => {
    expect(stockOrderbookState({ ...BASE, serverNotice: `  ${SERVER}  ` }).note).toBe(SERVER)
  })

  it('★이 PC 가 직접 잰 장 마감이 서버 사유보다 세다★ 브리지가 살아서 마감이라 안 준 회다', () => {
    const s = stockOrderbookState({
      ...BASE, serverNotice: SERVER, marketClosed: true, bridgeReason: null,
    })
    expect(s.note).toBe(NO_BOOK_NOTE_KR_MARKET_CLOSED)
  })

  it('브리지가 죽은 회의 묵은 마감 표식은 서버 사유를 이기지 못한다', () => {
    for (const reason of ['bridge_down', 'not_connected'] as const) {
      const s = stockOrderbookState({
        ...BASE, serverNotice: SERVER, marketClosed: true, bridgeReason: reason,
      })
      expect(s.note).toBe(SERVER)
    }
  })

  it('★실호가가 한 단계라도 오면 사유를 띄우지 않는다★ 멀쩡한 호가 위에 경고는 없다', () => {
    const s = stockOrderbookState({ ...BASE, realLevelCount: 2, serverNotice: SERVER })
    expect(s.kind).toBe('ready')
    expect(s.note).toBeNull()
  })

  it('조회 자체가 실패한 회는 그 사유가 먼저다 — 서버 사유는 200 인 회의 것이다', () => {
    const s = stockOrderbookState({
      ...BASE, serverNotice: SERVER, fail: { ok: false, reason: 'auth' },
    })
    expect(s.kind).toBe('fetch_failed')
    expect(s.note).toBeNull()
  })

  it('종목을 안 골랐거나 현재가도 없으면 서버 사유가 있어도 종전 갈래 그대로다', () => {
    expect(stockOrderbookState({ ...BASE, hasStock: false, serverNotice: SERVER }).kind).toBe('no_stock')
    expect(stockOrderbookState({ ...BASE, price: 0, serverNotice: SERVER }).kind).toBe('no_quote')
  })

  it('미국주식·미설정도 서버가 말해 주면 그것을 쓴다(없으면 종전 문구)', () => {
    expect(stockOrderbookState({ ...BASE, assetClass: 'us_stock', serverNotice: SERVER }).note).toBe(SERVER)
    expect(stockOrderbookState({ ...BASE, assetClass: null, serverNotice: SERVER }).note).toBe(SERVER)
    expect(stockOrderbookState({ ...BASE, assetClass: 'us_stock' }).note).toBe(NO_BOOK_NOTE_PLAIN)
  })
})

// ★판정이 옳아도 화면이 «안 넘기면» 고객은 못 본다★ 이 파일의 다른 시험은 전부
// 순수함수만 본다 — 두 호출부가 `serverNotice` 를 실제로 넘기는지는 소스로 못질한다.
// (짝인 폰은 `alpha-mobile/src/lib/stockOrderbookEmptyNote.test.ts` 가 같은 못을 박는다.)
describe('★두 호출부가 서버 사유를 실제로 넘긴다★', () => {
  const read = (rel: string) =>
    readFileSync(resolve(__dirname, '..', 'components', 'trading', rel), 'utf-8')

  it('넓은 호가창(OrderBook.tsx)이 넘긴다', () => {
    const src = read('OrderBook.tsx')
    expect(src).toContain('setStockNotice(book.orderbook_notice ?? null)')
    expect(src).toContain('serverNotice: stockNotice')
  })

  it('멀티호가 셀(MultiOrderbook.tsx)이 넘긴다 — 두 패널이 같은 말을 해야 한다', () => {
    expect(read('MultiOrderbook.tsx')).toContain('serverNotice: ob.orderbook_notice')
  })
})

describe('stockStaleBookLabel — 정지된 호가를 「장마감」이라고 단정하지 않는다', () => {
  it('마감을 **직접 잰** 회에만 종전 문구 그대로다', () => {
    expect(stockStaleBookLabel({ marketClosed: true })).toBe(STALE_BOOK_LABEL_MARKET_CLOSED)
    expect(stockStaleBookLabel({ marketClosed: true, bridgeReason: null }))
      .toBe('마지막 정규장 호가 (장마감)')
  })

  it('★표식이 없으면(옛 브리지·브리지 미설치) 마감이라고 말하지 않는다★', () => {
    // 클라우드 고객은 브리지가 애초에 없어 이 값이 영영 `null` 이다.
    // 종전에는 이 회에도 화면이 「(장마감)」이라고 했다 — 장중에도 그랬다.
    expect(stockStaleBookLabel({ marketClosed: null })).toBe(STALE_BOOK_LABEL_UNKNOWN)
    expect(stockStaleBookLabel({})).toBe(STALE_BOOK_LABEL_UNKNOWN)
  })

  it('장중이라고 잰 회에도 당연히 마감이라고 안 한다', () => {
    expect(stockStaleBookLabel({ marketClosed: false })).toBe(STALE_BOOK_LABEL_UNKNOWN)
  })

  it('브리지가 죽은 회의 마감 표식은 낡은 값이라 믿지 않는다(krNoBookNote 와 같은 규칙)', () => {
    expect(stockStaleBookLabel({ marketClosed: true, bridgeReason: 'bridge_down' }))
      .toBe(STALE_BOOK_LABEL_UNKNOWN)
    expect(stockStaleBookLabel({ marketClosed: true, bridgeReason: 'not_connected' }))
      .toBe(STALE_BOOK_LABEL_UNKNOWN)
  })

  it('모르는 회의 문구는 「장마감」도 「정규장」도, 지어낸 시각도 말하지 않는다(§178)', () => {
    expect(STALE_BOOK_LABEL_UNKNOWN).not.toContain('장마감')
    expect(STALE_BOOK_LABEL_UNKNOWN).not.toContain('정규장')
    expect(STALE_BOOK_LABEL_UNKNOWN).not.toMatch(/\d/)   // 시각을 지어내지 않는다
  })

  it('두 문구 다 «지금 값이 아니다»를 고객이 읽을 수 있어야 한다', () => {
    // 이 줄은 눌리고(`pickPrice`) 눌린 값이 전략 진입가로 들어간다.
    expect(STALE_BOOK_LABEL_UNKNOWN).toContain('지금 값이 아닙니다')
    expect(STALE_BOOK_LABEL_MARKET_CLOSED).toContain('마지막')
  })
})

describe('stockStaleBookAsOf — 정지된 호가가 «언제» 것인지', () => {
  // 고객 PC 의 지역 시간으로 읽는다(서버는 UTC 로 보낸다). 시험도 지역 시간으로 만든다.
  const localIso = (y: number, mo: number, d: number, h: number, mi: number) =>
    new Date(y, mo - 1, d, h, mi, 0).toISOString()

  const NOW = new Date(2026, 8, 17, 10, 0, 0).getTime()   // 2026-09-17 10:00 (지역)

  it('언제 받은 호가인지 월·일·시·분으로 말한다', () => {
    expect(stockStaleBookAsOf(localIso(2026, 9, 16, 15, 20), NOW)).toBe('9/16 15:20 기준')
  })

  it('0 은 채워 두 자리로 — 「9/16 9:5」 같은 글자는 안 나온다', () => {
    expect(stockStaleBookAsOf(localIso(2026, 9, 16, 9, 5), NOW)).toBe('9/16 09:05 기준')
  })

  it('★모르면 한 글자도 안 붙인다(§178)★ 옛 서버는 이 칸을 안 보낸다', () => {
    expect(stockStaleBookAsOf(null, NOW)).toBeNull()
    expect(stockStaleBookAsOf(undefined, NOW)).toBeNull()
    expect(stockStaleBookAsOf('', NOW)).toBeNull()
  })

  it('읽을 수 없는 값을 억지로 해석하지 않는다', () => {
    expect(stockStaleBookAsOf('어제쯤', NOW)).toBeNull()
    expect(stockStaleBookAsOf('2026-13-45T99:99:99Z', NOW)).toBeNull()
  })

  it('★미래로 오면 말하지 않는다★ 시계가 어긋난 것이지 그 시각의 호가가 아니다', () => {
    expect(stockStaleBookAsOf(localIso(2026, 9, 18, 3, 0), NOW)).toBeNull()
  })

  it('왕복 지연·초 단위 오차로 조금 앞선 값은 그대로 읽는다', () => {
    const justAhead = new Date(NOW + 60_000).toISOString()
    expect(stockStaleBookAsOf(justAhead, NOW)).toBe('9/17 10:01 기준')
  })

  it('며칠 전 호가는 며칠 전으로 보인다 — 이 함수가 생긴 이유다', () => {
    // 프로세스가 안 죽으면 서버 스냅샷은 계속 살아 있다. 종전에는 이것이 방금 받은
    // 호가와 화면에서 **똑같은 얼굴**이었다.
    expect(stockStaleBookAsOf(localIso(2026, 9, 11, 15, 30), NOW)).toBe('9/11 15:30 기준')
  })
})

describe('배선 — 넓은 호가창이 이 판정을 실제로 쓴다', () => {
  const read = (rel: string) =>
    readFileSync(resolve(__dirname, '..', 'components', 'trading', rel), 'utf-8')

  it('OrderBook.tsx 가 문구를 손으로 박지 않고 판정을 부른다', () => {
    //: ★이름표와 시각을 잇는 자리가 2026-10-08 에 한 벌로 옮겨졌다(조각 ᵈʳᵛ-ᵐᵇᵏˢᵗᵃˡᵉ)★
    //:   멀티호가 셀도 같은 글자를 적게 되면서 `stockStaleBookHead` 가 둘을 묶는다 —
    //:   판정에 넘기는 **두 근거는 그대로**이고 화면 글자도 0글자 바뀌지 않는다.
    const src = read('OrderBook.tsx')
    expect(src).toMatch(/stockStaleBookHead\(\{[\s\S]{0,200}?marketClosed:\s*bridgeMarketClosed/)
    expect(src).toMatch(/bridgeReason:\s*balanceUnloadedReason/)
    // 종전의 «조건 없는 단정» 이 남아 있지 않다.
    expect(src).not.toContain('>마지막 정규장 호가 (장마감)<')
  })

  it('서버가 실어 보낸 스냅샷 시각을 버리지 않고 머리에 적는다', () => {
    const src = read('OrderBook.tsx')
    // 받은 것을 상태에 넣고 …
    expect(src).toMatch(/savedAt:\s*book\.orderbook_saved_at/)
    // … 그 값으로 문구를 만들어 …
    expect(src).toMatch(/savedAt:\s*restSnap\?\.savedAt/)
    // … 실제로 그린다. (만들어 놓고 안 쓰면 고객 화면은 종전 그대로다)
    expect(src).toContain('{staleHead.text}')
  })
})
