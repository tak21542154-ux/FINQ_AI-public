/**
 * observedSpark.ts — 코인·선물 목록의 미니 추이선을 ⟪실제로 관측한 가격⟫ 으로만 세운다.
 *
 * ★왜 있는가(§178)★
 *  종전 두 화면은 `makeSpark(base, change)` 로 ⟪난수 14점⟫ 을 만들어 그 선을 그렸다 ::
 *   · `CryptoTrading.tsx:186` — 5초마다 오는 실시세에 난수선을 새로 붙여서, 같은 코인의
 *     「추이」 가 ★5초마다 다른 모양★ 이었다.
 *   · `FuturesTrading.tsx:135` — 첫 로드에 한 번 난수선을 만들고 그 뒤로 ★갱신하지 않아★,
 *     가격이 어떻게 움직여도 ★처음 그려진 난수 모양 그대로★ 남았다.
 *  타입 주석은 그 선을 「7일 미니 추이」 라고 적어 두었다 — 7일을 받아 본 적이 없다.
 *
 * 이 파일은 ⟪폴링이 가져온 실제 가격⟫ 만 쌓는다. 점이 2개 미만이면 선을 안 그린다
 * (`SparkLine` 이 이미 `data.length < 2` 에 `null` 을 낸다) — ⟪아직 못 봤다⟫ 를
 * 그림으로 메우지 않는다.
 */

/** 한 심볼에 쌓아 두는 관측점 수(5초 폴링이면 약 2분). */
export const SPARK_MAX_POINTS = 24;

export interface ObservedSparks {
  /** 어느 거래소·시장의 관측인가. 이 값이 바뀌면 ★섞지 않고 비운다★. */
  scope: string;
  /** 심볼 → 관측한 가격들(오래된 것이 앞). */
  series: Record<string, number[]>;
}

export const EMPTY_SPARKS: ObservedSparks = { scope: "", series: {} };

export interface PriceSample {
  symbol: string;
  price: unknown;
}

/**
 * 폴링 한 회가 가져온 시세를 쌓는다.
 *
 * ★지키는 것★
 *  · `scope` 가 달라지면(거래소 전환 등) ⟪다른 시장의 가격을 한 선에 섞지 않는다⟫.
 *  · 숫자가 아니거나 0 이하인 값은 ★관측이 아니다★ — 버린다(0 을 추이로 그리지 않는다).
 *  · 이번 회에 안 온 심볼의 관측은 ★지우지 않는다★(한 회 빠졌다고 본 것을 잊지 않는다).
 *  · 최근 `max` 개만 남긴다.
 */
export function appendObserved(
  prev: ObservedSparks,
  scope: string,
  samples: readonly PriceSample[],
  max: number = SPARK_MAX_POINTS,
): ObservedSparks {
  const base = prev.scope === scope ? prev.series : {};
  let changed = prev.scope !== scope;
  const series: Record<string, number[]> = { ...base };

  for (const s of samples) {
    if (typeof s.symbol !== "string" || s.symbol === "") continue;
    const p = s.price;
    if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) continue;
    const kept = series[s.symbol] ?? [];
    const next = kept.length >= max ? [...kept.slice(kept.length - max + 1), p] : [...kept, p];
    series[s.symbol] = next;
    changed = true;
  }

  if (!changed) return prev;
  return { scope, series };
}

/** 그 심볼의 관측선. 2점 미만이면 `undefined` — 화면이 ⟪선을 그리지 않는다⟫. */
export function observedSpark(sparks: ObservedSparks, symbol: string): number[] | undefined {
  const s = sparks.series[symbol];
  return s && s.length >= 2 ? s : undefined;
}
