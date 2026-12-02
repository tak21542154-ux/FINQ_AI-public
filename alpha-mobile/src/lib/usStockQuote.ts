// 폰 시세 탭 — 해외주식(`us_stock`) 갈래 판정 (2026-09-07)
//
// ★왜 이 파일이 생겼나★ `useLivePrice` 는 해외주식을 `status='unsupported'` 로 잘라
// 「해외주식 시세 준비 중」 빈 화면만 보여 줬다(그 파일 13행 주석: "백엔드 시세 소스 없음").
// 그 말이 지금은 사실이 아니다 — 백엔드에 `GET /api/market/quote?asset=us_stock&symbol=…`
// 가 있고(`app/api/routes/market_dashboard.py:498`) Yahoo v8 근실시간 → FDR 일봉 폴백으로
// 실제로 값을 준다. 종목 검색에는 해외주식이 40여 종 떠 있어 고객이 고를 수는 있고,
// 고르면 값이 있는데도 '준비 중' 이었다(코인 현물이 2026-08-28 에 겪은 것과 같은 자리).
//
// ★같은 200 이라도 셋이 다르다 — 뭉뚱그리지 않는다(§178)★
//   source 'yahoo' + marketState REGULAR/PRE/POST… → 실시간 근사
//   source 'yahoo' + CLOSED(그 밖)                 → 장마감 최근가 (실시간 아님)
//   source 'fdr_daily'                             → 일봉 종가    (실시간 아님)
// 배지가 이 셋을 가르지 않으면 고객은 장 마감 가격을 지금 값으로 읽고 그대로 주문을 건다.
//
// ★통화를 밝힌다★ 이 화면의 현재가 칸에는 단위가 없다(국내주식은 원이 함축된다).
// 해외주식 241.5 를 원으로 읽지 않도록 출처 배지에 `USD` 를 함께 적는다 —
// 자산군 통화는 이미 `api/client.ts` 의 `PAPER_MARKET_META.us_stock.currency` 가
// 'USD' 로 못박아 둔 사실이고, 여기서 새로 정하는 값이 아니다.

import type { QuotePriceSource } from './orderbookFailNote';

/** `/api/market/quote?asset=us_stock` 응답에서 이 판정이 보는 칸만. */
export interface UsQuoteResp {
  symbol?: string | null;
  name?: string | null;
  price?: number | null;
  change_pct?: number | null;
  volume?: number | null;
  source?: string | null;
  market_state?: string | null;
  notice?: string | null;
}

export type UsQuoteVerdict =
  | {
      ok: true;
      price: number;
      change: number;
      changePct: number;
      /** 모르면 0 — 화면(`formatVolumeText`)이 0 을 '-' 로 그린다(거래량 0 이 아니다). */
      volume: number;
      priceSource: QuotePriceSource;
      /** 출처 배지 한 줄. 통화와 어디서 온 값인지. */
      priceNote: string;
    }
  | { ok: false; reason: string };

/** 해외주식에는 호가 라우트가 없다(백엔드 grep 0건) — 없는 것을 '준비 중' 이라 하지 않는다. */
export const US_ORDERBOOK_NOTE = '해외주식은 호가 소스가 없습니다 — 현재가만 표시합니다.';

/** 백엔드가 사유를 한 마디도 안 줬을 때 아는 것 하나만. */
export const US_QUOTE_FAIL_NOTE = '해외주식 시세를 받지 못했습니다.';

// 백엔드 `_YAHOO_LIVE_STATES` 와 같은 집합(`market_dashboard.py:70`). 여기가 갈리면
// 같은 응답을 서버는 '실시간 근사' 라 하고 화면은 '장마감' 이라 하게 된다.
const LIVE_STATES = new Set(['REGULAR', 'PRE', 'POST', 'PREPRE', 'POSTPOST']);

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function fin(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * 응답 하나를 화면에 쓸 수 있는 값으로 판정한다.
 *
 * ★모르면 그리지 않는다(§178)★
 * · 물어본 종목과 다른 종목이 오면 안 쓴다 — AAPL 자리에 MSFT 가격이 서면
 *   고객은 그 가격으로 AAPL 지정가를 낸다.
 * · `price` 가 없거나 0 이하면 백엔드가 준 사유를 그대로 전한다.
 * · `change_pct` 가 없으면 **가격도 안 쓴다.** 등락을 0 으로 채우면 화면이
 *   「보합」이라고 말하게 되는데, 그건 잰 값이 아니라 지어낸 값이다.
 *   (백엔드는 둘을 같은 계산에서 함께 내므로 정상 응답에는 늘 함께 있다.)
 */
export function judgeUsQuote(
  requested: string,
  resp: UsQuoteResp | null | undefined,
): UsQuoteVerdict {
  if (!resp) return { ok: false, reason: US_QUOTE_FAIL_NOTE };

  const want = str(requested).toUpperCase();
  const got = str(resp.symbol).toUpperCase();
  if (want !== '' && got !== '' && got !== want) {
    return {
      ok: false,
      reason: `요청한 종목(${want})과 다른 종목(${got})의 시세가 왔습니다 — 표시하지 않습니다.`,
    };
  }

  const notice = str(resp.notice);
  const price = fin(resp.price);
  if (price === null || price <= 0) {
    return { ok: false, reason: notice || US_QUOTE_FAIL_NOTE };
  }
  const pct = fin(resp.change_pct);
  if (pct === null) {
    return { ok: false, reason: notice || '해외주식 등락률을 받지 못했습니다.' };
  }

  // 전일종가를 되짚어 대비를 만든다 — 코인 갈래(`useLivePrice`)와 같은 규칙이다.
  // 규칙이 갈리면 같은 값에서 등락 금액이 자산군마다 달라진다.
  const prevClose = pct > -100 ? price / (1 + pct / 100) : 0;
  const rawChange = prevClose ? price - prevClose : 0;
  const change = price >= 1000 ? Math.round(rawChange) : Math.round(rawChange * 100) / 100;

  const source = str(resp.source).toLowerCase();
  const live = source === 'yahoo' && LIVE_STATES.has(str(resp.market_state).toUpperCase());
  const priceNote =
    live ? 'USD · 실시간 근사(Yahoo Finance)'
    : source === 'yahoo' ? 'USD · 장마감 최근가(Yahoo Finance)'
    : 'USD · 일봉 종가 · 실시간 아님';

  return {
    ok: true,
    price,
    change,
    changePct: pct,
    volume: fin(resp.volume) ?? 0,
    priceSource: live ? 'realtime' : 'delayed',
    priceNote,
  };
}
