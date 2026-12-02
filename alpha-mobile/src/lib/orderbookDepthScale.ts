/**
 * orderbookDepthScale.ts — 호가창 ★깊이 막대★ 가 ⟪무엇에 비례하는가⟫ 를 한 벌로 갖는다.
 * ★데스크톱 `alpha-desktop/src/lib/orderbookDepthScale.ts` 의 사본이다★ — RN 은 다른
 * 프로젝트의 소스를 import 할 수 없어 두 벌로 둔다. 갈라지지 않게
 * `scripts/check_qty_text_parity.py` 가 네 선언을 글자로 맞춰 본다(지우지 마라).
 *
 * ★왜 폰에도 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ 폰 호가창도 막대 기준을 ★`Math.max(1, ...allQty)`★ 로 잡고 있었다
 *     (`src/ui/OrderBookView.tsx:38`, 이 회차 전). 0 으로 나누기를 막으려고 넣은
 *     그 `1` 이 ★코인에서는 기준 자체★ 가 됐다 — 업비트 BTC 호가 한 칸은 흔히
 *     1 BTC 를 한참 밑돌아(0.00004509~1.5 · 2026-08-28 공개 API 실측), 보이는 줄 중
 *     가장 두꺼운 칸이 0.3 이면 막대 최대 폭이 ★30%★ 로 깎이고 0.03 이면 ★3%★ 다.
 *  ⑵ ★이 화면은 코인을 받는다★ `app/(tabs)/market.tsx:527` 의 `assetClass` 는
 *     `'crypto'` 를 갖고(`:175`·`:260`), 호가는 `useLivePrice` 가 백엔드 단계를
 *     `qty: l.quantity` 로 그대로 옮긴다(`src/hooks/useLivePrice.ts:310`·`:382`) —
 *     소수 잔량이 그대로 이 막대에 꽂혔다.
 *  ⑶ ★주식은 이 병에 걸리지 않았다★ 잔량이 주식수(≥1)라 `max(1, rows)` 와
 *     `max(rows)` 가 ★언제나 같은 값★ 이다. 그래서 기준을 바로잡아도 주식 호가창의
 *     그림은 ⟪최소 폭에 못 미치던 줄⟫ 말고는 바뀌지 않는다.
 *  ⑷ PC 두 자리(`09edb79a1`)와 웹(`40189cff3`)이 이미 같은 잣대로 닫혔다 —
 *     세 기기가 같은 호가를 다른 그림으로 그리지 않게 ★그 잣대를 그대로 빌려온다★.
 *
 * ★이 파일이 지키는 것★
 *  ⒜ 기준은 ⟪지금 보이는 줄들 중 가장 두꺼운 칸⟫ 이다 — 매도·매수를 ★함께★ 센다.
 *     한쪽만 기준으로 삼으면 양쪽 막대를 서로 견줄 수 없다.
 *  ⒝ ★있는 것이 0픽셀로 보이지 않게★ 잔량이 0 보다 크면 최소 폭을 준다 —
 *     ⟪아주 작지만 쌓인 칸⟫ 과 ⟪아무것도 없는 칸⟫ 이 같은 그림이면 안 된다.
 *  ⒞ ★모르는 값은 그리지 않는다★ 빈 문자열·`null`·객체는 `Number()` 가 `0` 으로
 *     바꿔 ⟪0 이 쌓여 있다⟫ 고 그릴 수 있어, 수로 단정하기 전에 가른다 → 0 폭.
 *  ⒟ ★막대 최대 폭은 부르는 쪽이 정한다★ 이 파일이 바꾸는 것은
 *     ⟪무엇에 비례하는가⟫ 하나다.
 *
 * ★줄 모양이 PC 와 다르다★ PC 호가창의 줄은 `{ price, volume }` 이고 폰은
 *   `{ price, qty }`(`OrderBookView.OrderBookRow`) 다. 셈을 한 벌로 두려고
 *   ★함수 쪽을 건드리지 않고★ 부르는 쪽에서 `{ volume: r.qty }` 로 옮긴다.
 */

/** 막대의 최소 폭(%). 잔량이 0 보다 큰 줄에만 쓴다(⒝). */
export const DEPTH_MIN_PCT = 2;

/** 한 줄이 들고 있는 잔량의 모양 — 두 호가창이 쓰는 `{ price, volume }` 이다. */
export interface DepthRow {
  volume?: unknown;
}

/** 잔량으로 읽을 수 있는 것만 수로 단다(⒞). */
function asVolume(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    return t ? Number(t) : Number.NaN;
  }
  return Number.NaN;
}

/**
 * 지금 그리는 줄들 중 ★가장 두꺼운 칸★ 의 잔량. 막대의 기준이다.
 * 줄이 0개거나 전부 읽을 수 없으면 `0` — 그 회에는 막대를 그리지 않는다.
 */
export function orderbookDepthMax(
  ...sides: Array<ReadonlyArray<DepthRow> | null | undefined>
): number {
  let max = 0;
  for (const side of sides) {
    for (const row of side ?? []) {
      const v = asVolume(row?.volume);
      if (Number.isFinite(v) && v > max) max = v;
    }
  }
  return max;
}

/**
 * 한 줄의 막대 폭(%). 기준(`max`)을 모르거나 잔량이 0 이면 ★0 폭★ 이다.
 * `maxPct` 는 부르는 쪽의 칸이 정한다(⒟).
 */
export function orderbookDepthPct(volume: unknown, max: unknown, maxPct = 100): number {
  const v = asVolume(volume);
  const m = asVolume(max);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (!Number.isFinite(m) || m <= 0) return 0;
  if (!Number.isFinite(maxPct) || maxPct <= 0) return 0;
  const pct = (v / m) * maxPct;
  if (!Number.isFinite(pct)) return 0;
  if (pct >= maxPct) return maxPct;
  return Math.max(Math.min(DEPTH_MIN_PCT, maxPct), Math.round(pct * 10) / 10);
}

/**
 * 막대 RN 스타일. ★왜 있는가(§178 · 2026-10-24 · PC `09edb79a1`가 같은 날 ⟪min-width
 * 1px⟫ 로 닫은 자리의 폰 쪽이다)★ `orderbookDepthPct` 의 %(⒝ 최소 2%)는 좁은 화면
 * 에서 RN 이 실제 기기 픽셀로 반올림할 때 0px 로 깎일 수 있다 — PC 와 같은 산술로,
 * 호가열 잔량 칸(≈31.25% 너비)이 140pt 아래면 2% 는 1pt 미만이다. `%` 값은 그대로
 * 두고(보통 폭에서는 종전과 한 픽셀도 같다) `minWidth: 1` 을 더해 ★실제로 그려지는
 * 하한★ 만 보장한다. RN 은 `minWidth` 가 숫자(dp)다 — PC 의 `'1px'` 문자열과 달리
 * 단위를 안 붙인다.
 */
export function orderbookDepthBarStyle(
  volume: unknown,
  max: unknown,
  maxPct = 100,
): { width: `${number}%`; minWidth?: number } {
  const pct = orderbookDepthPct(volume, max, maxPct);
  if (pct <= 0) return { width: '0%' };
  return { width: `${pct}%`, minWidth: 1 };
}

/**
 * 폰 호가창의 줄(`{ price, qty }`)을 이 파일의 줄 모양으로 옮긴다.
 *
 * ★사본이 아니다★ 위 네 선언은 PC 와 글자가 같아야 하는 한 벌이고, 이 한 줄은
 *   ⟪폰의 줄 이름이 다르다⟫ 는 사실만 흡수하는 폰 전용 어댑터다. 셈은 0줄 들어 있다.
 */
export function depthRowsFromQty(
  rows: ReadonlyArray<{ qty?: unknown }> | null | undefined,
): DepthRow[] {
  return (rows ?? []).map((r) => ({ volume: r?.qty }));
}
