import { describe, it, expect } from 'vitest'
import { homeInstanceAlert, HOME_INSTANCE_ALERT_NAME_MAX } from './homeInstanceAlert'
import { START_FAIL_NAME } from './deadInstanceNotice'

// 붙을 수 있는(= 살아 있는) 증권사. deadInstanceNotice 가 null 을 주는 쪽이다.
const LIVE = 'kiwoom'
// 백엔드에 어댑터가 없는 증권사 — 만들어져 있으면 [시작] 해도 매매가 0건이다.
const DEAD = 'yuanta'

describe('homeInstanceAlert — 말할 것이 없으면 아무것도 그리지 않는다', () => {
  it('목록을 못 받았으면(배열이 아니면) null — 0 으로 읽어 「이상 없음」이라 하지 않는다', () => {
    expect(homeInstanceAlert(null)).toBeNull()
    expect(homeInstanceAlert(undefined)).toBeNull()
    expect(homeInstanceAlert(undefined as never)).toBeNull()
  })

  it('계좌가 없으면 null', () => {
    expect(homeInstanceAlert([])).toBeNull()
  })

  it('사유 없이 멈춘 계좌에는 아무 말도 하지 않는다 — 고객이 직접 끈 것이다(§178)', () => {
    expect(homeInstanceAlert([{ name: '내 계좌', brokerType: LIVE }])).toBeNull()
    expect(homeInstanceAlert([{ name: '내 계좌', brokerType: LIVE, stopNotice: '' }])).toBeNull()
    expect(homeInstanceAlert([{ name: '내 계좌', brokerType: LIVE, stopNotice: '   ' }])).toBeNull()
  })
})

describe('homeInstanceAlert — 하나면 서버가 쓴 사유를 그대로 싣는다', () => {
  it('stopNotice 를 한 글자도 바꾸지 않는다', () => {
    const reason = '서버 재시작으로 실행이 끊겨 정지로 정정했습니다.'
    const a = homeInstanceAlert([{ name: '키움 실계좌', brokerType: LIVE, stopNotice: reason }])
    expect(a).not.toBeNull()
    expect(a!.count).toBe(1)
    expect(a!.title).toBe('매매가 돌지 않는 계좌 1개')
    expect(a!.sub).toBe(`키움 실계좌 · ${reason}`)
  })

  it('어댑터가 없는 증권사 계좌는 stopNotice 가 없어도 센다', () => {
    const a = homeInstanceAlert([{ name: '유안타 계좌', brokerType: DEAD }])
    expect(a).not.toBeNull()
    expect(a!.count).toBe(1)
    expect(a!.sub.startsWith('유안타 계좌 · ')).toBe(true)
    // 2026-09-10(BACKLOG 3-a1k): 유안타 실계좌는 [시작] 이 실패로 되돌아온다 —
    // `deadInstanceNotice` 가 갈아 낀 그 문장이 여기까지 그대로 실린다.
    // ★이름은 손으로 안 적는다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ″)★ 여기 글자를 손수 적으면
    //   PC 토스트가 바뀌어도 이 시험만 초록으로 남아, 고객은 없는 이름을 찾아다닌다.
    expect(a!.sub).toContain(`「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아와`)
  })

  it('같은 계좌를 두 번 세지 않는다 — stopNotice 가 있으면 그쪽 하나만', () => {
    const a = homeInstanceAlert([{ name: '유안타 계좌', brokerType: DEAD, stopNotice: '시작하지 못했습니다.' }])
    expect(a!.count).toBe(1)
    expect(a!.sub).toBe('유안타 계좌 · 시작하지 못했습니다.')
  })

  it('이름이 없으면 증권사 이름으로 적는다 — 지어내지 않는다', () => {
    const a = homeInstanceAlert([{ brokerType: DEAD, brokerName: '유안타증권' }])
    expect(a!.sub.startsWith('유안타증권 · ')).toBe(true)
  })
})

describe('homeInstanceAlert — 여럿이면 이름만 세우고 전문은 대시보드로 보낸다', () => {
  it('사유를 하나만 골라 적어 나머지를 가리지 않는다', () => {
    const a = homeInstanceAlert([
      { name: 'A', brokerType: LIVE, stopNotice: '사유 가' },
      { name: 'B', brokerType: LIVE, stopNotice: '사유 나' },
    ])
    expect(a!.count).toBe(2)
    expect(a!.title).toBe('매매가 돌지 않는 계좌 2개')
    expect(a!.sub).toBe('A, B · 통합 대시보드에서 각 계좌의 사유를 확인해 주세요.')
    expect(a!.sub).not.toContain('사유 가')
  })

  it(`이름은 ${HOME_INSTANCE_ALERT_NAME_MAX}개까지 · 나머지는 「외 N개」`, () => {
    const rows = ['A', 'B', 'C', 'D', 'E'].map((n) => ({ name: n, brokerType: LIVE, stopNotice: 'x' }))
    const a = homeInstanceAlert(rows)
    expect(a!.count).toBe(5)
    expect(a!.sub.startsWith('A, B, C 외 2개 · ')).toBe(true)
  })

  it('멀쩡한 계좌는 세지 않는다 — 가동 중인 계좌가 있어도 죽은 쪽을 말한다', () => {
    const a = homeInstanceAlert([
      { name: '도는 계좌', brokerType: LIVE },
      { name: '선 계좌', brokerType: LIVE, stopNotice: '증권사 연결에 실패했습니다.' },
    ])
    expect(a!.count).toBe(1)
    expect(a!.sub).toBe('선 계좌 · 증권사 연결에 실패했습니다.')
  })

  it('빈 칸·잘못된 행이 섞여도 터지지 않고 셀 수 있는 것만 센다', () => {
    const a = homeInstanceAlert([null as never, undefined as never, { name: 'A', brokerType: LIVE, stopNotice: 'x' }])
    expect(a!.count).toBe(1)
  })
})
