import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SIGNUP_VERIFY_CODE_FAULT,
  SIGNUP_VERIFY_CODE_LEN,
  signupVerifyCodeDigits,
  signupVerifyCodeFieldNotice,
  signupVerifyCodeLooksIssued,
  signupVerifyConfirmEnabled,
} from './signupVerifyCodeRule';
import { RESET_SMS_CODE_FAULT, SMS_CODE_LEN } from './passwordResetForm';

/**
 * 폰 「회원가입」 휴대폰 본인인증 ★인증번호 칸★ 이 여섯 자를 0번 셌다
 * (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ`)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 종전 [확인] 을 눌렀던 토막 값이 이제 잠기는가 · 여섯 자는 0픽셀인가
 *   ⑵ ★화면 배선★ 그 줄이 칸 아래에 서고 [확인] 이 같은 한 벌로 잠기는가
 *   ⑶ ★어긋남★ 자릿수·문장이 서버(`auth.py`)·형제 SMS 칸·PC 가입 창과 같은가
 *   ⑷ ★안 건드린 것★ 재발송·번호 칸·인증완료 줄·서버로 보내는 값
 */

const here = (...p: string[]) => resolve(__dirname, ...p);
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8');

const SCREEN = read('..', '..', 'app', 'signup.tsx');
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
);
const PC_SIGNUP = read(
  '..', '..', '..', 'alpha-desktop', 'src', 'components', 'login', 'TrialSignupModal.tsx',
);
/** PC 가 2026-10-03 에 같은 이름으로 옮겨 둔 순수 한 벌 — 자릿수를 여기서 견준다. */
const PC_RULE = read(
  '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'signupVerifyCodeRule.ts',
);
const PC_RESET_RULE = read(
  '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'passwordResetCodeRule.ts',
);

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('signupVerifyConfirmEnabled — 종전 [확인] 을 눌렀던 값', () => {
  /** 종전 잠금은 `!code.trim()` 하나라 이 전부가 서버로 나갔다. */
  const WENT_TO_SERVER_BEFORE = ['1', '12', '123', '1234', '12345'];

  it.each(WENT_TO_SERVER_BEFORE)('«%s» 로는 이제 [확인] 이 잠긴다', (v) => {
    expect(signupVerifyConfirmEnabled(v, false)).toBe(false);
  });

  it.each(WENT_TO_SERVER_BEFORE)('«%s» 는 칸 아래에 한 줄이 선다', (v) => {
    expect(signupVerifyCodeFieldNotice(v)).toBe(SIGNUP_VERIFY_CODE_FAULT);
  });

  it('여섯 자 숫자는 ★종전 그대로★ 눌리고 줄은 0픽셀이다', () => {
    expect(signupVerifyConfirmEnabled('123456', false)).toBe(true);
    expect(signupVerifyCodeFieldNotice('123456')).toBeNull();
    expect(signupVerifyCodeLooksIssued('123456')).toBe(true);
  });

  it('맨 앞이 0 인 인증번호도 눌린다 — 서버는 `:06d` 로 낸다', () => {
    expect(signupVerifyConfirmEnabled('000123', false)).toBe(true);
    expect(signupVerifyCodeFieldNotice('000123')).toBeNull();
  });

  it('비워 둔 회는 말할 것이 0글자다 — 잠김은 종전 그대로', () => {
    expect(signupVerifyCodeFieldNotice('')).toBeNull();
    expect(signupVerifyCodeFieldNotice('   ')).toBeNull();
    expect(signupVerifyConfirmEnabled('', false)).toBe(false);
  });

  it('요청이 날아가 있는 중(`busy`)의 잠김은 0글자 바뀌지 않는다', () => {
    expect(signupVerifyConfirmEnabled('123456', true)).toBe(false);
  });

  it('전각 숫자 여섯 자는 ★서버가 맞다고 할 수 없는 꼴★ 이다', () => {
    expect(signupVerifyCodeLooksIssued('１２３４５６')).toBe(false);
    expect(signupVerifyConfirmEnabled('１２３４５６', false)).toBe(false);
    expect(signupVerifyCodeFieldNotice('１２３４５６')).toBe(SIGNUP_VERIFY_CODE_FAULT);
  });
});

describe('signupVerifyCodeDigits — 칸에 담기는 값', () => {
  it('숫자가 아닌 것은 담기지 않는다', () => {
    expect(signupVerifyCodeDigits('12-34 56')).toBe('123456');
    expect(signupVerifyCodeDigits('코드123456')).toBe('123456');
    expect(signupVerifyCodeDigits('１２３')).toBe('');
  });

  it('여섯 자를 넘기면 잘린다 — 일곱 자째는 아예 안 들어간다', () => {
    expect(signupVerifyCodeDigits('1234567')).toBe('123456');
    expect(signupVerifyCodeDigits('1234567890')).toBe('123456');
  });

  it('빈 값·공백은 빈 값이다', () => {
    expect(signupVerifyCodeDigits('')).toBe('');
    expect(signupVerifyCodeDigits('  ')).toBe('');
  });

  it('담긴 값은 ★항상★ 꼴 판정을 지날 수 있는 길이 이하다', () => {
    for (const raw of ['1', '12345', '123456', '1234567', 'abc', '０１２３４５']) {
      expect(signupVerifyCodeDigits(raw).length).toBeLessThanOrEqual(SIGNUP_VERIFY_CODE_LEN);
    }
  });
});

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('폰 가입 화면 배선 — 이 한 벌을 실제로 부르는가', () => {
  it('세 함수를 이 화면이 부른다', () => {
    // ★경로를 쪼개 적는다★ 통째로 적으면 `scripts/check_all.py` 「import 누락」이
    //   이 문자열을 ★이 파일의 import★ 로 읽어 깨진 경로로 센다(형제 시험과 같은 꼴).
    expect(SCREEN).toContain(`from '../src/${'lib'}/signupVerifyCodeRule'`);
    expect(SCREEN).toContain('signupVerifyCodeDigits');
    expect(SCREEN).toContain('signupVerifyCodeFieldNotice(code)');
    expect(SCREEN).toContain('signupVerifyConfirmEnabled(code, otpBusy)');
  });

  it('★종전 잠금 `!code.trim()` 이 화면에 0건이다★', () => {
    expect(SCREEN).not.toContain('!code.trim()');
  });

  it('칸이 담는 값이 이 한 벌을 지난다 — `onChangeText={setCode}` 가 0건이다', () => {
    expect(SCREEN).toContain('onChangeText={(next) => setCode(signupVerifyCodeDigits(next))}');
    expect(SCREEN).not.toContain('onChangeText={setCode}');
  });

  it('[확인] 의 `disabled` 와 흐린 style 이 ★같은 한 벌★ 을 본다', () => {
    expect(SCREEN).toContain('disabled={!verifyCodeConfirmEnabled}');
    expect(SCREEN).toContain('!verifyCodeConfirmEnabled && styles.verifyBtnOff');
  });

  it('칸 아래 줄은 ★칸이 열린 회에만★ 서고 이웃과 같은 style 이다(새 색 0개)', () => {
    expect(SCREEN).toContain('{verify.codeOpen && verifyCodeNotice ? (');
    expect(SCREEN).toContain('<Text style={styles.emailNoticeText}>{verifyCodeNotice}</Text>');
  });

  it('그 줄은 ★인증완료 줄보다 위★ 다 — 끝나지도 않은 것을 끝났다고 말하지 않는다', () => {
    expect(SCREEN.indexOf('{verifyCodeNotice}')).toBeLessThan(SCREEN.indexOf('{verify.doneText}'));
  });

  it('번호 칸 줄·인증완료 줄·재발송 버튼은 ★0글자 바뀌지 않았다★', () => {
    expect(SCREEN).toContain('{phoneNotice ? <Text style={styles.emailNoticeText}>{phoneNotice}</Text> : null}');
    expect(SCREEN).toContain('{verify.doneText !== null && <Text style={styles.verifyOkText}>{verify.doneText}</Text>}');
    expect(SCREEN).toContain('disabled={!verify.buttonEnabled}');
  });

  it('서버로 보내는 값은 ★0글자 바뀌지 않았다★ — `code` 를 그대로 싣는다', () => {
    expect(SCREEN).toContain('api.phoneVerifyConfirm(phone, code)');
  });
});

/* ── ⑶ 어긋남 — 서버·형제 칸·PC 가입 창 ───────────────────────────────── */

describe('어긋남 — 한 자리가 바뀌면 깨진다', () => {
  it('자릿수가 형제 SMS 칸과 ★같은 하나★ 다(새 숫자 0개)', () => {
    expect(SIGNUP_VERIFY_CODE_LEN).toBe(SMS_CODE_LEN);
    expect(SIGNUP_VERIFY_CODE_LEN).toBe(6);
  });

  it('문장이 형제 SMS 칸과 ★같은 글자★ 다(새 어휘 0단어)', () => {
    expect(SIGNUP_VERIFY_CODE_FAULT).toBe(RESET_SMS_CODE_FAULT);
    expect(SIGNUP_VERIFY_CODE_FAULT).toContain(`${SIGNUP_VERIFY_CODE_LEN}자리`);
  });

  it('★서버가 그 자릿수로 낸다★ `phone-verify/request` 의 생성 줄을 읽어 견준다', () => {
    // ★손박음 `1_000_000`·`06d` 는 더 없다★ 조각 `ᵈʳᵛ-ᵖʰᵛᶜᵈˢʰᵖ`(2026-10-16)가 그
    //   생성 줄을 `password_reset.RESET_CODE_LEN` 을 읽는 식으로 바꿨다(값은 종전과
    //   같다 — `10 ** 6 === 1_000_000`). 이 시험이 그 글자를 안 따라가 예약작업이
    //   매 2시간 빨강이었다 — ★자릿수를 세는 뜻은 그대로 두고 식만 따라간다★.
    expect(BACKEND_AUTH).toContain(
      'code = f"{secrets.randbelow(10 ** PHONE_VERIFY_CODE_LEN):0{PHONE_VERIFY_CODE_LEN}d}"',
    );
    expect(BACKEND_AUTH).toContain('RESET_CODE_LEN as PHONE_VERIFY_CODE_LEN');
    expect(10 ** SIGNUP_VERIFY_CODE_LEN).toBe(1_000_000);
  });

  it('★서버는 비교하기 전에 시도 횟수를 깎는다★ — 이 조각의 까닭이다', () => {
    const confirm = BACKEND_AUTH.slice(BACKEND_AUTH.indexOf('def phone_verify_confirm'));
    const bump = confirm.indexOf('pv.attempts = (pv.attempts or 0) + 1');
    const cmp = confirm.indexOf('verify_password(code, pv.code_hash)');
    expect(bump).toBeGreaterThan(-1);
    expect(cmp).toBeGreaterThan(bump);
    expect(confirm).toContain('if (pv.attempts or 0) >= 5:');
  });

  it('★막힌 뒤 빠져나갈 문에도 수가 걸려 있다★ — 재발송 60초·하루 5회', () => {
    const req = BACKEND_AUTH.slice(
      BACKEND_AUTH.indexOf('def phone_verify_request'),
      BACKEND_AUTH.indexOf('def phone_verify_confirm'),
    );
    expect(req).toContain('if day_count >= 5:');
    expect(req).toContain('< 60:');
  });

  it('PC 가입 창의 같은 칸이 ★같은 자릿수★ 로 잠근다 — 기기로 갈리지 않는다', () => {
    // ★글자가 아니라 ⟪같은 한 벌을 부르는가⟫ 로 센다★ 종전엔 PC 의 JSX 안에
    // `otpCode.length < 6`·`.slice(0, 6)` 이 손으로 박혀 있었고 이 줄이 그 토막을
    // 찾았다. 그 뒤 PC 도 같은 이름의 순수 한 벌로 옮겨가 ★잠금은 0글자 안 풀렸는데★
    // 이 줄만 빨개졌다(2026-10-07 전수 vitest · 조각 `drv-phnvitred2`).
    expect(PC_SIGNUP).toContain("from '../../lib/signupVerifyCodeRule'");
    expect(PC_SIGNUP).toContain('setOtpCode(signupVerifyCodeDigits(e.target.value))');
    expect(PC_SIGNUP).toContain('disabled={!signupVerifyConfirmEnabled(otpCode, otpBusy)}');
    // ★그 한 벌의 자릿수가 폰과 같은 수인가★ — PC 쪽 상수를 읽어 견준다.
    expect(PC_RULE).toContain('export const SIGNUP_VERIFY_CODE_LEN = RESET_CODE_LEN');
    expect(PC_RESET_RULE).toContain(
      `export const RESET_CODE_LEN = ${SIGNUP_VERIFY_CODE_LEN}`,
    );
  });

  it('두 기기의 placeholder 가 ★같은 글자★ 다', () => {
    expect(PC_SIGNUP).toContain('placeholder="인증번호 6자리"');
    expect(SCREEN).toContain('placeholder="인증번호 6자리"');
  });
});

/* ── ⑷ 안 건드린 것 ──────────────────────────────────────────────────── */

describe('안 건드린 것 — ⟪이 번호가 맞는가⟫ 는 모르고 말하지 않는다(§178)', () => {
  it('여섯 자면 ★틀린 번호여도★ 지나간다 — 맞는지는 서버만 안다', () => {
    expect(signupVerifyConfirmEnabled('999999', false)).toBe(true);
    expect(signupVerifyCodeFieldNotice('999999')).toBeNull();
  });

  it('이 한 벌은 「잠긴다」·「만료」·「초과」 를 한 글자도 말하지 않는다', () => {
    expect(SIGNUP_VERIFY_CODE_FAULT).not.toContain('잠깁니다');
    expect(SIGNUP_VERIFY_CODE_FAULT).not.toContain('만료');
    expect(SIGNUP_VERIFY_CODE_FAULT).not.toContain('초과');
  });
});
