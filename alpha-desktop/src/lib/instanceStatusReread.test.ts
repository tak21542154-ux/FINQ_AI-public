/**
 * 시작·중지·일시정지가 «모른다» 로 끝난 회의 되읽기 한 문장 — 판정이 아니라 **주장**을 잰다.
 * (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_STATUS_LABEL, instanceStatusRereadNote } from './instanceStatusReread'
import { instanceStartVerdict } from './instanceStartResult'
import { instanceStopVerdict } from './instanceStopResult'
import { instancePauseVerdict } from './instancePauseResult'

describe('instanceStatusRereadNote — 다시 읽은 것과 알아낸 것을 가른다', () => {
  it('읽었으면 서버가 말하는 상태를 표와 같은 글자로 적는다', () => {
    const s = instanceStatusRereadNote({ error: null, status: 'stopped' })
    expect(s).toContain('다시 읽었습니다')
    expect(s).toContain('「중지」')
    expect(s.startsWith(' ')).toBe(true)   // 판정 문장 뒤에 그대로 이어 붙는 자리
  })

  it('표의 「상태」 글자 한 벌을 쓴다 — 사본을 만들지 않는다', () => {
    expect(INSTANCE_STATUS_LABEL.running).toBe('실행중')
    expect(instanceStatusRereadNote({ error: null, status: 'running' })).toContain('「실행중」')
    expect(instanceStatusRereadNote({ error: null, status: 'paused' })).toContain('「일시정지」')
    expect(instanceStatusRereadNote({ error: null, status: 'error' })).toContain('「오류」')
  })

  it('모르는 상태 값은 원문 그대로 적는다 — 지어내지 않는다(§178)', () => {
    expect(instanceStatusRereadNote({ error: null, status: 'starting' })).toContain('「starting」')
  })

  it('다시 읽기마저 실패하면 상태를 짐작하지 않고 그 사실만 말한다', () => {
    const s = instanceStatusRereadNote({ error: '서버에 연결하지 못했습니다', status: null })
    expect(s).toContain('그것도 실패했습니다')
    expect(s).toContain('서버에 연결하지 못했습니다')
    expect(s).not.toContain('상태는 「')
  })

  it('읽었는데 그 계좌가 없으면 «지워졌다» 고 단정하지 않는다', () => {
    const s = instanceStatusRereadNote({ error: null, status: null })
    expect(s).toContain('목록에 없습니다')
    expect(s).not.toContain('삭제')
  })
})

describe('세 판정의 «모름» 갈래 — 없는 버튼을 시키지 않는다', () => {
  const unknowns = [
    instanceStartVerdict({ status: 'weird' }),
    instanceStartVerdict(null),
    instanceStopVerdict({ status: 'weird' }),
    instanceStopVerdict(null),
    instancePauseVerdict({ status: 'weird' }),
    instancePauseVerdict(null),
  ]

  it('모름 갈래는 unknown 을 켜고, 아는 갈래는 켜지 않는다', () => {
    for (const v of unknowns) expect(v.unknown).toBe(true)
    expect(instanceStartVerdict({ status: 'started' }).unknown).toBe(false)
    expect(instanceStartVerdict({ status: 'error' }).unknown).toBe(false)
    expect(instanceStartVerdict({ status: 'already_running' }).unknown).toBe(false)
    expect(instanceStopVerdict({ status: 'stopped' }).unknown).toBe(false)
    expect(instanceStopVerdict({ status: 'stop_failed' }).unknown).toBe(false)
    expect(instancePauseVerdict({ status: 'paused' }).unknown).toBe(false)
    expect(instancePauseVerdict({ status: 'pause_failed' }).unknown).toBe(false)
  })

  it('★이 화면에 없는 「새로고침」을 더 이상 시키지 않는다★', () => {
    for (const v of unknowns) {
      expect(v.text).toContain('알 수 없습니다')
      expect(v.text).not.toContain('새로고침')
      expect(v.text).not.toContain('목록을 새로고침해')
    }
  })
})

describe('화면 배선 — 모름 갈래에서 목록을 실제로 다시 읽는다', () => {
  // 순수함수가 아니라 컴포넌트라 소스를 읽어 잰다(앞 회차들이 쓴 방식 그대로).
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'UnifiedDashboard.tsx'),
    'utf-8',
  )

  it('세 갈래 전부 `verdict.unknown` 일 때 되읽기 문장을 이어 붙인다', () => {
    const hits = src.match(/verdict\.unknown \? await rereadInstanceStatusNote\(backendId\)/g) ?? []
    expect(hits.length).toBe(3)   // 시작 · 중지 · 일시정지
  })

  it('되읽기는 이미 있는 한 벌을 부른다 — 새 경로를 만들지 않는다', () => {
    expect(src).toContain("reloadInstancesNow(useAppStore)")
    expect(src).toContain("instanceStatusRereadNote")
  })

  it('표의 「상태」 글자는 lib 한 벌에서 온다 — 사본이 0곳이다', () => {
    expect(src).toContain('const STATUS_LABEL = INSTANCE_STATUS_LABEL')
    expect(src).not.toContain("running: '실행중'")
  })
})

describe('화면 배선 — «사유를 아는 채로» 실패한 회에도 목록을 다시 읽는다', () => {
  // 2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ 의 `instanceStatusReread` 쌍을 읽다 난 결함.
  // 서버가 남긴 사유(`stop_notice`)는 **목록 라우트로만** 온다 — 다시 안 읽으면
  // 계좌 표의 `⚠ {inst.stopNotice}` 줄이 영영 비어 있고, 토스트가 사라지는 순간
  // 「무엇이 안 멈췄는지」가 화면에서 통째로 없어진다. 폰은 세 갈래 모두
  // `if (!verdict.unknown) await refresh()` 로 이미 그렇게 한다.
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'UnifiedDashboard.tsx'),
    'utf-8',
  )

  it('시작·중지·일시정지 세 갈래가 전부 부른다', () => {
    const hits = src.match(/await reloadAfterKnownFailure\(verdict\.unknown\)/g) ?? []
    expect(hits.length).toBe(3)
  })

  it('모름 갈래에서는 두 번 읽지 않는다', () => {
    expect(src).toMatch(/async function reloadAfterKnownFailure\(unknown: boolean\)[\s\S]{0,120}if \(unknown\) return/)
  })

  it('되읽기는 이미 있는 한 벌이다 — 새 경로를 만들지 않는다', () => {
    expect(src).toMatch(/reloadAfterKnownFailure[\s\S]{0,200}reloadInstancesNow\(useAppStore\)/)
  })
})
