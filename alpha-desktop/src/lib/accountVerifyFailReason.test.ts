// 온보딩 3단계 「계좌 비밀번호」 — 브리지가 `ok:false` 로 답한 회의 한 줄.
//
// 여기서 못으로 박는 것 ::
//   · `not connected` 는 ★「계좌 검증 실패」 라고 말하지 않는다★ — 확인 못 한 것은
//     증권사 로그인이지 계좌가 아니다(§178).
//   · 그 문장은 `balanceSummaryState` 의 **한 벌 그대로**다 — 베낀 사본이 0개다.
//   · 뜻을 모르는 원문은 **그대로** 싣는다(번역을 지어내지 않는다).
//   · 사정을 못 건진 회는 ★종전 문장 0글자 바뀜★.
import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_VERIFY_FAIL_FALLBACK,
  ACCOUNT_VERIFY_FAIL_HEAD,
  accountVerifyFailText,
  bridgeBalanceNotConnected,
} from './accountVerifyFailReason'
import { balanceUnloadedNote } from './balanceSummaryState'

describe('bridgeBalanceNotConnected — 판정은 `useBridgePortfolio` 와 같은 잣대다', () => {
  it('브리지 원문 `not connected` 를 가린다', () => {
    expect(bridgeBalanceNotConnected({ ok: false, error: 'not connected' })).toBe(true)
  })

  it('원문에 섞여 있어도 가린다 — `includes` 다', () => {
    expect(bridgeBalanceNotConnected({ ok: false, error: 'kiwoom: not connected (login?)' })).toBe(true)
  })

  it('다른 사유·빈 값·없는 칸·문자열 아님은 전부 false', () => {
    expect(bridgeBalanceNotConnected({ ok: false, error: 'TR failed' })).toBe(false)
    expect(bridgeBalanceNotConnected({ ok: false, error: '' })).toBe(false)
    expect(bridgeBalanceNotConnected({ ok: false })).toBe(false)
    expect(bridgeBalanceNotConnected({ ok: false, error: 500 })).toBe(false)
    expect(bridgeBalanceNotConnected(null)).toBe(false)
    expect(bridgeBalanceNotConnected(undefined)).toBe(false)
  })
})

describe('accountVerifyFailText — 사유를 버리지 않는다', () => {
  it('`not connected` 는 `balanceSummaryState` 의 한 벌 문장 그대로다', () => {
    expect(accountVerifyFailText({ ok: false, error: 'not connected' }))
      .toBe(balanceUnloadedNote('not_connected'))
  })

  it('그 회에는 ★「계좌 검증 실패」 라고 말하지 않는다★ — 계좌 잘못이라는 근거가 0건이다', () => {
    const t = accountVerifyFailText({ ok: false, error: 'not connected' })
    expect(t).not.toContain(ACCOUNT_VERIFY_FAIL_HEAD)
    expect(t).not.toContain('OCX')
  })

  it('그 회에는 ★무엇을 하면 되는지★ 가 적힌다 — 종전 문장에는 0글자였다', () => {
    expect(accountVerifyFailText({ ok: false, error: 'not connected' })).toContain('로그인')
  })

  it('뜻을 모르는 원문은 그대로 싣는다 — 번역을 지어내지 않는다', () => {
    expect(accountVerifyFailText({ ok: false, error: 'TR 조회 실패' }))
      .toBe(`${ACCOUNT_VERIFY_FAIL_HEAD} — TR 조회 실패`)
  })

  it('원문 앞뒤 공백은 턴다 — 「실패 —  」 처럼 끝나지 않게', () => {
    expect(accountVerifyFailText({ ok: false, error: '  TR 조회 실패  ' }))
      .toBe(`${ACCOUNT_VERIFY_FAIL_HEAD} — TR 조회 실패`)
    expect(accountVerifyFailText({ ok: false, error: '   ' })).toBe(ACCOUNT_VERIFY_FAIL_FALLBACK)
  })

  it('★사정을 못 건진 회는 종전 문장 0글자 바뀜★', () => {
    expect(ACCOUNT_VERIFY_FAIL_FALLBACK).toBe('계좌 검증 실패 — 키움 OCX 상태 확인 필요')
    expect(accountVerifyFailText({ ok: false })).toBe(ACCOUNT_VERIFY_FAIL_FALLBACK)
    expect(accountVerifyFailText({ ok: false, error: undefined })).toBe(ACCOUNT_VERIFY_FAIL_FALLBACK)
    expect(accountVerifyFailText(null)).toBe(ACCOUNT_VERIFY_FAIL_FALLBACK)
    expect(accountVerifyFailText(undefined)).toBe(ACCOUNT_VERIFY_FAIL_FALLBACK)
  })

  it('어느 갈래에서도 빈 문자열을 내지 않는다 — 붉은 줄이 글자 0개로 서면 안 된다', () => {
    for (const bal of [null, undefined, { ok: false }, { ok: false, error: '' },
                       { ok: false, error: 'not connected' }, { ok: false, error: 'x' }]) {
      expect(accountVerifyFailText(bal).length).toBeGreaterThan(0)
    }
  })
})

describe('사본이 생기지 않게 못박는다', () => {
  it('이 모듈은 `not connected` 문장을 ★제 리터럴로 들고 있지 않다★', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync('src/lib/accountVerifyFailReason.ts', 'utf-8')
    // 문장의 알맹이가 이 파일에 적혀 있으면 한쪽만 고쳐진 채 갈라진다.
    expect(src).not.toContain('브리지 창에서 로그인')
    expect(src).toContain('balanceUnloadedNote')
  })
})
