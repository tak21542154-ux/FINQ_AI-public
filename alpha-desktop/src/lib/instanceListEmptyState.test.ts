import { describe, it, expect } from 'vitest'
import { instanceListEmptyView, assetDonutEmptyView, INSTANCE_LIST_UNLOADED_KPI_NOTE } from './instanceListEmptyState'

describe('instanceListEmptyView', () => {
  it('못 읽었으면 없다고 말하지 않는다', () => {
    const v = instanceListEmptyView({ count: 0, loaded: false })
    expect(v.kind).toBe('unloaded')
    expect(v.text).not.toContain('없습니다.')
    expect(v.text).toContain('아직 읽지 못했습니다')
  })

  it('읽었고 0개면 무엇을 하면 되는지 말한다', () => {
    const v = instanceListEmptyView({ count: 0, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toContain('우측 상단에서 추가')
  })

  it('★플래그보다 데이터가 우선★ 항목이 있으면 loaded 가 false 여도 숨기지 않는다', () => {
    expect(instanceListEmptyView({ count: 2, loaded: false })).toEqual({ kind: 'ready', text: '' })
  })

  it('loaded 를 안 넘기면 못 읽은 것으로 본다(막는 쪽이 아니라 정직한 쪽)', () => {
    expect(instanceListEmptyView({ count: 0 }).kind).toBe('unloaded')
  })
})

describe('INSTANCE_LIST_UNLOADED_KPI_NOTE (KPI 4칸의 «못 읽음» 한 줄)', () => {
  it('없다고 말하지 않는다 — KPI 가 「0원·0개·0/0」 대신 낼 말이다', () => {
    expect(INSTANCE_LIST_UNLOADED_KPI_NOTE).not.toContain('없습니다')
    expect(INSTANCE_LIST_UNLOADED_KPI_NOTE).toContain('아직 읽지 못했습니다')
  })

  it('같은 원인에 같은 말 — 목록 쪽 문장의 뒷부분과 한 글자도 다르지 않다', () => {
    const listText = instanceListEmptyView({ count: 0, loaded: false }).text
    expect(listText.endsWith(INSTANCE_LIST_UNLOADED_KPI_NOTE)).toBe(true)
  })
})

describe('assetDonutEmptyView (보유 자산 도넛의 빈 자리 — 조각 ㋿⁹³)', () => {
  const FALLBACK = '보유 자산이 없습니다.'

  it('못 읽었으면 «없음» 이라고 말하지 않는다 — 목록 빈 자리와 한 글자도 다르지 않다', () => {
    const list = instanceListEmptyView({ count: 0, loaded: false })
    const v = assetDonutEmptyView({ list, fallbackHeadline: FALLBACK })
    expect(v.headline).toBe(list.text)
    expect(v.headline).not.toContain('없습니다.')
  })

  it('★핵심★ 못 읽는 동안은 입금 유도·「+ 포트폴리오 추가」를 내지 않는다', () => {
    const list = instanceListEmptyView({ count: 0, loaded: false })
    expect(assetDonutEmptyView({ list, fallbackHeadline: FALLBACK }).showAdd).toBe(false)
  })

  it('읽었고 정말 0개면 종전 그대로 — 머리말도 추가 버튼도 어제와 같다', () => {
    const list = instanceListEmptyView({ count: 0, loaded: true })
    expect(assetDonutEmptyView({ list, fallbackHeadline: FALLBACK })).toEqual({
      headline: FALLBACK, showAdd: true,
    })
  })

  it('평가 못한 코인 갈래(「코인별 비중을 낼 수 없습니다.」)는 건드리지 않는다', () => {
    const list = instanceListEmptyView({ count: 1, loaded: true })
    const v = assetDonutEmptyView({ list, fallbackHeadline: '코인별 비중을 낼 수 없습니다.' })
    expect(v).toEqual({ headline: '코인별 비중을 낼 수 없습니다.', showAdd: true })
  })
})
