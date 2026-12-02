// @vitest-environment node
/**
 * 연결 단계의 계좌비밀번호 4자리가 «어디까지» 가는가 — 화면이 적을 말.
 *
 * ★여기서 못박는 것★
 * ⑴ 종전에 고객이 읽던 「이 기기에만 저장」 줄이 **한 글자도 안 바뀐다**.
 * ⑵ 주문에 쓰이는 비밀번호가 **키움 OpenAPI+ 쪽에 등록된 것**임을 말한다.
 * ⑶ 고객이 주문 뒤 실제로 보는 `-301` 문장을 **그 글자 그대로** 인용한다
 *    (두 자리가 갈리면 고객은 두 말을 같은 사고로 못 읽는다).
 * ⑷ 등록 창 생김새·「쓸모 없다」 같은 **안 잰 말을 짓지 않는다**(§178).
 * ⑸ 화면(`Step3AccountPwd`)이 이 한 벌을 **실제로 부른다**(문장을 손으로 적지 않는다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ACCOUNT_PWD_LOCAL_ONLY_NOTE,
  ACCOUNT_PWD_ORDER_SCOPE_NOTE,
  accountPwdScopeNotes,
} from './accountPwdScope'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8')

describe('accountPwdScope', () => {
  it('종전에 고객이 읽던 줄은 한 글자도 안 바뀐다', () => {
    expect(ACCOUNT_PWD_LOCAL_ONLY_NOTE)
      .toBe('비밀번호는 이 기기에만 암호화 저장됩니다. 외부 서버로 전송되지 않습니다.')
  })

  it('★주문에 쓰이는 비밀번호가 어디에 등록된 것인지 말한다★', () => {
    expect(ACCOUNT_PWD_ORDER_SCOPE_NOTE).toContain('키움 OpenAPI+ 에 등록된 것입니다')
    expect(ACCOUNT_PWD_ORDER_SCOPE_NOTE).toContain('여기 입력한 4자리는 키움으로 전달되지 않습니다')
  })

  it('고객이 주문 뒤 실제로 보는 -301 문장을 그 글자 그대로 인용한다', () => {
    const quoted = '계좌 비밀번호가 등록돼 있지 않습니다'
    expect(ACCOUNT_PWD_ORDER_SCOPE_NOTE).toContain(quoted)
    // 그 글자는 `manualOrderFailText` 의 `-301` 이 실제로 띄우는 문장이다.
    expect(read('./manualOrderFailText.ts')).toContain(quoted)
  })

  it('「키움 OpenAPI+」는 이 저장소가 이미 쓰는 그 이름이다 — 새로 짓지 않았다', () => {
    expect(read('./ocxSetup.ts')).toContain('키움 OpenAPI+')
    expect(ACCOUNT_PWD_ORDER_SCOPE_NOTE).toContain('키움 OpenAPI+')
  })

  it('안 잰 말을 짓지 않는다(§178) — 등록 창 생김새도, 「쓸모 없다」도 없다', () => {
    for (const word of ['쓸모', '무의미', '버튼을 누르', '설정 창', '메뉴']) {
      expect(ACCOUNT_PWD_ORDER_SCOPE_NOTE).not.toContain(word)
    }
  })

  it('순서를 화면이 정하지 않는다 — 이 파일이 한 벌로 준다', () => {
    expect(accountPwdScopeNotes()).toEqual([
      ACCOUNT_PWD_LOCAL_ONLY_NOTE,
      ACCOUNT_PWD_ORDER_SCOPE_NOTE,
    ])
  })

  it('★배선★ 화면이 이 한 벌을 부른다 — 문장을 손으로 적지 않는다', () => {
    const screen = read('../components/login/Step3AccountPwd.tsx')
    expect(screen).toContain('accountPwdScopeNotes')
    // 종전처럼 손으로 적힌 줄이 남아 있으면 두 벌이 된다.
    expect(screen).not.toContain('이 기기에만 암호화 저장됩니다')
  })
})
