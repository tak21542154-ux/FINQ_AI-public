import { describe, it, expect } from 'vitest'
import { webhookInstancePickerView } from './webhookInstancePicker'
import { instanceListEmptyView } from './instanceListEmptyState'
import {
  INSTANCE_ADD_BUTTON_LABEL,
  INSTANCE_ADD_WHERE,
  PORTFOLIO_PANEL_TITLE,
} from './instanceStartGuide'

describe('webhookInstancePickerView', () => {
  it('고를 수 있는 인스턴스가 있으면 빈 자리를 그리지 않는다', () => {
    expect(webhookInstancePickerView({ usableCount: 2, totalCount: 3, loaded: true }))
      .toEqual({ kind: 'ready', text: '' })
  })

  it('아직 못 읽었으면 «없습니다» 라고 말하지 않는다', () => {
    const v = webhookInstancePickerView({ usableCount: 0, totalCount: 0, loaded: false })
    expect(v.kind).toBe('unloaded')
    expect(v.text).not.toContain('없습니다')
    // ★추가 유도를 하지 않는다★ — 못 읽는 동안 [+]로 보내면 계좌를 또 등록하게 된다.
    expect(v.text).not.toContain('추가')
  })

  it('못 읽음 한 줄은 통합 대시보드 목록 빈 자리와 한 글자도 다르지 않다', () => {
    expect(webhookInstancePickerView({ usableCount: 0, totalCount: 0, loaded: false }).text)
      .toBe(instanceListEmptyView({ count: 0, loaded: false }).text)
  })

  it('loaded 를 안 넘기면 못 읽음으로 본다(플래그 없는 호출자 보호)', () => {
    expect(webhookInstancePickerView({ usableCount: 0, totalCount: 0 }).kind).toBe('unloaded')
  })

  it('포트폴리오는 있는데 아직 연결 안 됐으면 개수를 말하고 추가로 보내지 않는다', () => {
    const v = webhookInstancePickerView({ usableCount: 0, totalCount: 3, loaded: true })
    expect(v.kind).toBe('unlinked')
    expect(v.text).toContain('3개')
    expect(v.text).not.toContain('추가')
  })

  it('플래그보다 데이터가 우선 — 못 읽음 플래그여도 항목이 있으면 «없다» 고 하지 않는다', () => {
    expect(webhookInstancePickerView({ usableCount: 0, totalCount: 1, loaded: false }).kind)
      .toBe('unlinked')
  })

  it('읽었고 정말 0개일 때만 추가하러 보낸다', () => {
    const v = webhookInstancePickerView({ usableCount: 0, totalCount: 0, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toContain('서버에 연결된 인스턴스가 없습니다')
    expect(v.text).toContain('증권사/거래소 인스턴스를 먼저 추가하세요')
  })

  // ★이 조각의 알맹이★ 이 패널이 서는 두 자리(메인 탭 「웹훅」 · 떠 있는 도구창) 어디에도
  // 「우측 상단 [+]」 는 없다 — 인스턴스 탭줄의 [+ 증권사 추가] 는 '실시간 매매' 탭 전용이고
  // 도구창의 우측 상단은 닫기 버튼이다. 그리지 않는 이름을 다시 적지 못하게 못박는다.
  it('PC 에 그려지지 않는 자리(「우측 상단 [+]」)를 더는 가리키지 않는다', () => {
    const v = webhookInstancePickerView({ usableCount: 0, totalCount: 0, loaded: true })
    expect(v.text).not.toContain('우측 상단')
    expect(v.text).not.toContain('[+]')
  })

  // 자리 이름은 손으로 적지 않고 계좌를 «만들러» 갈 곳 한 벌을 그대로 쓴다.
  // 그 버튼 글자·표 이름이 바뀌는 날 이 시험이 같이 깨진다.
  it('계좌를 만들러 갈 곳은 한 벌(INSTANCE_ADD_WHERE)을 그대로 쓴다', () => {
    const v = webhookInstancePickerView({ usableCount: 0, totalCount: 0, loaded: true })
    expect(v.text).toContain(INSTANCE_ADD_WHERE)
    expect(v.text).toContain(INSTANCE_ADD_BUTTON_LABEL)
    expect(v.text).toContain(PORTFOLIO_PANEL_TITLE)
  })
})
