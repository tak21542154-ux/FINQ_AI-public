// PC 「체결」 표가 **증권사가 준 첫 페이지뿐**이라는 사실을 말할지 판정하는 순수 함수.
//
// ★먼저 셌다 — PC 의 상한은 폰의 50 이 아니다★
// 폰은 우리 서버가 `EXECUTED_LIMIT = 50` 으로 자른다(`alpha-backend/app/api/routes/
// account.py:33`). PC 는 그 라우트를 아예 안 쓴다 — 키움 OCX 브리지 `/executions`
// (`bridge_server.py:694` `opt10076`)를 읽는다. 그 경로에는 우리가 정한 숫자가
// **한 곳도 없다**: 브리지는 `GetRepeatCnt` 가 준 줄을 통째로 캐시에 넣고
// (`bridge_server.py:420`, `slice` 0개), `useBridgePortfolio.ts:106` 도 자르지 않고,
// 표는 `orders.map(...)` 으로 전부 그린다(`PortfolioPanel.tsx:341`).
//
// ★그런데 잘린다★ 자르는 것은 증권사다. `_tr_request` 는
// `CommRqData(rqname, trcode, 0, screen)` — 연속조회 플래그가 **0** 이라 우리는
// 다음 페이지를 요구한 적이 없다. 그래서 표에 있는 것은 opt10076 의 **첫 페이지**다.
// 잘린 줄이 몇 건인지는 키움이 말해 주지 않는다. 그래서 **세지 않는다**(§178).
// 대신 키움이 응답마다 주는 연속조회 표식(`prev_next === "2"` = 더 있다)만 그대로
// 전달받아 쓴다(`bridge_server.py:_on_tr_data` 가 받아 놓고 버리던 값이다).
//
// ★그러니 폰의 문장을 베끼면 거짓이 된다★ 폰은 「최대 50건까지 받았습니다」라고
// **숫자를 말한다**. 여기서 같은 문장을 쓰면 재 본 적 없는 수를 말하는 것이 된다.
// 공유하는 것은 뒷절('이보다 오래된 체결은 여기에 없을 수 있습니다')의 **뜻**이지
// 글자가 아니다.

/**
 * 브리지가 준 '더 있는가'.
 * - `true`  증권사가 다음 페이지가 남았다고 했다.
 * - `false` 증권사가 이게 전부라고 했다.
 * - `null`  모른다 — 아직 TR 을 못 받았거나, **구버전 브리지**가 이 값을 안 준다.
 */
export type ExecutedHasMore = boolean | null

/**
 * ★모르면 아무 말도 하지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * 고객의 브리지가 옛 버전이면 응답에 `has_more` 가 없다. 그 화면은 지금까지와
 * **글자 하나 안 바뀐다** — '전부 보여줬다' 로도 '잘렸다' 로도 단정하지 않는다.
 */
export function executedMoreNote(args: {
  hasMore: ExecutedHasMore
  /** 체결내역을 한 번이라도 성공해서 읽었는지. */
  loaded: boolean
  /** 표에 실제로 그려진 줄 수. */
  visibleCount: number
}): string | null {
  const { hasMore, loaded, visibleCount } = args
  // ★못 읽은 화면에는 붙이지 않는다★ 「더 있습니다」는 **받긴 받았다**로 읽힌다.
  if (!loaded) return null
  // 빈 표에는 붙이지 않는다 — 빈 상태 문구가 이미 자기 할 말을 한다.
  if (visibleCount <= 0) return null
  if (hasMore !== true) return null
  return '증권사가 준 첫 목록만 표시했습니다 — 이보다 오래된 체결은 여기에 없을 수 있습니다.'
}
