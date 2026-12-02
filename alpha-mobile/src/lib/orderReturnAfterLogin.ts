/**
 * orderReturnAfterLogin — 세션이 끝나 로그인 화면으로 밀려났던 고객을 «주문 화면으로»
 * 돌려보낼 때의 규칙 (2026-09-16, BACKLOG ˢᵉ-a)
 *
 * ★지어낸 문제가 아니다 — 앞 회차(`1ea1a024b`)가 남긴 구멍이다★ 그 회차가 만료된
 * 세션을 `/login` 으로 보내는 배선을 놨다. 그런데 돌아갈 수 있는 길
 * (`LOGIN_RETURN_ROUTES`)은 `/support` 하나뿐이라, **주문 화면에서** 만료된 고객은
 * 로그인을 마치면 첫 화면으로 떨어졌다 — 종목을 다시 고르고 주문 화면을 다시 찾아
 * 들어가야 했다.
 *
 * ★`/order` 를 목록에 넣어도 되는가 — 소스로 확인하고 넣었다★
 *   · `app/order.tsx` 는 **경로 칸으로 주문을 만들지 않는다.** 종목은 앱 안의
 *     `SelectedStockProvider`(메모리) 에서, 계좌는 `useInstances` 에서 온다. 즉 링크에
 *     실린 글자로 주문 내용을 미리 채울 길이 없다.
 *   · 열려도 **폼이 열릴 뿐**이다. 주문은 고객이 [매수]/[매도] → 확인창까지 눌러야
 *     나간다(`OrderConfirmModal`). 이 파일은 그 경로를 한 줄도 건드리지 않는다.
 *
 * ★뒤로가기가 죽는 것을 함께 막는다★ 로그인 화면은 `router.replace` 로 옮기므로,
 * 돌아온 `/order` 는 **스택의 첫 화면**이다. 이 화면의 뒤로 화살표는
 * `router.back()` 하나였어서, 그 회에는 눌러도 아무 일도 일어나지 않는다 —
 * 고객이 주문 화면에 갇힌다. 갈 곳이 없으면 첫 화면으로 보낸다.
 *
 * ★여기에 화면이 없는 이유★ import 는 같은 폴더의 순수 모듈뿐이다(vitest 가 읽는다).
 * 실제 이동과 그리기는 `app/order.tsx` 가 하고, 이 파일은 «무엇을 할지/무슨 말을 할지»만 답한다.
 */

import { LOGIN_DEFAULT_ROUTE } from './loginRedirect'
// ★「어디서 확인하나」를 여기서 짓지 않는다★ 주문 결과 알림이 쓰는 그 한 벌이다 —
// 두 곳이 갈라지면 같은 계좌를 두고 한쪽은 산 칸을, 한쪽은 죽은 장부를 가리킨다
// (그게 아래 머리말이 적은 실측이다).
import { orderCheckLedgerText, type OrderCheckAccount } from './orderPlaceResult'
import { SESSION_EXPIRED_PARAM } from './sessionExpiryRedirect'

/** 로그인 뒤 돌아오는 주문 화면 경로. */
export const ORDER_ROUTE = '/order'

/**
 * 돌아온 고객에게 적는 첫 두 마디.
 *
 * ★§178 — 아는 것만 말한다★ 우리가 아는 것은 둘이다.
 *   ⑴ 로그인 유지 기간이 끝나 화면이 새로 열렸고, ⑵ 그래서 **수량·가격 칸이 비었다**
 *      (그 값은 화면이 들고 있던 것이지 저장되는 값이 아니다).
 * 「주문은 나가지 않았습니다」라고는 **하지 않는다** — 만료를 언제 알아챘는지에 따라
 * 직전에 누른 주문이 접수됐을 수도 있고, 이 화면은 그것을 모른다.
 * 반대로 「전송되었을 수 있습니다」로 겁을 주지도 않는다 — 그 역시 모르는 말이다.
 */
export const ORDER_RETURN_HEAD =
  '다시 로그인했습니다 — 적으시던 수량·가격은 남지 않았습니다. ' +
  '만료 직전에 주문 버튼을 누르셨다면 그 주문이 나갔을 수 있습니다. '

/**
 * ★이 안내가 가리키던 표에는 그 주문이 **한 건도 없다**(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ)★
 *
 * ★먼저 세고 적는다 — 소스로 셌다(2026-09-19). 추측 0건.★
 *   앞 회차(`2026-09-16`)가 지은 문장은 「접수 여부를 「정정/취소」 탭의 미체결
 *   내역에서 확인해 주세요」 였다. 그 탭 맨 위의 표는 DB `Order` 장부인데
 *   (`app/order.tsx` 의 미체결 테이블 → `pendingOrdersView`), 이 화면이 내는 주문은
 *   `POST /api/instances/{id}/order` 로 **어댑터에 바로** 나가고 그 표에 행을 한 건도
 *   안 남긴다(`Order(` 를 만드는 곳은 `routes/order.py:65` 한 곳이고 폰은 그 라우트를
 *   부르지 않는다 — `pendingOrdersView` 머리말의 실측). 즉 **언제나 0건인 표**다.
 *   그 뒤 회차(`ᶜᵖⁿ-b⁶ᵃ`)가 같은 탭에 그 주문이 실제로 들어 있는 칸
 *   (「…미체결 주문」)을 붙였는데, **이 안내만 옛 표를 가리킨 채 남아 있었다.**
 *
 * ★왜 하필 이 문장이 위험한가★ 이 줄이 뜨는 회는 «주문을 눌렀는지, 그게 나갔는지»
 *   를 고객도 앱도 모르는 바로 그 회다. 확인하러 간 표가 늘 「미체결 주문이
 *   없습니다」 라고 답하면 고객은 「안 나갔구나」로 읽고 **같은 주문을 한 번 더
 *   낸다** — 실계좌면 이중주문이다.
 *
 * ★말을 두 벌로 두지 않는다★ 「어디서 확인하나」는 주문 결과 알림이 이미 계좌마다
 *   갈라 말한다(`orderCheckLedgerText` — 실계좌·KIS 모의·제품 안 엔진·멎은 모의·
 *   키움 브리지). 여기서 따로 지으면 같은 계좌를 두고 두 화면이 다른 곳을 가리킨다.
 * ★모르면 종전 그대로다(§178)★ 계좌를 아직 못 받은 회(`activeInstance` 가 안 온
 *   순간)는 그 함수가 일반 문장(`ORDER_CHECK_LEDGER`)을 돌려준다 — 한 글자도
 *   지어내지 않는다.
 */
export function orderReturnNoticeText(account?: OrderCheckAccount | null): string {
  return ORDER_RETURN_HEAD + orderCheckLedgerText(account)
}

/** 계좌를 모르는 회의 문장. 옛 이름 그대로 두어 부르는 쪽이 안 깨진다. */
export const ORDER_RETURN_NOTICE = orderReturnNoticeText(null)

/**
 * 주문 화면이 받은 칸 → 적을 말. 만료를 거쳐 온 회가 아니면 `null`(아무 말도 안 한다).
 * 같은 이름이 여러 번이면 첫 값만 본다(`sessionExpiredNotice` 와 같은 규칙).
 *
 * @param account 그 화면이 고른 계좌. ★모르면 안 넘겨도 된다★ 그 회는 일반 문장이다.
 */
export function orderReturnNotice(
  all: Record<string, unknown> | null | undefined,
  account?: OrderCheckAccount | null,
): string | null {
  if (!all || typeof all !== 'object' || Array.isArray(all)) return null
  const raw = (all as Record<string, unknown>)[SESSION_EXPIRED_PARAM]
  const one = Array.isArray(raw) ? raw[0] : raw
  return typeof one === 'string' && one.trim() === '1' ? orderReturnNoticeText(account) : null
}

/** 뒤로 화살표가 할 일. 갈 곳이 있으면 여태 그대로 뒤로, 없으면 첫 화면으로. */
export type OrderBackAction =
  | { kind: 'back' }
  | { kind: 'replace'; pathname: string }

/**
 * @param canGoBack `router.canGoBack()` 이 준 값. ★모르면 뒤로 가지 않는다★
 * 불리언이 아닌 값(옛 버전이 이 함수를 안 주면 `undefined`)은 «갈 곳이 없다» 로 본다 —
 * 눌러도 아무 일이 없는 화살표보다는 첫 화면으로 나가지는 화살표가 낫다.
 */
export function orderBackAction(canGoBack: unknown): OrderBackAction {
  return canGoBack === true ? { kind: 'back' } : { kind: 'replace', pathname: LOGIN_DEFAULT_ROUTE }
}
