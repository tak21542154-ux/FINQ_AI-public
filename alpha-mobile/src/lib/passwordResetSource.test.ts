// 「비밀번호 찾기」가 **실제로 이어져 있는가** — 소스를 읽어 못 박는다.
//
// ★왜 소스를 읽는가★ 이 조각이 고친 것은 «판정» 이 아니라 «배선» 이다.
// 순수 함수 시험은 전부 통과하면서도 화면이 그 함수를 안 부르면 고객에게는
// 아무 일도 안 일어난다 — 정확히 그 상태가 이 회차 전까지의 폰이었다
// (`TouchableOpacity` 에 `onPress` 가 0곳).
//
// ★문구는 PC 원문을 그대로 물린다★ 같은 사정을 기기마다 다르게 말하면 둘 중
// 하나가 곧 거짓이 된다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RESET_EMAIL_FAULT,
  RESET_CODE_FAULT,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
  RESET_SENT_NOTE,
  RESET_CONFIRM_FAILED,
} from './passwordResetForm';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const LOGIN = read('../../app/login.tsx');
const SCREEN = read('../../app/password-reset.tsx');
const CLIENT = read('../api/client.ts');
const PC_MODAL = read('../../../alpha-desktop/src/components/login/PasswordResetModal.tsx');
const PC_BACKEND = read('../../../alpha-desktop/src/api/backend.ts');
const PC_RULE = read('../../../alpha-desktop/src/lib/passwordResetEmailRule.ts');
const PC_CODE_RULE = read('../../../alpha-desktop/src/lib/passwordResetCodeRule.ts');
const PC_NEW_PW_RULE = read('../../../alpha-desktop/src/lib/passwordResetNewPwRule.ts');

describe('로그인 화면의 「비밀번호 찾기」가 죽어 있지 않다', () => {
  it('누르면 재설정 화면으로 간다', () => {
    expect(LOGIN).toContain("router.push('/password-reset'");
  });

  it('「비밀번호 찾기」 손잡이에 onPress 가 있다', () => {
    const at = LOGIN.indexOf('비밀번호 찾기');
    expect(at).toBeGreaterThan(0);
    // 그 글자를 담은 손잡이가 열리는 자리(바로 앞 <TouchableOpacity)에 onPress 가 있어야 한다.
    const open = LOGIN.lastIndexOf('<TouchableOpacity', at);
    expect(open).toBeGreaterThan(0);
    expect(LOGIN.slice(open, at)).toContain('onPress');
  });

  // ★이 시험은 2026-09-25 에 뒤집혔다(조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑵)★
  // 종전 문장은 「「아이디 찾기」에 `onPress` 가 없어야 한다」였다 — 백엔드 라우트가
  // 0곳이라 «있는 척» 하지 않겠다는 뜻이었다. 그 뜻은 지금도 옳지만, 그것을
  // **침묵**으로 지킨 것이 틀렸다. 이제 그 손잡이는 «찾아 주지는 않으면서»
  // 지금 실제로 되는 길을 말한다 — 배선은 `findIdSource.test.ts` 가 못 박는다.
  it('★「아이디 찾기」도 이제 죽어 있지 않다★', () => {
    // ★주석이 아니라 «그려지는 글자» 를 센다★ 이 파일의 주석들이 같은 낱말을
    // 여러 번 적고 있어서, 첫 `indexOf` 는 손잡이가 아닌 주석을 짚는다.
    const at = LOGIN.indexOf('>아이디 찾기<');
    expect(at).toBeGreaterThan(0);
    const open = LOGIN.lastIndexOf('<TouchableOpacity', at);
    expect(open).toBeGreaterThan(0);
    expect(LOGIN.slice(open, at)).toContain('onPress');
  });
});

describe('화면이 판정 한 벌만 쓴다 — if 를 화면에 흩어 두지 않는다', () => {
  it('세 판정과 안내를 lib 에서 가져온다', () => {
    for (const name of [
      'resetRequestFault',
      'resetConfirmFault',
      'passwordResetSentNote',
      'passwordResetVerdict',
    ]) {
      expect(SCREEN).toContain(name);
    }
  });

  it('★성공 위장 금지★ 확정 갈래가 verdict.done 을 보고서야 넘어간다', () => {
    expect(SCREEN).toContain('if (!verdict.done)');
    expect(SCREEN).toContain("router.replace('/login')");
  });

  it('서버가 아픈 회에 로그인·가입 화면과 같은 줄을 세운다', () => {
    expect(SCREEN).toContain('checkBackendReady');
    expect(SCREEN).toContain('backendReadyNote(backendReady)');
    expect(SCREEN).toContain('지금은 비밀번호를 재설정할 수 없습니다');
  });
});

describe('클라이언트가 PC 와 같은 라우트·같은 본문 키를 쓴다', () => {
  it('두 라우트가 PC 와 같다', () => {
    expect(CLIENT).toContain('/api/auth/password/');
    expect(CLIENT).toContain("'reset-request'");
    expect(CLIENT).toContain("'reset-confirm'");
    expect(PC_BACKEND).toContain('/api/auth/password/reset-request');
    expect(PC_BACKEND).toContain('/api/auth/password/reset-confirm');
  });

  it('새 비밀번호 키가 PC 와 같다(`new_password`)', () => {
    expect(CLIENT).toContain('new_password: newPassword');
    expect(PC_BACKEND).toContain('new_password: newPassword');
  });
});

describe('문구가 PC 와 한 글자도 다르지 않다', () => {
  it('PC 가 같은 자리에서 쓰는 글자 그대로다', () => {
    for (const text of [RESET_SENT_NOTE, RESET_CONFIRM_FAILED]) {
      expect(PC_MODAL).toContain(text);
    }
  });

  /**
   * ★새 비밀번호 두 칸의 문장도 2026-10-03 에 PC 창에서 ‹한 벌› 로 옮겨 갔다★
   * 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊂ 가 PC 의 「새 비밀번호는 4자 이상 입력해주세요.」·
   * 「새 비밀번호가 서로 일치하지 않습니다.」 를 `PasswordResetModal.tsx` 에서
   * `lib/passwordResetNewPwRule` 로 옮기면서 ★칸 아래 두 줄★ 을 세웠다.
   * 글자는 한 자도 안 바뀌었다 — **보는 자리만** 그 한 벌로 옮긴다.
   */
  it('새 비밀번호 두 칸의 문장은 PC 의 한 벌(`passwordResetNewPwRule`)에서 견준다', () => {
    expect(PC_NEW_PW_RULE).toContain(`RESET_PASSWORD_SHORT_NOTICE = '${RESET_PASSWORD_SHORT}'`);
    expect(PC_NEW_PW_RULE).toContain(
      `RESET_PASSWORD_MISMATCH_NOTICE = '${RESET_PASSWORD_MISMATCH}'`,
    );
    /* 창은 그 한 벌을 통해서만 이 글자를 쓴다 — 사본이 돌아오면 여기서 깨진다.
       (import 한 줄을 통째로 적지 않는 까닭은 아래 `passwordResetEmailRule` 과 같다.) */
    expect(PC_MODAL).toContain('passwordResetNewPwRule');
    expect(PC_MODAL).toContain('resetNewPasswordFault');
  });

  /**
   * ★이 한 줄은 2026-10-03 에 PC 창에서 ‹한 벌› 로 옮겨 갔다★
   * 조각 `ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ`(`c857fb0f8`) 가 PC 의 제 정규식을 걷어내면서 이 문장도
   * `PasswordResetModal.tsx` 에서 `lib/passwordResetEmailRule.RESET_EMAIL_BLANK_FAULT`
   * 로 옮겼다. 창 본문만 보던 이 시험은 그 회부터 ★빨강★ 이었다 — 글자는 한 자도
   * 안 바뀌었는데 **보는 자리가 틀렸다.** 그래서 보는 자리를 그 한 벌로 옮긴다.
   */
  /**
   * ★같은 일이 코드 칸 문장에도 일어났다 — 2026-10-03★
   * 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ`(`42eff1d33`) 가 PC 의 「이메일로 받은 코드를 입력해주세요.」 를
   * `PasswordResetModal.tsx` 에서 `lib/passwordResetCodeRule.RESET_CODE_BLANK_FAULT`
   * 로 옮겼다. 창 본문만 보던 위 시험은 그 회부터 ★빨강★ 이었다 — 글자는 한 자도
   * 안 바뀌었는데 **보는 자리가 틀렸다.** 위 묶음에서 빼고 여기서 그 한 벌을 본다.
   * 그리고 이 회차(㊁)부터 폰도 그 한 벌의 형제다(`passwordResetCodeRule.test.ts`).
   */
  it('코드 칸 빈 회의 문장은 PC 의 한 벌(`passwordResetCodeRule`)에서 견준다', () => {
    expect(PC_CODE_RULE).toContain(`RESET_CODE_BLANK_FAULT = '${RESET_CODE_FAULT}'`);
    expect(PC_MODAL).toContain('passwordResetCodeRule');
    expect(PC_MODAL).toContain('passwordResetCodeFault');
  });

  it('빈 칸 문장은 PC 의 한 벌(`passwordResetEmailRule`)에서 견준다', () => {
    expect(PC_RULE).toContain(`RESET_EMAIL_BLANK_FAULT = '${RESET_EMAIL_FAULT}'`);
    /* 창은 그 한 벌을 통해서만 이 글자를 쓴다 — 사본이 돌아오면 여기서 깨진다.
       ★import 한 줄을 통째로 적지 않는다★ `scripts/check_all.py` 의 import 검사가
       이 문자열을 **이 파일의 실제 import** 로 읽어 「없는 경로」로 센다
       (그 경로는 PC 쪽 상대경로다 — 폰에서 풀리지 않는다). */
    expect(PC_MODAL).toContain('passwordResetEmailRule');
    expect(PC_MODAL).toContain('passwordResetEmailFault');
  });
});
