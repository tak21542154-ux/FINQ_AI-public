import { describe, it, expect, vi } from 'vitest'
import {
  singleResumeWarning, singleResumeConfirmText, singleResumeWarningWithRefresh,
} from './singleResumeWhileStopped'
import { INSTANCE_START_BUTTON_LABEL } from './instanceStartGuide'

const RUNNING = { backendId: 7, name: '키움 모의', status: 'running', isMock: true }
const STOPPED = { backendId: 7, name: '한국투자 실계좌', status: 'stopped', isMock: false }
const PAUSED = { backendId: 7, name: '업비트', status: 'paused', isMock: false }

describe('singleResumeWarning — 계좌가 돌고 있으면 아무 말도 하지 않는다', () => {
  it('running 이면 null', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [RUNNING] })).toBeNull()
  })
})

describe('★모르면 말하지 않는다(§178)★', () => {
  it('계좌 목록을 아직 못 읽었으면 null', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: null })).toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: undefined })).toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: [] })).toBeNull()
  })

  it('그 instance_id 가 목록에 없으면 null — 남의 계좌 상태로 말하지 않는다', () => {
    expect(singleResumeWarning({ instanceId: 99, instances: [STOPPED] })).toBeNull()
  })

  it('instance_id 자체가 없으면 null', () => {
    expect(singleResumeWarning({ instanceId: null, instances: [STOPPED] })).toBeNull()
    expect(singleResumeWarning({ instanceId: undefined, instances: [STOPPED] })).toBeNull()
    expect(singleResumeWarning({ instanceId: 0, instances: [STOPPED] })).toBeNull()
  })

  it('★백엔드를 아직 못 받은 로컬 계좌(backendId 없음)와 엮지 않는다★', () => {
    // `backendId` 가 undefined 인 줄이 `instanceId` undefined 와 맞아 버리면
    // 엉뚱한 계좌 이름으로 말하게 된다. id 검사가 먼저 끊는다.
    expect(
      singleResumeWarning({ instanceId: undefined, instances: [{ name: '로컬', status: 'stopped' }] }),
    ).toBeNull()
  })

  it('상태 문자열이 비어 있으면 null — 「중지」라고 지어내지 않는다', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [{ backendId: 7, name: 'x', status: '' }] })).toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: [{ backendId: 7, name: 'x' }] })).toBeNull()
  })
})

describe('★멈춰 있는 계좌에서는 누르기 전에 무슨 일이 나는지 말한다★', () => {
  it('중지된 실계좌 — 상태·계좌이름·실계좌 주문을 다 적는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: '삼성전자' })!
    expect(w).not.toBeNull()
    expect(w.title).toContain('한국투자 실계좌')
    expect(w.title).toContain('중지')
    expect(w.text).toContain('삼성전자')
    expect(w.text).toContain('실계좌 주문')
    expect(w.text).toContain(`[${INSTANCE_START_BUTTON_LABEL}]`)
    expect(w.confirmLabel).toBe('그래도 재개')
  })

  it('일시정지된 계좌도 같은 위험이다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [PAUSED] })!
    expect(w.title).toContain('일시정지')
    expect(w.text).toContain('일시정지')
  })

  it('오류 상태도 «running 이 아니다» — 말한다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [{ ...STOPPED, status: 'error' }] })!
    expect(w.title).toContain('오류')
  })

  it('★모의계좌에 「실계좌 주문」이라고 하지 않는다(§178)★', () => {
    const w = singleResumeWarning({
      instanceId: 7,
      instances: [{ backendId: 7, name: '키움 모의', status: 'stopped', isMock: true }],
    })!
    expect(w.text).toContain('모의투자 주문')
    expect(w.text).not.toContain('실계좌 주문')
  })

  it('계좌 이름이 없으면 지어내지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [{ backendId: 7, status: 'stopped' }] })!
    expect(w.title).toContain('이 전략의 계좌')
    expect(w.title).not.toContain('「」')
  })

  it('종목 이름이 없으면 생략한다 — 빈 칸을 남기지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: '   ' })!
    expect(w.text).toContain('이 전략을 ')
    expect(w.text).not.toContain('  전략을')
  })

  it("★컴플라이언스★ '자동매매' 를 쓰지 않는다", () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: '삼성전자' })!
    expect(`${w.title} ${w.text} ${w.confirmLabel}`).not.toContain('자동매매')
  })

  it('모르는 상태 문자열이면 서버가 준 글자를 그대로 쓴다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [{ backendId: 7, status: 'starting' }] })!
    expect(w.title).toContain('starting')
  })
})

describe('singleResumeConfirmText — [확인] 이 무엇인지 남기지 않는다', () => {
  it('제목·본문·진행 뜻이 모두 한 칸에 담긴다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: '삼성전자' })!
    const t = singleResumeConfirmText(w)
    expect(t).toContain(w.title)
    expect(t).toContain(w.text)
    expect(t).toContain('그래도 재개')
  })
})

// ── 계좌 목록을 «읽다 실패» 한 갈래 (2026-09-17 · BACKLOG ˢʳˢ-c¹) ─────────────
//   종전에는 여기가 **경고 0건**이었다 — 계좌를 가장 모르는 갈래가 가장 조용했다.
const WHY = '백엔드에 연결하지 못했습니다'

describe('★계좌를 못 읽었으면 «모른다»고 말한다★', () => {
  it('목록이 비어 있고 사유가 있으면 조건부 경고를 낸다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    expect(w).not.toBeNull()
    expect(w.unknownState).toBe(true)
    expect(w.text).toContain(WHY)
  })

  it('목록이 null/undefined 여도 사유가 있으면 말한다', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: null, instancesError: WHY })).not.toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: undefined, instancesError: WHY })).not.toBeNull()
  })

  it('목록은 읽었는데 그 계좌만 없을 때도 사유가 남아 있으면 말한다', () => {
    const w = singleResumeWarning({ instanceId: 99, instances: [STOPPED], instancesError: WHY })!
    expect(w.unknownState).toBe(true)
  })

  it('★「중지」라고 지어내지 않는다★ 상태 낱말을 단정하지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    expect(w.title).not.toContain('«중지»')
    expect(w.title).toContain('확인하지 못했습니다')
    expect(w.text).toContain('멈춰 있는 상태라면')
  })

  it('★isMock 을 모르므로 실계좌/모의 어느 쪽도 말하지 않는다★', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    expect(w.text).not.toContain('실계좌')
    expect(w.text).not.toContain('모의투자')
  })

  it('★계좌 이름을 지어내지 않는다★', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    expect(w.title).not.toContain('「')
  })

  it("★컴플라이언스★ '자동매매' 를 쓰지 않는다", () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    expect(`${w.title} ${w.text} ${w.confirmLabel}`).not.toContain('자동매매')
  })

  it('종목 이름이 있으면 어느 전략인지 밝힌다', () => {
    const w = singleResumeWarning({
      instanceId: 7, instances: [], instancesError: WHY, symbolLabel: '삼성전자',
    })!
    expect(w.text).toContain('삼성전자 전략을 ')
  })

  it('«아직 안 읽음» 은 겁주지 않는다 — 사유가 없거나 공백뿐이면 null', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [] })).toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: [], instancesError: null })).toBeNull()
    expect(singleResumeWarning({ instanceId: 7, instances: [], instancesError: '   ' })).toBeNull()
  })

  it('★계좌를 읽었으면 그쪽이 이긴다★ 사유가 남아 있어도 running 이면 무언', () => {
    expect(
      singleResumeWarning({ instanceId: 7, instances: [RUNNING], instancesError: WHY }),
    ).toBeNull()
  })

  it('★계좌를 읽었으면 실제 상태로 말한다★ 사유가 남아 있어도 조건부로 말하지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [PAUSED], instancesError: WHY })!
    expect(w.unknownState).toBe(false)
    expect(w.title).toContain('«일시정지»')
    expect(w.text).not.toContain(WHY)
  })

  it('instance_id 가 없으면 사유가 있어도 말하지 않는다 — 어느 계좌인지조차 모른다', () => {
    expect(singleResumeWarning({ instanceId: null, instances: [], instancesError: WHY })).toBeNull()
    expect(singleResumeWarning({ instanceId: 0, instances: [], instancesError: WHY })).toBeNull()
  })

  it('확인 문장에 사유와 진행 뜻이 모두 담긴다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!
    const t = singleResumeConfirmText(w)
    expect(t).toContain(WHY)
    expect(t).toContain('그래도 재개')
  })
})

// ── 누르는 그 자리에서 계좌를 «다시 읽는다» (2026-09-17 · BACKLOG ˢʳˢ-c¹ᵃ) ──────────
//   종전 PC 는 한 번 못 읽으면 앱을 다시 켜기 전까지 계좌 상태를 영영 모른 채로
//   [재개] 를 눌러야 했다. 여기서 못질하는 것 — 평소에는 다시 읽지 «않는다» ·
//   읽히면 그 사실이 이긴다 · 또 실패하면 방금 잰 사유로 말한다.
describe('singleResumeWarningWithRefresh', () => {
  it('★사유가 없으면 다시 읽지 않는다 — 평소 경로는 호출 0회★', async () => {
    const reload = vi.fn()
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [STOPPED], reload: reload as never,
    })
    expect(reload).not.toHaveBeenCalled()
    expect(w?.unknownState).toBe(false)
    expect(w?.title).toContain('«중지»')
  })

  it('다시 읽어서 «가동 중» 이면 경고가 사라진다 — 할 수 있던 일을 잃지 않는다', async () => {
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [], instancesError: '서버 응답 없음',
      reload: async () => ({ instances: [RUNNING], error: null }),
    })
    expect(w).toBeNull()
  })

  it('다시 읽혀서 멈춰 있으면 «조건부» 가 아니라 정확한 상태로 말한다', async () => {
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [], instancesError: '서버 응답 없음',
      reload: async () => ({ instances: [STOPPED], error: null }),
    })
    expect(w?.unknownState).toBe(false)
    expect(w?.title).toContain('한국투자 실계좌')
    expect(w?.text).toContain('실계좌 주문')
    expect(w?.text).not.toContain('확인하지 못')
  })

  it('또 실패하면 «방금 잰» 사유로 말한다 — 낡은 사유를 띄우지 않는다', async () => {
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [], instancesError: '옛날 사유',
      reload: async () => ({ instances: null, error: '지금 사유 — ECONNREFUSED' }),
    })
    expect(w?.unknownState).toBe(true)
    expect(w?.text).toContain('ECONNREFUSED')
    expect(w?.text).not.toContain('옛날 사유')
    // 못 읽었으므로 모의/실계좌를 가르지 않는다(§178).
    expect(w?.text).not.toContain('실계좌 주문')
  })

  it('다시 읽기 «자체» 가 터져도 입을 다물지 않는다 — 알던 사유로 말한다', async () => {
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [], instancesError: '옛날 사유',
      reload: async () => { throw new Error('boom') },
    })
    expect(w?.unknownState).toBe(true)
    expect(w?.text).toContain('옛날 사유')
  })

  it('다시 읽었는데 그 계좌가 목록에 «없으면» 지어내지 않는다', async () => {
    const w = await singleResumeWarningWithRefresh({
      instanceId: 7, instances: [], instancesError: '서버 응답 없음',
      reload: async () => ({ instances: [], error: null }),
    })
    expect(w).toBeNull()
  })
})
