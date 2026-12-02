import { describe, it, expect } from 'vitest'
import { systemRunStateView } from './systemRunState'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  INSTANCE_ADD_WHERE, PORTFOLIO_PANEL_TITLE, INSTANCE_ADD_BUTTON_LABEL,
} from './instanceStartGuide'

describe('systemRunStateView', () => {
  it('목록을 못 읽었으면 정지로 단정하지 않는다', () => {
    const v = systemRunStateView({ instances: [], loaded: false })
    expect(v.tone).toBe('unknown')
    expect(v.active).toBe(false)
    expect(v.label).not.toBe('정지')
    expect(v.actionText).toBe('')   // 못 읽었으면 보낼 곳도 없다
  })

  it('loaded 를 안 넘기면 못 읽은 것으로 본다', () => {
    expect(systemRunStateView({ instances: [] }).tone).toBe('unknown')
  })

  it('읽었고 계좌가 0개면 "계좌 없음" 이지 "정지" 가 아니다', () => {
    const v = systemRunStateView({ instances: [], loaded: true })
    expect(v.tone).toBe('none')
    expect(v.active).toBe(false)
    expect(v.title).toContain('연결된 계좌가 없습니다')
  })

  it('계좌는 있고 가동이 0이면 정지 · 숫자를 말한다', () => {
    const v = systemRunStateView({
      instances: [{ status: 'stopped' }, { status: 'paused' }, { status: 'error' }],
      loaded: true,
    })
    expect(v.tone).toBe('off')
    expect(v.active).toBe(false)
    expect(v.label).toBe('정지')
    expect(v.note).toBe('가동 0/3')
    expect(v.actionText).toBe('관리')
  })

  it('가동 중인 계좌가 있으면 실행 중 · 몇 개인지 말한다', () => {
    const v = systemRunStateView({
      instances: [{ status: 'running' }, { status: 'stopped' }, { status: 'running' }],
      loaded: true,
    })
    expect(v.tone).toBe('on')
    expect(v.active).toBe(true)
    expect(v.note).toBe('가동 2/3')
  })

  it("paused 는 가동으로 세지 않는다(통합 대시보드의 'running' 판정과 같은 한 벌)", () => {
    const v = systemRunStateView({ instances: [{ status: 'paused' }], loaded: true })
    expect(v.tone).toBe('off')
  })

  it('★데이터가 플래그보다 우선★ loaded 가 false 여도 손에 있는 목록으로 센다', () => {
    const v = systemRunStateView({ instances: [{ status: 'running' }], loaded: false })
    expect(v.tone).toBe('on')
    expect(v.note).toBe('가동 1/1')
  })

  it('status 가 없거나 null 인 인스턴스를 가동으로 세지 않는다', () => {
    const v = systemRunStateView({ instances: [{}, { status: null }], loaded: true })
    expect(v.tone).toBe('off')
    expect(v.note).toBe('가동 0/2')
  })

  it('초록은 실제로 가동 중일 때만 쓴다', () => {
    const tones = (['unknown', 'none', 'off'] as const).map((t) => t)
    const views = [
      systemRunStateView({ instances: [], loaded: false }),
      systemRunStateView({ instances: [], loaded: true }),
      systemRunStateView({ instances: [{ status: 'stopped' }], loaded: true }),
    ]
    views.forEach((v, i) => {
      expect(v.tone).toBe(tones[i])
      expect(v.active).toBe(false)
    })
  })

  it('모든 갈래가 무엇을 해야 하는지 한 줄을 갖는다', () => {
    const all = [
      systemRunStateView({ instances: [], loaded: false }),
      systemRunStateView({ instances: [], loaded: true }),
      systemRunStateView({ instances: [{ status: 'stopped' }], loaded: true }),
      systemRunStateView({ instances: [{ status: 'running' }], loaded: true }),
    ]
    for (const v of all) {
      expect(v.label.length).toBeGreaterThan(0)
      expect(v.note.length).toBeGreaterThan(0)
      expect(v.title.length).toBeGreaterThan(10)
    }
  })

  it('좁은 자리라 note 는 짧게 유지한다(StockInfoBar 를 밀지 않도록)', () => {
    const all = [
      systemRunStateView({ instances: [], loaded: false }),
      systemRunStateView({ instances: [], loaded: true }),
      systemRunStateView({ instances: Array(999).fill({ status: 'running' }), loaded: true }),
    ]
    for (const v of all) expect(v.note.length).toBeLessThanOrEqual(12)
  })
})

/**
 * ⓖ-3 (2026-09-09) — **초록불이 거짓말하던 마지막 칸**
 *
 * 백엔드는 어댑터가 없는 증권사(`yuanta`·`kb`·`nxt`)로 만든 계좌라도 [시작] 을 받으면
 * `_init_broker()` 의 예외를 삼키고 `status="running"` 을 커밋한다. 이 패널은
 * `status === 'running'` 하나만 셌으므로 그 계좌가 초록불에 「가동 2/2」로 세어졌다 —
 * 같은 화면의 배너·대시보드 표·탭줄은 이미 ⛔ 라고 말하고 있는데 이 칸만 혼자 초록이었다.
 */
describe('systemRunStateView — 주문이 나갈 수 없는 계좌(⛔)', () => {
  it('★핵심★ 가동으로 세어진 계좌가 전부 미연동 증권사면 초록으로 칠하지 않는다', () => {
    const v = systemRunStateView({
      instances: [
        { status: 'running', brokerType: 'kb' },
        { status: 'running', brokerType: 'yuanta' },
      ],
      loaded: true,
    })
    expect(v.tone).toBe('blind')
    expect(v.active).toBe(false)
    expect(v.blind).toBe(2)
    expect(v.label).not.toContain('실행 중')
  })

  it('「가동」의 뜻은 바꾸지 않는다 — 분자는 여전히 running 수다', () => {
    const v = systemRunStateView({
      instances: [
        { status: 'running', brokerType: 'kb' },
        { status: 'running', brokerType: 'yuanta' },
      ],
      loaded: true,
    })
    expect(v.note).toContain('가동 2/2')
  })

  it('일부만 못 나가면 초록은 켜되 표식을 같이 세운다 — 다 도는 줄 알면 안 된다', () => {
    const v = systemRunStateView({
      instances: [
        { status: 'running', brokerType: 'kiwoom' },
        { status: 'running', brokerType: 'nxt' },
      ],
      loaded: true,
    })
    expect(v.tone).toBe('on')
    expect(v.active).toBe(true)
    expect(v.blind).toBe(1)
    expect(v.note).toContain('⛔')
    expect(v.title).toContain('1개')
  })

  it('★§178★ 모르는 brokerType 은 죽었다고 세지 않는다', () => {
    const v = systemRunStateView({
      instances: [{ status: 'running' }, { status: 'running', brokerType: '' }],
      loaded: true,
    })
    expect(v.tone).toBe('on')
    expect(v.blind).toBe(0)
    expect(v.note).not.toContain('⛔')
  })

  it('붙을 수 있는 증권사만 있으면 예전 문구 그대로다(넓혀 말하지 않는다)', () => {
    const v = systemRunStateView({
      instances: [{ status: 'running', brokerType: 'kiwoom' }],
      loaded: true,
    })
    expect(v.note).toBe('가동 1/1')
    expect(v.blind).toBe(0)
  })

  it('멈춰 있는 미연동 계좌는 「가동」이 아니므로 여기서 세지 않는다', () => {
    const v = systemRunStateView({
      instances: [{ status: 'stopped', brokerType: 'kb' }],
      loaded: true,
    })
    expect(v.tone).toBe('off')
    expect(v.blind).toBe(0)
  })

  it('⛔ 회에도 note 는 좁은 자리를 넘지 않는다(StockInfoBar 를 밀지 않도록)', () => {
    const v = systemRunStateView({
      instances: Array(999).fill({ status: 'running', brokerType: 'kb' }),
      loaded: true,
    })
    expect(v.note.length).toBeLessThanOrEqual(12)
  })

  it('무엇을 해야 하는지 한 줄을 갖고, [관리] 로 대시보드에 보낸다', () => {
    const v = systemRunStateView({
      instances: [{ status: 'running', brokerType: 'kb' }],
      loaded: true,
    })
    expect(v.title).toContain('통합 대시보드')
    expect(v.actionText).toBe('관리')
  })

  // ── 계좌가 0개인 고객이 계좌를 만들러 갈 길 ────────────────────────────────
  //
  // ★종전에는 이 갈래만 버튼이 없었다★ 나머지 다섯 갈래는 [관리] 로 대시보드에
  //   보내는데, 계좌가 0개인 회(= 갈 곳이 가장 필요한 회)만 회색 글자였다.

  it('계좌가 0개면 계좌를 만들러 갈 버튼을 낸다(종전에는 버튼이 0개였다)', () => {
    const v = systemRunStateView({ instances: [], loaded: true })
    expect(v.tone).toBe('none')
    expect(v.actionText).not.toBe('')
    expect(v.actionText).toBe('계좌 추가')
  })

  it('계좌가 0개인 회의 안내는 「인스턴스 탭줄의 [+ 추가]」를 짚지 않는다(그 자리에 없는 글자다)', () => {
    const v = systemRunStateView({ instances: [], loaded: true })
    expect(v.title).not.toContain('인스턴스 탭줄')
    // 자리 이름은 `instanceStartGuide` 한 벌을 그대로 쓴다 — 여기서 짓지 않는다.
    expect(v.title).toContain(INSTANCE_ADD_WHERE)
  })

  it('그 버튼 툴팁은 대시보드의 실재하는 추가 버튼을 짚는다', () => {
    const v = systemRunStateView({ instances: [], loaded: true })
    expect(v.actionTitle).toContain(PORTFOLIO_PANEL_TITLE)
    expect(v.actionTitle).toContain(INSTANCE_ADD_BUTTON_LABEL)
    // ★계좌가 없는 고객에게 「계좌별로 시작·중지」라고 말하지 않는다★
    expect(v.actionTitle).not.toContain('시작·중지')
  })

  it('계좌가 있는 회의 툴팁은 종전 그대로 시작·중지를 말한다', () => {
    const v = systemRunStateView({ instances: [{ status: 'stopped' }], loaded: true })
    expect(v.actionTitle).toContain('시작·중지')
  })

  it('못 읽은 회는 보낼 곳이 없으니 버튼도 툴팁도 없다', () => {
    const v = systemRunStateView({ instances: [], loaded: false })
    expect(v.actionText).toBe('')
    expect(v.actionTitle).toBe('')
  })

  it('note 는 계좌 0개 회에도 좁은 자리를 넘지 않는다', () => {
    expect(systemRunStateView({ instances: [], loaded: true }).note.length)
      .toBeLessThanOrEqual(12)
  })

  // ★배선 — 화면이 이 툴팁을 실제로 읽는가★ 판정만 고치고 화면이 옛 글자를 쥐고
  //   있으면 고객 화면은 한 글자도 안 바뀐다.
  it('RunningStatus 버튼 툴팁이 view.actionTitle 이다(손으로 적은 한 벌이 아니다)', () => {
    const src = readFileSync(
      join(__dirname, '..', 'components/trading/RunningStatus.tsx'), 'utf-8')
    expect(src).toContain('title={view.actionTitle}')
    expect(src).not.toContain('title="통합 대시보드에서 계좌별로 시작·중지합니다"')
  })
})
