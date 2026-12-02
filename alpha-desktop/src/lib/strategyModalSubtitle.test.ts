import { describe, it, expect } from 'vitest'
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'
import { strategyModalSubtitle } from './strategyModalSubtitle'

describe('strategyModalSubtitle', () => {
  it('로그아웃이면 — 로컬 인스턴스가 있어도 — 계좌 연결이 아니라 로그인을 먼저 말한다', () => {
    // InstanceAddModal 은 미로그인 시 backendId 없는 로컬 인스턴스를 만든다.
    // 예전 부제는 이때 브로커 이름을 띄워서 「다 됐다」로 읽혔다.
    const r = strategyModalSubtitle({
      loggedIn: false, hasAccount: false, brokerName: '한국투자증권', assetClass: 'stock',
    })
    expect(r.blocked).toBe(true)
    expect(r.text).toContain('로그인이 필요합니다')
    expect(r.text).not.toContain('한국투자증권')
  })

  it('로그인했지만 계좌가 안 붙었으면 **실재하는** 누를 곳을 가리킨다', () => {
    const r = strategyModalSubtitle({ loggedIn: true, hasAccount: false })
    expect(r.blocked).toBe(true)
    expect(r.text).toContain(`계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE}`)
    // ★PC 에 그려지지 않는 이름이었다★ 「인스턴스 추가」는 모달을 이미 열어 성공한
    //   뒤에만 뜨는 글자고(`InstanceAddModal`), 「우측 상단」은 이 모달의 닫기 ✕ 다.
    expect(r.text).not.toContain('인스턴스 추가')
    expect(r.text).not.toContain('우측 상단')
    expect(r.text).not.toContain('로그인')
  })

  it('둘 다 됐으면 브로커·자산군과 함께 실행 조건을 말한다', () => {
    const r = strategyModalSubtitle({
      loggedIn: true, hasAccount: true, brokerName: '한국투자증권', assetClass: 'stock',
    })
    expect(r.blocked).toBe(false)
    expect(r.text).toBe('한국투자증권 · stock · 조건 도달 시 사전동의 기반 시스템 트레이딩')
  })

  it('컴플라이언스 — 어느 갈래에서도 「자동매매」라고 부르지 않는다', () => {
    const all = [
      strategyModalSubtitle({ loggedIn: false, hasAccount: false }),
      strategyModalSubtitle({ loggedIn: true, hasAccount: false }),
      strategyModalSubtitle({ loggedIn: true, hasAccount: true, brokerName: 'x', assetClass: 'coin' }),
    ]
    for (const r of all) expect(r.text.replace(/\s/g, '')).not.toContain('자동매매')
  })

  it('브로커·자산군이 비어도 문장이 깨지지 않는다', () => {
    const r = strategyModalSubtitle({ loggedIn: true, hasAccount: true })
    expect(r.text).toBe('조건 도달 시 사전동의 기반 시스템 트레이딩')
  })
})
