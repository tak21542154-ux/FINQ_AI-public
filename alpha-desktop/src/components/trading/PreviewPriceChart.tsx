/**
 * PreviewPriceChart — 예약매매 [30일 미리보기] 결과의 종가 선 그래프.
 *
 * ★왜 있나★ `/api/strategies/scheduled/preview` 는 하루치씩 `daily[]`
 *   (date·close·state)를 같이 주는데 데스크톱도 모바일도 **그걸 버리고 있었다.**
 *   고객은 "언제 진입해서 언제 청산됐나" 를 날짜 문자열 두 개로만 읽었다 —
 *   그 사이에 값이 어떻게 움직였는지, 임계가까지 얼마나 모자랐는지는 안 보였다.
 *
 * ★§178 — 이 그림이 지키는 선★
 *   · 선은 **종가**다. 진입·청산 판정은 백엔드가 일중 고·저로 하므로, 종가선이
 *     임계가에 닿지 않아도 진입할 수 있다. 그 사실을 그림 아래에 적는다 —
 *     안 적으면 고객이 "닿지도 않았는데 진입했다" 고 읽는다.
 *   · 진입·청산 점은 종가가 아니라 **시뮬레이션 체결가**(임계가·TP·SL)에 찍는다.
 *     종가선 위에 얹으면 있지도 않은 체결가를 그리는 것이 된다.
 *   · 임계가 선은 이 구간 값 범위 **안일 때만** 그린다. 밖인데 위/아래 끝에
 *     붙여 그리면 거의 닿은 것처럼 보인다 — 밖이면 '구간 밖' 이라 말한다.
 *   · 손익 색(빨강·파랑)으로 칠하지 않는다. 보유 구간은 무채색+앰버로만 나눈다.
 */
import { useEffect, useRef, useState } from 'react'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'

type DayPoint = { date: string; close: number; state: string }

type Props = {
  daily: DayPoint[]
  entryHit: boolean
  /** 시뮬레이션 진입 체결가. `entryHit` 일 때만 의미가 있다. */
  entryPrice: number
  exited: boolean
  /** 시뮬레이션 청산 체결가. `exited` 일 때만 의미가 있다. */
  exitPrice: number
  /** 진입 임계가(이하/이상 조건). 즉시 진입(market)이면 null — 임계가가 없다. */
  threshold?: number | null
}

const H = 128
const PAD_T = 6
const PAD_B = 4
const PAD_L = 2
/** SVG 글자의 기준 크기. rem 이 안 통하는 자리라 배율을 여기에 곱한다. */
const BASE_TICK_PX = 9

export default function PreviewPriceChart({
  daily, entryHit, entryPrice, exited, exitPrice, threshold,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const fontScale = useAccessibilityStore((s) => s.fontScale)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [daily])

  const n = daily.length
  // 값이 하나라도 못 쓸 것이면 **그리지 않는다.** 그 봉만 빼면 state 인덱스와
  // 어긋나 진입 지점이 엉뚱한 날에 찍힌다 — 틀린 그림보다 없는 편이 낫다.
  const usable = n >= 2 && daily.every((d) => isFinite(d.close) && d.close > 0)
  if (!usable) return null

  const closes = daily.map((d) => d.close)
  const entryIdx = daily.findIndex((d) => d.state === 'entered')
  const exitIdx = daily.findIndex((d) => d.state === 'exited')

  // 마커는 체결가에 찍히므로 값 범위에 **반드시 포함**시킨다. 안 그러면 점이
  // 그림 밖으로 나간다.
  const marks: number[] = []
  if (entryHit && entryIdx >= 0 && isFinite(entryPrice) && entryPrice > 0) marks.push(entryPrice)
  if (exited && exitIdx >= 0 && isFinite(exitPrice) && exitPrice > 0) marks.push(exitPrice)
  const lo = Math.min(...closes, ...marks)
  const hi = Math.max(...closes, ...marks)

  // 임계가는 범위를 **넓히지 않는다.** 멀리 떨어진 임계가를 넣으면 종가선이
  // 납작해져 정작 봐야 할 움직임이 사라진다.
  const thr = typeof threshold === 'number' && isFinite(threshold) && threshold > 0 ? threshold : null
  const thrInView = thr !== null && thr >= lo && thr <= hi

  const ticks = buildTicks(lo, hi, width, fontScale)
  const padR = ticks?.padR ?? 2
  const tickPx = ticks?.fontPx ?? BASE_TICK_PX
  // 눈금 y 를 잡아 두는 상수(3·8)도 9px 글자 기준이라 **같이** 움직여야 한다 —
  // 안 그러면 맨 위 눈금이 SVG 위로 잘린다. 100% 에서는 3·8 그대로다.
  const tkK = tickPx / BASE_TICK_PX
  // 임계가 라벨은 선 위에 얹히는 글자라 축 폭에 안 묶인다 — 배율을 그대로 따른다.
  const thrPx = BASE_TICK_PX * (fontScale / 100)
  const innerW = Math.max(width - PAD_L - padR, 1)
  const priceH = Math.max(H - PAD_T - PAD_B, 1)
  const span = hi - lo || Math.max(Math.abs(hi), 1) * 0.01
  const yOf = (v: number) => PAD_T + priceH - ((v - lo) / span) * priceH
  const xOf = (i: number) => PAD_L + (n === 1 ? innerW / 2 : (innerW * i) / (n - 1))

  const line = closes.map((c, i) => `${xOf(i)},${yOf(c)}`).join(' ')
  // 보유 구간 — 진입한 날부터 청산한 날까지(미청산이면 끝까지).
  const holdFrom = entryIdx >= 0 ? entryIdx : -1
  const holdTo = holdFrom >= 0 ? (exitIdx >= 0 ? exitIdx : n - 1) : -1
  const holdLine =
    holdFrom >= 0 && holdTo > holdFrom
      ? closes.slice(holdFrom, holdTo + 1).map((c, k) => `${xOf(holdFrom + k)},${yOf(c)}`).join(' ')
      : ''

  return (
    <div ref={boxRef} className="w-full">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="미리보기 종가 추이" className="block">
          {ticks?.values.map((v, i) => (
            <g key={`t${i}`}>
              <line
                x1={PAD_L} x2={PAD_L + innerW} y1={yOf(v)} y2={yOf(v)}
                className="stroke-slate-700" strokeWidth={0.5} opacity={0.5}
              />
              <text
                x={PAD_L + innerW + 4}
                y={Math.min(Math.max(yOf(v) + 3 * tkK, 8 * tkK), PAD_T + priceH + 3 * tkK)}
                className="fill-slate-500" fontSize={tickPx}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {ticks.labels[i]}
              </text>
            </g>
          ))}

          {/* 보유 구간 배경 — 조건이 걸려 있던 기간이 어디인지 한눈에 */}
          {holdFrom >= 0 && holdTo > holdFrom && (
            <rect
              x={xOf(holdFrom)} y={PAD_T}
              width={Math.max(xOf(holdTo) - xOf(holdFrom), 1)} height={priceH}
              className="fill-amber-400" opacity={0.08}
            />
          )}

          {/* 진입 임계가 — 구간 안일 때만 */}
          {thrInView && (
            <g>
              <line
                x1={PAD_L} x2={PAD_L + innerW} y1={yOf(thr)} y2={yOf(thr)}
                className="stroke-slate-400" strokeWidth={1} strokeDasharray="4 3" opacity={0.8}
              />
              <text
                x={PAD_L + 2} y={Math.max(yOf(thr) - 2, (8 * thrPx) / BASE_TICK_PX)}
                className="fill-slate-400" fontSize={thrPx}
              >
                임계가
              </text>
            </g>
          )}

          <polyline points={line} fill="none" className="stroke-slate-400" strokeWidth={1.2} />
          {holdLine && (
            <polyline points={holdLine} fill="none" className="stroke-amber-400" strokeWidth={1.8} />
          )}

          {/* 진입 — 채운 원 */}
          {entryHit && entryIdx >= 0 && entryPrice > 0 && (
            <circle cx={xOf(entryIdx)} cy={yOf(entryPrice)} r={3.2} className="fill-amber-400" />
          )}
          {/* 청산 — 빈 원(진입과 모양으로 구분한다. 색으로 손익을 말하지 않는다) */}
          {exited && exitIdx >= 0 && exitPrice > 0 && (
            <circle
              cx={xOf(exitIdx)} cy={yOf(exitPrice)} r={3.2}
              fill="none" className="stroke-amber-400" strokeWidth={1.6}
            />
          )}
        </svg>
      )}

      {/* 날짜축 3라벨. ★큰글씨(접근성) 배율이 걸리도록 rem 이다★ 종전에는 고정 px 이라
          배율을 끝까지 올려도 이 줄만 제자리였다 — 바로 아래 해설(§178)은 이미 rem 이었다.
          ㋿⁵⁸ 실측(Electron 오프스크린 + 빌드된 실제 CSS, 80케이스): 도달 가능한 가장 좁은
          폭 1,222px(창 minWidth 1280 − px-2 − p-3 − 미리보기 상자 border+p-2)에서 145% 최악
          라벨(백엔드가 `YYYY-MM-DD` 를 그대로 줄 때)이 234.94px, 여유 909.06px. 깨지기
          시작하는 폭은 313px 이라 3.9배 여유다. 형제 `PaperCandleChart` 의 같은 축은 220px
          주문열에 들어가 전환 불가였는데, 이 화면은 전폭 탭이라 결론이 갈린다. */}
      <div
        className="flex justify-between text-[0.5625rem] font-mono text-slate-600 leading-none pt-0.5"
        style={{ paddingRight: padR }}
      >
        <span>{shortDate(daily[0].date)}</span>
        <span>{shortDate(daily[Math.floor((n - 1) / 2)].date)}</span>
        <span>{shortDate(daily[n - 1].date)}</span>
      </div>

      <p className="text-[0.625rem] text-slate-600 leading-relaxed pt-1">
        {n}거래일 · 선은 <span className="text-slate-500">종가</span>이고 점은 시뮬레이션
        체결가입니다. 진입·청산 판정은 <span className="text-slate-500">일중 고·저</span>로
        하므로 종가선이 임계가에 닿지 않아도 진입할 수 있습니다.
        {holdLine && <span> 색이 진한 구간이 보유 기간입니다.</span>}
        {thr !== null && !thrInView && (
          <span className="text-slate-500"> 임계가는 이 기간 값 범위 밖이라 선을 그리지 않았습니다.</span>
        )}
      </p>
    </div>
  )
}

/** `YYYY-MM-DD` → `MM-DD`. 형식이 다르면 그대로 둔다(날짜를 지어내지 않는다). */
function shortDate(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(5) : d || ''
}

type Ticks = { values: number[]; labels: string[]; padR: number; fontPx: number }

/**
 * 오른쪽 가격 축(3단). 값은 **선이 실제로 쓰는 [최저, 최고] 그대로**다 —
 * 보기 좋으라고 반올림해 넓히면 축이 가리키는 자리와 선이 어긋난다.
 * 자릿수는 눈금 간격으로 정한다(`PaperCandleChart.buildPriceTicks` 와 같은 식).
 */
function buildTicks(lo: number, hi: number, width: number, fontScale: number): Ticks | null {
  if (!isFinite(lo) || !isFinite(hi) || !(hi > lo) || width <= 0) return null
  const step = (hi - lo) / 2
  const digits = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + 1))
  const fmt = (v: number) =>
    v.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const values = [hi, lo + step, lo]
  const labels = values.map(fmt)
  const widest = labels.reduce((m, l) => Math.max(m, l.length), 0)
  // ★큰글씨(115/130/145%)★ 눈금 글자를 키우면 **축 폭도 같이** 키워야 한다.
  // 글자는 `x = PAD_L+innerW+4` 에서 오른쪽으로 뻗는데 `svg` 는 기본 `overflow:hidden` 이라,
  // 폭을 안 늘리면 숫자 끝이 잘려 값을 못 읽는다(㋿⁶⁵ 실측: 글자만 키우면 36케이스 중
  // **15곳이 잘리고 최악 12px**). 단 `cap` 이 물리면 그만큼만 키운다 — 축이 넓어지는 대가는
  // 선이 좁아지는 것이고, 잘린 숫자는 작은 숫자보다 나쁘다(§178).
  // `PaperCandleChart.buildPriceTicks` 와 **같은 식**이다.
  const cap = Math.max(28, Math.round(width * 0.32))
  const k = Math.max(1, Math.min(fontScale / 100, (cap - 8) / Math.max(widest * 5.4, 1)))
  const want = Math.round(widest * 5.4 * k) + 8
  return { values, labels, padR: Math.min(want, cap), fontPx: BASE_TICK_PX * k }
}
