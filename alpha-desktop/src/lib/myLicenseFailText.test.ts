// 「🔑 내 라이선스」 실패 문구 규칙 (조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)
//
// 못 박는 것 둘 — ⑴ 사유를 모르는 회에는 **종전 문장 그대로**(글자 하나 안 바뀐다)
// ⑵ 서버가 답한 회에는 **그 말**을 싣는다(「잠시 후 다시 열어 주세요」로 덮지 않는다).
import { describe, it, expect } from 'vitest'
import {
  myLicenseFailText,
  MY_LICENSE_FAIL_NO_REASON,
  MY_LICENSE_FAIL_HEAD,
} from './myLicenseFailText'

describe('myLicenseFailText', () => {
  it('종전 문구는 글자 하나 달라지지 않는다', () => {
    expect(MY_LICENSE_FAIL_NO_REASON).toBe('라이선스 정보를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.')
  })

  it('던져진 것이 없으면(토큰 없음·빈 본문) 종전 문구', () => {
    expect(myLicenseFailText()).toBe(MY_LICENSE_FAIL_NO_REASON)
    expect(myLicenseFailText(null)).toBe(MY_LICENSE_FAIL_NO_REASON)
  })

  it('서버에 닿지도 못한 회는 종전 문구 — 여기서는 그 말이 참이다', () => {
    expect(myLicenseFailText(new TypeError('Failed to fetch'))).toBe(MY_LICENSE_FAIL_NO_REASON)
  })

  it('★세션이 끝난 회에는 서버가 준 한국어를 싣는다 — 창만 여닫으라고 하지 않는다★', () => {
    const e = new Error('/api/account/license → 401: {"detail":"세션이 만료되었습니다. 다시 로그인해주세요."}')
    const out = myLicenseFailText(e)
    expect(out).toBe(`${MY_LICENSE_FAIL_HEAD}: 세션이 만료되었습니다. 다시 로그인해주세요.`)
    expect(out).not.toContain('잠시 후 다시 열어 주세요')
  })

  it('토큰 없이 부른 403 은 한국어 안내로 바뀐다 — 영어를 그대로 싣지 않는다', () => {
    const e = new Error('/api/account/license → 403: {"detail":"Not authenticated"}')
    const out = myLicenseFailText(e)
    expect(out.startsWith(`${MY_LICENSE_FAIL_HEAD}: `)).toBe(true)
    expect(out).not.toContain('Not authenticated')
  })

  it('사유 없는 5xx 는 상태코드를 남긴다 — 문의할 때 그 숫자가 단서다', () => {
    const e = new Error('/api/account/license → 500: ')
    expect(myLicenseFailText(e)).toBe(`${MY_LICENSE_FAIL_HEAD}: 알 수 없는 오류 (500)`)
  })

  it('내부 API 경로·JSON 껍데기는 화면에 싣지 않는다', () => {
    const e = new Error('/api/account/license → 500: {"detail":"라이선스 조회 실패"}')
    const out = myLicenseFailText(e)
    expect(out).not.toContain('/api/account/license')
    expect(out).not.toContain('{')
  })
})
