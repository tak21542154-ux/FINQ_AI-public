// 폰 호가 빈상태의 둘째 줄 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ 시세 탭 > 호가에서 호가를 못 받으면 폰은 사유와 무관하게
// "실시간 호가 데이터 없음 / 호가는 준비 중입니다." 한 마디만 했다.
// 그런데 백엔드는 이미 왜 못 받았는지를 503 본문 `detail` 로 말하고 있다
// (`crypto.py` `_orderbook_unavailable` — 상장 폐지 / HTTP 429 / 타임아웃 / 빈 호가).
// '준비 중' 은 그 사유들 중 어느 것도 아니다 — 상장 폐지된 종목을 기다리게 만들고,
// 요청 제한에 걸린 고객에게 아직 안 만든 기능이라고 말한다(§178).
//
// PC 는 `orderbookFailText.ts` 한 벌로 이미 사유를 찍는다. 폰은 그 사유를 버리고 있었다.
//
// ★사유를 해석하지 않는다★ 문자열을 파싱해 '기다리면 풀린다/아니다' 를 추측하지
// 않는다. 백엔드가 사유 **코드**를 실어 보내기 전까지는 받은 말을 그대로 전한다.

import { NETWORK_FAIL_TEXT, isNetworkFailMessage } from './apiErrorText';

/** 호가 소스가 아직 없는 갈래(국내주식)의 기존 문구 — 사유를 모를 때 그대로 쓴다. */
export const STOCK_ORDERBOOK_HINT = '호가 소스 미연결 — 현재가는 실시세로 표시 중입니다.';

/** 그 밖의 갈래(코인·선물·현물)의 기존 문구. */
export const DEFAULT_ORDERBOOK_HINT = '호가는 준비 중입니다. 현재가는 실시세로 표시 중입니다.';

/** 사유 뒤에 잇는 꼬리 — 이 빈상태는 티커가 성공했을 때만 뜨므로 참이다. */
const PRICE_TAIL = '현재가는 실시세로 표시 중입니다.';

/**
 * 국내주식은 **현재가도 호가 라우트에서** 온다. 그게 막히면 일봉 오늘 행의 종가로
 * 대신 채우는데(`lib/stockQuoteFallback`), 그때 위 꼬리를 붙이면 지연된 값을
 * 「실시세」라고 말하는 것이 된다(§178).
 */
const DAILY_PRICE_TAIL = '현재가는 일봉 종가로 대신 표시 중입니다 — 실시간 값이 아닙니다.';

/**
 * 해외주식은 «대체» 가 아니라 **원래 그 값이 실시간이 아닐 수 있다**(장마감 최근가 ·
 * 일봉 폴백 — `lib/usStockQuote`). 그때는 위 꼬리(「대신 표시 중」)가 맞지 않는다 —
 * 무엇으로 대체한 게 아니라 그 갈래가 주는 값이 그것이다.
 */
const DELAYED_PRICE_TAIL = '현재가는 실시간 값이 아닙니다.';

/** 현재가를 어디서 얻었는가. 위 꼬리들이 여기서 갈린다. */
export type QuotePriceSource = 'realtime' | 'daily' | 'delayed';

/**
 * 호가 라우트가 **200 으로 답했는데 단계가 하나도 없을 때**. 소스가 막힌 게 아니라
 * 빈 채로 온 것이라 「미연결」이 아니다 — 글로벌 갈래(`lib/globalOrderbook`)가 이미
 * 쓰는 문장을 그대로 쓴다(문구를 두 벌로 두지 않는다).
 */
export const ORDERBOOK_EMPTY_NOTE = '거래소 호가가 비어 있습니다.';

/** 호가가 막혔는데 사유를 한 마디도 못 얻었을 때 — 아는 것 하나만 말한다. */
export const ORDERBOOK_FAILED_NOTE = '호가를 받지 못했습니다.';

/**
 * `api/client.ts` 가 만드는 `API Error: {status} — {detail}` 에서 **detail 만** 꺼낸다.
 *
 * ★이건 백엔드 사유를 해석하는 게 아니라 우리 클라이언트가 붙인 접두사를 떼는 것이다★
 * detail 안에도 ` — ` 가 들어 있으므로(`코인 호가 연결 안 됨 (업비트) — …`)
 * **맨 앞 구분자 하나만** 자른다.
 *
 * 사유가 없거나(네트워크 자체 실패 등) 형식이 다르면 `null` — 지어내지 않는다.
 */
export function apiErrorReason(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const m = /^API Error: \d{3}(?:\s+—\s+([\s\S]+))?$/.exec(msg.trim());
  if (!m) return null;
  const reason = (m[1] ?? '').trim();
  return reason || null;
}

/**
 * 호가 빈상태의 둘째 줄. 사유를 알면 **백엔드가 한 말 그대로** 전하고,
 * 모르면 기존 문구를 그대로 둔다(§178 — 모르는 것을 아는 척하지 않는다).
 */
export function orderbookEmptyHint(
  assetClass: string,
  reason: string | null,
  priceSource: QuotePriceSource = 'realtime',
): string {
  // ★현재가가 대체된 회차에는 꼬리가 바뀐다★ 「현재가는 실시세로 표시 중」은
  //   호가가 막혀 일봉 종가로 채운 화면에서는 거짓이다.
  const tail =
    priceSource === 'daily' ? DAILY_PRICE_TAIL
    : priceSource === 'delayed' ? DELAYED_PRICE_TAIL
    : PRICE_TAIL;
  if (reason) return `${reason} ${tail}`;
  // 사유를 모르지만 **호가가 막혔다는 것은 안다**(그래서 현재가가 대체됐다).
  // 이때 「호가 소스 미연결」이라 하면 아직 안 만든 기능처럼 읽힌다.
  if (priceSource === 'daily' || priceSource === 'delayed') {
    return `${ORDERBOOK_FAILED_NOTE} ${tail}`;
  }
  return assetClass === 'stock' ? STOCK_ORDERBOOK_HINT : DEFAULT_ORDERBOOK_HINT;
}

/**
 * 호가 실패 → 빈상태에 실을 사유. `useLivePrice` 가 부르는 자리는 여기 하나다.
 *
 * ★왜 `apiErrorReason` 만으로는 모자랐나(2026-09-07 실측)★
 * `apiErrorReason` 은 `API Error: {status}` 형식이 아니면 무조건 `null` 이다.
 * 그런데 **서버에 닿지도 못한 실패**(인터넷 끊김·DNS·서버 다운)에는 상태코드가
 * 없다 — React Native 가 던지는 말은 글자 그대로 `Network request failed` 다.
 * 그래서 `null` 로 떨어졌고, 화면은 「호가는 준비 중입니다」라고 말했다.
 * 영어가 새는 것보다 나쁘다 — **인터넷이 끊긴 것을 「아직 안 만든 기능」이라고**
 * 말하는 것이다(§178). 기다려도 안 되는 일을 기다리게 만든다.
 *
 * ★판정도 문장도 새로 짓지 않는다★ 서버에 닿았는지 여부는
 * `apiErrorText.isNetworkFailMessage` 한 벌이고, 그때 할 말도
 * `NETWORK_FAIL_TEXT` 한 벌이다(시세 빈상태·Alert 자리들과 같은 문장).
 *
 * ★`apiErrorReason` 자체는 안 건드린다★ 그 함수는 「백엔드가 준 사유」를 꺼내는
 * 것이고 `quoteFailNote` 가 그 뜻으로 쓰고 있다(거기는 네트워크 갈래를 이미
 * 따로 처리한다). 뜻을 넓히면 그쪽 갈래 순서가 조용히 바뀐다.
 */
export function orderbookFailReason(err: unknown): string | null {
  const reason = apiErrorReason(err);
  if (reason) return reason;
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return isNetworkFailMessage(msg) ? NETWORK_FAIL_TEXT : null;
}

/**
 * 호가 라우트가 **200 인데 단계가 0** 으로 왔을 때 화면에 적을 말.
 *
 * ★서버가 사유를 주면 그것을 쓴다(2026-09-17)★ 여태 이 자리는 사유와 무관하게
 * 「거래소 호가가 비어 있습니다」 한 마디였다. 그런데 국내주식 호가가 비는 이유는
 * 여러 가지다 — 장 마감 · 시세 키 미설정 · KIS 조회 거절 · 브릿지 없음.
 * 2026-09-17 09:04 **장중** 실측에서 이 화면은 「거래소 호가가 비어 있습니다」라고
 * 말했지만 진짜 이유는 「호가를 브릿지에서만 가져오는데 운영엔 브릿지가 없다」였다.
 * 고객도 우리도 그 말로는 알 수 없었다(§178).
 *
 * 이제 백엔드가 `orderbook_notice` 로 사유를 실어 보낸다 — 있으면 그대로 전한다.
 * ★해석하지 않는다★ 문자열을 보고 「기다리면 풀린다」를 추측하지 않는다.
 */
export function stockOrderbookEmptyNote(notice?: string | null): string {
  const t = (notice ?? '').trim();
  return t || ORDERBOOK_EMPTY_NOTE;
}
