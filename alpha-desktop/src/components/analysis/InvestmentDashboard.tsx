// 📊 투자분석 대시보드 (2026-07)
//
// 코인·국내주식·미국주식을 한 탭에서 보는 실시간 분석 대시보드(자체 구현 — 외부 사이트 복제 아님).
//  - 상단: 시장 개요 스트립 (지수 · 주요코인 · 환율, KRX 관례 상승 빨강/하락 파랑)
//  - 좌: 등락 상위 리스트 ([코인 · 국내주식 · 미국주식] 토글) — 클릭하면 우측 상세
//  - 중앙: 선택 종목 실시간 캔들 (기존 SymbolCandleChart 재사용, 자산군 자동 라우팅)
//  - 우: 📚 초보자 그래프 가이드 접이식 패널 (GraphGuidePanel)
//
// 갱신: 45초 폴링(시장개요·등락상위·선택시세). 로딩 스켈레톤·빈상태·오류 정직 표기(§178).
// 미배포/미연결이면 조용한 빈상태(가짜 시세 합성 금지). 미국주식은 지연/일봉일 수 있어
// 백엔드 notice/source 를 그대로 노출한다. 톤: 교육용 참고, 투자권유·수익보장 아님.

import { useEffect, useRef, useState } from 'react'
import {
  fetchMarketOverview, fetchMarketMovers, fetchMarketQuote,
  fetchMarketFundamentals, fetchMarketSuperinvestors,
  type MarketOverview, type MarketMovers, type MarketMoverItem,
  type MarketQuote, type MarketAsset, type MarketRegimePayload,
  type MarketCalendar, type MarketFundamentals, type MarketSuperinvestorHolders,
} from '../../api/backend'
import SymbolCandleChart from '../trading/SymbolCandleChart'
import GraphGuidePanel from './GraphGuidePanel'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { formatCoinPrice } from '../../lib/coinPriceText'
import { moversEmptyView } from '../../lib/moversEmptyState'
import { overviewPctView, overviewPctClass, overviewValueView } from '../../lib/overviewPctText'
import type { OverviewValueSource } from '../../lib/overviewPctText'
import { infoFailNote, MARKET_OVERVIEW_ROUTE, marketMoversRoute, marketQuoteRoute, type InfoFailNote } from '../../lib/infoFailNote'
import { selectedQuoteAgeNote } from '../../lib/selectedQuoteAge'
import { kstTimeLabel } from '../../lib/scheduledFailAt'

const POLL_MS = 45_000

// 자산 토글 — 코인 · 국내주식 · 미국주식
const ASSET_TABS: { id: MarketAsset; label: string }[] = [
  { id: 'coin', label: '코인' },
  { id: 'kr_stock', label: '국내주식' },
  { id: 'us_stock', label: '미국주식' },
]

// 등락률 색 — KRX 관례: 상승 빨강(text-profit) / 하락 파랑(text-loss) / 보합 회색
function pctClass(pct: number): string {
  if (pct > 0) return 'text-profit'
  if (pct < 0) return 'text-loss'
  return 'text-slate-400'
}
function fmtPct(pct: number): string {
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(2)}%`
}
function fmtNum(n: number): string {
  if (!isFinite(n)) return '-'
  if (Math.abs(n) >= 1000) return n.toLocaleString('ko-KR', { maximumFractionDigits: 0 })
  if (Math.abs(n) >= 1) return n.toLocaleString('ko-KR', { maximumFractionDigits: 2 })
  return n.toLocaleString('ko-KR', { maximumFractionDigits: 4 })
}

// 코인은 가격대가 0.000401(KRW-BTT)까지 내려가 fmtNum 의 소수 4자리로는 `0` 이 찍혔다.
// 주식·지수 표기는 그대로 두고 코인만 값 크기에 맞춘다(§178 — 있는 값을 0 이라 쓰지 않는다).
function fmtAssetPrice(n: number, asset: MarketAsset): string {
  return asset === 'coin' ? formatCoinPrice(n) : fmtNum(n)
}

// SymbolCandleChart 는 asset: 'stock' | 'coin' 만 받는다 →
// 코인은 그대로, 국내/미국주식은 'stock'(FDR 일봉)으로 라우팅. 미국 티커도 FDR 일봉으로 표시.
function chartAssetOf(asset: MarketAsset): 'stock' | 'coin' {
  return asset === 'coin' ? 'coin' : 'stock'
}

// 시장 개요 스트립 pill
// ★전일대비는 없을 수 있다★ 환율 pill 은 `_fetch_fx` 2번 갈래(FDR 실패 → fx_rate 폴백)에서
//   `change_pct: null` 로 온다(`market_dashboard.py:215`). 종전에는 `fmtPct(null)` 이
//   렌더 도중 던져 **스트립 줄 전체**가 사라졌다 — 판정·표기는 `lib/overviewPctText` 한 벌.
// ★값 자체가 시세가 아닐 수도 있다★ 환율은 백엔드가 아무 데서도 못 구하면 상수 1,350 을
//   싣는데(`source: 'fallback'`), 그걸 숫자로 찍으면 시세로 읽힌다 — `lib/overviewPctText`
//   의 `overviewValueView` 가 판정하고 표기는 전일대비와 같은 어휘(`—` + title)를 쓴다(조각 ㋿¹⁰²).
function OverviewPill(
  { label, value, pct, source }:
  { label: string; value: number; pct: number | null; source?: OverviewValueSource },
) {
  const view = overviewPctView(pct)
  const valueView = overviewValueView(source)
  return (
    <div className="flex items-baseline gap-1.5 px-2.5 py-1 rounded-md bg-navy-850 border border-navy-700 whitespace-nowrap shrink-0">
      <span className="text-xxs text-slate-400">{label}</span>
      <span
        className={`text-xs font-semibold tabular-nums ${valueView.known ? 'text-slate-200' : 'text-slate-500'}`}
        title={valueView.title}
      >
        {valueView.known ? fmtNum(value) : '—'}
      </span>
      <span
        className={`text-xxs font-medium tabular-nums ${overviewPctClass(view.tone)}`}
        title={view.title}
      >
        {view.text}
      </span>
    </div>
  )
}

// ── 시장 국면 (매크로 지표) ─────────────────────────────────────────────────────
// 백엔드 `market_regime` 스냅샷을 그대로 그린다. 점수·라벨·게이트는 백엔드가 계산하고,
// 여기서는 **받은 값만** 표기한다(프런트에서 재계산 금지 — 두 곳의 판정이 갈리면 안 됨).
// 5분 주기 스냅샷이라 `age_sec` 를 함께 보여 준다 — 방금 값인 척하지 않는다(§178).
function RegimeBar({ regime }: { regime: MarketRegimePayload }) {
  const reg = regime.regime
  const dotClass = reg.bias === 'risk_on'
    ? 'bg-emerald-400'
    : reg.bias === 'risk_off' ? 'bg-rose-400' : 'bg-slate-500'
  const gateText = reg.gate === 'restrict'
    ? '위험회피 — 약한 매수신호 대기'
    : reg.gate === 'caution' ? '주의' : null
  const detail = [
    ...reg.components.map((c) => `${c.label}: ${c.note} (${c.score >= 0 ? '+' : ''}${c.score.toFixed(2)})`),
    ...regime.notes,
    `출처: ${regime.source}`,
    `기준: ${kstTimeLabel(regime.generated_at) || regime.generated_at}`,
  ].join('\n')
  const shown = regime.indicators.filter(
    (x) => x.key === 'vix' || x.key === 'us10y' || x.key === 'dxy' || x.key === 'usdkrw' || x.key === 'wti',
  )

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
      <div
        className="flex items-baseline gap-1.5 px-2.5 py-1 rounded-md bg-navy-850 border border-navy-700 whitespace-nowrap shrink-0"
        title={detail}
      >
        <span className={`self-center w-1.5 h-1.5 rounded-full ${dotClass}`} />
        <span className="text-xxs text-slate-400">시장 국면</span>
        <span className="text-xs font-semibold tabular-nums text-slate-200">
          {reg.score === null ? '—' : reg.score.toFixed(1)}
        </span>
        <span className="text-xxs text-slate-400">/100 · {reg.label}</span>
        {gateText && <span className="text-[0.5625rem] text-amber-400">{gateText}</span>}
        {typeof regime.age_sec === 'number' && (
          <span className="text-[0.5625rem] text-slate-600">
            {regime.age_sec < 60 ? '방금' : `${Math.round(regime.age_sec / 60)}분 전`}
          </span>
        )}
      </div>
      {shown.map((x) => {
        const view = overviewPctView(x.change_20d_pct)
        return (
          <div
            key={x.key}
            className="flex items-baseline gap-1.5 px-2.5 py-1 rounded-md bg-navy-850 border border-navy-700 whitespace-nowrap shrink-0"
            title={`${x.name} ${fmtNum(x.value)}${x.unit} · 20일 ${view.text}\n${x.as_of}\n${x.source}`}
          >
            <span className="text-xxs text-slate-400">{x.name}</span>
            <span className="text-xs font-semibold tabular-nums text-slate-200">
              {fmtNum(x.value)}{x.unit}
            </span>
            <span className={`text-xxs font-medium tabular-nums ${overviewPctClass(view.tone)}`}>
              {view.text}
            </span>
          </div>
        )
      })}
    </div>
  )
}

// ── 경제지표 일정 ───────────────────────────────────────────────────────────────
// TradingView 캘린더에서 받은 **다가오는 고중요도 일정**만 그린다. 발표 전이면 `actual`
// 이 null 이므로 그 칸을 0 이나 추정으로 채우지 않고 `—` 로 둔다(§178).
// `level`(24h 내 high → 'high')은 백엔드 판정 그대로 쓰고 프런트에서 재계산하지 않는다.
function CalendarBar({ cal }: { cal: MarketCalendar }) {
  const dotClass = cal.level === 'high'
    ? 'bg-rose-400'
    : cal.level === 'medium' ? 'bg-amber-400' : 'bg-slate-500'
  const head = cal.level === 'high'
    ? '주요 지표 발표 임박(24시간 내)'
    : cal.level === 'medium' ? '주요 지표 발표 예정(3일 내)' : '주요 지표 일정'
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
      <div
        className="flex items-baseline gap-1.5 px-2.5 py-1 rounded-md bg-navy-850 border border-navy-700 whitespace-nowrap shrink-0"
        title={`출처: ${cal.source} · 조회 기준 ${kstTimeLabel(cal.generated_at) || cal.generated_at}`}
      >
        <span className={`self-center w-1.5 h-1.5 rounded-full ${dotClass}`} />
        <span className="text-xxs text-slate-400">{head}</span>
        <span className="text-xs font-semibold tabular-nums text-slate-200">
          {cal.counts.high_within_72h}
        </span>
        <span className="text-xxs text-slate-400">건 / 3일</span>
        {cal.counts.high > 0 && (
          <span className="text-[0.5625rem] text-slate-600">전체 {cal.counts.high}건 고중요도</span>
        )}
      </div>
      {cal.next.slice(0, 4).map((e) => {
        // 발표값이 있으면 실제/예상 비교까지, 없으면 예상만. 둘 다 없으면 시각·제목만.
        const nums = [
          e.actual != null ? `실제 ${e.actual}${e.unit ?? ''}` : null,
          e.forecast != null ? `예상 ${e.forecast}${e.unit ?? ''}` : null,
          e.previous != null ? `이전 ${e.previous}${e.unit ?? ''}` : null,
        ].filter(Boolean).join(' · ')
        return (
          <div
            key={`${e.at}-${e.title}`}
            className="flex items-baseline gap-1.5 px-2.5 py-1 rounded-md bg-navy-850 border border-navy-700 whitespace-nowrap shrink-0 max-w-[22rem]"
            title={`${e.title}${e.country_kr ? ` (${e.country_kr})` : ''}${e.period ? ` · ${e.period}` : ''}${nums ? `\n${nums}` : ''}\nKST ${e.kst}`}
          >
            <span className={`text-xxs font-medium tabular-nums ${e.actual != null ? 'text-slate-400' : 'text-amber-400/90'}`}>
              {e.kst}
            </span>
            <span className="text-xxs text-slate-200 truncate">{e.title}</span>
            {e.forecast != null && (
              <span className="text-[0.5625rem] text-slate-500 tabular-nums">예상 {e.forecast}{e.unit ?? ''}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── 미국 종목 인텔(SEC 펀더멘털 + 13F 대가 보유) ────────────────────────────────
// 두 소스 모두 **공시 기준**이다 — 펀더멘털은 연간 10-K, 13F 는 분기(최대 45일 지연).
// 그래서 표에 '지연'을 항상 말하고, 값이 없으면 칸을 비우지 않고 `—` 로 둔다(§178).
// 국내주식·코인에는 이 데이터가 없으므로 호출 자체를 하지 않는다(가짜 0 금지).
function _usd(n: number | null): string | null {
  if (n == null || !isFinite(n)) return null
  if (Math.abs(n) >= 1e12) return `${(n / 1e12).toFixed(2)}조$`
  if (Math.abs(n) >= 1e8) return `${Math.round(n / 1e8).toLocaleString('ko-KR')}억$`
  return `${n.toLocaleString('ko-KR', { maximumFractionDigits: 0 })}$`
}
function _pctText(n: number | null, digits = 1): string | null {
  if (n == null || !isFinite(n)) return null
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`
}

function StockIntelRows(
  { symbol, fund, holders, loading }:
  { symbol: string; fund: MarketFundamentals | null; holders: MarketSuperinvestorHolders | null; loading: boolean },
) {
  const m = fund?.metrics
  const cells: { label: string; text: string; tone?: string; title?: string }[] = []
  if (m) {
    const rev = _usd(m.revenue)
    const growth = _pctText(m.revenue_yoy_pct)
    const margin = _pctText(m.net_margin_pct)
    const roe = _pctText(m.roe_pct)
    const per = m.per != null ? m.per.toFixed(1) : null
    const de = m.debt_to_equity != null ? m.debt_to_equity.toFixed(2) : null
    if (rev) cells.push({ label: '매출', text: rev, title: `회계연도 말 ${m.fiscal_end ?? '-'} (10-K)` })
    if (growth) cells.push({
      label: '매출성장', text: growth,
      tone: m.revenue_yoy_pct! > 0 ? 'text-profit' : 'text-loss',
    })
    if (margin) cells.push({ label: '순이익률', text: margin })
    if (roe) cells.push({ label: 'ROE', text: roe })
    if (per) cells.push({ label: 'PER', text: per, title: m.price != null ? `현재가 ${m.price}` : undefined })
    if (de) cells.push({ label: '부채/자본', text: de })
  }
  const top = (holders?.holders ?? []).slice(0, 3)

  if (loading && !fund && !holders) {
    return (
      <div className="shrink-0 px-2.5 py-0.5 border-b border-navy-800">
        <span className="text-[0.5625rem] text-slate-600">{symbol} 펀더멘털·13F 조회 중…</span>
      </div>
    )
  }
  if (!cells.length && !top.length) {
    const why = fund?.available === false
      ? fund.notes?.[0]
      : holders?.available === false ? holders.notes?.[0] : null
    if (!why) return null
    return (
      <div className="shrink-0 px-2.5 py-0.5 border-b border-navy-800">
        <span className="text-[0.5625rem] text-slate-600 break-words">{why}</span>
      </div>
    )
  }
  return (
    <div className="shrink-0 px-2.5 py-1 border-b border-navy-800 space-y-0.5">
      {cells.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-[0.5625rem] text-slate-500">SEC 공시(연간)</span>
          {cells.map((c) => (
            <span key={c.label} className="flex items-baseline gap-1 whitespace-nowrap" title={c.title}>
              <span className="text-[0.5625rem] text-slate-600">{c.label}</span>
              <span className={`text-[0.625rem] font-medium tabular-nums ${c.tone ?? 'text-slate-300'}`}>
                {c.text}
              </span>
            </span>
          ))}
        </div>
      )}
      {top.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[0.5625rem] text-slate-500" title={holders?.note || '13F 분기 공시 기준(최대 45일 지연)'}>
            13F 대가 보유(분기)
          </span>
          {top.map((h) => (
            <span
              key={h.code}
              className="text-[0.5625rem] text-slate-400 whitespace-nowrap"
              title={`${h.manager}${h.weight_pct != null ? ` · 포트폴리오 비중 ${h.weight_pct.toFixed(2)}%` : ''}`}
            >
              {h.manager}
              {h.weight_pct != null && (
                <span className="text-slate-600 tabular-nums"> {h.weight_pct.toFixed(1)}%</span>
              )}
            </span>
          ))}
          {(holders?.holders.length ?? 0) > 3 && (
            <span className="text-[0.5625rem] text-slate-600">
              외 {(holders!.holders.length - 3)}곳
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export default function InvestmentDashboard() {
  const [overview, setOverview] = useState<MarketOverview | null>(null)
  const [overviewState, setOverviewState] = useState<'loading' | 'ok' | 'empty'>('loading')
  // 왜 못 불러왔는가. 못 얻으면 null 로 두고 지어내지 않는다(조각 ㋿¹⁷⁰).
  const [overviewFail, setOverviewFail] = useState<InfoFailNote | null>(null)

  const [asset, setAsset] = useState<MarketAsset>('coin')
  const [movers, setMovers] = useState<MarketMovers | null>(null)
  const [moversState, setMoversState] = useState<'loading' | 'ok' | 'empty'>('loading')
  // 왜 못 불러왔는가. 못 얻으면 null 로 두고 지어내지 않는다(조각 ㋿¹⁷⁰′).
  const [moversFail, setMoversFail] = useState<InfoFailNote | null>(null)

  // 등락 상위 응답을 **받은 시각**(ms). 서버는 시각을 안 싣는다 — movers 응답은
  // `{asset, items, notice}` 뿐이다(`market_dashboard.py` 의 `market_movers`).
  // 그러니 여기서 말할 수 있는 것은 '언제 받았나' 뿐이다(조각 ㋿¹⁷⁰″).
  const [moversAt, setMoversAt] = useState<number | null>(null)

  // `at` = 지금 들고 있는 `item` 값을 받은 시각. quote 가 죽어 이 값으로 폴백할 때
  // 화면이 '언제 것인지' 를 말하는 근거다(§178 — 옛 값을 지금 값처럼 말하지 않는다).
  const [selected, setSelected] = useState<
    { asset: MarketAsset; item: MarketMoverItem; at: number | null } | null
  >(null)
  const [quote, setQuote] = useState<MarketQuote | null>(null)
  // 실시간 시세를 왜 못 얻었는가. 못 얻으면 null 로 두고 지어내지 않는다(조각 ㋿¹⁷⁰‴).
  const [quoteFail, setQuoteFail] = useState<InfoFailNote | null>(null)

  // 미국 종목 인텔 — SEC XBRL 펀더멘털과 13F 대가 보유. 국내주식·코인에는 원천이
  // 없으므로 그 갈래에서는 **호출하지 않고** 두 값을 null 로 비운다(가짜 0 금지, §178).
  // 분기·연간 공시라 45초 폴링 대상이 아니다 — 종목이 바뀔 때 한 번만 조회한다.
  const [fund, setFund] = useState<MarketFundamentals | null>(null)
  const [holders, setHolders] = useState<MarketSuperinvestorHolders | null>(null)
  const [intelLoading, setIntelLoading] = useState(false)

  const [showGuide, setShowGuide] = useState(true)

  // ── 좁은 폭 대응 ────────────────────────────────────────────────────────────
  // 본문 3열은 좌 260px · 우 320px 이 고정폭이라 창이 좁아지면 중앙(1fr)이 0px 로
  // 무너지고 우측 가이드가 통째로 잘렸다. 이 대시보드는 매매탭(창 최소폭 1280px)뿐
  // 아니라 플로팅 창(ToolWindow — 가로 360px 까지 줄일 수 있다)에도 뜬다.
  // 3열이 들어가는 최소폭 = p-1.5 12 + 260 + gap 4 + 차트 최소 260 + gap 4 + 320 = 860.
  // 그 아래에서는 가로 스크롤로 덮지 않고 세로로 쌓는다(칸 수를 줄여 폭 안에 넣는다).
  const NARROW_W = 860
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      if (w > 0) setNarrow(w < NARROW_W)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ── 시장 개요 폴링 ──────────────────────────────────────────────────────────
  // 콜드스타트 대비: fetch 실패(null)면 5초 빠른 재시도(최대 3회) 후 45초 폴링에 맡긴다.
  // (백엔드가 잠들어 첫 요청이 실패해도 사용자가 45초 빈화면을 보지 않게.)
  useEffect(() => {
    let cancelled = false
    let fastTimer: ReturnType<typeof setTimeout> | null = null
    let retries = 0
    const load = async () => {
      // 사유는 **마지막 실패의 것**을 쓴다 — 빈상태로 넘어가게 만든 그 실패다.
      let lastErr: unknown = null
      const o = await fetchMarketOverview((e) => { lastErr = e })
      if (cancelled) return
      if (o) { setOverview(o); setOverviewState('ok'); setOverviewFail(null); retries = 0 }
      else if (retries < 3) { retries++; fastTimer = setTimeout(load, 5_000) } // 실패 → 빠른 재시도
      else {                                                              // 계속 실패해야 빈상태
        setOverview(null)
        setOverviewFail(infoFailNote(MARKET_OVERVIEW_ROUTE, lastErr))
        setOverviewState('empty')
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, POLL_MS)
    return () => { cancelled = true; stop(); if (fastTimer) clearTimeout(fastTimer) }
  }, [])

  // ── 등락 상위 폴링 (자산 토글 변경 시 재조회) ───────────────────────────────
  // 실패(null)와 진짜 빈값(m·0건, 예: Render IP 업비트 차단)을 구분한다.
  //  - null(fetch 실패)  → 5초 빠른 재시도(최대 3회), 로딩 유지 → 콜드스타트 회복.
  //  - m·0건(정상 빈값) → 즉시 빈상태(가짜 합성 금지, §178).
  useEffect(() => {
    let cancelled = false
    let fastTimer: ReturnType<typeof setTimeout> | null = null
    let retries = 0
    setMoversState('loading')
    setMovers(null)
    // 들고 있는 값이 없으니 '언제 받았나' 도 없다 — 옛 자산의 시각을 남기지 않는다.
    setMoversAt(null)
    // 자산을 바꾸면 이전 자산의 실패 사유는 이 자산의 것이 아니다 — 먼저 버린다.
    setMoversFail(null)
    const load = async () => {
      // 사유는 **마지막 실패의 것**을 쓴다 — 빈상태로 넘어가게 만든 그 실패다(조각 ㋿¹⁷⁰′).
      let lastErr: unknown = null
      const m = await fetchMarketMovers(asset, 10, (e) => { lastErr = e })
      if (cancelled) return
      if (m && m.items.length) {
        setMovers(m); setMoversState('ok'); setMoversFail(null); retries = 0
        // ★선택 종목의 폴백 값을 여기서 갱신한다(조각 ㋿¹⁷⁰″)★ 종전에는 `selected` 가
        // 클릭 순간의 스냅샷이라, `/api/market/quote` 가 죽어 있으면 이름 옆 가격이
        // **클릭한 그 순간 값에 얼어붙은 채** 몇 시간이고 남았다. 리스트는 45초마다
        // 같은 종목의 새 값을 들고 오므로 그것으로 갱신하면 값이 실제로 움직인다.
        // 리스트에서 빠진 종목(등락 상위 10위 밖으로 밀림)은 **덮지 않는다** — 그때는
        // 옛 값이 그대로 남고, 아래 '언제 받은 값인지' 줄이 그 사실을 말한다.
        const at = Date.now()
        setMoversAt(at)
        setSelected((prev) => {
          if (!prev || prev.asset !== asset) return prev
          const fresh = m.items.find((it) => it.symbol === prev.item.symbol)
          return fresh ? { ...prev, item: fresh, at } : prev
        })
      }
      // 정상 빈값 → 즉시 빈상태. 실패가 아니므로 사유를 달지 않는다.
      else if (m) { setMovers(m); setMoversState('empty'); setMoversFail(null); retries = 0 }
      else if (retries < 3) { retries++; fastTimer = setTimeout(load, 5_000) } // fetch 실패 → 빠른 재시도
      else {                                                             // 계속 실패해야 빈상태
        setMovers(null)
        setMoversFail(infoFailNote(marketMoversRoute(asset), lastErr))
        setMoversState('empty')
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, POLL_MS)
    return () => { cancelled = true; stop(); if (fastTimer) clearTimeout(fastTimer) }
  }, [asset])

  // ── 선택 종목 시세 폴링 ─────────────────────────────────────────────────────
  const selectedKey = selected ? `${selected.asset}:${selected.item.symbol}` : null
  useEffect(() => {
    if (!selected) { setQuote(null); return }
    // ★종목이 바뀌면 이전 종목의 시세를 먼저 버린다★ 안 버리면 새 종목 **이름 밑에**
    // 직전 종목의 가격·등락률·출처가 응답이 올 때까지 남는다(§178 — 다른 종목 값을
    // 이 종목 것처럼 말한 것). BTC → DOGE 로 옮긴 고객이 DOGE 이름 옆에서
    // `110,997,000` 을 봤다. 버린 뒤에는 리스트가 준 그 종목의 값으로 폴백한다
    // (`selPrice` 아래) — 화면이 비지 않고, 값은 항상 이름과 같은 종목의 것이다.
    setQuote(null)
    // 종목이 바뀌면 이전 종목의 실패 사유도 이 종목의 것이 아니다 — 함께 버린다.
    setQuoteFail(null)
    let cancelled = false
    const run = async () => {
      // ★사유를 화면까지 흘린다(조각 ㋿¹⁷⁰‴)★ 종전에는 `fetchMarketQuote` 가
      // 예외를 인자로 받지도 않고 버려서, 화면은 목록 값으로 조용히 폴백할 뿐
      // **왜 실시간 시세가 없는지** 한 마디도 못 했다. 401(세션 만료)처럼
      // 기다려도 안 풀리는 갈래에서 고객이 그냥 느린 줄 알고 기다렸다(§178).
      let lastErr: unknown = null
      const q = await fetchMarketQuote(selected.asset, selected.item.symbol, (e) => { lastErr = e })
      if (cancelled) return
      setQuote(q)
      // ★빠른 재시도를 두지 않는다★ 시장 개요·등락 상위는 실패하면 화면이 비어
      // 3회를 더 눌러 본 뒤에야 빈상태로 갔지만, 여기는 목록 폴백 값이 이미 떠
      // 있어 화면이 비지 않는다. 한 번 실패했으면 그 사실을 그때 말한다.
      setQuoteFail(q ? null : infoFailNote(marketQuoteRoute(selected.asset), lastErr))
    }
    run()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(run, POLL_MS)
    return () => { cancelled = true; stop() }
    // selectedKey 로 재실행 (심볼/자산 변경 시)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey])

  // ── 미국 종목 인텔 조회 (종목 변경 시 1회) ──────────────────────────────────
  // 두 라우트 모두 공시 기반(연간 10-K · 분기 13F)이라 폴링할 이유가 없다.
  // 국내주식·코인은 원천이 없으므로 요청조차 보내지 않는다.
  useEffect(() => {
    const sym = selected?.asset === 'us_stock' ? selected.item.symbol : null
    setFund(null); setHolders(null); setIntelLoading(false)
    if (!sym) return
    let cancelled = false
    setIntelLoading(true)
    // 한쪽이 죽어도 다른 쪽은 그린다 — `Promise.all` 로 묶어 한 실패가 둘을 지우면 안 된다.
    Promise.all([
      fetchMarketFundamentals(sym).catch(() => null),
      fetchMarketSuperinvestors(sym).catch(() => null),
    ]).then(([f, h]) => {
      if (cancelled) return
      setFund(f); setHolders(h); setIntelLoading(false)
    })
    return () => { cancelled = true }
  }, [selectedKey])

  const guideBtnRef = useRef<HTMLButtonElement>(null)

  // 선택 종목의 표시값 — quote(실시간) 우선, 없으면 리스트 항목값 폴백
  const selPrice = quote?.price ?? selected?.item.price
  const selPct = quote?.change_pct ?? selected?.item.change_pct

  // ★지금 그리는 값이 실시간 시세인가, 리스트 폴백인가★(조각 ㋿¹⁷⁰″)
  // `quote !== null` 로 가르면 틀린다 — 백엔드는 시세를 못 구하면 가짜를 만들지 않고
  // `price: null` + `notice` 를 싣는다(`market_dashboard.py`). 그 갈래도 화면은
  // 리스트 값을 그리므로 판정은 `price` 로 한다.
  const usingListPrice = quote?.price == null
  // '몇 분째' 는 시간과 함께 늘어나야 한다. 리스트 폴링까지 죽으면 재렌더가 없어
  // 그 숫자가 얼어붙으므로, **폴백을 그리는 동안에만** 시계를 돌린다.
  // (저사양 PC 대응 — `setVisibleInterval` 이라 창이 가려지면 멈춘다.)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!selectedKey || !usingListPrice) return
    setNow(Date.now())
    return setVisibleInterval(() => setNow(Date.now()), POLL_MS)
  }, [selectedKey, usingListPrice])
  const ageNote = selectedQuoteAgeNote({
    live: !usingListPrice,
    listAt: selected?.at ?? null,
    now,
  })

  return (
    <div ref={rootRef} className="h-full flex flex-col overflow-hidden bg-navy-950">
      {/* ── 상단: 시장 개요 스트립 ─────────────────────────────────────────── */}
      {/* 핀 7개(코스피·코스닥 + BTC/ETH/XRP/SOL + 원/달러)는 900px 기본 플로팅 창에서
          이미 폭을 넘긴다. 종전 `overflow-x-auto` 는 넘친 핀과 함께, `ml-auto` 로 끝까지
          밀린 '기준 시각' 까지 스크롤 밖으로 숨겼다 — 값이 얼마나 최신인지 말하는 줄이라
          숨기면 안 된다(§178). 덮지 않고 줄을 나눠 폭 안에 넣는다(칸 수는 그대로). */}
      <div className="shrink-0 px-2 py-1.5 border-b border-navy-800">
        {overviewState === 'loading' && (
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-6 w-28 rounded-md bg-navy-850 border border-navy-700 animate-pulse shrink-0" />
            ))}
          </div>
        )}
        {/* ★원인을 단정하지 않는다★ 종전에는 사유와 무관하게 「(백엔드 미연결)」 한 마디였는데,
            이 라우트는 로그인이 필요해 401(세션 만료) 갈래가 실제로 온다 — 그때는 연결이 된
            상태라 그 말이 거짓이었다(§178, 조각 ㋿¹⁷⁰). 어휘는 정보·테마·차트 패널이 쓰는
            `infoFailNote` 한 벌 그대로다 — 같은 원인에 같은 말. */}
        {overviewState === 'empty' && (
          <div className="py-1">
            <div className="text-xxs text-slate-500">
              {overviewFail?.head ?? '시장 개요를 불러올 수 없습니다'}
            </div>
            {overviewFail?.detail && (
              <div className="text-[0.5625rem] text-slate-600 break-words">{overviewFail.detail}</div>
            )}
          </div>
        )}
        {overviewState === 'ok' && overview && (
          <div className="flex flex-wrap items-center gap-1.5">
            {overview.indices.map((x) => (
              <OverviewPill key={`i-${x.symbol}`} label={x.name} value={x.value} pct={x.change_pct} />
            ))}
            {overview.coins.map((x) => (
              <OverviewPill key={`c-${x.symbol}`} label={x.name} value={x.price} pct={x.change_pct} />
            ))}
            {overview.fx.map((x) => (
              <OverviewPill
                key={`f-${x.name}`} label={x.name} value={x.value}
                pct={x.change_pct} source={x.source}
              />
            ))}
            {overview.regime?.available && (
              <div className="w-full">
                <RegimeBar regime={overview.regime} />
              </div>
            )}
            {overview.calendar?.available && (
              <div className="w-full">
                <CalendarBar cal={overview.calendar} />
              </div>
            )}
            {/* ★시세 「기준」 시각은 KST 로 못 박는다(2026-09-24)★ 종전은
                `new Date(x).toLocaleTimeString('ko-KR', …)` 이라 **기기 시간대**로 찍었는데,
                이 값은 `/api/market/overview` 가 `datetime.now().isoformat()` 로 넣는
                **offset 없는** 문자열이다(`api/routes/market_dashboard.py`). 서버 컨테이너는
                TZ 를 안 걸어 UTC 라(`alpha-backend/Dockerfile` — `python:3.11-slim` 기본),
                JS 가 그 UTC 를 **로컬**로 읽어 KST PC 에서도 9시간 이르게 찍혔다 — 13:38 에
                받은 시세가 「04:38 기준」으로 떴다. 방금 받은 시세를 9시간 묵은 것으로
                읽으면 고객은 멀쩡한 값을 안 믿는다(§178).
                못 읽으면 줄째 그리지 않는다 — 종전엔 `Invalid Date` 가 찍혔다. */}
            {kstTimeLabel(overview.updated_at) && (
              <span className="text-[0.5625rem] text-slate-600 ml-auto pl-2 shrink-0 whitespace-nowrap">
                {kstTimeLabel(overview.updated_at)} 기준
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── 본문: 좌(등락 리스트) / 중앙(차트) / 우(가이드) ──────────────────── */}
      <div
        className={`flex-1 gap-1 p-1.5 ${
          narrow ? 'flex flex-col min-h-0 overflow-y-auto' : 'grid overflow-hidden'
        }`}
        style={narrow ? undefined : { gridTemplateColumns: `260px 1fr ${showGuide ? '320px' : '0px'}` }}
      >
        {/* 좌: 등락 상위 리스트 */}
        <div className={`panel flex flex-col overflow-hidden min-h-0 ${narrow ? 'shrink-0 h-[18.75rem]' : ''}`}>
          {/* 자산 토글 [코인 · 국내주식 · 미국주식] */}
          <div className="shrink-0 flex items-center gap-0.5 p-1 border-b border-navy-700">
            {ASSET_TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setAsset(t.id)}
                className={`flex-1 px-1.5 py-1 rounded text-xxs font-medium transition-colors ${
                  asset === t.id
                    ? 'bg-alpha-600/25 text-alpha-300 font-semibold'
                    : 'text-slate-500 hover:text-slate-200 hover:bg-navy-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* 미국주식 등 지연/일봉 안내(§178) — 백엔드 notice 그대로 노출 */}
          {moversState === 'ok' && movers?.notice && (
            <div className="shrink-0 px-2 py-1 bg-navy-850 border-b border-navy-700">
              <p className="text-[0.5625rem] text-amber-400/80 leading-snug">ⓘ {movers.notice}</p>
            </div>
          )}

          <div className="flex-1 overflow-y-auto min-h-0">
            {moversState === 'loading' && (
              <div className="p-1.5 space-y-1">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-9 rounded bg-navy-850 border border-navy-700 animate-pulse" />
                ))}
              </div>
            )}
            {/* ★'못 받았다' 와 '0건을 받았다' 는 다른 말이다★ 폴링이 이미 둘을 구분해
                `movers` 에 응답을 담아 두므로(실패면 null), 화면도 그대로 갈라 말한다.
                종전에는 두 상황이 한 문구라, 정상 응답을 받은 고객에게도 '백엔드
                미연결' 을 암시했다(§178). 문구는 `moversEmptyState` 에 있다. */}
            {moversState === 'empty' && (() => {
              const v = moversEmptyView(movers !== null, moversFail)
              return (
                <div className="flex flex-col items-center justify-center min-h-full gap-1 p-4 text-center">
                  <span className="text-2xl opacity-30">📭</span>
                  <span className="text-xxs text-slate-600">{v.note}</span>
                  {/* 사유 줄은 라우트 꼬리(`요청: 등락 상위 /api/market/movers?asset=…`)까지
                      실려 길어진다. 좌 컬럼은 260px 고정이라 `break-words` 가 없으면 넘친다. */}
                  <span className="text-[0.5625rem] text-slate-700 break-words">{v.hint}</span>
                </div>
              )
            })()}
            {moversState === 'ok' && movers && (
              <ul>
                {movers.items.map((it) => {
                  const active = selected?.item.symbol === it.symbol && selected?.asset === asset
                  return (
                    <li key={it.symbol}>
                      <button
                        onClick={() => setSelected({ asset, item: it, at: moversAt })}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 text-left border-b border-navy-800 transition-colors ${
                          active ? 'bg-alpha-600/15' : 'hover:bg-navy-800'
                        }`}
                      >
                        {/* ★이름칸은 이 줄에서 압축을 혼자 다 받는다★ 좌 컬럼은 그리드 트랙이
                            `260px` 고정(:223)인데 오른쪽 가격·등락률은 rem 이라 배율을 올리면
                            이름 칸만 좁아진다. 조각 ㋸⁗³ᵐ⁸ᵈ 실측: 실제 종목 40행 중 14행이 잘렸고
                            `KBSTAR 미국장기국채선물레버리지(합성 H)` 는 100% 에서도 21%,
                            145% 에서는 이름의 **53%** 가 안 보였다. `title` 이 없어 읽을 방법이
                            아예 없었으므로 붙인다(폭은 안 건드린다 — 줄 넘침 `over` 는 전 행 0,
                            이름칸 최소폭도 100.7px 라 바닥폭을 줄 근거가 없다).
                            ★조각 ㋿³⁹ 실측(96케이스)★ 그래서 코드(:294)·등락률(:298)을 rem 으로
                            돌려도 이름칸이 더 뺏기지 않는지부터 쟀다 — 가격칸은 현재가(text-sm,
                            이미 rem)가 폭을 정해서 145% ETF 기준 이름폭 165.4→165.1(-0.3px,
                            보이는 비율 53.9%→53.8%)뿐이다. 코드줄은 260 트랙에서 전 케이스
                            100% 표시(잘림 0). 값은 세로로만 는다 — 행 높이 145% 53.6→58.6,
                            리스트가 `overflow-y-auto` 라 스크롤이 흡수한다. */}
                        <div className="flex-1 min-w-0">
                          <div className="text-xs text-slate-200 truncate" title={it.name}>{it.name}</div>
                          <div className="text-[0.5625rem] text-slate-600 truncate" title={it.symbol}>{it.symbol}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs text-slate-200 tabular-nums">{fmtAssetPrice(it.price, asset)}</div>
                          <div className={`text-[0.625rem] tabular-nums ${pctClass(it.change_pct)}`}>
                            {fmtPct(it.change_pct)}
                          </div>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {/* 중앙: 선택 종목 실시간 캔들 (기존 SymbolCandleChart 재사용) */}
        <div className={`panel flex flex-col overflow-hidden min-h-0 ${narrow ? 'shrink-0 h-[18.75rem]' : ''}`}>
          {selected ? (
            <>
              {/* 이 줄에서 truncate 는 종목명 하나뿐이고 형제(코드·현재가·등락률·가이드 버튼)는
                  전부 한 단어라 min-content 아래로 안 줄어든다 → 좁아진 폭을 이름칸이 혼자 먹는다.
                  중앙 칸은 좌 260 + 우 320 을 뺀 1fr 이라 가이드를 켜면 260px 까지 눌리고,
                  이름·현재가는 rem(text-sm)이라 큰글씨 배율에 같이 커진다. 실측(768조합) 결과
                  150조합이 잘리고 그중 30조합은 이름이 폭 0 으로 통째로 사라졌다(코드만 남는다).
                  flex-wrap 이면 줄바꿈이 shrink 보다 먼저 일어나 현재가 쪽이 다음 줄로 내려가고
                  이름은 한 줄을 통째로 쓴다 → 같은 768조합에서 잘림 0. (WebhookPanel:691 과 같은 방어)
                  title 은 폭이 남는 한 hover 로도 읽히게 하는 보조다.
                  ★조각 ㋿³⁹ 실측★ 여기 코드(:325)·[📚 가이드](:340)를 rem 으로 돌린 대가는
                  세로뿐이다 — 도달 가능한 최악 폭 두 곳(좁은 모드 346 = ToolWindow 최소 360
                  − 테두리 2 − p-1.5 12 / 넓은 모드 580 = NARROW_W 860 − 12 − 260 − gap 8)
                  96케이스 전부 가로 넘침 0, 이름 보이는 비율도 px 와 동일(145% ETF 86.7%).
                  최악은 좁은 모드 145% ETF 헤더 h88→h127.3(차트가 그만큼 준다). 100% 에서는
                  두 갈래가 모든 값이 같다 = 기존 고객 0픽셀 변화. */}
              <div className="shrink-0 flex flex-wrap items-center gap-2 px-2.5 py-1.5 border-b border-navy-700">
                <span className="text-sm font-bold text-slate-100 truncate" title={selected.item.name}>{selected.item.name}</span>
                <span className="text-[0.625rem] text-slate-600">{selected.item.symbol}</span>
                {selPrice != null && (
                  <span className="text-sm font-semibold text-slate-200 tabular-nums ml-auto">
                    {fmtAssetPrice(selPrice, selected.asset)}
                  </span>
                )}
                {selPct != null && (
                  <span className={`text-xs font-medium tabular-nums ${pctClass(selPct)}`}>
                    {fmtPct(selPct)}
                  </span>
                )}
                {!showGuide && (
                  <button
                    ref={guideBtnRef}
                    onClick={() => setShowGuide(true)}
                    className="ml-2 px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-slate-200 hover:border-navy-500 transition-colors whitespace-nowrap"
                    title="초보자 그래프 가이드 열기"
                  >
                    📚 가이드
                  </button>
                )}
              </div>
              {/* ★위 가격이 실시간 시세가 아니라 목록에서 받은 값일 때만 뜬다★(조각 ㋿¹⁷⁰″)
                  `/api/market/quote` 가 실패하거나 백엔드가 시세를 못 구해 `price: null` 을
                  실은 갈래에서는 화면이 등락 상위 목록의 값을 그린다. 그 폴백은 옳지만
                  (값은 언제나 이름과 같은 종목의 것이다) **45초 폴링의 최신값이 아니다** —
                  말하지 않으면 고객이 지금 시세로 읽는다(§178). 표기는 `dataFreshness` 한 벌
                  그대로다(그 파일이 새 시각 표기 신설을 금지한다). 성공 갈래는 `text`가
                  `null` 이라 이 줄이 아예 렌더되지 않는다 — 0픽셀. */}
              {/* 인텔 줄은 헤더 바로 아래, 차트 위에 놓는다 — 차트 높이는 flex-1 이 흡수한다. */}
              {selected.asset === 'us_stock' && (
                <StockIntelRows
                  symbol={selected.item.symbol}
                  fund={fund}
                  holders={holders}
                  loading={intelLoading}
                />
              )}
              {ageNote.text && (
                <div className="shrink-0 px-2.5 py-0.5 border-b border-navy-800">
                  <span className={`text-[0.5625rem] ${ageNote.stale ? 'text-amber-400/80' : 'text-slate-600'}`}>
                    {ageNote.text}
                  </span>
                </div>
              )}
              {/* ★왜 실시간 시세가 없는지★(조각 ㋿¹⁷⁰‴) 위 줄이 «목록에서 받은 값» 이라고
                  말하게 된 뒤에도, 그렇게 된 **이유**는 아무도 말하지 않았다 — 401(세션
                  만료)처럼 기다려도 안 풀리는 갈래에서 고객은 그냥 느린 줄 알고 기다린다.
                  ★이 줄과 아래 출처/지연 줄은 절대 같이 뜨지 않는다★ `quoteFail` 이 붙는
                  것은 fetch 가 **던진** 갈래뿐이고 그때 `quote` 는 `null` 이라
                  `quote?.notice || quote?.source` 가 false 다. 즉 이 칸의 줄 수는
                  종전과 같은 **최대 2줄**(위 시각 줄 + 이 줄 또는 출처 줄)이다.
                  ★그래도 이 줄은 출처 줄보다 길어 칸이 커진다 — 그래서 쟀다★
                  (`_measure_quotefail.cjs`, 도달 가능한 최악 폭 좁은 346 / 넓은 580
                  × 배율 100·115·130·145). 좁은 모드 346px 최악은 AS-IS(시각+출처)
                  대비 100% 34→46px · 145% 81.6→115.6px 이고, 패널이 `h-[18.75rem]`
                  고정이라 그만큼 차트 몫이 준다(100% 300px 중 12px, 145% 435px 중 34px).
                  넓은 모드는 패널 높이가 고정이 아니라 손실이 없다.
                  줄 수를 한 줄이라도 줄이려고 라우트 꼬리에서 `&symbol=` 을 뺐다
                  (근거는 `marketQuoteRoute` 주석 — 종목은 바로 위 헤더가 보여 준다).
                  **숨기지는 않는다**(§178) — 왜 실시간 시세가 없는지 말하는 유일한 줄이라
                  못 읽는 쪽이 더 나쁘다. 출처/지연 줄이 같은 판단을 이미 적어 뒀다.
                  `break-words` 는 좌 리스트 빈상태(:377)와 같은 이유다 — 둘째 줄에
                  라우트 꼬리가 실려 좁은 칸에서 넘친다. */}
              {quoteFail && (
                <div className="shrink-0 px-2.5 py-0.5 border-b border-navy-800">
                  <span className="text-[0.5625rem] text-slate-600 break-words">
                    <span className={quoteFail.retryHelps ? 'text-slate-500' : 'text-amber-400/80'}>
                      {quoteFail.head}
                    </span>
                    {' · '}
                    {quoteFail.detail}
                  </span>
                </div>
              )}
              {/* 시세 출처/지연 안내(quote.source·notice) — 있으면 정직 표기(§178) */}
              {(quote?.notice || quote?.source) && (
                <div className="shrink-0 px-2.5 py-0.5 border-b border-navy-800">
                  {/* 이 줄은 형제가 없고 `truncate`·`whitespace-nowrap` 도 없어 넘치면 그냥
                      줄바꿈한다 — 그래서 재지 않고 rem 으로 돌렸다(② 아님). 다만 `shrink-0` 이라
                      큰글씨에서 2줄이 되면 그만큼 아래 차트(`flex-1 min-h-0`)가 줄어든다. 좁은
                      모드에서는 패널이 `h-[18.75rem]` 고정이라 그 몫이 더 눈에 띈다 — 숨기지
                      않는다(§178). 지연 시세인지 말하는 유일한 줄이라 못 읽는 쪽이 더 나쁘다. */}
                  <span className="text-[0.5625rem] text-slate-600">
                    {quote?.source && `출처 ${quote.source}`}
                    {quote?.notice && `${quote?.source ? ' · ' : ''}${quote.notice}`}
                  </span>
                </div>
              )}
              <div className="flex-1 min-h-0">
                {/* asset 라우팅: 코인→coin, 국내/미국주식→stock(FDR 일봉). 미국 티커도 일봉 차트. */}
                <SymbolCandleChart
                  asset={chartAssetOf(selected.asset)}
                  code={selected.item.symbol}
                />
              </div>
            </>
          ) : (
            /* ★조각 ㋿⁸⁹ 실측★ 이 상자는 `flex-1` 인데 `min-h-0` 이 없어 부모 패널(:318
               `overflow-hidden`)을 뚫고 자랐고, 넘친 만큼은 **스크롤바도 없이** 잘렸다.
               하네스 `_measure_analysis.cjs` 140조합(폭 260~1304 × 높이 60~460 × 배율 100~145%):
               **76개가 읽을 길이 없었고**(55개는 끝줄이 통째로 안 보임), 배율 100%에서도 15개였다.
               호가창(㋿⁸⁶)·재무(㋿⁸⁷)·차트열(㋿⁸⁸)과 **같은 한 벌**의 결함이다.
               고침도 같다 — `min-h-0 overflow-y-auto` 로 스크롤을 주고, 가운데 정렬은
               안쪽 `min-h-full` 로 옮겨 넘칠 때 윗부분도 스크롤로 읽힐게 한다(안 넘치면 0픽셀 변화). */
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="min-h-full flex flex-col items-center justify-center gap-2 p-6 text-center">
                <span className="text-4xl opacity-30">📊</span>
                <span className="text-sm text-slate-300 font-semibold">종목을 선택하세요</span>
                <span className="text-xxs text-slate-600 leading-relaxed max-w-xs">
                  왼쪽 목록에서 코인·국내주식·미국주식을 고르면 실시간 캔들 차트가 표시됩니다.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 우: 📚 초보자 그래프 가이드 (접이식) */}
        {showGuide && (
          <div className={`min-h-0 overflow-hidden ${narrow ? 'shrink-0 h-[22.5rem]' : ''}`}>
            <GraphGuidePanel onClose={() => setShowGuide(false)} />
          </div>
        )}
      </div>
    </div>
  )
}
