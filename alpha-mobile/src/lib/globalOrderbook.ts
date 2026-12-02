// 글로벌 코인(USDT 마켓) 호가 — 폰 (2026-09-07)
//
// ★왜 이 파일이 생겼나 — 실측, 추측 0건★
// 폰 시세 탭에서 **코인 선물·현물**을 고르면 호가 자리가 늘 비어 있고
// 「호가는 준비 중입니다.」 한 마디였다. 소스로 세어 보니:
//   · `useLivePrice.fetchFuturesQuote`/`fetchSpotQuote` 는 티커만 부르고
//     `setAsks([]) / setBids([]) / setOrderbookNote(null)` 로 끝났다.
//     즉 **호가를 물어본 적이 아예 없다.**
//   · 그런데 백엔드에는 `GET /api/futures/orderbook/{symbol}` 이 **있다**
//     (`app/api/routes/futures.py:298`, 공개 ccxt 실호가 전용).
//   · 데스크톱은 그 라우트를 이미 쓴다(`src/api/coinmarket.ts`
//     `fetchGlobalOrderbookResult`) — PC 에서는 보이는 호가가 폰에만 없었다.
// 「준비 중」은 **아직 안 만든 기능**이라는 뜻이다. 만들어져 있고 PC 에서 돌아가는
// 것을 그렇게 말하면 고객은 기다린다(§178). 이 파일은 폰이 그 호가를 실제로
// 받게 하고, 못 받았을 때 **무엇 때문인지**를 한 줄로 말하게 한다.
//
// ★가짜 호가를 만들지 않는다★ 백엔드는 실패해도 200 + `source:'none'` + 빈 배열을
// 준다. 걸러 내지 않으면 화면이 '0단계 호가' 를 실호가처럼 그린다.
// ★다른 시장 값을 이 자리에 그리지 않는다★ 현물 라벨 아래 선물 매도벽을 그리면
// 고객이 그 가격에 주문을 건다(`market_type_for` 실측 근거 — 현물/선물 가격이 다르다).

import { orderbookFailReason } from './orderbookFailNote';

export interface GlobalOrderbookLevel { price: number; quantity: number }

/** `/api/futures/orderbook` 응답 계약 — 실패해도 200 이라 `source`/`reason` 이 핵심이다. */
export interface GlobalOrderbookResp {
  exchange?: string;
  symbol?: string;
  market_type?: string;
  source?: string;
  reason?: string;
  asks?: GlobalOrderbookLevel[];
  bids?: GlobalOrderbookLevel[];
}

export interface GlobalOrderbookRow { price: number; qty: number }

export type GlobalOrderbookVerdict =
  | { ok: true; asks: GlobalOrderbookRow[]; bids: GlobalOrderbookRow[] }
  /** 그릴 수 없다 — `note` 는 호가 빈상태 둘째 줄에 **그대로** 실린다(꼬리는 화면이 붙인다). */
  | { ok: false; note: string };

/** 라우트가 없는 서버(옛 빌드)일 때 할 말 — 기다려도 안 풀린다고 정직하게 적는다. */
export const ORDERBOOK_NOT_DEPLOYED_TEXT =
  '호가를 서버가 아직 제공하지 않습니다. 서버 업데이트가 필요합니다.';

const MARKET_LABEL: Record<string, string> = { spot: '현물', future: '무기한 선물' };

function marketLabel(v?: string | null): string {
  if (!v) return '알 수 없는 시장';
  return MARKET_LABEL[v] ?? v;
}

/**
 * ccxt 통일 심볼 → 물어본 시장. 백엔드(`futures.py:market_type_for`)와 **같은 잣대**다 —
 * 콜론이 있으면 무기한 선물, 없으면 현물.
 */
export function expectedMarketType(ccxtSymbol: string): 'spot' | 'future' {
  return ccxtSymbol.includes(':') ? 'future' : 'spot';
}

function toRows(levels?: GlobalOrderbookLevel[]): GlobalOrderbookRow[] {
  return (levels ?? [])
    .filter((l) => l && typeof l.price === 'number' && l.price > 0)
    .map((l) => ({ price: l.price, qty: l.quantity }));
}

/**
 * 응답을 그려도 되는지 판정한다(순수 함수 — 네트워크 없음).
 *
 * ★사유를 지어내지 않는다★ 거래소가 호가를 안 줬을 때는 백엔드가 실어 보낸
 * `reason` 이 이긴다. 그것이 없을 때만 우리 문장을 쓴다.
 */
export function judgeGlobalOrderbook(
  ccxtSymbol: string,
  resp: GlobalOrderbookResp | null | undefined,
): GlobalOrderbookVerdict {
  if (!resp) return { ok: false, note: '호가 응답을 읽지 못했습니다.' };
  if (resp.source !== 'public') {
    const reason = (resp.reason ?? '').trim();
    return { ok: false, note: reason || '거래소 공개 호가를 받지 못했습니다.' };
  }
  const want = expectedMarketType(ccxtSymbol);
  if (resp.market_type && resp.market_type !== want) {
    return {
      ok: false,
      note: `서버가 ${marketLabel(resp.market_type)} 호가를 보내 표시하지 않았습니다.`
        + ' 서버 업데이트가 필요합니다.',
    };
  }
  const asks = toRows(resp.asks);
  const bids = toRows(resp.bids);
  if (!asks.length && !bids.length) {
    return { ok: false, note: '거래소 호가가 비어 있습니다.' };
  }
  return { ok: true, asks, bids };
}

/**
 * 호가 요청이 **던졌을 때** 빈상태에 실을 사유.
 *
 * ★404 를 따로 잡는 이유★ 이 라우트가 없는 옛 서버는 FastAPI 기본 404
 * (`{"detail":"Not Found"}`)를 준다 — 그대로 흘리면 화면에 **영어 "Not Found"**
 * 가 뜬다(㉠ 걷이가 지우고 있는 바로 그것). 그리고 그건 '잠시 후 재시도' 로도
 * 안 풀린다 — 서버가 갱신되어야 한다. 그 둘을 한 문장으로 말한다.
 *
 * 그 밖의 실패(서버가 준 사유 · 서버에 닿지 못함)는 **한 벌뿐인 규칙**
 * `orderbookFailNote.orderbookFailReason` 이 그대로 판정한다 — 문구를 베끼지 않는다.
 */
export function globalOrderbookFailNote(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/^API Error: 404\b/.test(msg.trim())) return ORDERBOOK_NOT_DEPLOYED_TEXT;
  return orderbookFailReason(err);
}
