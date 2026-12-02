/**
 * PaperEquityChart — 모의투자 총자산 추이 차트 (신규 컴포넌트)
 *
 * GET /api/paper-trading/performance 의 equity_curve 를 실시간 시간축 라인차트로
 * 그린다. 외부 차트 라이브러리·트레이딩뷰 위젯을 쓰지 않고 인라인 SVG 로 직접 렌더한다
 * (이 프로젝트는 위젯을 걷어내고 자체 렌더링으로 전환했다).
 *
 * ★§178 정직 원칙 — 이 차트가 반드시 지키는 것★
 *   · `ts` 는 조회 시점마다 기록되어 간격이 불규칙하다. x축은 인덱스 균등배치가
 *     아니라 **실제 경과시간 비례**로 그린다. 균등 간격으로 늘어놓으면 매끄러운
 *     가짜 곡선이 되어 거짓이다.
 *   · `partial === true` 인 점(일부 종목 평가 누락)이 낀 구간은 회색 점선으로
 *     구분한다. 온전한 값과 한 선으로 섞어 그리면 실제로 없는 낙폭/등락이 보인다.
 *   · 포인트가 2개 미만이면 그리지 않고 "데이터가 쌓이면 표시됩니다" 안내만 띄운다.
 *     점 하나로 추세선을 그리지 않는다.
 *   · API 실패 시 더미 곡선 대신 실패 사유를 그대로 보여준다.
 *   · `reliable === false` 면 승률 등 요약 수치를 단정하지 않고 경고를 함께 노출한다
 *     (perf.notice 그대로 표시).
 *
 * 배선 제안(이 세션에서는 실제 배선을 하지 않음 — TradingScreen/PaperTradingPanel 은
 * 다른 세션이 작업 중):
 *   <PaperEquityChart market={market} /> 를 PaperTradingPanel 의 "성과" 섹션 아래,
 *   또는 포트폴리오 탭에 별도 패널 카드로 추가하는 것을 제안한다. 이미 불러온
 *   PaperPerformance 가 있으면 재요청 없이 `performance` prop 으로 그대로 넘겨도 된다.
 */
import { useEffect, useRef, useState } from 'react'

import {
  fetchPaperPerformance,
  paperMoney,
  PAPER_MARKETS,
  type PaperEquityPoint,
  type PaperMarket,
  type PaperPerformance,
} from '../../api/backend'
import { apiErrorText, hasApiErrorReason, NETWORK_FAIL_TEXT } from '../../lib/apiErrorText'
import { equityAxisText } from '../../lib/equityAxisText'
import { equityUnloadedNote, mddNote } from '../../lib/equityCurveNotice'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'

type LoadState = 'loading' | 'ready' | 'error'

type Props = {
  /** 자산군 — 국내주식/코인 모의투자 계좌는 완전히 별개다. */
  market?: PaperMarket
  /** 상위가 이미 fetchPaperPerformance() 로 받아둔 값이 있으면 그대로 전달(재요청 생략).
   *  명시적으로 null 을 넘기면 "상위에서도 못 불러왔다"는 뜻으로 처리한다. */
  performance?: PaperPerformance | null
  title?: string
}

/*
  ★KRW 전용 포맷터를 쓰고 있었다★ 달러 계좌(해외주식·글로벌 현물/선물)의 총자산
  $6,998.45 가 "6,998원" 으로 나왔다 — 금액도 단위도 틀렸다. 백엔드 거부 사유에서
  같은 문제를 고쳤는데 이 그래프에 남아 있었다. 공용 paperMoney 를 쓴다.

  ★그때 요약 타일만 고치고 y축은 남겨 뒀다★ 축의 `compactWon()` 이 그대로 원화
  전용이라 달러 계좌에서 $10,500 을 `1만` 으로 찍고, 눈금 셋을 전부 같은 글자로
  뭉갰다(축은 「변동 없음」인데 선은 올라가 있다 — §178). 판정을 `lib/equityAxisText`
  로 빼고 **눈금 간격**까지 함께 넘긴다.
*/


function fmtTime(ts: string): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ts
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${mi}`
}

export default function PaperEquityChart({ market = 'kr_stock', performance, title = '모의투자 자산곡선' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  // SVG `<text>` 는 rem 이 안 통해 배율을 직접 읽는다(아래 축 계산에서 폭과 함께 쓴다).
  const fontScale = useAccessibilityStore((st) => st.fontScale)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [perf, setPerf] = useState<PaperPerformance | null>(performance ?? null)
  const [state, setState] = useState<LoadState>(performance !== undefined ? (performance ? 'ready' : 'error') : 'loading')
  // ★못 불러온 «까닭»★ `fetchPaperPerformance` 가 들고 온 한 문장을 그대로 담는다.
  // 모르는 회에는 `null` 이고, 그때만 원인을 고르지 않는 한 벌이 뜬다(§178).
  const [failReason, setFailReason] = useState<string | null>(null)

  // 상위가 performance 를 넘겨주면 그것만 쓰고 직접 요청하지 않는다.
  // 넘겨주지 않으면(undefined) 이 컴포넌트가 직접 불러온다 — 실패해도 더미로 채우지 않는다(§178).
  useEffect(() => {
    if (performance !== undefined) {
      setPerf(performance)
      setState(performance ? 'ready' : 'error')
      if (!performance) setFailReason('상위 화면에서 모의투자 성과를 불러오지 못했습니다.')
      return
    }
    let alive = true
    setState('loading')
    fetchPaperPerformance(market)
      .then((p) => {
        if (!alive) return
        setPerf(p)
        setState('ready')
      })
      .catch((e: unknown) => {
        if (!alive) return
        // 제목(`자산곡선을 불러오지 못했습니다.`)이 이미 무엇이 실패했는지 말한다 → 사유 줄엔 사유만.
        //
        // ★사유를 «아는 회» 에만 그 문장을 싣는다(§178)★ 종전에는 무슨 일이 있었는지
        // 모르는 회에도 「네트워크·로그인 상태를 확인해 주세요」라고 단정해서, 세션이
        // 만료된 날에도 고객이 멀쩡한 공유기를 껐다 켜야 했다. 아는 회는 갈래가 둘이라 둘 다 본다:
        //   · `hasApiErrorReason` — 서버가 본문에 실어 준 사유(상태코드만 온 회는 제외된다).
        //   · 서버에 닿지도 못한 회 — 위 함수는 `false` 로 두지만, 그 문장은 「끊겼거나
        //     내려가 있습니다」라 원인을 단정하지 않으므로 그대로 싣는다.
        const text = apiErrorText(e, '')
        setFailReason(hasApiErrorReason(e) || text === NETWORK_FAIL_TEXT ? text : null)
        setState('error')
      })
    return () => { alive = false }
  }, [market, performance])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (state === 'loading') {
    return (
      <div className="panel min-h-full flex items-center justify-center text-xs text-slate-500">
        자산곡선 불러오는 중…
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="panel min-h-full flex flex-col items-center justify-center gap-1 px-4 text-center">
        <div className="text-xs text-slate-400">자산곡선을 불러오지 못했습니다.</div>
        <div className="text-xxs text-slate-500">{equityUnloadedNote(failReason)}</div>
      </div>
    )
  }

  const rows: PaperEquityPoint[] = perf?.equity_curve ?? []

  // §178: 점 2개 미만이면 추세선을 그리지 않는다.
  if (rows.length < 2) {
    return (
      <div className="panel min-h-full flex flex-col items-center justify-center gap-1 px-4 text-center">
        <div className="text-xs text-slate-400">데이터가 쌓이면 표시됩니다.</div>
        <div className="text-xxs text-slate-500">모의투자 평가 기록이 2개 이상 쌓이면 자산곡선이 표시됩니다.</div>
      </div>
    )
  }

  const times = rows.map((r) => new Date(r.ts).getTime())
  const values = rows.map((r) => r.total_asset)
  const tMin = Math.min(...times)
  const tMax = Math.max(...times)
  const vMinRaw = Math.min(...values)
  const vMaxRaw = Math.max(...values)
  // 값 변동이 거의 없을 때 선이 눕는 것을 막는 최소 여백 — 낙폭/등락을 과장하지 않는다.
  const vPad = Math.max((vMaxRaw - vMinRaw) * 0.08, Math.max(Math.abs(vMaxRaw), 1) * 0.002)
  const vMin = vMinRaw - vPad
  const vMax = vMaxRaw + vPad
  const tSpan = tMax - tMin || 1
  const vSpan = vMax - vMin || 1

  const padR = 10, padT = 12, padB = 20
  const w = Math.max(size.width, 1)
  const h = Math.max(size.height, 1)

  /* ★큰글씨(115/130/145%)★ SVG `<text>` 는 Tailwind 의 rem 글자 클래스를 안 쓴다 —
     축 글자만 9px 로 남아, 큰글씨를 켠 고객에게 **금액을 읽는 유일한 줄**이 안 커졌다.

     ★그런데 글자만 키우면 안 된다★ 눈금은 `x={padL-6}` `textAnchor="end"` 라
     **왼쪽으로** 뻗는다(오른쪽으로 뻗는 일봉차트와 방향이 반대다). `padL` 이 54 상수인 채
     글자만 키우면 `x<0` 으로 넘어가 **앞자리부터** 잘린다 — `$6,998.45` 에서 `$6,9` 가
     사라지면 남는 건 `98.45` 다. 실측 15/36케이스·최악 13.9px(`_measure_eqaxis.cjs`).
     그래서 **글자와 축 폭을 함께** 키운다.

     상한 둘 — 실측으로 정했다(`_measure_eqaxis.cjs`, 108케이스):
      ⑴ 축이 넓어지는 대가는 곡선이 좁아지는 것이라, 곡선은 **100% 때 폭의 60%** 를
         지킨다. `w` 는 ResizeObserver 실측값이라 첫 프레임에 작게 들어온다 — 상한이
         없으면 그 순간 축이 곡선을 통째로 밀어낸다.
      ⑵ ★아래 시각 라벨 둘이 서로를 향해 뻗는다★ `x={padL}` 과 `x={w-padR}` 에서 각각.
         `padL` 이 커질수록·글자가 커질수록 둘이 만나 **시각이 겹쳐 못 읽는다**
         (상한 없이 키우면 220px 열 145% 에서 64px 겹쳤다). 그래서 그 한계를
         축 배율의 상한으로 쓴다. `MM/DD HH:mm` 한 줄 폭 ≈ `fontPx * 5.4`(9px 실측 48.5px).

     그 결과 **좁은 주문열(220px)에서는 9px 그대로**다 — 못 커지는 자리를 숨기지 않는다.
     기본 폭(420px)에서는 145% 가 온전히 걸린다(9 → 13.05px). */
  const AXIS_BASE_PX = 9
  const PAD_L_BASE = 54
  const TIME_LABEL_EM = 5.4 // `MM/DD HH:mm` 한 줄 폭 / fontPx
  const TIME_MIN_GAP = 8 // 시작·끝 시각 사이 최소 간격(px)
  const innerW0 = Math.max(w - PAD_L_BASE - padR, 1)
  const padLCap = Math.max(PAD_L_BASE, w - padR - Math.round(innerW0 * 0.6))
  const timeRoomK = (w - padR - TIME_MIN_GAP) / (PAD_L_BASE + 2 * TIME_LABEL_EM * AXIS_BASE_PX)
  const axisRawK = Math.max(1, Math.min(fontScale / 100, padLCap / PAD_L_BASE, timeRoomK))
  // 0.1px 증가는 '커졌다' 가 아니다 — 5% 미만이면 오늘 그대로 둔다.
  const axisK = axisRawK < 1.05 ? 1 : axisRawK
  const padL = Math.round(PAD_L_BASE * axisK)
  const axisPx = AXIS_BASE_PX * axisK

  const innerW = Math.max(w - padL - padR, 1)
  const innerH = Math.max(h - padT - padB, 1)

  // x축은 실제 경과시간 비례(ts 불규칙 간격을 그대로 반영), y축은 총자산 값.
  const xOf = (t: number) => padL + ((t - tMin) / tSpan) * innerW
  const yOf = (v: number) => padT + innerH - ((v - vMin) / vSpan) * innerH

  const first = rows[0]
  const last = rows[rows.length - 1]
  const trendUp = last.total_asset >= first.total_asset
  const trendStroke = trendUp ? 'stroke-profit' : 'stroke-loss'
  const trendFill = trendUp ? 'fill-profit' : 'fill-loss'
  const hasPartial = rows.some((r) => r.partial)

  const seed = perf?.seed_cash ?? first.total_asset
  const pnlAmount = last.total_asset - seed
  const pnlPct = seed > 0 ? (pnlAmount / seed) * 100 : 0
  const mdd = perf?.max_drawdown_pct ?? null
  const winRate = perf?.win_rate ?? null
  const reliable = perf?.reliable ?? true
  const notice = perf?.notice ?? ''
  // ★백엔드가 밝히라고 실어 준 한계를 이 패널만 안 밝히고 있었다(§178)★
  //   `mdd_sampled`/`notice_mdd` 는 옆 패널(`PaperTradingPanel:700`)과 폰
  //   (`paper-performance.tsx:126`)이 이미 쓰는데 이 패널만 확정치처럼 찍었다.
  //   기록 상한으로 잘린 사실도 백엔드가 이 문구 뒤에 합쳐 보낸다 — 화면이
  //   따로 조립하지 않는다(`scripts/check_unused_disclosures.py:53`).
  const mddLimit = mddNote(perf)

  return (
    <div className="panel h-full flex flex-col">
      <div className="panel-header shrink-0">
        <span>{title}</span>
        <span className="text-xxs text-slate-500">{`${PAPER_MARKETS[market].label} 모의투자`}</span>
      </div>

      {/* 요약 카드 */}
      <div className="grid grid-cols-3 gap-1 p-2 shrink-0">
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">총자산</div>
          <div className="text-xs font-mono font-bold text-slate-100">{paperMoney(last.total_asset, market)}</div>
        </div>
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">시드 대비</div>
          <div className={`text-xs font-mono font-bold ${pnlAmount >= 0 ? 'text-profit' : 'text-loss'}`}>
            {pnlAmount >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%
          </div>
        </div>
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">최대낙폭</div>
          {/* ★'우리가 본 최저점' 임을 숨기지 않는다(§178)★ 백엔드가 `mdd_sampled`·
              `notice_mdd` 로 밝혀 주는데 이 타일만 확정치처럼 찍고 있었다.
              값이 없을 때(`—`)도 서버가 준 사유를 그대로 붙인다. */}
          <div className="text-xs font-mono font-bold text-loss">
            {mdd !== null ? `${mdd.toFixed(2)}%` : '—'}
            {mddLimit && (
              <span className="ml-1 font-sans text-slate-600 cursor-help" title={mddLimit}>ⓘ</span>
            )}
          </div>
        </div>
      </div>

      {/* 승률 — 표본이 적으면(reliable=false) 단정하지 않고 경고를 같이 보여준다 */}
      {winRate !== null && (
        <div className="flex items-center justify-between px-3 pb-1 text-xxs shrink-0">
          <span className="text-slate-500">승률</span>
          <span className="font-mono text-slate-200">{winRate.toFixed(1)}%</span>
        </div>
      )}
      {/* ★한계는 숫자 바로 아래에서 말한다★ 툴팁만으로는 마우스를 올린 사람만
          안다. '실전보다 좋아 보이는 방향' 의 한계라, 고객이 이 화면으로 실전
          전환을 판단하기 전에 반드시 보여야 한다. */}
      {mddLimit && (
        <p className="text-xxs text-slate-500 leading-snug px-3 pb-1 shrink-0">
          · 최대낙폭 — {mddLimit}
        </p>
      )}
      {!reliable && notice && (
        <p role="status" className="text-xxs text-amber-400 px-3 pb-1 shrink-0 border-t border-navy-600 pt-1.5">
          ⚠ {notice}
        </p>
      )}

      {/* 범례 */}
      <div className="flex items-center gap-4 px-3 pb-1.5 shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5">
          <svg width={16} height={6} className="shrink-0">
            <line x1={0} y1={3} x2={16} y2={3} className={trendStroke} strokeWidth={2} />
          </svg>
          <span className="text-xxs text-slate-500">총자산 (실제 시각 기준)</span>
        </div>
        {hasPartial && (
          <div className="flex items-center gap-1.5">
            <svg width={16} height={6} className="shrink-0">
              <line x1={0} y1={3} x2={16} y2={3} className="stroke-slate-500" strokeWidth={2} strokeDasharray="3 2" />
            </svg>
            <span className="text-xxs text-slate-500">일부 종목 평가 제외 구간</span>
          </div>
        )}
      </div>

      {/* 차트 본체 — 인라인 SVG, 시간축 비례 */}
      <div ref={containerRef} className="flex-1 min-h-0 px-1 pb-2">
        {w > 1 && h > 1 && (
          <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
            {/* y축 그리드 라인 3개: 최소/중간/최대 */}
            {[vMin, (vMin + vMax) / 2, vMax].map((v, i) => (
              <g key={i}>
                <line x1={padL} y1={yOf(v)} x2={w - padR} y2={yOf(v)} className="stroke-navy-700" strokeWidth={1} />
                {/* 글자가 커지면 baseline 보정(9px 기준의 +3)도 같이 커져야 눈금이 선에 붙는다. */}
                <text
                  x={padL - 6} y={yOf(v) + axisPx / 3} textAnchor="end"
                  className="fill-slate-500" style={{ fontSize: axisPx }}
                >
                  {equityAxisText(v, vSpan / 2, PAPER_MARKETS[market].currency)}
                </text>
              </g>
            ))}

            {/* x축 시간 라벨 — 시작/끝(실제 조회 시각) */}
            {/* padB(20) 는 그대로 둔다 — 145% 에서도 라벨 윗선이 최저 그리드선보다 아래다
                (실측 vGap 36/36 음수). 구조를 안 건드리는 쪽이 회귀가 없다. */}
            <text x={padL} y={h - 4} textAnchor="start" className="fill-slate-500" style={{ fontSize: axisPx }}>
              {fmtTime(first.ts)}
            </text>
            <text x={w - padR} y={h - 4} textAnchor="end" className="fill-slate-500" style={{ fontSize: axisPx }}>
              {fmtTime(last.ts)}
            </text>

            {/* 선분 — 각 점 사이 실제 경과시간 비례. partial 구간은 회색 점선으로 분리 표기 */}
            {rows.slice(1).map((r, i) => {
              const prev = rows[i]
              const isPartial = prev.partial || r.partial
              return (
                <line
                  key={`seg-${r.ts}-${i}`}
                  x1={xOf(times[i])}
                  y1={yOf(values[i])}
                  x2={xOf(times[i + 1])}
                  y2={yOf(values[i + 1])}
                  className={isPartial ? 'stroke-slate-500' : trendStroke}
                  strokeWidth={isPartial ? 1.5 : 2}
                  strokeDasharray={isPartial ? '4 3' : undefined}
                  strokeLinecap="round"
                />
              )
            })}

            {/* 포인트 — partial 인 점은 회색으로 구분 */}
            {rows.map((r, i) => (
              <circle
                key={`pt-${r.ts}-${i}`}
                cx={xOf(times[i])}
                cy={yOf(values[i])}
                r={r.partial ? 2 : 2.2}
                className={r.partial ? 'fill-slate-500' : trendFill}
              >
                <title>
                  {fmtTime(r.ts)} · {paperMoney(r.total_asset, market)}{r.partial ? ' (일부 종목 평가 제외)' : ''}
                </title>
              </circle>
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}
