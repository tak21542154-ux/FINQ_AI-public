// 폰 「비밀번호 재설정」 › ★기본 탭 휴대폰② 인증번호 칸★ 이 누르기 전에 말하는가
// (2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ` ㊁)
//
// ★무엇이 어긋나 있었나 — 소스로 셌다(추측 0건)★
//   ⑴ 이 화면은 `useState<Method>('phone')` 으로 열린다 — 비밀번호를 잊은 고객이
//      ★가장 많이 지나는 길★ 이 휴대폰 갈래다(무료체험 가입은 이메일이 선택이라
//      이메일 코드를 못 받는 고객이 있다).
//   ⑵ 그 확정 걸음의 세 칸 중 ★새 비밀번호·확인 두 칸은 칸 아래 줄을 갖고 있었고
//      인증번호 칸만 0곳★ 이었다.
//   ⑶ 같은 화면의 ★같은 이름의 단추★ 가 이메일② 에서는 `disabled={loading || !!codeNotice}`
//      로 잠기는데 휴대폰② 는 `disabled={loading}` 하나로 ★언제나 눌렸다★.
//   ⑷ 말하는 때는 누른 뒤 하나였고, 그 상자(`noticeText`)는 ★새 비밀번호 두 칸보다
//      아래★ 에 선다 — 눌러 놓고 되올라가야 읽었다.
//
// ★무엇을 못 박는가★ ⑴ 순수 판정 ⑵ 화면이 그것을 실제로 부르는 배선
// ⑶ PC 형제(`passwordResetCodeRule`)와 ★같은 꼴·같은 글자★ ⑷ 답이 종전과 같음(전수).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SMS_CODE_LEN,
  RESET_CODE_LEN,
  RESET_SMS_CODE_FAULT,
  smsCodeFieldNotice,
  phoneConfirmFault,
  resetCodeLooksIssued,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
} from './passwordResetForm';

// `readSourceForWiring.ts` 머리주석과 같은 이유 — core.autocrlf=true 체크아웃의
// CRLF 가 리터럴 \n 매칭을 배선과 무관하게 깨는 것을 막는다.
const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8').replace(/\r\n/g, '\n');
const SCREEN = read('../../app/password-reset.tsx');
const LIB = read('./passwordResetForm.ts');
const PC_CODE_RULE = read('../../../alpha-desktop/src/lib/passwordResetCodeRule.ts');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');

const OK = 'abcd1234';

describe('smsCodeFieldNotice — 누르기 전에 말하되, 지어내지 않는다', () => {
  it('비워 둔 회는 0픽셀이다(단계가 막 넘어온 순간)', () => {
    expect(smsCodeFieldNotice('')).toBeNull();
    expect(smsCodeFieldNotice('   ')).toBeNull();
  });

  it('덜 적은 회·더 적은 회는 그 자리에서 말한다', () => {
    expect(smsCodeFieldNotice('1')).toBe(RESET_SMS_CODE_FAULT);
    expect(smsCodeFieldNotice('12345')).toBe(RESET_SMS_CODE_FAULT);
    expect(smsCodeFieldNotice('1234567')).toBe(RESET_SMS_CODE_FAULT);
  });

  it('여섯 자 숫자는 막지 않는다 — ⟪맞는가⟫ 는 모르고 말하지 않는다(§178)', () => {
    expect(smsCodeFieldNotice('123456')).toBeNull();
    expect(smsCodeFieldNotice('000000')).toBeNull();
    expect(smsCodeFieldNotice(' 123456 ')).toBeNull();
  });

  it('전각 숫자는 서버가 맞다고 할 수 없는 꼴이다', () => {
    expect(smsCodeFieldNotice('１２３４５６')).toBe(RESET_SMS_CODE_FAULT);
  });

  it('글자는 앞문과 ★같은 하나★ 다 — 새 어휘 0단어', () => {
    expect(smsCodeFieldNotice('12345')).toBe(phoneConfirmFault('12345', OK, OK));
    expect(RESET_SMS_CODE_FAULT).toBe('SMS로 받은 인증번호 6자리를 입력해주세요.');
  });

  it('꼴 판정은 형제 이메일② 와 ★같은 한 벌★ 이다', () => {
    expect(LIB).toContain('if (resetCodeLooksIssued(v)) return null;\n  return RESET_SMS_CODE_FAULT;');
    // 두 갈래의 코드는 같은 백엔드 `_new_code` 가 내는 숫자 여섯 자다
    expect(SMS_CODE_LEN).toBe(RESET_CODE_LEN);
    expect(BACKEND).toContain(':06d');
  });
});

describe('앞문의 답이 종전과 한 건도 다르지 않다(전수)', () => {
  it('칸에 담길 수 있는 모든 값에서 종전 `length !== SMS_CODE_LEN` 과 같다', () => {
    // 칸은 `replace(/[^0-9]/g, '')` 로 ★숫자만★ 담는다 — 그 값들을 전수로 견준다.
    const digits = '0123456789';
    const samples: string[] = [''];
    for (let len = 1; len <= 8; len++) {
      samples.push(digits.slice(0, len).padEnd(len, '7'));
    }
    samples.push('000000', '999999', '0000000');
    for (const v of samples) {
      const before = v.trim().length !== SMS_CODE_LEN ? RESET_SMS_CODE_FAULT : null;
      const after = resetCodeLooksIssued(v) ? null : RESET_SMS_CODE_FAULT;
      expect(after).toBe(before);
      expect(phoneConfirmFault(v, OK, OK)).toBe(before);
    }
  });

  it('인증번호를 넘긴 뒤는 종전처럼 새 비밀번호 한 벌이 받는다', () => {
    expect(phoneConfirmFault('123456', 'ab', 'ab')).toBe(RESET_PASSWORD_SHORT);
    expect(phoneConfirmFault('123456', OK, 'abcd1235')).toBe(RESET_PASSWORD_MISMATCH);
    expect(phoneConfirmFault('123456', OK, OK)).toBeNull();
  });
});

describe('화면이 그 줄을 실제로 그리고, 그 단추가 잠긴다(배선)', () => {
  it('판정을 부르고, 그 값이 인증번호 칸 값이다', () => {
    expect(SCREEN).toContain('smsCodeFieldNotice(smsCode)');
    expect(SCREEN).toContain('const smsNotice = smsCodeFieldNotice(smsCode);');
  });

  it('★칸 아래★ 줄이다 — 새 비밀번호 칸보다 위다(종전 상자는 두 칸 아래였다)', () => {
    const atInput = SCREEN.indexOf('maxLength={SMS_CODE_LEN}');
    const atLine = SCREEN.indexOf('{smsNotice ? <Text style={styles.emailNoticeText}>{smsNotice}</Text> : null}');
    const atNewPw = SCREEN.indexOf('{newPasswordFields}', atInput);
    expect(atInput).toBeGreaterThan(0);
    expect(atLine).toBeGreaterThan(atInput);
    expect(atNewPw).toBeGreaterThan(atLine);
  });

  it('색·여백이 형제 칸들이 쓰는 그 한 벌이다 — 새 색 0개', () => {
    expect(SCREEN).toContain('emailNoticeText: { marginTop: 6, color: Colors.error, fontSize: 12 }');
  });

  it('[비밀번호 재설정](휴대폰②) 이 그 동안 잠긴다 — 이 화면에 안 잠기는 확정 단추가 0개다', () => {
    const at = SCREEN.indexOf('onPress={onPhoneConfirm}');
    expect(at).toBeGreaterThan(0);
    const btn = SCREEN.slice(SCREEN.lastIndexOf('<TouchableOpacity', at), at + 200);
    expect(btn).toContain('disabled={loading || !!smsNotice}');
    expect(btn).toContain('(loading || !!smsNotice) && styles.primaryBtnDisabled');
    // 종전 꼴이 한 군데도 남지 않았다
    expect(btn).not.toContain('disabled={loading}\n');
  });

  it('자릿수 사본이 걷혔다 — 고객이 읽는 글자는 0건 바뀜', () => {
    expect(SCREEN).toContain('인증번호 ({SMS_CODE_LEN}자리)');
    expect(SCREEN).toContain('placeholder={`SMS로 받은 인증번호 ${SMS_CODE_LEN}자리`}');
    expect(LIB).toContain('`SMS로 받은 인증번호 ${SMS_CODE_LEN}자리를 입력해주세요.`');
  });
});

describe('PC 형제와 같은 꼴·같은 글자다(같은 고객이 두 기기를 번갈아 쓴다)', () => {
  it('PC 가 같은 자리에 같은 함수를 갖고 있다', () => {
    expect(PC_CODE_RULE).toContain('export function passwordResetSmsCodeFieldNotice');
    expect(PC_CODE_RULE).toContain(
      'SMS_CODE_FAULT = `SMS로 받은 인증번호 ${RESET_CODE_LEN}자리를 입력해주세요.`',
    );
    expect(PC_CODE_RULE).toContain('RESET_CODE_LEN = 6');
  });
});

describe('이 조각이 건드리지 않은 것(§178)', () => {
  it('재전송·수명·잠금 줄은 종전 글자 그대로다 — 시계 잠금을 이 줄이 말하지 않는다', () => {
    expect(SCREEN).toContain('{RESET_SMS_CODE_TTL_NOTE}');
    expect(LIB).toContain(
      "RESET_SMS_CODE_TTL_NOTE = '인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.'",
    );
    expect(RESET_SMS_CODE_FAULT).not.toContain('잠깁니다');
    expect(RESET_SMS_CODE_FAULT).not.toContain('분');
  });

  it('서버로 보내는 값이 0글자 바뀌지 않았다', () => {
    expect(SCREEN).toContain('smsCode.trim()');
  });

  it('남은 기회를 화면이 지어내 세지 않는다 — 그 셈은 백엔드 몫이다', () => {
    expect(BACKEND).toContain('phone_reset_attempts');
    // 화면이 ⟪몇 번 남았다⟫ 를 제 손으로 세는 자리는 0곳이다(머리주석의 언급은 글이다)
    expect(SCREEN).not.toContain('setAttempts');
    expect(RESET_SMS_CODE_FAULT).not.toContain('남은');
  });
});
