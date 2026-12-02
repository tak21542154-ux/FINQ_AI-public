// 폰 「비밀번호 재설정」 확정 단계 ★새 비밀번호 두 칸★ — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊂-ⁿᵉʷ
//
// ★무엇을 못 박는가★ 이 두 칸은 ★누르기 전에 한 글자도 말하지 않았다★ — `newPasswordFields`
// 는 ⟪라벨 + 칸⟫ 둘뿐이었고 판정은 누른 뒤에만(`newPasswordFault`) 돌았다. 그 상자는
// ★두 칸보다 아래★ 에 있고 ★한 회에 한 줄만★ 말하므로, 짧게 적고 확인 칸까지 어긋난
// 고객은 ⟪누름 → 「4자 이상」 → 고침 → 누름 → 「일치하지 않습니다」⟫ 로 두 번 눌렀다.
// 두 칸 다 가려져 있어 평문 토글을 끈 채 치면 ●●●●●● 둘을 눈으로 견줄 길이 0곳이다.
//
// ★시험이 세 가지를 견준다★ ⑴ 순수 판정 ⑵ 화면 배선(판정이 맞아도 화면이 안 부르면
// 고객에게는 아무 일도 안 일어난다) ⑶ 기기·서버 사이 어긋남(PC 형제
// `passwordResetNewPwRule.ts` 와 백엔드 `password_reset.py` 원문을 읽어 견준다).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PASSWORD_MIN_LEN,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
  newPasswordLength,
  newPasswordLongEnough,
  newPasswordFieldNotice,
  confirmPasswordFieldNotice,
  newPasswordFault,
} from './passwordResetForm';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const PC_RULE = read('../../../alpha-desktop/src/lib/passwordResetNewPwRule.ts');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');

// ── ⑴ 순수 판정 ─────────────────────────────────────────────────────────────
describe('newPasswordLength — 서버가 세는 자리 그대로', () => {
  it('★털지 않는다★ 서버는 `len(new_password)` 로 세고 `strip()` 을 0회 한다', () => {
    expect(newPasswordLength('    ')).toBe(4);
    expect(newPasswordLength(' ab ')).toBe(4);
    expect(newPasswordLongEnough('    ')).toBe(true);
  });

  it('빈 값·null·undefined 는 0자다(터지지 않는다)', () => {
    expect(newPasswordLength('')).toBe(0);
    expect(newPasswordLength(null)).toBe(0);
    expect(newPasswordLength(undefined)).toBe(0);
    expect(newPasswordLongEnough(null)).toBe(false);
  });

  it('경계는 네 자다 — 세 자는 거짓, 네 자는 참', () => {
    expect(newPasswordLongEnough('abc')).toBe(false);
    expect(newPasswordLongEnough('abcd')).toBe(true);
  });
});

describe('newPasswordFieldNotice — 「새 비밀번호」 칸 아래 한 줄', () => {
  it('★비운 회는 0픽셀★ 아직 아무것도 안 한 고객을 꾸짖지 않는다(§178)', () => {
    for (const v of ['', null, undefined]) {
      expect(newPasswordFieldNotice(v)).toBeNull();
    }
  });

  it('★짧은 회는 말한다★ 글자는 누른 뒤 듣던 그 글자다', () => {
    for (const v of ['a', 'ab', 'abc']) {
      expect(newPasswordFieldNotice(v)).toBe(RESET_PASSWORD_SHORT);
    }
  });

  it('★네 자부터 0픽셀★ 종전과 같이 지나간다', () => {
    for (const v of ['abcd', 'abcde', '    ', 'a'.repeat(200)]) {
      expect(newPasswordFieldNotice(v)).toBeNull();
    }
  });
});

describe('confirmPasswordFieldNotice — 「새 비밀번호 확인」 칸 아래 한 줄', () => {
  it('★확인 칸을 비운 회는 0픽셀★ 어긋났다고 말할 근거가 0개다', () => {
    expect(confirmPasswordFieldNotice('abcd', '')).toBeNull();
    expect(confirmPasswordFieldNotice('abcd', null)).toBeNull();
    expect(confirmPasswordFieldNotice('abcd', undefined)).toBeNull();
  });

  it('★두 칸이 같은 회는 0픽셀★ 말할 것이 없다', () => {
    for (const v of ['abcd', 'a', '    ', 'a'.repeat(200)]) {
      expect(confirmPasswordFieldNotice(v, v)).toBeNull();
    }
  });

  it('★치는 도중(위 칸의 앞부분)은 0픽셀★ 매 글자마다 붉은 줄을 읽히지 않는다', () => {
    for (const cf of ['a', 'ab', 'abc']) {
      expect(confirmPasswordFieldNotice('abcd', cf)).toBeNull();
    }
  });

  it('★한 글자라도 갈라진 회는 말한다★ 지금 눌러도 어긋남으로 막히는 회다', () => {
    expect(confirmPasswordFieldNotice('abcd', 'abx')).toBe(RESET_PASSWORD_MISMATCH);
    expect(confirmPasswordFieldNotice('abcd', 'x')).toBe(RESET_PASSWORD_MISMATCH);
  });

  it('★위 칸보다 길어진 회도 말한다★', () => {
    expect(confirmPasswordFieldNotice('abcd', 'abcde')).toBe(RESET_PASSWORD_MISMATCH);
  });

  it('위 칸이 빈 회에 확인 칸만 친 것은 어긋남이다(앞부분 규칙이 길이로 걸린다)', () => {
    expect(confirmPasswordFieldNotice('', 'a')).toBe(RESET_PASSWORD_MISMATCH);
  });
});

describe('앞문은 한 글자도 안 바뀐다 — 새로 막히는 재설정 0건', () => {
  it('★답·순서·글자가 종전과 같다★ 길이 → 일치', () => {
    expect(newPasswordFault('abc', 'abc')).toBe(RESET_PASSWORD_SHORT);
    expect(newPasswordFault('abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
    expect(newPasswordFault('abcd', 'abcd')).toBeNull();
  });

  it('★두 줄이 0픽셀인 회는 앞문도 통과한다★ (두 판정이 어긋나지 않는다)', () => {
    const pairs: Array<[string, string]> = [
      ['abcd', 'abcd'],
      ['    ', '    '],
      ['a'.repeat(200), 'a'.repeat(200)],
    ];
    for (const [pw, cf] of pairs) {
      expect(newPasswordFieldNotice(pw)).toBeNull();
      expect(confirmPasswordFieldNotice(pw, cf)).toBeNull();
      expect(newPasswordFault(pw, cf)).toBeNull();
    }
  });

  it('★줄이 선 회는 눌러도 막히는 회다★ (화면이 거짓을 말하지 않는다 · §178)', () => {
    const pairs: Array<[string, string]> = [
      ['abc', 'abc'],
      ['abcd', 'abx'],
      ['abcd', 'abcde'],
      ['a', 'zz'],
    ];
    for (const [pw, cf] of pairs) {
      const spoke = newPasswordFieldNotice(pw) ?? confirmPasswordFieldNotice(pw, cf);
      expect(spoke).not.toBeNull();
      expect(newPasswordFault(pw, cf)).not.toBeNull();
    }
  });
});

// ── ⑵ 화면 배선 ─────────────────────────────────────────────────────────────
describe('화면이 그 두 줄을 실제로 그린다', () => {
  it('★두 판정을 부른다★ (종전 0회)', () => {
    expect(SCREEN).toContain('newPasswordFieldNotice(newPassword)');
    expect(SCREEN).toContain('confirmPasswordFieldNotice(newPassword, confirmPw)');
  });

  it('★두 줄을 그린다 — 각각 한 곳씩★', () => {
    expect(SCREEN.match(/\{newPwNotice \? <Text/g) ?? []).toHaveLength(1);
    expect(SCREEN.match(/\{confirmPwNotice \? <Text/g) ?? []).toHaveLength(1);
  });

  it('★새 색·새 여백 0개★ 형제 칸 셋이 이미 쓰는 `emailNoticeText` 한 벌이다', () => {
    expect(SCREEN).toContain('{newPwNotice ? <Text style={styles.emailNoticeText}>');
    expect(SCREEN).toContain('{confirmPwNotice ? <Text style={styles.emailNoticeText}>');
  });

  it('★첫 줄은 평문 토글 줄(`pwRow`) **아래** 에 선다★ 눈 아이콘을 밀어내지 않는다', () => {
    const row = SCREEN.indexOf('styles.pwEye');
    const line = SCREEN.indexOf('{newPwNotice ?');
    const label = SCREEN.indexOf('새 비밀번호 확인');
    expect(row).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(row);
    expect(line).toBeLessThan(label);
  });

  it('★둘째 줄은 확인 칸 바로 아래, 그 한 벌의 끝에 선다★', () => {
    const cf = SCREEN.indexOf('onChangeText={setConfirmPw}');
    const line = SCREEN.indexOf('{confirmPwNotice ?');
    expect(cf).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(cf);
  });

  it('★단추 잠금은 0줄 추가다★ PC 와 같다 — 엔터로 들어오는 회는 앞문이 같은 글자로 막는다', () => {
    expect(SCREEN).not.toContain('!!newPwNotice');
    expect(SCREEN).not.toContain('!!confirmPwNotice');
  });

  it('★두 갈래가 같은 한 벌을 쓴다★ 휴대폰② 확정과 이메일② 확정에 같은 두 칸이 끼워진다', () => {
    expect(SCREEN.match(/\{newPasswordFields\}/g) ?? []).toHaveLength(2);
  });

  it('★가려진 칸은 그대로 가려져 있다★ 이 조각은 `secureTextEntry` 를 0줄 건드리지 않았다', () => {
    expect(SCREEN.match(/secureTextEntry=\{!showPw\}/g) ?? []).toHaveLength(2);
  });

  it('★평문 토글은 0곳이 아니다 — 하나 있고 두 칸에 함께 걸린다(§178)★', () => {
    expect(SCREEN).toContain('setShowPw((v) => !v)');
    expect(SCREEN.match(/secureTextEntry=\{!showPw\}/g) ?? []).toHaveLength(2);
  });
});

// ── ⑶ 기기·서버 사이 어긋남 ─────────────────────────────────────────────────
describe('PC 형제와 어긋나지 않는다', () => {
  it('★두 문장이 PC 원문과 0글자 다르다★', () => {
    expect(PC_RULE).toContain(`'${RESET_PASSWORD_SHORT}'`);
    expect(PC_RULE).toContain(`'${RESET_PASSWORD_MISMATCH}'`);
  });

  it('★자릿수가 PC 와 같다★', () => {
    expect(PC_RULE).toContain(`RESET_PASSWORD_MIN_LENGTH = ${PASSWORD_MIN_LEN}`);
  });

  it('★「치는 도중은 0픽셀」 규칙이 PC 와 같은 꼴이다★', () => {
    expect(PC_RULE).toContain('pw.startsWith(cf)');
  });

  it('★이제 두 기기가 모두 칸 아래에 적는다 — 남은 기기 0★', () => {
    const PC_SCREEN = read('../../../alpha-desktop/src/components/login/PasswordResetModal.tsx');
    expect(PC_SCREEN).toContain('resetNewPasswordFieldNotice');
    expect(PC_SCREEN).toContain('resetConfirmPasswordFieldNotice');
    expect(SCREEN).toContain('newPasswordFieldNotice');
    expect(SCREEN).toContain('confirmPasswordFieldNotice');
  });
});

describe('백엔드와 어긋나지 않는다', () => {
  it('★자릿수 4 는 서버 상수에서 왔다★ `MIN_PASSWORD_LENGTH`', () => {
    const m = BACKEND.match(/MIN_PASSWORD_LENGTH\s*=\s*(\d+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(PASSWORD_MIN_LEN);
  });

  it('★서버는 털지 않는다★ — 그러므로 화면도 털어서 세면 안 된다', () => {
    expect(BACKEND).toContain('len(new_password)');
    expect(BACKEND).not.toContain('new_password.strip()');
  });
});
