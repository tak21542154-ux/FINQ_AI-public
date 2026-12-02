import { describe, it, expect } from 'vitest'
import {
  priceAlertSendAllowed, priceAlertAttemptSlot, priceAlertSentSlot,
  priceAlertDeliveredByResponse,
  PRICE_ALERT_COOLDOWN_MS, PRICE_ALERT_RETRY_MS, PRICE_ALERT_MAX_ATTEMPTS,
  type PriceAlertSendSlot,
} from './priceAlertSendGate'

// 「보유 종목 가격 변동 알림」을 다시 보낼지 정하는 규칙.
// ★핵심은 «보낸 회만 한 시간을 쓴다» 다★ 종전에는 발송 결과를 보지도 않고 쿨다운을
// 찍어, 텔레그램이 한 글자도 못 받은 회도 한 시간 동안 조용했다.

const slot = (o: Partial<PriceAlertSendSlot>): PriceAlertSendSlot =>
  ({ at: 0, sent: false, attempts: 1, ...o })

describe('priceAlertSendAllowed', () => {
  it('기록이 없으면 보낸다', () => {
    expect(priceAlertSendAllowed(undefined, 1_000)).toBe(true)
    expect(priceAlertSendAllowed(null, 1_000)).toBe(true)
  })

  it('★보낸 회는 종전과 똑같이 1시간을 쓴다★ 스팸 방지 간격은 한 글자도 안 바꿨다', () => {
    const s = slot({ at: 0, sent: true, attempts: 0 })
    expect(priceAlertSendAllowed(s, PRICE_ALERT_COOLDOWN_MS - 1)).toBe(false)
    expect(priceAlertSendAllowed(s, PRICE_ALERT_COOLDOWN_MS)).toBe(true)
  })

  it('★보냈는지 확인 못 한 회는 1분 뒤 다시 본다★ 이것이 종전에 없던 갈래다', () => {
    const s = slot({ at: 0, sent: false, attempts: 1 })
    expect(priceAlertSendAllowed(s, PRICE_ALERT_RETRY_MS - 1)).toBe(false)
    expect(priceAlertSendAllowed(s, PRICE_ALERT_RETRY_MS)).toBe(true)
    // 종전 규칙이었다면 한 시간 전에는 무엇도 안 보냈다.
    expect(PRICE_ALERT_RETRY_MS).toBeLessThan(PRICE_ALERT_COOLDOWN_MS)
  })

  it('★1초 폴링이 응답을 기다리는 사이에 또 보내지 않는다★', () => {
    const s = priceAlertAttemptSlot(undefined, 0)
    expect(priceAlertSendAllowed(s, 1_000)).toBe(false)
  })

  it('★영원히 두드리지 않는다★ 횟수를 다 쓰면 종전과 같은 간격으로 물러선다', () => {
    const s = slot({ at: 0, sent: false, attempts: PRICE_ALERT_MAX_ATTEMPTS })
    expect(priceAlertSendAllowed(s, PRICE_ALERT_RETRY_MS)).toBe(false)
    expect(priceAlertSendAllowed(s, PRICE_ALERT_COOLDOWN_MS)).toBe(true)
  })
})

describe('priceAlertAttemptSlot', () => {
  it('첫 시도는 1회로 센다', () => {
    expect(priceAlertAttemptSlot(undefined, 500)).toEqual({ at: 500, sent: false, attempts: 1 })
  })

  it('확인 못 한 기록 위에 다시 시도하면 횟수를 이어 센다', () => {
    const s = priceAlertAttemptSlot(slot({ at: 0, attempts: 1 }), PRICE_ALERT_RETRY_MS)
    expect(s.attempts).toBe(2)
    expect(s.at).toBe(PRICE_ALERT_RETRY_MS)
  })

  it('★보냈던 기록 위의 새 회는 횟수를 처음부터 센다★ 다른 도달이다', () => {
    const s = priceAlertAttemptSlot(
      slot({ at: 0, sent: true, attempts: 0 }),
      PRICE_ALERT_COOLDOWN_MS,
    )
    expect(s.attempts).toBe(1)
  })
})

describe('priceAlertSentSlot', () => {
  it('★쿨다운은 임계값을 넘은 순간부터 센다★ 응답이 늦게 와도 그 시각이 아니다', () => {
    const s = priceAlertSentSlot(slot({ at: 100, attempts: 1 }), 100)
    expect(s).toEqual({ at: 100, sent: true, attempts: 0 })
  })

  it('★늦게 온 응답이 더 최근 시도를 덮지 않는다★', () => {
    const newer = slot({ at: 5_000, attempts: 2 })
    expect(priceAlertSentSlot(newer, 100)).toBe(newer)
  })
})

describe('종전 규칙과 무엇이 갈리는가', () => {
  // 종전: 발송 결과를 안 보고 늘 `at = now` 를 찍었다 → 아래 둘이 구별되지 않았다.
  it('★못 보낸 회와 보낸 회가 갈린다★', () => {
    const failed = priceAlertAttemptSlot(undefined, 0)
    const sent = priceAlertSentSlot(failed, 0)
    const at = PRICE_ALERT_RETRY_MS
    expect(priceAlertSendAllowed(failed, at)).toBe(true)
    expect(priceAlertSendAllowed(sent, at)).toBe(false)
  })
})

describe('priceAlertDeliveredByResponse', () => {
  it('★200 인데 `{ok:false}` 인 회를 «보냈다» 로 안 읽는다★ 종전에는 본문을 읽지도 않았다', () => {
    expect(priceAlertDeliveredByResponse(true, { ok: false })).toBe(false)
  })

  it('텔레그램이 받은 회만 참이다', () => {
    expect(priceAlertDeliveredByResponse(true, { ok: true })).toBe(true)
  })

  it('★401·403·5xx 는 보낸 것이 아니다★', () => {
    expect(priceAlertDeliveredByResponse(false, { ok: true })).toBe(false)
    expect(priceAlertDeliveredByResponse(false, null)).toBe(false)
  })

  it('★모르는 것을 «보냈다» 로 지어내지 않는다★ 본문이 JSON 이 아니거나 키가 없으면 거짓이다', () => {
    expect(priceAlertDeliveredByResponse(true, null)).toBe(false)
    expect(priceAlertDeliveredByResponse(true, 'ok')).toBe(false)
    expect(priceAlertDeliveredByResponse(true, {})).toBe(false)
    expect(priceAlertDeliveredByResponse(true, { ok: 'true' })).toBe(false)
    expect(priceAlertDeliveredByResponse(true, { ok: 1 })).toBe(false)
  })
})
