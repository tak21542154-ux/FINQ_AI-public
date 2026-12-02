import { describe, it, expect } from 'vitest'
import {
  priceAlertOutcomeFromResponse, priceAlertSavedByResponse, priceAlertShouldNotice,
  priceAlertUndeliveredNotice, priceAlertUndeliveredHead,
  PRICE_ALERT_FIX_HERE, PRICE_ALERT_KEPT_IN_INBOX,
} from './priceAlertUndeliveredNotice'
import { PRICE_ALERT_MAX_ATTEMPTS, type PriceAlertSendSlot } from './priceAlertSendGate'
import {
  MYPAGE_BUTTON_NAME, NOTIFICATIONS_TAB_NAME, TELEGRAM_SETTING_NAME, TRADING_TAB_NAME,
} from './onboardingStepGuide'

const slot = (o: Partial<PriceAlertSendSlot>): PriceAlertSendSlot =>
  ({ at: 0, sent: false, attempts: 1, ...o })

describe('priceAlertOutcomeFromResponse — 갈래를 버리지 않는다', () => {
  it('200 + {ok:true} 만 «받았다» 다', () => {
    expect(priceAlertOutcomeFromResponse(true, 200, { ok: true })).toBe('delivered')
  })

  it('★200 인데 {ok:false} — 텔레그램이 받지 못한 회다★ (연동 없음·알림 꺼짐)', () => {
    expect(priceAlertOutcomeFromResponse(true, 200, { ok: false })).toBe('not_delivered')
  })

  it('본문이 JSON 이 아니거나 ok 키가 없으면 «받았다» 로 안 바꾼다(§178)', () => {
    expect(priceAlertOutcomeFromResponse(true, 200, null)).toBe('not_delivered')
    expect(priceAlertOutcomeFromResponse(true, 200, {})).toBe('not_delivered')
    expect(priceAlertOutcomeFromResponse(true, 200, { ok: 'true' })).toBe('not_delivered')
  })

  it('401·403 은 세션이 끝난 것이고, 그 밖의 실패와 갈린다', () => {
    expect(priceAlertOutcomeFromResponse(false, 401, null)).toBe('not_logged_in')
    expect(priceAlertOutcomeFromResponse(false, 403, null)).toBe('not_logged_in')
    expect(priceAlertOutcomeFromResponse(false, 500, null)).toBe('server_error')
    expect(priceAlertOutcomeFromResponse(false, 502, null)).toBe('server_error')
  })
})

describe('priceAlertShouldNotice — 언제 말하나', () => {
  it('보낸 회는 할 말이 없다', () => {
    expect(priceAlertShouldNotice(slot({ sent: true, attempts: 0 }), false)).toBe(false)
  })

  it('★세 번을 다 쓰기 전에는 말하지 않는다★ 1분 뒤 다시 보는 중이다', () => {
    for (let n = 1; n < PRICE_ALERT_MAX_ATTEMPTS; n++) {
      expect(priceAlertShouldNotice(slot({ attempts: n }), false)).toBe(false)
    }
  })

  it('세 번을 다 쓰고도 못 보냈으면 말한다 — 그 도달은 영영 안 간다', () => {
    expect(priceAlertShouldNotice(slot({ attempts: PRICE_ALERT_MAX_ATTEMPTS }), false)).toBe(true)
  })

  it('★한 실행에 한 번만 말한다★ 보유가 열 종목이어도 원인은 하나다', () => {
    expect(priceAlertShouldNotice(slot({ attempts: PRICE_ALERT_MAX_ATTEMPTS }), true)).toBe(false)
  })

  it('기록이 없으면 말할 것도 없다', () => {
    expect(priceAlertShouldNotice(undefined, false)).toBe(false)
    expect(priceAlertShouldNotice(null, false)).toBe(false)
  })
})

describe('priceAlertUndeliveredNotice — 무슨 말을 하나', () => {
  it('보낸 회에는 아무 말도 안 한다', () => {
    expect(priceAlertUndeliveredNotice('delivered', '삼성전자')).toBeNull()
  })

  it('어느 갈래든 «어느 종목이 왜 안 갔나» 를 먼저 적는다', () => {
    for (const o of ['not_delivered', 'no_token', 'not_logged_in', 'no_answer', 'server_error'] as const) {
      const n = priceAlertUndeliveredNotice(o, '삼성전자')
      expect(n).not.toBeNull()
      expect(n!.text.startsWith(priceAlertUndeliveredHead('삼성전자'))).toBe(true)
      expect(n!.text).toContain('삼성전자')
    }
  })

  it('앞머리는 «몇 번 시도했는지» 를 지어내지 않고 실제 한도를 적는다', () => {
    expect(priceAlertUndeliveredHead('카카오')).toContain(`${PRICE_ALERT_MAX_ATTEMPTS}번 시도`)
  })

  it('★텔레그램이 못 받은 회만 고칠 자리로 데려간다★ 화면이 실제로 그리는 글자를 적는다', () => {
    const n = priceAlertUndeliveredNotice('not_delivered', '삼성전자')!
    expect(n.openMyPage).toBe(true)
    expect(n.warning).toBe(PRICE_ALERT_FIX_HERE)
    expect(n.warning).toContain(MYPAGE_BUTTON_NAME)
    expect(n.warning).toContain(TELEGRAM_SETTING_NAME)
  })

  it('★서버가 사유를 안 준 회에 연동을 의심하게 만들지 않는다(원인을 고르지 않는다)★', () => {
    for (const o of ['server_error', 'no_answer'] as const) {
      const n = priceAlertUndeliveredNotice(o, '삼성전자')!
      expect(n.openMyPage).toBe(false)
      expect(n.text).not.toContain('텔레그램이 받지 못했습니다')
      expect(n.warning).not.toContain(TELEGRAM_SETTING_NAME)
    }
  })

  it('로그인이 풀린 회는 다시 로그인하라고만 한다 — 없는 길을 누르게 하지 않는다', () => {
    for (const o of ['no_token', 'not_logged_in'] as const) {
      const n = priceAlertUndeliveredNotice(o, '삼성전자')!
      expect(n.openMyPage).toBe(false)
      expect(n.text).toContain('로그인')
    }
  })

  it('말은 전부 한국어다 — 영어 한 줄을 화면에 올리지 않는다', () => {
    for (const o of ['not_delivered', 'no_token', 'not_logged_in', 'no_answer', 'server_error'] as const) {
      const n = priceAlertUndeliveredNotice(o, '삼성전자')!
      expect(/[a-z]{4,}/i.test(n.text.replace(/HTTP/g, ''))).toBe(false)
    }
  })
})

describe('priceAlertSavedByResponse — 「앱 알림함에 남았다」는 서버가 말해 준 회만이다', () => {
  it('200 + {saved:true} 만 참이다', () => {
    expect(priceAlertSavedByResponse(true, { ok: false, saved: true })).toBe(true)
  })

  it('★텔레그램이 못 받아도 알림함에는 남을 수 있다 — 두 값을 따로 읽는다★', () => {
    const body = { ok: false, saved: true }
    expect(priceAlertOutcomeFromResponse(true, 200, body)).toBe('not_delivered')
    expect(priceAlertSavedByResponse(true, body)).toBe(true)
  })

  it('★모르는 회를 «남았다» 로 바꾸지 않는다(§178)★', () => {
    // 키가 없다 · 불리언이 아니다 · 본문이 JSON 이 아니다 · HTTP 가 실패했다
    expect(priceAlertSavedByResponse(true, { ok: false })).toBe(false)
    expect(priceAlertSavedByResponse(true, { saved: 'true' })).toBe(false)
    expect(priceAlertSavedByResponse(true, { saved: 1 })).toBe(false)
    expect(priceAlertSavedByResponse(true, null)).toBe(false)
    expect(priceAlertSavedByResponse(true, 'saved')).toBe(false)
    expect(priceAlertSavedByResponse(false, { saved: true })).toBe(false)
  })

  it('서버가 「못 남겼다」고 답한 회도 거짓이다', () => {
    expect(priceAlertSavedByResponse(true, { ok: false, saved: false })).toBe(false)
  })
})

describe('priceAlertUndeliveredNotice — 알림이 «어디 있는지»를 말한다', () => {
  it('★연동 안 한 고객이 겪던 일 — 이제 그 알림이 앱 어디에 있는지 듣는다★', () => {
    const n = priceAlertUndeliveredNotice('not_delivered', '삼성전자', true)!
    expect(n.text).toContain(PRICE_ALERT_KEPT_IN_INBOX)
    expect(n.text).toContain(NOTIFICATIONS_TAB_NAME)
    expect(n.text).toContain(TRADING_TAB_NAME)
  })

  it('★고칠 자리는 종전 그대로다 — 이 조각은 그것을 안 바꾼다★', () => {
    const n = priceAlertUndeliveredNotice('not_delivered', '삼성전자', true)!
    expect(n.warning).toBe(PRICE_ALERT_FIX_HERE)
    expect(n.openMyPage).toBe(true)
  })

  it('★서버가 안 말해 준 회에는 한 글자도 안 붙인다 — 빈 알림함을 열게 하지 않는다★', () => {
    for (const o of ['not_delivered', 'no_token', 'not_logged_in', 'no_answer', 'server_error'] as const) {
      const n = priceAlertUndeliveredNotice(o, '삼성전자', false)!
      expect(n.text).not.toContain(NOTIFICATIONS_TAB_NAME)
      // 셋째 인자를 안 주면 종전과 글자까지 같다.
      expect(n.text).toBe(priceAlertUndeliveredNotice(o, '삼성전자')!.text)
    }
  })

  it('보냈으면 여전히 할 말이 없다 — `saved` 가 그것을 바꾸지 않는다', () => {
    expect(priceAlertUndeliveredNotice('delivered', '삼성전자', true)).toBeNull()
  })

  it('붙는 한 줄도 한국어다 — 영어를 화면에 올리지 않는다', () => {
    const n = priceAlertUndeliveredNotice('not_delivered', '삼성전자', true)!
    expect(/[a-z]{4,}/i.test(n.text)).toBe(false)
  })
})
