import { describe, it, expect } from 'vitest'
import {
  goLiveOpensLicenseWindow,
  GO_LIVE_LICENSE_ACTION_LABEL,
} from './goLiveLicenseAction'

describe('goLiveOpensLicenseWindow', () => {
  it('라이선스가 없거나 만료돼 서버가 열 곳을 안 준 줄에서 창을 연다', () => {
    // 백엔드 `_license_requirement` 가 실제로 내는 두 모양.
    expect(goLiveOpensLicenseWindow({
      key: 'license', done: false, action: '',
    })).toBe(true)
    expect(goLiveOpensLicenseWindow({ key: 'license', done: false })).toBe(true)
  })

  it('갖춰진 줄에는 붙이지 않는다 — 권유가 된다', () => {
    expect(goLiveOpensLicenseWindow({ key: 'license', done: true, action: '' })).toBe(false)
  })

  it('서버가 열 곳을 줬으면 서버 쪽이 주인이다', () => {
    expect(goLiveOpensLicenseWindow({
      key: 'license', done: false, action: 'connect_broker',
    })).toBe(false)
  })

  it('라이선스가 아닌 준비물에는 아무 말도 하지 않는다', () => {
    for (const key of ['connection', 'practice', 'something_new', '', null, undefined]) {
      expect(goLiveOpensLicenseWindow({ key, done: false, action: '' })).toBe(false)
    }
    expect(goLiveOpensLicenseWindow(null)).toBe(false)
    expect(goLiveOpensLicenseWindow(undefined)).toBe(false)
  })

  it('버튼 글자는 권유가 아니라 갈 곳이다', () => {
    expect(GO_LIVE_LICENSE_ACTION_LABEL).toBe('내 라이선스 보기')
    for (const banned of ['결제하', '구매하', '지금', '추천', '수익']) {
      expect(GO_LIVE_LICENSE_ACTION_LABEL).not.toContain(banned)
    }
  })
})
