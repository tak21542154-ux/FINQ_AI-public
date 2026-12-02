// 계좌 「체결」 탭이 **재 본 범위**를 말한다 (2026-09-05, 조각 ㋿¹⁹⁵ᵈ¹ᵃ)
//
// ★항목이 「먼저 재라 — `account.py` 의 `/executed` 가 무엇을 읽는지부터 세라」고
//   못박은 그대로 소스로 셌다. 추측 0건.★
//
//   `alpha-backend/app/api/routes/account.py:218` `@router.get("/executed")` 가 읽는 것은
//   **두 곳**이다:
//   ① DB `Order` 중 `status in ("EXECUTED","PARTIAL")` (`:227`, 최신 50건).
//      그 행을 만드는 곳은 `routes/order.py:55` `Order(` **한 곳뿐**이고 라우트는
//      `/api/order/buy`·`/sell` 인데, 폰은 그 둘을 **한 번도 부르지 않는다**
//      (`src/api/client.ts:302` `buyOrder` · `:305` `sellOrder` 는 호출부가 0곳 —
//      미체결 표가 같은 셈을 이미 해 뒀다. `pendingOrdersView.PENDING_SCOPE_NOTE` 참고).
//   ② `status == "running"` 인 인스턴스의 `broker.orders` (`:239~262`).
//      ★그런데 `.orders` 를 가진 어댑터는 `app/adapters/mock_broker.py:73` **하나뿐**이다.★
//      실증권사 어댑터에는 그 목록이 없어 `getattr(rt.broker, "orders", None)` 이 `None`
//      이고, 대체 경로 `rt.broker._mock` 도 `KiwoomBridgeBroker:47~50` 에서 보듯
//      **`is_mock=True`(모의투자)일 때만** `MockBroker` 다(실계좌면 `None`).
//
// ★그래서 사실은 이렇다★ 이 앱에서 **실계좌**로 낸 주문은 체결되어도 이 표에 **0건**
//   뜬다. 뜨는 것은 (a) 위 ① 라우트로 들어온 체결과 (b) **가동 중인 모의투자
//   인스턴스**의 체결뿐이다. 그런데 화면은 「체결된 주문이 여기에 표시됩니다.」라고
//   **약속**했다 — 재 본 적 없는 범위까지 참인 것처럼 말한 것이다(§178).
//
// ★미체결 표의 문장을 그대로 베끼지 않는다★ `PENDING_SCOPE_NOTE` 는 「이 앱에서 낸
//   주문은 … 이 장부에는 적히지 않으므로」라고 단정하는데, 미체결은 그것이 **모든
//   경우에 참**이었다(어느 갈래로도 `Order(PENDING)` 이 안 생긴다). 체결은 다르다 —
//   모의투자 인스턴스가 가동 중이면 **실제로 뜬다.** 같은 문장을 옮기면 이번엔
//   반대 방향으로 거짓이 된다. 범위가 다르면 말도 달라야 한다.
//
// ★장부 설계는 이 파일이 정하지 않는다★ 어댑터 체결을 `Order` 로도 적을 것인지는
//   백엔드 설계 판단이다(㋿¹⁹⁵ᵈ³ 과 같은 문). 여기서는 **재 본 범위를 정직하게
//   말하는 것만** 한다.

import { EXECUTED_ROUTE } from './accountFailNote';
import { executedCapNote } from './executedList';
import { shouldShowPendingScopeNote } from './pendingOrdersView';

/**
 * 체결 표가 실제로 조회한 범위.
 *
 * 라우트 이름은 이미 있는 `EXECUTED_ROUTE` 를 그대로 쓴다 — 같은 라우트가 실패
 * 안내(`accountFailNote`)와 여기서 다른 이름으로 불리면 안 된다.
 */
export const EXECUTED_SCOPE_NOTE =
  // ★고객 화면에 API 경로를 적지 않는다(2026-09-17 실측)★ 폰 계좌 › 체결을 열면
  //   「이 표는 「체결 /api/account/executed」 장부와 …」가 그대로 보인다. 경로는
  //   고객이 할 수 있는 일이 하나도 없는 글자다 — 읽는 사람을 «이건 나한테 하는 말이
  //   아니구나» 로 만들고, 정작 중요한 뒷문장(여기 없다고 체결이 안 된 건 아니다)에서
  //   눈을 뺏는다. 라우트 «이름»은 남긴다 — 그건 사람 말이다.
  //   ★실패 안내는 그대로 둔다★ `accountFailNote` 의 「요청: <이름> <경로>」는
  //   고객이 지원팀에 옮겨 적을 값이라 «일부러» 경로를 적는다. 여기는 그 자리가 아니다.
  `이 표는 「${EXECUTED_ROUTE.label}」 장부와 ` +
  '가동 중인 모의투자 인스턴스의 체결만 조회합니다. ' +
  '이 앱에서 증권사·거래소로 바로 낸 주문은 체결되어도 이 장부에 적히지 않으므로, ' +
  '여기 없다고 해서 체결되지 않은 것은 아닙니다. 증권사·거래소 앱에서 확인해 주세요.';

/**
 * 표에 **줄이 있을 때** 범위 고지를 카드 아래에 붙일 것인가.
 *
 * ★규칙을 두 벌로 만들지 않는다★ 미체결 표와 **같은 순간에** 말해야 한다 —
 * 한 화면의 두 탭이 서로 다른 조건으로 범위를 말하면 고객이 규칙을 못 읽는다.
 * 그래서 판정은 `pendingOrdersView.shouldShowPendingScopeNote` **그것**을 부른다
 * (베끼지 않는다). 조회 전·조회 중·실패에는 붙지 않는다 — 못 불러왔는데 「이 표는 …
 * 조회합니다」라고 하면 고객은 **조회는 됐다**고 읽는다(§178).
 *
 * ★0건 갈래는 여기서 `false` 다★ 그때는 빈 상태 안내(`emptyHint`)가 같은 문장을
 * 글자 그대로 낸다. 여기서 또 내면 같은 말이 두 번 뜬다.
 *
 * @param queried 조회에 **성공**했는가.
 * @param hasRows 그려진 줄이 있는가.
 */
export function shouldShowExecutedScopeNote(queried: boolean, hasRows: boolean): boolean {
  return shouldShowPendingScopeNote(queried, hasRows);
}

/**
 * 표가 **서버 상한에 닿았을 때** 카드 아래에 붙는 한 줄. 아니면 `null`.
 *
 * ★조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ¹ — 항목이 「집으려면 먼저 세라」 한 셋을 소스로 세고 들어왔다★
 *  ① **[더 보기] 가 없다.** `app/(tabs)/account.tsx` 의 체결 표는 `executed.d.map(...)` 로
 *     받은 줄을 **전부** 그린다(`slice` 0개). 그래서 모의투자 표가 쓰는
 *     `executedListView` 의 **로컬 잘림 갈래는 여기에 해당 없음**이고, 이 표에 모자란
 *     것은 **서버 캡 한 줄뿐**이다. 그 한 줄만 내는 함수를 따로 두는 이유다 —
 *     `executedListView` 를 부르면 쓰지도 않을 `take`·`moreLabel` 을 이 화면이
 *     들고 있게 되고, 언젠가 그 값으로 표를 자르는 사고가 난다.
 *  ② **캡은 실재한다.** `alpha-backend/app/api/routes/account.py:33` `EXECUTED_LIMIT = 50`,
 *     `:319` `@router.get("/executed")` 에 **파라미터가 없어** 화면이 더 달라고 물을 수단이
 *     0개다. 즉 50건을 받은 고객은 **더 오래된 체결이 잘렸는지 아닌지를 알 수 없다.**
 *  ③ **말하는 순간은 범위 고지와 같다 — 조회에 성공했을 때뿐이다.** 못 불러온 화면에
 *     「50건까지 받았습니다」라고 하면 고객은 **받긴 받았다**고 읽는다(§178).
 *     0건 갈래는 저절로 빠진다 — 0건은 캡에 닿을 수 없다.
 *
 * ★새로 짓는 글자 0자★ 문장은 `executedList.executedCapNote` **그대로**다(모의투자
 * 「최근 체결」 표·홈 「오늘의 요약」 카드가 쓰는 그것). 같은 한계를 세 화면이 다른 말로
 * 설명하면 고객이 규칙을 못 읽는다.
 *
 * ★값을 지어내지 않는다★ 잘린 건수가 몇인지는 서버가 말해 주지 않으므로 세지 않는다.
 * 받은 줄 수를 못 셌으면(조회 실패 등) 잘렸다고도 안 잘렸다고도 하지 않는다.
 *
 * @param queried 조회에 **성공**했는가.
 * @param received 받아서 손에 든 줄 수.
 */
export function executedTableCapNote(queried: boolean, received: unknown): string | null {
  if (!queried) return null;
  if (typeof received !== 'number' || !Number.isFinite(received) || received < 0) return null;
  return executedCapNote(Math.floor(received));
}
