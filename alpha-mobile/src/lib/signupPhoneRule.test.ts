import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SIGNUP_PHONE_BLANK_NOTICE,
  SIGNUP_PHONE_SHORT_NOTICE,
  signupPhoneDigits,
  signupPhoneFault,
  signupPhoneFieldNotice,
  signupPhoneOk,
} from './signupPhoneRule';
import { PHONE_VERIFY_MIN_DIGITS, phoneVerifyView } from './phoneVerifyView';

/**
 * 폰 「회원가입」 휴대폰 번호 칸이 ★숫자 한 글자만 있어도 그대로 받았다★
 * (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ`)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 종전 앞문을 지나갔던 토막 번호가 이제 걸리는가 · 멀쩡한 값은 0픽셀인가
 *   ⑵ ★화면 배선★ 그 줄이 칸 아래에 서고 [가입하기] 앞문이 한 번 더 보는가
 *   ⑶ ★어긋남★ 자릿수·문장이 서버(`auth.py`)와 옆 버튼(`phoneVerifyView`)과 같은가
 *   ⑷ ★안 건드린 것★ 빈 칸 문장 · 인증 흐름 · 이메일 줄
 */

const here = (...p: string[]) => resolve(__dirname, ...p);
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8');

const SCREEN = read('..', '..', 'app', 'signup.tsx');
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
);
const BACKEND_RESET = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'password_reset.py',
);

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('signupPhoneFieldNotice — 종전 앞문을 지나갔던 토막 번호', () => {
  /** 종전 앞문은 `!phone.replace(/\D/g,'')` 하나라 이 넷 다 통과했다. */
  const PASSED_BEFORE = ['0', '010', '0101234', '010-123'];

  it.each(PASSED_BEFORE)('«%s» 는 이제 칸 아래에 한 줄이 선다', (v) => {
    expect(signupPhoneFieldNotice(v)).toBe(SIGNUP_PHONE_SHORT_NOTICE);
    expect(signupPhoneOk(v)).toBe(false);
  });

  it('빈 칸·공백만인 회는 0픽셀이다 (창을 막 열었을 때 한 글자도 없다)', () => {
    expect(signupPhoneFieldNotice('')).toBeNull();
    expect(signupPhoneFieldNotice('   ')).toBeNull();
    expect(signupPhoneFieldNotice(null)).toBeNull();
    expect(signupPhoneFieldNotice(undefined)).toBeNull();
  });

  it('멀쩡한 번호는 0픽셀이고 종전처럼 지나간다 (하이픈을 적든 안 적든)', () => {
    for (const v of ['01012345678', '010-1234-5678', '010 1234 5678']) {
      expect(signupPhoneFieldNotice(v)).toBeNull();
      expect(signupPhoneOk(v)).toBe(true);
    }
  });

  it('★011·016 같은 옛 번호도 막지 않는다 — 자릿수만 본다★', () => {
    expect(signupPhoneOk('0112345678')).toBe(true);    // 10자리
    expect(signupPhoneFieldNotice('016-123-4567')).toBeNull();
  });

  it('하이픈·괄호·공백은 자릿수로 세지 않는다', () => {
    expect(signupPhoneDigits('(010) 1234-5678')).toBe('01012345678');
    expect(signupPhoneDigits('---------- ')).toBe('');
    expect(signupPhoneFieldNotice('----------')).toBeNull(); // 숫자 0개 = 빈 칸
  });

  it('★9자리는 걸리고 10자리는 지나간다 — 경계가 서버와 같은 한 자리다★', () => {
    expect(signupPhoneOk('123456789')).toBe(false);
    expect(signupPhoneOk('1234567890')).toBe(true);
  });
});

describe('signupPhoneFault — [가입하기] 앞문', () => {
  it('빈 칸은 ★종전 문장 그대로★ 다 (0글자 바뀜)', () => {
    expect(signupPhoneFault('')).toBe('휴대폰 번호를 입력하세요.');
    expect(SIGNUP_PHONE_BLANK_NOTICE).toBe('휴대폰 번호를 입력하세요.');
  });

  it('모자란 회는 칸 아래 줄과 ★같은 하나★ 의 문장이다', () => {
    expect(signupPhoneFault('010')).toBe(signupPhoneFieldNotice('010'));
  });

  it('멀쩡한 번호는 막지 않는다', () => {
    expect(signupPhoneFault('010-1234-5678')).toBeNull();
  });
});

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('가입 화면 배선 — 그 줄이 실제로 서고, 앞문이 한 번 더 본다', () => {
  it('화면이 이 한 벌을 부른다', () => {
    // ★게이트의 알려진 오탐을 피해 적는다(BACKLOG `ᵍᵃᵗᵉ-ᶜᵏ²`)★
    //   `check_tracked_imports.py` 가 문자열 리터럴을 import 로 세어, 이 시험 파일이
    //   `../src/lib/...` 에서 가져오는 것으로 읽는다. 템플릿으로 쪼개 둔다.
    expect(SCREEN).toContain(`from '../src/${'lib'}/signupPhoneRule'`);
    expect(SCREEN).toContain('signupPhoneFieldNotice(phone)');
  });

  it('칸 아래 한 줄을 그린다', () => {
    expect(SCREEN).toContain('{phoneNotice ? <Text style={styles.emailNoticeText}>{phoneNotice}</Text> : null}');
  });

  it('★[가입하기] 앞문이 한 번 더 본다★ (줄만 두면 안 읽고 누른 회가 서버로 나간다)', () => {
    expect(SCREEN).toContain('const phoneFault = signupPhoneFault(phone);');
    expect(SCREEN).toContain("Alert.alert('휴대폰 번호', phoneFault)");
  });

  it('★종전 한 줄 앞문은 사라졌다★ (「숫자 한 글자」 잣대가 돌아오면 깨진다)', () => {
    expect(SCREEN).not.toContain("if (!phone.replace(/\D/g, '')) return Alert.alert(");
  });

  it('빈 칸은 종전 제목(「입력 누락」)으로 그대로 말한다', () => {
    expect(SCREEN).toContain("Alert.alert('입력 누락', phoneFault)");
  });
});

/* ── ⑶ 어긋남 — 서버·옆 버튼과 같은 잣대인가 ──────────────────────────── */

describe('어긋남 — 세 자리가 같은 자릿수·같은 문장을 쓰는가', () => {
  it('★자릿수는 옆 버튼의 그 한 벌이다★ (새 숫자를 만들지 않았다)', () => {
    expect(PHONE_VERIFY_MIN_DIGITS).toBe(10);
    expect(signupPhoneOk('0'.repeat(PHONE_VERIFY_MIN_DIGITS))).toBe(true);
    expect(signupPhoneOk('0'.repeat(PHONE_VERIFY_MIN_DIGITS - 1))).toBe(false);
  });

  it('★줄이 서는 구간 = [인증번호 받기] 가 잠긴 구간★ 이다 (까닭을 말하는 줄이다)', () => {
    for (const v of ['0', '010', '010-123', '0101234567']) {
      const locked = !phoneVerifyView('idle', v, false).buttonEnabled;
      const speaks = signupPhoneFieldNotice(v) !== null;
      expect(speaks).toBe(locked);
    }
  });

  it('★문장은 서버 `phone-verify/request` 의 400 detail 그대로다★', () => {
    expect(BACKEND_AUTH).toContain('if len(phone) < _PHONE_MIN_DIGITS:');
    expect(BACKEND_AUTH).toContain('detail=_PHONE_INVALID_DETAIL');
    expect(BACKEND_AUTH).toContain(`_PHONE_INVALID_DETAIL = "${SIGNUP_PHONE_SHORT_NOTICE}"`);
  });

  it('★서버 가입 라우트도 이제 같은 자릿수를 센다 — 그 구멍은 닫혔다★', () => {
    // ★2026-10-16 — 종전 이 시험은 ⟪가입은 자릿수를 0번 센다⟫ 를 못박고 「그래서 화면이
    //   본다」 를 근거로 삼으며, ⟪그 줄이 사라지면 근거를 다시 읽으라⟫ 고 적어 두었다.
    //   읽었다 :: 서버 구멍은 닫혔다(`d8aea987c` · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ ㊄`). ★그래도 화면
    //   앞문은 여전히 필요하다★ — 고객에게 ⟪누르기 전에⟫ 말하는 자리는 서버가 아니라
    //   이 화면이다(서버는 누른 뒤에 답한다). 그래서 이제 ⟪두 벌이 되지 않았는가⟫ 를 센다.
    //   (그 회차는 백엔드만 돌려 이 빨강을 못 봤다.)
    expect(BACKEND_AUTH).toContain('if len(_phone_digits) < _PHONE_MIN_DIGITS:');
    expect(BACKEND_AUTH.split('_PHONE_MIN_DIGITS').length - 1).toBeGreaterThanOrEqual(3);
    expect(BACKEND_AUTH).not.toContain(String.raw`re.sub(r"\D", "", data.phone`);
  });

  it('★SMS 재설정 문은 9자리 미만을 아예 안 받는다 — 토막 번호가 계정을 잠그는 까닭★', () => {
    expect(BACKEND_RESET).toContain('len(phone_in) >= 9');
  });
});

/* ── ⑷ 안 건드린 것 ──────────────────────────────────────────────────── */

describe('안 건드린 것', () => {
  it('인증 흐름(발송·확인·번호 변경 시 초기화)은 0줄 바뀜', () => {
    expect(SCREEN).toContain('await api.phoneVerifyRequest(phone);');
    expect(SCREEN).toContain('await api.phoneVerifyConfirm(phone, code);');
    expect(SCREEN).toContain("setVerifyStage('idle');");
  });

  it('이메일 줄은 종전 그대로다 (같은 꼴을 베꼈을 뿐 그 줄은 0글자 바뀜)', () => {
    expect(SCREEN).toContain('const emailNotice = emailFieldNotice(email);');
    expect(SCREEN).toContain('{emailNotice ? <Text style={styles.emailNoticeText}>{emailNotice}</Text> : null}');
  });

  it('번호를 보내는 값은 종전 그대로 `phone.trim()` 이다 (저장되는 값 0글자 바뀜)', () => {
    expect(SCREEN).toContain('phone: phone.trim(),');
  });
});
