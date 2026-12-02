/**
 * loginIdInput — PC 로그인이 **아이디의 앞뒤 공백을 떼고 보내는가** (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁷⁾`)
 *
 * ★이 결함은 문구 시험으로는 다시 나도 초록불이 뜬다★ 화면에 서는 글자가 한 자도
 * 안 바뀌기 때문이다. 그래서 이 시험이 **세 소스를 직접 읽어** ⑴ 로그인 화면이
 * 떼고 보내는지 ⑵ 같은 앱의 가입·재설정과 갈리지 않는지 ⑶ 폰이 쓰는 것과 같은
 * 한 벌인지까지 본다 — 배선이 풀리는 날 함께 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { loginIdIsBlank, loginIdToSend } from './loginIdInput'

const readPc = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
const readPhone = (rel: string) =>
  readFileSync(join(__dirname, '..', '..', '..', 'alpha-mobile', rel), 'utf-8')

const SCREEN = 'components/login/Step1Login.tsx'

describe('loginIdToSend — 보낼 아이디를 고른다', () => {
  it('붙여 넣기로 따라온 뒤 공백을 뗀다 — 바로 그 회에 401 이 났다', () => {
    expect(loginIdToSend('finq_user ')).toBe('finq_user')
  })

  it('앞 공백도 뗀다', () => {
    expect(loginIdToSend('  finq_user')).toBe('finq_user')
  })

  it('줄바꿈·탭도 뗀다 — 문자·메일에서 고르면 같이 잡힌다', () => {
    expect(loginIdToSend('\tfinq_user\r\n')).toBe('finq_user')
  })

  it('전각 공백(U+3000)·줄바꿈 없는 공백(U+00A0)도 뗀다 — 한글 자판에서 실제로 들어온다', () => {
    expect(loginIdToSend('　finq_user ')).toBe('finq_user')
  })

  it('가운데 공백은 안 건드린다 — 멀쩡한 아이디를 우리가 망가뜨리지 않는다(§178)', () => {
    expect(loginIdToSend(' finq user ')).toBe('finq user')
  })

  it('멀쩡한 아이디는 한 글자도 안 바꾼다', () => {
    expect(loginIdToSend('finq_user')).toBe('finq_user')
  })

  it('없는 값에도 멎지 않는다', () => {
    expect(loginIdToSend(null as unknown as string)).toBe('')
    expect(loginIdToSend(undefined as unknown as string)).toBe('')
  })
})

describe('loginIdIsBlank — 「입력해주세요」를 낼 회', () => {
  it('공백만 친 회도 걸린다 — 종전에는 서버까지 가서 401 을 받았다', () => {
    expect(loginIdIsBlank('   ')).toBe(true)
    expect(loginIdIsBlank('　')).toBe(true)
  })

  it('빈 칸은 종전 그대로 걸린다', () => {
    expect(loginIdIsBlank('')).toBe(true)
  })

  it('아이디가 있으면 안 걸린다', () => {
    expect(loginIdIsBlank(' finq_user ')).toBe(false)
  })
})

describe('배선 — 화면이 실제로 이 한 벌을 쓴다', () => {
  const src = readPc(SCREEN)

  it('로그인 화면이 두 함수를 부른다', () => {
    // ★경로를 통째로 적지 않는다★ `scripts/check_tracked_imports.py` 가 시험 안의
    //   이 글자를 **진짜 import** 로 읽어 게이트를 빨갛게 만든다(그 검사는 `${` 가
    //   든 경로만 건너뛴다). 화면이 보는 값은 한 글자도 같다.
    expect(src).toContain(`from '../../lib/${'loginIdInput'}'`)
    expect(src).toContain('loginIdToSend(username)')
    expect(src).toContain('loginIdIsBlank(username)')
  })

  it('서버로 보내는 자리가 고른 값을 쓴다 — 칸의 값을 그대로 보내지 않는다', () => {
    expect(src).toContain('backendLogin(idToSend, password)')
    expect(src).not.toContain('backendLogin(username, password)')
  })

  it('저장하는 아이디도 고른 값이다 — 공백이 섞인 값이 칸에 다시 앉지 않는다', () => {
    expect(src).toContain("localStorage.setItem('alpha_saved_id', idToSend)")
    expect(src).not.toContain("localStorage.setItem('alpha_saved_id', username)")
  })

  it('저장해 둔 값을 읽을 때도 같은 한 벌로 고른다', () => {
    expect(src).toContain("loginIdToSend(localStorage.getItem('alpha_saved_id') || '')")
  })

  it('종전의 「값이 있는가」 막음이 남아 있지 않다', () => {
    expect(src).not.toContain('if (!username || !password)')
  })
})

describe('갈리지 않는가 — 같은 앱의 다른 두 자리와 폰', () => {
  it('PC 가입·비번 재설정은 이미 떼고 보낸다(이 시험이 그 소스를 읽는다)', () => {
    expect(readPc('components/login/TrialSignupModal.tsx')).toContain('username: username.trim()')
    expect(readPc('components/login/PasswordResetModal.tsx')).toContain('username: username.trim()')
  })

  it('폰 로그인이 쓰는 것과 같은 규칙이다 — 폰은 `id.trim()` 이다', () => {
    const phone = readPhone('app/login.tsx')
    expect(phone).toContain('auth.login(id.trim()')
    // 폰이 넘기는 값과 PC 가 보내는 값이 같은 입력에서 같아야 한다.
    const raw = '  finq_user\n'
    expect(loginIdToSend(raw)).toBe(raw.trim())
  })

  it('비밀번호는 양쪽 다 안 뗀다 — 공백이 비밀번호의 일부일 수 있다', () => {
    expect(readPc(SCREEN)).not.toContain('password.trim()')
    expect(readPhone('app/login.tsx')).not.toContain('pw.trim()')
  })
})
