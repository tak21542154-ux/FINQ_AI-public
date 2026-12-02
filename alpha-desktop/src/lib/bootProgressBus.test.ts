import { describe, it, expect, beforeEach } from 'vitest'
import {
  BOOT_STEP_AUTO_START,
  BOOT_STEP_HYDRATE,
  autoStartStep,
  claimBootHydrateOnce,
  hydrateFailMessage,
  hydrateOkMessage,
  isRendererBootStep,
  publishBootStep,
  rearmBootHydrate,
  resetBootProgressBus,
  subscribeBootHydrateRearm,
  subscribeBootSteps,
} from './bootProgressBus'
import { bootAutoHideMs, mergeBootEvent, type BootEvent } from './bootProgressState'

beforeEach(() => resetBootProgressBus())

describe('publishBootStep / subscribeBootSteps', () => {
  it('구독자에게 그대로 전달된다', () => {
    const seen: BootEvent[] = []
    subscribeBootSteps((e) => seen.push(e))
    publishBootStep(BOOT_STEP_HYDRATE, 'pending', '동기화 중', 111)
    expect(seen).toEqual([{ step: 'hydrate', status: 'pending', message: '동기화 중', at: 111 }])
  })

  it('★토스트가 늦게 붙어도 그동안 올린 단계를 잃지 않는다★', () => {
    publishBootStep(BOOT_STEP_HYDRATE, 'fail', '서버 없음', 1)
    const seen: BootEvent[] = []
    subscribeBootSteps((e) => seen.push(e))
    expect(seen.map((e) => e.step)).toEqual(['hydrate'])
  })

  it('구독을 끊으면 더 받지 않는다', () => {
    const seen: BootEvent[] = []
    const off = subscribeBootSteps((e) => seen.push(e))
    off()
    publishBootStep(BOOT_STEP_HYDRATE, 'ok', undefined, 2)
    expect(seen).toEqual([])
  })
})

describe('claimBootHydrateOnce', () => {
  it('첫 회만 참이다 — 화면을 다시 열 때마다 토스트가 되살아나지 않는다', () => {
    expect(claimBootHydrateOnce()).toBe(true)
    expect(claimBootHydrateOnce()).toBe(false)
    expect(claimBootHydrateOnce()).toBe(false)
  })
})

describe('hydrateOkMessage / hydrateFailMessage', () => {
  it('받은 개수를 그대로 적는다', () => {
    expect(hydrateOkMessage(3)).toBe('인스턴스 3개 동기화')
    expect(hydrateOkMessage(1)).toBe('인스턴스 1개 동기화')
  })

  it('0개는 0개라고 적는다 (없는 것을 있는 척하지 않는다)', () => {
    expect(hydrateOkMessage(0)).toBe('등록된 인스턴스 없음')
  })

  it('실패 사유는 받은 것을 그대로 붙인다', () => {
    // ★서버에 닿지도 못한 갈래는 한국어로 바뀐다★ 영어를 그대로 붙이지 않는다(조각 ㋕ᵍ).
    expect(hydrateFailMessage(new Error('Failed to fetch')))
      .toBe('인스턴스 목록을 불러오지 못했습니다 — 서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    expect(hydrateFailMessage('서버가 목록을 주지 않았습니다'))
      .toBe('인스턴스 목록을 불러오지 못했습니다 — 서버가 목록을 주지 않았습니다')
  })

  it('사유가 비었으면 지어내지 않고 정직한 기본 문구를 쓴다', () => {
    expect(hydrateFailMessage(null)).toBe('인스턴스 목록을 불러오지 못했습니다 — 서버 응답 없음')
    expect(hydrateFailMessage(new Error('   '))).toBe('인스턴스 목록을 불러오지 못했습니다 — 서버 응답 없음')
  })

  // 조각 ㋕ᶠ¹⁷ — 이 문자열은 `BootProgress.tsx:145` 가 부팅 화면에 그대로 그린다.
  // `err` 는 `listInstances()` → `apiFetch` 가 던진 `<경로> → <코드>: <본문>` 이다.
  it('내부 API 경로와 JSON 껍데기는 부팅 화면에 싣지 않는다 — 사유만 남긴다', () => {
    expect(hydrateFailMessage(new Error('/api/instances → 500: {"detail":"인스턴스 조회에 실패했습니다"}')))
      .toBe('인스턴스 목록을 불러오지 못했습니다 — 인스턴스 조회에 실패했습니다')
  })

  it('사유 없는 실패는 상태코드를 괄호로 남긴다 — 문의할 때 그 숫자가 유일한 단서다', () => {
    expect(hydrateFailMessage(new Error('/api/instances → 502: ')))
      .toBe('인스턴스 목록을 불러오지 못했습니다 — 서버가 사유를 주지 않았습니다 (502)')
    // 422 검증 오류의 `detail` 은 배열이다 — 그대로 찍으면 `[object Object]` 를 읽는다.
    expect(hydrateFailMessage(new Error('/api/instances → 422: {"detail":[{"msg":"required"}]}')))
      .toBe('인스턴스 목록을 불러오지 못했습니다 — 서버가 사유를 주지 않았습니다 (422)')
  })
})

describe('autoStartStep — 백엔드가 시작한 것을 관측만 한다', () => {
  it('자동 시작 설정이 없으면 skip 이다 (없는 단계를 성공으로 적지 않는다)', () => {
    expect(autoStartStep([{ name: 'A', status: 'stopped' }]))
      .toEqual({ status: 'skip', message: '자동 시작으로 설정된 인스턴스 없음' })
    expect(autoStartStep([])).toEqual({ status: 'skip', message: '자동 시작으로 설정된 인스턴스 없음' })
  })

  it('설정된 것이 전부 running 이면 ok', () => {
    expect(autoStartStep([
      { name: 'A', auto_start: true, status: 'running' },
      { name: 'B', auto_start: true, status: 'running' },
      { name: 'C', status: 'stopped' },
    ])).toEqual({ status: 'ok', message: '자동 시작 2개 가동중' })
  })

  it('★고객이 돌고 있다고 믿는 인스턴스가 안 돌면 fail 이고 이름을 준다★', () => {
    expect(autoStartStep([
      { name: '키움 실전', auto_start: true, status: 'stopped' },
      { name: '업비트', auto_start: true, status: 'running' },
    ])).toEqual({ status: 'fail', message: '자동 시작 2개 중 1개가 가동중이 아닙니다 (키움 실전)' })
  })

  it('여럿이면 두 개까지만 적고 나머지는 개수로 준다', () => {
    const out = autoStartStep([
      { name: 'A', auto_start: true, status: 'error' },
      { name: 'B', auto_start: true, status: 'paused' },
      { name: 'C', auto_start: true, status: 'stopped' },
    ])
    expect(out.status).toBe('fail')
    expect(out.message).toBe('자동 시작 3개 중 3개가 가동중이 아닙니다 (A, B 외 1개)')
  })

  it('이름이 비어 있으면 괄호를 붙이지 않는다', () => {
    expect(autoStartStep([{ auto_start: true, status: 'stopped' }]))
      .toEqual({ status: 'fail', message: '자동 시작 1개 중 1개가 가동중이 아닙니다' })
  })
})

describe('부팅 토스트와 함께 봤을 때', () => {
  const build = (evts: BootEvent[]) => evts.reduce(mergeBootEvent, [] as BootEvent[])

  it('동기화 실패는 저절로 사라지지 않는다 — 고객이 사유를 읽고 닫는다', () => {
    const events = build([
      { step: 'ocx_check', status: 'skip', at: 1 },
      { step: 'boot_complete', status: 'ok', at: 2 },
      { step: BOOT_STEP_HYDRATE, status: 'pending', at: 3 },
      { step: BOOT_STEP_HYDRATE, status: 'fail', message: hydrateFailMessage(new Error('Failed to fetch')), at: 4 },
    ])
    expect(bootAutoHideMs(events)).toBeNull()
    expect(events.map((e) => e.step)).toEqual(['ocx_check', 'boot_complete', 'hydrate'])
  })

  it('동기화가 끝나면 예전처럼 5초 뒤 사라진다', () => {
    const events = build([
      { step: 'ocx_check', status: 'ok', at: 1 },
      { step: 'boot_complete', status: 'ok', at: 2 },
      { step: BOOT_STEP_HYDRATE, status: 'ok', at: 3 },
      { step: BOOT_STEP_AUTO_START, status: 'skip', at: 4 },
    ])
    expect(bootAutoHideMs(events)).toBe(5000)
  })

  it('★IPC 가 안 붙은 실행에서도 렌더러 단계만으로 사라진다★ (토스트가 굳지 않는다)', () => {
    expect(bootAutoHideMs(build([
      { step: BOOT_STEP_HYDRATE, status: 'ok', at: 1 },
      { step: BOOT_STEP_AUTO_START, status: 'ok', at: 2 },
    ]))).toBe(5000)
  })

  it('main 단계가 하나라도 있으면 예전 규칙 그대로 boot_complete 를 기다린다', () => {
    expect(bootAutoHideMs(build([
      { step: 'ocx_check', status: 'ok', at: 1 },
      { step: BOOT_STEP_HYDRATE, status: 'ok', at: 2 },
    ]))).toBeNull()
  })
})

describe('rearmBootHydrate — 로그아웃→재로그인 갈래(조각 ㋘)', () => {
  it('★재로그인하면 첫 동기화를 다시 부팅 단계로 올린다★ (예전에는 사유가 아예 안 떴다)', () => {
    expect(claimBootHydrateOnce()).toBe(true)
    expect(claimBootHydrateOnce()).toBe(false)
    rearmBootHydrate()
    expect(claimBootHydrateOnce()).toBe(true)
    // 다시 무장한 뒤에도 '한 번만' 규칙은 그대로다 — 화면을 다시 연다고 되살아나지 않는다.
    expect(claimBootHydrateOnce()).toBe(false)
  })

  it('앞 세션의 렌더러 줄은 다음 세션 토스트에 다시 흘리지 않는다(§178 — 앞 계정 개수다)', () => {
    publishBootStep(BOOT_STEP_HYDRATE, 'ok', hydrateOkMessage(3), 1)
    publishBootStep(BOOT_STEP_AUTO_START, 'ok', '자동 시작 2개 가동중', 2)
    rearmBootHydrate()
    const seen: BootEvent[] = []
    subscribeBootSteps((e) => seen.push(e))
    expect(seen).toEqual([])
  })

  it('main 이 올린 부팅 단계는 지우지 않는다 — 이번 실행에서 실제로 일어난 일이다', () => {
    publishBootStep('bridge_start', 'fail', 'Bridge 서버 시작 실패', 1)
    publishBootStep(BOOT_STEP_HYDRATE, 'ok', hydrateOkMessage(3), 2)
    rearmBootHydrate()
    const seen: BootEvent[] = []
    subscribeBootSteps((e) => seen.push(e))
    expect(seen.map((e) => e.step)).toEqual(['bridge_start'])
  })

  it('토스트에게 로그인 경계를 알린다 — 구독을 끊으면 더 받지 않는다', () => {
    let hits = 0
    const off = subscribeBootHydrateRearm(() => { hits += 1 })
    rearmBootHydrate()
    expect(hits).toBe(1)
    off()
    rearmBootHydrate()
    expect(hits).toBe(1)
  })

  it('렌더러 단계와 main 단계를 구분한다', () => {
    expect(isRendererBootStep(BOOT_STEP_HYDRATE)).toBe(true)
    expect(isRendererBootStep(BOOT_STEP_AUTO_START)).toBe(true)
    expect(isRendererBootStep('ocx_check')).toBe(false)
    expect(isRendererBootStep('bridge_start')).toBe(false)
    expect(isRendererBootStep('boot_complete')).toBe(false)
  })
})

describe('재로그인 뒤 실패가 다시 토스트에 뜬다(조각 ㋘ 의 회귀)', () => {
  it('예전에는 두 번째 로그인의 fail 이 한 줄도 안 올라갔다', () => {
    // 1회차 로그인 — 성공.
    expect(claimBootHydrateOnce()).toBe(true)
    publishBootStep(BOOT_STEP_HYDRATE, 'ok', hydrateOkMessage(2), 1)
    // 로그아웃(alpha:auth-expired) → 재로그인.
    rearmBootHydrate()
    const seen: BootEvent[] = []
    subscribeBootSteps((e) => seen.push(e))
    const reportBoot = claimBootHydrateOnce()
    expect(reportBoot).toBe(true)
    if (reportBoot) {
      publishBootStep(BOOT_STEP_HYDRATE, 'fail', hydrateFailMessage(new Error('Failed to fetch')), 3)
    }
    expect(seen.map((e) => [e.step, e.status, e.message])).toEqual([
      ['hydrate', 'fail', '인스턴스 목록을 불러오지 못했습니다 — 서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.'],
    ])
    // 실패한 단계가 있으니 토스트는 저절로 사라지지 않는다.
    expect(bootAutoHideMs(seen.reduce(mergeBootEvent, [] as BootEvent[]))).toBeNull()
  })
})
