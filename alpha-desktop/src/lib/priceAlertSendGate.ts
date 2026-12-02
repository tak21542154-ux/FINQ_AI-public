/**
 * 「보유 종목 가격 변동 알림」을 **다시 보낼지**를 정하는 규칙.
 *
 * 왜 있나 — 실측(2026-09-23 · 소스로 셌다):
 *   `hooks/usePriceAlerts.ts` 는 평균단가 대비 ±2/5/10% 도달을 잡으면
 *   `sendMarketAlert(...).catch(() => {})` 로 **보내 놓고 결과를 보지 않은 채**
 *   곧바로 1시간 쿨다운을 찍었다. 그런데 그 발송은 다음 갈래에서 **전송 0건**으로
 *   끝난다:
 *     ⑴ `POST /api/user/telegram/market-alert` 는 200 으로 답하면서 본문에
 *        `{"ok": false}` 를 준다 — chat_id 미등록 · 알림 꺼짐 · 텔레그램 API 실패
 *        (`app/api/routes/user_settings.py:210` → `notify_market_alert`).
 *        종전 코드는 **본문을 읽지도 않았다.**
 *     ⑵ 세션이 끝난 회(401·403) · 서버가 내려간 회(5xx) — `res.ok` 조차 안 봤다.
 *     ⑶ 토큰이 아직 없는 회 — 함수 맨 위에서 조용히 돌아섰다.
 *   그래도 쿨다운은 찍혔으므로 그 종목·그 임계값의 알림은 **한 시간 동안 영영 안 온다.**
 *   10초 뒤에 백엔드가 살아나도, 1분 뒤에 고객이 다시 로그인해도 마찬가지다.
 *
 * 규칙: **텔레그램이 실제로 받은 회만** 1시간을 쓴다. 받았는지 확인하지 못한 회는
 *   짧게 다시 본다 — 다만 영원히 두드리지는 않는다(`PRICE_ALERT_MAX_ATTEMPTS`).
 *
 * ★같은 알림이 두 번 갈 수 있다 — 일부러 그렇게 뒀다★ 응답을 못 받은 회(네트워크
 *   끊김)는 서버가 이미 보냈을 수도 있다. 그래도 다시 본다 — 이것은 **주문이 아니라**
 *   **알림**이다. 잃을 때의 값(고객이 −10% 도달을 모른 채 지나간다)이 겹칠 때의 값
 *   (텔레그램에 같은 줄이 한 번 더 뜬다)보다 훨씬 크다. 그래서 횟수를 셋으로 막는다.
 *   ★주문 경로에는 이 모듈을 쓰지 마라★ 비멱등 요청의 재시도 금지는 그대로다
 *   (`api/backend.ts`·`lib/hydrateRetryPlan.ts` 머리말과 같은 뜻이다).
 */

/** 실제로 보낸 뒤 같은 종목·같은 임계값을 다시 보내지 않는 시간. 종전 값 그대로다. */
export const PRICE_ALERT_COOLDOWN_MS = 60 * 60 * 1000

/** 보냈는지 확인하지 못한 회에 다시 볼 간격. */
export const PRICE_ALERT_RETRY_MS = 60 * 1000

/**
 * 확인하지 못한 채 이어 볼 최대 횟수(첫 시도를 포함한다).
 * 텔레그램을 아예 연동하지 않은 고객에게는 `{ok:false}` 가 **영구적**이라
 * 여기서 멈추지 않으면 1초 폴링이 끝없이 POST 한다.
 */
export const PRICE_ALERT_MAX_ATTEMPTS = 3

/** 한 종목·한 임계값의 마지막 시도 기록. */
export interface PriceAlertSendSlot {
  /** 마지막으로 **시도한** 시각(ms). 보냈으면 그 회의 시도 시각이다. */
  at: number
  /** 텔레그램이 실제로 받았는가(`{ok:true}`). 확인 못 했으면 `false`. */
  sent: boolean
  /** 확인하지 못한 채 이어 시도한 횟수. `sent` 면 세지 않는다. */
  attempts: number
}

/**
 * 지금 보낼 수 있는가.
 *
 * - 기록이 없다 → 보낸다.
 * - 보냈다 → 1시간 뒤부터.
 * - 확인 못 했고 아직 횟수가 남았다 → 1분 뒤부터.
 * - 확인 못 했고 횟수를 다 썼다 → 1시간 뒤부터(종전과 같은 간격으로 물러선다).
 */
export function priceAlertSendAllowed(
  slot: PriceAlertSendSlot | undefined | null,
  now: number,
): boolean {
  if (!slot) return true
  const since = now - slot.at
  if (slot.sent) return since >= PRICE_ALERT_COOLDOWN_MS
  if (slot.attempts < PRICE_ALERT_MAX_ATTEMPTS) return since >= PRICE_ALERT_RETRY_MS
  return since >= PRICE_ALERT_COOLDOWN_MS
}

/**
 * 보내 보기 **직전**에 찍는 기록.
 *
 * 결과를 기다리지 않고 먼저 찍는다 — 1초 폴링이 응답을 기다리는 사이에 같은 회를
 * 또 보내지 않게 하려는 것이다(종전 코드도 같은 이유로 곧바로 찍었다).
 */
export function priceAlertAttemptSlot(
  prev: PriceAlertSendSlot | undefined | null,
  now: number,
): PriceAlertSendSlot {
  // 보냈던 기록 위에 새로 시도하는 회(쿨다운이 지났다)는 횟수를 처음부터 센다.
  const carried = prev && !prev.sent ? prev.attempts : 0
  return { at: now, sent: false, attempts: carried + 1 }
}

/**
 * 보냈다고 **확인된** 회에 기록을 올린다.
 *
 * `at` 은 «응답이 온 시각» 이 아니라 **도달을 잡은 시각**(`attemptAt`)이다 —
 * 쿨다운 한 시간은 임계값을 넘은 순간부터 세는 것이 종전 뜻이다.
 *
 * ★늦게 온 응답이 더 최근 시도를 덮지 않는다★ 기록의 `at` 이 이 시도보다 뒤면
 * 그 사이에 다시 시도한 것이므로 손대지 않는다.
 */
export function priceAlertSentSlot(
  prev: PriceAlertSendSlot | undefined | null,
  attemptAt: number,
): PriceAlertSendSlot {
  if (prev && prev.at > attemptAt) return prev
  return { at: attemptAt, sent: true, attempts: 0 }
}

/**
 * 서버 응답이 «텔레그램이 받았다» 고 말하는가.
 *
 * `POST /api/user/telegram/market-alert` 는 **200 으로 답하면서** 본문에
 * `{"ok": false}` 를 주는 갈래가 있다 — chat_id 미등록 · 알림 꺼짐 · 텔레그램 API
 * 실패(`app/api/routes/user_settings.py:210` → `notify_market_alert`).
 * 그래서 `res.ok` 만으로는 **보냈는지 알 수 없다.**
 *
 * ★모르는 것을 «보냈다» 로 바꾸지 않는다(§178)★ 본문이 JSON 이 아니거나 `ok` 키가
 * 없거나 불리언이 아니면 `false` 다 — 지어내지 않는다.
 */
export function priceAlertDeliveredByResponse(httpOk: boolean, body: unknown): boolean {
  if (!httpOk) return false
  if (typeof body !== 'object' || body === null) return false
  return (body as { ok?: unknown }).ok === true
}
