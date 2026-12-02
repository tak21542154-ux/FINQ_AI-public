/**
 * orderbookDepthScale.ts — 호가창 ★깊이 막대★ 가 ⟪무엇에 비례하는가⟫ 를 한 벌로 갖는다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ PC 호가창 두 자리가 막대 기준을 ★`Math.max(1, ...잔량)`★ 으로 잡았다
 *     (`OrderBook.tsx:424` · `MultiOrderbook.tsx:393`). 0 으로 나누기를 막으려고
 *     넣은 그 `1` 이 ★코인에서는 기준 자체가 됐다★ — 업비트 BTC 호가 한 칸은 흔히
 *     1 BTC 를 한참 밑돌아(0.001~0.3), 보이는 줄 중 가장 두꺼운 칸이 0.3 이면
 *     막대 최대 폭이 ★30%★ 로 깎이고, 0.03 이면 ★3%★ 다. 잔량 칸은 호가열
 *     (`useLayoutStore` 프리셋 140~200px)의 31.25% ≈ 44~63px 라 3% 는 ★1~2px★ —
 *     ⟪눈에 0픽셀⟫ 이다. 즉 데이터처럼 보이는 그림이 아무것도 재지 않았다.
 *  ⑵ ★주식은 이 병에 걸리지 않았다★ 잔량이 주식수(≥1)라 `max(1, rows)` 와
 *     `max(rows)` 가 ★언제나 같은 값★ 이다. 그래서 기준을 바로잡아도
 *     주식 호가창의 그림은 ⟪한 픽셀도⟫ 바뀌지 않는다.
 *  ⑶ 웹(`alpha-web-trading/src/lib/orderbookDepth.ts`, `40189cff3`)이 같은 병을
 *     이미 같은 잣대로 고쳤다 — 세 기기가 같은 호가를 다른 그림으로 그리지 않게
 *     ★그 잣대를 그대로 빌려온다★(기준 = 보이는 줄들의 최댓값 · 0 보다 크면 최소 폭).
 *
 * ★이 파일이 지키는 것★
 *  ⒜ 기준은 ⟪지금 보이는 줄들 중 가장 두꺼운 칸⟫ 이다 — 매도·매수를 ★함께★ 센다.
 *     한쪽만 기준으로 삼으면 양쪽 막대를 서로 견줄 수 없다.
 *  ⒝ ★있는 것이 0픽셀로 보이지 않게★ 잔량이 0 보다 크면 최소 폭을 준다 —
 *     ⟪아주 작지만 쌓인 칸⟫ 과 ⟪아무것도 없는 칸⟫ 이 같은 그림이면 안 된다.
 *  ⒞ ★모르는 값은 그리지 않는다★ 빈 문자열·`null`·객체는 `Number()` 가 `0` 으로
 *     바꿔 ⟪0 이 쌓여 있다⟫ 고 그릴 수 있어, 수로 단정하기 전에 가른다 → 0 폭.
 *  ⒟ ★막대 최대 폭은 부르는 쪽이 정한다★ 두 호가창의 칸 모양이 달라서다
 *     (넓은 호가창은 자기 잔량 칸 안을 채우고, 멀티 호가창은 줄 배경을 채운다).
 *     이 파일이 바꾸는 것은 ⟪무엇에 비례하는가⟫ 하나다.
 */

/** 막대의 최소 폭(%). 잔량이 0 보다 큰 줄에만 쓴다(⒝). */
export const DEPTH_MIN_PCT = 2

/** 한 줄이 들고 있는 잔량의 모양 — 두 호가창이 쓰는 `{ price, volume }` 이다. */
export interface DepthRow {
  volume?: unknown
}

/** 잔량으로 읽을 수 있는 것만 수로 단다(⒞). */
function asVolume(raw: unknown): number {
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    const t = raw.trim()
    return t ? Number(t) : Number.NaN
  }
  return Number.NaN
}

/**
 * 지금 그리는 줄들 중 ★가장 두꺼운 칸★ 의 잔량. 막대의 기준이다.
 * 줄이 0개거나 전부 읽을 수 없으면 `0` — 그 회에는 막대를 그리지 않는다.
 */
export function orderbookDepthMax(
  ...sides: Array<ReadonlyArray<DepthRow> | null | undefined>
): number {
  let max = 0
  for (const side of sides) {
    for (const row of side ?? []) {
      const v = asVolume(row?.volume)
      if (Number.isFinite(v) && v > max) max = v
    }
  }
  return max
}

/**
 * 한 줄의 막대 폭(%). 기준(`max`)을 모르거나 잔량이 0 이면 ★0 폭★ 이다.
 * `maxPct` 는 부르는 쪽의 칸이 정한다(⒟).
 */
export function orderbookDepthPct(volume: unknown, max: unknown, maxPct = 100): number {
  const v = asVolume(volume)
  const m = asVolume(max)
  if (!Number.isFinite(v) || v <= 0) return 0
  if (!Number.isFinite(m) || m <= 0) return 0
  if (!Number.isFinite(maxPct) || maxPct <= 0) return 0
  const pct = (v / m) * maxPct
  if (!Number.isFinite(pct)) return 0
  if (pct >= maxPct) return maxPct
  return Math.max(Math.min(DEPTH_MIN_PCT, maxPct), Math.round(pct * 10) / 10)
}

/**
 * 막대 DOM 스타일. ★왜 있는가(§178 · 2026-10-24)★ `orderbookDepthPct` 의 %(⒝ 최소 2%)는
 * 좁은 패널에서 1px 미만으로 그려질 수 있다 — 호가열 최소 프리셋(140px) 의 잔량 칸
 * (31.25% ≈ 44px)에서 2% 는 ★0.9px★ 다. 브라우저가 서브픽셀을 반올림으로 지우면
 * ⟪쌓인 칸⟫ 이 ⟪빈 칸⟫ 과 같은 그림(0픽셀)이 된다 — ⒝ 가 지키려던 것이 그 경계에서
 * 다시 깨진다. `%` 값은 그대로 두고(그래서 보통 폭에서는 종전과 한 픽셀도 같다)
 * `min-width: 1px` 를 더해 ★실제로 그려지는 하한★ 만 보장한다.
 */
export function orderbookDepthBarStyle(
  volume: unknown,
  max: unknown,
  maxPct = 100,
): { width: string; minWidth?: string } {
  const pct = orderbookDepthPct(volume, max, maxPct)
  if (pct <= 0) return { width: '0%' }
  return { width: `${pct}%`, minWidth: '1px' }
}
