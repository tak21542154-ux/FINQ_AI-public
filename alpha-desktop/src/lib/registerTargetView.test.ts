import { describe, it, expect } from 'vitest'
import { registerTargetAccountLabel, registerTargetView } from './registerTargetView'
import { instanceListEmptyView } from './instanceListEmptyState'
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

const base = { authed: true, hasTarget: false, totalCount: 0, linkedCount: 0, itemName: '테슬라' }

describe('registerTargetView — 조건검색 간편등록 확인창이 무슨 말을 하는가', () => {
  it('★이 조각의 알맹이★ PC 에 그려지지 않는 이름(「인스턴스 추가」·「우측 상단」)을 더는 가리키지 않는다', () => {
    // 이 둘이 뜨는 자리는 조건검색 확인창·전략 모달이라 «우측 상단» 은 닫기 ✕ 다.
    const empty = registerTargetView({ ...base, loaded: true })
    const mismatch = registerTargetView({ ...base, loaded: true, linkedCount: 1, totalCount: 1, marketLabel: '해외주식' })
    for (const v of [empty, mismatch]) {
      expect(v.text).not.toContain('우측 상단')
      expect(v.text).not.toContain('인스턴스 추가')
      expect(v.text).toContain(INSTANCE_ADD_WHERE)
    }
  })

  it('담을 계좌를 찾았으면 아무 말도 하지 않는다', () => {
    const v = registerTargetView({ ...base, hasTarget: true, totalCount: 2, linkedCount: 2, loaded: true })
    expect(v.kind).toBe('ready')
    expect(v.text).toBe('')
  })

  it('로그인이 안 돼 있으면 그것부터 말한다', () => {
    const v = registerTargetView({ ...base, authed: false })
    expect(v.kind).toBe('unauthed')
    expect(v.text).toBe('로그인이 필요합니다.')
  })

  // ★이 회차가 고친 결함★ 목록을 아직 못 읽었는데 '연결되어 있지 않다 · 추가하세요' 라고 했다.
  it('목록을 아직 못 읽었으면 «없다» 고 하지 않고 추가로도 보내지 않는다', () => {
    const v = registerTargetView({ ...base, loaded: false, marketLabel: '해외주식' })
    expect(v.kind).toBe('unloaded')
    // 새 문구를 만들지 않는다 — 통합 대시보드 목록 빈 자리와 한 글자도 다르지 않다.
    expect(v.text).toBe(instanceListEmptyView({ count: 0, loaded: false }).text)
    expect(v.text).not.toContain('추가')
    expect(v.text).not.toContain('연결되어 있지 않아')
  })

  it('시장 이름이 없어도(구버전 응답) 못 읽음은 못 읽음이라고 말한다', () => {
    const v = registerTargetView({ ...base, loaded: false })
    expect(v.kind).toBe('unloaded')
  })

  // ★플래그보다 데이터가 우선★
  it('인스턴스가 있으면 loaded 가 false 여도 «없다» 고 하지 않는다', () => {
    const v = registerTargetView({ ...base, totalCount: 3, linkedCount: 0, loaded: false, marketLabel: '해외주식' })
    expect(v.kind).toBe('unlinked')
    expect(v.text).toContain('3개')
    expect(v.text).not.toContain('없습니다')
  })

  it('읽었고 그 시장 계좌만 없으면 종전 문장 그대로 말한다', () => {
    const v = registerTargetView({ ...base, totalCount: 2, linkedCount: 2, loaded: true, marketLabel: '해외주식' })
    expect(v.kind).toBe('mismatch')
    expect(v.text).toBe(`테슬라 은(는) 해외주식 종목입니다 — 해외주식 계좌가 연결되어 있지 않아 등록할 수 없습니다. ${INSTANCE_ADD_WHERE} 에서 해외주식 계좌를 만들어 주세요.`)
  })

  it('읽었고 정말 하나도 없으면 그때만 추가하러 보낸다', () => {
    const v = registerTargetView({ ...base, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toBe(`증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`)
  })
})

describe('registerTargetAccountLabel — 「등록 계좌:」 한 낱말 (조각 ㋿⁹⁷)', () => {
  it('목록을 한 번도 못 읽었으면 «미연결» 이라고 단정하지 않는다', () => {
    expect(registerTargetAccountLabel('unloaded')).toBe('아직 읽지 못함')
  })

  it('읽었는데 아직 백엔드에 안 붙었으면 «미연결» 이 참이다', () => {
    expect(registerTargetAccountLabel('unlinked')).toBe('미연결')
    expect(registerTargetAccountLabel('empty')).toBe('미연결')
    expect(registerTargetAccountLabel('unauthed')).toBe('미연결')
  })
})

describe('전략 등록 폼(StrategyForm) 인라인 배너 — 조각 ㋿⁹⁸', () => {
  // 이 폼은 활성 인스턴스가 자산군을 정하므로 `marketLabel` 을 넘기지 않는다.
  const form = { authed: true, hasTarget: false, itemName: '' }

  it('앱을 막 켜 목록이 아직 안 왔으면 «먼저 연결하세요» 로 추가하러 보내지 않는다', () => {
    const v = registerTargetView({ ...form, totalCount: 0, linkedCount: 0, loaded: false })
    expect(v.kind).toBe('unloaded')
    expect(v.text).not.toContain('추가')
    expect(v.text).toBe(instanceListEmptyView({ count: 0, loaded: false }).text)
  })

  it('계좌를 걸어 뒀는데 아직 백엔드에 안 붙었으면 «없다» 고 하지 않는다', () => {
    const v = registerTargetView({ ...form, totalCount: 2, linkedCount: 0, loaded: true })
    expect(v.kind).toBe('unlinked')
    expect(v.text).toContain('2개')
  })

  it('읽었고 정말 하나도 없을 때만 종전 문장 그대로 추가하러 보낸다', () => {
    const v = registerTargetView({ ...form, totalCount: 0, linkedCount: 0, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toBe(`증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`)
  })
})

describe('이미지 종목인식 일괄등록 창(ImageProposeModal) — 조각 ㋿⁹⁹', () => {
  // 이 창도 활성 인스턴스가 자산군을 정하므로 `marketLabel` 을 넘기지 않는다.
  const modal = { hasTarget: false, itemName: '' }

  it('차트 이미지를 올린 직후 목록이 아직 안 왔으면 «먼저 연결하세요» 로 추가하러 보내지 않는다', () => {
    const v = registerTargetView({ ...modal, authed: true, totalCount: 0, linkedCount: 0, loaded: false })
    expect(v.kind).toBe('unloaded')
    expect(v.text).not.toContain('추가')
    expect(v.text).toBe(instanceListEmptyView({ count: 0, loaded: false }).text)
  })

  it('계좌를 걸어 뒀는데 아직 백엔드에 안 붙었으면 «없다» 고 하지 않는다', () => {
    const v = registerTargetView({ ...modal, authed: true, totalCount: 3, linkedCount: 0, loaded: true })
    expect(v.kind).toBe('unlinked')
    expect(v.text).toContain('3개')
  })

  it('읽었고 정말 하나도 없을 때만 종전 문장 그대로 추가하러 보낸다', () => {
    const v = registerTargetView({ ...modal, authed: true, totalCount: 0, linkedCount: 0, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toBe(`증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`)
  })

  it('미로그인 문장은 이 창이 종전에 쓰던 것과 한 글자도 다르지 않다', () => {
    const v = registerTargetView({ ...modal, authed: false, totalCount: 0, linkedCount: 0, loaded: false })
    expect(v.kind).toBe('unauthed')
    expect(v.text).toBe('로그인이 필요합니다.')
  })

  // ★상자가 보이는 상태와 `ready` 는 정확히 뒤집힌 짝이어야 한다★ 창이 `hasTarget` 에
  // `canRegister`(로그인 ∧ backendId)를 넘기는 이유다 — `backendId` 만 넘기면 로그아웃
  // 상태에서 `ready`(빈 문자열)가 나와 상자가 아무 말도 없이 뜬다.
  it('로그아웃했는데 스토어에 연결된 계좌가 남아 있어도 빈 문자열을 내지 않는다', () => {
    const v = registerTargetView({ ...modal, authed: false, totalCount: 1, linkedCount: 1, loaded: true })
    expect(v.text).not.toBe('')
    expect(v.kind).toBe('unauthed')
  })
})
