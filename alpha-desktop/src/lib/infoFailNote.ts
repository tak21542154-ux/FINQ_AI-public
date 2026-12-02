// PC 정보 패널(재무·뉴스·공시) 실패 빈상태의 문구 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ `FinancePanel.tsx` 의 세 로더가 전부
// `catch { setXState('error') }` 로 예외를 **통째로 버렸다.** 그래서 사유와
// 무관하게 아래 한 마디만 떴다:
//   · 재무 — "재무정보를 불러올 수 없습니다 / 잠시 후 다시 시도하세요"
//   · 뉴스 — "뉴스를 불러올 수 없습니다"   (둘째 줄조차 없다)
//   · 공시 — "공시를 불러올 수 없습니다"
// 그런데 버려진 예외는 이미 사유를 들고 있다(`api/backend.ts`):
//   · `${path} → ${status}: ${body}`            (`apiFetch:248`)
//   · `서버가 20초 안에 응답하지 않았습니다. …`   (`timedFetch:191`)
//   · `서버가 응답하지 않습니다(110초 대기). …`   (`timedFetch:208`)
//   · `Failed to fetch`                          (브라우저/네트워크)
//
// ★"잠시 후 다시 시도하세요" 가 거짓이 되는 갈래가 실제로 있다★
// 세 라우트는 로그인이 필요하고(`app/api/routes/market.py` 의 `Depends`),
// `apiFetch` 는 401 을 받으면 refresh 로 한 번 되살려 본 뒤 **그래도 401 이면**
// 던진다. 즉 화면에 401 이 닿았다는 것은 세션이 정말 끝났다는 뜻이다 —
// 그때 "잠시 후 다시 시도" 는 아무리 눌러도 안 풀린다(§178). 404 도 같다.
//
// ★사유를 지어내지 않는다★ 상태코드는 읽지만(그건 서버가 말한 사실이다) 본문을
// 해석하지는 않는다. 백엔드가 `detail` 을 줬으면 **그 말 그대로** 전하고,
// 어느 요청이 막혔는지만 덧붙인다. 폰 쪽 `quoteFailNote.ts`·`issueFailNote.ts`
// 와 같은 규칙이고, 어휘는 호가 쪽 `orderbookFailText.ts` 를 따른다
// (같은 원인에 같은 말 — 기기·패널마다 다른 말을 하지 않는다).
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

/** 막힌 요청. 사유만으로는 세 탭 중 어디가 막혔는지 안 읽힌다. */
export interface InfoRoute {
  /** 고객이 읽는 이름 — '재무정보', '뉴스', '공시'. */
  label: string
  /** 실제 경로. 문의가 오면 이 한 줄로 어느 라우트인지 바로 갈린다. */
  path: string
}

export const FINANCE_ROUTE: InfoRoute = { label: '재무정보', path: '/api/market/financials' }
export const NEWS_ROUTE: InfoRoute = { label: '뉴스', path: '/api/market/news' }
export const DISCLOSURE_ROUTE: InfoRoute = { label: '공시', path: '/api/market/disclosures' }

// ── 테마 패널(테마 순위·소속 종목·AI 분석 사유) ─────────────────────────────
// 이 셋도 같은 병에 걸려 있었다(2026-09-04 조각 ㋿¹⁴¹). `ThemePanel.tsx` 의 로더
// 셋이 `catch { setXError(true) }` 로 예외를 버려, 401(세션 만료)·404(서버 미배포)·
// 500 이 전부 화면에서 「(백엔드 연결 확인)」 한 마디로 합류했다 — 아무리 눌러도
// 안 풀리는 갈래에서 고객이 자기 네트워크만 들여다봤다. 라우트는 셋 다 로그인이
// 필요하다(`app/api/routes/market.py`)이므로 위 세 라우트와 401 갈래가 같다.
// 경로에 테마번호가 들어가는 둘은 부르는 쪽에서 실제 번호로 만든다 — 문의가 오면
// 어느 테마였는지가 그 한 줄에 남는다.
export const THEME_LIST_ROUTE: InfoRoute = { label: '테마 순위', path: '/api/market/themes' }
export function themeStocksRoute(no: number): InfoRoute {
  return { label: '소속 종목', path: `/api/market/themes/${no}` }
}
export function themeInsightRoute(no: number): InfoRoute {
  return { label: '분석 사유', path: `/api/market/themes/${no}/insight` }
}

// ── 예약 전략 목록(PC 전략탭 「진행 중」) ─────────────────────────────────────
// 같은 병이다(2026-09-04 조각 ㋿¹⁴⁵). `ScheduledStrategyPanel.load()` 가
// `catch {}` 로 사유를 통째로 버리고 목록을 그대로 뒀는데, **한 번도 동기화된 적이
// 없는 고객**(캐시 `updatedAt === 0` — 새 PC·재설치·로그아웃 뒤)에게는 그 화면이
// 「진행 중인 전략 없음」이라고 **단정**한다. 서버에 못 닿았는데 «없다» 고 말하는
// 것이라 §178 위반이고, 실제로 걸어 둔 예약 전략이 사라진 줄 안 고객이 같은 전략을
// 다시 거는 길이다(서버 엔진은 앱이 꺼져 있어도 도는데 화면만 «없다» 고 한다).
// 이 라우트도 로그인이 필요하므로(`app/api/routes/strategies.py`) 401 갈래가 위와 같다.
export const SCHEDULED_LIST_ROUTE: InfoRoute = {
  label: '예약 전략 목록',
  path: '/api/strategies/scheduled',
}

// ── PC 상단 종목 검색(전종목) ────────────────────────────────────────────────
// 같은 병이다(2026-09-04 조각 ㋿¹⁴⁷). `StockInfoBar` 의 검색 효과가
// `catch { setRemoteStocks([]) }` 로 예외를 통째로 버려, 번들 95종목 밖의 종목을
// 친 고객에게 드롭다운이 **아예 안 떴다** — 침묵이 «그런 종목 없음» 으로 읽혔다.
// 이 라우트도 로그인이 필요하므로(`app/api/routes/paper_trading.py` 의 `Depends`)
// 401 갈래가 위와 같다.
export const STOCK_SEARCH_ROUTE: InfoRoute = {
  label: '종목 검색',
  path: '/api/paper-trading/search',
}

// ── 임베드 캔들 차트(투자분석 대시보드 · 조건검색 결과 · 테마 패널) ──────────
// 같은 병이다(2026-09-04 조각 ㋿¹⁶⁸). `SymbolCandleChart` 의 로더가
// `catch { rows = [] }` 로 예외를 통째로 버리고, 그 빈 배열을 «조회는 됐는데 캔들
// 0개» 와 **같은 상태**로 합류시켜 넷 다 「차트 데이터를 불러오지 못했습니다.」 +
// 「다시 시도」 버튼으로 그렸다 — 세션이 끝난 401 갈래에서는 눌러도 안 풀린다.
// 이 라우트도 로그인이 필요하므로(`app/api/routes/market.py` 의 `Depends`)
// 401 갈래가 위와 같다. 경로의 `{code}` 는 종목마다 달라 자리표시자로 둔다 —
// 어느 라우트인지가 갈리면 충분하고, 종목은 화면이 이미 보여 주고 있다.
export const MARKET_CHART_ROUTE: InfoRoute = {
  label: '차트',
  path: '/api/market/chart/{code}',
}

// ── 투자분석 대시보드 상단 「시장 개요」 스트립 ──────────────────────────────
// 같은 병이다(2026-09-04 조각 ㋿¹⁷⁰). `api/backend.ts` 의 `fetchMarketOverview` 가
// `catch { return null }` 로 예외를 **인자로 받지도 않고** 버려, 화면이 그 `null` 만
// 보고 「시장 개요를 불러올 수 없습니다. **(백엔드 미연결)**」 한 마디를 찍었다 —
// 원인을 **단정**하는 말인데, 이 라우트도 로그인이 필요하므로
// (`app/api/routes/market_dashboard.py:380` 의 `Depends(get_current_user)`)
// refresh 까지 실패한 401 갈래에서는 **백엔드에 연결은 됐고 세션이 끝난 것**이다.
// 그 고객은 자기 네트워크를 들여다보게 되고, 기다려도 안 풀린다(§178).
export const MARKET_OVERVIEW_ROUTE: InfoRoute = {
  label: '시장 개요',
  path: '/api/market/overview',
}

// ── 투자분석 대시보드 좌측 「등락 상위」 리스트 ──────────────────────────────
// 바로 위와 **같은 화면의 같은 병**이다(2026-09-04 조각 ㋿¹⁷⁰′). `fetchMarketMovers`
// 도 `catch { return null }` 로 예외를 버렸고, 화면은 그 `null` 한 칸만 보고
// 빈상태 둘째 줄에 늘 「백엔드에 연결하지 못했습니다. 연결을 확인해주세요.」를
// 찍었다. 이 라우트도 로그인이 필요하므로
// (`app/api/routes/market_dashboard.py:445` 의 `Depends(get_current_user)`)
// refresh 까지 실패한 401 갈래에서는 **연결은 됐고 세션이 끝난 것**이다 —
// 그 고객은 자기 네트워크를 들여다보게 되고, 기다려도 안 풀린다(§178).
// ★자산별로 라우트가 갈리므로 함수다★ 세 토글(코인·국내주식·미국주식)이 같은
// 경로에 `?asset=` 만 바꿔 부른다. 문의가 오면 어느 자산이었는지가 그 한 줄에
// 남는다(`themeStocksRoute` 와 같은 방식). `limit` 은 화면이 늘 10 이라 뺀다 —
// 갈래를 가르지 않는 값은 적지 않는다.
export function marketMoversRoute(asset: string): InfoRoute {
  return { label: '등락 상위', path: `/api/market/movers?asset=${asset}` }
}

// ── 투자분석 대시보드 「선택 종목 현재가」(이름 옆 숫자) ─────────────────────
// 같은 화면의 **세 번째** 같은 병이다(2026-09-05 조각 ㋿¹⁷⁰‴). `fetchMarketQuote`
// 도 `catch { return null }` 로 예외를 버렸다. 위 둘과 다른 점은 이 실패가
// **빈상태로 보이지도 않는다**는 것이다 — 화면은 등락 상위 목록이 준 값으로
// 폴백해 숫자를 그대로 그린다. 조각 ㋿¹⁷⁰″ 가 「HH:MM 기준 · 목록에서 받은 값」
// 한 줄을 붙여 *무엇을 그리는 중인지*는 말하게 했지만, **왜 실시간 시세가
// 없는지**는 여전히 아무도 말하지 않는다. 이 라우트도 로그인이 필요하므로
// (`app/api/routes/market_dashboard.py` 의 `Depends`) refresh 까지 실패한
// 401 갈래에서는 다시 로그인해야 풀리는데, 고객은 그냥 느린 줄 알고 기다린다.
// ★자산별로 갈리므로 함수다★ `marketMoversRoute` 와 같은 방식.
// ★`symbol` 은 적지 않는다 — 재고 뺐다★ 이 줄이 뜨는 자리는 빈 컬럼이 아니라
// **차트 높이를 그대로 깎는 좁은 칸**이라(`MARKET_OVERVIEW_ROUTE`·`marketMoversRoute`
// 와 다른 점) 꼬리 길이가 곧 차트 손실이다. 실측(`_measure_quotefail.cjs`,
// 좁은 모드 최악폭 346px): `&symbol={code}` 를 달면 100% 에서 사유줄이 2줄→3줄로
// 늘어 칸이 46→58px 가 된다(패널 300px 고정). 빼도 어느 라우트인지는 그대로
// 갈리고, **어느 종목이었는지는 이 줄 바로 위 헤더가 이미 보여 주고 있다**
// (`MARKET_CHART_ROUTE` 가 `{code}` 를 남긴 것은 경로 **세그먼트**라 빼면 경로가
// 아예 안 되기 때문이고, 여기는 쿼리라 사정이 다르다).
export function marketQuoteRoute(asset: string): InfoRoute {
  return { label: '현재가', path: `/api/market/quote?asset=${asset}` }
}

export interface InfoFailNote {
  /** 빈상태 첫 줄 — 무엇이 막혔는가. */
  head: string
  /** 빈상태 둘째 줄 — 왜 막혔고 무엇을 하면 되는가. */
  detail: string
  /**
   * 다시 시도하면 풀릴 수 있는 사유인가.
   * false 면 '잠시 후 다시 시도' 라고 말하지 않는다 — 눌러도 안 풀린다.
   */
  retryHelps: boolean
}

/** 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 null — 지어내지 않는다. */
function rawMessage(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const t = msg.trim()
  return t || null
}

/**
 * `apiFetch` 가 지은 `${path} → ${status}: ${body}` 에서 상태코드와 본문을 꺼낸다.
 * 형식이 아니면 `null` — 다른 갈래(타임아웃·네트워크)로 넘긴다.
 */
function parseHttpError(raw: string): { status: number; body: string } | null {
  const m = /→\s*(\d{3}):\s*([\s\S]*)$/.exec(raw)
  if (!m) return null
  return { status: Number(m[1]), body: m[2].trim() }
}

/**
 * FastAPI 오류 본문(`{"detail": "..."}`)에서 사람이 읽을 말만 꺼낸다.
 * JSON 이 아니거나 `detail` 이 문자열이 아니면 null — 원문을 그대로 쓰지 않는다
 * (스택 트레이스·HTML 오류 페이지가 그대로 화면에 뜨는 것을 막는다).
 */
function detailOf(body: string): string | null {
  if (!body.startsWith('{')) return null
  try {
    const parsed: unknown = JSON.parse(body)
    const d = (parsed as { detail?: unknown } | null)?.detail
    return typeof d === 'string' && d.trim() ? d.trim() : null
  } catch {
    return null
  }
}

// 한글이 한 자라도 있으면 **사람에게 보이라고 지은 말**이다(우리 클라이언트가
// 지은 한국어 메시지). 없으면 `Failed to fetch` 같은 기술 문자열이라 그것만
// 띄우면 고객이 할 수 있는 일이 없다.
// ★뜻을 읽는 게 아니라 글자 종류만 본다★ 사유를 해석하지 않는다는 규칙을 지킨다.
const HAS_HANGUL = /[가-힣]/

/**
 * 목적격 조사 — 받침이 있으면 '을', 없으면 '를'.
 *
 * ★왜 필요해졌나★ 이 파일이 생길 때의 라벨은 셋 다 받침이 없어서('재무정보'·
 * '뉴스'·'공시') `${label}를` 로 굳어 있었다. 테마 쪽 '소속 종목' 이 들어오면서
 * 「소속 종목를 볼 권한이 없습니다」 가 된다. 한글이 아니면(영문·숫자) 판정할
 * 근거가 없으므로 **종전대로 '를'** 을 쓴다 — 세 라우트의 문구는 한 글자도 안 바뀐다.
 */
function objParticle(label: string): '을' | '를' {
  const last = label.trim().slice(-1)
  const c = last.charCodeAt(0)
  if (c < 0xac00 || c > 0xd7a3) return '를'
  return (c - 0xac00) % 28 === 0 ? '를' : '을'
}

/** 둘째 줄 꼬리 — 어느 요청이 막혔는지. */
function routeTail(route: InfoRoute): string {
  return `요청: ${route.label} ${route.path}`
}

function join(...parts: (string | null)[]): string {
  return parts.filter((s): s is string => !!s && !!s.trim()).join(' · ')
}

/**
 * 실패 예외 → 빈상태 두 줄.
 *
 * 사유를 한 마디도 못 얻으면 종전 문구를 그대로 쓴다(모르는 것을 아는 척하지
 * 않는다). 그때도 둘째 줄에 라우트는 적는다 — 문의가 오면 그 한 줄로 갈린다.
 */
export function infoFailNote(route: InfoRoute, err: unknown): InfoFailNote {
  const raw = rawMessage(err)
  const http = raw ? parseHttpError(raw) : null

  if (http) {
    const detail = detailOf(http.body)
    const { status } = http

    if (status === 401) {
      return {
        head: '로그인이 만료되었습니다',
        // 자동 재발급(refresh)까지 실패한 뒤다 — 기다려서 풀리지 않는다.
        detail: join('다시 로그인해 주세요. 새로고침으로는 풀리지 않습니다.', routeTail(route)),
        retryHelps: false,
      }
    }
    if (status === 403) {
      return {
        head: `${route.label}${objParticle(route.label)} 볼 권한이 없습니다`,
        detail: join(detail, routeTail(route)),
        retryHelps: false,
      }
    }
    if (status === 404) {
      return {
        head: `${route.label}${objParticle(route.label)} 서버가 제공하지 않습니다`,
        // 호가 쪽 `orderbookFailText.ts` 의 'not_deployed' 와 같은 말을 쓴다.
        detail: join('서버 업데이트가 필요합니다. 앱을 다시 켜도 달라지지 않습니다.', routeTail(route)),
        retryHelps: false,
      }
    }
    if (status >= 500) {
      return {
        head: `${route.label} 서버 오류 (HTTP ${status})`,
        detail: join(detail, '잠시 후 다시 시도해 주세요.', routeTail(route)),
        retryHelps: true,
      }
    }
    return {
      head: `${route.label} 요청이 거절되었습니다 (HTTP ${status})`,
      detail: join(detail, routeTail(route)),
      // 4xx 는 다시 눌러도 같은 답이 온다.
      retryHelps: false,
    }
  }

  if (raw && HAS_HANGUL.test(raw)) {
    // 타임아웃·콜드스타트 — 우리 클라이언트가 이미 무엇을 하라고 적어 뒀다.
    // 그 말을 고쳐 쓰지 않는다.
    return {
      head: `${route.label}${objParticle(route.label)} 불러오지 못했습니다`,
      detail: join(raw, routeTail(route)),
      retryHelps: true,
    }
  }

  if (raw) {
    // `Failed to fetch` 같은 기술 문자열 — 앞세우지 않고 뒤에 붙인다.
    return {
      head: '서버에 연결하지 못했습니다',
      // ★닿지 못한 «이유» 를 고르지 않는다(§178 · 2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ¹)★
      // 여기까지 온 `raw` 는 `Failed to fetch` 꼴이라 원인을 말해 주지 않는다.
      detail: join(`${NETWORK_FAIL_CAUSE}.`, routeTail(route), raw),
      retryHelps: true,
    }
  }

  return {
    head: `${route.label}${objParticle(route.label)} 불러올 수 없습니다`,
    detail: join('잠시 후 다시 시도해 주세요.', routeTail(route)),
    retryHelps: true,
  }
}
