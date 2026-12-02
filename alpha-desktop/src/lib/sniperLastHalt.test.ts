/**
 * 서버 재시작 뒤 「왜 멈췄는지」가 사라지던 자리(BACKLOG ⓐ-2‴ᵖᶜ⁷⁹).
 * 가동 중일 때와 **같은 한 벌**로 설명하는지, 모르는 것을 지어내지 않는지 못박는다.
 */
import { describe, it, expect } from 'vitest'
import { sniperLastHaltView } from './sniperLastHalt'
import { sniperHaltNotice } from './sniperHaltNotice'

const REC = {
  halted_reason: 'daily_loss_limit',
  at: '2026-09-06T05:03:00Z',
  pnl_today: -101.2,
  trades_total: 12,
  open_positions: ['BTC/USDT', 'ETH/USDT'],
  config: {
    quote_currency: 'USDT',
    daily_loss_limit_usdt: 100,
    daily_max_trades: 50,
    is_testnet: true,
  },
}

describe('sniperLastHaltView', () => {
  it('기록이 없으면 배너를 그리지 않는다', () => {
    expect(sniperLastHaltView(null)).toBeNull()
    expect(sniperLastHaltView(undefined)).toBeNull()
    expect(sniperLastHaltView({})).toBeNull()
  })

  it('사유가 문자열이 아니면 «무엇이 있었다»고도 말하지 않는다', () => {
    expect(sniperLastHaltView({ halted_reason: '   ' })).toBeNull()
    expect(sniperLastHaltView({ halted_reason: 123 as unknown as string })).toBeNull()
  })

  it('설명은 가동 중일 때와 같은 한 벌이다 — 서버 재시작 여부로 갈리지 않는다', () => {
    const live = sniperHaltNotice({ halted_reason: REC.halted_reason, config: REC.config })
    expect(sniperLastHaltView(REC)!.notice).toEqual(live)
  })

  it('한도 수치는 기록이 실제로 준 값일 때만 적는다', () => {
    expect(sniperLastHaltView(REC)!.notice.title).toContain('100')
    const noCfg = sniperLastHaltView({ halted_reason: 'daily_loss_limit' })!
    expect(noCfg.notice.title).not.toContain('한도 ')
  })

  it('멈춘 시각을 적는다. 못 읽는 값이면 적지 않는다', () => {
    expect(sniperLastHaltView(REC)!.when).toMatch(/^2026-09-06 \d{2}:\d{2}$/)
    expect(sniperLastHaltView({ ...REC, at: 'nope' })!.when).toBeNull()
    expect(sniperLastHaltView({ ...REC, at: null })!.when).toBeNull()
  })

  // ★조각 30 — ⓐ-1★ 돌던 중 서버가 내려간 갈래는 「언제 멈췄는지」를 모른다(`at: null`).
  // 아는 것은 「언제부터 켜져 있었는지」뿐이다. 그 둘을 섞으면 안 멈춘 시각을 멈춘
  // 시각이라 적게 된다 — 고객이 거래소에서 엉뚱한 구간을 뒤진다.
  it('켜진 시각을 멈춘 시각과 «따로» 낸다', () => {
    const v = sniperLastHaltView({
      halted_reason: 'server_restarted',
      at: null,
      started_at: '2026-09-06T05:03:00Z',
    })!
    expect(v.startedAt).toMatch(/^2026-09-06 \d{2}:\d{2}$/)
    expect(v.when).toBeNull() // 멈춘 시각은 여전히 모른다 — 켜진 시각으로 채우지 않는다
  })

  it('켜진 시각이 없거나 못 읽는 값이면 적지 않는다', () => {
    expect(sniperLastHaltView(REC)!.startedAt).toBeNull() // 기록에 아예 없다
    const bad = { halted_reason: 'server_restarted', started_at: 'nope' }
    expect(sniperLastHaltView(bad)!.startedAt).toBeNull()
    expect(sniperLastHaltView({ ...bad, started_at: '   ' })!.startedAt).toBeNull()
    expect(sniperLastHaltView({ ...bad, started_at: null })!.startedAt).toBeNull()
  })

  it('테스트넷이면 그 손익이 가상임을 밝힌다 — 실계좌 손실로 읽히면 안 된다', () => {
    const v = sniperLastHaltView(REC)!
    expect(v.tally).toContain('-101.2')
    expect(v.tally).toContain('USDT')
    expect(v.tally).toContain('거래 12회')
    expect(v.tally).toContain('테스트넷')
  })

  it('실거래면 실거래라 적고, 모르면 어느 쪽인지 말하지 않는다', () => {
    const real = sniperLastHaltView({ ...REC, config: { ...REC.config, is_testnet: false } })!
    expect(real.tally).toContain('실거래')
    const unknown = sniperLastHaltView({ ...REC, config: { ...REC.config, is_testnet: null } })!
    expect(unknown.tally).not.toContain('테스트넷')
    expect(unknown.tally).not.toContain('실거래')
  })

  it('손익·거래 수가 숫자가 아니면 그 줄을 통째로 버린다', () => {
    const v = sniperLastHaltView({
      halted_reason: 'daily_max_trades',
      pnl_today: null,
      trades_total: null,
    })!
    expect(v.tally).toBeNull()
  })

  it('통화를 모르면 숫자만 적는다 — 단위를 지어내지 않는다', () => {
    const v = sniperLastHaltView({ ...REC, config: { ...REC.config, quote_currency: null } })!
    expect(v.tally).toContain('-101.2')
    expect(v.tally).not.toContain('USDT')
  })

  it('포지션은 0건과 미상을 섞지 않는다', () => {
    expect(sniperLastHaltView(REC)!.openPositions).toEqual(['BTC/USDT', 'ETH/USDT'])
    expect(sniperLastHaltView({ ...REC, open_positions: [] })!.openPositions).toBeNull()
    expect(sniperLastHaltView({ ...REC, open_positions: undefined })!.openPositions).toBeNull()
    expect(sniperLastHaltView({ ...REC, open_positions: [1, 'BTC/USDT', ''] })!.openPositions)
      .toEqual(['BTC/USDT'])
  })

  it('모르는 사유는 뜻을 지어내지 않고 원문을 그대로 넘긴다', () => {
    const v = sniperLastHaltView({ halted_reason: 'something_new' })!
    expect(v.notice.raw).toBe('something_new')
  })

  // ── 마지막으로 살아 있던 시각 (BACKLOG 조각 30 남은 조각 ⓐ-3) ──────────────
  // ★`when`(멈춘 시각)·`startedAt`(켠 시각)과 «세 번째» 사실이다★ 셋을 섞으면
  // 고객이 엉뚱한 구간을 뒤지거나, 방치된 시간을 실제보다 짧게 읽는다.

  it('돌던 중 서버가 내려간 기록의 «마지막 생존 확인 시각» 을 따로 낸다', () => {
    const v = sniperLastHaltView({
      halted_reason: 'server_restarted',
      at: null,
      started_at: '2026-09-08T01:00:00Z',
      last_seen_at: '2026-09-09T22:14:00Z',
    })!
    expect(v.lastSeenAt).not.toBeNull()
    expect(v.lastSeenAt).not.toBe(v.startedAt)
    // 멈춘 시각으로 새어 들어가지 않는다 — 그 시각은 여전히 모른다.
    expect(v.when).toBeNull()
  })

  it('하트비트를 한 번도 못 남기고 내려갔으면 아무 말도 하지 않는다', () => {
    const v = sniperLastHaltView({
      halted_reason: 'server_restarted',
      at: null,
      started_at: '2026-09-08T01:00:00Z',
    })!
    expect(v.lastSeenAt).toBeNull()
    expect(v.startedAt).not.toBeNull()
  })

  it('읽을 수 없는 시각은 지어내지 않는다', () => {
    expect(sniperLastHaltView({ halted_reason: 'server_restarted', last_seen_at: 'nope' })!.lastSeenAt)
      .toBeNull()
    expect(sniperLastHaltView({ halted_reason: 'server_restarted', last_seen_at: '' })!.lastSeenAt)
      .toBeNull()
  })

  it('정지 사유가 실제로 기록된 갈래에는 이 값이 없다', () => {
    expect(sniperLastHaltView(REC)!.lastSeenAt).toBeNull()
  })
})
