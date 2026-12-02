/**
 * priceAlertUndeliveredNotice — 「보유종목 ±2/5/10% 도달」 알림을 **끝내 못 보낸 회**에
 * PC 화면이 할 말과, **말할지 말지**를 정하는 규칙.
 *
 * ★왜 있나(2026-09-23 조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ¹ · 소스로 셌다 · 추측 0건)★
 * 앞 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵉ`(`72fa6a64c`)가 **보내는 것**을 고쳤다 — 못 보낸 회를 1분 뒤
 * 세 번까지 다시 본다(`priceAlertSendGate`). 그런데 **세 번이 다 실패하면 그 도달은**
 * **조용히 사라진다.** PC 화면에는 토스트도 배지도 0건이었다. 그래서 고객은
 * 「±10% 알림을 켜 뒀는데 왜 안 오지」를 **물어볼 자리가 없었다** — 그리고 이 갈래는
 * 드물지도 않다. **텔레그램을 아직 연동하지 않았거나 알림을 꺼 둔 고객은 늘 여기에**
 * **떨어진다**(`POST /api/user/telegram/market-alert` 가 200 + `{"ok":false}` 를 준다 —
 * `app/api/routes/user_settings.py:210` → `notify_market_alert`).
 *
 * ★자리를 이렇게 고른 이유★ 항목이 적어 둔 막힘은 「매매화면 토스트는 장중에 시끄럽다
 * (보유가 여러 종목이면 한꺼번에 여럿이 뜬다) · 설정 창은 고객이 안 열면 못 본다」였다.
 * 그 둘 다를 피하는 길이 있다 — **한 실행에 한 번만 말한다.** 원인은 종목마다 다르지
 * 않다(연동을 안 했으면 열 종목이 다 같은 이유로 실패한다). 그래서 여러 줄을 띄울 값이
 * 없고, 한 줄이면 장중에도 시끄럽지 않다. 고칠 자리로 **눌러서 갈 수 있게** 한다.
 *
 * ★원인을 단정하지 않는다(§178)★ 종전 `sendMarketAlert` 는 `boolean` 하나였다 —
 * 「못 보냈다」만 알고 **왜** 인지는 버렸다. 그래서 화면이 말하려면 원인을 골라야 했는데,
 * 여기 떨어지는 갈래는 넷이다(로그인 없음 · 401·403 · 5xx · 200 인데 `{ok:false}`).
 * 아는 만큼만 적으려고 갈래를 그대로 들고 나온다.
 *
 * ★새 어휘를 지지 않는다★ 「로그인이 필요하다」·「서버에 못 닿았다」·「마이페이지 ›
 * 텔레그램 알림 설정」은 이미 한 벌씩 있다(`apiErrorText`·`onboardingStepGuide`).
 * 같은 실패를 두 말로 적으면 한쪽이 낡는다(이 레인이 반복해 고쳐 온 병이다).
 */
import {
  NETWORK_FAIL_REASON, NETWORK_FAIL_RETRY_ADVICE, NOT_LOGGED_IN_ACTION_TEXT,
} from './apiErrorText'
import {
  MYPAGE_BUTTON_NAME, NOTIFICATIONS_TAB_NAME, TELEGRAM_SETTING_NAME, TRADING_TAB_NAME,
} from './onboardingStepGuide'
import {
  PRICE_ALERT_MAX_ATTEMPTS, priceAlertDeliveredByResponse, type PriceAlertSendSlot,
} from './priceAlertSendGate'

/**
 * 한 번의 발송이 어떻게 끝났나.
 *
 * `delivered` 만 「텔레그램이 받았다」이고, 나머지 넷은 전부 **못 받았거나 모른다**.
 * 갈래를 나눈 것은 화면이 **아는 만큼만** 말하게 하려는 것이다.
 */
export type PriceAlertSendOutcome =
  /** 200 + `{"ok":true}` — 텔레그램이 받았다. */
  | 'delivered'
  /** 아직 토큰이 없다(로그인 전이거나 방금 풀렸다). 보낼 길 자체가 없었다. */
  | 'no_token'
  /** 401·403 — 세션이 끝났다. */
  | 'not_logged_in'
  /** 그 밖의 HTTP 실패(5xx 등). */
  | 'server_error'
  /** 요청이 던졌다 — 서버에 닿지 못했다. 서버가 이미 보냈는지도 **모른다**. */
  | 'no_answer'
  /** 200 인데 본문이 `{"ok":false}` — 텔레그램이 **받지 못했다**(연동 없음·알림 꺼짐). */
  | 'not_delivered'

/**
 * 서버 응답을 갈래로 읽는다.
 *
 * ★`priceAlertDeliveredByResponse` 와 «같은 것을 두 벌로» 두지 않으려고★ 「받았는가」의
 * 판정은 여기서 새로 짓지 않고 그 뜻을 그대로 따른다 — 본문이 JSON 이 아니거나 `ok` 키가
 * 없거나 불리언이 아니면 **받지 못한 것**이다(지어내지 않는다).
 */
export function priceAlertOutcomeFromResponse(
  httpOk: boolean,
  status: number,
  body: unknown,
): PriceAlertSendOutcome {
  if (!httpOk) {
    if (status === 401 || status === 403) return 'not_logged_in'
    return 'server_error'
  }
  // 「받았는가」는 여기서 새로 짓지 않는다 — 있던 한 벌을 그대로 부른다.
  return priceAlertDeliveredByResponse(httpOk, body) ? 'delivered' : 'not_delivered'
}

/**
 * 지금 화면에 말할 때인가.
 *
 * - 보냈으면 말할 것이 없다.
 * - **세 번을 다 쓰기 전에는 말하지 않는다** — 1분 뒤 다시 보는 중이라
 *   잠깐 내려간 서버로 고객을 놀래킬 값이 없다(`PRICE_ALERT_MAX_ATTEMPTS`).
 * - 한 실행에 **한 번만** 말한다 — 보유가 열 종목이어도 원인은 하나다.
 */
export function priceAlertShouldNotice(
  slot: PriceAlertSendSlot | undefined | null,
  alreadyNoticed: boolean,
): boolean {
  if (alreadyNoticed) return false
  if (!slot || slot.sent) return false
  return slot.attempts >= PRICE_ALERT_MAX_ATTEMPTS
}

/** 어느 갈래든 앞머리는 같다 — **무슨 일이 있었나**를 먼저 적는다. */
export function priceAlertUndeliveredHead(stockName: string): string {
  return `✈ ${stockName} 도달 알림을 텔레그램으로 보내지 못했습니다`
    + ` (${PRICE_ALERT_MAX_ATTEMPTS}번 시도)`
}

/** 눌러서 갈 자리 — 고칠 곳의 이름을 **화면이 실제로 그리는 글자로** 적는다. */
export const PRICE_ALERT_FIX_HERE =
  `[${MYPAGE_BUTTON_NAME}] › [${TELEGRAM_SETTING_NAME}] 에서 연동과 알림 켜짐을 확인해 주세요.`

/**
 * 서버가 그 도달을 **앱 알림함에 남겼다고 말해 준** 회인가.
 *
 * ★왜 필요한가(2026-09-23 조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ · 소스로 셌다 · 추측 0건)★
 * `POST /api/user/telegram/market-alert` 는 2026-09-23(`0da6ef69d`)부터 **먼저 앱
 * 알림함(`Message`)에 적고** 그다음 텔레그램을 시도한다 — 텔레그램을 연동하지 않은
 * 고객도 그 도달을 앱에서 다시 볼 수 있게 한 것이다. 그런데 PC 는 응답의 `saved` 를
 * **읽지 않았다.** 그래서 토스트는 「텔레그램이 받지 못했습니다 → 연동을 확인하세요」
 * 한 가지만 말했다 — 그 알림이 **이미 앱 안에 남아 있다는 사실**은 한 글자도 없었다.
 * 텔레그램을 쓸 생각이 없는 고객에게는 그것이 유일하게 쓸모 있는 말인데도.
 *
 * ★모르는 회에는 말하지 않는다(§178)★ `saved` 가 **정확히 `true`** 일 때만 참이다.
 * 응답을 못 받았거나(`no_answer`) 키가 없거나 불리언이 아니면 **남았는지 모른다** —
 * 「알림함에 있다」고 적어 두고 비어 있으면 고객이 헛걸음한다.
 * (「받았는가」를 `priceAlertDeliveredByResponse` 한 벌로 두는 것과 같은 잣대다.)
 */
export function priceAlertSavedByResponse(httpOk: boolean, body: unknown): boolean {
  if (!httpOk) return false
  if (!body || typeof body !== 'object') return false
  return (body as { saved?: unknown }).saved === true
}

/**
 * 못 보낸 그 도달이 **어디에 남아 있는지** — 실재하는 이름으로 적는다.
 *
 * ★새 자리를 만들지 않았다★ 「실시간 매매」 탭의 「🔔 알림함」 은 `ToolTabsBar.tsx` 가
 * 실제로 그리는 그 글자이고, 이름은 `onboardingStepGuide` 한 벌에서 가져온다.
 */
export const PRICE_ALERT_KEPT_IN_INBOX =
  `이 알림은 [${TRADING_TAB_NAME}] 탭의 [${NOTIFICATIONS_TAB_NAME}] 에 남아 있습니다.`

/** 화면에 올릴 한 벌. `warning` 은 본문과 **따로** 그려지는 «행동» 한 줄이다. */
export interface PriceAlertUndeliveredNotice {
  text: string
  warning: string
  /** 누르면 고칠 자리로 데려갈 수 있는 갈래인가(연동·알림 설정 문제일 때만). */
  openMyPage: boolean
}

/**
 * 갈래마다 **무엇이 있었나**를 한 마디로 적는다(머리말 뒤에 붙는 꼬리).
 *
 * ★왜 따로 뺐나(2026-09-23 조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ²)★ 같은 갈래를 **두 자리**에서 적게 됐다 —
 * 그 순간의 토스트(`priceAlertUndeliveredNotice`)와, 나중에 되돌아보는 목록
 * (`lib/priceAlertMissLog`). 말을 두 벌로 두면 한쪽이 낡는다(이 레인이 반복해 고쳐 온
 * 병이다). 그래서 **꼬리는 여기 한 벌만** 두고 양쪽이 같은 것을 부른다.
 */
export function priceAlertOutcomeReason(outcome: PriceAlertSendOutcome): string {
  switch (outcome) {
    // 서버가 「텔레그램에 못 넣었다」고 **말해 준** 갈래다. 그 뜻만 적는다.
    case 'not_delivered': return '텔레그램이 받지 못했습니다.'
    case 'no_token':
    case 'not_logged_in': return NOT_LOGGED_IN_ACTION_TEXT
    case 'no_answer': return NETWORK_FAIL_REASON
    // 서버가 사유를 안 줬다 — **원인을 고르지 않는다.** 연동을 의심하게 만들면
    // 멀쩡한 고객이 텔레그램 봇을 지우고 다시 잇다가 더 잃는다(`coinReReadFailNote` 와 같은 뜻).
    case 'server_error': return '서버가 알림 요청을 처리하지 못했습니다.'
    case 'delivered': return ''
  }
}

/**
 * 갈래와 종목 이름을 받아 화면에 적을 한 벌을 만든다.
 *
 * `delivered` 면 할 말이 없다(`null`).
 *
 * `savedToInbox` 는 **서버가 그렇다고 말해 준 회**에만 `true` 다
 * (`priceAlertSavedByResponse`) — 그때만 그 알림이 어디 있는지를 한 마디 더 적는다.
 */
export function priceAlertUndeliveredNotice(
  outcome: PriceAlertSendOutcome,
  stockName: string,
  savedToInbox = false,
): PriceAlertUndeliveredNotice | null {
  if (outcome === 'delivered') return null
  // ★아는 만큼만 붙인다★ 서버가 `saved:true` 라고 말해 준 회에만 어디 있는지를 적는다.
  //   모르는 회에 적으면 고객이 빈 알림함을 열게 된다(§178).
  const kept = savedToInbox ? ` ${PRICE_ALERT_KEPT_IN_INBOX}` : ''
  const text = `${priceAlertUndeliveredHead(stockName)} — ${priceAlertOutcomeReason(outcome)}${kept}`
  switch (outcome) {
    case 'not_delivered':
      // 고칠 자리가 있는 **유일한** 갈래다 — 눌러서 데려간다.
      return { text, warning: PRICE_ALERT_FIX_HERE, openMyPage: true }
    case 'no_token':
    case 'not_logged_in':
      return { text, warning: '', openMyPage: false }
    case 'no_answer':
    case 'server_error':
      return { text, warning: NETWORK_FAIL_RETRY_ADVICE, openMyPage: false }
  }
}
