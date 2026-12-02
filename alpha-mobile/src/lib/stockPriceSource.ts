/**
 * stockPriceSource(폰) — 국내주식 현재가가 **실시간 체결가인지 일봉 종가인지** 가르는
 * 판정 한 벌 (순수)
 *
 * ★왜 생겼나 — 2026-09-17 · 소스로 셌다 · 추측 0건★
 * 국내주식은 **현재가도 호가 라우트에서** 온다(`GET /api/market/orderbook/{code}`).
 * 그 라우트는 현재가를 두 곳에서 얻는다.
 *   ⑴ 키움 브리지가 준 체결가 — 방금 값이다.
 *   ⑵ 브리지가 없으면 **FinanceDataReader 일봉 종가**(`DataReader(code)` 의 `Close`)
 *      — 마지막 거래일 종가이지 지금 값이 아니다.
 * 그런데 `useLivePrice.ts` 는 이 라우트가 200 이기만 하면 **무조건**
 * `priceSource: 'realtime'` 을 세웠다. 그래서 시세 탭 머리에 초록 「실시세」 배지가
 * 붙었다 — **어제 종가 위에.** 브리지(윈도우 전용 프로세스)는 운영(AWS)에 영영 없으니
 * 클라우드 고객에게는 그게 **항상** 일어나는 일이었고, 고객은 그 값을 그대로 지정가에
 * 넣었다(`app/order.tsx` 가 시세 화면의 값을 씨앗으로 채운다).
 *
 * ★배지를 «떼는» 게 아니라 «가른다»★ 추측으로 배지를 없애면 브리지가 살아 있어
 * 진짜 실시세인 회까지 잃는다 — 사실보다 넓게 말하던 것을 사실보다 좁게 말하는 것으로
 * 바꾸는 셈이다(§178). 그래서 먼저 백엔드가 `price_source` 를 실어 보내게 하고
 * (`schemas.OrderbookResponse.price_source`), 화면은 **서버가 말해 준 회에만** 가른다.
 *
 * ★모르면 종전대로 둔다(§178)★ 이 칸이 없는 옛 서버(2026-09-17 현재 운영이 그렇다 —
 * `.ai-team/BACKLOG.md` ᵒᵇᵏ-a)를 만나면 `undefined` 다. 그때 「실시간 아님」이라고
 * 단정하면 **모르는 것을 아는 척** 하는 것이고, 브리지가 붙은 데스크톱 고객의 진짜
 * 실시세까지 경고를 뒤집어쓴다. 아는 회에만 말한다.
 *
 * ★'daily' 가 아니라 'delayed' 를 쓰는 이유★ 폰의 `'daily'` 는 **호가 호출이 실패해서**
 * 일봉으로 «대신 채운» 회의 어휘다(`lib/orderbookFailNote` 의 `DAILY_PRICE_TAIL` ·
 * `phoneOrderTarget` 의 「지금 호가를 받지 못해 … 대신 표시 중인 값」). 여기는 호출이
 * **성공한** 회다 — 호가는 KIS 로 멀쩡히 올 수도 있다. 그 회에 「호가를 받지 못했다」고
 * 하면 거짓이다. `'delayed'`(「그 갈래가 주는 값이 실시간이 아니다」)가 사실과 맞는다.
 */

import type { QuotePriceSource } from './orderbookFailNote';

/** 백엔드가 「브리지 체결가」라고 말할 때 쓰는 값. */
export const PRICE_SOURCE_BRIDGE = 'bridge';
/** 백엔드가 「FDR 일봉 종가」라고 말할 때 쓰는 값 — 실시간 값이 아니다. */
export const PRICE_SOURCE_FDR_DAILY = 'fdr_daily';

/**
 * 백엔드 `price_source` → 화면이 쓰는 어휘.
 *
 * - `'fdr_daily'` → `'delayed'` (초록 「실시세」를 달지 않는다)
 * - 그 밖의 모든 것(`'bridge'` · 모르는 문자열 · 빈 값 · 칸 자체가 없는 옛 서버)
 *   → `'realtime'` — 종전 동작. 모르는 것을 「실시간 아님」이라고 단정하지 않는다.
 */
export function stockPriceSource(raw?: string | null): QuotePriceSource {
  const v = typeof raw === 'string' ? raw.trim() : '';
  return v === PRICE_SOURCE_FDR_DAILY ? 'delayed' : 'realtime';
}
