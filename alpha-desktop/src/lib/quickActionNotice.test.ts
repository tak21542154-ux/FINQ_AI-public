// 빠른실행이 '못 읽음' 을 '없음' 으로 말하지 않는가 — `quickActionNotice.ts` 의 계약.
//
// 실측(2026-08-28, 수정 전 소스):
//   `QuickActions.tsx` 잔고일괄매도 → `bal?.positions || positions` 가 비면
//   무조건 `'보유종목 없음'`. `positions` 초기값은 `[]`(`useAppStore.ts:134`)이고
//   `useBridgePortfolio.ts:48` 이 브리지 실패를 `catch {}` 로 삼키므로,
//   **브리지가 한 번도 안 붙은 고객에게도 같은 문장**이 떴다.
//   동시매입 → `deposit <= 0 || price <= 0` 한 덩어리로 `'예수금 / 가격 정보 부족
//   — bridge 미연결 가능'`.
import { describe, it, expect } from 'vitest'
import { sellAllNotice, buyAllNotice, BRIDGE_DOWN_NOTE } from './quickActionNotice'
import { BALANCE_UNLOADED_NOTE } from './balanceSummaryState'

describe('sellAllNotice — 잔고일괄매도', () => {
  it('팔 것이 있으면 통과시킨다(플래그보다 데이터가 우선)', () => {
    expect(sellAllNotice({ bridgeOk: false, positionsLoaded: false, count: 3 })).toBeNull()
  })

  it('브리지가 응답하지 않으면 "없다" 고 단언하지 않는다', () => {
    const note = sellAllNotice({ bridgeOk: false, positionsLoaded: false, count: 0 })
    expect(note).toBe(BRIDGE_DOWN_NOTE)
    expect(note).not.toContain('보유종목 없음')
  })

  it('브리지 미응답 문장은 "없다는 뜻이 아니다" 를 명시한다', () => {
    // 손절하려던 고객이 계좌가 빈 줄 알고 물러나는 것이 이 결함의 피해였다.
    expect(BRIDGE_DOWN_NOTE).toContain('보유 종목이 없다는 뜻이 아닙니다')
    expect(BRIDGE_DOWN_NOTE).toContain('키움 브리지')
  })

  it('전에 읽은 적이 있어도 지금 브리지가 죽었으면 미응답 문장이다', () => {
    // 지금 붙지 않으면 목록을 확인할 수도, 팔 수도 없다.
    expect(sellAllNotice({ bridgeOk: false, positionsLoaded: true, count: 0 }))
      .toBe(BRIDGE_DOWN_NOTE)
  })

  it('브리지는 답했지만 스토어가 아직 잔고를 못 받았으면 잔고 탭과 같은 문장이다', () => {
    expect(sellAllNotice({ bridgeOk: true, positionsLoaded: false, count: 0 }))
      .toBe(BALANCE_UNLOADED_NOTE)
  })

  it('읽었고 정말 없을 때만 "보유 종목이 없습니다" 다', () => {
    expect(sellAllNotice({ bridgeOk: true, positionsLoaded: true, count: 0 }))
      .toBe('연동된 계좌에 보유 종목이 없습니다.')
  })

  it('네 갈래가 서로 다른 말을 한다(같은 문장으로 뭉치지 않는다)', () => {
    const notes = [
      sellAllNotice({ bridgeOk: false, positionsLoaded: true, count: 0 }),
      sellAllNotice({ bridgeOk: true, positionsLoaded: false, count: 0 }),
      sellAllNotice({ bridgeOk: true, positionsLoaded: true, count: 0 }),
    ]
    expect(new Set(notes).size).toBe(3)
  })
})

describe('buyAllNotice — 동시매입', () => {
  it('예수금과 시세가 있으면 통과시킨다', () => {
    expect(buyAllNotice({ bridgeOk: true, deposit: 1_000_000, price: 70_000 })).toBeNull()
  })

  it('시세가 없으면 시세 이야기를 한다 — 예수금 탓으로 돌리지 않는다', () => {
    const note = buyAllNotice({ bridgeOk: true, deposit: 1_000_000, price: 0 })
    expect(note).toContain('현재가')
    expect(note).not.toContain('예수금')
  })

  it('브리지가 응답하지 않으면 예수금이 0원이라고 말하지 않는다', () => {
    const note = buyAllNotice({ bridgeOk: false, deposit: 0, price: 70_000 })
    expect(note).toBe(BRIDGE_DOWN_NOTE)
    expect(note).not.toContain('0원입니다')
  })

  it('브리지가 ok 로 답하고 예수금이 0이면 그건 집계 결과다 — 그대로 말한다', () => {
    const note = buyAllNotice({ bridgeOk: true, deposit: 0, price: 70_000 })
    expect(note).toContain('예수금이 0원')
    expect(note).toContain('입금')
  })

  it('시세가 먼저다 — 브리지도 죽고 시세도 없으면 고칠 수 있는 것부터', () => {
    // 시세는 브리지와 별개 경로라, 시세가 없으면 브리지를 붙여도 수량이 안 나온다.
    expect(buyAllNotice({ bridgeOk: false, deposit: 0, price: 0 })).toContain('현재가')
  })

  it('세 갈래가 서로 다른 말을 한다', () => {
    const notes = [
      buyAllNotice({ bridgeOk: true, deposit: 1_000_000, price: 0 }),
      buyAllNotice({ bridgeOk: false, deposit: 0, price: 70_000 }),
      buyAllNotice({ bridgeOk: true, deposit: 0, price: 70_000 }),
    ]
    expect(new Set(notes).size).toBe(3)
  })

  it('옛 문장("bridge 미연결 가능")은 어디에도 남지 않았다', () => {
    const all = [
      buyAllNotice({ bridgeOk: true, deposit: 1_000_000, price: 0 }),
      buyAllNotice({ bridgeOk: false, deposit: 0, price: 70_000 }),
      buyAllNotice({ bridgeOk: true, deposit: 0, price: 70_000 }),
    ].join(' ')
    expect(all).not.toContain('bridge 미연결 가능')
  })
})
