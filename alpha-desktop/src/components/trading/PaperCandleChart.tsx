/**
 * PaperCandleChart — 모의투자 종목의 일봉 차트.
 *
 * ★왜 있나★ 모의투자 화면에서 종목을 골라도 **현재가와 호가뿐이라 흐름을 볼 수
 *   없었다.** 지금 값이 어디쯤인지, 어디서 밀렸는지를 못 보면 연습이 아니라
 *   찍기가 된다. `fetchPaperChart` 는 예전부터 정의만 되어 있고 호출부가 하나도
 *   없었다 — 이 컴포넌트가 그 첫 호출부다.
 *
 * ★§178 — 이 차트가 지키는 선★
 *   · 백엔드가 `available=false` 를 주면 **그 사유를 그대로** 띄운다. 코인·글로벌
 *     현물/선물은 일봉 소스가 없어서 못 그리는 것이지 "데이터를 못 받은" 것이
 *     아니다. 두 경우를 같은 빈 화면으로 뭉개지 않는다.
 *   · 봉이 2개 미만이면 그리지 않는다. 점 하나로 추세를 만들지 않는다.
 *   · 값을 반올림해 뭉개지 않는다. 자산군 통화에 맞춰 표기한다(달러 계좌에
 *     '원' 을 붙이면 거짓 표기).
 *
 * ★저사양 PC 대응★ 기본은 접혀 있고, **펼칠 때만** 조회한다. 일봉 조회는
 *   FinanceDataReader 왕복이라 가볍지 않다 — 안 보는 사람에게 부담을 주지 않는다.
 */
import { useEffect, useRef, useState } from 'react'

import {
  fetchPaperChart,
  paperMoney,
  PAPER_MARKETS,
  type PaperChart,
  type PaperMarket,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'

type Props = {
  /** 종목코드·티커·심볼. 비어 있으면 아무것도 조회하지 않는다. */
  code: string
  market: PaperMarket
  /**
   * 이 종목을 보유 중이면 내 평단(선물은 진입가). 보유가 없으면 `null`.
   * 있으면 캔들 위에 가로선으로 얹는다 — 숫자 두 개를 머리로 맞춰 보지 않아도
   * '지금 값이 내 자리보다 위인지 아래인지' 가 그림에서 바로 보이게.
   */
  avgPrice?: number | null
}

/** 조회 구간(달력일). 백엔드는 30~1000 만 받는다. 거래일 기준으로는 이보다 짧다. */
const RANGES: { days: number; label: string }[] = [
  { days: 90, label: '3개월' },
  { days: 180, label: '6개월' },
  { days: 365, label: '1년' },
]

export default function PaperCandleChart({ code, market, avgPrice }: Props) {
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState(180)
  const [chart, setChart] = useState<PaperChart | null>(null)
  const [loading, setLoading] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  // SVG `<text>` 는 Tailwind 의 rem 글자 클래스를 안 쓴다(축 폭 `padR` 이 px 계산이라
  // 글자만 커지면 눈금이 오른쪽 끝에서 잘린다 — 실측 34/72케이스, 최악 26px).
  // 그래서 배율을 직접 읽어 **글자와 축 폭을 함께** 키운다.
  const fontScale = useAccessibilityStore((s) => s.fontScale)

  // 종목이나 자산군이 바뀌면 이전 종목의 봉을 잠시라도 남겨두지 않는다.
  useEffect(() => { setChart(null); setErrMsg('') }, [code, market])

  // 펼쳤을 때만 조회한다. 종목·자산군·구간이 바뀌면 다시 가져온다.
  useEffect(() => {
    if (!open || !code) return
    let alive = true
    setLoading(true)
    setErrMsg('')
    fetchPaperChart(code, days, market)
      .then((c) => { if (alive) { setChart(c); setLoading(false) } })
      .catch((e: unknown) => {
        if (!alive) return
        setChart(null)
        setErrMsg(apiErrorText(e, '차트를 불러오지 못했습니다.'))
        setLoading(false)
      })
    return () => { alive = false }
  }, [open, code, market, days])

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [open, chart])

  const closes = chart?.closes ?? []
  const opens = chart?.opens ?? []
  const highs = chart?.highs ?? []
  const lows = chart?.lows ?? []
  const volumes = chart?.volumes ?? []
  // 날짜는 **없을 수 있다**(예전 서버). 없으면 축 라벨과 '마지막 봉' 줄을 통째로
  // 감춘다 — 인덱스를 날짜인 척 붙이지 않는다(§178).
  const dates = chart?.dates ?? []
  const n = Math.min(closes.length, opens.length, highs.length, lows.length)

  // ── 내 평단 선 ─────────────────────────────────────────────────────────────
  // 캔들의 고·저가 안에 있을 때만 그린다. 밖에 있는 값을 위/아래 끝에 붙여
  // 그리면 **거기에 평단이 있는 것처럼 보인다** — 그건 거짓 표기다(§178).
  // 밖이면 선을 빼고 아래 줄에서 '구간 밖' 이라고 말한다.
  const avg = typeof avgPrice === 'number' && isFinite(avgPrice) && avgPrice > 0 ? avgPrice : null
  const chartHi = n >= 2 ? Math.max(...highs.slice(0, n)) : 0
  const chartLo = n >= 2 ? Math.min(...lows.slice(0, n)) : 0
  const avgInView = avg !== null && n >= 2 && avg >= chartLo && avg <= chartHi
  // 선물 계좌의 avg_price 는 '평단' 이 아니라 진입가다 — 이름을 바꿔 부른다.
  const avgLabel = PAPER_MARKETS[market].leveraged ? '진입가' : '평단'
  const avgVsLast = avg !== null && n >= 2 ? ((closes[n - 1] - avg) / avg) * 100 : null

  // ── 가격 축 ────────────────────────────────────────────────────────────────
  // 눈금이 없으면 캔들에서 읽을 수 있는 값이 요약 줄의 고·저 두 개뿐이다.
  // 축 너비는 라벨 길이에 맞춰 잡는다(원화 코인은 1억이 넘고 달러 코인은 소수점
  // 여러 자리다 — 고정폭으로는 한쪽이 반드시 잘린다).
  const ticks = n >= 2 ? buildPriceTicks(chartLo, chartHi, market, width, fontScale) : null
  const axisPadR = ticks?.padR ?? 2

  return (
    <div className="rounded-lg bg-navy-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-3 py-2 text-left"
      >
        <span className="text-xxs font-semibold text-slate-300">
          일봉 차트
          {code && <span className="ml-1.5 font-mono text-slate-500">{code}</span>}
        </span>
        <span className="text-xxs text-slate-500">{open ? '접기 ▲' : '펼치기 ▼'}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-2">
          {!code && <p className="text-xxs text-slate-500">종목을 선택해 주세요.</p>}

          {/* 큰글씨(130/145%)에서 구간 버튼 셋이 열 폭을 넘는다. `flex-wrap` 이 없으면 flex 가
              버튼을 찌부러뜨려 라벨이 버튼 **안에서** '3개'/'월' 로 쪼개진다 —
              상자는 접고 원자(라벨)는 쪼개지 않는다. */}
          {code && (
            <div className="flex flex-wrap items-center gap-1">
              {RANGES.map((r) => (
                <button
                  key={r.days}
                  type="button"
                  aria-pressed={days === r.days}
                  onClick={() => setDays(r.days)}
                  className={`whitespace-nowrap px-2 py-0.5 rounded-md text-[0.625rem] font-semibold transition-colors ${
                    days === r.days ? 'bg-alpha-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {code && loading && <p className="text-xxs text-slate-500">일봉을 불러오는 중…</p>}

          {/* 네트워크·로그인 실패 — 지원하지 않는 자산군과는 다른 사유다 */}
          {code && !loading && errMsg && (
            <p role="status" className="text-xxs text-amber-400">{errMsg}</p>
          )}

          {/* 백엔드가 준 사유를 그대로. 코인·현물·선물은 일봉 소스가 없다 */}
          {code && !loading && !errMsg && chart && !chart.available && (
            <p role="status" className="text-xxs text-amber-400">
              {chart.reason ?? '일봉 데이터를 가져오지 못했습니다.'}
            </p>
          )}

          {code && !loading && !errMsg && chart?.available && n < 2 && (
            <p className="text-xxs text-slate-500">
              봉이 {n}개뿐이라 흐름을 그릴 수 없습니다. 구간을 늘려 보세요.
            </p>
          )}

          {code && !loading && !errMsg && chart?.available && n >= 2 && (
            <>
              <Summary market={market} closes={closes} highs={highs} lows={lows} n={n} />
              <div ref={boxRef} className="w-full">
                {width > 0 && (
                  <Candles
                    width={width}
                    opens={opens}
                    closes={closes}
                    highs={highs}
                    lows={lows}
                    volumes={volumes}
                    n={n}
                    avgLine={avgInView ? avg : null}
                    avgLabel={avgLabel}
                    ticks={ticks}
                    fontScale={fontScale}
                  />
                )}
                <DateAxis dates={dates} n={n} padRight={axisPadR} />
              </div>
              <p className="text-[0.625rem] text-slate-600">
                {n}거래일 · 일봉 종가 기준 · 참고용 과거 데이터입니다.
              </p>
              {avg !== null && (
                <p className="text-[0.625rem] text-slate-500">
                  내 {avgLabel} <span className="font-mono text-amber-400">{paperMoney(avg, market)}</span>
                  {avgVsLast !== null && isFinite(avgVsLast) && (
                    /* ★손익으로 색칠하지 않는다★ 선물 숏이면 종가가 진입가보다
                       높은 것이 손실이다. 방향을 단정하지 않고 값만 말한다. */
                    <span className="text-slate-600">
                      {' '}· 마지막 봉 종가가 {avgVsLast >= 0 ? '+' : ''}{avgVsLast.toFixed(2)}%
                    </span>
                  )}
                  {!avgInView && (
                    <span className="text-slate-600"> · 이 구간의 고·저 밖이라 선은 그리지 않습니다</span>
                  )}
                </p>
              )}
              <LastBarNote dates={dates} n={n} />
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** 가격 축 눈금 개수(선은 이보다 하나 많다 — 고가·저가를 양 끝에 찍는다). */
const PRICE_TICK_STEPS = 4

/** SVG 축 글자의 100% 크기(px). 큰글씨 배율은 여기에 곱해진다. */
const BASE_TICK_PX = 9

type PriceTicks = { values: number[]; labels: string[]; padR: number; fontPx: number }

/**
 * 캔들 오른쪽 가격 축.
 *
 * ★§178★ 눈금 값은 **캔들이 실제로 쓰는 [저가, 고가] 범위 그대로**다. 보기 좋으라고
 * 눈금을 반올림해 범위를 넓히면(1,000 단위로 맞추는 식) 축이 가리키는 자리와 봉이
 * 그려진 자리가 어긋난다 — 고객은 그 축으로 값을 읽는다.
 *
 * 고가와 저가가 같으면(전 구간 보합) 축을 만들지 않는다 — 눈금을 만들 범위가 없다.
 */
function buildPriceTicks(
  lo: number, hi: number, market: PaperMarket, width: number, fontScale: number,
): PriceTicks | null {
  if (!isFinite(lo) || !isFinite(hi) || !(hi > lo)) return null
  const step = (hi - lo) / PRICE_TICK_STEPS

  // 자릿수는 **눈금 간격**으로 정한다. 통화별 고정 자릿수로는 한쪽이 반드시 깨진다 —
  // 달러 2자리로 고정하면 SHIB 처럼 $0.00001 짜리가 축 전체에서 '0.00' 이 되고,
  // 원화 0자리로 고정하면 업비트의 1원 미만 코인이 전부 '0' 이 된다.
  // 간격이 1 이상이면 소수는 뜻이 없다 — 원(KRX·업비트 원화)은 소수 자체가 없고,
  // 간격 46원짜리 축에 '5,116.0' 이라고 찍으면 있지도 않은 자리를 있다고 말한다.
  // 모바일 공용 차트(`CandleChart.axisDigits`)와 **같은 식**이다.
  const digits = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + 1))
  const locale = PAPER_MARKETS[market].currency === 'USD' ? 'en-US' : 'ko-KR'
  const fmt = (v: number) =>
    v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })

  const values: number[] = []
  const labels: string[] = []
  for (let i = 0; i <= PRICE_TICK_STEPS; i++) {
    const v = hi - step * i
    values.push(v)
    labels.push(fmt(v))
  }

  // 9px 고정폭 글꼴 한 글자 ≈ 5.4px. 좁은 창에서 축이 캔들을 밀어내지 않게 상한을 둔다.
  const widest = labels.reduce((m, l) => Math.max(m, l.length), 0)
  const cap = Math.max(28, Math.round(width * 0.32))

  // ★큰글씨(115/130/145%)★ 눈금 글자를 키우면 **축 폭도 같이** 키워야 한다 —
  // 글자만 키우면 SVG 오른쪽 끝(`overflow:hidden`)에서 잘려 값을 못 읽는다.
  // 단 `cap` 이 물리면 그만큼만 키운다: 축이 넓어지는 대가는 캔들이 좁아지는 것이고,
  // 라벨이 긴 자산(원화 코인 11글자 등) + 좁은 열에서는 **오늘과 같이 9px** 로 둔다.
  // 잘린 숫자는 작은 숫자보다 나쁘다(§178 — 축은 고객이 값을 읽는 유일한 자리다).
  const room = (cap - 8) / Math.max(widest * 5.4, 1)
  const k = Math.max(1, Math.min(fontScale / 100, room))
  const want = Math.round(widest * 5.4 * k) + 8
  return { values, labels, padR: Math.min(want, cap), fontPx: BASE_TICK_PX * k }
}

/** 봉 배열과 길이를 맞춘 날짜만 남긴다. 하나도 못 읽으면 빈 배열. */
function usableDates(dates: string[], n: number): string[] {
  if (dates.length < n) return []
  const slice = dates.slice(0, n)
  return slice.some((d) => d) ? slice : []
}

/**
 * 캔들 아래 날짜 축. 처음·가운데·마지막 세 지점만 찍는다(폭이 좁아 더는 겹친다).
 *
 * `padRight` 는 오른쪽 가격 축이 차지한 폭이다. 이걸 맞추지 않으면 마지막 날짜가
 * 캔들 영역 밖(가격 축 아래)에 찍혀 **엉뚱한 봉을 가리킨다.**
 */
function DateAxis({ dates, n, padRight }: { dates: string[]; n: number; padRight: number }) {
  const ds = usableDates(dates, n)
  if (!ds.length) return null
  const mid = ds[Math.floor((n - 1) / 2)] ?? ''
  return (
    <div
      /* ★구조는 건드리지 않는다★ `justify-between` 이 각 라벨을 제 봉 위에 앉히는
         장치다. `flex-wrap` 을 걸면 마지막 날짜가 왼쪽 아랫줄로 내려가 **엉뚱한 봉을
         가리킨다**(위 주석). `whitespace-nowrap` 도 안 된다 — 좁은 열에서 세 날짜가
         서로 붙어 읽을 수 없게 된다(실측 9케이스 가로 넘침). 지금처럼 라벨이 제 안에서
         두 줄로 접히는 쪽이 x 좌표를 지킨다. */
      className="flex justify-between text-[0.5625rem] font-mono text-slate-600 leading-none pt-0.5"
      style={{ paddingRight: padRight }}
    >
      <span>{ds[0] || ''}</span>
      <span>{mid}</span>
      <span>{ds[n - 1] || ''}</span>
    </div>
  )
}

/**
 * '마지막 봉' 줄.
 *
 * ★왜 있나★ 차트만 보면 마지막 봉이 **오늘인지 사흘 전인지 알 수 없다.**
 * 주말·휴장·데이터 지연이면 며칠 전 봉이 맨 오른쪽에 있는데, 고객은 그걸
 * 오늘 값으로 읽고 판단한다. 며칠 지났는지를 그대로 말한다.
 */
function LastBarNote({ dates, n }: { dates: string[]; n: number }) {
  const ds = usableDates(dates, n)
  const last = ds[n - 1] || ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last)) return null

  // 날짜만 비교한다(자정 기준). 시각을 섞으면 하루가 왔다갔다 한다.
  const today = new Date()
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const [y, m, d] = last.split('-').map(Number)
  const t1 = Date.UTC(y, m - 1, d)
  const gap = Math.round((t0 - t1) / 86_400_000)
  // 앞선 날짜(거래소 UTC 봉이 국내 날짜보다 앞설 수 있다)는 '며칠 전' 을 붙이지 않는다.
  const ago = gap === 0 ? '오늘' : gap > 0 ? `${gap}일 전` : ''

  return (
    <p className="text-[0.625rem] text-slate-500">
      마지막 봉 <span className="font-mono text-slate-400">{last}</span>
      {ago && <span className="text-slate-600"> · {ago}</span>}
      {gap >= 2 && (
        <span className="text-amber-500"> · 최신 거래일이 아닐 수 있습니다</span>
      )}
    </p>
  )
}

function Summary(props: {
  market: PaperMarket
  closes: number[]
  highs: number[]
  lows: number[]
  n: number
}) {
  const { market, closes, highs, lows, n } = props
  const last = closes[n - 1]
  const prev = closes[n - 2]
  const chg = prev > 0 ? ((last - prev) / prev) * 100 : null
  const hi = Math.max(...highs.slice(0, n))
  const lo = Math.min(...lows.slice(0, n))
  const color =
    chg === null ? 'text-slate-300' : chg > 0 ? 'text-profit' : chg < 0 ? 'text-loss' : 'text-slate-300'

  return (
    <div className="flex items-baseline gap-2 flex-wrap">
      <span className="text-sm font-mono font-semibold text-slate-100">{paperMoney(last, market)}</span>
      <span className={`text-xxs font-mono ${color}`}>
        {chg === null ? '등락률 미제공' : `${chg > 0 ? '+' : ''}${chg.toFixed(2)}%`}
      </span>
      <span className="text-[0.625rem] text-slate-500 font-mono">
        고 {paperMoney(hi, market)} · 저 {paperMoney(lo, market)}
      </span>
      <span className="text-[0.625rem] text-slate-600">{PAPER_MARKETS[market].label}</span>
    </div>
  )
}

/**
 * 인라인 SVG 캔들. 외부 차트 라이브러리·트레이딩뷰 위젯을 쓰지 않는다
 * (이 프로젝트는 위젯을 걷어내고 자체 렌더링으로 전환했다).
 *
 * x축은 거래일 인덱스 균등배치다 — 일봉은 휴장일이 빠진 **거래일** 축이 표준이다.
 * 날짜 라벨은 이 SVG 밖의 `DateAxis` 가 찍는다(백엔드가 봉마다 `dates` 를 준다).
 */
function Candles(props: {
  width: number
  opens: number[]
  closes: number[]
  highs: number[]
  lows: number[]
  volumes: number[]
  n: number
  /** 내 평단(선물은 진입가). 캔들 고·저 안에 있을 때만 넘어온다. 없으면 null. */
  avgLine: number | null
  avgLabel: string
  /** 오른쪽 가격 축. 범위를 만들 수 없으면 null(축 없이 그린다). */
  ticks: PriceTicks | null
  /** 큰글씨 배율(100/115/130/145). SVG 글자는 rem 이 안 통해 px 로 곱한다. */
  fontScale: number
}) {
  const { width, opens, closes, highs, lows, volumes, n, avgLine, avgLabel, ticks, fontScale } = props
  const H = 170
  const VOL_H = 34 // 아래쪽 거래량 띠
  const padT = 6
  const padB = 4
  const padL = 2
  const padR = ticks?.padR ?? 2
  const tickPx = ticks?.fontPx ?? BASE_TICK_PX
  // 평단 라벨은 캔들 위에 얹히는 글자라 축 폭에 묶이지 않는다 — 배율을 그대로 따른다.
  const avgPx = BASE_TICK_PX * (fontScale / 100)
  const priceH = Math.max(H - VOL_H - padT - padB, 1)
  const innerW = Math.max(width - padL - padR, 1)

  const hi = Math.max(...highs.slice(0, n))
  const lo = Math.min(...lows.slice(0, n))
  const span = hi - lo || Math.max(Math.abs(hi), 1) * 0.01
  const yOf = (v: number) => padT + priceH - ((v - lo) / span) * priceH

  const slot = innerW / n
  const bodyW = Math.max(Math.min(slot * 0.68, 9), 1)
  const xOf = (i: number) => padL + slot * (i + 0.5)

  const volMax = Math.max(...volumes.slice(0, n), 0) || 1
  const volTop = padT + priceH + padB

  return (
    <svg
      width={width}
      height={H}
      role="img"
      aria-label={avgLine !== null ? `일봉 캔들 차트 · 내 ${avgLabel} 선 표시` : '일봉 캔들 차트'}
      className="block"
    >
      {/* 가격 축 — 격자선은 캔들 뒤에 깔고, 라벨은 오른쪽 여백에 찍는다. */}
      {ticks?.values.map((v, i) => {
        const y = yOf(v)
        return (
          <g key={`t${i}`}>
            <line
              x1={padL}
              x2={padL + innerW}
              y1={y}
              y2={y}
              className="stroke-slate-700"
              strokeWidth={0.5}
              opacity={0.5}
            />
            <text
              x={padL + innerW + 4}
              /* 글자가 커지면 위·아래 클램프도 같이 커져야 한다 — 9px 기준의 3·8 을
                 그대로 두면 맨 위 눈금이 SVG 밖으로 잘린다. */
              y={Math.min(Math.max(y + tickPx / 3, tickPx), padT + priceH + tickPx / 3)}
              className="fill-slate-500"
              fontSize={tickPx}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {ticks.labels[i]}
            </text>
          </g>
        )
      })}

      {Array.from({ length: n }, (_, i) => {
        const up = closes[i] >= opens[i]
        // 한국 시장 관행: 상승 빨강, 하락 파랑. 프로젝트 공용 profit/loss 색을 쓴다.
        const cls = up ? 'fill-profit stroke-profit' : 'fill-loss stroke-loss'
        const x = xOf(i)
        const yO = yOf(opens[i])
        const yC = yOf(closes[i])
        const top = Math.min(yO, yC)
        // 시가=종가(보합)면 높이가 0이 되어 봉이 사라진다 — 최소 1px 선으로 남긴다.
        const bodyH = Math.max(Math.abs(yC - yO), 1)
        const vol = volumes[i] ?? 0
        const vh = vol > 0 ? Math.max((vol / volMax) * VOL_H, 1) : 0
        return (
          <g key={i} className={cls}>
            <line x1={x} x2={x} y1={yOf(highs[i])} y2={yOf(lows[i])} strokeWidth={1} />
            <rect x={x - bodyW / 2} y={top} width={bodyW} height={bodyH} />
            {vh > 0 && (
              <rect
                x={x - bodyW / 2}
                y={volTop + (VOL_H - vh)}
                width={bodyW}
                height={vh}
                opacity={0.45}
              />
            )}
          </g>
        )
      })}

      {/* 내 평단 — 봉 위에 얹어 지금 값이 내 자리보다 위인지 아래인지 바로 보이게 */}
      {avgLine !== null && (
        <g>
          <line
            x1={padL}
            x2={padL + innerW}
            y1={yOf(avgLine)}
            y2={yOf(avgLine)}
            className="stroke-amber-400"
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.85}
          />
          {/* 라벨이 위로 잘리지 않게 최소 높이를 둔다(배율을 올리면 그 최소도 같이 커진다) */}
          <text x={padL + 2} y={Math.max(yOf(avgLine) - 2, avgPx)} className="fill-amber-400" fontSize={avgPx}>
            {avgLabel}
          </text>
        </g>
      )}
    </svg>
  )
}
