import { describe, it, expect } from 'vitest';
import {
  RESET_EMAIL_FAULT,
  RESET_CODE_FAULT,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
  RESET_SENT_NOTE,
  RESET_CONFIRM_FAILED,
  resetRequestFault,
  resetEmailFieldNotice,
  resetConfirmFault,
  newPasswordFault,
  passwordResetVerdict,
  passwordResetSentNote,
} from './passwordResetForm';

describe('resetRequestFault — 코드 요청 전에 막을 것', () => {
  it('이메일 꼴이면 막지 않는다', () => {
    expect(resetRequestFault('a@b.co')).toBeNull();
    expect(resetRequestFault('  a@b.co  ')).toBeNull();
  });

  it('빈 칸은 종전 글자 그대로 막는다 (한 글자도 안 바뀌었다)', () => {
    expect(resetRequestFault('')).toBe(RESET_EMAIL_FAULT);
    expect(resetRequestFault('   ')).toBe(RESET_EMAIL_FAULT);
  });

  /* 2026-10-03 조각 `ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ` ㊁ — 적긴 적었는데 꼴이 틀린 회는 이제
     ★무엇이 틀렸는지★ 를 말한다. 종전엔 다섯 회가 전부 같은 한 줄이었다. */
  it('적었는데 꼴이 아닌 회는 칸 아래 줄과 같은 글자로 막는다', () => {
    for (const v of ['abc', 'a@b', 'a b@c.co']) {
      expect(resetRequestFault(v)).toBe(resetEmailFieldNotice(v));
      expect(resetRequestFault(v)).not.toBeNull();
    }
  });
});

describe('newPasswordFault — 길이가 먼저, 일치가 다음', () => {
  it('4자 미만은 길이로 막는다 (확인 칸이 비어 있어도 길이를 먼저 말한다)', () => {
    expect(newPasswordFault('abc', '')).toBe(RESET_PASSWORD_SHORT);
  });

  it('길이는 되는데 서로 다르면 일치로 막는다', () => {
    expect(newPasswordFault('abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
  });

  it('둘 다 만족하면 막지 않는다', () => {
    expect(newPasswordFault('abcd', 'abcd')).toBeNull();
  });
});

describe('resetConfirmFault — 코드가 먼저다', () => {
  it('코드가 비어 있으면 비밀번호보다 코드를 먼저 말한다', () => {
    expect(resetConfirmFault('', 'ab', 'cd')).toBe(RESET_CODE_FAULT);
    expect(resetConfirmFault('   ', 'abcd', 'abcd')).toBe(RESET_CODE_FAULT);
  });

  it('코드가 있으면 새 비밀번호 판정을 그대로 쓴다', () => {
    expect(resetConfirmFault('123456', 'ab', 'ab')).toBe(RESET_PASSWORD_SHORT);
    expect(resetConfirmFault('123456', 'abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
    expect(resetConfirmFault('123456', 'abcd', 'abcd')).toBeNull();
  });
});

describe('passwordResetVerdict — 성공 위장 금지(§178)', () => {
  it('ok 가 정확히 true 인 회만 바뀐 것으로 읽는다', () => {
    expect(passwordResetVerdict({ ok: true })).toEqual({ done: true, text: '' });
  });

  it('200 이라도 ok:false 면 실패다 — 서버가 준 말을 그대로 싣는다', () => {
    expect(passwordResetVerdict({ ok: false, message: '코드가 만료되었습니다.' }))
      .toEqual({ done: false, text: '코드가 만료되었습니다.' });
  });

  it('사유가 없으면 지어내지 않고 기본 문장이다', () => {
    expect(passwordResetVerdict({ ok: false })).toEqual({ done: false, text: RESET_CONFIRM_FAILED });
    expect(passwordResetVerdict(null)).toEqual({ done: false, text: RESET_CONFIRM_FAILED });
    expect(passwordResetVerdict(undefined)).toEqual({ done: false, text: RESET_CONFIRM_FAILED });
  });

  it('ok 가 true 가 아닌 «비슷한» 값들을 성공으로 읽지 않는다', () => {
    expect(passwordResetVerdict({ ok: 'true' }).done).toBe(false);
    expect(passwordResetVerdict({ ok: 1 }).done).toBe(false);
    expect(passwordResetVerdict({}).done).toBe(false);
  });
});

describe('passwordResetSentNote — 존재 여부를 노출하지 않는다', () => {
  it('서버가 말을 주면 그대로 쓴다', () => {
    expect(passwordResetSentNote({ ok: true, message: '메일을 보냈습니다.' }))
      .toBe('메일을 보냈습니다.');
  });

  it('안 주면 「등록된 이메일이면」 이라고만 한다 — 보냈다고 단정하지 않는다', () => {
    expect(passwordResetSentNote({ ok: true })).toBe(RESET_SENT_NOTE);
    expect(passwordResetSentNote(null)).toBe(RESET_SENT_NOTE);
    expect(RESET_SENT_NOTE.startsWith('등록된 이메일이면')).toBe(true);
  });
});
