// 폰 「비밀번호 재설정」 › 이메일② ★제자리 재전송 손잡이★ — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁ (폰 몫)
//
// ★무엇을 못 박는가★ 이 화면의 이메일② 에는 ★재전송 손잡이가 0개★ 였다. 바로 옆
// 휴대폰② 는 진작부터 갖고 있었고(「인증번호 재전송」 + 60초), 서버·화면이 세 자리에서
// 고객에게 시키는 일이 바로 ⟪코드를 다시 요청⟫ 인데 그 말이 가리키는 단추가 없었다.
// 그 한 번이 `reset_attempts` 를 0 으로 되돌리므로(`password_reset.py:246`) ★다섯이
// 차서 429 로 막힌 고객을 푸는 유일한 길★ 이 그 호출이다.
//
// ★시험이 세 가지를 견준다★ ⑴ 순수 판정·글자 ⑵ 화면 배선(소스를 읽는다 — 글자가
// 맞아도 화면이 안 부르면 고객에게는 아무 일도 안 일어난다) ⑶ 기기·서버 사이 어긋남
// (PC 형제 `passwordResetResend.ts` 와 백엔드 `password_reset.py` 원문을 읽어 견준다).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RESET_CODE_RESEND_COOLDOWN_SEC,
  RESET_CODE_RESEND_NOUN,
  SMS_RESEND_COOLDOWN_SEC,
  SMS_RESEND_NOUN,
  resendLabel,
  resendReady,
  resetCodeResendLabel,
  smsResendLabel,
  smsResendReady,
} from './passwordResetForm';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const PC_RESEND = read('../../../alpha-desktop/src/lib/passwordResetResend.ts');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');

// ── ⑴ 순수 판정·글자 ────────────────────────────────────────────────────────
describe('resetCodeResendLabel — 이메일② 손잡이 글자', () => {
  it('★쿨다운 중에는 남은 초를 보이게 적는다★', () => {
    expect(resetCodeResendLabel(60)).toBe('재설정 코드 재전송 (60초 후 가능)');
    expect(resetCodeResendLabel(1)).toBe('재설정 코드 재전송 (1초 후 가능)');
  });

  it('★0 이하면 「N초 후 가능」 을 지어내지 않는다★', () => {
    for (const v of [0, -1, -60]) {
      expect(resetCodeResendLabel(v)).toBe('재설정 코드 재전송');
    }
  });

  it('★숫자가 아닌 회에도 거짓을 적지 않는다★ NaN·Infinity 는 바로 누를 수 있다고만 말한다', () => {
    for (const v of [NaN, Infinity, -Infinity]) {
      expect(resetCodeResendLabel(v)).toBe('재설정 코드 재전송');
    }
  });

  it('★남은 초는 올림★ 0.2초가 남았는데 「0초 후 가능」 이라 적으면서 잠겨 있는 것이 거짓이다', () => {
    expect(resetCodeResendLabel(0.2)).toBe('재설정 코드 재전송 (1초 후 가능)');
    expect(resendReady(0.2, false)).toBe(false);
  });

  it('★낱말 하나만 이 갈래의 말이다★ 나머지 꼴은 형제와 같은 한 벌에서 나온다', () => {
    expect(resetCodeResendLabel(7)).toBe(resendLabel(RESET_CODE_RESEND_NOUN, 7));
    expect(smsResendLabel(7)).toBe(resendLabel(SMS_RESEND_NOUN, 7));
    expect(RESET_CODE_RESEND_NOUN).toBe('재설정 코드');
  });
});

describe('resendReady — 지금 누를 수 있는가', () => {
  it('★보내는 중이면 안 된다★', () => {
    expect(resendReady(0, true)).toBe(false);
    expect(resendReady(-5, true)).toBe(false);
  });

  it('★쿨다운이 남았으면 안 된다★', () => {
    expect(resendReady(60, false)).toBe(false);
    expect(resendReady(1, false)).toBe(false);
  });

  it('★둘 다 아니면 된다★', () => {
    for (const v of [0, -1, NaN, Infinity]) expect(resendReady(v, false)).toBe(true);
  });

  it('★휴대폰② 판정은 0줄 바뀜★ 한 벌로 옮겨졌을 뿐 같은 답이다', () => {
    for (const s of [60, 1, 0, -1, NaN, Infinity]) {
      for (const l of [true, false]) {
        expect(smsResendReady(s, l)).toBe(resendReady(s, l));
      }
    }
  });
});

describe('RESET_CODE_RESEND_COOLDOWN_SEC — 같은 화면의 두 손잡이가 같은 속도로 풀린다', () => {
  it('★형제(SMS)와 같은 값이다★ 다르게 두면 고객이 그 차이를 물을 자리가 0곳이다', () => {
    expect(RESET_CODE_RESEND_COOLDOWN_SEC).toBe(SMS_RESEND_COOLDOWN_SEC);
    expect(RESET_CODE_RESEND_COOLDOWN_SEC).toBe(60);
  });
});

// ── ⑵ 화면 배선 ─────────────────────────────────────────────────────────────
describe('app/password-reset.tsx — 이메일② 에 손잡이가 실제로 서 있는가', () => {
  it('★손잡이가 화면에 있다(종전 0개)★ 글자는 한 벌에서 온다', () => {
    expect(SCREEN).toContain('{resetCodeResendLabel(resendLeft)}');
    expect(SCREEN).toContain('onPress={onEmailResend}');
  });

  it('★잠금과 앞문이 같은 판정을 본다★ 잠긴 단추가 말없이 한 통 더 보내지 않는다', () => {
    expect(SCREEN).toContain('disabled={!resendReady(resendLeft, loading)}');
    expect(SCREEN).toContain('if (!resendReady(resendLeft, loading)) return;');
  });

  it('★죽은 코드를 손에 남기지 않는다★ 형제 `onSmsResend` 의 `setSmsCode(\'\')` 와 같은 까닭', () => {
    const body = SCREEN.slice(SCREEN.indexOf('const onEmailResend'));
    expect(body.slice(0, body.indexOf('};'))).toContain("setCode('')");
  });

  it('★발급 자리가 하나다★ 첫 요청과 재전송이 같은 길을 탄다(`requestPasswordReset` 호출 1회)', () => {
    expect(SCREEN.match(/await requestPasswordReset\(/g)?.length).toBe(1);
    expect(SCREEN).toContain('await requestEmailCode();');
  });

  it('★누르고 나면 쿨다운이 돈다★ 발급 자리가 그 칸을 세운다', () => {
    const body = SCREEN.slice(SCREEN.indexOf('const requestEmailCode'));
    expect(body.slice(0, body.indexOf('\n  };'))).toContain(
      'setResendLeft(RESET_CODE_RESEND_COOLDOWN_SEC)',
    );
  });

  it('★첫 요청의 앞문은 그대로다★ 꼴이 어긋난 주소로는 메일을 안 띄운다', () => {
    expect(SCREEN).toContain('const fault = resetRequestFault(email);');
  });

  it('★형제 휴대폰② 는 0글자 바뀜★ 손잡이·판정이 종전 이름 그대로 서 있다', () => {
    expect(SCREEN).toContain('{smsResendLabel(resendLeft)}');
    expect(SCREEN).toContain('onPress={onSmsResend}');
    expect(SCREEN).toContain('disabled={!smsResendReady(resendLeft, loading)}');
  });

  it('★모양이 형제와 같은 한 벌이다★ 새 스타일 0개(`subBtn`·`subBtnText`·`subBtnTextOff`)', () => {
    const email = SCREEN.slice(SCREEN.indexOf('onPress={onEmailResend}'));
    const block = email.slice(0, email.indexOf('</TouchableOpacity>'));
    expect(block).toContain('styles.subBtnText');
    expect(block).toContain('styles.subBtnTextOff');
  });
});

// ── ⑶ 기기·서버 사이 어긋남 ─────────────────────────────────────────────────
describe('PC 형제·백엔드와 견준다', () => {
  it('★PC 와 같은 글자다★ 두 기기가 다른 말을 하면 고객이 그 차이를 물을 자리가 0곳이다', () => {
    expect(PC_RESEND).toContain("export const RESET_CODE_RESEND_NOUN = '재설정 코드'");
    expect(PC_RESEND).toContain("export const SMS_RESEND_NOUN = '인증번호'");
    expect(PC_RESEND).toContain('`${noun} 재전송 (${left}초 후 가능)` : `${noun} 재전송`');
  });

  it('★PC 와 같은 쿨다운이다★', () => {
    expect(PC_RESEND).toMatch(/RESET_RESEND_COOLDOWN_SEC = 60\b/);
    expect(RESET_CODE_RESEND_COOLDOWN_SEC).toBe(60);
  });

  it('★이 손잡이가 막힌 고객을 푼다 — 서버가 그렇게 짜여 있다★ 발급이 시도 횟수를 0 으로 되돌린다', () => {
    expect(BACKEND).toMatch(/reset_attempts\s*=\s*0/);
  });

  it('★그 말이 이 손잡이를 가리킨다★ 서버가 「코드를 다시 요청」 하라고 적는다', () => {
    expect(BACKEND).toContain('코드를 다시 요청해주세요');
  });

  it('★백엔드에 이메일 쪽 쿨다운은 0줄이다(§178)★ 이 60초는 화면 쪽 문이다', () => {
    expect(BACKEND).not.toMatch(/EMAIL_RESEND_COOLDOWN|RESET_RESEND_COOLDOWN/);
  });
});
