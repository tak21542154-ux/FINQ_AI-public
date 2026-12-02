import { describe, it, expect } from 'vitest'
import {
  infoFailNote,
  FINANCE_ROUTE,
  NEWS_ROUTE,
  DISCLOSURE_ROUTE,
  THEME_LIST_ROUTE,
  themeStocksRoute,
  themeInsightRoute,
  SCHEDULED_LIST_ROUTE,
  MARKET_OVERVIEW_ROUTE,
  marketQuoteRoute,
} from './infoFailNote'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

// `api/backend.ts` 의 `apiFetch` 가 실제로 짓는 문자열 그대로 만든다.
const httpErr = (path: string, status: number, body: string) =>
  new Error(`${path} → ${status}: ${body}`)

describe('infoFailNote — 사유를 버리지 않는다', () => {
  it('401 은 다시 로그인하라고 말하고, 다시 시도하라고 하지 않는다', () => {
    const n = infoFailNote(NEWS_ROUTE, httpErr('/api/market/news/005930', 401, ''))
    expect(n.head).toBe('로그인이 만료되었습니다')
    expect(n.detail).toContain('다시 로그인')
    expect(n.retryHelps).toBe(false)
    // ★"잠시 후 다시 시도" 는 이 갈래에서 거짓이다★ 자동 재발급까지 실패한 뒤라
    // 아무리 눌러도 안 풀린다. 종전 화면은 정확히 그 말을 했다.
    expect(n.detail).not.toContain('잠시 후')
  })

  it('404 는 기다리면 된다고 말하지 않는다 — 서버가 갱신돼야 한다', () => {
    const n = infoFailNote(DISCLOSURE_ROUTE, httpErr('/api/market/disclosures/005930', 404, ''))
    expect(n.head).toContain('서버가 제공하지 않습니다')
    expect(n.detail).toContain('서버 업데이트')
    expect(n.retryHelps).toBe(false)
  })

  it('5xx 는 백엔드가 준 detail 을 그대로 전하고 재시도를 권한다', () => {
    const n = infoFailNote(
      FINANCE_ROUTE,
      httpErr('/api/market/financials/005930', 503, '{"detail":"네이버 응답 없음"}'),
    )
    expect(n.head).toBe('재무정보 서버 오류 (HTTP 503)')
    expect(n.detail).toContain('네이버 응답 없음')   // 우리가 고쳐 쓰지 않는다
    expect(n.retryHelps).toBe(true)
  })

  it('JSON 이 아닌 오류 본문은 화면에 그대로 붙이지 않는다', () => {
    // 스택 트레이스·HTML 오류 페이지가 빈상태에 통째로 쏟아지는 것을 막는다.
    const n = infoFailNote(
      FINANCE_ROUTE,
      httpErr('/api/market/financials/005930', 500, '<html><body>Bad Gateway</body></html>'),
    )
    expect(n.detail).not.toContain('<html>')
    expect(n.head).toContain('HTTP 500')
  })

  it('타임아웃 문구는 우리 클라이언트가 지은 말 그대로 전한다', () => {
    // `timedFetch` 가 던지는 실제 문장.
    const msg = '서버가 응답하지 않습니다(110초 대기). 잠시 후 다시 시도해 주세요.'
    const n = infoFailNote(NEWS_ROUTE, new Error(msg))
    expect(n.detail).toContain(msg)
    expect(n.retryHelps).toBe(true)
  })

  it('기술 문자열은 앞세우지 않고 뒤로 내린다', () => {
    const n = infoFailNote(NEWS_ROUTE, new Error('Failed to fetch'))
    expect(n.head).toBe('서버에 연결하지 못했습니다')
    // ★조각 ᵈʳᵛ-g⁶ᵃ¹(2026-09-20)★ 종전에는 「네트워크 연결을 확인해 주세요.」였다.
    // `Failed to fetch` 는 고객 인터넷인지 우리 서버가 내려간 것인지 말해 주지 않는다 —
    // 고객 탓으로 단정하면 서버가 죽은 날 고객이 자기 공유기만 붙잡는다.
    expect(n.detail).not.toContain('네트워크 연결을 확인')
    expect(n.detail).toContain(NETWORK_FAIL_CAUSE)
    expect(n.detail).toContain('Failed to fetch')
  })

  it('사유를 한 마디도 못 얻으면 지어내지 않는다', () => {
    const n = infoFailNote(FINANCE_ROUTE, undefined)
    expect(n.head).toBe('재무정보를 불러올 수 없습니다')
    expect(n.retryHelps).toBe(true)
  })

  it('어느 요청이 막혔는지는 어느 갈래에서든 적는다', () => {
    const errs: unknown[] = [
      httpErr('/x', 401, ''),
      httpErr('/x', 404, ''),
      httpErr('/x', 500, ''),
      httpErr('/x', 400, ''),
      new Error('서버가 응답하지 않습니다'),
      new Error('Failed to fetch'),
      undefined,
    ]
    for (const e of errs) {
      expect(infoFailNote(NEWS_ROUTE, e).detail).toContain('요청: 뉴스 /api/market/news')
    }
  })

  it('탭마다 제 이름으로 말한다 — 한쪽 사유로 다른 쪽을 대신 말하지 않는다', () => {
    expect(infoFailNote(FINANCE_ROUTE, httpErr('/x', 500, '')).head).toContain('재무정보')
    expect(infoFailNote(NEWS_ROUTE, httpErr('/x', 500, '')).head).toContain('뉴스')
    expect(infoFailNote(DISCLOSURE_ROUTE, httpErr('/x', 500, '')).head).toContain('공시')
  })
})

// ── 테마 패널 세 라우트 (조각 ㋿¹⁴¹) ────────────────────────────────────────
// `ThemePanel.tsx` 의 로더 셋이 `catch { setXError(true) }` 로 사유를 버리고
// 401·404·500 을 전부 「(백엔드 연결 확인)」 한 마디로 냈다. 그 셋이 이제 서로
// 다른 말을 하는지, 그리고 기존 세 탭의 문구가 한 글자도 안 바뀌었는지를 못박는다.
describe('infoFailNote — 테마 패널', () => {
  it('401 은 세 곳 모두 다시 로그인하라고 말한다 — 연결을 의심하게 하지 않는다', () => {
    for (const r of [THEME_LIST_ROUTE, themeStocksRoute(12), themeInsightRoute(12)]) {
      const n = infoFailNote(r, httpErr('/x', 401, ''))
      expect(n.head).toBe('로그인이 만료되었습니다')
      expect(n.retryHelps).toBe(false)
      expect(n.detail).not.toContain('연결을 확인')
    }
  })

  it('404(서버 미배포)와 500(서버 오류)은 고객이 할 일이 다르므로 갈라 말한다', () => {
    const notFound = infoFailNote(THEME_LIST_ROUTE, httpErr('/x', 404, ''))
    const boom = infoFailNote(THEME_LIST_ROUTE, httpErr('/x', 500, ''))
    expect(notFound.retryHelps).toBe(false)
    expect(boom.retryHelps).toBe(true)
    expect(notFound.head).not.toBe(boom.head)
  })

  it('테마번호가 경로에 남는다 — 문의가 오면 어느 테마였는지 갈린다', () => {
    expect(infoFailNote(themeStocksRoute(42), httpErr('/x', 500, '')).detail)
      .toContain('/api/market/themes/42')
    expect(infoFailNote(themeInsightRoute(42), httpErr('/x', 500, '')).detail)
      .toContain('/api/market/themes/42/insight')
  })

  it("받침이 있는 라벨에 '를' 을 붙이지 않는다 — 「소속 종목를」 이 되지 않는다", () => {
    const r = themeStocksRoute(1)
    expect(infoFailNote(r, httpErr('/x', 403, '')).head).toBe('소속 종목을 볼 권한이 없습니다')
    expect(infoFailNote(r, httpErr('/x', 404, '')).head).toBe('소속 종목을 서버가 제공하지 않습니다')
    expect(infoFailNote(r, undefined).head).toBe('소속 종목을 불러올 수 없습니다')
  })

  it('받침 없는 기존 세 라벨의 문구는 한 글자도 안 바뀐다', () => {
    expect(infoFailNote(FINANCE_ROUTE, httpErr('/x', 403, '')).head).toBe('재무정보를 볼 권한이 없습니다')
    expect(infoFailNote(NEWS_ROUTE, httpErr('/x', 404, '')).head).toBe('뉴스를 서버가 제공하지 않습니다')
    expect(infoFailNote(DISCLOSURE_ROUTE, undefined).head).toBe('공시를 불러올 수 없습니다')
    expect(infoFailNote(THEME_LIST_ROUTE, undefined).head).toBe('테마 순위를 불러올 수 없습니다')
    // 한글이 아니면 판정 근거가 없다 — 종전대로 '를'.
    expect(infoFailNote({ label: 'AI', path: '/x' }, undefined).head).toBe('AI를 불러올 수 없습니다')
  })
})

describe('SCHEDULED_LIST_ROUTE — 예약 전략 목록(조각 ㋿¹⁴⁵)', () => {
  it("받침이 있는 라벨이라 '을' 을 붙인다 — 「예약 전략 목록를」 이 되지 않는다", () => {
    expect(infoFailNote(SCHEDULED_LIST_ROUTE, undefined).head).toBe('예약 전략 목록을 불러올 수 없습니다')
    expect(infoFailNote(SCHEDULED_LIST_ROUTE, httpErr('/x', 403, '')).head).toBe('예약 전략 목록을 볼 권한이 없습니다')
  })

  it('네 갈래가 서로 다른 말을 한다 — 고객이 할 일이 다르다', () => {
    const unauth = infoFailNote(SCHEDULED_LIST_ROUTE, httpErr('/x', 401, ''))
    const gone = infoFailNote(SCHEDULED_LIST_ROUTE, httpErr('/x', 404, ''))
    const boom = infoFailNote(SCHEDULED_LIST_ROUTE, httpErr('/x', 500, ''))
    const offline = infoFailNote(SCHEDULED_LIST_ROUTE, new Error('Failed to fetch'))
    const heads = [unauth.head, gone.head, boom.head, offline.head]
    expect(new Set(heads).size).toBe(4)
    // 401·404 는 아무리 눌러도 안 풀린다.
    expect(unauth.retryHelps).toBe(false)
    expect(gone.retryHelps).toBe(false)
    expect(boom.retryHelps).toBe(true)
    expect(offline.retryHelps).toBe(true)
  })

  it('어느 요청이 막혔는지가 둘째 줄에 남는다', () => {
    for (const err of [httpErr('/x', 500, ''), new Error('Failed to fetch'), undefined]) {
      expect(infoFailNote(SCHEDULED_LIST_ROUTE, err).detail).toContain('/api/strategies/scheduled')
    }
  })

  it("«없다» 고 말하지 않는다 — 조회 못 한 것을 '전략 없음' 으로 단정하던 것이 이 조각이다", () => {
    for (const err of [httpErr('/x', 401, ''), httpErr('/x', 404, ''), httpErr('/x', 500, ''), new Error('Failed to fetch'), undefined]) {
      const n = infoFailNote(SCHEDULED_LIST_ROUTE, err)
      expect(`${n.head} ${n.detail}`).not.toContain('전략 없음')
    }
  })
})

// ── 조각 ㋿¹⁷⁰ — 투자분석 대시보드 「시장 개요」 스트립 ────────────────────────
// 종전 화면은 사유와 무관하게 「시장 개요를 불러올 수 없습니다. (백엔드 미연결)」
// 한 마디였다. 401 은 **연결이 된 상태**라 그 말이 거짓이었다.
describe('infoFailNote — 시장 개요 스트립(㋿¹⁷⁰)', () => {
  it('401 은 세션이 끝난 것이라고 말한다 — 「백엔드 미연결」이 아니다', () => {
    const n = infoFailNote(MARKET_OVERVIEW_ROUTE, httpErr('/api/market/overview', 401, ''))
    expect(n.head).toBe('로그인이 만료되었습니다')
    expect(n.retryHelps).toBe(false)
    expect(`${n.head} ${n.detail}`).not.toContain('미연결')
  })

  it('네 갈래가 서로 다른 말을 한다 — 고객이 할 일이 다르다', () => {
    const heads = [
      infoFailNote(MARKET_OVERVIEW_ROUTE, httpErr('/x', 401, '')).head,
      infoFailNote(MARKET_OVERVIEW_ROUTE, httpErr('/x', 404, '')).head,
      infoFailNote(MARKET_OVERVIEW_ROUTE, httpErr('/x', 500, '')).head,
      infoFailNote(MARKET_OVERVIEW_ROUTE, new Error('Failed to fetch')).head,
    ]
    expect(new Set(heads).size).toBe(4)
  })

  it('라벨의 조사가 맞는다 — 「시장 개요를」', () => {
    expect(infoFailNote(MARKET_OVERVIEW_ROUTE, httpErr('/x', 403, '')).head)
      .toBe('시장 개요를 볼 권한이 없습니다')
    expect(infoFailNote(MARKET_OVERVIEW_ROUTE, undefined).head)
      .toBe('시장 개요를 불러올 수 없습니다')
  })

  it('타임아웃(콜드스타트)은 우리 클라이언트가 쓴 말을 그대로 전한다', () => {
    const n = infoFailNote(
      MARKET_OVERVIEW_ROUTE,
      new Error('서버가 응답하지 않습니다(110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    )
    expect(n.detail).toContain('절전에서 깨어나는 중')
    expect(n.retryHelps).toBe(true)
  })

  it('어느 요청이 막혔는지가 둘째 줄에 남는다', () => {
    for (const err of [httpErr('/x', 500, ''), new Error('Failed to fetch'), undefined]) {
      expect(infoFailNote(MARKET_OVERVIEW_ROUTE, err).detail).toContain('/api/market/overview')
    }
  })
})

// ── 선택 종목 현재가(㋿¹⁷⁰‴) ────────────────────────────────────────────────
// 이 실패는 **빈상태로 보이지도 않는다** — 화면은 등락 상위 목록이 준 값을 계속
// 그린다. 그래서 «왜 실시간 시세가 아닌가» 를 말할 곳이 이 두 줄뿐이다.
describe('infoFailNote — 선택 종목 현재가(㋿¹⁷⁰‴)', () => {
  it('401 은 다시 로그인하라고 말한다 — 기다리라고 하지 않는다', () => {
    const n = infoFailNote(marketQuoteRoute('kr_stock'), httpErr('/api/market/quote', 401, ''))
    expect(n.head).toBe('로그인이 만료되었습니다')
    expect(n.retryHelps).toBe(false)
    expect(n.detail).not.toContain('잠시 후')
  })

  it('네 갈래가 서로 다른 말을 한다 — 고객이 할 일이 다르다', () => {
    const heads = [
      infoFailNote(marketQuoteRoute('coin'), httpErr('/x', 401, '')).head,
      infoFailNote(marketQuoteRoute('coin'), httpErr('/x', 404, '')).head,
      infoFailNote(marketQuoteRoute('coin'), httpErr('/x', 500, '')).head,
      infoFailNote(marketQuoteRoute('coin'), new Error('Failed to fetch')).head,
    ]
    expect(new Set(heads).size).toBe(4)
  })

  it('라벨의 조사가 맞는다 — 「현재가를」', () => {
    expect(infoFailNote(marketQuoteRoute('coin'), httpErr('/x', 403, '')).head)
      .toBe('현재가를 볼 권한이 없습니다')
    expect(infoFailNote(marketQuoteRoute('coin'), undefined).head)
      .toBe('현재가를 불러올 수 없습니다')
  })

  it('어느 자산이었는지가 둘째 줄에 남는다', () => {
    for (const asset of ['coin', 'kr_stock', 'us_stock']) {
      expect(infoFailNote(marketQuoteRoute(asset), httpErr('/x', 500, '')).detail)
        .toContain(`/api/market/quote?asset=${asset}`)
    }
  })

  // ★꼬리 길이가 곧 차트 손실인 자리다★ 이 줄은 빈 컬럼이 아니라 좁은 칸에 뜨고,
  // 좁은 모드에서는 패널이 `h-[18.75rem]` 고정이라 늘어난 만큼 차트가 준다.
  // 실측(`_measure_quotefail.cjs`)으로 `&symbol=` 을 빼기로 정했으므로 못박는다.
  it('라우트 꼬리에 종목 코드를 싣지 않는다 — 좁은 칸에서 줄이 하나 더 는다', () => {
    const n = infoFailNote(marketQuoteRoute('kr_stock'), httpErr('/x', 404, ''))
    expect(n.detail).not.toContain('symbol')
  })
})
