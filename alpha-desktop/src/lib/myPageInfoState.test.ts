import { describe, it, expect } from 'vitest'
import { myPageInfoView, savedEmailText, MYPAGE_UNKNOWN, MYPAGE_EMPTY } from './myPageInfoState'

describe('myPageInfoView', () => {
  it('읽었으면 서버가 준 값을 그대로 쓴다', () => {
    const v = myPageInfoView({ status: 'ok', username: 'finq01', fullName: '홍길동', email: 'a@b.com' })
    expect(v.usernameText).toBe('finq01')
    expect(v.fullNameText).toBe('홍길동')
    expect(v.emailValue).toBe('a@b.com')
    expect(v.emailEditable).toBe(true)
    expect(v.showRetry).toBe(false)
    expect(v.note).toBeNull()
  })

  it("읽었는데 값이 비어 있으면 '-' 다 — 그건 서버가 없다고 답한 것이라 사실이다", () => {
    const v = myPageInfoView({ status: 'ok', username: 'finq01', fullName: '', email: '' })
    expect(v.fullNameText).toBe(MYPAGE_EMPTY)
    expect(v.emailValue).toBe('')
    expect(v.emailEditable).toBe(true)
  })

  it("못 읽었으면 '-' 가 아니라 '—' 다 — 비어 있다고 말하지 않는다(§178)", () => {
    for (const status of ['loading', 'error', 'unauthed'] as const) {
      const v = myPageInfoView({ status, username: 'finq01', fullName: '홍길동', email: 'a@b.com' })
      expect(v.usernameText).toBe(MYPAGE_UNKNOWN)
      expect(v.fullNameText).toBe(MYPAGE_UNKNOWN)
      expect(v.note).toBeTruthy()
    }
  })

  it('못 읽은 동안에는 이메일 변경 칸을 잠근다 — 지금 걸린 주소를 못 보는 채로 바꾸게 두지 않는다', () => {
    for (const status of ['loading', 'error', 'unauthed'] as const) {
      const v = myPageInfoView({ status })
      expect(v.emailEditable).toBe(false)
      expect(v.emailValue).toBe('')
    }
  })

  it('[다시 시도] 는 실패했을 때만 붙는다 — 로딩 중이거나 이미 읽었으면 안 붙는다', () => {
    expect(myPageInfoView({ status: 'loading' }).showRetry).toBe(false)
    expect(myPageInfoView({ status: 'ok', username: 'a' }).showRetry).toBe(false)
    expect(myPageInfoView({ status: 'error' }).showRetry).toBe(true)
    expect(myPageInfoView({ status: 'unauthed' }).showRetry).toBe(true)
  })

  it('로그인 만료와 조회 실패는 고객이 할 일이 달라 다른 말을 한다', () => {
    const err = myPageInfoView({ status: 'error' }).note
    const un = myPageInfoView({ status: 'unauthed' }).note
    expect(err).not.toBe(un)
    expect(un).toContain('로그인')
    expect(err).toContain('비어 있다는 뜻이 아닙니다')
  })

  it('앞뒤 공백만 있는 값은 비어 있는 것으로 본다', () => {
    const v = myPageInfoView({ status: 'ok', username: '  ', fullName: ' 홍길동 ', email: ' a@b.com ' })
    expect(v.usernameText).toBe(MYPAGE_EMPTY)
    expect(v.fullNameText).toBe('홍길동')
    expect(v.emailValue).toBe('a@b.com')
  })
})

describe('savedEmailText', () => {
  it('서버가 정규화해 돌려준 주소를 화면의 값으로 쓴다 — 친 글자를 그대로 두지 않는다', () => {
    // 백엔드 `auth.py:400` 이 strip().lower() 로 저장하고 그 값을 응답에 싣는다.
    expect(savedEmailText('hong@naver.com', 'Hong@Naver.com')).toBe('hong@naver.com')
    expect(savedEmailText(' a@b.com ', 'A@B.com')).toBe('a@b.com')
  })

  it('응답에 주소가 없으면 입력값으로 떨어진다 — 종전 동작', () => {
    expect(savedEmailText(undefined, ' A@B.com ')).toBe('A@B.com')
    expect(savedEmailText(null, 'a@b.com')).toBe('a@b.com')
    expect(savedEmailText('', 'a@b.com')).toBe('a@b.com')
    expect(savedEmailText('   ', 'a@b.com')).toBe('a@b.com')
    expect(savedEmailText(123, 'a@b.com')).toBe('a@b.com')
  })
})
