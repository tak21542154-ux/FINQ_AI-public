// 시장 개요 스트립 pill 의 전일대비 표기 — 값이 없을 때 화면을 죽이지 않는다.
//
// ★왜 있는가(2026-09-04 조각 ㋿¹⁰¹)★
//   `GET /api/market/overview` 의 `fx` 는 갈래가 둘이다
//   (`market_dashboard.py:198 _fetch_fx`):
//     1) FDR `USD/KRW` — 전일 종가가 있어 `change_pct` 를 낸다.
//     2) FDR 실패 → `fx_rate.get_usd_krw()` 폴백 — 값만 있고 `change_pct: None` 을 싣는다(:215).
//   그런데 프론트 타입은 `change_pct: number` 논널이었고(`backend.ts:2807`)
//   `InvestmentDashboard.tsx` 의 `fmtPct` 가 `pct.toFixed(2)` 를 곧바로 불렀다 →
//   2번 갈래가 오는 순간 렌더 도중 `Cannot read properties of null (reading 'toFixed')` 이
//   나고, 그 pill 하나가 아니라 **스트립 줄 전체**(코스피·코스닥·코인 4종·환율·기준시각)가
//   통째로 사라졌다. 환율은 못 구할 때가 있는 값이라(무료 소스 · 주말 · 네트워크) 도달한다.
//
// ★없는 값을 0 이라 쓰지 않는다(§178)★ `change_pct` 가 없으면 `+0.00%`(보합)로 찍지 않는다 —
//   그건 '전일과 같다' 는 집계 결과를 본 것처럼 읽힌다. 같은 저장소가 이미 쓰는 어휘
//   (`donutLegendText.ts` — 미상은 `—`)를 그대로 쓰고, 왜 없는지는 `title` 로 말한다.
//   ★값 자체는 지우지 않는다★ 환율 숫자는 2번 갈래에서도 참이므로 그대로 보인다.

export type OverviewPctTone = 'up' | 'down' | 'flat'

export interface OverviewPctView {
  known: boolean
  /** 화면에 찍을 문자열. 알면 `+1.23%`, 모르면 `—`. */
  text: string
  /** KRX 관례 — 상승 빨강 / 하락 파랑 / 보합·미상 회색. */
  tone: OverviewPctTone
  /** 미상일 때만 채운다(hover 로 이유를 읽는다). */
  title?: string
}

const UNKNOWN_TITLE = '전일대비를 구하지 못했습니다 (환율 값만 받았습니다)'

/** 전일대비(%) → 표기. `null`·`undefined`·`NaN`·`Infinity` 는 전부 '모른다'. */
export function overviewPctView(pct: number | null | undefined): OverviewPctView {
  if (pct == null || typeof pct !== 'number' || !Number.isFinite(pct)) {
    return { known: false, text: '—', tone: 'flat', title: UNKNOWN_TITLE }
  }
  const sign = pct > 0 ? '+' : ''
  return {
    known: true,
    text: `${sign}${pct.toFixed(2)}%`,
    tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
  }
}

/** tone → 기존 스트립이 쓰던 색 클래스(어휘를 새로 만들지 않는다). */
export function overviewPctClass(tone: OverviewPctTone): string {
  if (tone === 'up') return 'text-profit'
  if (tone === 'down') return 'text-loss'
  return 'text-slate-400'
}

// ── 값 자체가 «시세» 인지 (2026-09-04 조각 ㋿¹⁰²) ──────────────────────────────
//
// ★왜 있는가★ 위 2번 갈래의 `fx_rate.get_usd_krw()` 는 ENV → 캐시 → 외부 API →
//   **상수 폴백(`FALLBACK_RATES.USD_KRW = 1350.0`)** 순으로 값을 내는데, 네 갈래가
//   전부 같은 숫자 하나로 나왔다. 그래서 환율을 아무 데서도 못 구한 시간에도 스트립이
//   「원/달러 1,350.00」을 시세처럼 찍었다 — 그 1,350 은 «2026 평균치 근사» 라고
//   백엔드 주석에 적힌 하드코딩 상수이지 시세가 아니다(§178). 게다가 그 값이 캐시에
//   1시간 물리므로 한 번 실패하면 한 시간 내내 그렇게 나왔다.
//   이제 백엔드가 `source` 를 함께 싣는다(`market_dashboard.py _fetch_fx`).
//
// ★모르는 것은 모른다고 둔다★ `source` 가 아예 없으면(구버전 백엔드) 판정할 근거가
//   없으므로 **종전 그대로** 값을 보여 준다 — 없는 근거로 지우지 않는다.

/** 백엔드 `_fetch_fx` 가 싣는 출처. 구버전 백엔드는 아무것도 안 싣는다. */
export type OverviewValueSource = 'live' | 'cache' | 'env' | 'fallback' | (string & {})

export interface OverviewValueView {
  /** 이 숫자를 시세로 찍어도 되는가. */
  known: boolean
  /** 미상일 때만 채운다(hover 로 이유를 읽는다). */
  title?: string
}

const FALLBACK_TITLE =
  '환율 시세를 받지 못했습니다 — 표시할 실제 값이 없습니다 (기본 상수는 시세가 아니므로 찍지 않습니다)'

/** 출처 → 값 표기 판정. `fallback` 만 '시세 아님'. */
export function overviewValueView(source?: OverviewValueSource | null): OverviewValueView {
  if (source === 'fallback') return { known: false, title: FALLBACK_TITLE }
  return { known: true }
}
