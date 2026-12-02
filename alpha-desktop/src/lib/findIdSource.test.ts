// PC 「아이디 찾기」가 **실제로 이어져 있는가**, 그리고 **없는 길을 가리키지 않는가**.
//
// ★왜 소스를 읽는가★ 이 조각이 고친 것은 «판정» 이 아니라 «배선» 이다. 순수 함수가
// 전부 통과해도 화면이 그 함수를 안 부르면 고객에게는 아무 일도 안 일어난다 —
// 이 회차 전까지의 PC 는 그 손잡이가 **아예 없었다**(`git grep '아이디 찾기'` 0건).
//
// ★같이 못 박는 것★ ⑴ 이 안내가 «있는 것만» 가리킨다(백엔드 라우트 0곳) ⑵ 가리키는
// 손잡이가 이 화면에 실재한다 ⑶ 로그인 없이 못 닿는 창구를 가리키지 않는다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  findIdGuide,
  FIND_ID_CONSULT_URL,
  FIND_ID_HEADLINE,
  FIND_ID_RESET_SCREEN_NAME,
  RESET_PHONE_TAB_NAME,
} from './findIdGuide'
import { SUPPORT_PHONE } from './accountDeleteNotice'
import { PURCHASE_CONSULT_URL, SUPPORT_BOARD_NAME } from './licensePurchaseGuide'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

const LOGIN = read('../components/login/Step1Login.tsx')
const SOCIAL = read('../components/login/SocialLoginButtons.tsx')
const RESET = read('../components/login/PasswordResetModal.tsx')

describe('배선 — 누르면 무슨 일이 일어난다', () => {
  it('손잡이에 onClick 이 있고, 그것이 안내를 펼친다', () => {
    // ★주석이 아니라 «그려지는 글자» 를 센다★ 이 화면의 주석이 같은 낱말을 여러 번
    // 적고 있어 첫 `indexOf` 는 손잡이가 아닌 주석을 짚는다.
    const at = LOGIN.search(/>\s*아이디 찾기\s*</)
    expect(at).toBeGreaterThan(0)
    const open = LOGIN.lastIndexOf('<button', at)
    expect(open).toBeGreaterThan(0)
    expect(LOGIN.slice(open, at)).toContain('setShowFindId(')
    // 글자 그대로 적지 않는다 — `scripts/check_all.py` 의 import 스사가 문자열 안의
    // `from '…'` 을 진짜 import 로 읽어 「없는 경로」로 빨개진다(`ᵍᵃᵗᵉ-ᶜᵏ¹`).
    expect(LOGIN).toMatch(/import \{ findIdGuide \}\s+from\s+'\.\.\/\.\.\/lib\/findIdGuide'/)
    expect(LOGIN).toContain('const guide = findIdGuide()')
  })

  it('화면이 문구를 손으로 적지 않는다 — 한 벌이 lib 에 있다', () => {
    expect(LOGIN).not.toContain(FIND_ID_HEADLINE)
    expect(LOGIN).toContain('guide.cta.label')
    expect(LOGIN).toContain('guide.phoneText')
    expect(LOGIN).toContain('guide.lines.map')
  })

  it('★없는 길을 가리키지 않는다(§178)★ 백엔드 아이디 찾기 라우트는 0곳이다', () => {
    // 이 손잡이는 서버를 한 번도 안 부른다. 주소에도 `find-id` 가 없다.
    expect(FIND_ID_CONSULT_URL).not.toMatch(/find.?id/i)
    const g = findIdGuide()
    expect(g.lines.join(' ')).not.toMatch(/find.?id/i)
  })

  it('창을 막지 않는다 — [닫기] 가 있다', () => {
    expect(LOGIN).toContain('닫기')
    expect(LOGIN).toContain('setShowFindId(false)')
  })

  it('바깥 주소는 기본 브라우저로 연다 — 앱 안에서 죽지 않는다', () => {
    expect(LOGIN).toContain('openExternal(guide.cta.url)')
    expect(LOGIN).toContain('window.electronAPI?.openExternal')
  })
})

describe('안내 한 벌 — 값을 하나도 지어내지 않는다', () => {
  it('고객센터 번호는 제품의 한 벌 그대로다', () => {
    const g = findIdGuide()
    expect(g.phoneText).toBe(`고객센터 ${SUPPORT_PHONE}`)
    expect(g.telHref).toBe(`tel:${SUPPORT_PHONE}`)
  })

  it('상담 창구는 제품이 이미 쓰는 그 페이지다 — 카테고리만 다르다', () => {
    // 2026-09-25 운영 실측(읽기 전용 GET): `consult.php?cat=other` → 200.
    expect(FIND_ID_CONSULT_URL).toBe('https://alphakai.cafe24.com/consult.php?cat=other')
    const host = (u: string) => u.split('?')[0]
    expect(host(FIND_ID_CONSULT_URL)).toBe(host(PURCHASE_CONSULT_URL))
    // 요금·결제 창구의 글자는 한 글자도 안 바꾼다.
    expect(PURCHASE_CONSULT_URL).toBe('https://alphakai.cafe24.com/consult.php?cat=pricing')
  })

  it('폰 문구를 그대로 베끼지 않는다 — PC 단추에 그려진 이름으로 적는다', () => {
    const g = findIdGuide()
    // PC 단추 글자는 「구글」이다(`SocialLoginButtons.tsx`). 「Google」이라 적으면
    // 고객이 이 화면에 없는 이름을 찾는다(`ᵈʳᵛ-n` 규약).
    expect(g.lines[0]).toContain('구글')
    expect(g.lines[0]).not.toContain('Google')
    expect(SOCIAL).toContain('구글')
    expect(SOCIAL).not.toMatch(/>Google</)
  })

  it('로그인 없이 못 닿는 창구는 가리키지 않는다', () => {
    // PC 왕복 게시판은 로그인한 뒤에야 열린다 — 로그인을 못 하는 고객에게는 길이 아니다.
    const g = findIdGuide()
    expect(g.lines.join(' ')).not.toContain(SUPPORT_BOARD_NAME)
  })

  it('단정하지 않는다(§178) — 아이디를 «찾아 준다» 고 말하지 않는다', () => {
    const g = findIdGuide()
    expect(g.title).toContain('아직 없습니다')
    expect(g.lines.join(' ')).not.toContain('찾아 드립니다')
  })

  // ★셋 → 넷(2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★ 서버가 이메일 로그인을 받게 되어
  // (`eff8c4297`) «지금 실제로 되는 길» 이 하나 늘었다. ⑵ 로 들어왔다.
  it('지금 실제로 되는 넷을 말한다 · 값이 큰 것이 위다', () => {
    const g = findIdGuide()
    expect(g.lines).toHaveLength(4)
    // ⑴ 소셜 — 누를 손잡이가 **이 화면 안에** 있다.
    expect(g.lines[0]).toContain('소셜 로그인')
    expect(LOGIN).toContain('<SocialLoginButtons')
    for (const p of ['카카오', '네이버', '구글']) expect(SOCIAL).toContain(p)
    // ⑵ 비밀번호만 잊은 고객 — 아이디를 **입력해야** 한다는 사실을 먼저 적는다.
    // ★⑵ 자리에 이메일 줄이 들어와 한 칸씩 밀렸다(2026-10-01 · `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★
    expect(g.lines[2]).toContain(FIND_ID_RESET_SCREEN_NAME)
    // ★「아이디 입력이 필요합니다」는 더는 사실이 아니다★ 그 칸은 이메일도 받는다
    //   (`c64b6b93e` · `RESET_ID_LABEL`). 지우지 않고 **뒤집는다**.
    expect(g.lines[2]).toContain('「아이디 또는 이메일」 입력이 필요합니다')
    expect(g.lines[2]).not.toContain('(아이디 입력이 필요합니다)')
    expect(LOGIN).toContain(FIND_ID_RESET_SCREEN_NAME)
    // 그 창이 정말로 아이디를 요구한다 — 요구하지 않게 바뀌면 이 문장이 거짓이 된다.
    // ★그 칸이 이제 이메일도 받는다(`ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ¹` ㈎)★ 칸이 **있다**는 사실만
    //   못 박는다 — 흐린 글씨는 `lib/loginIdInput` 의 `RESET_ID_PLACEHOLDER` 한 벌이다.
    expect(RESET).toContain("useState<Method>('phone')")
    expect(RESET).toContain('placeholder={RESET_ID_PLACEHOLDER}')
    // ⑶ 사람 — 본인확인이 필요해 앱이 못 한다.
    expect(g.lines[3]).toContain('본인확인')
    expect(g.cta.url).toBe(FIND_ID_CONSULT_URL)
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 「비밀번호 찾기」 창 **안**에서도 같은 말이 남는가 (2026-09-25 · `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 남은 조각)
//
// ★왜 필요했나★ 로그인 화면의 안내를 **읽지 않고** 곧장 이 창을 연 고객은 대뜸
// 「아이디」 칸을 마주한다. 그때 이 창은 한 글자도 안 말했고, 안내를 보려면 창을
// 닫고 되돌아가야 했다. ★같이 못 박는 것★ 문구를 **새로 짓지 않았다**(같은 한 벌을
// 부른다) · 이 자리에서 **제자리를 가리키지 않는다**(자기 자신을 이용하라고 적지 않는다).
// ────────────────────────────────────────────────────────────────────────────

describe('배선 — 「비밀번호 찾기」 창 안', () => {
  it('손잡이가 있고, 그것이 같은 한 벌을 펼친다', () => {
    const at = RESET.search(/>\s*아이디를 잊으셨나요\?\s*</)
    expect(at).toBeGreaterThan(0)
    const open = RESET.lastIndexOf('<button', at)
    expect(open).toBeGreaterThan(0)
    expect(RESET.slice(open, at)).toContain('setShowFindId(')
    // 이름을 더 들여와도 된다 — 창은 탭 글자도 같은 파일의 상수로 그린다
    // (`RESET_PHONE_TAB_NAME` · 2026-09-25 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᶠⁱᵈ`). 묶는 것은 «출처» 다.
    expect(RESET).toMatch(/import \{[^}]*findIdGuide[^}]*\}\s+from\s+'\.\.\/\.\.\/lib\/findIdGuide'/)
    expect(RESET).toContain("const guide = findIdGuide('passwordReset')")
  })

  it('창이 문구를 손으로 적지 않는다 — 한 벌이 lib 에 있다', () => {
    expect(RESET).not.toContain(FIND_ID_HEADLINE)
    expect(RESET).toContain('guide.lines.map')
    expect(RESET).toContain('guide.cta.label')
    expect(RESET).toContain('guide.phoneText')
  })

  it('확인 단계에서는 안 그린다 — 인증번호를 받은 회는 아이디를 아는 회다', () => {
    expect(RESET).toContain("(method === 'phone' ? phoneStage === 'request' : emailStage === 'request')")
  })

  it('바깥 주소는 기본 브라우저로 연다 · [닫기] 가 있다', () => {
    expect(RESET).toContain('openExternal(guide.cta.url)')
    expect(RESET).toContain('window.electronAPI?.openExternal')
    expect(RESET).toContain('setShowFindId(false)')
  })
})

describe('안내 한 벌 — 자리에 따라 «가리키는 손잡이» 만 갈린다', () => {
  it('★제자리를 가리키지 않는다★ 이 창 안에서 「비밀번호 찾기」를 이용하라고 적지 않는다', () => {
    const g = findIdGuide('passwordReset')
    expect(g.lines[2]).not.toContain(`「${FIND_ID_RESET_SCREEN_NAME}」를 이용해`)
    // 대신 «지금 열려 있는 이 창» 이 그것이라고 말하고, 할 일 하나만 남긴다.
    expect(g.lines[2]).toContain('지금 열려 있는 이 창')
    // ★종전에는 여기가 「아이디 입력」 이었다 — 그 말이 거짓이었다★
    //   (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᶠⁱᵈ`) 이 창은 휴대폰 갈래에서 **아이디와 휴대폰
    //   번호를 둘 다** 요구하고(`phoneRequest` 의 두 막음), 이 안내는 **이메일 탭에서도**
    //   그려지는데 그 화면에는 아이디 칸이 0곳이다. 그래서 어느 탭인지까지 짚는다.
    //   무엇을 못 박는지는 `findIdGuide.test.ts` 가 전수로 적는다.
    expect(g.lines[2]).toContain('아이디와 휴대폰 번호')
    expect(g.lines[2]).toContain(`「${RESET_PHONE_TAB_NAME}」 탭`)
    // 로그인 화면 쪽 문장은 한 글자도 안 바뀐다.
    expect(findIdGuide('login').lines[2]).toContain(`「${FIND_ID_RESET_SCREEN_NAME}」를 이용해`)
  })

  it('★없는 자리를 가리키지 않는다★ 이 창에 가린 소셜 단추는 «닫고 로그인 화면» 이라 적는다', () => {
    const g = findIdGuide('passwordReset')
    // 이 창은 로그인 화면을 덮는다(`fixed inset-0` 오버레이) — 「이 화면 아래」는 거짓이다.
    expect(g.lines[0]).not.toContain('이 화면 아래')
    expect(g.lines[0]).toContain('이 창을 닫고')
    expect(g.lines[0]).toContain('로그인 화면')
    expect(RESET).toContain('fixed inset-0')
    // PC 단추에 그려진 이름 규약은 자리와 무관하게 같다(`ᵈʳᵛ-n`).
    expect(g.lines[0]).toContain('구글')
    expect(g.lines[0]).not.toContain('Google')
  })

  it('갈리는 것은 앞 셋뿐이다 — 제목·마지막 줄·창구·번호는 한 글자도 같다', () => {
    const login = findIdGuide('login')
    const reset = findIdGuide('passwordReset')
    expect(reset.title).toBe(login.title)
    expect(reset.lines).toHaveLength(4)
    expect(reset.lines[3]).toBe(login.lines[3])
    expect(reset.cta).toEqual(login.cta)
    expect(reset.phoneText).toBe(login.phoneText)
    expect(reset.telHref).toBe(login.telHref)
  })

  it('인자를 안 주면 종전 그대로다 — 로그인 화면이 한 글자도 안 바뀐다', () => {
    expect(findIdGuide()).toEqual(findIdGuide('login'))
  })

  it('★없는 길을 가리키지 않는다(§178)★ 이 자리에서도 서버를 안 부른다', () => {
    const g = findIdGuide('passwordReset')
    expect(g.lines.join(' ')).not.toMatch(/find.?id/i)
    expect(g.lines.join(' ')).not.toContain(SUPPORT_BOARD_NAME)
    // 이 손잡이 근처에 서버를 부르는 줄이 없다(창의 다른 폼은 부른다 — 그건 별개다).
    const at = RESET.search(/>\s*아이디를 잊으셨나요\?\s*</)
    const block = RESET.slice(at, at + 2200)
    expect(block).not.toContain('postPasswordApi')
    expect(block).not.toContain('requestPasswordReset')
  })
})
