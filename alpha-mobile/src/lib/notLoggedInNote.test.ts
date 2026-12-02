/**
 * 로그인 전 화면이 «고장» 처럼 보이지 않는가 (2026-09-16)
 *
 * ────────────────────────────────────────────────────────────────────────
 * 회장님이 v1.0.4 를 여시고 "열리긴 열려 근데 안에 내용들이 많이 깨져보여" 라고
 * 하셨다. 로그인 전 화면이었고, 홈·계좌·시세가 저마다 이렇게 적고 있었다:
 *
 *     자산을 불러오지 못했습니다
 *     Not authenticated
 *     요청: 인스턴스 목록 /api/instances
 *
 * 셋 다 사실이지만 **처음 앱을 연 고객에게는 고장으로 보인다.** 게다가
 * `Not authenticated` 는 우리가 지은 말도 아니다 — 인증 헤더가 없을 때 FastAPI 가
 * 자동으로 내는 영어 기본 문구다. 고객이 할 수 있는 일은 「로그인」 하나뿐인데
 * 화면은 그 말을 안 하고 API 경로를 보여 줬다.
 *
 * ★이 파일이 지키는 두 가지★
 *   ① 로그인 전에는 사유·라우트를 적지 않고 할 일 하나만 말한다.
 *   ② **그 밖의 갈래는 한 글자도 바뀌지 않는다.** 실패를 정직하게 적는 것이
 *      이 앱의 규칙이고(§178), 「보기 좋게」 하려다 진짜 고장까지 숨기면 안 된다.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_QUOTE_FAIL_HINT,
  NOT_LOGGED_IN_TEXT,
  isNotLoggedInMessage,
  quoteFailNote,
  type QuoteRoute,
} from './quoteFailNote'
import { instancesFailNote, INSTANCES_ROUTE } from './instancesFailNote'
import { homeAssetFailNote } from './homeAssetFailNote'

/** 서버가 `API Error: 401 — Not authenticated` 꼴로 돌려주는 것을 흉내낸다. */
const apiErr = (msg: string) => new Error(msg)

const ROUTE: QuoteRoute = { label: '잔고', path: '/api/account/holdings' }

// ═══════════════════════════════════════════════════════════════════════════
// ① 로그인 전 — 할 일 하나만 말한다
// ═══════════════════════════════════════════════════════════════════════════

describe('로그인 전', () => {
  it.each([
    'Not authenticated',
    'API Error: 401 — Not authenticated',
    'not authenticated',                      // 대소문자를 가리지 않는다
    'Could not validate credentials',
    'Missing Authorization header',
  ])('«%s» 는 「로그인하시면 볼 수 있습니다」 한 줄이 된다', (msg) => {
    expect(quoteFailNote(ROUTE, apiErr(msg))).toBe(NOT_LOGGED_IN_TEXT)
  })

  it('★API 경로를 보여 주지 않는다★ 고장이 아니라 문의할 것이 없다', () => {
    const out = quoteFailNote(ROUTE, apiErr('Not authenticated'))
    expect(out).not.toContain('/api/')
    expect(out).not.toContain('요청:')
  })

  it('★영어 원문을 남기지 않는다★ 우리가 지은 말이 아니다', () => {
    expect(quoteFailNote(ROUTE, apiErr('Not authenticated'))).not.toMatch(/authenticated/i)
  })

  it('라우트를 모르는 자리에서도 같은 한 줄이다', () => {
    expect(quoteFailNote(null, apiErr('Not authenticated'))).toBe(NOT_LOGGED_IN_TEXT)
  })

  it('회장님이 보신 홈 자산카드도 같이 고쳐진다', () => {
    const out = homeAssetFailNote(apiErr('Not authenticated'))
    expect(out).toBe(NOT_LOGGED_IN_TEXT)
    expect(out).not.toContain('/api/instances')
  })

  it('인스턴스 목록 빈상태도 같이 고쳐진다', () => {
    expect(instancesFailNote(apiErr('Not authenticated'))).toBe(NOT_LOGGED_IN_TEXT)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ② 그 밖의 갈래는 «한 글자도» 바뀌지 않는다
// ═══════════════════════════════════════════════════════════════════════════

describe('다른 실패는 종전 그대로', () => {
  it('세션 만료는 서버가 지은 한국어를 그대로 전한다', () => {
    // ★「로그인하시면」 으로 바꾸지 않는다★ 한 번 들어왔던 고객에게는 어색하고,
    //   서버가 더 정확한 말을 이미 지어 줬다.
    const msg = '세션이 만료되었습니다. 다시 로그인해주세요.'
    const out = quoteFailNote(ROUTE, apiErr(msg))
    expect(out).toContain(msg)
    expect(out).toContain('요청: 잔고 /api/account/holdings')
  })

  it('서버 오류(500)는 사유와 라우트를 그대로 적는다', () => {
    const out = quoteFailNote(ROUTE, apiErr('API Error: 500 — 내부 오류'))
    expect(out).toContain('내부 오류')
    expect(out).toContain('요청: 잔고 /api/account/holdings')
  })

  it('사유를 못 얻으면 기존 문구가 그대로 나온다', () => {
    expect(quoteFailNote(ROUTE, new Error(''))).toContain(DEFAULT_QUOTE_FAIL_HINT)
  })

  it('★「인증」 이 들어갔다고 아무거나 삼키지 않는다★', () => {
    // 관리자 라우트의 한국어 인증 문구는 고장 신고에 필요한 말이다 — 지우면 안 된다.
    const msg = '관리자 인증 필요 (admin JWT 또는 X-Admin-Server-Token)'
    expect(quoteFailNote(ROUTE, apiErr(msg))).toContain(msg)
  })

  it('★로그인과 무관한 영어 오류는 그대로 둔다★', () => {
    const out = quoteFailNote(ROUTE, apiErr('Timeout while reading upstream'))
    expect(out).toContain('요청: 잔고 /api/account/holdings')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 판정 함수 자체
// ═══════════════════════════════════════════════════════════════════════════

describe('isNotLoggedInMessage', () => {
  it.each([null, undefined, '', '세션이 만료되었습니다', '관리자 인증 필요', '500 내부 오류'])(
    '%s 는 «로그인 전» 이 아니다', (m) => {
      expect(isNotLoggedInMessage(m as string | null)).toBe(false)
    },
  )

  it('빈 문자열에 겁내지 않는다', () => {
    expect(isNotLoggedInMessage('')).toBe(false)
  })
})
