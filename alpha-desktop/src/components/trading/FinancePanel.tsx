// 재무 · 뉴스 · 공시 · 메모 패널 (2026-07 실데이터 전환)
//
// 이전: 삼성전자 PER 12.4x 등 전부 하드코딩 목업 → 어떤 종목을 선택해도 같은 값 노출(정직 위반).
// 현재: 선택 종목(selectedStock) 기준으로 백엔드 네이버 금융 실데이터를 조회.
//  - 재무: fetchFinancials (PER/PBR/EPS/BPS/ROE/시총/배당) — 값 없으면 '-'
//  - 뉴스: fetchStockNews (제목·시간·출처·원문링크만)
//  - 공시: fetchStockDisclosures (제목·날짜·출처·링크)
//  - 메모: 종목별 localStorage 저장
// 정직 원칙(§178): 종목 미선택/미로그인/조회 실패 시 가짜로 채우지 않고 빈상태 안내.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import {
  fetchFinancials, fetchStockNews, fetchStockDisclosures, getAuthToken,
  type Financials, type StockNewsItem, type StockDisclosureItem,
} from '../../api/backend'
import { brokerAssetClass } from '../../types'
import { useKrTicker, useGlobalTicker } from '../../hooks/useCryptoQuote'
// 실패 사유를 버리지 않는다 — 빈상태가 무엇 때문에 막혔는지 말한다(백로그 조각 ㋑).
import {
  infoFailNote,
  FINANCE_ROUTE,
  NEWS_ROUTE,
  DISCLOSURE_ROUTE,
  type InfoFailNote,
} from '../../lib/infoFailNote'
import { formatCoinPriceIn } from '../../lib/coinPriceText'
import { ccxtTradeValue24h } from '../../lib/coinHeadQuote'
import {
  krExchangeFor, exchangeIdFor,
  toCcxtSymbol, type CryptoTickerLite, type CcxtTicker, type GlobalQuoteFailure,
} from '../../api/coinmarket'
import { exchangeDisplayName } from '../../lib/quoteExchange'
import { coinQuoteFailText } from '../../lib/coinQuoteFailText'
import { loadStockMemoResult, saveStockMemo, MEMO_READ_FAIL_NOTE, type StockMemoRead } from '../../lib/stockMemo'
import { STOCK_PICK_GUIDE_TEXT, coinPickGuideText } from '../../lib/stockPickGuide'

type LoadState = 'idle' | 'loading' | 'ok' | 'error'

// ── 포맷 헬퍼 (null 은 '-') ─────────────────────────────────────────────────
const fmtX = (v: number | null) => (v == null ? '-' : `${v}x`)
const fmtPct = (v: number | null) => (v == null ? '-' : `${v}%`)
// 단위('원')는 값이 아니라 라벨에 붙인다 — 좁은 폭에서 값 칸이 숫자만 갖게 하기 위함(StatRow 주석 참조)
const fmtNum = (v: number | null) => (v == null ? '-' : v.toLocaleString())
// 시가총액: 억원 → 조/억 (좁은 폭이라 조 단위 우선)
function fmtMarketCap(eok: number | null): string {
  if (eok == null) return '-'
  const jo = Math.floor(eok / 10000)
  const rem = Math.round(eok % 10000)
  if (jo > 0) return rem > 0 ? `${jo.toLocaleString()}조 ${rem.toLocaleString()}억` : `${jo.toLocaleString()}조`
  return `${eok.toLocaleString()}억`
}

// ── 숫자 한 줄 (라벨 | 값) ────────────────────────────────────────────────────
//
// ★왜 2열 카드가 아니라 전체폭 한 줄인가★ 이 패널은 호가열 안에 들어간다.
//   그 열은 기본 200px, compact 프리셋 170px, 드래그 최소 140px 다
//   (useLayoutStore COL_MIN_LEFT). 예전 2열 카드는 140px 에서 값 칸이 43px 밖에
//   안 남아 `187,800,000 KRW` 같은 값이 `187,…` 로 잘렸다 — 고객이 현재가를
//   읽을 수 없었다(2026-08-27 실측).
//   전체폭 한 줄로 바꾸고 단위(KRW/USDT/원)를 라벨로 올려 값 칸이 숫자만 갖게 했다.
//   ★자르지 않고 줄을 나눈다★ 값이 라벨 옆에 못 들어가면 flex-wrap 이 값을
//   아랫줄로 통째로 내려 전체 폭을 쓰게 한다(whitespace-nowrap 으로 숫자 중간은
//   절대 끊지 않는다). 가로 스크롤도, 잘림도 만들지 않는다.
//
//   ★값 칸의 글자 크기 — 2026-09-03 실측(조각 ㋿⁵³)★
//   종전에는 값만 11px 고정이라 큰글씨(115/130/145%)를 켜도 한 픽셀도 안 커졌다.
//   라벨(text-xxs)은 rem 이라 이미 커지고 있었으므로 배율을 올릴수록 **라벨이 값보다
//   커지는 역전**이 났다 — 이 칸 하나가 재무 7줄(PER·PBR·EPS·BPS·ROE·시총·배당)과
//   코인 시세정보 6줄(현재가·전일대비·24h 고저·거래대금·출처)의 **값 전부**다.
//   같은 크기 rem 으로 바꿨다(0.6875rem = 11px). 오프스크린 하네스로 호가열 폭 3종
//   (기본 200 · compact 170 · 드래그 최소 140 = COL_MIN_LEFT) × 배율 4종 × px/rem
//   × 실제 값 8종 = 192케이스를 쟀다.
//    · 100% 에서 px 와 rem 이 폭·높이까지 **전 케이스 동일** — 기본 화면 0픽셀 변화.
//    · 145% 에서 값 글자 11 → 15.95px.
//    · 잘림 0건(nowrap + flex-wrap 이라 잘리는 대신 줄이 나뉜다).
//    · ★비용을 숨기지 않는다(§178)★ 값이 아랫줄로 내려가는 시점이 당겨진다. 기본
//      200px 에서 현재가는 130% → **115%** 부터, 시가총액은 145% → **130%** 부터
//      두 줄이 된다. 늘어나는 것은 세로이고 이 패널은 세로 스크롤이다.
//    · 가장 좁은 140px + 145% + 조 단위 24h 거래대금이 최악인데, 끝까지 가로
//      스크롤하면 값 전체가 보인다(px 와 스크롤 거리가 같다). 값에는 title 도 있다.
function StatRow({ label, unit, value, tone }: {
  label: string
  unit?: string
  value: string
  tone?: string
}) {
  const known = value !== '-'
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 bg-navy-800 rounded-lg px-2 py-1">
      <span className="shrink-0 text-xxs text-slate-500">
        {label}
        {unit && known ? <span className="text-slate-600"> ({unit})</span> : null}
      </span>
      <span
        className={`ml-auto whitespace-nowrap text-right font-mono text-[0.6875rem] font-semibold tabular-nums ${tone ?? 'text-slate-200'}`}
        title={unit && known ? `${value} ${unit}` : value}
      >
        {value}
      </span>
    </div>
  )
}

// 외부 링크 열기 (네이버 금융/뉴스 — 신뢰 소스). Electron 렌더러에서 새 창.
function openExternal(url: string) {
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

export default function FinancePanel() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 칸이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오는데 이 컴포넌트는 `orderBook` 을 한 번도
  //   안 읽는다 — 그 깨움은 전부 헛것이었다. 실측: 호가 100 틱에 통째 읽기 **100 회** →
  //   선택자 **0 회**.
  //   ★시세 틱의 깨움은 그대로다★ `selectedStock` 은 이 컴포넌트가 실제로 쓰는 값이라
  //   선택자로도 100 틱에 100 회다 — 줄었다고 말하지 않는다(§178).
  const infoTab          = useAppStore((s) => s.infoTab)
  const setInfoTab       = useAppStore((s) => s.setInfoTab)
  const selectedStock    = useAppStore((s) => s.selectedStock)
  const instances        = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const code = selectedStock?.code ?? ''
  const hasStock = /^\d{6}$/.test(code) || (!!code && code.length > 0)
  const authed = !!getAuthToken()

  // ── 코인 인스턴스 여부 — OrderPanelRouter 와 동일 우선순위 ─────────────────────
  // 코인(crypto/spot/futures)일 때는 재무제표/뉴스/공시(네이버 크롤링)가 부적합하므로
  // '코인은 재무제표가 없습니다' 안내 + ticker 기반 기본 정보로 대체 (가짜 데이터 금지).
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const assetClass = activeInstance?.assetClass
    ?? (activeInstance ? brokerAssetClass(activeInstance.brokerType) : undefined)
  const isCoin = assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures'
  const isGlobalCoin = assetClass === 'spot' || assetClass === 'futures'

  // 코인 ticker (재무 탭 대체 정보) — 활성 인스턴스 거래소로 조회
  const [coinTk, setCoinTk] = useState<CryptoTickerLite | CcxtTicker | null>(null)
  const [coinTkState, setCoinTkState] = useState<LoadState>('idle')
  /*
    ★값을 준 거래소를 이 패널도 밝힌다★ (백로그 조각 ㊸)
    글로벌은 이제 종목 바와 **같은 함수**(`fetchGlobalTickerAcross`)로 후보 거래소를
    순서대로 두드린다 — 운영 실측에서 바이낸스 공개 시세가 500 이고 OKX 만 살아
    있었기 때문이다(2026-08-28). 종전에는 이 패널만 `binance` 하나를 두드려,
    같은 화면에서 **종목 바에는 값이 뜨는데 시세정보는 빈 상태**로 남았다.
    출처를 함께 적는 이유는 §178 이다 — 종목 목록 라벨은 `Binance` 인데 값이 OKX 면
    다른 거래소의 값을 그 거래소 것이라고 말하는 셈이 된다. 실패하면 지운다.
  */
  const [coinSource, setCoinSource] = useState<string | null>(null)
  /*
    ★왜 실패 사유를 들고 오게 했나★ (백로그 조각 ㋓)
    예전에는 시세를 못 받으면 사유와 무관하게 '코인 시세를 불러올 수 없습니다 /
    잠시 후 다시 시도하세요' 한 마디였다. 그 둘째 줄은 **서버가 옛 빌드(404)이거나
    서버가 다른 시장 값을 보낸 경우 거짓말**이다 — 10초마다 자동 재시도해도 영원히
    안 풀리는데 고객은 기다리게 된다(§178). 이제 API 계층이 사유를 버리지 않고
    (`fetchGlobalTickerAcrossResult`·`fetchCryptoTickerResult`) 문구는 호가와
    **같은 한 벌**(`coinQuoteFailText`)이 만든다.
    ★사유를 못 얻으면 예전 문구 그대로다★ 모르는 것을 아는 척하지 않는다.
  */
  const [coinFail, setCoinFail] = useState<{ fail: GlobalQuoteFailure; exchange: string } | null>(null)
  // ★더 이상 이 패널이 직접 두드리지 않는다(2026-11-02)★ 호가창·종목바·차트가 같은
  // 심볼을 동시에 볼 수 있다 — 실제 네트워크 호출은 심볼당 1개뿐이다(`lib/cryptoQuoteHub.ts`).
  const globalCoinSymbol = isGlobalCoin && code ? toCcxtSymbol(code, assetClass as 'spot' | 'futures') : null
  const globalCoinExchange = exchangeIdFor(activeInstance?.brokerType)
  const krCoinSymbolLocal = !isGlobalCoin && code
    ? code.toUpperCase().replace('KRW-', '').replace(/\/KRW$/, '').replace(/KRW$/, '')
    : null
  const krCoinExchange = krExchangeFor(activeInstance?.brokerType)
  const globalTickerRes = useGlobalTicker(isCoin && isGlobalCoin ? globalCoinSymbol : null, globalCoinExchange)
  const krTickerRes = useKrTicker(isCoin && !isGlobalCoin ? krCoinSymbolLocal : null, krCoinExchange)
  useEffect(() => {
    if (!isCoin || !code) {
      setCoinTk(null); setCoinSource(null); setCoinFail(null); setCoinTkState('idle')
      return
    }
    if (isGlobalCoin) {
      if (!globalCoinSymbol) {
        setCoinTk(null); setCoinSource(null); setCoinFail(null); setCoinTkState('error')
        return
      }
      if (globalTickerRes === null) { setCoinTkState('loading'); return }
      if (globalTickerRes.ok) {
        setCoinTk(globalTickerRes.hit.ticker)
        setCoinSource(exchangeDisplayName(globalTickerRes.hit.exchange))
        setCoinFail(null)
        setCoinTkState('ok')
      } else {
        setCoinTk(null)
        setCoinSource(null)
        setCoinFail({
          fail: globalTickerRes.fail,
          exchange: exchangeDisplayName(globalTickerRes.exchange) ?? globalTickerRes.exchange,
        })
        setCoinTkState('error')
      }
      return
    }
    if (!krCoinSymbolLocal) {
      setCoinTk(null); setCoinSource(null); setCoinFail(null); setCoinTkState('error')
      return
    }
    if (krTickerRes === null) { setCoinTkState('loading'); return }
    if (krTickerRes.ok) {
      setCoinTk(krTickerRes.ticker)
      setCoinSource(null)
      setCoinFail(null)
      setCoinTkState('ok')
    } else {
      setCoinTk(null)
      setCoinSource(null)
      setCoinFail({ fail: krTickerRes, exchange: exchangeDisplayName(krCoinExchange) ?? krCoinExchange })
      setCoinTkState('error')
    }
  }, [isCoin, isGlobalCoin, code, globalCoinSymbol, krCoinSymbolLocal, krCoinExchange, globalTickerRes, krTickerRes])

  // ── 탭별 데이터 상태 ────────────────────────────────────────────────────
  const [fin, setFin] = useState<Financials | null>(null)
  const [finState, setFinState] = useState<LoadState>('idle')
  const [news, setNews] = useState<StockNewsItem[]>([])
  const [newsState, setNewsState] = useState<LoadState>('idle')
  const [disc, setDisc] = useState<StockDisclosureItem[]>([])
  const [discState, setDiscState] = useState<LoadState>('idle')
  /*
    ★버려지던 사유를 여기에 담는다★ 세 로더는 `catch { setXState('error') }` 로
    예외를 통째로 버려, 세션이 끝난 고객에게도 "잠시 후 다시 시도하세요" 라고
    말했다 — 아무리 눌러도 안 풀리는 갈래다(§178).
  */
  const [finFail, setFinFail] = useState<InfoFailNote | null>(null)
  const [newsFail, setNewsFail] = useState<InfoFailNote | null>(null)
  const [discFail, setDiscFail] = useState<InfoFailNote | null>(null)

  // ── 종목/탭 변경 시 해당 탭 실데이터 로드 ──────────────────────────────────
  const loadFinance = useCallback(async () => {
    if (!hasStock || !authed) return
    setFinState('loading')
    try {
      setFin(await fetchFinancials(code))
      setFinFail(null)
      setFinState('ok')
    } catch (e) {
      setFin(null)
      setFinFail(infoFailNote(FINANCE_ROUTE, e))
      setFinState('error')
    }
  }, [code, hasStock, authed])

  const loadNews = useCallback(async () => {
    if (!hasStock || !authed) return
    setNewsState('loading')
    try {
      const data = await fetchStockNews(code, 15)
      setNews(Array.isArray(data) ? data : [])
      setNewsFail(null)
      setNewsState('ok')
    } catch (e) {
      setNews([])
      setNewsFail(infoFailNote(NEWS_ROUTE, e))
      setNewsState('error')
    }
  }, [code, hasStock, authed])

  const loadDisc = useCallback(async () => {
    if (!hasStock || !authed) return
    setDiscState('loading')
    try {
      const data = await fetchStockDisclosures(code, 15)
      setDisc(Array.isArray(data) ? data : [])
      setDiscFail(null)
      setDiscState('ok')
    } catch (e) {
      setDisc([])
      setDiscFail(infoFailNote(DISCLOSURE_ROUTE, e))
      setDiscState('error')
    }
  }, [code, hasStock, authed])

  // 종목이 바뀌면 이전 데이터 무효화 (가짜/과거종목 데이터 잔존 방지)
  useEffect(() => {
    setFin(null); setFinState('idle'); setFinFail(null)
    setNews([]); setNewsState('idle'); setNewsFail(null)
    setDisc([]); setDiscState('idle'); setDiscFail(null)
  }, [code])

  // 활성 탭 + 종목 기준 로드 (탭 진입 시 1회, 이미 로드됐으면 스킵)
  // 코인 인스턴스는 네이버 재무/뉴스/공시 크롤링을 하지 않는다 (코인 전용 안내로 대체).
  useEffect(() => {
    if (isCoin || !hasStock || !authed) return
    if (infoTab === 'finance' && finState === 'idle') loadFinance()
    else if (infoTab === 'news' && newsState === 'idle') loadNews()
    else if (infoTab === 'disclosure' && discState === 'idle') loadDisc()
  }, [isCoin, infoTab, code, hasStock, authed, finState, newsState, discState, loadFinance, loadNews, loadDisc])

  // ── 메모 (종목별 localStorage) ─────────────────────────────────────────────
  // ★못 읽은 회에는 그 위에 «아예 쓰지 않는다»★ 종전에는 읽기 실패를 `setMemo('')` 로
  // 삼켜, 고객이 **자기가 적어 둔 메모가 사라진 빈 칸**을 보고 거기 한 글자라도 치면
  // 곧바로 `setItem` 이 옛 메모를 덮었다(메모는 이 기기에만 있어 영영 안 돌아온다).
  // 이제 못 읽은 회에는 칸을 읽기 전용으로 두고 위에 한 줄로 말한다. 가름은 `lib/stockMemo`.
  const [memoRead, setMemoRead] = useState<StockMemoRead>({ ok: true, memo: '' })
  const [memo, setMemo] = useState('')
  useEffect(() => {
    const r = loadStockMemoResult(code)
    setMemoRead(r)
    setMemo(r.memo)
  }, [code])
  const onMemoChange = (v: string) => {
    if (!memoRead.ok) return
    setMemo(v)
    saveStockMemo(code, memoRead, v)
  }
  // 메모 칸 한 벌 — 코인 갈래와 주식 갈래가 «같은 것» 을 그린다(사본을 두면 한쪽만 고쳐진다).
  const memoBox = (
    <>
      {!memoRead.ok && (
        <p className="text-xxs text-amber-400/90 leading-snug mb-1.5 shrink-0">{MEMO_READ_FAIL_NOTE}</p>
      )}
      <textarea
        value={memo}
        onChange={(e) => onMemoChange(e.target.value)}
        readOnly={!memoRead.ok}
        placeholder={memoRead.ok ? `${selectedStock?.name || code} 메모를 입력하세요...` : ''}
        className="w-full flex-1 min-h-0 bg-navy-800 border border-navy-600 rounded-lg p-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-600 resize-none read-only:opacity-60"
      />
    </>
  )

  // ── 공통 빈상태 렌더 ───────────────────────────────────────────────────────
  // ★`min-h-0` 이 없으면 이 상자는 패널을 뚫고 자란다★ 이 패널의 부모는
  // `TradingScreen.tsx:248` 의 **고정 높이 + `overflow-hidden`** 래퍼다(호가창과
  // 같은 한 벌 — 둘 다 켜지면 `minHeight:120`, 열 폭은 `hogaWidth` 140~340px).
  // `flex-1` 만 걸면 flex 항목의 `min-height:auto` 가 내용만큼 자라, 넘친 만큼이
  // **스크롤바도 없이 잘려 나간다.**
  // 실측(2026-09-04, 조각 ㋿⁸⁷ — Electron 오프스크린 + 빌드된 실제 CSS,
  // 폭 140~340 × 높이 120~220 × 배율 100~145%, `_measure_fin.cjs`):
  // 이 상자가 **패널 본문 자리에 직접 놓이는** 세 갈래(미로그인·종목 미선택·
  // 코인 미선택) 180개 조합 중 **48개에서 마지막 줄이 잘리고, 스크롤도 없어
  // 읽을 길이 아예 없었다**(20개는 마지막 줄이 통째로 안 보였다).
  // 배율 100%·기본 폭에서도 났다(140x120·180x120 100%, '종목을 선택하면…' 갈래).
  // ★`flex-1 overflow-auto` 부모 안에 든 나머지 12곳은 무죄였다★ 스크롤 컨테이너는
  // `min-height:auto` 가 0 으로 계산돼 부모가 이미 스크롤을 준다 — 같은 실측에서
  // 60개 조합 전부 **스크롤로 읽을 수 있었다**(잘린 40개 중 못 읽는 것 0개).
  // 그래도 헬퍼 한 곳이라 함께 바뀌며, 고침 뒤 240개 조합 **전부** 읽을 수 있다.
  // ★`min-h-full` 은 가운데 정렬을 지키려고 있다★ 안 넘칠 때의 화면은 종전과 같고
  // (`items-center` 만 두면 넘친 **윗**부분을 스크롤로도 못 읽는다).
  // 호가창의 `OrderBookNotice`(조각 ㋿⁸⁶)와 **같은 한 벌**이다.
  const emptyBox = (msg: string, sub?: string) => (
    <div className="flex-1 min-h-0 overflow-y-auto text-center px-3">
      <div className="min-h-full flex flex-col items-center justify-center py-1">
        <div>
          <div className="text-xxs text-slate-500">{msg}</div>
          {sub && <div className="text-xxs text-slate-600 mt-1">{sub}</div>}
        </div>
      </div>
    </div>
  )

  // 코인 ticker 정규화 — crypto(price/change24h/volume24h) vs ccxt(last/percentage/quoteVolume)
  const coinInfo = useMemo(() => {
    if (!coinTk) return null
    const isCcxt = 'last' in coinTk || 'percentage' in coinTk
    if (isCcxt) {
      const t = coinTk as CcxtTicker
      return {
        price: t.last ?? null,
        changePct: t.percentage ?? null,
        // ★`baseVolume`(수량)으로 대신하지 않는다★ 규칙은 종목 바와 같은 한 벌이다
        // (`ccxtTradeValue24h` 주석에 실측 근거 — okx 무기한은 `quoteVolume` 이 아예
        // 안 온다). 예전에는 그때 계약 수가 「24h 거래대금 (USDT)」로 찍혀,
        // 같은 화면 맨 위 종목 바가 `-` 를 그리는 동안 이 칸만 숫자를 말했다(§178).
        volume: ccxtTradeValue24h(t),
        high: t.high ?? null,
        low: t.low ?? null,
        quote: 'USDT' as const,
      }
    }
    const t = coinTk as CryptoTickerLite
    return {
      price: t.price ?? null,
      changePct: t.change24h ?? null,
      volume: t.volume24h ?? null,
      high: null,
      low: null,
      quote: 'KRW' as const,
    }
  }, [coinTk])

  // 재무 지표 카드 정의 (선택 종목 실데이터)
  const finCards: { label: string; unit?: string; value: string }[] = fin ? [
    { label: 'PER', value: fmtX(fin.per) },
    { label: 'PBR', value: fmtX(fin.pbr) },
    { label: 'EPS', unit: '원', value: fmtNum(fin.eps) },
    { label: 'BPS', unit: '원', value: fmtNum(fin.bps) },
    { label: 'ROE', value: fmtPct(fin.roe) },
    { label: '시가총액', value: fmtMarketCap(fin.market_cap) },
    { label: '배당수익률', value: fmtPct(fin.dividend_yield) },
  ] : []

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        {/* 좁은 폭(기본 200px)·화면 배율 확대에서 탭이 넘치지 않도록 줄바꿈(flex-wrap)+축소(px 완화).
            ④ '칸 넘치는 메뉴' 대응: 패딩을 줄이고(px-2) 넘치면 다음 줄로 감싼다. */}
        {/* 코인 인스턴스는 재무/공시(네이버) 대신 코인 전용 탭 구성 [시세정보 | 뉴스 | 메모]. */}
        {/* infoTab 상태 값(finance/news/memo)을 재사용하고 라벨만 코인용으로 바꾼다(공시 키는 미사용). */}
        <div className="flex flex-wrap gap-1 w-full min-w-0">
          {(isCoin ? (['finance', 'news', 'memo'] as const) : (['finance', 'news', 'disclosure', 'memo'] as const)).map((t) => (
            <button
              key={t}
              className={`tab-btn !px-2 shrink ${(isCoin && infoTab === 'disclosure' && t === 'finance') || infoTab === t ? 'active' : ''}`}
              onClick={() => setInfoTab(t)}
            >
              {isCoin
                ? (t === 'finance' ? '시세정보' : t === 'news' ? '뉴스' : '메모')
                : (t === 'finance' ? '재무' : t === 'news' ? '뉴스' : t === 'disclosure' ? '공시' : '메모')}
            </button>
          ))}
        </div>
      </div>

      {/* ── 코인 인스턴스 — 코인 전용 탭 [시세정보 | 뉴스 | 메모] ────────────────── */}
      {/* 재무제표/공시(네이버 크롤링)는 코인에 부적합 → ticker 실데이터 카드로 재편. */}
      {/* infoTab 재사용: finance=시세정보, news=뉴스, memo=메모. disclosure 값이 남아있으면 시세정보로 폴백. */}
      {isCoin ? (
        !code ? (
          /* 주식 갈래(:481)와 같은 한 벌 — 「고르라」고만 하지 않고 **어디서** 고르는지까지
             적는다. 글로벌(USDT) 인스턴스에는 원화마켓만 담는 [관심] 탭을 안 짚는다. */
          emptyBox('코인 종목을 선택하면 정보가 표시됩니다', coinPickGuideText(isGlobalCoin))
        ) : infoTab === 'memo' ? (
          <div className="flex-1 overflow-auto p-2 flex flex-col">
            <div className="text-xxs text-slate-500 mb-2 shrink-0">
              {selectedStock?.name || code} <span className="text-slate-600">· {code}</span>
            </div>
            {memoBox}
          </div>
        ) : infoTab === 'news' ? (
          /* ── 코인 뉴스 ── 백엔드에 코인 뉴스 라우트 없음(ai_coin_reporter.py는 미연결 스크립트). */
          /* 정직 원칙(§178): 가짜 헤드라인을 만들지 않고 준비중 안내만 표시. */
          <div className="flex-1 overflow-auto p-2 flex flex-col">
            <div className="text-xxs text-slate-500 mb-2 shrink-0">
              {selectedStock?.name || code} <span className="text-slate-600">· {code}</span>
            </div>
            {emptyBox('코인 뉴스 준비중', '코인 뉴스 소스가 연결되면 이곳에 표시됩니다')}
          </div>
        ) : (
          /* ── 시세정보 (기본/finance/disclosure 폴백) — ticker 실데이터 카드 ── */
          <div className="flex-1 overflow-auto p-2 flex flex-col">
            <div className="text-xxs text-slate-500 mb-2 shrink-0">
              {selectedStock?.name || code} <span className="text-slate-600">· {code}</span>
            </div>
            {coinTkState === 'loading' ? emptyBox('시세정보 불러오는 중…')
              : coinTkState === 'error' || !coinInfo ? (
                coinFail
                  ? emptyBox(
                    coinQuoteFailText(coinFail.fail, coinFail.exchange).title,
                    coinQuoteFailText(coinFail.fail, coinFail.exchange).detail,
                  )
                  : emptyBox('코인 시세를 불러올 수 없습니다', '잠시 후 다시 시도하세요')
              )
              : (
                <div className="flex flex-col gap-1">
                  <StatRow
                    label="현재가"
                    unit={coinInfo.quote}
                    value={formatCoinPriceIn(coinInfo.price, coinInfo.quote)}
                    tone="text-slate-100"
                  />
                  {/* 상승=빨강(profit·매수적) / 하락=파랑(loss·매도청) — 한국 관습 */}
                  <StatRow
                    label="전일 대비"
                    value={coinInfo.changePct == null ? '-' : `${coinInfo.changePct >= 0 ? '+' : ''}${coinInfo.changePct.toFixed(2)}%`}
                    tone={coinInfo.changePct == null ? 'text-slate-100' : coinInfo.changePct >= 0 ? 'text-profit' : 'text-loss'}
                  />
                  {/* 24h 고가/저가 — ccxt(글로벌 spot/futures)만 제공. KRW 거래소는 미제공 → 렌더 생략. */}
                  {coinInfo.high != null && (
                    <StatRow
                      label="24h 고가"
                      unit={coinInfo.quote}
                      value={formatCoinPriceIn(coinInfo.high, coinInfo.quote)}
                      tone="text-profit"
                    />
                  )}
                  {coinInfo.low != null && (
                    <StatRow
                      label="24h 저가"
                      unit={coinInfo.quote}
                      value={formatCoinPriceIn(coinInfo.low, coinInfo.quote)}
                      tone="text-loss"
                    />
                  )}
                  <StatRow
                    label="24h 거래대금"
                    unit={coinInfo.quote}
                    value={coinInfo.volume != null ? coinInfo.volume.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '-'}
                  />
                  {/* 모르면 아예 그리지 않는다 — 거래소를 지어내지 않는다(§178). */}
                  {coinSource && <StatRow label="시세 출처" value={coinSource} />}
                </div>
              )}
          </div>
        )
      ) : /* 미로그인 / 종목 미선택 공통 게이트 (메모 탭은 종목만 있으면 허용) */
      !authed ? (
        emptyBox('로그인 후 이용 가능합니다')
      ) : !hasStock ? (
        emptyBox('종목을 선택하면 정보가 표시됩니다', selectedStock?.name ? undefined : STOCK_PICK_GUIDE_TEXT)
      ) : (
        <div className="flex-1 overflow-auto p-2 flex flex-col">
          {/* 선택 종목 헤더 */}
          <div className="text-xxs text-slate-500 mb-2 shrink-0">
            {selectedStock?.name || code} <span className="text-slate-600">· {code}</span>
          </div>

          {/* ── 재무 ─────────────────────────────────────────── */}
          {infoTab === 'finance' && (
            // `idle` 은 «아직 안 물어본» 상태다 — 실패·없음으로 말하지 않는다(§178).
            // 종목이 바뀔 때마다 :247 이 `idle` 로 되돌리고 실제 조회는 **다음 효과**(:256)가
            // 걸어서, 그 사이 한 커밋이 실제로 화면에 나간다(실측: 마운트 idle→loading,
            // 종목변경 loading→idle→loading). 아래 두 탭도 같은 한 벌이다.
            finState === 'idle' || finState === 'loading' ? emptyBox('재무정보 불러오는 중…')
            : finState === 'error' || !fin
              ? emptyBox(
                  finFail?.head ?? '재무정보를 불러올 수 없습니다',
                  finFail?.detail ?? '잠시 후 다시 시도하세요',
                )
            : (
              <div className="flex flex-col gap-1">
                {finCards.map((d) => (
                  <StatRow key={d.label} label={d.label} unit={d.unit} value={d.value} />
                ))}
              </div>
            )
          )}

          {/* ── 뉴스 (제목·시간·출처·링크) ─────────────────────── */}
          {infoTab === 'news' && (
            newsState === 'idle' || newsState === 'loading' ? emptyBox('뉴스 불러오는 중…')
            : newsState === 'error'
              ? emptyBox(newsFail?.head ?? '뉴스를 불러올 수 없습니다', newsFail?.detail)
            : news.length === 0 ? emptyBox('표시할 뉴스가 없습니다')
            : (
              <div className="space-y-1.5">
                {news.map((n, i) => (
                  <button
                    key={i}
                    onClick={() => openExternal(n.url)}
                    className="w-full text-left flex flex-col gap-0.5 bg-navy-800 rounded-lg p-2 hover:bg-navy-700 cursor-pointer transition-colors"
                    title="네이버 뉴스 원문 열기"
                  >
                    <span className="text-xxs leading-relaxed text-slate-200">{n.title}</span>
                    <span className="text-xxs text-slate-500 font-mono">
                      {n.datetime}{n.source ? ` · ${n.source}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )
          )}

          {/* ── 공시 ─────────────────────────────────────────── */}
          {infoTab === 'disclosure' && (
            discState === 'idle' || discState === 'loading' ? emptyBox('공시 불러오는 중…')
            : discState === 'error'
              ? emptyBox(discFail?.head ?? '공시를 불러올 수 없습니다', discFail?.detail)
            : disc.length === 0 ? emptyBox('표시할 공시가 없습니다')
            : (
              <div className="space-y-1.5">
                {disc.map((d, i) => (
                  <button
                    key={i}
                    onClick={() => openExternal(d.url)}
                    className="w-full text-left flex flex-col gap-0.5 bg-navy-800 rounded-lg p-2 hover:bg-navy-700 cursor-pointer transition-colors"
                    title="공시 원문 열기"
                  >
                    {/* 제목이 제 줄을 통째로 쓴다 — 위 '뉴스' 와 같은 한 벌.
                        가로 한 줄(날짜+제목+출처)이면 호가열 최소 140px 에서 제목 칸이
                        음수가 돼 제목만 사라졌다(날짜·출처가 shrink-0 이라). */}
                    <span className="text-xxs leading-relaxed text-slate-200">{d.title}</span>
                    {(d.date || d.source) && (
                      <span className="text-xxs text-slate-500 font-mono">
                        {d.date}
                        {d.source && <span className="text-blue-400">{d.date ? ' · ' : ''}{d.source}</span>}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )
          )}

          {/* ── 메모 (종목별 localStorage) ─────────────────────── */}
          {infoTab === 'memo' && memoBox}
        </div>
      )}
    </div>
  )
}
