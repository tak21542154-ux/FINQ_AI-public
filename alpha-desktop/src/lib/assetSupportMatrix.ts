/**
 * assetSupportMatrix — 「자산군마다 무엇이 되고 무엇이 안 되는가」 한 표 (순수 · PC)
 *
 * ★왜 있나 — BACKLOG ⓐ-3(2026-09-07)★ 「실계좌 매매 최종 검증 — 자산군별로
 * '지원함/안 함'을 표로 확정」 항목이 조각 1~21 을 거치는 동안 **표 자체는 끝내
 * 안 만들어졌다.** 지금 화면이 하는 말은 전부 **고른 뒤에** 나온다:
 *   · 국내 선물·옵션의 「실주문 미전송」 → 소분류를 고른 뒤 `subNotice`(조각 1)
 *   · 모의가 어디에 붙는지            → 거래소·연결방식까지 고르고 모의를 켠 뒤
 *                                       `paperModeInfo`(조각 2)
 * 즉 **고르기 전에 자산군끼리 견주어 볼 자리가 없었다.** 국내 선물·옵션을 고르면
 * 실주문이 한 건도 안 나간다는 사실을, 고객은 거기까지 들어가 봐야 안다.
 *
 * ★규칙을 두 벌로 만들지 않는다★ 이 파일은 **판정을 새로 짓지 않는다.**
 *   · 모의 칸  = `paperModeInfo()` 의 `kind` 를 그대로 읽는다(조각 2 의 실측표).
 *   · 준비중   = `brokerCatalog.CATEGORIES` 의 `sub.ready`.
 *   · 이름     = `assetClassLabel.ASSET_CLASS_NAMES`.
 * 새로 적는 것은 **실전 주문이 어디서 나가는가** 한 칸뿐이고, 그 근거는 아래와 같다.
 *
 * ★실전 칸의 근거 — 2026-09-07 백엔드 소스 실측(추측 0건)★
 *   · `stock` + `ocx`  → `UnifiedRegistry.execution_location()` 이 **local-bridge**
 *     (`unified_registry.py` — `ct=="ocx" and bt in BRIDGE_OCX_BROKERS and ac=="stock"`).
 *     즉 주문은 서버가 아니라 **고객 PC 의 브리지(localhost:5000)** 를 거쳐 나간다
 *     → PC 가 꺼져 있으면 나가지 않는다.
 *   · 그 밖의 자산군 → 같은 함수가 **server**. 서버 엔진이 직접 전송한다.
 *   · `kr_futures` / `kr_options` → `kis_derivatives_broker._LIVE_ORDER_ENABLED = False`
 *     (42행). 주문은 **거절이 아니라 미전송**이고 200 + `ok:false` 로 돌아온다.
 *
 * ★§178 — 「검증됐다」고 말하지 않는다★ 이 표가 말하는 것은 **주문이 전송되는
 * 경로가 있는가**이지, 그 경로로 실제 체결까지 확인했다는 뜻이 아니다. 문구도
 * 「전송됩니다」·「전송되지 않습니다」로만 적는다.
 */
import { CATEGORIES, type LoginMethodId } from './brokerCatalog'
import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice'
import type { QuoteSourceRow } from '../api/backend'
import { paperModeInfo, type PaperKind } from './paperMode'
import { ASSET_CLASS_NAMES } from './assetClassLabel'
import type { AssetClass } from '../types'

export type CellState = 'ok' | 'limited' | 'no' | 'pending'

export interface MatrixCell {
  state: CellState
  /** 표 칸에 들어가는 짧은 말 */
  text: string
}

export interface MatrixRow {
  /** 이 줄의 자산군 — 서버가 준 시세 출처를 붙일 때 쓴다(없으면 빈 문자열). */
  assetClass: AssetClass | ''
  /** 표에서 이 줄을 가리키는 키 */
  id: string
  /** 어느 대분류(주식/코인/선물옵션)에 속하는가 — 묶어 그리는 데 쓴다 */
  categoryId: string
  categoryLabel: string
  /** '국내주식 · HTS 로그인' 처럼 자산군 + (갈리면) 연결방식 */
  label: string
  icon: string
  paper: MatrixCell
  live: MatrixCell
  /**
   * 시세를 어디서 받아오는가 — **서버가 답해 준 줄에만** 있다.
   * 서버를 못 불렀거나 그 자산군을 서버가 모르면 `undefined` 다(§178: 빈 칸으로 둔다).
   */
  quote?: MatrixCell
}

/** 모의가 어디에 붙는지 — `paperModeInfo().kind` 를 표 칸 한 줄로. */
const PAPER_CELL: Record<PaperKind, MatrixCell> = {
  builtin: { state: 'ok', text: '핀큐AI 안에서 가상 체결 · 연결 키 불필요' },
  'broker-demo': { state: 'ok', text: '증권사 모의투자 서버 · 모의 전용 앱키 필요' },
  'exchange-testnet': { state: 'limited', text: '거래소 테스트넷 · 테스트넷 키 필요' },
  'no-order': { state: 'no', text: '주문이 전송되지 않습니다' },
}

const LIVE_SERVER: MatrixCell = { state: 'ok', text: '핀큐AI 서버가 전송 · 24시간 가동' }
const LIVE_BRIDGE: MatrixCell = {
  state: 'limited',
  text: '내 PC 의 브리지를 거쳐 전송 · PC 가 켜져 있어야 합니다',
}
const LIVE_BLOCKED: MatrixCell = {
  state: 'no',
  text: '전송되지 않습니다 · 체결내역에도 남지 않습니다',
}
const PENDING: MatrixCell = { state: 'pending', text: '준비 중입니다' }

/** 표에 그릴 줄 하나의 재료. 연결방식이 갈리는 자산군은 방식마다 한 줄이다. */
interface RowSeed {
  assetClass: AssetClass | ''
  loginMethod: LoginMethodId | ''
  /** 자산군 이름 뒤에 붙는 단서 — 같은 자산군이 두 줄이거나, 이름만으로 부족할 때 */
  qualifier?: string
}

/**
 * 소분류 하나가 표에서 몇 줄이 되는가.
 *
 * ★줄을 자산군이 아니라 「고객이 겪는 결과」로 가른다★
 *   · 국내주식은 연결 방식(HTS/앱키)에 따라 모의도 실전도 **다른 곳**으로 간다.
 *   · 코인 「현물」 소분류는 자산군이 둘이다(`crypto`=국내 거래소 · `spot`=글로벌).
 *     둘의 모의가 서로 다르다(가상체결 vs 테스트넷) — 한 줄로 뭉치면 거짓이 된다.
 */
function seedsForSub(subId: string, assetClasses: readonly AssetClass[]): RowSeed[] {
  if (subId === 'stock_kr') {
    return [
      { assetClass: 'stock', loginMethod: 'ocx', qualifier: 'HTS 로그인' },
      { assetClass: 'stock', loginMethod: 'openapi', qualifier: '앱키(OpenAPI)' },
    ]
  }
  if (subId === 'coin_spot') {
    return [
      { assetClass: 'crypto', loginMethod: 'apikey', qualifier: '업비트·빗썸·코인원' },
      { assetClass: 'spot', loginMethod: 'apikey', qualifier: '글로벌 거래소' },
    ]
  }
  if (subId === 'deriv_kr') {
    // kr_futures 와 kr_options 는 같은 KIS 계좌·어댑터라 결과가 한 글자도 다르지 않다.
    return [{ assetClass: 'kr_futures', loginMethod: 'openapi', qualifier: '선물·옵션' }]
  }
  const first = assetClasses[0]
  if (!first) return [{ assetClass: '', loginMethod: '' }]
  return [{ assetClass: first, loginMethod: 'apikey' }]
}

/** 실전 주문이 어디서 나가는가 — 위 독스트링의 실측표 그대로. */
function liveCell(assetClass: AssetClass | '', loginMethod: LoginMethodId | ''): MatrixCell {
  // ★판정은 한 벌이다★ 탭줄·계좌 표가 부르는 것과 같은 함수다.
  if (isLiveOrderBlockedAssetClass(assetClass)) return LIVE_BLOCKED
  if (assetClass === 'stock' && loginMethod === 'ocx') return LIVE_BRIDGE
  return LIVE_SERVER
}

/**
 * 자산군 × (모의 / 실전 주문) 표.
 *
 * ★이름을 지어내지 않는다(§178)★ `ASSET_CLASS_NAMES` 에 없는 자산군은 소분류
 * 이름(‘해외’ 등)을 그대로 쓴다 — 준비 중인 칸이 여기 해당한다.
 */
export function assetSupportMatrix(): MatrixRow[] {
  const rows: MatrixRow[] = []
  for (const c of CATEGORIES) {
    for (const s of c.subs) {
      for (const seed of seedsForSub(s.id, s.assetClasses)) {
        const name = seed.assetClass ? ASSET_CLASS_NAMES[seed.assetClass] : ''
        const base = name || `${c.label} · ${s.label}`
        const paperInfo = s.ready
          ? paperModeInfo(seed.assetClass, seed.loginMethod)
          : null
        rows.push({
          id: `${s.id}:${seed.assetClass || 'none'}:${seed.loginMethod || 'none'}`,
          assetClass: seed.assetClass,
          categoryId: c.id,
          categoryLabel: c.label,
          label: seed.qualifier ? `${base} · ${seed.qualifier}` : base,
          icon: s.icon,
          paper: !s.ready || !paperInfo ? PENDING : PAPER_CELL[paperInfo.kind],
          live: s.ready ? liveCell(seed.assetClass, seed.loginMethod) : PENDING,
        })
      }
    }
  }
  return rows
}

/**
 * 표 위에 적는 한 줄 요약 — **실전 주문이 나가지 않는 자산군이 있을 때만** 말한다.
 * 하나도 없으면 `null`(없는 경고를 만들지 않는다).
 */
export function blockedLiveSummary(rows: MatrixRow[]): string | null {
  const blocked = rows.filter((r) => r.live.state === 'no').map((r) => r.label)
  if (blocked.length === 0) return null
  return `${blocked.join(' · ')} 은(는) 전략을 켜도 실전 주문이 전송되지 않습니다 — 시세·잔고 조회와 전략 가동까지만 됩니다.`
}


/** 서버가 말한 실시간성 → 표 칸 색. `near`(지연될 수 있음)는 조건부(노랑)다. */
const QUOTE_STATE_CELL: Record<QuoteSourceRow['state'], CellState> = {
  realtime: 'ok',
  near: 'limited',
  delayed: 'no',
}

/**
 * 서버가 준 자산군별 시세 출처를 표의 '시세' 칸으로 붙인다.
 *
 * ★왜 서버가 필요한가 — BACKLOG ⓐ-3″★ 국내주식 시세가 장중 실시간(KIS)인지
 * 전일 종가(FDR 일봉)인지는 **운영 환경변수**가 정한다. 프론트 코드에서는 뽑을 수
 * 없어서 이 칸을 통째로 비워 뒀었다.
 *
 * ★§178 — 모르면 칸을 만들지 않는다★
 *   · `sources` 가 `null`(서버를 못 불렀다) → 어느 줄에도 칸을 붙이지 않는다.
 *   · 서버가 그 자산군을 모른다(국내 선물·옵션) → 그 줄만 칸이 없다.
 *   · 아직 준비 중인 소분류 → 칸이 없다(줄 자체가 '준비 중' 이다).
 *   빈 칸을 '확인 중' 같은 말로 채우면 없는 사실을 주장하는 것이 된다.
 */
export function withQuoteSources(
  rows: MatrixRow[],
  sources: QuoteSourceRow[] | null | undefined,
): MatrixRow[] {
  if (!sources || sources.length === 0) return rows
  const byAsset = new Map<string, QuoteSourceRow>()
  for (const s of sources) {
    if (s?.asset_class) byAsset.set(s.asset_class, s)
  }
  return rows.map((r) => {
    if (!r.assetClass) return r
    // 준비 중인 소분류는 시세도 아직 없다 — 서버가 자산군을 안다고 해서 붙이지 않는다.
    if (r.paper.state === 'pending' && r.live.state === 'pending') return r
    const src = byAsset.get(r.assetClass)
    if (!src) return r
    return { ...r, quote: { state: QUOTE_STATE_CELL[src.state], text: src.text } }
  })
}

/**
 * 표 위에 적는 한 줄 — **실시간이 아닌 시세로 도는 자산군이 있을 때만** 말한다.
 * 하나도 없으면 `null`(없는 경고를 만들지 않는다).
 */
export function delayedQuoteSummary(rows: MatrixRow[]): string | null {
  const delayed = rows.filter((r) => r.quote?.state === 'no').map((r) => r.label)
  if (delayed.length === 0) return null
  return `${delayed.join(' · ')} 은(는) 지금 실시간이 아닌 시세로 돕니다 — 전략 판단과 모의 체결이 그 값을 씁니다.`
}

// ── 시세 칸을 '못 물어봤을 때' 무엇이라 말하는가 (BACKLOG ①ᶜ) ────────────────
/**
 * ★왜 필요한가 — 2026-09-09 실측★ 위 `withQuoteSources` 는 서버를 못 부르면
 * 어느 줄에도 칸을 안 붙이고, 화면은 그러면 **「시세」 열 자체를 안 그렸다.**
 * 그래서 고객이 보는 그림에서 두 가지가 **똑같이** 생겼다:
 *   ⑴ 서버가 답했고 전부 실시간이다 → 열이 있고 초록이다.  ⑵ …가 아니라,
 *   ⑵ 서버에 **묻지 못했다** → 열이 통째로 사라진다. 아무 말도 없다.
 * 게다가 `delayedQuoteSummary` 의 「지금 실시간이 아닌 시세로 돕니다」 경고도
 * 같이 사라진다 — 실제로 국내주식이 전일 종가로 돌고 있어도 화면은 조용하다.
 * `/api/market/quote-sources` 는 **로그인이 필요한** 경로라(401 도 null 이 된다)
 * 이 실패는 가정이 아니다.
 * ★§178 — 빈 상태에는 사유를 붙인다★ 값을 지어내지 않되, **모른다는 사실은
 * 말한다.** 이 함수는 그 한 줄만 정하고 값은 한 글자도 만들지 않는다.
 */
export type QuoteFetchState = 'loading' | 'ok' | 'failed'

export interface QuoteColumnNotice {
  /** 안내(회색)인가 경고(노랑)인가 */
  tone: 'info' | 'warn'
  text: string
  /** 「다시 시도」를 권할 자리인가 — 기다리면 되는 상태에는 권하지 않는다 */
  retry: boolean
}

export function quoteColumnNotice(
  state: QuoteFetchState,
  rows: MatrixRow[],
): QuoteColumnNotice | null {
  if (state === 'loading') {
    return {
      tone: 'info',
      text: '시세 출처를 서버에 확인하는 중입니다 — 답이 오기 전까지 「시세」 칸은 그리지 않습니다.',
      retry: false,
    }
  }
  if (state === 'failed') {
    return {
      tone: 'warn',
      text: '시세 출처를 불러오지 못했습니다 — 지금 이 표는 어느 자산군이 실시간 시세로 도는지 말할 수 없습니다. 모의 체결과 전략 판단이 쓰는 값도 함께 모르는 상태입니다.',
      retry: true,
    }
  }
  // 서버가 답은 했는데 이 표의 자산군을 하나도 모르는 경우 — 열이 없는 이유를 적는다.
  if (!rows.some((r) => r.quote)) {
    return {
      tone: 'warn',
      text: '서버가 이 표의 자산군에 대한 시세 출처를 하나도 알려 주지 않았습니다 — 「시세」 칸은 비워 둡니다.',
      retry: true,
    }
  }
  // 열이 그려졌다면 표가 스스로 말한다 — 덧붙일 말이 없다.
  return null
}
