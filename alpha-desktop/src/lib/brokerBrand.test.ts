import { describe, it, expect } from 'vitest'
import { BROKER_BRAND, BUILTIN_BROKER_NAMES, brokerBrand, brokerLabel } from './brokerBrand'
import { OCX_KIWOOM_ONLY_BROKER_IDS, VENUE_NOT_BROKER_IDS } from './brokerSupport'
import { BROKERS } from '../types'

describe('brokerBrand — 배지 라벨은 브로커마다 달라야 한다 (조각 ㋑)', () => {
  it('같은 라벨을 쓰는 브로커가 없다', () => {
    const bySharedShort = new Map<string, string[]>()
    for (const [id, brand] of Object.entries(BROKER_BRAND)) {
      bySharedShort.set(brand.short, [...(bySharedShort.get(brand.short) ?? []), id])
    }
    const dup = [...bySharedShort.entries()].filter(([, ids]) => ids.length > 1)
    expect(dup).toEqual([])
  })

  it('한국투자 3계좌(국내주식·해외주식·선물옵션)가 라벨로 갈린다', () => {
    const shorts = ['korea', 'kis_us', 'kis'].map((id) => brokerBrand(id)?.short)
    expect(shorts).toEqual(['KIS국내', 'KIS해외', 'KIS선옵'])
    expect(new Set(shorts).size).toBe(3)
  })

  it('바이낸스 선물·현물이 라벨로 갈린다', () => {
    expect(brokerBrand('binance')?.short).toBe('BN선물')
    expect(brokerBrand('binance_spot')?.short).toBe('BN현물')
  })

  // 조각 ㋒ — `bybit`·`bybit_spot` 은 자동 생성 이름까지 `바이비트 실계좌` 로 같다.
  // 예전엔 현물에 배지가 아예 없어(자산군 아이콘 폴백) 둘을 탭에서 못 갈랐다.
  it('바이비트 선물·현물이 라벨로 갈린다', () => {
    expect(brokerBrand('bybit')?.short).toBe('BY선물')
    expect(brokerBrand('bybit_spot')?.short).toBe('BY현물')
  })

  // 조각 ㋒ — 배지가 빈 브로커는 호출측에서 자산군 아이콘 하나로 뭉친다.
  // `coinbase`·`kraken`·`kucoin`·`bybit_spot` 이 전부 `◎`(spot) 였다.
  it('BROKERS 의 모든 브로커에 배지가 있다', () => {
    expect(BROKERS.filter((b) => !brokerBrand(b.id)).map((b) => b.id)).toEqual([])
  })

  // ★`BROKERS` 만으로는 좁다★ 고르는 목록에는 없어도 **계좌로는 존재하는** id 가 있다
  // (`mock` — PC 온보딩이 직접 만든다). 그것도 이름표가 있어야 하므로 두 표를 합쳐 본다.
  it('배지가 있는 브로커는 전부 BROKERS 또는 BUILTIN_BROKER_NAMES 의 id 다 (오타 방지)', () => {
    const known = new Set([...BROKERS.map((b) => b.id), ...Object.keys(BUILTIN_BROKER_NAMES)])
    expect(Object.keys(BROKER_BRAND).filter((id) => !known.has(id))).toEqual([])
  })

  // 고르는 목록과 겹치면 두 곳에 이름이 따로 적히게 된다 — 어긋나면 화면마다 다른 이름이 뜬다.
  it('BUILTIN_BROKER_NAMES 는 BROKERS 와 겹치지 않는다', () => {
    const known = new Set(BROKERS.map((b) => b.id))
    expect(Object.keys(BUILTIN_BROKER_NAMES).filter((id) => known.has(id))).toEqual([])
  })

  // ★2026-09-10 뒤집었다 (BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★ 종전엔 「고르게 하면 있지도 않은
  // 모의투자 전용 앱키를 요구하게 된다」는 이유로 이름표만 줬다. 그 이유를 없앴으므로
  // (`paperMode.isAlwaysPaperBroker` · `brokerCatalog.loginMethodIsMoot`) 이제 고른다 —
  // 실계좌를 먼저 연결한 PC 고객에게 연습할 길이 0건이던 것이 여기서 막힌다.
  it('모의투자는 고르는 목록(BROKERS)에 있다 — 국내주식 자리', () => {
    const mock = BROKERS.find((b) => b.id === 'mock')
    expect(mock?.name).toBe('모의투자')
    expect(mock?.assetClass).toBe('stock')
  })

  // 폴백은 지우지 않았다 — 서버가 `BROKERS` 에 없는 `brokerType` 을 돌려줄 수 있다.
  it('모르는 브로커는 배지 없음 — 호출측이 자산군 아이콘으로 폴백한다', () => {
    expect(brokerBrand('nope')).toBeNull()
    expect(brokerBrand('')).toBeNull()
  })
})

describe('brokerLabel — 배지 hover 는 내부 id 가 아니라 한글 이름이다', () => {
  it('BROKERS 의 이름을 그대로 쓴다', () => {
    expect(brokerLabel('kis_us')).toBe('한국투자 해외주식(KIS)')
    expect(brokerLabel('kis')).toBe('한국투자 선물옵션(KIS)')
    expect(brokerLabel('korea')).toBe('한국투자증권')
    expect(brokerLabel('binance_spot')).toBe('바이낸스 현물')
  })

  // PC 온보딩('나중에 연동하기(모의)')이 만든 계좌다. 예전엔 화면에 «mock» 이 그대로 나갔다.
  // 이제는 `BROKERS` 에 있으므로 첫 갈래에서 잡힌다 — 이름이 바뀌지 않는지 그대로 못박는다.
  it('mock 은 「모의투자」로 적는다', () => {
    expect(brokerLabel('mock')).toBe('모의투자')
    expect(brokerBrand('mock')?.short).toBe('모의')
  })

  // ★막아 둔 증권사도 «계좌로는» 존재한다 (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴)★
  // 이 함수는 `useInstanceHydrate` 의 `brokerName` 폴백과 `orderAccountLine` 의 주문
  // 계좌 한 줄이 함께 쓴다 — 이름표가 비면 그 자리에 내부 id 가 그대로 나간다.
  it('막아 둔 국내주식과 그 별칭은 한글 증권사 이름으로 적는다', () => {
    expect(brokerLabel('daishin')).toBe('대신증권')
    expect(brokerLabel('cybos')).toBe('대신증권')
    expect(brokerLabel('nh')).toBe('NH투자증권')
    expect(brokerLabel('nhqv')).toBe('NH투자증권')
    expect(brokerLabel('samsungpop')).toBe('삼성증권')
    expect(brokerLabel('miraeasset')).toBe('미래에셋증권')
  })

  it('어댑터가 0건인 해외주식과 거래소 id 도 이름으로 적는다', () => {
    expect(brokerLabel('ibkr')).toBe('인터랙티브 브로커스')
    expect(brokerLabel('schwab')).toBe('Charles Schwab')
    expect(brokerLabel('tdameritrade')).toBe('TD Ameritrade')
    expect(brokerLabel('nxt')).toBe('넥스트레이드 (NXT)')
  })

  // ★고지 문장과 계좌 이름이 같은 표를 본다★ 예전엔 `deadInstanceNotice` 가 제 사본을
  // 들어, 같은 화면에서 고지는 「대신증권 는 …」 인데 계좌 이름은 «daishin» 이었다.
  it('막는 목록의 id 는 전부 이름표가 있다 — 없으면 화면에 내부 id 가 나간다', () => {
    const missing = [...OCX_KIWOOM_ONLY_BROKER_IDS, ...VENUE_NOT_BROKER_IDS]
      .filter((id) => brokerLabel(id) === id)
    expect(missing).toEqual([])
  })

  it('모르는 id 는 이름을 지어내지 않고 id 를 그대로 돌려준다', () => {
    expect(brokerLabel('nope')).toBe('nope')
  })
})
