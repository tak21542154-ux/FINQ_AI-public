// 폰 「시세」 탭 차트 서브탭의 실패 설명 줄 (2026-09-04, 조각 ㊳⁹)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/market.tsx` 의 `ChartSubtab` 은 `catch {` 로
//   예외를 **인자로 받지도 않았다**(`:170` `catch { if (!cancelled) setState('error') }`).
//   사유가 있는데 안 읽은 게 아니라 손에 쥐지도 않은 것이다 — 조각 ㊳⁸(등락 상위)·
//   ㋿¹⁴⁹(알림·감사로그)와 **같은 병**이다.
//   그래서 실패 화면(`:208~222`)이 갈래와 무관하게 고정 한 줄만 찍었다 —
//   「차트 데이터를 불러오지 못했습니다.」 + 재시도 버튼.
//
// 그런데 `src/api/client.ts` 가 던지는 값은 갈래를 들고 있고, 갈래마다 **고객이
// 할 일이 다르다**:
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패해 세션이 끊긴 뒤다. 연결은
//     됐다. **재시도를 눌러도 안 풀리고 다시 로그인해야 한다.**
//   · `API Error: {status} — {detail}`(`:173`) — 연결은 됐고 서버가 거절했다.
//     detail 은 백엔드가 고객에게 하라고 지은 말인데 버려지고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//     — 기다리면 풀린다.
// 확인 안 된 원인을 확인된 것처럼 말하지 않는다(§178).
//
// ★이 탭만의 사정 — 라우트가 둘이다★ 차트 서브탭은 자산군 셋을 그리는데 두드리는
// 곳이 갈린다(`/api/market/chart/{code}` · `/api/crypto/candles/{code}`).
// 어느 쪽이 막혔는지가 화면에 없으면 문의가 와도 갈리지 않는다.
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·알림·감사로그·등락 상위가 그것을 쓴다). 여기서 새로
// 짓는 것은 라우트 라벨 한 줄(`{자산군} 차트`)뿐이다. 새 표기 규칙 0개.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다.

import { quoteFailNote, quoteRouteLine, rawErrorText, type QuoteRoute } from './quoteFailNote';

/** 차트 서브탭이 실캔들을 그리는 자산군 — 나머지는 '준비 중' 빈상태로 빠진다. */
export type ChartAsset = 'stock' | 'us_stock' | 'crypto';

/**
 * 실패 화면의 첫 줄 — 종전 그대로다.
 *
 * ★여기는 안 바꾼다★ 「차트 데이터를 불러오지 못했습니다」는 어느 갈래에서도 참인
 * 관측 사실이라 이미 옳다(원인을 단정하지 않는다). 틀렸던 것은 **그 아래가
 * 아무 말도 없었다는 것**이다.
 */
export const CHART_FAIL_TITLE = '차트 데이터를 불러오지 못했습니다.';

/**
 * 마지막으로 두드린 라우트. 코드까지 넣는다 — 같은 자산군에서도 종목마다 갈린다.
 *
 * @param assetLabel 화면이 이미 쓰는 자산군 이름(`ASSET_LABEL`). 어휘를 두 벌로
 *   두지 않기 위해 부르는 쪽에서 그대로 받는다.
 */
export function chartRoute(asset: ChartAsset, code: string, assetLabel: string): QuoteRoute {
  return {
    label: `${assetLabel} 차트`,
    path: asset === 'crypto' ? `/api/crypto/candles/${code}` : `/api/market/chart/${code}`,
  };
}

/**
 * 실패 화면에서 제목 아래에 적을 사유 줄. **사유를 한 마디도 못 얻으면 `null`** —
 * 그때는 화면이 종전 그대로(제목 + 재시도 버튼) 남는다. 지어내지 않는다(§178).
 */
export function chartFailNote(
  asset: ChartAsset,
  code: string,
  assetLabel: string,
  err: unknown,
): string | null {
  // 던져진 값이 사람이 읽을 문자열을 한 자도 안 들고 있으면 할 말이 없다.
  // 라우트만 덩그러니 띄우는 것은 고객에게 아무 도움이 안 된다.
  if (!rawErrorText(err)) return null;
  return quoteFailNote(chartRoute(asset, code, assetLabel), err);
}

// ─────────────────────────────────────────────────────────────────────────────
// 조회는 **성공(200)** 했는데 캔들이 0줄인 회차 (2026-09-11, BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹‴)
//
// ★실측 — 추측 0건, 백엔드 소스로 셌다★ `/api/crypto/candles/{market}` 은 조회가
//   **실패해도 200 + 빈 리스트**를 준다(가짜 캔들 금지 §178): 업비트 갈래
//   `_fetch_upbit_candles` 가 예외·비200 에 `[]`(`crypto.py:1213`), 빗썸 갈래
//   `_fetch_bithumb_candles` 가 예외·비200·`status != "0000"` 에 `[]`(`:1231`),
//   코인원 갈래 `_fetch_coinone_candles` 가 예외·비200·`result != "success"` 에
//   `[]`. 그런데 `ChartSubtab` 은 그 200 을 성공으로 받아 `rows.length === 0` 이면
//   `empty` 로 갈라 **「차트 데이터가 없습니다」** 라고 적었다 —
//   **'못 받은 것'을 '없는 것'이라고 말한 것이다.** 게다가 그 빈상태에는
//   재시도 버튼이 없어, 거래소가 잠깐 막힌 고객은 되돌아올 길도 없었다.
//   같은 병을 코인 홈 시세 목록에서 걷어낸 것이 바로 앞 조각(`226f0bb7c`)이다.
//
// ★주식 둘은 건드리지 않는다★ `/api/market/chart/{code}` 가 200+0줄을 언제 주는지
//   이 회차는 **재지 않았다**(상장 전·거래정지처럼 진짜로 0줄인 길이 있을 수 있다).
//   재지 않은 것을 고치지 않는다 — 남은 조각으로 적어 둔다.
// ─────────────────────────────────────────────────────────────────────────────

/** 200 + 0줄이 뜻하는 것 — `absent`(정말 없다) · `no_source`(못 받았다). */
export type ChartEmptyMeaning = 'absent' | 'no_source';

/**
 * 0줄을 어느 쪽으로 읽을지(순수). 코인만 `no_source` 다 — 위 실측대로 코인
 * 캔들 라우트는 실패를 200+`[]` 로 덮기 때문이다.
 */
export function chartEmptyMeaning(asset: ChartAsset): ChartEmptyMeaning {
  return asset === 'crypto' ? 'no_source' : 'absent';
}

/** '못 받았다' 회차의 제목. 「불러오지 못했습니다」(예외 회차)와 갈라 적는다. */
export const CHART_NO_SOURCE_TITLE = '차트 데이터를 받지 못했습니다.';

/**
 * '못 받았다' 회차의 사유 줄.
 *
 * ★거래소를 지목하지 않는다(§178)★ 이 화면은 `/api/crypto/candles/{code}` 를
 * `exchange` 없이 부른다 — 서버가 기본값(업비트)으로 두는 것이지 **우리가 고른
 * 것이 아니다.** 빗썸만 연결한 고객에게 업비트를 탓하면 엄한 공지를 보러 간다
 * (`cryptoTickerNoSourceNote` 와 같은 판단).
 * 뒷말은 이 화면의 사정에 맞춘다 — 폰 코인 홈은 당겨서 다시 묻지만 여기는
 * **재시도 버튼**이 다시 묻는다. 안 하는 일을 한다고 적지 않는다.
 */
export function chartNoSourceHint(asset: ChartAsset, code: string, assetLabel: string): string {
  return [
    '거래소 공개 캔들이 비어 있습니다. 재시도를 눌러 주세요 — 차트가 없는 것이 아니라 받지 못한 것입니다.',
    quoteRouteLine(chartRoute(asset, code, assetLabel)),
  ].join('\n');
}
