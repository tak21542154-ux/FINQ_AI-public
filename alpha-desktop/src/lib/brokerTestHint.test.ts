import { describe, it, expect } from 'vitest'
import { brokerTestHint } from './brokerTestHint'
import { LOGIN_METHODS } from './brokerCatalog'

/**
 * ★「메인 화면으로 진입」 이 왜 회색인지 화면이 말한다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ)★
 *
 * 종전에는 `testResult === null` 인 동안 결과 칸이 통째로 비어 있어, 잠긴 이유를
 * 적는 자리가 화면에 0곳이었다.
 */
const base = { apiKey: '', apiSecret: '', testing: false, testResult: null } as const

describe('연결 테스트를 누르기 전에 적는 한 줄', () => {
  it('연결 방식을 아직 안 골랐으면 아무 말도 안 한다', () => {
    expect(brokerTestHint({ ...base, loginMethod: '' })).toBeNull()
  })

  it('테스트가 도는 중이면 입을 다문다 — 버튼이 이미 말하고 있다', () => {
    expect(brokerTestHint({ ...base, loginMethod: 'ocx', testing: true })).toBeNull()
  })

  it('결과가 이미 나왔으면 입을 다문다 — 결과 칸이 이미 말하고 있다', () => {
    expect(brokerTestHint({ ...base, loginMethod: 'ocx', testResult: 'success' })).toBeNull()
    expect(brokerTestHint({ ...base, loginMethod: 'ocx', testResult: 'fail' })).toBeNull()
  })

  it('키가 비었으면 «그 방식이 실제로 쓰는 칸 이름»으로 짚는다 (§178)', () => {
    // openapi 는 App Key / App Secret, apikey 는 Access Key / Secret Key 로 이름이 다르다.
    expect(LOGIN_METHODS.openapi.needsKey).toBe(true)
    expect(brokerTestHint({ ...base, loginMethod: 'openapi' }))
      .toContain(LOGIN_METHODS.openapi.keyLabel)
    expect(brokerTestHint({ ...base, loginMethod: 'apikey' }))
      .toContain(LOGIN_METHODS.apikey.keyLabel)
  })

  it('키만 넣고 시크릿이 비었으면 시크릿 칸을 짚는다', () => {
    // 여기가 조용한 실패 자리다 — [연결 테스트] 는 키만 있으면 «눌린다»
    // (`Step2Broker` 의 canTest 는 시크릿을 안 본다). 빈 시크릿으로 눌러 실패한다.
    expect(LOGIN_METHODS.apikey.needsSecret).toBe(true)
    const hint = brokerTestHint({ ...base, loginMethod: 'apikey', apiKey: 'k'.repeat(20) })!
    expect(hint).toContain(LOGIN_METHODS.apikey.secretLabel)
  })

  it('다 채웠으면 «누르세요» 한 마디만 한다', () => {
    const hint = brokerTestHint({
      ...base, loginMethod: 'apikey', apiKey: 'k'.repeat(20), apiSecret: 's'.repeat(20),
    })!
    expect(hint).toContain('[연결 테스트]')
    expect(hint).not.toContain(LOGIN_METHODS.apikey.keyLabel)
  })

  it('키를 안 받는 방식(OCX)이면 키 이야기를 꺼내지 않는다', () => {
    // keyLabel 이 '' 인 방식이라, 짚었다간 「「」 을 넣으신 뒤」 가 나간다.
    expect(LOGIN_METHODS.ocx.needsKey).toBe(false)
    const hint = brokerTestHint({ ...base, loginMethod: 'ocx' })!
    expect(hint).not.toContain('넣으신 뒤')
    expect(hint).toContain('[연결 테스트]')
  })

  it('어느 경우에도 «성공»했다고 말하지 않는다 (§178)', () => {
    for (const m of ['openapi', 'ocx', 'apikey'] as const) {
      const hint = brokerTestHint({ ...base, loginMethod: m })
      if (hint) expect(hint).not.toContain('성공')
    }
  })
})
