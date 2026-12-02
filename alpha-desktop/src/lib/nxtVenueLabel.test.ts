import { describe, it, expect } from 'vitest'
import { nxtVenueLabel } from './nxtVenueLabel'
import { nxtVenueNote } from './nxtVenueNote'
import { nxtMemberListText } from './nxtMemberChips'

/** 서버가 주는 꼴 그대로 — `GET /api/venues` 의 `nxt_member_brokers`. */
const MEMBERS = ['kiwoom', 'shinhan', 'hana', 'ibk', 'meritz']

describe('nxtVenueLabel — id 를 실제로 본다', () => {
  it('회원 목록의 남의 증권사는 «그 증권사» 이름이 된다', () => {
    const label = nxtVenueLabel({ brokerType: 'daishin', brokerName: '대신증권' })
    expect(label('kiwoom')).toBe('키움증권')
    expect(label('shinhan')).toBe('신한투자증권')
    expect(label('meritz')).toBe('메리츠증권')
  })

  it('내 계좌의 표시명은 카탈로그가 덮지 않는다', () => {
    const label = nxtVenueLabel({ brokerType: 'kiwoom', brokerName: '키움증권 실계좌' })
    expect(label('kiwoom')).toBe('키움증권 실계좌')
  })

  it('표시명이 내부 id 를 그대로 담고 있으면 표를 본다', () => {
    // `mergeInstanceRows` 가 이름을 모를 때 넣는 꼴. 대소문자도 같이 본다.
    expect(nxtVenueLabel({ brokerType: 'daishin', brokerName: 'daishin' })('daishin'))
      .toBe('대신증권')
    expect(nxtVenueLabel({ brokerType: 'hana', brokerName: 'HANA' })('hana'))
      .toBe('하나증권')
  })

  it('표시명이 비어도 표를 본다', () => {
    expect(nxtVenueLabel({ brokerType: 'shinhan', brokerName: '   ' })('shinhan'))
      .toBe('신한투자증권')
    expect(nxtVenueLabel({ brokerType: 'shinhan' })('shinhan')).toBe('신한투자증권')
  })

  it('모르는 id 는 지어내지 않고 그대로 돌려준다', () => {
    expect(nxtVenueLabel(null)('a_broker_we_do_not_know')).toBe('a_broker_we_do_not_know')
  })

  it('빈 id 는 빈 문자열이다 — `nxtMemberChips` 가 셀 것이 없다고 건너뛰는 그 값', () => {
    const label = nxtVenueLabel({ brokerType: 'kiwoom', brokerName: '키움증권' })
    expect(label('')).toBe('')
    expect(label('   ')).toBe('')
  })
})

describe('★되짚개★ 회원 목록이 내 증권사 하나로 접히지 않는다', () => {
  it('회원 목록 곳 수와 이름이 서버가 준 그대로다', () => {
    const label = nxtVenueLabel({ brokerType: 'daishin', brokerName: '대신증권' })
    const text = nxtMemberListText(MEMBERS, label)
    expect(text).toContain('회원 목록 5곳')
    expect(text).toContain('키움증권')
    expect(text).toContain('신한투자증권')
  })

  it('종전의 상수 label 은 목록을 1곳으로 접었다 — 그 회귀를 못 박는다', () => {
    // 고친 그 꼴. `nxtMemberChips` 가 이름으로 중복을 지우므로 한 칸만 남는다.
    const constLabel = (id: string) => '대신증권'.trim() || id
    expect(nxtMemberListText(MEMBERS, constLabel)).toContain('회원 목록 1곳')
  })

  it('비회원 경고가 «내 증권사» 를 회원으로 적지 않는다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'auto',
      brokerType: 'daishin',
      members: MEMBERS,
      label: nxtVenueLabel({ brokerType: 'daishin', brokerName: '대신증권' }),
    })
    expect(note?.tone).toBe('warn')
    // 한 문단이 서로 반대되는 말을 하지 않는다 — 「없습니다」 뒤 목록에 내가 없다.
    expect(note!.text).toContain('대신증권 는 서버가 준 넥스트레이드 회원 목록에 없습니다')
    const listPart = note!.text.slice(note!.text.indexOf('서버가 준 회원 목록'))
    expect(listPart).not.toContain('대신증권')
    expect(listPart).toContain('키움증권')
  })

  it('회원인 계좌는 내가 붙인 표시명으로 말한다(종전과 같다)', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'nxt',
      brokerType: 'kiwoom',
      members: MEMBERS,
      label: nxtVenueLabel({ brokerType: 'kiwoom', brokerName: '키움증권 실계좌' }),
    })
    expect(note).toEqual({
      tone: 'ok',
      text: '키움증권 실계좌 는 넥스트레이드 회원 목록에 있습니다 — 08:00~20:00 접수.',
    })
  })
})
