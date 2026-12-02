/**
 * ★「휴장일은 반영되지 않을 수 있습니다」 단서의 줄 높이 — 네 자리 한 벌★
 *
 * 이 단서는 **우리가 모르는 것을 말하는 문장**이다(§178). 휴장일 달력이 담지 못한
 * 해·임시공휴일·파생 최종거래일을 서버(`services/market_hours._caveat`)가 문장으로
 * 실어 보내고, 폰은 그것을 **네 화면**에서 그대로 적는다 ::
 *   · 주문 화면의 「장 마감」 상자(`app/order.tsx` — `closedNotice.caveat`)
 *   · 시세 탭의 세션 줄(`app/(tabs)/market.tsx` — `sessionCaveatNote`)
 *   · 정보 › 등락 상위(`app/(tabs)/info.tsx` — `moversSessionCaveat`)
 *   · 거래소 카드의 휴장일 줄(`app/venues.tsx` — `holidays_known === false`)
 *
 * ★네 자리가 전부 145% 에서 잘렸다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱해
 * 그리고 `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight`
 * 머리주석). 적어 둔 비는 넉넉했는데 145% 에서 1.00 아래로 떨어졌다
 * (`.ai-team/measure-lineheight-ratio.py` 로 셌다) ::
 *   · `order`·`market`·`movers` — fs 11 / lh 15(비 1.36) → 145% 환산비 **0.940**
 *   · `venues`               — fs 10 / lh 14(비 1.40) → 145% 환산비 **0.966**
 * 환산비가 1.00 아래면 줄 높이가 **글자보다 작다** — 위아래가 잘린다. 한글
 * (Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘으므로 넷 다 좁다.
 *
 * ★네 값을 하나로 합치지 않았다★ 100% 로 보는 고객의 화면은 **한 픽셀도 안 바뀌어야**
 * 한다 — 합치면 그 회의 모양이 바뀐다. 고치는 것은 「배율을 올렸을 때 같이 안 커지던
 * 것」 하나다. 자리마다 적어 둔 값을 그대로 들고, 배율만 곱한다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`sessionCaveatLineHeight.test.ts`). `OrderConfirmModal` 의
 * `ORDER_CONFIRM_LINE_HEIGHTS` 가 먼저 쓴 수 그대로다.
 */
export const SESSION_CAVEAT_LINE_HEIGHTS = {
  order: 15,
  market: 15,
  movers: 15,
  venues: 14,
} as const;

export default SESSION_CAVEAT_LINE_HEIGHTS;
