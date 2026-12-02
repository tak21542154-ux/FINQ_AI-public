import { describe, it, expect } from 'vitest'
import { instanceBotRowNote } from './instanceBotRowNote'

describe('instanceBotRowNote — 모르면 아무 말도 하지 않는다(§178)', () => {
  it('상태를 못 물었으면 null (요청 실패·아직 안 옴)', () => {
    expect(instanceBotRowNote(null, 'running')).toBeNull()
    expect(instanceBotRowNote(undefined, 'stopped')).toBeNull()
  })

  it('멈춰 있는데 사유 기록이 없으면 null — 「한 번도 안 켠 계좌」와 가를 근거가 없다', () => {
    expect(instanceBotRowNote({ running: false, snapshot: null }, 'running')).toBeNull()
    expect(instanceBotRowNote({ running: false, last_halt: null }, 'stopped')).toBeNull()
  })

  it('사유 값이 빈 문자열이어도 지어내지 않는다', () => {
    expect(instanceBotRowNote({ running: false, last_halt: { halted_reason: '  ' } }, 'stopped')).toBeNull()
  })
})

describe('instanceBotRowNote — 돌고 있을 때', () => {
  it('계좌도 가동 중이면 표식만 붙이고 아래 줄은 만들지 않는다', () => {
    const n = instanceBotRowNote({ running: true, snapshot: {} }, 'running')
    expect(n?.tone).toBe('running')
    expect(n?.text).toBeNull()
    expect(n?.mark).toBe('🤖')
  })

  it('★계좌는 멈췄는데 봇이 아직 돌면 실자금을 말한다★', () => {
    const n = instanceBotRowNote({ running: true }, 'stopped')
    expect(n?.tone).toBe('alert')
    expect(n?.mark).toBe('⛔')
    expect(n?.text).toContain('「중지」')
    expect(n?.text).toContain('실계좌에서 주문이 계속 나갈 수 있습니다')
  })

  it('일시정지도 같은 갈래이되 고객이 누른 버튼 이름을 그대로 쓴다', () => {
    const n = instanceBotRowNote({ running: true }, 'paused')
    expect(n?.tone).toBe('alert')
    expect(n?.text).toContain('「일시정지」')
  })
})

describe('instanceBotRowNote — 멈춰 있을 때(사유는 스나이퍼 화면과 같은 한 벌)', () => {
  it('계정 잠금 — 고객이 누른 적 없는 정지를 「스스로 멈췄다」로 뭉뚱그리지 않는다', () => {
    const n = instanceBotRowNote(
      { running: false, last_halt: { halted_reason: 'account_locked', at: '2026-09-07T01:20:00Z' } },
      'stopped',
    )
    expect(n?.tone).toBe('halted')
    expect(n?.text).toContain('이용 기간이 끝났거나')
    expect(n?.text).not.toContain('봇이 스스로 멈췄습니다.')
  })

  it('계좌 [정지] 로 함께 멈춘 갈래', () => {
    const n = instanceBotRowNote({ running: false, last_halt: { halted_reason: 'instance_stopped' } }, 'stopped')
    expect(n?.text).toContain('[정지]')
    expect(n?.text).toContain('시스템 탭 › 「SNIPER 시그널」')
  })

  it('멈출 때 남아 있던 포지션은 반드시 말한다 — 멈춤은 청산이 아니다', () => {
    const n = instanceBotRowNote(
      {
        running: false,
        last_halt: { halted_reason: 'daily_max_trades', open_positions: ['BTC/USDT', 'ETH/USDT'] },
      },
      'running',
    )
    expect(n?.text).toContain('포지션 2건')
    expect(n?.text).toContain('BTC/USDT, ETH/USDT')
    expect(n?.text).toContain('청산하지 않았으니')
  })

  it('포지션이 4건 이상이면 앞 3건과 나머지 건수로 적는다', () => {
    const n = instanceBotRowNote(
      {
        running: false,
        last_halt: { halted_reason: 'user_stopped', open_positions: ['A/USDT', 'B/USDT', 'C/USDT', 'D/USDT'] },
      },
      'stopped',
    )
    expect(n?.text).toContain('포지션 4건')
    expect(n?.text).toContain('외 1건')
  })

  it('기록이 없으면 아직 레지스트리에 있는 봇의 스냅샷 사유를 쓴다', () => {
    const n = instanceBotRowNote(
      { running: false, snapshot: { halted_reason: 'daily_loss_limit', config: { daily_loss_limit_usdt: 50 } } },
      'running',
    )
    expect(n?.tone).toBe('halted')
    expect(n?.text).toContain('일일 손실 한도')
  })

  it('멈춘 시각을 알면 적고, 모르면 괄호를 만들지 않는다', () => {
    const withAt = instanceBotRowNote(
      { running: false, last_halt: { halted_reason: 'user_stopped', at: '2026-09-07T03:04:00Z' } },
      'stopped',
    )
    expect(withAt?.text).toMatch(/\(\d{4}-\d{2}-\d{2} \d{2}:\d{2}\)/)
    const noAt = instanceBotRowNote({ running: false, last_halt: { halted_reason: 'user_stopped' } }, 'stopped')
    expect(noAt?.text).not.toMatch(/\(\d{4}-\d{2}-\d{2}/)
  })
})

describe('instanceBotRowNote(폰) — 가리키는 자리가 PC 와 다르다', () => {
  // ★폰의 스나이퍼는 «활성» 계좌를 본다(`app/(tabs)/sniper.tsx` `activeInstance`)★
  //   PC 문구를 그대로 옮기면 폰에 없는 화면(「실시간매매」)으로 보내게 된다.
  it('멈춤·어긋남 두 갈래 모두 PC 화면 이름을 쓰지 않는다', () => {
    const halted = instanceBotRowNote(
      { running: false, last_halt: { halted_reason: 'user_stopped' } },
      'stopped',
    )
    const alert = instanceBotRowNote({ running: true }, 'stopped')
    for (const n of [halted, alert]) {
      expect(n?.text).not.toContain('실시간매매')
      expect(n?.text).toContain('활성으로 바꾼 뒤')
      expect(n?.text).toContain('시스템 탭 › 「SNIPER 시그널」')
    }
  })

  it('폰에는 툴팁이 없다 — 전문은 `text` 하나로만 나간다', () => {
    const n = instanceBotRowNote({ running: true }, 'running')
    expect(n?.text).toBeNull()
    expect(Object.keys(n ?? {}).sort()).toEqual(['mark', 'text', 'tone'])
  })
})
