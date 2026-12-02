import { describe, it, expect } from 'vitest'
import { strategyPreviewGate } from './strategyPreviewGate'
import { strategySubmitGate } from './strategySubmitGate'

describe('strategyPreviewGate', () => {
  it('로그아웃이면 못 누르고, 누르기 전에 로그인부터 하라고 말한다', () => {
    const g = strategyPreviewGate({ loggedIn: false, blockNoteShown: null })
    expect(g.disabled).toBe(true)
    expect(g.reason).toContain('로그인이 필요합니다')
  })

  it('★계좌가 없어도 미리보기는 열어 준다★ — 등록 게이트를 그대로 쓰면 과잉 차단이다', () => {
    // 같은 상태(로그인 O · 계좌 X)에서 [등록]은 막히고 [미리보기]는 열려야 한다.
    const blocked = strategySubmitGate({ loggedIn: true, hasAccount: false, submitting: false })
    expect(blocked.disabled).toBe(true)
    const g = strategyPreviewGate({ loggedIn: true, blockNoteShown: null })
    expect(g).toEqual({ disabled: false, reason: null })
  })

  it('자산군 때문에 막힌 갈래는 못 누르게 하되 사유를 두 번 말하지 않는다', () => {
    // 그 문장은 버튼 바로 아래 붉은 상자로 이미 떠 있다.
    const g = strategyPreviewGate({ loggedIn: true, blockNoteShown: '국내 선물·옵션은 일봉 데이터가 없어 미리보기를 만들 수 없습니다.' })
    expect(g.disabled).toBe(true)
    expect(g.reason).toBeNull()
  })

  it('로그아웃이 자산군 사유보다 먼저다 — handlePreview 의 검사 순서와 같다', () => {
    const g = strategyPreviewGate({ loggedIn: false, blockNoteShown: '미리보기를 만들 수 없습니다.' })
    expect(g.reason).toContain('로그인이 필요합니다')
  })

  it('로그인 사유가 계좌 연결을 시키지 않는다 — 미리보기에는 계좌가 필요 없다', () => {
    const g = strategyPreviewGate({ loggedIn: false, blockNoteShown: null })
    expect(g.reason).not.toContain('인스턴스를 먼저 연결')
  })
})
