import { describe, it, expect } from 'vitest'
import { copyFailReason } from './copyFailText'

describe('copyFailReason — 복사 실패가 영어를 그대로 싣지 않는다 (조각 ㉠²)', () => {
  it('Chromium 이 실제로 던지는 「Document is not focused.」는 한국어가 된다', () => {
    const e = Object.assign(new Error('Document is not focused.'), { name: 'NotAllowedError' })
    expect(copyFailReason(e)).toBe('브라우저가 클립보드 사용을 허락하지 않았습니다')
  })

  it('「Write permission denied.」도 같은 이름이라 같은 문장이다', () => {
    const e = Object.assign(new Error('Write permission denied.'), { name: 'NotAllowedError' })
    expect(copyFailReason(e)).not.toMatch(/permission/i)
  })

  it('SecurityError 는 따로 적는다', () => {
    const e = Object.assign(new Error('The operation is insecure.'), { name: 'SecurityError' })
    expect(copyFailReason(e)).toBe('보안 정책 때문에 클립보드를 쓰지 못했습니다')
  })

  it('★지어내지 않는다★ 모르는 실패는 받은 말을 그대로 싣는다', () => {
    expect(copyFailReason(new TypeError("Cannot read properties of undefined (reading 'writeText')")))
      .toBe("Cannot read properties of undefined (reading 'writeText')")
  })

  it('사유가 없으면 모른다고 적는다 — 빈 문장을 남기지 않는다', () => {
    expect(copyFailReason(new Error(''))).toBe('앱이 사유를 알려주지 않았습니다')
    expect(copyFailReason(null)).toBe('앱이 사유를 알려주지 않았습니다')
    expect(copyFailReason(undefined)).toBe('앱이 사유를 알려주지 않았습니다')
    expect(copyFailReason({})).toBe('앱이 사유를 알려주지 않았습니다')
  })

  it('문자열로 던진 실패도 그대로 싣는다', () => {
    expect(copyFailReason('clipboard busy')).toBe('clipboard busy')
  })
})
