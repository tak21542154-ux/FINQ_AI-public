import { describe, it, expect } from 'vitest'
import { isNetworkFailure, networkFailText, NETWORK_FAIL_TEXT } from './networkFailText'
import { NETWORK_FAIL_TEXT as SHARED_NETWORK_FAIL_TEXT } from './apiErrorText'

describe('isNetworkFailure', () => {
  it('브라우저가 던지는 TypeError: Failed to fetch 를 잡는다', () => {
    expect(isNetworkFailure(new TypeError('Failed to fetch'))).toBe(true)
  })
  it('Firefox 의 NetworkError 도 잡는다', () => {
    expect(isNetworkFailure(new Error('NetworkError when attempting to fetch resource.'))).toBe(true)
  })
  it('문자열로 던져도 잡는다', () => {
    expect(isNetworkFailure('network request failed')).toBe(true)
  })
  it('서버가 준 한국어 사유는 네트워크 갈래가 아니다', () => {
    expect(isNetworkFailure(new Error('이미 인증된 번호입니다.'))).toBe(false)
  })
  it('타임아웃 문장은 네트워크 갈래가 아니다 — 요청이 처리됐을 수도 있다', () => {
    // src/api/backend.ts 의 timedFetch 가 POST 타임아웃에 던지는 문장.
    const msg = '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.'
    expect(isNetworkFailure(new Error(msg))).toBe(false)
  })
  it('null·undefined 는 네트워크 갈래가 아니다', () => {
    expect(isNetworkFailure(null)).toBe(false)
    expect(isNetworkFailure(undefined)).toBe(false)
  })
})

describe('networkFailText', () => {
  it('네트워크가 끊기면 영어 원문 대신 한국어 안내를 낸다', () => {
    expect(networkFailText(new TypeError('Failed to fetch'), '인증번호 발송 실패')).toBe(NETWORK_FAIL_TEXT)
  })
  it('서버가 준 사유는 그대로 지나간다 — 삼키지 않는다', () => {
    expect(networkFailText(new Error('x'), '이미 인증된 번호입니다.')).toBe('이미 인증된 번호입니다.')
  })
  // ★문장이 바뀌었다(2026-09-20)★ 종전 이 자리는 「백엔드 서버에 연결할 수 없습니다.
  //   네트워크 상태를 확인해주세요.」 를 못 박고 있었다. 그 말은 닿지 못한 이유를
  //   **고객 탓으로 단정**해, 서버가 내려간 날 고객이 자기 공유기만 붙잡게 했다.
  //   제품의 나머지 49곳은 2026-09-18 에 이미 고친 말을 쓰고 있었다 — 이제 한 벌이다.
  it('제품 전체가 쓰는 그 한 문장과 같다 — 두 벌로 갈리지 않는다', () => {
    expect(NETWORK_FAIL_TEXT).toBe(SHARED_NETWORK_FAIL_TEXT)
  })
  it('닿지 못한 이유를 고객 탓으로 단정하지 않는다', () => {
    expect(NETWORK_FAIL_TEXT).not.toContain('네트워크 상태를 확인해주세요')
    expect(NETWORK_FAIL_TEXT).toContain('서버가 잠시 내려가 있습니다')
  })
})
