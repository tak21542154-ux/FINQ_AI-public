import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sniperConfigLoadNote, sniperConfigSummary } from './sniperConfigSummary'

/** 백엔드 기본값 그대로 — `SniperConfig` 의 dataclass 기본값(`wild_sniper.py:39`). */
const DEFAULTS = {
  instance_id: 7,
  exists: false,
  is_testnet: true,
  quote_currency: 'USDT',
  initial_position_usdt: 50,
  max_position_usdt: 500,
  take_profit_pct: 1.5,
  stop_loss_pct: 0.8,
  daily_loss_limit_usdt: 100,
  daily_max_trades: 50,
}

describe('sniperConfigSummary — 켜기 전에 「얼마씩·어떤 한도로·누구 돈으로」를 말한다', () => {
  it('설정을 못 읽었으면 블록을 그리지 않는다', () => {
    expect(sniperConfigSummary(null)).toBeNull()
    expect(sniperConfigSummary(undefined)).toBeNull()
  })

  it('할 말이 하나도 없으면 빈 상자를 그리지 않는다', () => {
    expect(sniperConfigSummary({})).toBeNull()
    expect(sniperConfigSummary({ is_testnet: null, exists: true })).toBeNull()
  })

  it('기본값 — 테스트넷이라는 사실과 다섯 줄을 낸다', () => {
    const v = sniperConfigSummary(DEFAULTS)!
    expect(v.venue!.tone).toBe('test')
    expect(v.venue!.title).toContain('실제 자금이 움직이지 않습니다')
    expect(v.venue!.detail).toContain('가상 체결')
    expect(v.defaultsNote).toContain('기본값')
    expect(v.rows).toEqual([
      { label: '1회 진입 금액', value: '50 USDT' },
      { label: '최대 포지션', value: '500 USDT' },
      { label: '익절 / 손절', value: '+1.5% / -0.8%' },
      { label: '일일 손실 한도', value: '100 USDT' },
      { label: '일일 최대 거래', value: '50회' },
    ])
  })

  it('실거래는 실거래라고 말한다 — 사람 확인 없이 스스로 주문한다는 사실까지', () => {
    const v = sniperConfigSummary({ ...DEFAULTS, is_testnet: false, exists: true })!
    expect(v.venue!.tone).toBe('live')
    expect(v.venue!.title).toContain('실제 자금')
    expect(v.venue!.detail).toContain('사람의 확인을 거치지 않습니다')
    // 저장된 설정이 있으면 「기본값」이라 하지 않는다.
    expect(v.defaultsNote).toBeNull()
  })

  it('★모르면 어느 쪽인지 말하지 않는다(§178)★ — 실거래도 테스트넷도 아니라고 하지 않는다', () => {
    const v = sniperConfigSummary({ ...DEFAULTS, is_testnet: null })!
    expect(v.venue).toBeNull()
    expect(v.rows.length).toBe(5)
  })

  it('숫자가 아니거나 0 이하인 값은 그 줄을 버린다 — 「0」을 한도로 적지 않는다', () => {
    const v = sniperConfigSummary({
      is_testnet: false,
      quote_currency: 'USDT',
      initial_position_usdt: 0,
      max_position_usdt: null,
      take_profit_pct: 1.5,
      stop_loss_pct: -1,
      daily_loss_limit_usdt: Number.NaN,
      daily_max_trades: 0,
    })!
    expect(v.rows).toEqual([{ label: '익절', value: '+1.5%' }])
  })

  it('통화를 모르면 숫자만 적는다 — 틀린 통화보다 안 적는 것이 낫다', () => {
    const v = sniperConfigSummary({
      is_testnet: false,
      quote_currency: '  ',
      initial_position_usdt: 50,
    })!
    expect(v.rows).toEqual([{ label: '1회 진입 금액', value: '50' }])
  })

  it('견적 통화가 USDT 가 아니면 그 통화로 적는다', () => {
    const v = sniperConfigSummary({ ...DEFAULTS, quote_currency: 'krw' })!
    expect(v.rows[0]).toEqual({ label: '1회 진입 금액', value: '50 KRW' })
  })

  it('손절만 있으면 손절만 적는다', () => {
    const v = sniperConfigSummary({ is_testnet: true, stop_loss_pct: 0.8 })!
    expect(v.rows).toEqual([{ label: '손절', value: '-0.8%' }])
  })

  it('바꿀 수 없다는 사실은 늘 적는다 — 못 바꾸는 것도 알아야 한다', () => {
    expect(sniperConfigSummary(DEFAULTS)!.editNote).toContain('바꿀 수 없습니다')
  })

  describe('가동 중인 봇은 시작 시점 설정으로 돈다', () => {
    it('멈춰 있으면 대조하지 않는다', () => {
      const v = sniperConfigSummary(DEFAULTS, { running: false, config: { daily_max_trades: 9 } })!
      expect(v.driftNote).toBeNull()
    })

    it('같으면 아무 말도 하지 않는다', () => {
      const v = sniperConfigSummary(DEFAULTS, {
        running: true,
        config: { daily_loss_limit_usdt: 100, daily_max_trades: 50 },
      })!
      expect(v.driftNote).toBeNull()
    })

    it('스냅샷이 한도를 안 실어 줬으면 어긋났다고 하지 않는다', () => {
      const v = sniperConfigSummary(DEFAULTS, { running: true, config: null })!
      expect(v.driftNote).toBeNull()
    })

    it('어긋나면 재시작해야 적용된다는 사실을 밝힌다', () => {
      const v = sniperConfigSummary(DEFAULTS, {
        running: true,
        config: { daily_loss_limit_usdt: 100, daily_max_trades: 9 },
      })!
      expect(v.driftNote).toContain('시작할 때의 설정')
      expect(v.driftNote).toContain('다시 시작해야')
    })
  })
})

describe('sniperConfigLoadNote — 못 읽었으면 숫자를 대신 적지 않는다', () => {
  it('사유가 있으면 사유까지 적는다', () => {
    expect(sniperConfigLoadNote('네트워크 오류')).toContain('네트워크 오류')
    expect(sniperConfigLoadNote('네트워크 오류')).toContain('불러오지 못했습니다')
  })

  it('사유를 모르면 사유를 지어내지 않는다', () => {
    expect(sniperConfigLoadNote(null)).toBe('이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다.')
    expect(sniperConfigLoadNote('   ')).toBe('이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다.')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ★사본이 갈리지 않게★ PC(`alpha-desktop`)에 같은 파일이 한 벌 있다. 조각 21·22·23
// 이 가격·수량·정지 사유에서 겪은 것과 같다 — 한쪽만 고치면 같은 봇의 「얼마씩·어떤
// 한도로·누구 돈으로」가 PC 와 폰에서 다르게 읽힌다. 두 파일의 **판정 규칙과 문장**이
// 같은지 소스로 대조한다.
describe('PC 사본과 갈리지 않는다', () => {
  const desktopSrc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/sniperConfigSummary.ts'),
    'utf-8',
  )

  it('같은 두 함수가 PC 에도 그대로 있다', () => {
    expect(desktopSrc).toContain('export function sniperConfigSummary')
    expect(desktopSrc).toContain('export function sniperConfigLoadNote')
  })

  it('실거래/테스트넷 판정이 `true`/`false` 두 갈래뿐인 것이 같다', () => {
    expect(desktopSrc).toContain('cfg.is_testnet === true')
    expect(desktopSrc).toContain('cfg.is_testnet === false')
  })

  it('두 화면이 같은 문장으로 말한다', () => {
    expect(desktopSrc).toContain('테스트넷(가상 자금)으로 돕니다')
    expect(desktopSrc).toContain('실계좌 잔고는 바뀌지 않습니다')
    expect(desktopSrc).toContain('정지 전까지 사람의 확인을 거치지 않습니다')
    expect(desktopSrc).toContain('아직 저장한 설정이 없습니다')
    expect(desktopSrc).toContain('봇을 정지했다가 다시 시작해야 적용됩니다')
    expect(desktopSrc).toContain('이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다')
  })

  it('0 이하를 한도로 적지 않는 규칙이 같다', () => {
    expect(desktopSrc).toContain('Number.isFinite(v) && v > 0')
  })
})
