// 폰 관심종목 목록 — 글로벌 현물·선물 줄 (2026-09-07, 조각 ㉠-10)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// 관심종목 탭(`app/(tabs)/info.tsx`)은 줄마다 `/api/market/quote` 로 실시세를
// 다시 받는데, 그 라우트가 받는 자산군은 `kr_stock`·`us_stock`·`coin` 셋뿐이다
// (`market_dashboard.py:500` 의 pattern). 그래서 글로벌 현물·선물을 담아 둔 줄은
// **「이 자산군은 시세 갱신을 지원하지 않습니다」** 로 남았다.
//
// 그런데 그 말이 사실이 아니었다 — **시세 탭은 그 둘을 이미 그린다.**
// `useLivePrice` 가 `/api/futures/ticker/{symbol}?exchange=…` 로 받아 온다
// (조각 ㉠-7). 소스가 없는 게 아니라 **이 목록이 안 물어봤다.**
//
// ★그 라우트는 그냥 끼울 수 없다★ 두 가지가 붙어 있다.
//   ① 거래소 후보 체인 — 바이낸스가 500 을 내는 날이 있어 OKX 로 넘어간다
//      (`lib/quoteExchange` 의 실측 근거 참고). 값을 준 거래소를 화면이 적어야 한다.
//   ② `market_type` 검증 — 백엔드는 **콜론 유무로 시장을 고른다**. 현물을 물었는데
//      선물 값이 오면 현물 라벨 아래 선물 가격이 선다(`9d619f88` 이 없앤 거짓).
// 이 파일은 그 판정을 순수 함수로 들어낸다. 시세 탭과 관심종목이 **같은 잣대**를
// 쓰게 하려는 것이다 — 규칙을 두 벌 두면 같은 응답을 한쪽은 쓰고 한쪽은 버린다.
//
// ★통화를 밝힌다★ 이 목록의 「현재가」 칸에는 단위가 없다(국내주식은 원이
// 함축된다). 글로벌 코인은 USDT 마켓이라 `BTC/USDT` 의 63,000 이 원화 줄들
// 사이에서 **63,000원**으로 읽힌다 — 해외주식에서 고친 것과 같은 결함이다
// (조각 ㉠-9″). 거래대금도 원이 아니라 24시간 USDT 다.

import { toSpotCcxtSymbol } from './spotSymbol';
import { exchangeDisplayName } from './quoteExchange';
import type { WatchQuoteRow } from './watchlistQuoteRow';

/** 이 모듈이 다루는 자산군 — `store/selected` 의 `'spot' | 'futures'` 와 같다. */
export type GlobalWatchClass = 'spot' | 'futures';

/** `/api/futures/ticker/{symbol}` 응답 중 이 판정이 읽는 칸만. */
export interface GlobalTickerResp {
  exchange?: string | null;
  /** 'public'(실시세) | 'mock' — mock 은 절대 화면에 쓰지 않는다. */
  source?: string | null;
  /** 백엔드가 **실제로 읽은 시장**('spot' | 'future'). 옛 서버는 안 준다. */
  market_type?: string | null;
  ticker?: {
    last?: number | null;
    percentage?: number | null;
    quoteVolume?: number | null;
  } | null;
}

/**
 * 관심종목 줄에서 물어볼 ccxt 심볼.
 *
 * ★현물과 선물은 정확히 반대다★ 현물은 콜론이 **붙으면 안 되고**(`BTC/USDT`),
 * 무기한 선물은 **붙어야 한다**(`BTC/USDT:USDT`). 백엔드가 콜론 유무로 시장을
 * 고르기 때문이다. 무엇으로도 읽을 수 없으면 `null` — 심볼을 지어내 묻지 않는다.
 */
export function globalWatchSymbol(cls: GlobalWatchClass, code: string): string | null {
  // 저장본 코드가 `BTCUSDT`·`KRW-BTC` 로 들어와도 현물 심볼로 되돌려 놓고 시작한다.
  const spot = toSpotCcxtSymbol(code);
  if (!spot) return null;
  if (cls === 'spot') return spot;
  // 무기한 선물의 정산통화는 quote 와 같다(USDT 마켓).
  const quote = spot.slice(spot.indexOf('/') + 1);
  return quote ? `${spot}:${quote}` : null;
}

/**
 * 이 응답을 화면에 써도 되는가 — **시세 탭(`useLivePrice`)과 같은 잣대**다.
 *
 * · `source === 'public'` 인 것만 쓴다(mock 폴백은 화면에 절대 노출하지 않는다).
 * · 현물은 서버가 **'현물을 읽었다'고 밝힌** 응답만 쓴다. 옛 서버는 `market_type`
 *   이 없거나 'future' 로 오는데, 그때 값을 그리면 현물 라벨에 선물 가격이다.
 * · 선물 갈래는 `market_type` 을 요구하지 않는다 — 시세 탭이 그렇게 하고 있고,
 *   여기서만 더 조이면 같은 응답을 두 화면이 다르게 취급한다.
 */
export function acceptGlobalTicker(cls: GlobalWatchClass, resp: GlobalTickerResp | null | undefined): boolean {
  if (!resp || resp.source !== 'public') return false;
  if (cls === 'spot' && resp.market_type !== 'spot') return false;
  const last = resp.ticker?.last;
  return typeof last === 'number' && Number.isFinite(last);
}

/** 값을 하나도 못 그리는 줄. 사유만 남긴다(§178). */
const blank = (note: string): WatchQuoteRow => ({
  price: null, changePct: null, volume: null, note,
});

/** 후보 거래소를 다 두드려도 실시세가 없었을 때 그 줄에 적을 말. */
export const GLOBAL_WATCH_FAIL_NOTE = '실시세를 받지 못했습니다';

/**
 * 글로벌 현물·선물 한 줄.
 *
 * `resp` 는 `acceptGlobalTicker` 를 통과한 응답이어야 한다 — 통과하지 못한 것을
 * 넘겨도 값을 그리지 않고 사유만 남긴다(호출부가 잊어도 거짓이 새지 않게).
 */
export function globalWatchRow(
  cls: GlobalWatchClass,
  resp: GlobalTickerResp | null | undefined,
  exchange?: string | null,
): WatchQuoteRow {
  if (!acceptGlobalTicker(cls, resp)) return blank(GLOBAL_WATCH_FAIL_NOTE);
  const t = resp!.ticker!;
  const price = t.last as number;
  // 0 이하는 값이 아니다 — 「0 USDT」 는 지어낸 값이다.
  if (price <= 0) return blank(GLOBAL_WATCH_FAIL_NOTE);
  const pctRaw = t.percentage;
  const pct = typeof pctRaw === 'number' && Number.isFinite(pctRaw) ? pctRaw : null;
  const volRaw = t.quoteVolume;
  const vol = typeof volRaw === 'number' && Number.isFinite(volRaw) && volRaw > 0 ? volRaw : null;
  // ★값을 준 거래소를 그대로 적는다★ 종목 목록은 'Binance' 인데 값이 OKX 면
  //   라벨과 값이 갈린다 — 그것을 화면이 밝히게 한다(시세 탭과 같다).
  const ex = exchangeDisplayName(resp!.exchange || exchange);
  const parts = ['USDT', ex ? `${ex} 실시세` : '실시세'];
  // 거래대금 칸은 원이 아니다 — 코인(원화) 줄과 같은 칸에 서므로 단위를 밝힌다.
  if (vol != null) parts.push('거래대금 24h USDT');
  return { price, changePct: pct, volume: vol, sourceNote: parts.join(' · ') };
}
