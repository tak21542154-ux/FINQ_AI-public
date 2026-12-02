/**
 * paperMode — 모의투자 모드가 자산군마다 실제로 무엇에 붙는지.
 *
 * 못박는 것: 「모의니까 시크릿은 필요 없다」는 종전 규칙이 되살아나지 않게 한다.
 * 국내주식 OpenAPI(증권사 모의서버)·해외주식(페이퍼)·코인 글로벌(테스트넷)은
 * 모의에서도 시크릿을 쓴다 — 입력칸이 없으면 백엔드가 조용히 로컬 목으로 떨어진다.
 */
import { describe, it, expect } from 'vitest'
import { paperModeInfo, isAlwaysPaperBroker, isEffectivePaperRegistration } from './paperMode'

describe('paperModeInfo', () => {
  it('자산군이나 연결방식이 안 골라졌으면 아무 말도 하지 않는다', () => {
    expect(paperModeInfo('', '')).toBeNull()
    expect(paperModeInfo('stock', '')).toBeNull()
    expect(paperModeInfo('', 'openapi')).toBeNull()
    expect(paperModeInfo(undefined, undefined)).toBeNull()
  })

  it('국내주식 OpenAPI 모의 — 모의 전용 앱키/시크릿이 둘 다 필요하다', () => {
    const i = paperModeInfo('stock', 'openapi', 'kiwoom')!
    expect(i.kind).toBe('broker-demo')
    expect(i.needsKey).toBe(true)
    expect(i.needsSecret).toBe(true)
    expect(i.text).toContain('모의투자 전용')
    expect(i.keyWarning).toContain('실전 앱키')
  })

  it('국내주식 OCX 모의 — 브리지/HTS 에 붙지 않고 키도 안 쓴다', () => {
    const i = paperModeInfo('stock', 'ocx', 'kiwoom')!
    expect(i.kind).toBe('builtin')
    expect(i.needsKey).toBe(false)
    expect(i.needsSecret).toBe(false)
    expect(i.text).toContain('브리지')
  })

  it('해외주식 알파카 모의 — 페이퍼 계정 키/시크릿이 필요하다', () => {
    const i = paperModeInfo('us_stock', 'apikey', 'alpaca')!
    expect(i.kind).toBe('broker-demo')
    expect(i.needsSecret).toBe(true)
    expect(i.text).toContain('paper-api.alpaca.markets')
  })

  it('해외주식 한국투자(kis_us) 모의 — 알파카가 아니라 KIS 모의투자라고 적는다', () => {
    const i = paperModeInfo('us_stock', 'apikey', 'kis_us')!
    expect(i.text).toContain('한국투자 모의투자')
    expect(i.text).not.toContain('알파카')
    expect(i.needsSecret).toBe(true)
  })

  it('코인 국내 모의 — 실시세 가상체결, 키를 요구하지 않는다', () => {
    const i = paperModeInfo('crypto', 'apikey', 'upbit')!
    expect(i.kind).toBe('builtin')
    expect(i.needsKey).toBe(false)
    expect(i.needsSecret).toBe(false)
    expect(i.text).toContain('주문이 나가지 않습니다')
  })

  /*
    ★잰 것은 «문구» 가 아니라 «주장» 이다★ 코인 모의 계좌는 백엔드에서 **계정당 하나**다
    (`adapters/unified_registry.py` `_paper_crypto_broker(user_id)` →
    `PaperCryptoBroker(user_id=…)` → `load_account(db, user_id, 'crypto')` 한 행).
    그래서 코인 모의 인스턴스를 **둘째로** 만드는 고객은 새 1,000만원을 받지 못하고
    쓰던 잔고에서 이어 쓴다. PC 는 그 사실을 합계에서 이미 쓰면서
    (`sharedPaperAccount.ts`) 계좌를 만드는 화면에서는 말하지 않았다.
    주식 내장 모의는 캐시 키에 `instance_id` 가 들어가 인스턴스마다 갈리므로
    이 말을 그쪽으로 넓히면 안 된다.
  */
  it('코인 모의는 «계정당 하나라 잔고가 이어진다» 를 등록 화면에서 말한다(§178)', () => {
    const coin = paperModeInfo('crypto', 'apikey', 'upbit')!.text
    expect(coin).toContain('계정당 하나')
    expect(coin).toContain('이어집니다')
    // 처음 한 번의 금액은 아는 값이라 말한다(`DEFAULT_CRYPTO_SEED_CASH`).
    expect(coin).toContain('1,000만원')
    // 둘째 인스턴스에 거짓이 되는 주장은 없어야 한다.
    expect(coin).not.toContain('으로 시작합니다')
  })

  it('코인 쪽 사실(«계정당 하나»)을 다른 자산군으로 넓혀 말하지 않는다', () => {
    for (const [ac, conn, broker] of [
      ['stock', 'openapi', 'mock'],
      ['stock', 'ocx', 'kiwoom'],
      ['stock', 'openapi', 'kiwoom'],
      ['us_stock', 'apikey', 'alpaca'],
      ['spot', 'apikey', 'binance'],
      ['futures', 'apikey', 'binance'],
    ] as const) {
      expect(paperModeInfo(ac, conn, broker)!.text).not.toContain('계정당 하나')
    }
  })

  /*
    ★금액은 «우리가 아는 자리» 에서만 말한다(§178)★ 주식 내장 모의는 어댑터 캐시 키에
    `instance_id` 가 들어가고(`adapters/unified_registry.py:300`·`:466`) DB 를 안 타므로
    새 인스턴스가 정말로 `DEFAULT_SEED_CASH`(1,000만원)에서 시작한다. 증권사 모의투자
    서버·알파카 페이퍼·거래소 테스트넷의 잔고는 **거기서 정해진다** — 우리가 아니다.
    폰은 이 말을 이미 한다(`alpha-mobile/src/lib/paperMode.ts` `SEED_TEXT` · 그쪽 시험이
    같은 것을 못박는다). PC 만 «얼마로 시작하는지» 를 한 곳도 말하지 않았다.
  */
  it('주식 내장 모의는 «1,000만원으로 시작합니다» 를 등록 전에 말한다', () => {
    for (const [ac, conn, broker] of [
      ['stock', 'openapi', 'mock'],
      ['stock', 'ocx', 'kiwoom'],
    ] as const) {
      const text = paperModeInfo(ac, conn, broker)!.text
      expect(text).toContain('1,000만원')
      expect(text).toContain('으로 시작합니다')
    }
  })

  it('남이 정하는 잔고는 금액을 지어내지 않는다', () => {
    for (const [ac, conn, broker] of [
      ['stock', 'openapi', 'kiwoom'],
      ['us_stock', 'apikey', 'alpaca'],
      ['us_stock', 'apikey', 'kis_us'],
      ['spot', 'apikey', 'binance'],
      ['futures', 'apikey', 'binance'],
    ] as const) {
      const text = paperModeInfo(ac, conn, broker)!.text
      expect(text).not.toContain('1,000만원')
      expect(text).not.toContain('으로 시작합니다')
    }
  })

  it('증권사 모의투자 서버 갈래는 잔고가 어디 것인지 말한다', () => {
    const text = paperModeInfo('stock', 'openapi', 'kiwoom')!.text
    expect(text).toContain('잔고는 증권사 모의투자 계좌를 그대로 따릅니다')
  })

  it('코인 글로벌 현물·선물 모의 — 테스트넷 키/시크릿이 필요하다', () => {
    for (const ac of ['spot', 'futures'] as const) {
      const i = paperModeInfo(ac, 'apikey', 'binance')!
      expect(i.kind).toBe('exchange-testnet')
      expect(i.needsKey).toBe(true)
      expect(i.needsSecret).toBe(true)
      expect(i.keyWarning).toContain('테스트넷')
    }
  })

  it('국내 선물·옵션 — 모의에서도 주문이 전송되지 않는다고 못박는다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const i = paperModeInfo(ac, 'openapi', 'kis')!
      expect(i.kind).toBe('no-order')
      expect(i.needsKey).toBe(false)
      expect(i.text).toContain('주문이 전송되지 않습니다')
    }
  })

  it('모의에서 시크릿을 쓰는 자산군은 반드시 키도 함께 요구한다', () => {
    const cases = [
      paperModeInfo('stock', 'openapi', 'kiwoom')!,
      paperModeInfo('us_stock', 'apikey', 'alpaca')!,
      paperModeInfo('spot', 'apikey', 'binance_spot')!,
      paperModeInfo('futures', 'apikey', 'bybit')!,
    ]
    for (const i of cases) expect(i.needsSecret && i.needsKey).toBe(true)
  })

  it('§178 — 뭉뚱그린 "모의투자 환경" 같은 말을 쓰지 않는다', () => {
    const all = (['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures'] as const)
      .map((ac) => paperModeInfo(ac, ac === 'stock' || ac === 'kr_futures' ? 'openapi' : 'apikey', 'kiwoom')!)
    for (const i of all) {
      expect(i.text.length).toBeGreaterThan(20)
      expect(i.text).not.toContain('모의투자 환경에서 테스트')
    }
  })
})

// ★모의투자(`mock`)를 PC 에서도 고를 수 있게 한 자리 (BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★
// 백엔드는 `broker_type == 'mock'` 을 `connection_type`·`is_mock` 을 읽기 **전에**
// 갈라내 `MockBroker` 로 보낸다(`unified_registry.py`). 화면이 앱키를 받으러 가라고
// 시키면 있지도 않은 것을 요구하는 셈이다(§178).
describe('isAlwaysPaperBroker — 토글과 무관하게 가상체결인 브로커', () => {
  it('국내주식 mock 은 true, 다른 국내주식은 false', () => {
    expect(isAlwaysPaperBroker('stock', 'mock')).toBe(true)
    expect(isAlwaysPaperBroker('stock', 'MOCK')).toBe(true)
    expect(isAlwaysPaperBroker('stock', 'kiwoom')).toBe(false)
    expect(isAlwaysPaperBroker('stock', undefined)).toBe(false)
  })

  it('★이 목록을 넓히지 않는다★ 다른 자산군에서는 mock 이어도 false', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures'] as const) {
      expect(isAlwaysPaperBroker(ac, 'mock')).toBe(false)
    }
  })

  it('mock 은 연결 방식과 무관하게 키를 요구하지 않는다 — 예전엔 「모의투자 전용 앱키」를 시켰다', () => {
    for (const lm of ['openapi', 'ocx'] as const) {
      const info = paperModeInfo('stock', lm, 'mock')!
      expect(info.kind).toBe('builtin')
      expect(info.needsKey).toBe(false)
      expect(info.needsSecret).toBe(false)
      expect(info.keyWarning).toBeUndefined()
    }
  })
})

/**
 * ★첫 로그인 계좌 연결 2단계에는 모의투자 토글이 0곳이다★
 * 그런데 고객은 거기서 국내주식 「모의투자」(`broker_type='mock'`)를 고를 수 있다.
 * 토글만 보면 그 계좌가 `is_mock:false` 로 저장돼 계좌 표에 「실계좌」로 서고,
 * 쓰지도 않는 App Key 를 받으러 가라고 시킨다(§178).
 */
describe('isEffectivePaperRegistration — 토글이 없는 화면도 가상체결을 알아본다', () => {
  it('토글이 꺼져 있어도 국내주식 mock 은 가상체결이다', () => {
    expect(isEffectivePaperRegistration('stock', 'mock', false)).toBe(true)
  })

  it('토글을 켜면 어느 브로커든 가상체결이다', () => {
    expect(isEffectivePaperRegistration('stock', 'kiwoom', true)).toBe(true)
    expect(isEffectivePaperRegistration('crypto', 'upbit', true)).toBe(true)
  })

  it('★넓혀 말하지 않는다★ 토글이 꺼진 실계좌는 그대로 실계좌다', () => {
    expect(isEffectivePaperRegistration('stock', 'kiwoom', false)).toBe(false)
    expect(isEffectivePaperRegistration('crypto', 'upbit', false)).toBe(false)
    expect(isEffectivePaperRegistration('us_stock', 'alpaca', false)).toBe(false)
    expect(isEffectivePaperRegistration('', '', false)).toBe(false)
  })

  it('mock 이라는 이름이 국내주식 밖에서 쓰이면 지어내지 않는다', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures'] as const) {
      expect(isEffectivePaperRegistration(ac, 'mock', false)).toBe(false)
    }
  })
})
