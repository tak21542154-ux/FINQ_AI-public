import { describe, it, expect } from 'vitest'
import { instanceResumeAllView, instanceResumeStrategiesVerdict } from './instanceResumeStrategies'
import { INSTANCE_START_WHERE } from './instanceStartGuide'

describe('instanceResumeStrategiesVerdict', () => {
  it('켠 건수를 말한다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: [1, 2, 3] })
    expect(v.resumed).toBe(true)
    expect(v.success).toBe(true)
    expect(v.text).toContain('3건')
  })

  it('★계좌가 안 돌면 성공이라 하지 않는다★ 200 이어도 아무것도 안 켜졌다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: false, reason: 'instance_not_running', instance_status: 'paused', resumed: [],
    })
    expect(v.success).toBe(false)
    expect(v.resumed).toBe(false)
    expect(v.text).toContain('일시정지')
    expect(v.text).toContain(INSTANCE_START_WHERE)
  })

  it('★이 조각의 알맹이★ 「계좌 화면」이라는 없는 자리로 보내지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: false, reason: 'instance_not_running', instance_status: 'stopped',
    })
    // 종전: 「먼저 계좌를 [시작] 해 주세요」 — 어디서 누르는지가 없었다.
    expect(v.text).not.toContain('계좌 화면')
    expect(v.text).toContain(INSTANCE_START_WHERE)
  })

  it('모르는 계좌 상태는 지어내지 않고 서버 문자열을 그대로 쓴다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: false, reason: 'instance_not_running', instance_status: 'zzz',
    })
    expect(v.text).toContain('zzz')
  })

  it('계좌 상태를 서버가 안 주면 괄호를 지어내지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: false, reason: 'instance_not_running' })
    expect(v.text).toContain('가동 중이 아닙니다')
    expect(v.text).not.toContain('«')
  })

  it('★안 켠 것을 숨기지 않는다★ 서킷브레이커·긴급정지·직접 멈춘 건수를 함께 적는다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: true, resumed: [1],
      skipped: { circuit_breaker: 2, emergency_stop: 1, manual_pause: 3 },
    })
    expect(v.text).toContain('1건을 다시 켰습니다')
    expect(v.text).toContain('2건')
    expect(v.text).toContain('긴급정지된 1건')
    expect(v.text).toContain('직접 멈추신 3건')
  })

  it('0건은 말하지 않는다 — 안 켠 것이 없으면 그 문장 자체가 없다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: true, resumed: [1], skipped: { circuit_breaker: 0, emergency_stop: 0, manual_pause: 0 },
    })
    expect(v.text).not.toContain('켜지 않았습니다')
  })

  it('켠 것이 0건인데 건너뛴 것이 있으면 실패로 말한다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: true, resumed: [], skipped: { circuit_breaker: 2 },
    })
    expect(v.success).toBe(false)
    expect(v.resumed).toBe(false)
    expect(v.text).toContain('다시 켠 전략이 없습니다')
    expect(v.text).toContain('2건')
  })

  it('켤 것이 애초에 없었으면 그렇게 말한다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: [], paused_total: 0 })
    expect(v.success).toBe(false)
    expect(v.text).toContain('다시 켤 것이 없었습니다')
  })

  it('★셀 수 없으면 건수를 지어내지 않는다★ 배열이 아니면 0건으로 읽는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: 5 as unknown as number[] })
    expect(v.resumed).toBe(false)
    expect(v.text).not.toContain('5건')
  })

  it('빈 응답·null 도 성공이라 하지 않는다', () => {
    expect(instanceResumeStrategiesVerdict(null).success).toBe(false)
    expect(instanceResumeStrategiesVerdict(undefined).resumed).toBe(false)
    expect(instanceResumeStrategiesVerdict({}).success).toBe(false)
  })

  it('알 수 없는 실패 사유는 서버 문자열을 그대로 붙인다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: false, reason: 'db_down' })
    expect(v.success).toBe(false)
    expect(v.text).toContain('db_down')
  })
})

// ── 누르기 «전에» 할 말 (2026-09-20 · ᵈʳᵛ-a⁷) ────────────────────────────────
//
// ★잰 것은 «문구» 가 아니라 «주장» 이다★ ⑴ 이 계좌에서 실제로 켜질 것이 0건이면
//   버튼을 안 그린다 ⑵ 건수는 백엔드(`resume_strategies_for_instance`)와 같은
//   잣대로 센다 ⑶ 계좌가 멈춰 있으면 누르기 전에 말한다 ⑷ 상태를 모르면 안 적는다.
describe('instanceResumeAllView', () => {
  const row = (instance_id: number, note: string, extra: Record<string, unknown> = {}) => ({
    instance_id, status: 'paused', note, exit_reason: '', ...extra,
  })

  it('다른 계좌의 일시정지만 있으면 버튼을 그리지 않는다', () => {
    const v = instanceResumeAllView({
      rows: [row(8, '[paused_from=entered] [instance_stop] x')],
      instanceId: 7, instanceName: 'A', instanceStatus: 'running',
    })
    expect(v.show).toBe(false)
    expect(v.count).toBe(0)
    expect(v.buttonLabel).toBe('')
  })

  it('이 계좌의 «함께 멈춘» 것만 세어 버튼에 적는다', () => {
    const v = instanceResumeAllView({
      rows: [
        row(7, '[instance_stop] a'),
        row(7, '[instance_stop] b'),
        row(8, '[instance_stop] c'),
      ],
      instanceId: 7, instanceName: 'A', instanceStatus: 'running',
    })
    expect(v.show).toBe(true)
    expect(v.count).toBe(2)
    expect(v.buttonLabel).toContain('「A」')
    expect(v.buttonLabel).toContain('2건')
  })

  it('백엔드가 «안 켜는» 것은 세지 않는다 — 서킷브레이커·긴급정지·직접 멈춤', () => {
    const v = instanceResumeAllView({
      rows: [
        row(7, '[circuit_breaker] 연속 실패'),
        row(7, '[instance_stop] x', { exit_reason: 'circuit_breaker' }),
        row(7, '[emergency_stop] 긴급'),
        row(7, '고객 메모만 있다'),
        row(7, '[instance_stop] 진짜'),
      ],
      instanceId: 7, instanceName: 'A', instanceStatus: 'running',
    })
    expect(v.count).toBe(1)
  })

  it('paused 가 아닌 줄은 세지 않는다', () => {
    const v = instanceResumeAllView({
      rows: [row(7, '[instance_stop] x', { status: 'entered' })],
      instanceId: 7, instanceName: 'A', instanceStatus: 'running',
    })
    expect(v.show).toBe(false)
  })

  it('계좌가 멈춰 있으면 누르기 «전에» 말한다', () => {
    const v = instanceResumeAllView({
      rows: [row(7, '[instance_stop] x')],
      instanceId: 7, instanceName: 'A', instanceStatus: 'stopped',
    })
    expect(v.show).toBe(true)
    expect(v.notRunningNote).toContain('«중지»')
    expect(v.notRunningNote).toContain(INSTANCE_START_WHERE)
    expect(v.notRunningNote).not.toContain('계좌 화면')
  })

  it('가동 중이면 한 글자도 안 적는다', () => {
    const v = instanceResumeAllView({
      rows: [row(7, '[instance_stop] x')],
      instanceId: 7, instanceName: 'A', instanceStatus: 'running',
    })
    expect(v.notRunningNote).toBe('')
  })

  it('상태를 모르면 «가동 중이 아니다» 라고 단정하지 않는다(§178)', () => {
    const v = instanceResumeAllView({
      rows: [row(7, '[instance_stop] x')],
      instanceId: 7, instanceName: 'A', instanceStatus: '',
    })
    expect(v.show).toBe(true)
    expect(v.notRunningNote).toBe('')
  })

  it('백엔드 계좌가 아니면 그리지 않는다', () => {
    expect(instanceResumeAllView({ rows: [row(7, '[instance_stop] x')], instanceId: undefined }).show).toBe(false)
    expect(instanceResumeAllView({ rows: null, instanceId: 7 }).show).toBe(false)
  })

  it('계좌 이름이 비어도 건수는 말한다 — 없는 이름을 지어내지 않는다', () => {
    const v = instanceResumeAllView({
      rows: [row(7, '[instance_stop] x')],
      instanceId: 7, instanceName: '  ', instanceStatus: 'running',
    })
    expect(v.buttonLabel).not.toContain('「')
    expect(v.buttonLabel).toContain('1건')
  })
})
