/**
 * ★계좌 카드 안 「미체결 주문」 칸 두 줄의 줄 높이★
 *
 * 이 둘은 `app/(tabs)/instances.tsx` 의 `openOrdersMuted`·`openOrdersWarn` 이고,
 * 둘 다 **같은 상자**(`openOrdersBox`) 안에 선다. 카드 안 고지 띠 셋
 * (`lib/instancesCardNoticeLineHeight`)과도, 목록 끝 요약 상자 둘
 * (`lib/instancesSummaryLineHeight`)과도 **폭이 다르다** — 그래서 따로 둔다.
 *   · `openOrdersMuted` — 「거래소에 걸려 있는 미체결 주문이 없습니다.」(물어본 뒤의
 *     「없다」) · 「취소·정정은 거래소 앱에서 해주세요 — 이 목록은 조회만 합니다.」
 *     (표 꼬리말) · 「불러오는 중…」
 *   · `openOrdersWarn` — **못 물어본 회**의 사유 한 줄(`openOrdersReasonNote` ·
 *     `openOrdersThrownNote`). 「없다」와 눈으로 갈려야 하는 자리다(§178).
 *
 * ★이 칸이 흐려지면 고객이 무엇을 못 하나★ 이 칸은 「거래소·증권사에 내 지정가가
 * 아직 걸려 있는가」를 이 제품 안에서 볼 수 있는 **유일한 자리**다(폰의 「미체결」 표는
 * DB `Order` 를 읽는데 인스턴스 주문은 거기 행을 안 남긴다 — `lib/coinOpenOrders`
 * 머리주석). 「없다」와 「못 물어봤다」가 붙은 덩어리로 뭉개지면 고객은 걸려 있는
 * 주문을 **없는 것으로 읽고 같은 주문을 한 번 더 낸다** — 실계좌 이중주문이다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 둘 다 **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄 높이는 16
 * 그대로다. 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로 줄이 붙는다.
 *
 * ★폭을 소스로 다시 셌다(2026-09-28 · 추측 0건 · 고지 띠의 294px 가 아니다)★
 * `openOrdersBox` 는 `instBody` 의 **바로 아래 자식**이고(고지 띠 셋과 같은 층),
 * 다른 점은 **테두리가 없다**는 것 하나다 — 안쪽 **295px** ::
 *   360dp − `instCard.marginHorizontal`(`Spacing.lg` 12)×2 = 336
 *         − `instCard` 테두리(고른/알림이 짚은 계좌는 1)×2 = 334
 *         − `instAccent.width` 3 = 331
 *         − `instBody.padding`(`Spacing.lg` 12)×2 = 307
 *         − `openOrdersBox.paddingHorizontal`(`Spacing.sm` 6)×2 = **295**
 *         (상자 `borderWidth` 0 — 고지 띠 셋은 여기서 1×2 를 더 뺐다)
 * 카드 테두리가 `StyleSheet.hairlineWidth` 인 회는 297 이다 — 넓은 쪽으로 재도 아래
 * 줄 수는 같았다(경계에 걸린 것은 아래에 따로 적었다).
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — `lib/coinOpenOrders` 의 함수들을 **실제로 불러** 나온
 * 문장 그대로 넣어 쟀다. 안드로이드 기준(`char`, 폭 295px) ::
 *   · `openOrdersMuted`
 *       꼬리말(36자) — 100% **1줄** · 115% **2줄** · 130% 2 · 145% **2줄**
 *       「없다」(24자) — 네 배율 모두 1줄(145% 글자폭 293px — **295 에 2px 남는다**)
 *       「불러오는 중…」 — 네 배율 모두 1줄
 *   · `openOrdersWarn`(사유 아홉 갈래를 다 쟀다 — 자산군마다 곳 이름이 갈린다)
 *       `error:` 원문 있는 회(69자) — 100% 2 → **145% 3줄**
 *       던져진 예외(67자) — 100% 2 · 130% 3 → **145% 3줄**
 *       `unsupported_asset_class`(51자) — 100% 2 → **145% 3줄**
 *       `error:` 원문 없는 회(56자) — 100% 2 → **145% 3줄**
 *       `mock_adapter`(48자)·`adapter_no_open_orders`(47자)·`no_keys`(41자) — 2줄
 *       사유를 못 받은 회(19자) — 네 배율 모두 1줄
 * 한 줄뿐이라 고칠 결함이 0개인 자리가 아니다 — 사유 줄은 **배율 1 에 이미 2줄**이고
 * 145% 에서 3줄까지 간다.
 *
 * ★두 값을 하나로 합치지 않았다★ 지금은 둘 다 16 이지만 글자 색이 갈리고
 * (`textMuted` / `warning`) 문장을 짓는 곳도 다르다(`openOrdersEmptyText`·
 * `openOrdersReadonlyNote` / `openOrdersReasonNote`·`openOrdersThrownNote`) —
 * 「없다」와 「못 물어봤다」를 눈으로 가르는 것이 이 칸의 일이라 자리마다 따로 든다.
 *
 * ★칸 제목은 여기 없다★ `openOrdersTitle` 에는 `lineHeight` 가 아예 없어 **고칠
 * 결함이 0개**다(RN 기본 줄 높이는 배율을 따라간다). 표 칸 `openOrderCell` 도 같다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesOpenOrdersLineHeight.test.ts`).
 */
export const INSTANCES_OPEN_ORDERS_LINE_HEIGHTS = {
  openOrdersMuted: 16,
  openOrdersWarn: 16,
} as const;

export default INSTANCES_OPEN_ORDERS_LINE_HEIGHTS;
