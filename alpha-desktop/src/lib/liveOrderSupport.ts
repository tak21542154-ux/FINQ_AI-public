/**
 * liveOrderSupport — 이 자산군이 **실주문을 실제로 내보낼 수 있는가** (순수 · PC)
 *
 * ★2026-09-09 실측(BACKLOG P00 「실계좌 매매 최종 검증」 조각 ①②)★ 추측 0건,
 * 백엔드 소스로 셌다.
 *
 * 국내 선물·옵션(`kr_futures`·`kr_options`)은 증거금·승수·만기·양방향(매도 신규
 * 숏)이 주식과 달라 실주문 경로가 미검증이다. 어댑터
 * (`alpha-backend/app/adapters/kis_derivatives_broker.py:42`)가
 * `_LIVE_ORDER_ENABLED = False` 로 KIS POST 자체를 막고
 * `success=False, "…(주문 미전송)"` 을 돌려준다 — 가짜 체결을 만들지 않는 것은
 * 옳다(§178).
 *
 * ★그런데 그 사실을 **말해 주는 화면이 전부는 아니었다**★ 주문을 낼 수 있는
 * 자리를 하나씩 셌다:
 *   · 수동 주문 `components/trading/DerivativesOrderPanel.tsx:187` — 최상단 경고 배너 ○
 *   · 예약매매 — 백엔드가 등록 즉시 `last_check_note` 를 박고
 *     (`api/routes/scheduled_strategy.py:1102`) 목록이 그대로 찍는다 ○
 *   · **웹훅(`components/webhooks/WebhookPanel.tsx`) — 0곳 ✗**
 * 웹훅은 걸어 두고 **자리를 뜨는** 트리거다. 국내 선물 계좌에 트레이딩뷰 얼럿을
 * 연결한 고객은 신호가 갈 때마다 매매가 되는 줄 알지만 주문은 한 건도 나가지
 * 않는다. 이 표는 그 자리에 붙일 말을 준다.
 *
 * ★진실 원본은 백엔드다★ 이 표는 `api/routes/scheduled_strategy.py:56`
 * `LIVE_ORDER_UNSUPPORTED` 의 사본이고 **문구까지 같은 한 벌**이다. 실주문이
 * 검증되면 백엔드에서 그 칸을 빼고 여기서도 뺀다.
 *
 * ★모르는 값은 막지 않는다(§178)★ 표에 없는 자산군은 백엔드와 똑같이
 * '실주문 나감' 으로 본다 — 없는 제약을 지어내 고객 화면에 경고를 띄우지 않는다.
 */

/** 실주문 전송이 아직 지원되지 않는 자산군 → 화면에 적을 사유. */
export const LIVE_ORDER_UNSUPPORTED: Record<string, string> = {
  kr_futures:
    '국내 선물은 실주문 전송이 아직 지원되지 않습니다 — 조건 감시·기록은 동작하지만 주문은 나가지 않습니다.',
  kr_options:
    '국내 옵션은 실주문 전송이 아직 지원되지 않습니다 — 조건 감시·기록은 동작하지만 주문은 나가지 않습니다.',
}

/**
 * 이 자산군이 실주문을 못 내보내면 그 사유, 내보낼 수 있으면 `null`.
 * 값이 비었거나 모르는 자산군이면 `null`(= 할 말 없음)이다.
 */
export function liveOrderNotice(ac: string | null | undefined): string | null {
  const id = (ac ?? '').trim().toLowerCase()
  if (!id) return null
  return LIVE_ORDER_UNSUPPORTED[id] ?? null
}

/** 실주문이 실제로 나가는 자산군인가. 모르는 값은 백엔드와 같이 `true`. */
export function liveOrderSupported(ac: string | null | undefined): boolean {
  return liveOrderNotice(ac) === null
}
