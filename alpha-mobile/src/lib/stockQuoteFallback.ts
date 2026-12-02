// 국내주식 시세 — 호가가 막혀도 값이 남게 하는 판정 (2026-09-07)
//
// ★왜 이 파일이 생겼나★ 폰 시세 탭의 국내주식 갈래는 **현재가를 호가 라우트에서**
// 가져온다(`/api/market/orderbook/{code}` 의 `current_price`). 그래서 호가가 한 번
// 막히면 예외가 `tick()` 까지 올라가 `status='error'` 가 되고, 일봉으로 이미 받아 둔
// 시가·고가·저가·거래량·전일종가까지 화면에서 통째로 사라졌다 — 배지는 「시세 연결
// 실패」, 가격은 `—`. 코인 갈래는 호가를 **부가 정보**로 보고 시세를 살려 두는데
// (`useLivePrice` 코인 try/catch) 국내주식만 달랐다.
//
// ★그렇다고 없는 현재가를 지어내지 않는다(§178)★ 호가가 없으면 그 순간의 체결가를
// 우리는 모른다. 대신할 수 있는 **실제로 받은 값**은 일봉의 «오늘 행» 종가 하나뿐이고,
// 그건 실시간 값이 아니다. 그래서 이 파일은 두 가지만 정한다:
//   ① 오늘 행이 쓸 만한가 (`dailyFallbackPrice` — 없으면 null → 화면은 실패로 간다)
//   ② 현재가 하나로 시세 필드를 어떻게 채우는가 (`stockQuotePatch` — 성공/대체 공용)
// ②를 한 벌로 두는 이유: 같은 종목의 등락 계산이 «호가가 살았을 때» 와 «막혔을 때»
// 서로 다르면, 고객은 호가가 끊길 때마다 등락률이 튀는 것을 본다.
//
// 대체 값을 쓸 때 화면이 「실시세」라고 말하면 안 된다 — 그 표시는 `useLivePrice` 의
// `priceSource` 와 `orderbookFailNote.orderbookEmptyHint` 가 맡는다.

/** 백엔드 `/api/market/chart` 의 일봉 한 행 중 이 판정이 쓰는 부분. */
export interface DailyCandleLike {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** 시세 store 에 얹을 필드 묶음. `undefined` 는 «모른다» 를 뜻한다. */
export interface StockQuotePatch {
  price: number;
  change: number;
  changePct: number;
  volume: number;
  open?: number;
  high?: number;
  low?: number;
  base?: number;
}

/**
 * 호가가 막혔을 때 현재가를 대신할 **일봉 오늘 행의 종가**.
 *
 * 오늘 행이 없으면(장 시작 전·휴장·데이터 지연) `null` 이다 — 어제 종가를 오늘
 * 현재가라고 말하지 않는다. 0 이하·NaN 도 `null` 이다(값을 받은 적 없는 것과 같다).
 */
export function dailyFallbackPrice(today: DailyCandleLike | undefined): number | null {
  const c = today?.close;
  if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) return null;
  return c;
}

/**
 * 현재가 하나 + 일봉(전일종가·오늘 행)으로 시세 필드를 만든다.
 * 호가가 살았을 때와 막혔을 때가 **같은 규칙**을 쓴다.
 *
 * 전일종가를 모르면(0) 등락은 0 이고 기준가는 `undefined` — 추정하지 않는다.
 */
export function stockQuotePatch(
  price: number,
  prevClose: number,
  today: DailyCandleLike | undefined,
): StockQuotePatch {
  const prev = prevClose > 0 ? prevClose : 0;
  const change = prev ? price - prev : 0;
  return {
    price,
    change: Math.round(change),
    changePct: prev ? (change / prev) * 100 : 0,
    volume: today?.volume ?? 0,
    open: today?.open,
    high: today?.high,
    low: today?.low,
    base: prev || undefined,
  };
}
