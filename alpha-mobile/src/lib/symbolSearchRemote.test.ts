// @vitest-environment node
// ↑ DOM 이 0곳이다 — 환경을 띄우면 파일당 수 초가 그대로 커밋 게이트 시간이 된다.
/**
 * 폰 「종목 검색」이 **기기에 담긴 149개 밖의 종목**도 찾는지, 그리고 못 물어본
 * 회를 «없다» 로 적지 않는지 못박는다. (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)
 *
 * ★왜 소스까지 읽나★ 이 결함은 「서버에 물을 수 있는데 부르는 자리가 0곳」 부류라
 * 순수함수 시험만으로는 배선이 통째로 빠져도 초록불이 뜬다. 그래서 아래 마지막
 * describe 가 `StockSearchModal.tsx` 를 직접 읽어 **실제로 부르는지**를 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  paperSearchMarket,
  remoteSymbolItems,
  mergeSymbolHits,
  symbolSearchNote,
  symbolSearchPartialNote,
  NOT_A_ZERO_RESULT,
  ALL_TAB_HINT,
  SEARCHING_ALL_NOTE,
  PARTIAL_OBSERVED,
} from './symbolSearchRemote'
import type { SymbolItem } from '../data/symbols'

const sym = (code: string, name: string, assetClass: SymbolItem['assetClass'] = 'stock', sector?: string): SymbolItem =>
  ({ code, name, assetClass, ...(sector ? { sector } : {}) })

describe('paperSearchMarket — 어느 시장에 물을 것인가', () => {
  it('다섯 자산군은 백엔드 `market` 값으로 옮긴다', () => {
    expect(paperSearchMarket('stock')).toBe('kr_stock')
    expect(paperSearchMarket('us_stock')).toBe('us_stock')
    expect(paperSearchMarket('crypto')).toBe('crypto')
    expect(paperSearchMarket('spot')).toBe('spot')
    expect(paperSearchMarket('futures')).toBe('futures')
  })

  it('「전체」 는 물을 곳이 정해지지 않는다 — null', () => {
    expect(paperSearchMarket('all')).toBeNull()
  })

  it('백엔드 pattern 과 같은 다섯 값만 낸다', () => {
    // `alpha-backend/app/api/routes/paper_trading.py` 의
    // `pattern="^(kr_stock|us_stock|crypto|spot|futures)$"` 와 갈리면 400 이 난다.
    const src = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/paper_trading.py'),
      'utf-8',
    )
    expect(src).toContain('^(kr_stock|us_stock|crypto|spot|futures)$')
  })
})

describe('remoteSymbolItems — 서버 줄을 화면 모양으로', () => {
  it('코드·이름·자산군을 옮긴다', () => {
    const out = remoteSymbolItems([{ code: '000150', name: '두산', market: 'KOSPI' }], 'stock')
    expect(out).toEqual([{ code: '000150', name: '두산', assetClass: 'stock', market: 'KOSPI' }])
  })

  it('거래소를 안 알려준 줄에 이름을 지어 붙이지 않는다(§178)', () => {
    const out = remoteSymbolItems([{ code: 'AAPL', name: 'Apple', market: '' }], 'us_stock')
    expect(out[0].market).toBeUndefined()
  })

  it('거래소가 지정한 `caution` 은 버리지 않고 시장 칸에 잇는다', () => {
    expect(remoteSymbolItems([{ code: '1', name: 'ㄱ', market: 'KOSDAQ', caution: '관리종목' }], 'stock')[0].market)
      .toBe('KOSDAQ · 관리종목')
    // 시장을 모르면 사유만 남긴다 — 빈 칸에 ' · ' 만 서지 않는다.
    expect(remoteSymbolItems([{ code: '2', name: 'ㄴ', caution: '스팩' }], 'stock')[0].market).toBe('스팩')
  })

  it('코드가 없는 줄은 버린다 — 고를 수 없는 줄을 세우지 않는다', () => {
    expect(remoteSymbolItems([{ code: '', name: '이름만' }, { name: '코드없음' }], 'stock')).toEqual([])
  })

  it('이름을 모르면 코드를 그대로 쓴다 — 지어내지 않는다', () => {
    expect(remoteSymbolItems([{ code: 'KRW-XRP' }], 'crypto')[0].name).toBe('KRW-XRP')
  })

  it('목록이 없거나 null 이면 빈 배열이다', () => {
    expect(remoteSymbolItems(null, 'stock')).toEqual([])
    expect(remoteSymbolItems(undefined, 'stock')).toEqual([])
  })
})

describe('mergeSymbolHits — PC `mergeSearchResults` 와 같은 세 규칙', () => {
  it('① 번들이 먼저다', () => {
    const out = mergeSymbolHits([sym('005930', '삼성전자', 'stock', '반도체')], [sym('000150', '두산')])
    expect(out.map((s) => s.code)).toEqual(['005930', '000150'])
  })

  it('② 같은 종목이 겹치면 번들 쪽을 남긴다(섹터가 붙어 있다)', () => {
    const out = mergeSymbolHits(
      [sym('005930', '삼성전자', 'stock', '반도체')],
      [{ code: '005930', name: '삼성전자', assetClass: 'stock', market: 'KOSPI' }],
    )
    expect(out).toHaveLength(1)
    expect(out[0].sector).toBe('반도체')
  })

  it('② 자산군이 다르면 같은 코드라도 다른 종목이다', () => {
    const out = mergeSymbolHits([sym('BTC', '비트코인', 'spot')], [sym('BTC', '비트코인', 'futures')])
    expect(out).toHaveLength(2)
  })

  it('③ 상한을 넘기면 자른다', () => {
    const many = Array.from({ length: 40 }, (_, i) => sym(String(i), `n${i}`))
    expect(mergeSymbolHits([], many, 30)).toHaveLength(30)
  })

  it('서버가 실패해 빈 배열이 와도 번들 결과는 남는다 — 검색이 안 죽는다', () => {
    expect(mergeSymbolHits([sym('005930', '삼성전자')], []).map((s) => s.code)).toEqual(['005930'])
  })
})

describe('symbolSearchNote — 못 물어본 것을 «없다» 로 적지 않는다', () => {
  const base = { query: '두산', tab: 'stock' as const, settledQuery: '두산', failure: null, available: true, reason: '', matchCount: 0 }

  it('아무것도 안 쳤으면 종전 그대로 아무 말도 안 한다', () => {
    expect(symbolSearchNote({ ...base, query: '   ' })).toBeNull()
  })

  it('찾은 줄이 있으면 목록이 곧 답이다', () => {
    expect(symbolSearchNote({ ...base, matchCount: 3 })).toBeNull()
  })

  it('물어봤는데 정말 0건이면 종전대로 침묵한다', () => {
    expect(symbolSearchNote(base)).toBeNull()
  })

  it('아직 이 검색어의 답이 안 왔으면 앞 검색어의 실패를 옮겨 붙이지 않는다', () => {
    // ★바뀐 것은 «앞 검색어의 실패를 안 쓴다» 가 아니라 그 회에 **침묵하지 않는다** 는 것이다.
    for (const settledQuery of ['삼성', null]) {
      const note = symbolSearchNote({ ...base, settledQuery, failure: new Error('끊김') })
      expect(note?.text).toBe(SEARCHING_ALL_NOTE)
      expect(note?.text).not.toContain('끊김')   // 앞 검색어의 사유가 새지 않는다
    }
  })

  it('★답을 기다리는 동안 «없다» 고 말하지 않는다★ — 아직 모른다고 말한다(§178)', () => {
    // 화면은 타자가 멎고 300ms 뒤에야 서버를 부르고 왕복이 더 걸린다. 그 창에서
    // 종전에는 이 함수가 null 이라 화면이 「검색 결과가 없습니다」 를 세웠다.
    expect(symbolSearchNote({ ...base, settledQuery: null })?.text).toBe(SEARCHING_ALL_NOTE)
    // 다섯 자산군 탭 **전부**가 그렇다 — 서버에 묻는 탭이면 기다리는 창이 있다.
    for (const tab of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(symbolSearchNote({ ...base, tab, settledQuery: null })?.text).toBe(SEARCHING_ALL_NOTE)
    }
  })

  it('기다리는 중이라도 찾은 줄이 있으면 목록이 곧 답이다 — 기다리라고 하지 않는다', () => {
    expect(symbolSearchNote({ ...base, settledQuery: null, matchCount: 3 })).toBeNull()
  })

  it('「전체」 탭은 기다릴 서버가 없다 — 기다리는 말이 아니라 안내가 선다', () => {
    expect(symbolSearchNote({ ...base, tab: 'all', settledQuery: null })?.text).toBe(ALL_TAB_HINT)
  })

  it('답이 온 뒤에는 기다리는 말이 사라진다 — 갈래가 겹치지 않는다', () => {
    expect(symbolSearchNote(base)).toBeNull()                                   // 물어봤는데 0건
    expect(symbolSearchNote({ ...base, failure: new Error('끊김') })?.text)
      .not.toBe(SEARCHING_ALL_NOTE)                                             // 실패는 실패로 말한다
  })

  it('검색어가 비어 있으면 기다리는 말도 안 한다(=인기 종목 목록)', () => {
    expect(symbolSearchNote({ ...base, query: '   ', settledQuery: null })).toBeNull()
  })

  it('서버 호출이 실패하면 사유를 적고, «없다» 가 아니라고 못박는다', () => {
    const note = symbolSearchNote({ ...base, failure: new Error('네트워크 연결이 끊겼습니다') })
    expect(note?.text).toBe(`네트워크 연결이 끊겼습니다 — ${NOT_A_ZERO_RESULT}`)
  })

  it('사유를 못 읽으면 대신할 말을 쓴다 — 빈 문장을 내지 않는다', () => {
    const note = symbolSearchNote({ ...base, failure: {} })
    expect(note?.text).toBe(`종목 목록을 불러오지 못했습니다. — ${NOT_A_ZERO_RESULT}`)
  })

  it('서버가 «못 물어봤다» 고 답하면 그 사유를 고쳐 쓰지 않는다', () => {
    const why = '거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다 — 잠시 후 다시 시도해 주세요.'
    expect(symbolSearchNote({ ...base, available: false, reason: why })?.text)
      .toBe(`${why} — ${NOT_A_ZERO_RESULT}`)
  })

  it('«못 물어봤다» 인데 사유가 비어 있어도 침묵하지 않는다', () => {
    expect(symbolSearchNote({ ...base, available: false, reason: '' })?.text)
      .toBe(`서버가 종목 목록을 가지고 있지 않습니다. — ${NOT_A_ZERO_RESULT}`)
  })

  it('「전체」 탭은 서버에 안 물었다 — 무엇을 하면 전 종목을 찾는지 말한다', () => {
    expect(symbolSearchNote({ ...base, tab: 'all', settledQuery: null })?.text).toBe(ALL_TAB_HINT)
    // 찾은 줄이 있으면 그 탭에서도 아무 말 안 한다.
    expect(symbolSearchNote({ ...base, tab: 'all', matchCount: 1 })).toBeNull()
  })
})

describe('그 한 문장은 PC 와 한 벌이다', () => {
  it('`검색 결과가 없다는 뜻이 아닙니다.` 는 PC 소스의 글자와 같다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/stockSearchNotice.ts'),
      'utf-8',
    )
    expect(pc).toContain(NOT_A_ZERO_RESULT)
  })

  /**
   * ★이 짝이 이 조각의 근거다★ PC `coinSearchNotice` 는 **답을 기다리는 갈래**를
   * 처음부터 갖고 있었고(`if (loading)` → 「…불러오는 중입니다...」) 폰에만 그 자리가
   * 0곳이었다. PC 에서 그 갈래가 없어지면 이 시험이 먼저 빨개져, 「어느 쪽이 맞나」를
   * 다음 회차가 다시 세게 한다.
   */
  it('PC 짝(`coinSearchNotice`)도 기다리는 갈래를 갖고 있다 — 폰만 없던 것이다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/coinSearchNotice.ts'),
      'utf-8',
    )
    expect(pc).toMatch(/if \(loading\)/)
    expect(pc).toContain('불러오는 중입니다')
  })

  it('기다리는 말은 폰의 집 어휘와 같은 꼴이다 — 새 말투를 만들지 않았다', () => {
    const house = readFileSync(resolve(__dirname, './mockTradingLoadState.ts'), 'utf-8')
    expect(house).toContain('불러오는 중입니다…')          // 같은 부류를 이미 고친 자리
    expect(SEARCHING_ALL_NOTE).toMatch(/중입니다…$/)
  })
})

describe('배선 — 화면이 실제로 서버에 묻는가(소스로 센다)', () => {
  const SRC = readFileSync(resolve(__dirname, '../ui/StockSearchModal.tsx'), 'utf-8')

  it('번들 검색만 하던 자리가 «번들 + 서버» 머지로 바뀌었다', () => {
    // 번들 결과는 따로 쥔다(부분실패 안내가 그 수를 센다) — 머지의 재료는 그 둘이다.
    expect(SRC).toContain('searchSymbols(query, tab)')
    expect(SRC).toContain('mergeSymbolHits(bundleHits, remote, 30)')
  })

  it('전 종목 검색 라우트를 실제로 부른다', () => {
    expect(SRC).toContain('api.searchMyPaperStocks(q, 30, market)')
    expect(SRC).toContain('paperSearchMarket(tab)')
  })

  it('타자마다 부르지 않는다 — 멎은 뒤 한 번', () => {
    expect(SRC).toContain('}, 300);')
    expect(SRC).toContain('clearTimeout(t)')
  })

  it('실패해도 번들 결과는 남기고 사유만 담는다', () => {
    expect(SRC).toContain('setRemote([]);')
    expect(SRC).toContain('failure: e ?? new Error(\'\')')
  })

  it('«못 물어봤다» 와 «0건» 을 갈라 담는다 — 그 구분을 버리지 않는다', () => {
    expect(SRC).toContain('available: data?.available !== false')
    expect(SRC).toContain("reason: data?.reason ?? ''")
  })

  it('빈 화면의 말을 화면에서 짓지 않는다 — 한 벌에서 받아 그린다', () => {
    expect(SRC).toContain('symbolSearchNote({')
    expect(SRC).toContain('{searchNote.text}')
    // 낼 말이 없는 갈래(=진짜 0건)에서는 종전 두 줄이 그대로 서야 한다.
    expect(SRC).toContain('검색 결과가 없습니다')
    expect(SRC).toContain('다른 키워드로 시도해보세요')
  })

  /**
   * ★순서가 이 조각의 전부다★ 기다리는 말이 **「검색 결과가 없습니다」 를 대신**
   * 서야 한다. 둘을 나란히 그리면 같은 회에 「찾는 중」 과 「없습니다」 가 함께 서서
   * 고친 것이 없어진다 — 그래서 판정이 있는 쪽이 이기는 것을 소스로 못박는다.
   */
  it('판정이 있으면 종전 두 줄을 **대신** 선다 — 같은 회에 둘 다 서지 않는다', () => {
    const i = SRC.indexOf('{searchNote.text}')
    const j = SRC.indexOf('검색 결과가 없습니다')
    expect(i).toBeGreaterThan(-1)
    expect(j).toBeGreaterThan(i)                 // 판정이 먼저(=삼항의 참 갈래)
    expect(SRC).toMatch(/searchNote \?\s*\(/)    // 있으면 그것만 그린다
  })

  it('모달이 닫혀 있으면 안 부른다 — 배경에서 요청이 나가지 않는다', () => {
    expect(SRC).toContain('if (!visible || !market || q.length < 1)')
  })
})

/**
 * 조각 — **번들에서 몇 줄은 찾아졌는데 서버 전 종목 검색이 실패한 회.**
 * 위 `symbolSearchNote` 는 여기서 침묵한다(찾은 줄이 있으니). 그때 뜬 목록은 기기에
 * 담긴 149개뿐인데 화면은 정상 목록처럼 보이므로, 고객이 그걸 «전부» 로 읽는다.
 */
describe('symbolSearchPartialNote — 번들만 뜬 목록을 «전부» 로 보이게 두지 않는다', () => {
  const base = {
    query: '삼성',
    tab: 'stock' as const,
    settledQuery: '삼성',
    failure: null as unknown,
    available: true,
    reason: '',
    matchCount: 3,
    bundleUsed: true,
  }

  it('서버가 던진 회 — 관측사실 + 사유를 낸다', () => {
    const note = symbolSearchPartialNote({ ...base, failure: new Error('Network request failed') })
    expect(note).not.toBeNull()
    expect(note!.text.startsWith(PARTIAL_OBSERVED)).toBe(true)
    expect(note!.text.length).toBeGreaterThan(PARTIAL_OBSERVED.length + 1)
  })

  it('서버가 «못 물어봤다» 고 답한 회 — 서버가 준 사유를 고쳐 쓰지 않는다', () => {
    const note = symbolSearchPartialNote({
      ...base,
      available: false,
      reason: '상장목록을 아직 받지 못했습니다.',
    })
    expect(note!.text).toBe(`${PARTIAL_OBSERVED} 상장목록을 아직 받지 못했습니다.`)
  })

  it('사유가 안 온 «못 물어봤다» 회도 침묵하지 않는다', () => {
    const note = symbolSearchPartialNote({ ...base, available: false, reason: '   ' })
    expect(note!.text).toBe(`${PARTIAL_OBSERVED} 서버가 종목 목록을 가지고 있지 않습니다.`)
  })

  it('서버도 성공한 회는 종전대로 아무 말도 하지 않는다(목록이 온전하다)', () => {
    expect(symbolSearchPartialNote(base)).toBeNull()
  })

  it('뜬 줄이 0이면 이 말이 아니다 — 0건 안내가 맡는다', () => {
    expect(
      symbolSearchPartialNote({ ...base, matchCount: 0, failure: new Error('x') }),
    ).toBeNull()
    // 그 갈래는 `symbolSearchNote` 가 말한다 — 침묵이 생기지 않는다.
    expect(
      symbolSearchNote({ ...base, matchCount: 0, failure: new Error('x') }),
    ).not.toBeNull()
  })

  it('번들이 한 줄도 안 맞혔으면 «앱에 담긴 종목뿐» 이라고 말하지 않는다(§178)', () => {
    expect(
      symbolSearchPartialNote({ ...base, bundleUsed: false, failure: new Error('x') }),
    ).toBeNull()
  })

  it('「전체」 탭은 서버에 안 물었다 — 실패했다고 말하지 않는다', () => {
    const note = symbolSearchPartialNote({ ...base, tab: 'all', failure: new Error('x') })
    expect(note!.text).not.toContain(PARTIAL_OBSERVED)   // 실패한 적이 없다
    expect(note!.text).not.toContain('x')                // 앞선 사유를 옮겨 붙이지도 않는다
  })

  /* ★「전체」 탭에서 몇 줄이 뜬 회 — 종전에는 한 글자도 안 나왔다★
     그 탭은 서버에 아예 안 물으므로 뜬 줄은 **언제나** 기기에 담긴 149개뿐인데,
     0건인 회에만 안내가 서고 몇 줄이 뜬 회는 정상 목록으로 보였다(§178). */
  it('★「전체」 탭은 몇 줄이 떠도 «기기에 담긴 목록뿐» 이라고 말한다★', () => {
    const note = symbolSearchPartialNote({ ...base, tab: 'all' })
    expect(note?.text).toBe(ALL_TAB_HINT)
  })

  it('0건인 회와 몇 줄이 뜬 회가 「전체」 탭에서 같은 한 벌을 쓴다(사본 0개)', () => {
    const zero = symbolSearchNote({ ...base, tab: 'all', matchCount: 0 })
    const some = symbolSearchPartialNote({ ...base, tab: 'all' })
    expect(zero?.text).toBe(some?.text)
  })

  it('「전체」 탭도 서버 답을 기다리는 창이 없다 — settledQuery 와 무관하게 말한다', () => {
    for (const settledQuery of ['카카오', null]) {
      expect(symbolSearchPartialNote({ ...base, tab: 'all', settledQuery })?.text)
        .toBe(ALL_TAB_HINT)
    }
  })

  it('「전체」 탭이라도 번들이 한 줄도 안 맞혔으면 말하지 않는다(§178)', () => {
    expect(symbolSearchPartialNote({ ...base, tab: 'all', bundleUsed: false })).toBeNull()
  })

  it('「전체」 탭에서 검색어가 비었으면(=인기 종목 목록) 아무 말도 하지 않는다', () => {
    expect(symbolSearchPartialNote({ ...base, tab: 'all', query: '   ' })).toBeNull()
  })

  it('자산군 탭은 종전 그대로다 — 서버도 성공하면 침묵한다', () => {
    for (const tab of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(symbolSearchPartialNote({ ...base, tab })).toBeNull()
    }
  })

  it('앞 검색어의 실패를 새 검색어에 옮겨 붙이지 않는다', () => {
    expect(
      symbolSearchPartialNote({ ...base, settledQuery: '카카오', failure: new Error('x') }),
    ).toBeNull()
    expect(
      symbolSearchPartialNote({ ...base, settledQuery: null, failure: new Error('x') }),
    ).toBeNull()
  })

  it('검색어가 비었으면(=인기 종목 목록) 아무 말도 하지 않는다', () => {
    expect(
      symbolSearchPartialNote({ ...base, query: '   ', failure: new Error('x') }),
    ).toBeNull()
  })

  it('두 판정은 같은 회에 둘 다 말하지 않는다 — 한쪽은 반드시 null 이다', () => {
    for (const matchCount of [0, 3]) {
      const input = { ...base, matchCount, failure: new Error('x') }
      const both = [symbolSearchNote(input), symbolSearchPartialNote(input)].filter(Boolean)
      expect(both).toHaveLength(1)
    }
  })

  it('★PC 와 한 글자도 같다★ 관측사실 줄을 PC 소스에서 직접 읽어 대조한다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/stockSearchNotice.ts'),
      'utf-8',
    )
    expect(pc).toContain(PARTIAL_OBSERVED)
  })
})

describe('배선 — 부분실패 안내가 실제로 화면에 그려지는가(소스로 센다)', () => {
  const SRC = readFileSync(resolve(__dirname, '../ui/StockSearchModal.tsx'), 'utf-8')

  it('화면이 판정을 부르고 그 글자를 그린다', () => {
    expect(SRC).toContain('symbolSearchPartialNote({')
    expect(SRC).toContain('{partialNote.text}')
  })

  it('번들이 맞힌 수를 넘긴다 — 화면이 제 손으로 판정하지 않는다', () => {
    expect(SRC).toContain('bundleUsed: bundleHits.length > 0')
  })

  it('결과 «아래» 에 둔다 — 이미 뜬 줄이 안 밀린다', () => {
    const rows = SRC.indexOf('results.map((s) => (')
    const note = SRC.indexOf('{partialNote.text}')
    expect(rows).toBeGreaterThan(0)
    expect(note).toBeGreaterThan(rows)
  })
})
