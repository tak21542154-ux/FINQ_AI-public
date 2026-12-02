/**
 * indexQuoteState — 상태바의 KOSPI/KOSDAQ 이 **지금 시세인지** 를 판정한다.
 *
 * ★고객이 겪던 일★ 매매화면 맨 아래 상태바는 늘 켜져 있다. 거기 KOSPI 가
 * `3,210.55 ▲ 12.30`(초록)으로 떠 있으면 고객은 그것을 **지금 지수**로 읽는다.
 * 그런데 그 값이 지금 값이 아닌 경우가 둘 있었고, 화면은 둘 다 말하지 않았다.
 *
 *  (A) **서버가 이미 정직하게 말하고 있었는데 PC 가 버렸다.**
 *      `GET /api/market/indices` 는 조회에 실패하면 503 대신 마지막으로 성공한
 *      정규장 스냅샷을 돌려주고 `stale: true` 를 붙인다
 *      (`alpha-backend/app/api/routes/market.py:140`, 스키마 `schemas.py:157`).
 *      그런데 데스크톱 타입(`MarketIndicesResponse`)에 그 필드가 **아예 없어서**
 *      `stale` 이 파싱 단계에서 사라졌다 — 휴장일·시세 장애 때 며칠 전 종가가
 *      장중 시세처럼 초록으로 떠 있었다.
 *  (B) **폴링이 실패하면 화면은 직전 값을 그대로 들고 있었다.**
 *      `StatusBar` 의 `catch` 는 주석대로 조용히 지나간다(가짜 값을 만들지
 *      않으려는 것 — 맞다). 하지만 이미 그려 둔 값은 지우지 않으니, 백엔드가
 *      죽은 뒤에도 마지막 값이 계속 '지금 지수' 로 남았다.
 *
 * ★값을 지우지 않는다★ 지우면 고객이 아무것도 못 본다. `sniperPanelState`·
 * `equityCurveNotice` 와 같은 한 벌로 — **값은 두고 '지금 값이 아니다' 만 말한다.**
 *
 * ★등락 색을 뗀다★ 이게 이 파일의 핵심이다. 낡은 값에 붙은 초록 ▲ 는 숫자보다
 * 강하게 "방금 올랐다" 고 말한다. 지금 움직임이 아닌 값에는 색을 쓰지 않는다.
 *
 * ★서버 시각을 화면에 찍지 않는다(§178)★ `updated_at` 은 백엔드가
 * `datetime.now().isoformat()` 으로 만든 **타임존 없는** 문자열이라
 * (`market.py:127`) PC 에서 파싱하면 서버 타임존에 따라 몇 시간씩 어긋난다.
 * 어긋난 시각은 없는 것보다 나쁘다 — 그래서 시각은 만들지 않고, 지금 값이
 * 아니라는 **사실**만 낸다.
 */

/** 상태바가 지수 한 벌을 그릴 때 필요한 판정. */
export type IndexQuoteView = {
  /** 지금 시세인가. false 면 값은 있으나 최종 스냅샷이다. */
  live: boolean
  /** 값 옆에 붙일 짧은 표식. 지금 시세면 `null`(장중 화면은 종전과 같다). */
  badge: string | null
  /** 표식 툴팁 — 왜 지금 값이 아닌지. `badge` 가 null 이면 null. */
  title: string | null
}

/** 지금 시세일 때 — 화면은 종전과 한 픽셀도 다르지 않다. */
const LIVE: IndexQuoteView = { live: true, badge: null, title: null }

/** 서버가 마지막 정규장 종가를 대신 보냈다(`stale: true`). */
export const INDEX_STALE_SERVER =
  '지수 시세를 실시간으로 받지 못해 마지막 정규장 종가를 보여줍니다 — 지금 값이 아닙니다.'

/** PC 가 갱신에 실패해 직전 값을 들고 있다. */
export const INDEX_STALE_FETCH =
  '지수 시세를 갱신하지 못했습니다 — 마지막으로 받은 값이며 지금 값이 아닙니다.'

export type IndexQuoteInput = {
  /** 화면에 그릴 값이 하나라도 있나. 없으면 상태바는 종전대로 `--` 를 낸다. */
  hasQuote: boolean
  /** 서버 응답의 `stale`. 모르면 undefined — 모르는 것을 참으로 치지 않는다. */
  serverStale?: boolean | null
  /** 마지막 폴링이 실패했나(응답 없음·예외 포함). */
  fetchFailed?: boolean
}

/**
 * 상태바 지수 한 벌의 표시 상태를 정한다.
 *
 * ★값이 없으면 아무 말도 안 한다★ 아직 한 번도 못 받은 화면은 `--` 만 떠 있고
 * 거기에 '낡았다' 를 붙이면 없는 값을 있는 것처럼 말하는 셈이 된다.
 * ★서버가 말한 것이 우선★ 서버는 무엇으로 답했는지 알고, PC 는 못 받았다는
 * 것만 안다. 둘 다 걸리면 더 구체적인 서버 쪽 사유를 낸다.
 */
export function indexQuoteView(input: IndexQuoteInput): IndexQuoteView {
  if (!input.hasQuote) return LIVE
  if (input.serverStale === true) {
    return { live: false, badge: '최종', title: INDEX_STALE_SERVER }
  }
  if (input.fetchFailed) {
    return { live: false, badge: '최종', title: INDEX_STALE_FETCH }
  }
  return LIVE
}
