import { describe, it, expect } from 'vitest'
import {
  dailyConsentView,
  dailyConsentFailNote,
  DAILY_CONSENT_UNREAD_BLOCK_NOTE,
  DAILY_CONSENT_LOADING_BLOCK_NOTE,
  DAILY_CONSENT_EMPTY_NOTE,
  dailyConsentDeclineView,
  DAILY_CONSENT_DECLINE_LATER_NOTE,
  nextConsentOpen,
} from './dailyConsentGate'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

describe('dailyConsentView — 읽어야 동의한다', () => {
  it('문구를 받았으면 그대로 그리고 동의할 수 있다', () => {
    const v = dailyConsentView({ text: '본인은 본 매매가 …에 동의합니다.' })
    expect(v.body).toBe('본인은 본 매매가 …에 동의합니다.')
    expect(v.failNote).toBeNull()
    expect(v.canAccept).toBe(true)
    expect(v.blockReason).toBeNull()
    expect(v.canRetry).toBe(false)
  })

  it('아직 읽는 중이면 동의할 수 없고, «다시 읽기» 도 권하지 않는다', () => {
    const v = dailyConsentView({ text: null })
    expect(v.body).toBe('')
    expect(v.failNote).toBeNull()
    expect(v.canAccept).toBe(false)
    expect(v.blockReason).toBe(DAILY_CONSENT_LOADING_BLOCK_NOTE)
    expect(v.canRetry).toBe(false)
  })

  it('실패하면 사유를 문서 칸이 아니라 밖에 두고, 동의를 막고, 다시 읽게 한다', () => {
    const v = dailyConsentView({ text: null, loadError: '서버에 연결하지 못했습니다.' })
    expect(v.body).toBe('') // ★사유를 문서 칸에 넣지 않는다★
    expect(v.failNote).toBe('서버에 연결하지 못했습니다.')
    expect(v.canAccept).toBe(false)
    expect(v.blockReason).toBe(DAILY_CONSENT_UNREAD_BLOCK_NOTE)
    expect(v.canRetry).toBe(true)
  })

  it('200 인데 문구가 비어 있으면 «받았으니 됐다» 로 읽지 않는다(§178)', () => {
    const v = dailyConsentView({ text: '   ' })
    expect(v.body).toBe('')
    expect(v.failNote).toBe(DAILY_CONSENT_EMPTY_NOTE)
    expect(v.canAccept).toBe(false)
    expect(v.canRetry).toBe(true)
  })

  it('실패가 먼저다 — 예전 문구가 남아 있어도 그것으로 동의를 받지 않는다', () => {
    const v = dailyConsentView({ text: '예전에 받아 둔 문구', loadError: '불러오지 못했습니다.' })
    expect(v.canAccept).toBe(false)
    expect(v.body).toBe('')
  })
})

describe('dailyConsentFailNote — 날것을 고객에게 보이지 않는다', () => {
  it('망 실패는 한국어 한 벌로 옮긴다', () => {
    expect(dailyConsentFailNote(new TypeError('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
  })

  it('내부 경로·상태코드·JSON 껍데기는 걷어낸다', () => {
    expect(
      dailyConsentFailNote(
        new Error('/api/strategies/scheduled/consent-text → 500: {"detail":"동의 문구를 읽지 못했습니다"}'),
      ),
    ).toBe('동의 문구를 읽지 못했습니다')
  })

  it('사유가 없으면 상태코드만 남긴다 — 지어내지 않는다', () => {
    expect(dailyConsentFailNote(new Error('/api/strategies/scheduled/consent-text → 502: '))).toBe(
      '동의 문구를 불러오지 못했습니다. (502)',
    )
  })
})


describe('dailyConsentDeclineView — 매매 도중 거절이 로그아웃이 되지 않는다', () => {
  it('하루의 첫 화면이면 종전대로 로그인으로 돌린다', () => {
    const v = dailyConsentDeclineView('launch')
    expect(v.label).toBe('아니오')
    expect(v.toLogin).toBe(true)
    // 첫 화면에서는 창을 닫는 것이 곧 프로그램을 안 쓰는 것이라 따로 적을 사유가 없다.
    expect(v.note).toBeNull()
  })

  it('막힌 자리가 부른 창이면 창만 닫고 매매화면에 그대로 둔다', () => {
    const v = dailyConsentDeclineView('ask')
    expect(v.toLogin).toBe(false) // ★하던 일을 끊지 않는다★
    expect(v.label).not.toBe('아니오') // 같은 글자가 두 뜻을 갖지 않게 한다
    expect(v.label).toBe('나중에')
  })

  it('닫기만 할 때는 «동의 전에는 등록이 거절된다» 를 반드시 적는다(§178)', () => {
    const v = dailyConsentDeclineView('ask')
    expect(v.note).toBe(DAILY_CONSENT_DECLINE_LATER_NOTE)
    expect(v.note).toMatch(/거절/)
  })
})

describe('nextConsentOpen — 1분 타이머가 [나중에] 를 로그아웃 버튼으로 되돌리지 않는다', () => {
  it('닫혀 있으면 부른 쪽의 이유로 연다', () => {
    expect(nextConsentOpen(null, 'launch')).toBe('launch')
    expect(nextConsentOpen(null, 'ask')).toBe('ask')
  })

  it('★주기 확인은 이미 열린 창의 이유를 덮어쓰지 않는다★', () => {
    // 동의하기 전에는 첫 화면 판정이 계속 참이라 1분마다 다시 온다.
    expect(nextConsentOpen('ask', 'launch')).toBe('ask')
  })

  it('사람이 다시 부르면 가장 최근 뜻이 이긴다', () => {
    expect(nextConsentOpen('launch', 'ask')).toBe('ask')
    expect(nextConsentOpen('ask', 'ask')).toBe('ask')
  })
})
