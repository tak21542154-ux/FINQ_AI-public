// 비밀번호 재설정 — **휴대폰(SMS) 갈래** (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⁽⁷⁾¹` ⑴)
//
// ★무엇을 못 박는가★
//   ⑴ 판정(막을 것·성공 판정·쿨다운)이 PC 와 같은 잣대인가 — 순수 함수로.
//   ⑵ 화면이 그 판정을 **실제로 부르는가** — 소스를 읽어 본다(배선 시험).
//      순수 함수만 초록이고 화면이 안 부르면 고객에게는 아무 일도 안 일어난다.
//   ⑶ 고객이 읽는 글자가 PC 원문 그대로인가 — PC 소스에서 직접 확인한다.
//
// ★왜 이 갈래가 필요했나(소스로 셌다 · 추측 0건)★ 무료체험 가입은 이메일이
//   **선택 항목**이라(`TrialSignupPayload.email?`) 이메일 없이 가입한 고객이 있다.
//   그 고객은 폰에서 비밀번호를 되찾을 길이 **0곳**이었다 — 이메일 갈래는 코드를
//   보낼 곳이 없고, 휴대폰 갈래는 폰에 부르는 자리가 없었다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PHONE_MIN_DIGITS,
  SMS_CODE_LEN,
  SMS_RESEND_COOLDOWN_SEC,
  RESET_USERNAME_FAULT,
  RESET_PHONE_FAULT,
  RESET_SMS_CODE_FAULT,
  RESET_SMS_SENT_NOTE,
  RESET_SMS_CONFIRM_FAILED,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
  phoneDigits,
  phoneRequestFault,
  phoneConfirmFault,
  passwordResetSmsSentNote,
  passwordResetSmsVerdict,
  smsResendLabel,
  smsResendReady,
} from './passwordResetForm';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const CLIENT = read('../api/client.ts');
const PC_MODAL = read('../../../alpha-desktop/src/components/login/PasswordResetModal.tsx');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');
const PC_LIB = read('../../../alpha-desktop/src/lib/loginIdInput.ts');
const PC_CODE_RULE = read('../../../alpha-desktop/src/lib/passwordResetCodeRule.ts');

describe('phoneRequestFault — 아이디가 먼저다(PC 와 같은 순서)', () => {
  it('아이디가 비면 아이디부터 말한다', () => {
    expect(phoneRequestFault('', '010-1234-5678')).toBe(RESET_USERNAME_FAULT);
    expect(phoneRequestFault('   ', '010-1234-5678')).toBe(RESET_USERNAME_FAULT);
  });

  it('번호 자릿수가 모자라면 막는다 — 하이픈은 자릿수로 안 센다', () => {
    expect(phoneRequestFault('hong', '010-1234')).toBe(RESET_PHONE_FAULT);
    expect(phoneDigits('010-1234-5678')).toBe('01012345678');
    expect(phoneDigits('010-1234-5678').length).toBeGreaterThanOrEqual(PHONE_MIN_DIGITS);
  });

  it('둘 다 갖추면 막지 않는다', () => {
    expect(phoneRequestFault('hong', '010-1234-5678')).toBeNull();
    expect(phoneRequestFault('hong', '01012345678')).toBeNull();
  });
});

describe('phoneConfirmFault — 인증번호가 먼저고, 그 뒤는 이메일 갈래와 같은 한 벌', () => {
  it('6자리가 아니면 막는다(모자라도 넘쳐도)', () => {
    expect(phoneConfirmFault('12345', 'abcd', 'abcd')).toBe(RESET_SMS_CODE_FAULT);
    expect(phoneConfirmFault('1234567', 'abcd', 'abcd')).toBe(RESET_SMS_CODE_FAULT);
    expect(phoneConfirmFault('', 'abcd', 'abcd')).toBe(RESET_SMS_CODE_FAULT);
  });

  it('인증번호가 옳으면 새 비밀번호 잣대는 이메일 갈래와 **같은 문장**이다', () => {
    expect(phoneConfirmFault('123456', 'ab', 'ab')).toBe(RESET_PASSWORD_SHORT);
    expect(phoneConfirmFault('123456', 'abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
    expect(phoneConfirmFault('123456', 'abcd', 'abcd')).toBeNull();
  });
});

describe('passwordResetSmsVerdict — 성공 위장 금지(§178)', () => {
  it('ok === true 인 회만 «바뀌었다» 로 읽는다', () => {
    expect(passwordResetSmsVerdict({ ok: true })).toEqual({ done: true, text: '' });
    expect(passwordResetSmsVerdict({ ok: 'true' }).done).toBe(false);
    expect(passwordResetSmsVerdict({ ok: 1 }).done).toBe(false);
    expect(passwordResetSmsVerdict({}).done).toBe(false);
  });

  it('서버가 사유를 주면 그대로 싣고, 없으면 지어내지 않는다', () => {
    expect(passwordResetSmsVerdict({ ok: false, message: '인증번호가 만료되었습니다.' }).text)
      .toBe('인증번호가 만료되었습니다.');
    expect(passwordResetSmsVerdict({ ok: false }).text).toBe(RESET_SMS_CONFIRM_FAILED);
    expect(passwordResetSmsVerdict(null).text).toBe(RESET_SMS_CONFIRM_FAILED);
  });
});

describe('passwordResetSmsSentNote — 존재 여부를 노출하지 않는다', () => {
  it('안 주면 「등록된 정보와 일치하면」 이라고만 한다 — 보냈다고 단정하지 않는다', () => {
    expect(passwordResetSmsSentNote(null)).toBe(RESET_SMS_SENT_NOTE);
    expect(RESET_SMS_SENT_NOTE.startsWith('등록된 정보와 일치하면')).toBe(true);
  });

  it('서버가 말을 주면 그대로 쓴다', () => {
    expect(passwordResetSmsSentNote({ ok: true, message: '발송했습니다' })).toBe('발송했습니다');
  });
});

describe('재전송 쿨다운 — 남은 초를 지어내지 않는다', () => {
  it('남았으면 남은 초를 보이게 적고, 0 이면 바로 누를 수 있다고만 한다', () => {
    expect(smsResendLabel(60)).toBe('인증번호 재전송 (60초 후 가능)');
    expect(smsResendLabel(0)).toBe('인증번호 재전송');
    expect(smsResendLabel(-3)).toBe('인증번호 재전송');
  });

  it('보내는 중이거나 쿨다운이면 못 누른다', () => {
    expect(smsResendReady(0, false)).toBe(true);
    expect(smsResendReady(0, true)).toBe(false);
    expect(smsResendReady(12, false)).toBe(false);
  });

  it('쿨다운 초가 백엔드와 같은 수다', () => {
    expect(SMS_RESEND_COOLDOWN_SEC).toBe(60);
    expect(BACKEND).toContain('PHONE_RESEND_COOLDOWN_SEC');
  });
});

describe('화면이 그 판정을 실제로 부른다(배선)', () => {
  it('휴대폰 탭이 있고, 그것이 기본값이다(PC 와 같다)', () => {
    expect(SCREEN).toContain('휴대폰 본인확인');
    expect(SCREEN).toContain("useState<Method>('phone')");
    expect(PC_MODAL).toContain("useState<Method>('phone')");
  });

  it('두 걸음이 판정 한 벌을 부른다', () => {
    expect(SCREEN).toContain('phoneRequestFault(username, phone)');
    expect(SCREEN).toContain('phoneConfirmFault(smsCode, newPassword, confirmPw)');
    expect(SCREEN).toContain('passwordResetSmsVerdict(res)');
    expect(SCREEN).toContain('passwordResetSmsSentNote(res)');
  });

  it('클라이언트 두 함수를 실제로 부른다', () => {
    expect(SCREEN).toContain('requestPasswordResetByPhone(username.trim(), phone.trim())');
    expect(SCREEN).toContain('confirmPasswordResetByPhone(');
  });

  it('인증번호 칸은 6자리를 넘겨 받지 않는다', () => {
    expect(SCREEN).toContain('maxLength={SMS_CODE_LEN}');
    expect(SMS_CODE_LEN).toBe(6);
  });

  it('아이디·번호를 다시 적을 길이 있다(잘못 적은 고객이 갇히지 않는다)', () => {
    expect(SCREEN).toContain('아이디·휴대폰 번호를 다시 입력할게요');
    expect(PC_MODAL).toContain('아이디·휴대폰 번호를 다시 입력할게요');
  });
});

describe('클라이언트가 PC·백엔드와 같은 라우트·같은 본문 키를 쓴다', () => {
  it('두 라우트가 PC·백엔드와 같다', () => {
    expect(CLIENT).toContain("'reset-by-phone/request'");
    expect(CLIENT).toContain("'reset-by-phone/confirm'");
    expect(PC_MODAL).toContain('/reset-by-phone/request');
    expect(PC_MODAL).toContain('/reset-by-phone/confirm');
    expect(BACKEND).toContain('/reset-by-phone/request');
    expect(BACKEND).toContain('/reset-by-phone/confirm');
  });

  it('본문 키 넷이 백엔드 스키마와 같다', () => {
    expect(CLIENT).toContain('{ username, phone }');
    expect(CLIENT).toContain('{ username, phone, code, new_password: newPassword }');
    for (const key of ['username', 'phone', 'code', 'new_password']) {
      expect(BACKEND).toContain(key);
    }
  });
});

describe('문구가 PC 와 한 글자도 다르지 않다', () => {
  it('PC 가 같은 자리에서 쓰는 글자 그대로다', () => {
    // ★한 자리만 옮겨 갔다(`ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ¹` ㈎)★ PC 의 「비워 두고 누른 회」 말은 이제
    //   모달이 아니라 `lib/loginIdInput.ts` 의 `RESET_ID_BLANK_NOTE` 에 있다(이메일도
    //   받으므로 글자가 바뀌었다). 그래도 **두 기기가 같은 글자**여야 하므로, 자리만
    //   옮겨 같은 것을 못 박는다.
    expect(PC_LIB).toContain(`RESET_ID_BLANK_NOTE = '${RESET_USERNAME_FAULT}'`);
    expect(PC_MODAL).toContain('RESET_ID_BLANK_NOTE');
    /* ★또 한 자리가 옮겨 갔다(2026-10-03 · 조각 `ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ`)★ PC 의 인증번호
       문장은 이제 모달이 아니라 `lib/passwordResetCodeRule.ts` 의 `SMS_CODE_FAULT`
       에 있고, ★자릿수를 한 벌에서 끼워 넣는 템플릿★ 이라 PC 소스에 이 글자가
       통째로 박혀 있지 않다. 그래서 ⟪두 기기가 같은 글자⟫ 를 ★템플릿 원문 + 그
       자릿수⟫ 로 못 박는다(모달이 그 한 벌을 부르는지도 함께 본다). */
    expect(PC_CODE_RULE).toContain(
      'SMS_CODE_FAULT = `SMS로 받은 인증번호 ${RESET_CODE_LEN}자리를 입력해주세요.`',
    );
    expect(PC_CODE_RULE).toContain('RESET_CODE_LEN = 6');
    expect(RESET_SMS_CODE_FAULT).toBe('SMS로 받은 인증번호 6자리를 입력해주세요.');
    expect(PC_MODAL).toContain('passwordResetSmsCodeFault');
    for (const text of [
      RESET_PHONE_FAULT,
      RESET_SMS_SENT_NOTE,
      RESET_SMS_CONFIRM_FAILED,
      '인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.',
      '가입 시 입력한 휴대폰 번호와 일치하면 SMS로 인증번호가 발송됩니다.',
    ]) {
      expect(PC_MODAL).toContain(text);
    }
  });
});
