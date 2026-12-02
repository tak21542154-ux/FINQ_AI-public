// 테마매매 — 구 알파시스템 '테마' 화면 재현 + AI 분석 사유(#6) + 종목 차트(2026-07-11)
// ┌─────────────────────────┬──────────────────────────────┐
// │ 좌: 실시간 테마 순위      │ 우상: AI 분석 — 왜 이 테마가 움직이나 │
// │ (테마명·등락률·상승/하락) │ 우중: 소속 종목 랭킹(종목명·코드…)  │
// │                         │ 우하: 선택 종목 실캔들 차트(FDR)   │
// └─────────────────────────┴──────────────────────────────┘
// 데이터는 전부 백엔드 실크롤링(GET /api/market/themes[/{no}][/insight]).
// insight = 실데이터(소속 종목·등락) 기반 분석. LLM 가능 시 자연어(source='ai'),
//           아니면 실데이터 규칙 요약(source='data'). 가짜 예측/수익전망 없음(§178).
// 차트는 백엔드 실일봉(/api/market/chart) 자체 렌더링 — 외부 위젯 미사용.
// 미연결/실패 시 가짜 테마로 채우지 않고 정직하게 에러/빈 상태를 노출한다.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchThemes,
  fetchThemeStocks,
  fetchThemeInsight,
  type ThemeItem,
  type ThemeDetail,
  type ThemeInsight,
} from '../../api/backend'
import { useAppStore } from '../../store/useAppStore'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'
// 선택 종목 실캔들 차트 — 조건검색과 동일 공용 컴포넌트
import SymbolCandleChart from './SymbolCandleChart'
import FactInterpText from '../common/FactInterpText'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { themeNextDisabled, themeEmptyState } from '../../lib/themePageState'
import {
  infoFailNote,
  THEME_LIST_ROUTE,
  themeStocksRoute,
  themeInsightRoute,
  type InfoFailNote,
} from '../../lib/infoFailNote'

// 테마는 실시간성이 낮으므로 폴링은 느슨하게(45초). 수동 새로고침 버튼도 제공.
const REFRESH_MS = 45_000

// 등락률 → 색상(양수 빨강=상승 / 음수 파랑=하락 / 0 회색)
function pctColor(v: number): string {
  if (v > 0) return 'text-profit'
  if (v < 0) return 'text-loss'
  return 'text-slate-400'
}

// 등락률 포맷 — 부호 포함 소수 2자리(예 +1.23% / -0.50%)
function fmtPct(v: number): string {
  const sign = v > 0 ? '+' : ''
  return `${sign}${v.toFixed(2)}%`
}

// 현재가/거래량 천단위 콤마
function fmtNum(v: number): string {
  return Math.round(v).toLocaleString('ko-KR')
}

export default function ThemePanel() {
  // ── 좌측 테마 순위 상태 ──────────────────────────────────────────────
  const [themes, setThemes] = useState<ThemeItem[]>([])
  const [page, setPage] = useState(1)
  const [themesLoading, setThemesLoading] = useState(true)
  const [themesError, setThemesError] = useState(false)
  // ★사유를 버리지 않는다★ `error` 한 값에 401(세션 만료)·404(서버 미배포)·500 이
  // 전부 합류해 「(백엔드 연결 확인)」 한 마디로 나갔다 — 눌러도 안 풀리는 갈래에서
  // 고객이 자기 네트워크만 들여다봤다(조각 ㋿¹⁴¹, `FinancePanel` 과 같은 한 벌).
  const [themesFail, setThemesFail] = useState<InfoFailNote | null>(null)
  const [keyword, setKeyword] = useState('')
  const [updatedAt, setUpdatedAt] = useState('')

  // ── 우측(하단) 종목 상태 ────────────────────────────────────────────
  const [selectedNo, setSelectedNo] = useState<number | null>(null)
  const [detail, setDetail] = useState<ThemeDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const [detailFail, setDetailFail] = useState<InfoFailNote | null>(null)

  // ── 우측(상단) AI 분석 상태 ─────────────────────────────────────────
  const [insight, setInsight] = useState<ThemeInsight | null>(null)
  const [insightLoading, setInsightLoading] = useState(false)
  const [insightError, setInsightError] = useState(false)
  const [insightFail, setInsightFail] = useState<InfoFailNote | null>(null)

  // ── 우측(하단) 차트 대상 종목 — 테마 로드 시 1위 종목 자동 선택 ──────
  const [chartStock, setChartStock] = useState<{ code: string; name: string } | null>(null)

  // ── 좁은 폭 대응 ──────────────────────────────────
  // 이 패널은 매매탭(창 최소 1280px)만이 아니라 **플로팅 창**(ToolWindowHost 의
  // `theme`)에도 뜨고, 그 창은 가로 360px 까지 줄어든다(ToolWindow.tsx:27).
  // 본문 폭 = 창폭 − 2(창 테두리) − 2(.panel 테두리).
  //  · 좌열이 380px 고정이라 360px 창(본문 356)에서는 **우측이 0px** 이 되어
  //    AI 분석·소속 종목·차트가 통째로 사라진다.
  //  · 620px 창(본문 616)에서도 우측은 235px 뿐인데 종목표가 px-3 24 + 88+88+96
  //    + gap 12 = 308px 를 먼저 먹어 **종목명/코드 칸이 0px** 이 된다.
  // → 우측이 필요로 하는 최소 = 308 + 종목명·코드.
  //   ★2026-08-28 실측 — 종전의 '종목명·코드 약 100' 은 모자랐다★ 네이버 테마
  //   소속 종목 256행(테마 9개)을 실제로 받아 가장 긴 이름이 `롯데에너지머티리얼즈`
  //   ·`SK아이이테크놀로지` 10자였다. text-xxs=12px(tailwind.config.js:100)에
  //   Pretendard 한글은 전각 12px → 이름 120px, 코드 6자리 mono 0.6em×12=7.2px×6
  //   + ml-1 4 = 47px → 합 167px(100 이 아니다).
  //   380(좌) + 1(border-r) + 308 + 167 = 856 → 여유를 두고 860 아래면 세로로 쌓는다.
  //   종전 800~860 구간에서는 종목명 칸이 108px 뿐이라 이름이 현재가 칸을 덮었다.
  //   860 이상이면 클래스가 전과 같다(매매탭 1262px · 플로팅 기본 900px 둘 다 위).
  //   ★2026-08-28 — 이 임계폭도 큰글씨에서 같이 커져야 한다★ 위 계산의 308·167 은
  //   전부 `text-xxs`(0.75rem)·`px-3`(0.75rem) 기준이라 fontScale 115/130/145% 에서
  //   1.15~1.45배로 커지는데 860 만 px 로 남으면 임계폭이 그만큼 모자란다.
  //   → rem 으로 재서 860/16 = 53.75rem 으로 둔다(100% 에서는 860px 그대로다).
  //   ★2026-08-28 실측 — 우측 소속 종목표의 열폭 88·88·96px 도 같이 rem 으로 옮겼다★
  //   임계폭만 배율을 따라 커지고 칸은 px 로 남으면 우측 표 안에서 같은 병이 난다.
  //   Chromium 오프스크린 실측(145%, 우측폭 710px): 현재가 `1,375,000` 필요 94px vs
  //   칸 88px, 거래량 `22,055,727` 필요 104.4px vs 칸 96px → 값이 칸을 오른쪽으로
  //   6·8.4px 넘어 **머리글(현재가·거래량) 아래에서 어긋났다**(네이버 테마 281행 실측
  //   최댓값). 5.5rem·5.5rem·6rem 은 100% 에서 88·88·96px 로 픽셀 동일하고,
  //   145% 에서 127.6·127.6·139.2px 라 전부 들어간다(이름칸도 263.5px 로 남아
  //   최장 종목명 `블리츠웨이엔터테인먼트` 165.4px 가 안 잘린다).
  const NARROW_REM = 53.75
  const fontScale = useAccessibilityStore((s) => s.fontScale)
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const narrowW = NARROW_REM * rootPx
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      if (w > 0) setNarrow(w < narrowW)
    })
    ro.observe(el)   // observe() 는 즉시 한 번 콜백한다 — 글씨 배율만 바뀌어도 다시 잰다
    return () => ro.disconnect()
  }, [fontScale])

  const setSelectedStock = useAppStore((s) => s.setSelectedStock)

  // ── 테마 순위 로드 ──────────────────────────────────────────────────
  const loadThemes = useCallback(async (p: number) => {
    setThemesLoading(true)
    setThemesError(false)
    setThemesFail(null)
    try {
      const data = await fetchThemes(p)
      setThemes(Array.isArray(data) ? data : [])
      setUpdatedAt(new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }))
    } catch (e) {
      // 백엔드 미배포/미연결 — 가짜로 채우지 않고, 던져진 사유를 그대로 화면에 전한다.
      setThemes([])
      setThemesError(true)
      setThemesFail(infoFailNote(THEME_LIST_ROUTE, e))
    } finally {
      setThemesLoading(false)
    }
  }, [])

  // 페이지 변경 + 45초 폴링
  useEffect(() => {
    let cancelled = false
    const tick = () => { if (!cancelled) loadThemes(page) }
    tick()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(tick, REFRESH_MS)
    return () => { cancelled = true; stop() }
  }, [page, loadThemes])

  // ── 선택 테마의 소속 종목 로드 ───────────────────────────────────────
  const loadDetail = useCallback(async (no: number) => {
    setDetailLoading(true)
    setDetailError(false)
    setDetailFail(null)
    try {
      const d = await fetchThemeStocks(no)
      setDetail(d)
      // 차트 자동 선택 — 소속 1위 종목 (차트 없는 빈 화면 방지, 실데이터만)
      setChartStock(d.stocks.length > 0 ? { code: d.stocks[0].code, name: d.stocks[0].name } : null)
    } catch (e) {
      setDetail(null)
      setDetailError(true)
      setDetailFail(infoFailNote(themeStocksRoute(no), e))
      setChartStock(null)
    } finally {
      setDetailLoading(false)
    }
  }, [])

  // ── 선택 테마의 AI 분석 사유 로드 ────────────────────────────────────
  // 실데이터(소속 종목·등락) 기반. LLM 가능 시 자연어, 아니면 규칙 요약.
  const loadInsight = useCallback(async (no: number) => {
    setInsightLoading(true)
    setInsightError(false)
    setInsightFail(null)
    try {
      const ins = await fetchThemeInsight(no)
      setInsight(ins)
    } catch (e) {
      setInsight(null)
      setInsightError(true)
      setInsightFail(infoFailNote(themeInsightRoute(no), e))
    } finally {
      setInsightLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedNo == null) return
    loadDetail(selectedNo)
    loadInsight(selectedNo)
  }, [selectedNo, loadDetail, loadInsight])

  // 초기/리로드 시 첫 테마 자동 선택 (아직 아무것도 선택 안 됐을 때만)
  useEffect(() => {
    if (selectedNo == null && themes.length > 0) {
      setSelectedNo(themes[0].no)
    }
  }, [themes, selectedNo])

  // ── 종목 클릭 → 우하단 차트 + 전역 선택 종목 반영 + 구독 요청 이벤트 ──
  const handleStockClick = (code: string, name: string, price: number, change_pct: number) => {
    setChartStock({ code, name })
    setSelectedStock({ code, name, price, change: 0, changeRate: change_pct, volume: 0 })
    window.dispatchEvent(new CustomEvent('alpha:request-subscribe', { detail: { code } }))
  }

  // 클라이언트 검색 필터(테마명)
  const filtered = keyword.trim()
    ? themes.filter((t) => t.name.includes(keyword.trim()))
    : themes

  return (
    <div ref={rootRef} className="panel h-full flex flex-col overflow-hidden">
      {/* 헤더: 제목 + 갱신시각 + 수동 새로고침 */}
      <div className="panel-header shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-200">테마매매</span>
          <span className="text-xxs text-slate-500">실시간 테마 순위 · 소속 종목</span>
        </div>
        <div className="flex items-center gap-2">
          {updatedAt && <span className="text-xxs text-slate-500">갱신 {updatedAt}</span>}
          <button
            onClick={() => {
              loadThemes(page)
              if (selectedNo != null) { loadDetail(selectedNo); loadInsight(selectedNo) }
            }}
            className="text-xxs px-2 py-0.5 rounded border border-navy-700 text-slate-300 hover:bg-navy-800 transition-colors"
            title="새로고침"
          >
            새로고침
          </button>
        </div>
      </div>

      {/* 본문: 좌 테마순위 / 우 종목 2단 */}
      <div className={`flex-1 min-h-0 ${narrow ? 'flex flex-col' : 'grid grid-cols-[23.75rem_1fr]'}`}>
        {/* ── 좌측: 테마 순위 ─────────────────────────────────────── */}
        <div
          className={`flex flex-col min-h-0 ${
            narrow ? 'w-full max-h-[45%] border-b border-navy-700' : 'border-r border-navy-700'
          }`}
        >
          {/* 검색 + 페이지 이동 */}
          <div className="flex items-center gap-2 px-2 py-1.5 border-b border-navy-700 shrink-0">
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="테마명 검색"
              className="flex-1 min-w-0 bg-navy-950 border border-navy-700 rounded px-2 py-1 text-xxs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-600"
            />
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="text-xxs px-1.5 py-1 rounded border border-navy-700 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-navy-800"
              >
                ◀
              </button>
              <span className="text-xxs text-slate-400 w-8 text-center">{page}p</span>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={themeNextDisabled(themes.length)}
                title={themeNextDisabled(themes.length) ? '다음 페이지에 테마가 없습니다' : '다음 페이지'}
                className="text-xxs px-1.5 py-1 rounded border border-navy-700 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-navy-800"
              >
                ▶
              </button>
            </div>
          </div>

          {/* 테마 테이블 헤더 */}
          <div className="grid grid-cols-[2rem_1fr_4rem_4.5rem] gap-1 px-2 py-1 border-b border-navy-800 text-xxs text-slate-500 shrink-0">
            <div className="text-center">순위</div>
            <div>테마명</div>
            <div className="text-right">등락률</div>
            <div className="text-right">상승/하락</div>
          </div>

          {/* 테마 목록 (스크롤) */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {themesLoading && themes.length === 0 ? (
              <div className="min-h-full flex items-center justify-center text-xxs text-slate-500">
                테마 순위 불러오는 중…
              </div>
            ) : themesError ? (
              <div className="min-h-full flex flex-col items-center justify-center text-center px-3 gap-1">
                <span className="text-xxs text-slate-500 leading-relaxed">
                  {themesFail?.head ?? '테마 데이터를 불러올 수 없습니다'}
                </span>
                <span className="text-xxs text-slate-600 leading-relaxed">
                  {themesFail?.detail ?? '(서버 연결 확인)'}
                </span>
              </div>
            ) : filtered.length === 0 ? (
              // 마지막 페이지를 지나면 종전에는 «표시할 테마가 없습니다» 만 남아
              // «데이터가 없다» 로 읽혔다 — 몇 페이지인지 말하고 돌아갈 길을 준다.
              (() => {
                const empty = themeEmptyState(page, themes.length, keyword)
                return (
                  <div className="min-h-full flex flex-col items-center justify-center gap-1 px-3 text-center">
                    <span className="text-xxs text-slate-500">{empty.title}</span>
                    {empty.hint && (
                      <span className="text-xxs text-slate-600 leading-relaxed">{empty.hint}</span>
                    )}
                    {empty.backTo != null && (
                      <button
                        onClick={() => setPage(empty.backTo as number)}
                        className="mt-1 text-xxs px-2 py-0.5 rounded border border-navy-700 text-slate-300 hover:bg-navy-800 transition-colors"
                      >
                        {empty.backTo}페이지로 돌아가기
                      </button>
                    )}
                  </div>
                )
              })()
            ) : (
              filtered.map((t) => {
                const active = t.no === selectedNo
                return (
                  <button
                    key={t.no}
                    onClick={() => setSelectedNo(t.no)}
                    className={`w-full grid grid-cols-[2rem_1fr_4rem_4.5rem] gap-1 px-2 py-1 text-xxs items-center border-b border-navy-800/60 transition-colors ${
                      active ? 'bg-blue-600/20' : 'hover:bg-navy-800'
                    }`}
                  >
                    <div className="text-center text-slate-500 mono">{t.rank}</div>
                    <div
                      title={t.name}
                      className={`text-left truncate ${active ? 'text-slate-100 font-medium' : 'text-slate-300'}`}
                    >
                      {t.name}
                    </div>
                    <div className={`text-right mono ${pctColor(t.change_pct)}`}>{fmtPct(t.change_pct)}</div>
                    <div className="text-right mono">
                      <span className="text-profit">{t.up_count}</span>
                      <span className="text-slate-600">/</span>
                      <span className="text-loss">{t.down_count}</span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* ── 우측: 상(AI 분석 사유) / 하(소속 종목) 분할 ──────────────── */}
        <div className={`flex flex-col min-h-0 ${narrow ? 'flex-1' : ''}`}>
          {/* 우측 공통 헤더: 테마명 + 테마 등락률
              ★테마명은 hover 로 전문을 읽을 수 있어야 한다★ 이 창은 도킹 탭이면서
              플로팅 창(ToolWindowHost:22)이고 ToolWindow:27 이 360px 까지 좁히는 것을
              허용한다. 이름은 네이버 크롤링 원문이라 길이를 코드가 못 막는다 —
              실측 최장 `코리아 밸류업 지수(Korea Value-up Index)`·
              `온실가스(탄소배출권)/탄소 포집·활용·저장(CCUS)`(266개 중). 오프스크린
              실측 864행 중 48행이 잘렸고 358px 은 100% 에서도 잘린다(최악 185.5px).
              여기서 잘리면 «지금 어느 테마의 소속 종목·AI 분석을 보는지»가 사라진다. */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-navy-700 shrink-0">
            {detail ? (
              <>
                <span className="text-xs font-bold text-slate-200 truncate min-w-0" title={detail.name}>{detail.name}</span>
                <span className={`shrink-0 pl-2 text-xs font-bold mono ${pctColor(detail.change_pct)}`}>
                  {fmtPct(detail.change_pct)}
                </span>
              </>
            ) : (
              <span className="text-xxs text-slate-500">테마를 선택하세요</span>
            )}
          </div>

          {/* ── 우상단: AI 분석 사유 (왜 이 테마가 움직이나) ──────────── */}
          {/* 실데이터(소속 종목·등락) 기반. LLM=자연어, 없으면 규칙 요약. 예측 없음(§178). */}
          <div className="shrink-0 max-h-[42%] overflow-y-auto border-b border-navy-700 bg-navy-900/40">
            <div className="flex items-center gap-2 px-3 pt-2 pb-1">
              <span className="text-xxs font-bold text-alpha-400">AI 분석</span>
              {insight && insight.summary && (
                /* ★큰글씨 배율이 걸리게 rem 이다(조각 ㋿⁴⁹)★ 100% 에서 0픽셀 변화(10px = .625rem).
                   부모 `:365` 가 `overflow-y-auto` 라 overflow-x 도 auto 로 계산된다 — 넘치면
                   잘리는 게 아니라 이 상자에 «가로 스크롤바»가 생긴다. 그래서 재고 나서 바꿨다.
                   오프스크린 실측(32케이스 = 열폭 2종 × 배율 4종 × px/rem × 뱃지 2갈래):
                   도달 가능한 최악 폭 358px(ToolWindow:27 `Math.max(360,…)` − 테두리 2px →
                   NARROW_REM 53.75 미만이라 우측 열이 전폭)에서 145% · 긴 쪽 `실데이터 요약` 이
                   라벨 51.2 + gap 11.6 + 뱃지 98.2 = 161.0px, 줄 안쪽 323.2px → 여유 162.2px.
                   32케이스 전부 가로 넘침 0. */
                <span
                  className={`text-[0.625rem] px-1.5 py-0.5 rounded border ${
                    insight.source === 'ai'
                      ? 'border-alpha-500/40 text-alpha-400 bg-alpha-500/10'
                      : 'border-navy-600 text-slate-400 bg-navy-800'
                  }`}
                  title={insight.source === 'ai' ? 'LLM 자연어 분석' : '실데이터 규칙 요약'}
                >
                  {insight.source === 'ai' ? 'AI 분석' : '실데이터 요약'}
                </span>
              )}
            </div>
            <div className="px-3 pb-2.5">
              {selectedNo == null ? (
                <p className="text-xxs text-slate-500 py-2">테마를 선택하면 분석 사유가 표시됩니다</p>
              ) : insightLoading && !insight ? (
                <p className="text-xxs text-slate-500 py-2">AI 분석 불러오는 중…</p>
              ) : insightError ? (
                <div className="py-2">
                  <p className="text-xxs text-slate-500 leading-relaxed">
                    {insightFail?.head ?? '분석을 불러올 수 없습니다'}
                  </p>
                  <p className="text-xxs text-slate-600 leading-relaxed mt-1">
                    {insightFail?.detail ?? '(서버 연결 확인)'}
                  </p>
                </div>
              ) : !insight || !insight.summary ? (
                <p className="text-xxs text-slate-500 py-2 leading-relaxed">
                  분석할 실데이터가 없습니다
                </p>
              ) : (
                <>
                  {/* 요약 — 서버(`market.py`)가 한 줄 안에 `[사실] … [해석] …` 로 붙여
                      보내던 것을 블록으로 갈라 보여준다. 라벨이 없으면 예전처럼
                      문단 하나로 그대로 나온다(FactInterpText 안 fallback). */}
                  <FactInterpText text={insight.summary} textClassName="text-xxs text-slate-200" />
                  {/* 핵심 근거 불릿 — 한 줄 안에 사실절+판단절이 같이 오므로 항목 안에서 또 갈린다 */}
                  {insight.reasons.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {insight.reasons.map((r, i) => (
                        <li key={i} className="flex gap-1.5 leading-relaxed">
                          <span className="text-xxs text-alpha-400 shrink-0">•</span>
                          <FactInterpText
                            text={r}
                            className="min-w-0 flex-1"
                            textClassName="text-xxs text-slate-400"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>

          {/* ── 우하단: 소속 종목 목록 (종목명·코드) ──────────────────── */}
          {/* 종목 테이블 헤더 — 좁을 때는 칸이 없으므로(값마다 라벨이 붙는다) 구역 이름만 */}
          {narrow ? (
            <div className="px-3 py-1 border-b border-navy-800 text-xxs text-slate-500 shrink-0">
              소속 종목
            </div>
          ) : (
            <div className="grid grid-cols-[1fr_5.5rem_5.5rem_6rem] gap-1 px-3 py-1 border-b border-navy-800 text-xxs text-slate-500 shrink-0">
              <div>종목명 / 코드</div>
              <div className="text-right">현재가</div>
              <div className="text-right">등락률</div>
              <div className="text-right">거래량</div>
            </div>
          )}

          {/* 종목 목록 (스크롤) */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {selectedNo == null ? (
              <div className="min-h-full flex items-center justify-center text-xxs text-slate-500">
                좌측에서 테마를 선택하세요
              </div>
            ) : detailLoading && !detail ? (
              <div className="min-h-full flex items-center justify-center text-xxs text-slate-500">
                종목 불러오는 중…
              </div>
            ) : detailError ? (
              <div className="min-h-full flex flex-col items-center justify-center text-center px-3 gap-1">
                <span className="text-xxs text-slate-500 leading-relaxed">
                  {detailFail?.head ?? '테마 데이터를 불러올 수 없습니다'}
                </span>
                <span className="text-xxs text-slate-600 leading-relaxed">
                  {detailFail?.detail ?? '(서버 연결 확인)'}
                </span>
              </div>
            ) : !detail || detail.stocks.length === 0 ? (
              <div className="min-h-full flex items-center justify-center text-xxs text-slate-500">
                소속 종목이 없습니다
              </div>
            ) : (
              detail.stocks.map((s) => (
                <button
                  key={s.code}
                  onClick={() => handleStockClick(s.code, s.name, s.price, s.change_pct)}
                  className={`w-full text-xxs border-b border-navy-800/60 transition-colors ${
                    narrow
                      ? 'block text-left px-3 py-1.5'
                      : 'grid grid-cols-[1fr_5.5rem_5.5rem_6rem] gap-1 px-3 py-1 items-center'
                  } ${chartStock?.code === s.code ? 'bg-blue-600/20' : 'hover:bg-navy-800'}`}
                >
                  {narrow ? (
                    <>
                      <div className="flex items-baseline gap-1 min-w-0">
                        <span className="text-slate-200 truncate min-w-0" title={s.name}>{s.name}</span>
                        <span className="text-slate-600 mono shrink-0">{s.code}</span>
                      </div>
                      {/* 값은 하나도 빼지 않는다 — 칸을 없애고 라벨을 붙여 줄을 나눴다 */}
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span className="whitespace-nowrap">
                          <span className="text-slate-500">현재가 </span>
                          <span className="mono text-slate-200">{fmtNum(s.price)}</span>
                        </span>
                        <span className="whitespace-nowrap">
                          <span className="text-slate-500">등락률 </span>
                          <span className={`mono ${pctColor(s.change_pct)}`}>{fmtPct(s.change_pct)}</span>
                        </span>
                        <span className="whitespace-nowrap">
                          <span className="text-slate-500">거래량 </span>
                          <span className="mono text-slate-400">{fmtNum(s.volume)}</span>
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-1 text-left min-w-0">
                        <span className="text-slate-200 truncate min-w-0" title={s.name}>{s.name}</span>
                        <span className="text-slate-600 mono shrink-0">{s.code}</span>
                      </div>
                      <div className="text-right mono text-slate-200">{fmtNum(s.price)}</div>
                      <div className={`text-right mono ${pctColor(s.change_pct)}`}>{fmtPct(s.change_pct)}</div>
                      <div className="text-right mono text-slate-400">{fmtNum(s.volume)}</div>
                    </>
                  )}
                </button>
              ))
            )}
          </div>

          {/* ── 우하단: 선택 종목 실캔들 차트 (백엔드 FDR 일봉 — 외부 위젯 미사용) ── */}
          <div className="shrink-0 h-[34%] min-h-[160px] border-t border-navy-700 flex flex-col">
            <div className="flex items-center gap-1.5 px-3 pt-1.5 shrink-0">
              <span className="text-xxs font-bold text-alpha-400 shrink-0">차트</span>
              {chartStock ? (
                <>
                  <span className="text-xxs font-semibold text-slate-200 truncate min-w-0" title={chartStock.name}>{chartStock.name}</span>
                  {/* ★큰글씨 배율이 걸리게 rem 이다(조각 ㋿⁵⁴)★ 100% 에서 0픽셀 변화(9px = .5625rem).
                      이 줄은 이름이 잘렸을 때 「어느 종목의 차트인가」를 확정하는 유일한 글자다.
                      재고 나서 바꿨다 — 코드는 shrink-0 이라 안 줄고, 벌은 같은 줄의 truncate 종목명이
                      넘겨받는다. 오프스크린 실측 48케이스(패널폭 2종 × 배율 4종 × px/rem × 종목명 3종):
                      도달 가능한 최악 358px(ToolWindow:27 `Math.max(360,…)` − 테두리 2px → narrow 전폭)
                      · 145% · 네이버 테마 281행 실측 최장명 `블리츠웨이엔터테인먼트`(165.4px)에서도
                      이름 칸이 고유폭 그대로라 **잘림 48/48 중 0건**이다. 손해를 숨기지 않는다(§178) —
                      코드 칸이 145% 에서 32.4 → 47.0px 로 넓어져 이름이 쓸 수 있는 여유가 14.6px 준다
                      (그래도 최악에서 76px 남는다). 코드가 헤더 밖으로 나간 케이스도 0건. */}
                  <span className="text-[0.5625rem] text-slate-600 mono shrink-0">{chartStock.code}</span>
                </>
              ) : (
                <span className="text-xxs text-slate-500">종목을 선택하면 차트가 표시됩니다</span>
              )}
            </div>
            <div className="flex-1 min-h-0">
              {chartStock && <SymbolCandleChart asset="stock" code={chartStock.code} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
