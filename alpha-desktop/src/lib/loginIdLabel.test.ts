/**
 * 로그인 칸이 **이메일도 받는다고 고객에게 말하는가** — PC·폰·웹 세 화면 (조각 `ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ¹` ㈎).
 *
 * ★이 결함은 순수함수 시험으로는 절대 안 잡힌다★ 서버는 이미 이메일을 받는다
 * (`auth_service.resolve_login_user` — 앞 조각 `ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ`). 깨져 있던 것은 **말**
 * 이었다 — 세 화면이 「아이디」 한 낱말만 적어서, 제 이메일밖에 모르는 고객이
 * **넣어도 된다는 것을 알 길이 없었다.**
 *
 * ★그래서 소스를 직접 읽는다★ 화면이 다시 「아이디」로 되돌아가거나, 셋 중 하나만
 * 딴 말을 하게 되는 날 이 시험이 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  LOGIN_ID_BLANK_NOTE,
  LOGIN_ID_LABEL,
  LOGIN_ID_PLACEHOLDER,
  RESET_ID_BLANK_NOTE,
  RESET_ID_LABEL,
  RESET_ID_PLACEHOLDER,
  RESET_PHONE_REQUEST_SUBTITLE,
} from './loginIdInput'

const readPc = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
const readSibling = (app: string, rel: string) =>
  readFileSync(join(__dirname, '..', '..', '..', app, rel), 'utf-8')

const PC = readPc('components/login/Step1Login.tsx')
const PHONE = readSibling('alpha-mobile', 'app/login.tsx')
const WEB = readSibling('alpha-web-trading', 'src/components/LoginScreen.tsx')

describe('말 — 서버가 받는 두 가지를 그대로 적는다', () => {
  it('이름표가 이메일을 말한다', () => {
    expect(LOGIN_ID_LABEL).toContain('아이디')
    expect(LOGIN_ID_LABEL).toContain('이메일')
  })

  it('흐린 글씨도 이메일을 말한다 — 이름표를 못 보고 칸만 보는 고객이 있다', () => {
    expect(LOGIN_ID_PLACEHOLDER).toContain('이메일')
  })

  it('비워 두고 누른 회의 말도 이메일을 말한다', () => {
    expect(LOGIN_ID_BLANK_NOTE).toContain('이메일')
  })

  it('★없는 것을 말하지 않는다(§178)★ 「아이디 찾기」를 해 준다고 하지 않는다', () => {
    // 백엔드 아이디 찾기 라우트는 여전히 0곳이다(`findIdSource.test.ts` 가 못 박는다).
    for (const s of [LOGIN_ID_LABEL, LOGIN_ID_PLACEHOLDER, LOGIN_ID_BLANK_NOTE]) {
      expect(s).not.toContain('찾기')
      expect(s).not.toContain('찾아')
    }
  })
})

describe('배선 — 세 화면이 그 말을 실제로 그린다', () => {
  it('PC 앱은 손으로 적지 않고 한 벌을 쓴다', () => {
    expect(PC).toContain('{LOGIN_ID_LABEL}')
    expect(PC).toContain('placeholder={LOGIN_ID_PLACEHOLDER}')
    expect(PC).toContain('setError(LOGIN_ID_BLANK_NOTE)')
  })

  it('폰도 한 벌을 쓴다', () => {
    expect(PHONE).toContain('placeholder={LOGIN_ID_PLACEHOLDER}')
    expect(PHONE).toContain('LOGIN_ID_BLANK_NOTE')
  })

  it('웹 트레이딩도 한 벌을 쓴다', () => {
    expect(WEB).toContain('{LOGIN_ID_LABEL}')
    expect(WEB).toContain('placeholder={LOGIN_ID_PLACEHOLDER}')
    expect(WEB).toContain('setError(LOGIN_ID_BLANK_NOTE)')
  })

  it('★세 화면 중 하나도 「아이디」만 적은 칸을 남기지 않는다★', () => {
    // 종전 결함 그대로의 글자들 — 되돌아오면 여기서 깨진다.
    expect(PC).not.toContain('placeholder="아이디 입력"')
    expect(PHONE).not.toContain('placeholder="아이디"')
    expect(WEB).not.toContain('placeholder="아이디를 입력하세요"')
  })
})

describe('세 앱이 같은 말을 한다 — 같은 고객이 번갈아 쓴다', () => {
  it('폰·웹의 한 벌도 이메일을 말한다', () => {
    const phoneLib = readSibling('alpha-mobile', 'src/lib/loginIdInput.ts')
    const webLib = readSibling('alpha-web-trading', 'src/lib/loginIdInput.ts')
    for (const lib of [phoneLib, webLib]) {
      expect(lib).toContain('아이디 또는 이메일')
    }
  })

  it('이름표는 PC 와 웹이 글자까지 같다', () => {
    const webLib = readSibling('alpha-web-trading', 'src/lib/loginIdInput.ts')
    expect(webLib).toContain(`LOGIN_ID_LABEL = "${LOGIN_ID_LABEL}"`)
  })
})

describe('고객이 잃는 것이 0건이다', () => {
  it('★뒤집혔다 — 비밀번호 재설정 화면도 이제 이메일을 말한다★', () => {
    // 종전 이 시험은 「재설정 화면은 여전히 「아이디」다」를 못 박았고, 그 까닭은
    // 「`reset-by-phone` 은 `username` 한 칸만 본다」였다. 그 까닭이 사라졌다 —
    // `ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ`(`da233ea78`)이 `password_reset.py:435`·`:496` 을 로그인과
    // **똑같은** `resolve_login_user` 로 바꿨다. 지우지 않고 뒤집는다 — 되돌아가는
    // 날 그것을 볼 수 있어야 한다.
    const reset = readPc('components/login/PasswordResetModal.tsx')
    expect(reset).not.toContain('placeholder="아이디 입력"')
    expect(reset).toContain('placeholder={RESET_ID_PLACEHOLDER}')
    expect(reset).toContain('{RESET_ID_LABEL}')
    expect(reset).toContain('RESET_ID_BLANK_NOTE')
    expect(reset).toContain('RESET_PHONE_REQUEST_SUBTITLE')
  })

  it('재설정 말 넷이 이메일을 말하고, PC·폰이 글자까지 같다', () => {
    expect(RESET_ID_LABEL).toBe(LOGIN_ID_LABEL)
    expect(RESET_ID_PLACEHOLDER).toBe(LOGIN_ID_PLACEHOLDER)
    for (const s of [RESET_ID_LABEL, RESET_ID_PLACEHOLDER, RESET_ID_BLANK_NOTE, RESET_PHONE_REQUEST_SUBTITLE]) {
      expect(s).toContain('이메일')
      // ★없는 것을 말하지 않는다(§178)★ 아이디 찾기 라우트는 여전히 0곳이다.
      expect(s).not.toContain('찾기')
      expect(s).not.toContain('찾아')
    }
    const phoneLib = readSibling('alpha-mobile', 'src/lib/passwordResetForm.ts')
    expect(phoneLib).toContain(`RESET_ID_LABEL = '${RESET_ID_LABEL}'`)
    expect(phoneLib).toContain(`RESET_ID_PLACEHOLDER = '${RESET_ID_PLACEHOLDER}'`)
    expect(phoneLib).toContain(`RESET_USERNAME_FAULT = '${RESET_ID_BLANK_NOTE}'`)
  })

  it('★이메일 갈래는 안 건드렸다(§178)★ `{email}` 칸은 이메일만 받는다', () => {
    // `reset-request`/`reset-confirm` 은 여전히 `email` 한 칸이다 — 그 칸이
    // 아이디도 받는다고 적으면 되지도 않는 것을 해 준다고 말하는 셈이다.
    const reset = readPc('components/login/PasswordResetModal.tsx')
    expect(reset).toContain('placeholder="가입한 이메일 입력"')
  })

  it('PC 로그인이 보내는 값은 종전 그대로다 — 공백만 뗀다', () => {
    expect(PC).toContain('loginIdToSend(username)')
  })
})
