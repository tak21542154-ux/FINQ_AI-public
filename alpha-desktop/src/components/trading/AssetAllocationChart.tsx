// 자산 배분 도넛 차트 — 업비트식 원형 포트폴리오 (#10 통합 대시보드 개편, 2026-07-04)
//
// 실보유를 비중으로 도넛 표시. 자산군별(DonutSlice) 또는 코인별(GenericSlice) 모두 지원.
// 외부 차트 라이브러리 없이 SVG stroke-dasharray 로 직접 그림 — 의존성 최소화.
//
// ★ 실데이터만 사용: 상위(UnifiedDashboard)가 실보유로 계산해 slices 를 넘긴다.
//   이 컴포넌트는 그리기만 한다(가짜 데이터 생성 금지 §178).
//   보유가 없으면 상위가 이 차트를 렌더하지 않고 빈상태를 보여준다.

import { useState } from 'react'
import type { AssetClass } from '../../types'
import { compactMoneyText } from '../../lib/equityAxisText'
import { wonText, pnlWonText } from '../../lib/donutLegendText'
import { assetDonutTotalView } from '../../lib/assetDonutTotal'
import type { BarAmount } from '../../lib/instanceBarSummary'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'
// ★자산군 이름은 이 파일이 정하지 않는다★ (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ ⑴)
//   여기 지역 표(`AC_LABELS`)를 들고 있던 동안 `crypto` 한 칸이 메인 대시보드·폰과
//   갈려, 같은 계좌가 도넛 범례에서는 「코인(KR)」, 표에서는 「코인 KR」로 불렸다.
import { ASSET_CLASS_NAMES } from '../../lib/assetClassLabel'

// 자산군 색상 (업비트식 — 자산군별 구분색). 브랜드 크림슨은 UI 강조 전용이라 여기선 미사용.
export const AC_COLORS: Record<AssetClass, string> = {
  stock: '#60a5fa',     // 국내주식 — blue
  us_stock: '#818cf8',  // 해외주식 — indigo
  crypto: '#fbbf24',    // 코인 KR — amber
  spot: '#f97316',      // 코인 현물 — orange
  futures: '#a78bfa',   // 코인 선물 — violet
  kr_futures: '#e0517a', // 국내 선물 — 크림슨 계열
  kr_options: '#c94a61', // 국내 옵션 — 크림슨 계열(어둠)
}

// 코인별 도넛에 쓸 팔레트(업비트식 다색). 코인 수만큼 순환.
export const COIN_PALETTE = [
  '#fbbf24', '#60a5fa', '#f97316', '#a78bfa', '#34d399',
  '#f472b6', '#22d3ee', '#facc15', '#818cf8', '#fb7185',
]

// 도넛 한 조각 — 자산군 단위 (실보유 합산 기준). 하위호환용 기존 타입.
export type DonutSlice = {
  ac: AssetClass
  value: number   // 평가금액 합 (원)
  pct: number     // 비중 %
  pnl: number     // 평가손익 합 (원) — 매수적(+, red) / 매도청(-, blue)
}

// 도넛 한 조각 — 범용(코인별/임의 라벨). 상위에서 색·라벨을 직접 지정.
export type GenericSlice = {
  key: string     // 고유 키 (코인 심볼 등)
  label: string   // 표시 라벨
  color: string   // 조각 색
  value: number   // 평가금액 (원)
  pct: number     // 비중 %
  pnl: number     // 평가손익 (원) — 없으면 0 (매수가 미상 등)
}

type Props = {
  /** 자산군 조각(하위호환). generic 이 있으면 generic 우선. */
  slices?: DonutSlice[]
  /** 범용 조각(코인별 등). */
  generic?: GenericSlice[]
  total: number
  /**
   * 전체 평가손익률 % — 중앙에 표시.
   * ★`null`/생략 = 아직 못 잰 것★ 종전에는 기본값 `0` 이라 스냅샷 전에도 `0.00%` 를
   * 찍어, 재 본 적 없는 값을 집계 결과처럼 보여 줬다(§178). 못 잰 동안에는 `—` 를 낸다.
   */
  totalPnlPct?: number | null
  /** 패널 헤더 라벨 (기본: 자산 배분) */
  title?: string
  /**
   * 범례 아래에 한 줄로 적을 사유 (조각 ㋔¹¹).
   * ★종전에는 적을 자리가 아예 없었다★ 그래서 이 도넛이 코인별이 아니라 자산군으로
   * 폴백해도 화면은 그 이유를 한마디도 안 했다. `null`/생략이면 아무것도 그리지 않는다 —
   * 없는 각주를 만들지 않는다.
   */
  note?: string | null
  /**
   * 통화별 소계(`sumByCurrency`). 중앙 「총 평가금액」이 **통화가 다른 계좌를 한 숫자로
   * 더해 `원` 으로 찍지 않게** 한다(조각 ㋿¹⁰⁰ — 판정은 `lib/assetDonutTotal`).
   * 생략하면 종전 그대로 `total` 을 원화로 축약한다(코인별 도넛은 `eval_krw` 라 원화 한 벌이다).
   */
  totalParts?: BarAmount[] | null
  /**
   * 이 도넛이 그리는 조각들의 **정산 통화**(조각 ㋿¹⁰⁸). 범례 금액·평가손익의 단위를 정한다.
   * ★생략하면 종전 그대로 원화★ 코인별 도넛과 '보유 코인 상세' 표는 `eval_krw` 라
   * 원화 한 벌이므로 한 글자도 안 바뀐다. 자산군 도넛만 통화별로 갈라 그리고
   * (`assetDonutGroups`) 그 통화를 여기로 넘긴다 — 종전에는 달러 계좌의 평가금액에도
   * `원` 이 붙었다($10,000 → `10,000원`, §178).
   */
  currency?: 'KRW' | 'USD'
}

// 천단위 콤마 — 범례는 **원값 그대로**다. 도넛 중앙(`compactMoneyText`)은 이것보다
// 큰 값을 말하면 안 되므로 0 쪽으로 절사한다(조각 ㋔‴).
// 평가금액·평가손익 **둘 다** `lib/donutLegendText` 가 같은 단위로 찍는다(조각 ㋔⁴).
const won = wonText

/* ★큰글씨(접근성 115/130/145%)와 도넛 **중앙 3줄**★
   SVG `<text>` 는 Tailwind 의 rem 글자 클래스를 안 쓴다 — 중앙 3줄만 10/15/12px 로
   고정돼 있어, 큰글씨를 켠 고객에게 **총 평가금액과 손익률**이 한 픽셀도 안 커졌다.
   범례는 rem 이라 함께 커지므로 중앙만 상대적으로 더 작아 보이기까지 했다.

   ★그런데 글자만 키우면 안 된다 — 앞 회차들(축)과 성질이 다르다★
   여기는 `textAnchor="middle"` 이라 **양쪽으로** 뻗고, 세 줄이 `cy-12/+6/+24` 로
   **px 간격 고정**이다. 글자만 키우면 줄이 서로를 먹는다 — 실측 결과 145% 에서
   1줄과 2줄의 **잉크가 실제로 2px 겹쳤다**(`_measure_donutmid.cjs`, naive 6/24케이스).
   그래서 **글자와 줄 간격을 같은 k 로 함께** 키운다. 그러면 배치가 자기닮음이라
   상한이 닫힌 형태로 나온다: 글자상자 모서리가 도넛 **구멍**(반지름 `r - sw/2` = 60)을
   넘지 않을 최대 k = `(60 - 여유) / (100% 때 최대 모서리 반지름)`.

   ★버린 안 — SVG 를 통째로 확대(width/height × k)★ 넘침은 0 이지만 도넛이 176→255px
   가 되어 **범례 폭을 349.6 → 270.6px 로 먹는다**(같은 하네스). 이 파일 아래 주석이
   적어 둔 대로 범례 한 줄 레이아웃에 필요한 폭이 100% 에서 187px(=145% 에서 271px)라
   그 자리에서 평가손익이 제 줄로 밀려난다. 중앙 글자를 키우려고 범례를 깨는 셈이라 버렸다.

   글자 폭 상수는 실측이다(Pretendard, canvas `measureText`, 100px 기준 em):
   숫자 0.5796 · `,`/`.` 0.2617 · `+` 0.7192 · `-` 0.4136 · `%` 0.8755 · `—` 1.0259 ·
   `$` 0.5796 · 억/만/원 1.0 (전부 weight 700). 1줄은 고정 문자열이라 통째로 5.3516em
   (weight 400). 추정식이 `getComputedTextLength()` 와 0.5% 안에서 맞는 것을 확인했다. */
const MID_FONT = { head: 10, money: 15, pnl: 12 } // 오늘의 글자 크기(100% 기준)
const MID_DY = { head: -12, money: 6, pnl: 24 }   // 오늘의 baseline 오프셋
const MID_ASC_EM = 1.10   // em 상자 위쪽 / fontPx (실측 11/10 · 16/15 · 13/12 의 상한)
const MID_DESC_EM = 0.27  // em 상자 아래쪽 / fontPx (실측 2/10 · 4/15 · 3/12 의 상한)
const MID_HEAD_EM = 5.3516 // '총 평가금액' 한 줄 폭 / fontPx
const MID_DIGIT_EM = 0.5796
const MID_GLYPH_EM: Record<string, number> = {
  ',': 0.2617, '.': 0.2617, '+': 0.7192, '-': 0.4136, '%': 0.8755, '—': 1.0259, '$': 0.5796,
}
/** 굵은(700) 한 줄의 폭 / fontPx. 표에 없는 글자(억·만·원 등 한글)는 1.0em 으로 본다. */
function midBoldEm(s: string): number {
  let em = 0
  for (const ch of s) em += ch >= '0' && ch <= '9' ? MID_DIGIT_EM : (MID_GLYPH_EM[ch] ?? 1)
  return em
}
/** 한 줄의 글자상자 네 모서리 중 도넛 중심에서 가장 먼 거리(100% 기준). */
function midCornerR(em: number, fontPx: number, dy: number): number {
  const half = (em * fontPx) / 2
  const y = Math.max(Math.abs(dy - MID_ASC_EM * fontPx), Math.abs(dy + MID_DESC_EM * fontPx))
  return Math.hypot(half, y)
}

// DonutSlice → GenericSlice 정규화 (자산군 색/라벨 매핑)
function toGeneric(slices: DonutSlice[]): GenericSlice[] {
  return slices.map((s) => ({
    key: s.ac,
    label: ASSET_CLASS_NAMES[s.ac],
    color: AC_COLORS[s.ac],
    value: s.value,
    pct: s.pct,
    pnl: s.pnl,
  }))
}

export default function AssetAllocationChart({
  slices, generic, total, totalPnlPct = null, title = '자산 배분 (투자 비중)', note = null,
  totalParts = null, currency = 'KRW',
}: Props) {
  const [hover, setHover] = useState<string | null>(null)
  // SVG `<text>` 는 rem 이 안 통해 배율을 직접 읽는다(아래 중앙 3줄 계산에서 쓴다).
  const fontScale = useAccessibilityStore((st) => st.fontScale)

  const data: GenericSlice[] = generic ?? (slices ? toGeneric(slices) : [])

  if (data.length === 0 || total <= 0) {
    return (
      <div className="panel h-full flex items-center justify-center text-slate-500 text-sm">
        보유 자산이 없습니다.
      </div>
    )
  }

  // 도넛 기하 — stroke-dasharray 방식(원 둘레를 비중으로 분할)
  const size = 176, cx = size / 2, cy = size / 2, sw = 26
  const r = (size - sw) / 2 - 2
  const circ = 2 * Math.PI * r

  let offset = 0 // 누적 시작 오프셋(둘레 기준)

  const pnlColor =
    totalPnlPct == null
      ? 'fill-slate-500'
      : totalPnlPct > 0
        ? 'fill-profit'
        : totalPnlPct < 0
          ? 'fill-loss'
          : 'fill-slate-300'

  // ── 중앙 3줄의 큰글씨 배율(위 상수 주석 참고) ──
  // 문구·자릿수는 그대로다. 배율만 정한다.
  const totalView = assetDonutTotalView(total, totalParts)
  const moneyText = totalView.text
  // 각주 두 줄을 한 자리에 모은다 — 폴백 사유(㋔¹¹)와 통화 사유(㋿¹⁰⁰)는 함께 참일 수 있다.
  const footNote = [note, totalView.note].filter(Boolean).join(' ') || null
  const pnlText =
    totalPnlPct == null ? '—' : `${totalPnlPct > 0 ? '+' : ''}${totalPnlPct.toFixed(2)}%`
  // 구멍 반지름은 위 기하(r·sw)에서 그대로 끌어온다 — 상수로 베끼면 둘이 어긋난다.
  // 여유 2px 는 폰트 힌팅·추정 오차(≤0.5%)를 덮는 몫이다.
  const holeR = r - sw / 2
  const midR0 = Math.max(
    midCornerR(MID_HEAD_EM, MID_FONT.head, MID_DY.head),
    midCornerR(midBoldEm(moneyText), MID_FONT.money, MID_DY.money),
    midCornerR(midBoldEm(pnlText), MID_FONT.pnl, MID_DY.pnl),
  )
  const midRawK = Math.max(1, Math.min(fontScale / 100, (holeR - 2) / midR0))
  // 0.1px 증가는 '커졌다' 가 아니다 — 5% 미만이면 오늘 그대로 둔다(100% 는 항상 여기).
  const midK = midRawK < 1.05 ? 1 : midRawK

  return (
    <div className="panel h-full p-3 flex flex-col">
      <div className="text-xxs text-slate-500 mb-2">{title}</div>
      <div className="flex-1 flex items-center gap-4">
        {/* ── 도넛(업비트식) — 조각 + 중앙 총자산·총수익률 ── */}
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90">
          {/* 트랙(배경 원) */}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1e293b" strokeWidth={sw} />
          {data.map((s) => {
            const len = (s.pct / 100) * circ
            const dash = `${len} ${circ - len}`
            const dashoffset = -offset
            offset += len
            const active = hover === s.key
            return (
              <circle
                key={s.key}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={active ? sw + 4 : sw}
                strokeDasharray={dash}
                strokeDashoffset={dashoffset}
                style={{ transition: 'stroke-width 120ms', cursor: 'pointer' }}
                onMouseEnter={() => setHover(s.key)}
                onMouseLeave={() => setHover(null)}
              />
            )
          })}
          {/* 중앙 텍스트(도넛은 -90도 회전 상태라 그룹을 +90도 되돌림) */}
          <g transform={`rotate(90 ${cx} ${cy})`}>
            <text
              x={cx} y={cy + MID_DY.head * midK} textAnchor="middle"
              className="fill-slate-500" style={{ fontSize: MID_FONT.head * midK }}
            >
              총 평가금액
            </text>
            <text
              x={cx} y={cy + MID_DY.money * midK} textAnchor="middle"
              className="fill-slate-100" style={{ fontSize: MID_FONT.money * midK, fontWeight: 700 }}
            >
              {moneyText}
            </text>
            <text
              x={cx} y={cy + MID_DY.pnl * midK} textAnchor="middle"
              className={pnlColor} style={{ fontSize: MID_FONT.pnl * midK, fontWeight: 700 }}
            >
              {pnlText}
            </text>
          </g>
        </svg>

        {/* ── 범례: 조각별 비중% + 평가손익(매수적 red / 매도청 blue) ──
            ★한 줄에 다 넣지 않는다 — 줄을 나눠서 폭 안에 넣는다★
            이 범례 칸은 `UnifiedDashboard.tsx` 의 `gridTemplateColumns: '26rem 1fr'` 좌측 칸이다.
            기본(100%)에서 416 − 2(`.panel` 테두리) − 24(`p-3`) − 176(도넛) − 16(`gap-4`) = **198px**,
            행 `px-1.5` 12 를 빼면 **186px** — 평가금액(≈91px) + `gap-2` 8 + 손익(≈72px) + `pl-4` 16
            = 187px 이라 흔한 값이 아랫줄 한 줄에 들어간다.
            ★손익에 `원` 을 붙인 뒤 이 186px 로 실측했다(조각 ㋔⁴, Electron 오프스크린)★
            `12,345,678원`+`+1,234,567원` = 164px · `3,210,000원`+`-98,765원` = 137.6px ·
            `987,654원`+`+1,234원` = 117.8px 로 **한 줄 그대로**(행 41.6px)이고,
            1억대(`100,000,000원`+`+12,345,678원` = 177.2px)만 `flex-wrap` 이 손익을
            제 줄로 내린다(행 66.4px). 그 줄에도 이제 단위가 있어 읽힌다 — 종전에는
            내려간 줄에 `+12,345,678` 만 남아 위의 `35.2%` 옆에서 단위가 사라졌다. 칸은 `rem` 이라 큰글씨(145%)에서
            603px 로 함께 넓어진다(도넛 176 과 테두리 2 만 px 고정). 종전 `340px` 고정일 때는
            행 안쪽이 **110px** 뿐이라 평가금액 하나로 꽉 찼고, 점(10) + 라벨 + 비중% +
            평가금액 + 손익을 한 줄에 넣었고, 나머지가 전부 `shrink-0` 라 **라벨만 `truncate` 로
            0px 까지 줄어 사라졌다**(평가금액 `100,000,000원` 하나만 12px 모노로 ≈ 91px 다).
            그래도 모자라서 컨테이너 `overflow-auto` 가 가로 스크롤로 덮었다.
            지금은 라벨이 제 줄을 쓰고(잘리지 않고 줄바꿈), 금액은 아랫줄에서 오른쪽 정렬하며
            폭이 모자라면 `flex-wrap` 이 손익을 또 아랫줄로 내린다. 숫자 중간은 절대 안 끊는다.
            ★높이도 `rem` 이다 — `180px` 고정이면 큰글씨에서 보이는 조각 수가 줄었다★
            행 높이는 전부 rem 이다(`py-1` 0.5rem + 라벨 줄 `leading-snug` 1.375×0.75rem +
            금액 줄 `text-xxs` lineHeight 1.05rem + `space-y-1.5` 0.375rem ≈ **2.96rem**).
            상자만 `180px` 고정이면 100% 에서 180/47.3 ≈ **3.8줄**이 보이는데
            145%(root 23.2px)에서는 행이 68.6px 이 되어 **2.6줄**로 줄고 나머지가 스크롤 뒤로 숨는다.
            → `11.25rem`(= 100% 에서 정확히 180px, 145% 에서 261px)이라 배율이 올라가도
            보이는 조각 수가 **3.8줄 그대로**다. 기본 100% 화면은 한 픽셀도 안 바뀐다.
            도넛 `size = 176`(위)은 SVG 좌표계라 같이 안 건드린다 — 큰글씨에서는 범례 상자가
            도넛보다 높아지지만 `items-center` 라 도넛이 세로 가운데에 서고, 패널을 감싼
            `UnifiedDashboard` 의 `minHeight: 232` 는 하한이라 커지는 것을 막지 않는다
            (바깥 `h-full overflow-auto` 가 받는다). */}
        <div className="flex-1 space-y-1.5 min-w-0 max-h-[11.25rem] overflow-y-auto">
          {data.map((s) => {
            const active = hover === s.key
            return (
              <div
                key={s.key}
                className={`text-xxs rounded px-1.5 py-1 transition-colors ${active ? 'bg-navy-800' : ''}`}
                onMouseEnter={() => setHover(s.key)}
                onMouseLeave={() => setHover(null)}
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0 mt-1" style={{ backgroundColor: s.color }} />
                  <span className="text-slate-300 min-w-0 break-words leading-snug" title={s.label}>{s.label}</span>
                  <span className="text-slate-500 font-mono shrink-0 ml-auto whitespace-nowrap">{s.pct.toFixed(1)}%</span>
                </div>
                <div className="flex items-baseline justify-end gap-2 flex-wrap pl-4">
                  <span className="text-slate-200 font-mono whitespace-nowrap">{won(s.value, currency)}</span>
                  {pnlWonText(s.pnl, currency) && (
                    <span className={`font-mono whitespace-nowrap ${s.pnl > 0 ? 'text-profit' : 'text-loss'}`}>
                      {pnlWonText(s.pnl, currency)}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {footNote && (
        <div className="mt-2 pt-2 border-t border-navy-800 text-xxs text-slate-400/80 leading-snug">
          {footNote}
        </div>
      )}
    </div>
  )
}
