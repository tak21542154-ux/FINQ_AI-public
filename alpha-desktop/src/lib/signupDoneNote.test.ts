import { describe, it, expect } from 'vitest'
import { signupDoneNote } from './signupDoneNote'
import { SUPPORT_BOARD_NAME } from './supportBoardView'

describe('signupDoneNote — 2단계에 도착한 PC 고객에게 «다음»을 말한다', () => {
  it('가입도 아니고 쪽지도 없으면 아무 말도 안 한다 (그 고객 화면은 그대로다)', () => {
    expect(signupDoneNote({ justSignedUp: false, boardPending: false })).toBeNull()
  })

  // ★조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ★ 쪽지를 들고 2단계로 오는 길은 가입만이 아니다 —
  //   이미 계정이 있는 고객이 로그인만 해도 연동 계좌가 0건이면 2단계다.
  //   종전에는 여기서 null 이라, 그 고객은 1단계의 게시판 안내를 두고 온 뒤로
  //   「내가 뭘 부르고 있었지」를 다시 볼 곳이 없었다.
  describe('로그인만 한 고객이 「고객 게시판」 쪽지를 들고 왔을 때', () => {
    const note = signupDoneNote({ justSignedUp: false, boardPending: true })!

    it('빈손으로 돌려보내지 않는다', () => {
      expect(note).not.toBeNull()
    })

    it('왜 게시판 대신 이 화면이 떴는지를 말한다', () => {
      expect(note).toContain(SUPPORT_BOARD_NAME)
      expect(note).toContain('연결된 증권사·거래소가 아직 없어')
    })

    it('게시판이 «언제» 열리는지 말한다 — 그 화면에 실제로 있는 버튼 이름으로', () => {
      expect(note).toContain('나중에 연동하기 (모의투자 모드)')
      expect(note).toContain('그때 열립니다')
    })

    it('§178 — 가입하지 않은 고객에게 가입했다고 말하지 않는다', () => {
      expect(note).not.toContain('가입이 완료')
    })

    it('§178 — 「바로 매매 화면」이라고 말하지 않는다 (국내주식은 계좌 설정이 더 있다)', () => {
      expect(note).not.toContain('바로 매매')
    })
  })

  it('두 경우가 같은 한 자리를 쓰므로 줄이 겹치지 않는다 — 가입 고객에게는 가입 문장 하나뿐', () => {
    const note = signupDoneNote({ justSignedUp: true, boardPending: true })!
    expect(note).toContain('가입이 완료되었습니다')
    expect(note).not.toContain('이 화면이 먼저 떴습니다')
  })

  it('가입 직후에는 가입이 끝났다는 사실과 다음 할 일을 적는다', () => {
    const note = signupDoneNote({ justSignedUp: true, boardPending: false })
    expect(note).toContain('가입이 완료되었습니다')
    expect(note).toContain('연결')
  })

  it('§178 — 쪽지를 안 들고 있으면 게시판을 열어 주겠다고 말하지 않는다', () => {
    const note = signupDoneNote({ justSignedUp: true, boardPending: false })
    expect(note).not.toContain('게시판')
  })

  it('쪽지를 들고 있으면 게시판이 «언제» 열리는지 말한다', () => {
    const note = signupDoneNote({ justSignedUp: true, boardPending: true })
    expect(note).toContain(SUPPORT_BOARD_NAME)
    expect(note).toContain('함께 열립니다')
  })

  it('국내주식은 연결 뒤 계좌 설정이 한 단계 더 있다 — 「바로 매매 화면」이라고 말하지 않는다', () => {
    for (const boardPending of [false, true]) {
      const note = signupDoneNote({ justSignedUp: true, boardPending })!
      expect(note).not.toContain('바로 매매')
    }
  })

  it('안내에 적는 버튼 이름은 그 화면에 실제로 있는 이름 그대로다', () => {
    for (const boardPending of [false, true]) {
      const note = signupDoneNote({ justSignedUp: true, boardPending })!
      expect(note).toContain('나중에 연동하기 (모의투자 모드)')
    }
  })
})
