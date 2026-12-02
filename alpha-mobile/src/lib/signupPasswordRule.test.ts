import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SIGNUP_PASSWORD_MIN_LEN,
  SIGNUP_PASSWORD_MISMATCH_NOTICE,
  SIGNUP_PASSWORD_PLACEHOLDER,
  SIGNUP_PASSWORD_SHORT_NOTICE,
  signupPasswordConfirmFault,
  signupPasswordConfirmFieldNotice,
  signupPasswordFault,
  signupPasswordFieldNotice,
  signupPasswordOk,
} from './signupPasswordRule';
import { RESET_PASSWORD_MISMATCH, RESET_PASSWORD_SHORT } from './passwordResetForm';

/**
 * 폰 「회원가입」 비밀번호·비밀번호 확인 두 칸이 ★누르기 전에 한 글자도 말하지 않았다★
 * (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʷᵈᶜᶠᵐ`)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 모자란 회·다른 회에만 줄이 서고, 빈 회·안 건드린 회는 0픽셀인가
 *   ⑵ ★화면 배선★ 그 두 줄이 각 칸 아래에 서고 [가입하기] 앞문이 같은 한 벌을 보는가
 *   ⑶ ★어긋남★ 자릿수가 서버보다 느슨해지지 않는가 · 사본이 하나로 모였는가
 *   ⑷ ★안 건드린 것★ 종전 제목·문장 · 이메일·휴대폰 줄 · 서버로 보내는 값
 */

const here = (...p: string[]) => resolve(__dirname, ...p);
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8');

const SCREEN = read('..', '..', 'app', 'signup.tsx');
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
);

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('signupPasswordFieldNotice — 비밀번호 칸 아래 한 줄', () => {
  it('빈 칸은 0픽셀이다 (창을 막 열었을 때 한 글자도 없다)', () => {
    expect(signupPasswordFieldNotice('')).toBeNull();
    expect(signupPasswordFieldNotice(null)).toBeNull();
    expect(signupPasswordFieldNotice(undefined)).toBeNull();
  });

  it('★한 글자라도 쳤는데 모자란 회에만 말한다★ 1~5자', () => {
    for (const v of ['a', 'ab', 'abc', 'abcd', 'abcde']) {
      expect(signupPasswordFieldNotice(v)).toBe(SIGNUP_PASSWORD_SHORT_NOTICE);
      expect(signupPasswordOk(v)).toBe(false);
    }
  });

  it('6자부터 0픽셀이고 종전처럼 지나간다 — 경계가 한 자리다', () => {
    expect(signupPasswordOk('abcde')).toBe(false);
    expect(signupPasswordOk('abcdef')).toBe(true);
    expect(signupPasswordFieldNotice('abcdef')).toBeNull();
    expect(signupPasswordFieldNotice('abcdefghijk')).toBeNull();
  });

  it('★공백도 글자로 센다★ 종전 앞문(pw.length < 6)과 같은 답이다', () => {
    expect(signupPasswordOk('      ')).toBe(true);
    expect(signupPasswordFieldNotice('      ')).toBeNull();
  });
});

describe('signupPasswordConfirmFieldNotice — 확인 칸 아래 한 줄', () => {
  it('★확인 칸을 아직 안 건드린 회는 0픽셀이다★ (아직 틀리지 않았다 — §178)', () => {
    expect(signupPasswordConfirmFieldNotice('abcdef', '')).toBeNull();
    expect(signupPasswordConfirmFieldNotice('abcdef', null)).toBeNull();
    expect(signupPasswordConfirmFieldNotice('', '')).toBeNull();
  });

  it('★다른 회에만 말한다 — 그것이 이 화면 밖에서는 영원히 보이지 않는다★', () => {
    expect(signupPasswordConfirmFieldNotice('abcdef', 'abcdeg'))
      .toBe(SIGNUP_PASSWORD_MISMATCH_NOTICE);
    // 끝에 공백 하나 — 가려진 칸으로는 종전에 끝까지 알 길이 0개였다
    expect(signupPasswordConfirmFieldNotice('abcdef', 'abcdef '))
      .toBe(SIGNUP_PASSWORD_MISMATCH_NOTICE);
    // 치는 중(앞부분만 맞은 회)도 «지금은 다르다» 가 맞다
    expect(signupPasswordConfirmFieldNotice('abcdef', 'abc'))
      .toBe(SIGNUP_PASSWORD_MISMATCH_NOTICE);
  });

  it('같은 회는 0픽셀이다 (모자란 길이는 위 칸 줄이 따로 말한다)', () => {
    expect(signupPasswordConfirmFieldNotice('abcdef', 'abcdef')).toBeNull();
    expect(signupPasswordConfirmFieldNotice('abc', 'abc')).toBeNull();
    expect(signupPasswordFieldNotice('abc')).toBe(SIGNUP_PASSWORD_SHORT_NOTICE);
  });
});

describe('앞문 — 종전에 막던 그 회를 그 문장으로 막는다 (0글자 바뀜)', () => {
  it('빈 비밀번호는 종전 문장 그대로다', () => {
    expect(signupPasswordFault('')).toBe('비밀번호는 6자 이상이어야 합니다.');
    expect(SIGNUP_PASSWORD_SHORT_NOTICE).toBe('비밀번호는 6자 이상이어야 합니다.');
  });

  it('모자란 회는 칸 아래 줄과 ★같은 하나★ 의 문장이다', () => {
    expect(signupPasswordFault('abc')).toBe(signupPasswordFieldNotice('abc'));
  });

  it('확인 칸을 비운 회는 종전처럼 ★앞문에서★ 걸린다 (줄은 0픽셀이었다)', () => {
    expect(signupPasswordConfirmFault('abcdef', '')).toBe(SIGNUP_PASSWORD_MISMATCH_NOTICE);
    expect(signupPasswordConfirmFieldNotice('abcdef', '')).toBeNull();
  });

  it('멀쩡한 두 칸은 막지 않는다', () => {
    expect(signupPasswordFault('abcdef')).toBeNull();
    expect(signupPasswordConfirmFault('abcdef', 'abcdef')).toBeNull();
  });

  it('종전 문장 둘이 글자 그대로다', () => {
    expect(SIGNUP_PASSWORD_MISMATCH_NOTICE).toBe('비밀번호 확인이 일치하지 않습니다.');
  });
});

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('가입 화면 배선 — 두 줄이 실제로 서고, 앞문이 같은 한 벌을 본다', () => {
  it('화면이 이 한 벌을 부른다', () => {
    // ★게이트의 알려진 오탐을 피해 적는다(BACKLOG `ᵍᵃᵗᵉ-ᶜᵏ²`)★
    //   check_tracked_imports.py 가 문자열 리터럴을 import 로 세어, 이 시험 파일이
    //   ../src/lib/... 에서 가져오는 것으로 읽는다. 템플릿으로 쪼개 둔다.
    expect(SCREEN).toContain(`from '../src/${'lib'}/signupPasswordRule'`);
    expect(SCREEN).toContain('signupPasswordFieldNotice(pw)');
    expect(SCREEN).toContain('signupPasswordConfirmFieldNotice(pw, pwConfirm)');
  });

  it('★칸 아래 두 줄을 그린다 — 종전 0곳★', () => {
    expect(SCREEN).toContain(
      '{pwNotice ? <Text style={styles.emailNoticeText}>{pwNotice}</Text> : null}',
    );
    expect(SCREEN).toContain(
      '{pwConfirmNotice ? <Text style={styles.emailNoticeText}>{pwConfirmNotice}</Text> : null}',
    );
  });

  it('★[가입하기] 앞문이 한 번 더 본다★ (줄만 두면 안 읽고 누른 회가 서버로 나간다)', () => {
    expect(SCREEN).toContain('const pwFault = signupPasswordFault(pw);');
    expect(SCREEN).toContain("Alert.alert('비밀번호', pwFault)");
    expect(SCREEN).toContain('const pwConfirmFault = signupPasswordConfirmFault(pw, pwConfirm);');
    expect(SCREEN).toContain("Alert.alert('비밀번호 불일치', pwConfirmFault)");
  });

  it('★종전 앞문의 숫자·문장 사본은 사라졌다★ (잣대가 두 벌로 돌아오면 깨진다)', () => {
    expect(SCREEN).not.toContain('pw.length < 6');
    expect(SCREEN).not.toContain("'비밀번호는 6자 이상이어야 합니다.'");
    expect(SCREEN).not.toContain("'비밀번호 확인이 일치하지 않습니다.'");
  });

  it('★placeholder 의 「6」 사본도 한 벌로 모였다★', () => {
    expect(SCREEN).toContain('placeholder={SIGNUP_PASSWORD_PLACEHOLDER}');
    expect(SCREEN).not.toContain('placeholder="6자 이상"');
    expect(SIGNUP_PASSWORD_PLACEHOLDER).toBe('6자 이상');
  });
});

/* ── ⑶ 어긋남 ────────────────────────────────────────────────────────── */

describe('어긋남 — 서버보다 느슨해지지 않는다', () => {
  it('서버 가입 라우트의 비밀번호 자릿수는 4다 (소스로 읽는다)', () => {
    expect(BACKEND_AUTH).toContain('if len(data.password or "") < 4:');
  });

  it('★화면 자릿수가 서버보다 느슨해지면 깨진다★ (서버가 조여도 깨진다)', () => {
    const m = BACKEND_AUTH.match(/if len\(data\.password or ""\) < (\d+):/);
    expect(m).not.toBeNull();
    const serverMin = Number(m![1]);
    expect(SIGNUP_PASSWORD_MIN_LEN).toBeGreaterThanOrEqual(serverMin);
  });

  it('★「재설정」 창의 한 벌과 ★일부러★ 다르다 — 합치면 고객이 보던 글자가 바뀐다★', () => {
    // 그쪽은 4자이고 문장도 다르다. 어느 쪽으로 맞출지는 사람이 정할 몫이다.
    expect(RESET_PASSWORD_SHORT).not.toBe(SIGNUP_PASSWORD_SHORT_NOTICE);
    expect(RESET_PASSWORD_MISMATCH).not.toBe(SIGNUP_PASSWORD_MISMATCH_NOTICE);
  });
});

/* ── ⑷ 안 건드린 것 ──────────────────────────────────────────────────── */

describe('안 건드린 것 — 이 조각으로 새로 막히는 가입은 0건이다', () => {
  it('이메일·휴대폰 줄은 그대로 선다', () => {
    expect(SCREEN).toContain('const emailNotice = emailFieldNotice(email);');
    expect(SCREEN).toContain('const phoneNotice = signupPhoneFieldNotice(phone);');
  });

  it('앞문 순서가 그대로다 (이름 → 아이디 → 이메일 → 휴대폰 → 비밀번호 → 확인 → 약관)', () => {
    const order = [
      "'이름을 입력하세요.'",
      "'아이디는 4자 이상이어야 합니다.'",
      "Alert.alert('이메일'",
      "Alert.alert('휴대폰 번호', phoneFault)",
      "Alert.alert('비밀번호', pwFault)",
      "Alert.alert('비밀번호 불일치', pwConfirmFault)",
      "'필수 약관에 동의하세요.'",
    ];
    let at = -1;
    for (const needle of order) {
      const i = SCREEN.indexOf(needle);
      expect(i, needle).toBeGreaterThan(at);
      at = i;
    }
  });

  it('서버로 보내는 값은 종전 그대로다 (0글자 바뀜)', () => {
    expect(SCREEN).toContain('password: pw,');
  });

  it('확인 칸 placeholder 는 0글자 바뀜이다', () => {
    expect(SCREEN).toContain('placeholder="다시 입력"');
  });
});
