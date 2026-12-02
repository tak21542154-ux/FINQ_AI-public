import { describe, it, expect } from 'vitest'
import { CATEGORIES, subNotice } from './brokerCatalog'

const subById = (id: string) =>
  CATEGORIES.flatMap((c) => c.subs).find((s) => s.id === id)

describe('subNotice — 소분류 고지', () => {
  it('★국내 선물·옵션은 선택 가능(ready)해도 고지가 나온다★', () => {
    // 이것이 이 회차가 고친 버그다. 종전 화면은 !ready 일 때만 그려서
    // deriv_kr(ready=true)의 경고가 고객에게 한 번도 닿지 않았다.
    const n = subNotice(subById('deriv_kr'))
    expect(n).not.toBeNull()
    expect(n!.kind).toBe('limited')
  })

  it('국내 선물·옵션 고지는 "주문이 나가지 않는다"를 분명히 말한다', () => {
    const t = subNotice(subById('deriv_kr'))!.text
    expect(t).toContain('실주문')
    expect(t).toContain('나가지 않')
    expect(t).toContain('체결내역')
    // 될 것처럼 말하지 않는다 — 조회·가동이 되는 범위도 함께 적는다
    expect(t).toContain('조회')
  })

  // ★계좌를 «만들기 직전» 에 서는 자리라 특히 위험했다 (2026-09-20)★
  //   종전 꼬리 「(실키 검증 후 열립니다)」는 「내 실계좌 앱키를 넣으면 열리겠구나」로
  //   읽혔다. 주문을 막는 것은 `kis_derivatives_broker.py:42` 의 모듈 상수
  //   `_LIVE_ORDER_ENABLED = False` 이고 고객의 키와 아무 상관이 없다 — 넣어도
  //   달라지는 것이 한 건도 없다(§178).
  it('키를 넣으면 열린다는 뜻으로 읽힐 말을 하지 않는다', () => {
    const t = subNotice(subById('deriv_kr'))!.text
    expect(t).not.toContain('실키')
    expect(t).not.toContain('연동 후')
    expect(t).toContain('앱키를 연동하셔도 지금은 같습니다')
  })

  it('준비 중(ready=false)은 pending 으로 종전과 같이 안내한다', () => {
    const n = subNotice(subById('deriv_us'))
    expect(n!.kind).toBe('pending')
    expect(n!.icon).toBe('⏳')
  })

  it('제약이 없는 소분류는 고지를 지어내지 않는다', () => {
    for (const id of ['stock_kr', 'stock_us', 'coin_spot', 'coin_futures']) {
      expect(subNotice(subById(id))).toBeNull()
    }
  })

  it('소분류를 아직 안 골랐으면 아무것도 띄우지 않는다', () => {
    expect(subNotice(null)).toBeNull()
    expect(subNotice(undefined)).toBeNull()
  })
})
