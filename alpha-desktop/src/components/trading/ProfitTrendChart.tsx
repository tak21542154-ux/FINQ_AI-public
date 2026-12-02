/**
 * ProfitTrendChart — 수익추이 차트 (lightweight-charts 기반)
 *
 * 포트폴리오 탭 > 수익추이에서 렌더링.
 * 일별 **실현손익**(GET /api/account/profit)을 영역 차트로 시각화한다.
 *
 * ★§178 정직 원칙★
 *   과거 이 컴포넌트는 `generateMockProfitData()` 로
 *     const daily = (Math.random() - 0.38) * 300_000
 *   처럼 **난수 손익**을 만들어 고객 본인의 실적인 것처럼 그렸다. 오프셋이
 *   -0.38 이라 기댓값이 하루 +36,000원으로 **양수 편향** — 즉 누가 봐도
 *   "수익이 나고 있는" 우상향 곡선이 항상 그려졌다. 앱을 새로 켤 때마다
 *   숫자가 바뀌었고, 실제 매매 여부와 아무 관계가 없었다.
 *   이제 백엔드 실현손익 집계만 쓰고, 데이터가 없으면 **빈 상태 + 사유**를 보인다.
 *   (백엔드는 예약매매 청산 realized_pnl 만 집계하며, 없으면 정직한 0을 준다.)
 *
 * ★2026-08-28 — 요약 카드 두 개가 둘 다 참이 아니었다★
 *   백엔드(`profit_aggregator.compute_user_daily_profit`)는 `cumulative` 를 **창의
 *   시작에서 0 으로 놓고** 누적한다(`cumulative = 0.0` 뒤에 창의 날만 더한다).
 *   즉 `cumulative` 는 전 기간 누적이 아니라 **받은 창 안의 누계**다. 그래서:
 *    · '누적 실현손익' = `cumulative[마지막]` → 실제로는 **창의 합계**다. 1년을
 *      매매한 고객에게 최근 한 달치를 '누적' 이라고 말하고 있었다(§178).
 *    · '기간 수익' = `cumulative[마지막] − cumulative[0]` → `cumulative[0]` 은
 *      **창 첫날의 손익**이므로 이 뺄셈은 **창에서 가장 오래된 날의 실현손익을
 *      통째로 뺀다.** 그 날 청산이 있었으면 그만큼 틀린 값이 나갔다.
 *      (첫날 손익이 0 인 흔한 날에는 두 카드가 **같은 숫자**로 나란히 떴다.)
 *   → 이 응답이 정직하게 낼 수 있는 합계는 **하나**뿐이다 — 받은 창의 실현손익 합.
 *     그것을 수익현황 탭과 **같은 헬퍼**(`realizedProfitSummary`)로 내고, 그 아래에
 *     **어느 날부터 어느 날까지인지**(`windowNote`)를 적는다. 범례·빈 상태가
 *     하드코딩하던 '최근 30일' 도 뺐다 — 창 길이는 응답이 정하지 우리가 아니다.
 *   요청 길이도 수익현황 탭과 맞췄다(`daysToCoverMonth`) — 같은 탭 안에서 한쪽은
 *   이번달까지 덮고 한쪽은 30일이면 두 화면의 합계가 갈린다.
 *
 * ★2026-08-28(2) — '전 기간 누적 실현손익' 을 되살렸다★
 *   위에서 '누적' 이라는 **이름을 뺐지 값을 만들지는 않았다** — 창 밖의 과거가
 *   `GET /api/account/profit` 응답 어느 필드에도 없었기 때문이다(§178: 없는 것을
 *   지어내지 않는다). 백엔드에 `GET /api/account/profit/lifetime` 이 생겨 창을 두지
 *   않은 합계를 주므로, 그 값을 **별도 카드**로 낸다.
 *   ★두 카드는 다른 질문에 답한다★ 위는 '이 창에서 얼마', 아래는 '지금까지 얼마'.
 *   그래서 아래 카드는 구간 대신 **집계 범위**(예약매매 청산분만)를 밝힌다 —
 *   수동 매매분이 빠진 값을 '전 기간 누적' 이라고만 부르면 이번에 걷어낸 것과 같은
 *   오표기가 된다. ★구버전 백엔드는 이 경로가 없어 404 다★ 그때는 카드가 아예
 *   안 그려진다(`lifetimeCardView` 의 `absent`).
 *
 *   ※'미실현 손익' 계열은 제거했다 — 산출 근거가 없어 난수로 만들던 값이다.
 *     보유 평가손익 API 가 붙으면 그때 되살린다.
 *
 * ★환산 공개(2026-08-27)★
 *   미국주식·선물 실현손익은 달러로 쌓이므로 백엔드가 원화로 환산해 내려준다.
 *   환산이 실제로 일어난 날에만 `fx_usd_krw` 가 채워지며, 그럴 때만 적용 환율을
 *   화면에 밝힌다 — 고객이 원화 숫자를 검산할 수 있어야 하고, 반대로 환산이
 *   없었던 고객에게 환율 문구를 보이는 것도 거짓이기 때문이다.
 */

import { useEffect, useRef, useState } from 'react'
import { createChart, ColorType, type IChartApi } from 'lightweight-charts'
import {
  CHART_BG, CHART_GRID, CHART_BORDER, CHART_TEXT, CHART_BASELINE,
  CHART_UP, CHART_DOWN, CHART_UP_FILL, CHART_DOWN_FILL,
} from '../../lib/chartTheme'
import {
  fetchProfitHistory, fetchLifetimeRealized,
  type ProfitRecord, type LifetimeRealized,
} from '../../api/backend'
import {
  realizedProfitSummary, kstDateKey, daysToCoverMonth, realizedAmountText,
  trendPaperLegend, trendUnconfirmedLegend, windowHasExits, realizedUnloadedNote,
} from '../../lib/realizedProfitSummary'
import { lifetimeCardView } from '../../lib/lifetimeRealizedCard'
import { profitFetchedAtNote } from '../../lib/profitFetchedAt'
import { tabProfitText } from '../../lib/tabProfitText'

type LoadState = 'loading' | 'ready' | 'error'

export default function ProfitTrendChart() {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const [rows, setRows] = useState<ProfitRecord[]>([])
  const [state, setState] = useState<LoadState>('loading')
  // ★못 불러온 «까닭»★ `fetchProfitHistory` 가 들고 온 한 문장을 그대로 담는다.
  // 모르는 회에는 `null` 이고, 그때만 원인을 고르지 않는 한 벌이 뜬다(§178).
  const [failReason, setFailReason] = useState<string | null>(null)

  // 전 기간 누적 실현손익 — 못 받으면 `null` 이라 카드가 안 그려진다(0 으로 말하지 않는다).
  const [lifetime, setLifetime] = useState<LifetimeRealized | null>(null)
  // ★못 물어본 회를 「없다」로 말하지 않으려고 사유까지 쥔다(조각 `ᵈʳᵛ-h⁴ᵐ¹ˡᶠ`)★
  // 종전에는 실패해도 `null` 뿐이라 「청산이 한 건도 없다」와 그림이 같았다.
  const [lifetimeErr, setLifetimeErr] = useState<unknown>(null)

  // ★언제 받은 값인지★ 이 탭은 마운트 때 한 번만 받는다. 매매화면 안의 탭이라
  // 고객이 켜 놓고 매매하는 동안 예약매매가 청산되면 화면의 합계는 이미 낡았다.
  // `fetch 가 성공한 시각` 만 찍는다 — 실패한 새로고침은 시각을 갱신하지 않는다.
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [reloadTick, setReloadTick] = useState(0)
  const [reloading, setReloading] = useState(false)
  const [reloadFailed, setReloadFailed] = useState(false)
  // 한 번이라도 받았으면 새로고침 실패로 화면을 비우지 않는다 — 낡은 값이라도
  // 기준 시각을 달고 보여 주는 편이 빈 화면보다 정직하다.
  const loadedOnceRef = useRef(false)

  // 실데이터 로드 — 실패 시 난수로 대체하지 않고 사유를 표시한다(§178).
  useEffect(() => {
    let alive = true
    // 전 기간 합계는 창과 무관한 별도 질의다 — 실패해도 차트를 막지 않는다.
    setLifetimeErr(null)
    fetchLifetimeRealized((e) => { if (alive) setLifetimeErr(e) })
      .then((r) => { if (alive) setLifetime(r) })
    fetchProfitHistory(daysToCoverMonth(kstDateKey(new Date()))).then(({ rows: data, reason }) => {
      if (!alive) return
      if (data) {
        setRows(data)
        setState('ready')
        setFetchedAt(Date.now())
        setNowMs(Date.now())
        setReloadFailed(false)
        setFailReason(null)
        loadedOnceRef.current = true
      } else if (loadedOnceRef.current) {
        // 새로고침만 실패했다 — 이미 받아 둔 값과 그 기준 시각은 그대로 둔다.
        setReloadFailed(true)
      } else {
        setFailReason(reason)
        setState('error')
      }
      setReloading(false)
    })
    return () => { alive = false }
  }, [reloadTick])

  // '몇 분 전' 이 멈춰 있으면 그 문구 자체가 낡은 값이 된다 — 1분에 한 번 다시 센다.
  // 네트워크는 치지 않는다(저사양 기기 부담 0 — setState 한 번뿐).
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!containerRef.current || state !== 'ready' || rows.length === 0) return

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: CHART_BG },
        textColor: CHART_TEXT,
      },
      grid: {
        vertLines: { color: CHART_GRID },
        horzLines: { color: CHART_GRID },
      },
      rightPriceScale: {
        borderColor: CHART_BORDER,
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: CHART_BORDER,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: 1 },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    })
    chartRef.current = chart

    const isPositive = (rows[rows.length - 1]?.cumulative ?? 0) >= 0

    const areaSeries = chart.addAreaSeries({
      lineColor: isPositive ? CHART_UP : CHART_DOWN,
      topColor: isPositive ? CHART_UP_FILL : CHART_DOWN_FILL,
      bottomColor: 'transparent',
      lineWidth: 2,
      priceFormat: {
        type: 'custom',
        // ★§178 — 축약이 손익을 부풀리면 안 된다★ 옛 포맷터는 `Math.round(abs / 1000)`
        //   이라 12,900원을 `+13K`(100원 부풀림), 900원을 `+1K` 로 찍었고, 1,000원
        //   미만 수익은 `+0K` 라 **번 돈이 화면에서 사라졌다.** 이 차트는 canvas 라
        //   hover 로 원값을 볼 자리조차 없어 이 문자열이 고객이 읽는 전부다.
        //   ★새 규칙을 만들지 않았다★ 탭줄 '오늘 수익' 이 같은 병을 고치며 낸
        //   `tabProfitText`(0 쪽으로 절사 · 1,000 미만은 원값 그대로)를 그대로 쓴다 —
        //   같은 손익이 탭줄과 차트에서 다르게 읽히면 그 자체가 §178 위반이다.
        formatter: (val: number) => tabProfitText(val),
      },
    })
    areaSeries.setData(
      rows.map((d) => ({
        time: d.date as unknown as Parameters<typeof areaSeries.setData>[0][0]['time'],
        value: d.cumulative,
      })),
    )

    areaSeries.createPriceLine({
      price: 0,
      color: CHART_BASELINE,
      lineWidth: 1,
      lineStyle: 0,
      axisLabelVisible: true,
      title: '기준',
    })

    chart.timeScale().fitContent()

    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        })
      }
    })
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      chart.remove()
      chartRef.current = null
    }
  }, [state, rows])

  const reload = () => {
    if (reloading) return
    setReloading(true)
    setReloadTick((t) => t + 1)
  }

  if (state === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-full text-xs text-slate-500">
        수익 내역 불러오는 중…
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-full gap-1 px-4 text-center">
        {/* ★원인을 «고르지» 않는다(2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ²′)★ 예전에는 무슨 일이
            있었는지 모르는 채 「네트워크·로그인 상태를 확인해 주세요」라고 단정했다 —
            세션이 만료된 날에도 고객은 공유기를 껐다 켰다. 이제 아는 회에는 그 사유가
            그대로 실리고, 모르는 회에만 「잠시 후 다시 시도해 주세요.」가 뜬다. */}
        <div className="text-xs text-slate-400">{realizedUnloadedNote(failReason)}</div>
        <div className="text-xxs text-slate-500">추정치로 대체하지 않습니다.</div>
      </div>
    )
  }

  // ★금액이 아니라 «건수» 로 가른다★ 본전 청산(0원)·`realized_pnl` 이 아직 NULL 인
  // 행은 금액 0 으로 접히지만 청산은 일어났다 — 금액만 보면 아래 갈래가 「이 집계
  // 구간에는 청산이 없습니다」라고 거짓을 적는다. 건수를 한 날도 모르는(구버전
  // 백엔드) 창에서는 이 함수가 종전 금액 판정으로 돌아간다(§178).
  const hasRealized = windowHasExits(rows)
  // ★수익현황 탭과 **같은 한 벌**로 낸다★ 같은 응답을 두 화면이 각자 더하면 갈린다.
  // `window` = 받은 창의 실현손익 합, `windowNote` = 그 창이 덮는 구간 한 줄.
  const realized = realizedProfitSummary(rows, kstDateKey(new Date()))
  const isUp = realized.window >= 0
  const life = lifetimeCardView(lifetime, lifetimeErr)
  // 곡선이 연습분을 품고 있는지 — 못 가른 창이면 빈 문자열이라 줄이 안 선다(§178).
  const paperLegend = trendPaperLegend(rows)
  // 곡선이 ⟪아직 체결 확인이 안 된 청산⟫ 을 품고 있는지 — 모르는 창이면 빈 문자열이라
  // 줄이 안 선다(§178). 판정을 여기서 하지 않는다(`trendUnconfirmedLegend` 한 벌).
  const unconfirmedLegend = trendUnconfirmedLegend(rows)

  // ★기준 시각 줄★ 못 받았으면(`null`) 줄 자체가 없다 — 없는 시각을 지어내지 않는다.
  const fetchedNote = profitFetchedAtNote(fetchedAt, nowMs)
  const fetchedBar = fetchedNote && (
    <div className="shrink-0 flex items-center flex-wrap gap-x-2 gap-y-0.5 px-3 pt-2 text-xxs">
      <span className={fetchedNote.stale ? 'text-warn' : 'text-slate-500'}>
        {fetchedNote.text}
      </span>
      {fetchedNote.stale && (
        <span className="text-slate-500">그 뒤의 청산은 아직 반영되지 않았습니다.</span>
      )}
      <button
        type="button"
        onClick={reload}
        disabled={reloading}
        className="ml-auto px-2 py-0.5 rounded border border-navy-600 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700 disabled:opacity-50"
      >
        {reloading ? '받는 중…' : '새로고침'}
      </button>
      {reloadFailed && (
        <span className="w-full text-warn">
          새로고침에 실패했습니다 — 위 기준 시각의 값을 그대로 두고 있습니다.
        </span>
      )}
    </div>
  )

  if (!hasRealized) {
    // ★여기가 이 회차의 핵심 갈래다★ 창 안에 청산이 없어도 **과거에는 있을 수 있다.**
    // 1년 전에 청산하고 최근 한 달을 쉰 고객에게 "아직 실현손익이 없습니다" 는
    // 거짓이다 — 전 기간 합계를 받았으면 그것을 여기서 낸다.
    return (
      <div className="flex flex-col h-full">
        {fetchedBar}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-1 px-4 text-center">
        {life.state === 'ready' ? (
          <>
            <div className="text-xxs text-slate-500">전 기간 누적 실현손익</div>
            <div className={`text-sm font-mono font-bold ${life.amount >= 0 ? 'text-profit' : 'text-loss'}`}>
              {realizedAmountText(life.amount)}
            </div>
            <div className="text-xxs text-slate-400">이 집계 구간에는 청산이 없습니다.</div>
            <div className="text-xxs text-slate-500 leading-relaxed">{life.note}</div>
          </>
        ) : life.state === 'failed' ? (
          /* ★여기서 「없습니다」라고 말하면 거짓이다(§178)★ 창 안에 청산이 없는 것은
             쟀지만, 창 **밖**에 있는지는 물어보다 실패해서 **모른다.** 1년 전에
             청산하고 최근 한 달을 쉰 고객에게 종전 문장은 그대로 거짓이었다. */
          <>
            <div className="text-xs text-warn leading-relaxed">{life.note}</div>
            <div className="text-xxs text-slate-500">
              이 집계 구간에는 청산이 없습니다 — 그 앞의 청산이 있는지는 알 수 없습니다.
            </div>
            {life.retry && (
              <button
                type="button"
                onClick={reload}
                disabled={reloading}
                className="mt-1 px-2 py-0.5 rounded border border-navy-600 bg-navy-800 text-xxs text-slate-300 hover:text-slate-100 hover:bg-navy-700 disabled:opacity-50"
              >
                {reloading ? '받는 중…' : '다시 시도'}
              </button>
            )}
          </>
        ) : (
          <>
            <div className="text-xs text-slate-400">아직 실현손익이 없습니다.</div>
            <div className="text-xxs text-slate-500">
              매매가 청산되면 실현손익 추이가 표시됩니다.
            </div>
          </>
        )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {fetchedBar}
      {/* 요약 카드 — 이 응답이 정직하게 낼 수 있는 합계는 **하나**다(머리말 참고). */}
      <div className="p-2 shrink-0">
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">집계 구간 실현손익</div>
          <div className={`text-xs font-mono font-bold ${isUp ? 'text-profit' : 'text-loss'}`}>
            {realizedAmountText(realized.window)}
          </div>
          {/* 어느 날부터 어느 날까지인지 — 모르면 빈 문자열이라 줄이 안 그려진다(§178). */}
          {realized.windowNote && (
            <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{realized.windowNote}</div>
          )}
          {/* ── 이 합계에 섞인 «연습으로 낸 돈» ──────────────────
              ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 옆 [수익현황] 탭의
              「최근 N일 실현손익」 칸은 **같은 응답·같은 창**을 같은 헬퍼로 더하면서
              이미 연습분을 밝히는데(`realized.windowPaperNote`), 이 카드만 안 밝혀서
              한 화면의 두 탭이 같은 숫자를 놓고 한쪽은 갈라 말하고 한쪽은 섞어
              말했다(§178). 연습분이 없거나 백엔드가 한 날이라도 못 갈랐으면 빈
              문자열이라 줄 자체가 안 그려진다 — 실계좌만 굴린 고객의 화면은 예전과
              한 글자도 같다. 판정을 여기서 다시 하지 않는다(같은 한 벌). */}
          {realized.windowPaperNote && (
            <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">
              {realized.windowPaperNote}
            </div>
          )}
          {/* ── 이 합계가 ⟪확정된 수인가⟫ ──────────────────────────
              ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 옆 [수익현황] 탭의
              「최근 N일 실현손익」 칸은 **같은 응답·같은 창**을 같은 헬퍼로 더하면서
              2026-10-08 부터 ⚠ 를 세우는데(`realized.windowUnconfirmedNote`), 이
              카드만 0글자였다 — 바로 아래 ★곡선의 범례★ 조차
              (`trendUnconfirmedLegend`) 같은 사실을 적는데, 그 선의 끝점과 같은 수를
              적는 이 칸만 입을 다물어 ★한 탭 안에서 앞뒤가 달랐다★(§178).
              실전 엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고
              `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 적으므로, 진짜 체결가가 확인되면
              이 합계가 **말없이 바뀐다**.
              ★글자는 서버가 지은 그 줄이다★ 문구·판정은 수익현황 탭·폰
              (`realizedScope.windowUnconfirmedNote`)과 같은 한 벌이고 판정을 여기서
              다시 하지 않는다 — 다시 하면 같은 창을 놓고 두 탭이 다른 말을 한다.
              ★색은 숫자 칸의 ⚠ 줄과 같은 `text-warn` 이다★ 연습분 줄(사실 고지)과
              달리 이것은 ⟪그 수가 바뀔 수 있다⟫ 는 경고다.
              ★확정뿐이면 줄 자체가 없다★ 0건·구버전 백엔드(칸이 없다)는 빈
              문자열이라 대다수 고객의 화면은 예전과 한 글자도 같다. */}
          {realized.windowUnconfirmedNote && (
            <div className="text-xxs text-warn mt-0.5 leading-relaxed">
              {realized.windowUnconfirmedNote}
            </div>
          )}
        </div>

        {/* 전 기간 누적 — 창과 다른 질문에 답한다. 못 받았으면 줄 자체가 없다. */}
        {life.state !== 'absent' && (
          <div className="bg-navy-800 rounded-lg p-2 text-center mt-1">
            <div className="text-xxs text-slate-500 mb-0.5">전 기간 누적 실현손익</div>
            {life.state === 'ready' ? (
              <div className={`text-xs font-mono font-bold ${life.amount >= 0 ? 'text-profit' : 'text-loss'}`}>
                {realizedAmountText(life.amount)}
              </div>
            ) : (
              /* 청산이 없으면 숫자를 안 그린다 — '0원을 벌었다' 로 읽히지 않게. */
              <div className="text-xxs text-slate-400">-</div>
            )}
            <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{life.note}</div>
          </div>
        )}
      </div>

      {/* 범례 */}
      <div className="flex items-center flex-wrap gap-x-4 gap-y-0.5 px-3 pb-1 shrink-0">
        <div className="flex items-center gap-1">
          <span className="w-4 h-0.5 bg-profit inline-block rounded" />
          <span className="text-xxs text-slate-500">실현손익 (원)</span>
        </div>
        {/* ── 곡선이 품은 «연습으로 낸 돈» ────────────────────────────────
            ★그리는 값은 한 점도 안 바뀐다 — 말만 붙인다★ 이 곡선은 백엔드
            `cumulative`(= 연습분을 빼지 않은 `profit` 의 창 안 누계)를 그대로
            그린다. 바로 위 카드는 「이 합계에 연습 N건이 섞여 있다」 고 밝히는데
            곡선만 같은 연습분을 그려 넣고 한 글자도 말하지 않았다(§178).
            연습 청산이 확실히 섞인 창에서만 서고, 아니면 빈 문자열이라 줄 자체가
            없다 — 실계좌만 굴린 고객의 화면은 예전과 한 글자도 같다.
            판정을 여기서 하지 않는다(`trendPaperLegend` 한 벌). */}
        {paperLegend && (
          <span className="text-xxs text-slate-500">{paperLegend}</span>
        )}
        {/* ── 곡선이 품은 ⟪확정 전 청산⟫ ─────────────────────────────────
            ★그리는 값은 한 점도 안 바뀐다 — 말만 붙인다★ 이 곡선은 백엔드
            `cumulative`(= 확정 전 손익을 빼지 않은 `profit` 의 창 안 누계)를
            그대로 그린다. 바로 위 [수익현황] 탭의 세 칸은 「이 수에 확인 중인
            N건이 섞여 있다」 고 밝히는데 곡선만 같은 N건을 그려 넣고 한 글자도
            말하지 않았다(§178). 확정뿐인 창·구버전 백엔드는 빈 문자열이라 줄
            자체가 없다 — 그 고객의 화면은 예전과 한 글자도 같다.
            ★색은 숫자 칸의 ⚠ 줄과 같은 `text-warn` 이다★ 연습분 줄(사실 고지)과
            달리 이것은 ⟪그 수가 바뀔 수 있다⟫ 는 경고다. */}
        {unconfirmedLegend && (
          <span className="text-xxs text-warn">{unconfirmedLegend}</span>
        )}
      </div>

      {/* 환산 고지 — 실제로 환산이 일어난 날이 있을 때만 (§178: 없는 환산은 밝히지 않는다).
          ★판정도 문구도 수익현황 탭과 같은 한 벌이다★ 종전에는 이 줄이 이 파일 안에만
          있어서, 같은 값을 내는 「수익현황」 탭은 환산 사실도 환율도 말하지 못했다. */}
      {realized.fxNote && (
        <div className="px-3 pb-1 shrink-0 text-xxs text-slate-500">{realized.fxNote}</div>
      )}

      {/* 차트 */}
      <div ref={containerRef} className="flex-1 min-h-0" />
    </div>
  )
}
