// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 고객이 **제품에 처음 닿는 PC 화면 셋**(로그인·무료체험 가입·비밀번호 재설정)이
 * 「누르기 전에」 서버 상태를 묻고 그 답을 그리는지 소스로 못박는다
 * (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑶ · ⑷).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 나 있었다★ `checkBackendReady` 를 부르는
 * 자리는 PC 전체에 `Step1Login.tsx` **하나**였다. 폰은 같은 구멍을 2026-09-24 에
 * 메웠는데(`45bbadf2f` · `app/signup.tsx`) PC 가입 창(`TrialSignupModal.tsx`)은 안 셌다.
 * 그동안 운영 DB 는 2026-09-22 16:00 부터 죽어 있었고(Neon 쿼터 초과), 가입 창은
 * 이름·휴대폰을 적고 [인증번호 받기] 를 누른 **뒤에야** 실패를 말했다.
 * ★셋째 화면도 같은 구멍이었다(조각 ⑷)★ **로그인이 안 되는 고객이 다음으로 여는 창**
 * (`PasswordResetModal.tsx`)도 서버 상태를 한 번도 묻지 않았다. 이 창은 `fixed inset-0`
 * 오버레이라 로그인 화면의 빨간 줄까지 덮어 가린다 — 재설정도 같은 DB 를 타는데
 * 고객이 읽은 것은 누른 뒤의 「요청에 실패했습니다. (HTTP 500)」 한 줄이었다.
 *
 * ★왜 소스 대조인가★ 두 화면은 vitest 렌더 대상이 아니다. 판정·문구는
 * `backendReadyNote.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는 것은
 * **화면이 그 한 벌을 실제로 쓰는가** 하나뿐이고, 그것이 갈라진 자리였다.
 * (폰 짝: `alpha-mobile/src/lib/entryNetworkFailSource.test.ts` 의 같은 describe.)
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, it, expect } from 'vitest'

import { BACKEND_DB_DOWN_NOTE } from './backendReadyNote'

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(file: string): string {
  return readFileSync(join(__dirname, '..', 'components', 'login', file), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

const SCREENS: Array<[string, string]> = [
  ['로그인 화면', 'Step1Login.tsx'],
  ['무료체험 가입 창', 'TrialSignupModal.tsx'],
  ['비밀번호 재설정 창', 'PasswordResetModal.tsx'],
]

describe('제품에 처음 닿는 PC 화면이 «누르기 전에» 서버 상태를 묻는가 (소스 대조)', () => {
  it('세 화면 다 `checkBackendReady` 로 묻고 `backendReadyNote` 로 그린다', () => {
    for (const [name, file] of SCREENS) {
      const code = codeOf(file)
      expect(code, `${name} — 묻는 자리`).toContain('checkBackendReady(')
      expect(code, `${name} — 그리는 자리`).toContain('backendReadyNote(')
    }
  })

  it('★문구를 손수 베끼지 않는다 — 본문은 `backendReadyNote` 한 벌이다★', () => {
    for (const [name, file] of SCREENS) {
      // 상수를 화면에 되돌려 베끼면 이 줄이 실패한다.
      expect(codeOf(file), `${name}`).not.toContain(BACKEND_DB_DOWN_NOTE)
    }
  })

  it('가입 창은 「가입할 수 없습니다」로 말한다 — 로그인 문구를 갖다 쓰지 않는다', () => {
    // 폰 가입 화면(`alpha-mobile/app/signup.tsx`)이 이미 쓰는 그 말이다. 「로그인할 수
    // 없습니다」를 가입 창에 붙이면 고객은 가입이 되는 줄로 읽는다.
    const signup = codeOf('TrialSignupModal.tsx')
    expect(signup).toContain('지금은 가입할 수 없습니다')
    expect(signup).not.toContain('지금은 로그인할 수 없습니다')
  })

  it('재설정 창은 「비밀번호를 재설정할 수 없습니다」로 말한다 — 남의 문구를 갖다 쓰지 않는다', () => {
    // 이 창에서 「로그인할 수 없습니다」·「가입할 수 없습니다」를 말하면 고객은 재설정은
    // 되는 줄로 읽는다 — 실패는 누른 뒤에야 만난다.
    const reset = codeOf('PasswordResetModal.tsx')
    expect(reset).toContain('지금은 비밀번호를 재설정할 수 없습니다')
    expect(reset).not.toContain('지금은 로그인할 수 없습니다')
    expect(reset).not.toContain('지금은 가입할 수 없습니다')
  })

  it('★창을 막지 않는다★ — 판정으로 [가입하기]·[인증번호 받기]·[재설정] 을 잠그지 않는다', () => {
    // 판정이 낡았을 수 있고, 막으면 살아난 서버에 들어갈 수 있는 고객까지 막는다(§178).
    for (const [name, file] of [
      ['무료체험 가입 창', 'TrialSignupModal.tsx'],
      ['비밀번호 재설정 창', 'PasswordResetModal.tsx'],
    ] as Array<[string, string]>) {
      expect(codeOf(file), name).not.toMatch(/disabled=\{[^}]*readyVerdict/)
    }
  })
})
