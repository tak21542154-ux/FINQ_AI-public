/**
 * findIdGuide — 「비밀번호 찾기」 창 안에서 읽는 ⑵ 줄이 **그 창이 실제로 요구하는 것**을
 * 말하는가 (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᶠⁱᵈ`)
 *
 * ★지어낸 문제가 아니다★ 종전 문장은 「위 칸에 **아이디 입력만** 해 주시면 됩니다」였다.
 * 그런데 `PasswordResetModal` 은 ⑴ 휴대폰 갈래에서 **아이디 + 가입 시 휴대폰 번호**를
 * 둘 다 요구하고(`phoneRequest` 의 두 막음), ⑵ 이 안내를 **이메일 탭에서도 그린다**
 * (`method === 'phone' ? phoneStage === 'request' : emailStage === 'request'`) — 그
 * 화면에는 아이디 칸이 **0곳**이다. 아이디를 잊어 로그인을 못 하는 고객이 읽는 줄이다.
 *
 * 시험이 모달 소스를 직접 읽는다 — 문장과 화면이 갈리는 날 함께 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { findIdGuide, RESET_PHONE_TAB_NAME, FIND_ID_RESET_SCREEN_NAME } from './findIdGuide'
import { LOGIN_ID_LABEL } from './loginIdInput'

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
const MODAL = 'components/login/PasswordResetModal.tsx'

/** 창 안에서 읽는 ⑵ 줄(「비밀번호만 잊으셨다면」). */
const resetLine = () =>
  findIdGuide('passwordReset').lines.find((l) => l.includes(FIND_ID_RESET_SCREEN_NAME))!

describe('findIdGuide — 「비밀번호 찾기」 창 안에서', () => {
  it('없는 일을 시키지 않는다 — 「아이디 입력만」 이라고 말하지 않는다', () => {
    expect(resetLine()).not.toContain('아이디 입력만')
  })

  it('그 창이 실제로 요구하는 두 칸을 다 적는다', () => {
    const line = resetLine()
    expect(line).toContain('아이디')
    expect(line).toContain('휴대폰 번호')
  })

  it('어느 탭인지 짚는다 — 이 안내는 이메일 탭에서도 그려진다', () => {
    expect(resetLine()).toContain(`「${RESET_PHONE_TAB_NAME}」 탭`)
  })

  it('로그인 화면 갈래는 그 자리에서 창이 아직 안 열렸다고만 말한다', () => {
    const line = findIdGuide('login').lines.find((l) => l.includes(FIND_ID_RESET_SCREEN_NAME))!
    expect(line).not.toContain(RESET_PHONE_TAB_NAME)
  })

  // ★앞 시험을 지우지 않고 뒤집었다(2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★
  // 이 줄은 「(아이디 입력이 필요합니다)」였다. 그런데 `da233ea78` 이후 그 창의 첫 칸은
  // **이메일도 받고**(`c64b6b93e` 가 이름표를 「아이디 또는 이메일」로 바꿨다), 아이디를
  // 잊은 고객은 그 괄호를 읽고 «나는 못 쓰는 길» 로 접었다. 되돌아가는 날 여기서 걸린다.
  it('그 창이 이제 이메일도 받는다는 것을 두 자리 모두 말한다', () => {
    const login = findIdGuide('login').lines.find((l) => l.includes(FIND_ID_RESET_SCREEN_NAME))!
    expect(login).toContain('「아이디 또는 이메일」 입력이 필요합니다')
    expect(login).not.toContain('(아이디 입력이 필요합니다)')
    expect(resetLine()).toContain('이메일')
  })

  // ★아이디를 잊은 고객에게 가장 값이 큰 길 — 소셜 다음 자리에 둔다★
  it('«이메일로 그냥 들어오실 수 있습니다» 를 두 자리 모두 ⑵ 로 말한다', () => {
    for (const place of ['login', 'passwordReset'] as const) {
      const g = findIdGuide(place)
      expect(g.lines[1]).toContain('이메일')
      expect(g.lines[1]).toContain('아이디를 몰라도')
      // ★단정하지 않는다(§178)★ 무료체험은 이메일이 **선택 항목**이라 «적으셨다면» 이다.
      expect(g.lines[1]).toContain('적으셨다면')
      // 로그인 칸에 실제로 그려진 이름표로 가리킨다(날글자 0건).
      expect(g.lines[1]).toContain(`「${LOGIN_ID_LABEL}」`)
    }
  })
})

describe('탭 이름은 한 벌이다 — 세 자리가 갈리면 없는 손잡이를 찾게 된다', () => {
  it('모달이 탭 글자·이메일 안내를 상수로 그린다(날글자 0건)', () => {
    const src = read(MODAL)
    expect(src).toContain('RESET_PHONE_TAB_NAME')
    // 상수를 쓰지 않고 손으로 적은 자리가 남아 있으면 안 된다.
    expect(src).not.toContain('📱 휴대폰 본인확인')
    expect(src).not.toContain('>휴대폰 본인확인<')
  })

  it('그 이름이 실제로 창의 휴대폰 갈래를 가리킨다', () => {
    expect(RESET_PHONE_TAB_NAME).toBe('휴대폰 본인확인')
    // 그 탭이 요구하는 두 칸이 모달에 실재한다.
    const src = read(MODAL)
    // ★그 칸의 「비워 두고 누른 회」 말은 이제 상수 한 벌이다(`ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ¹` ㈎) —
    //   이메일도 받으므로 「아이디를 입력해주세요.」가 더는 사실이 아니다.
    expect(src).toContain('RESET_ID_BLANK_NOTE')
    expect(src).toContain('가입 시 입력한 휴대폰 번호를 정확히 입력해주세요.')
  })

  it('폰과 같은 글자다 — 두 기기가 같은 탭을 다르게 부르지 않는다', () => {
    const phone = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-mobile', 'src', 'lib', 'passwordResetForm.ts'),
      'utf-8',
    )
    expect(phone).toContain(`export const RESET_PHONE_TAB_NAME = '${RESET_PHONE_TAB_NAME}';`)
  })
})
