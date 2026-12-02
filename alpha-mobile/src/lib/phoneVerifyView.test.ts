import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  phoneVerifyView,
  isPhoneVerifyRequiredFailure,
  PHONE_VERIFY_MIN_DIGITS,
  PHONE_VERIFY_CONFIRM_LABEL,
  PHONE_VERIFY_REQUIRED_ACTION_TEXT,
} from './phoneVerifyView';

const SIGNUP_SCREEN = readFileSync(join(__dirname, '..', '..', 'app', 'signup.tsx'), 'utf-8');

/**
 * 이 시험이 지키는 것 — 「SMS 키가 켜진 배포에서 폰 고객이 가입할 수 있다」.
 * 막던 자리는 `alpha-backend/app/api/routes/auth.py:147` 의 403 이고, 그 문을
 * 지나는 길은 `phone-verify/request` → `/confirm` 뿐이다(폰에는 0곳이었다).
 */
describe('phoneVerifyView — 버튼 이름 세 개', () => {
  it('처음에는 [인증번호 받기] 다', () => {
    expect(phoneVerifyView('idle', '01012345678', false).buttonLabel).toBe('인증번호 받기');
  });

  it('보낸 뒤에는 [재발송] 이고 인증번호 칸이 열린다', () => {
    const v = phoneVerifyView('sent', '01012345678', false);
    expect(v.buttonLabel).toBe('재발송');
    expect(v.codeOpen).toBe(true);
  });

  it('끝나면 [인증완료] 이고 더 못 누른다', () => {
    const v = phoneVerifyView('verified', '01012345678', false);
    expect(v.buttonLabel).toBe('인증완료');
    expect(v.buttonEnabled).toBe(false);
  });
});

describe('phoneVerifyView — 누를 수 있는 회', () => {
  it(`숫자 ${PHONE_VERIFY_MIN_DIGITS}자리부터 누를 수 있다 (PC 가입 창과 같은 값)`, () => {
    expect(phoneVerifyView('idle', '010123456', false).buttonEnabled).toBe(false); // 9자리
    expect(phoneVerifyView('idle', '0101234567', false).buttonEnabled).toBe(true); // 10자리
  });

  it('하이픈·공백은 자릿수에서 안 센다 — 고객이 적은 그대로 받는다', () => {
    expect(phoneVerifyView('idle', '010-1234-5678', false).buttonEnabled).toBe(true);
    expect(phoneVerifyView('idle', '010 1234 5678', false).buttonEnabled).toBe(true);
    expect(phoneVerifyView('idle', '---------------', false).buttonEnabled).toBe(false);
  });

  it('요청이 날아가 있는 중에는 두 번 못 누른다', () => {
    expect(phoneVerifyView('idle', '01012345678', true).buttonEnabled).toBe(false);
  });

  it('빈 칸·null 도 죽지 않는다', () => {
    expect(phoneVerifyView('idle', '', false).buttonEnabled).toBe(false);
    expect(phoneVerifyView('idle', undefined as unknown as string, false).buttonEnabled).toBe(false);
  });
});

describe('phoneVerifyView — 끝나지 않은 인증을 끝난 것처럼 말하지 않는다(§178)', () => {
  it('idle·sent 에는 완료 줄이 없다', () => {
    expect(phoneVerifyView('idle', '01012345678', false).doneText).toBeNull();
    expect(phoneVerifyView('sent', '01012345678', false).doneText).toBeNull();
  });

  it('verified 에만 완료 줄이 있다', () => {
    expect(phoneVerifyView('verified', '01012345678', false).doneText).toContain('본인인증 완료');
  });

  it('보내지 않았으면 인증번호 칸을 열지 않는다', () => {
    expect(phoneVerifyView('idle', '01012345678', false).codeOpen).toBe(false);
    expect(phoneVerifyView('verified', '01012345678', false).codeOpen).toBe(false);
  });
});

describe('isPhoneVerifyRequiredFailure — 403 을 알아보고 있는 버튼을 가리킨다', () => {
  it('백엔드가 실제로 보내는 그 문장을 알아본다', () => {
    // `auth.py:147` 의 detail 원문.
    expect(isPhoneVerifyRequiredFailure('휴대폰 본인인증을 먼저 완료해주세요.', 403)).toBe(true);
  });

  it('공백이 달라도 알아본다 — 백엔드가 띄어쓰기를 고칠 수 있다', () => {
    expect(isPhoneVerifyRequiredFailure('휴대폰본인인증을 먼저 완료해주세요', 403)).toBe(true);
  });

  it('문장이 바뀌어도 403 + 「본인인증」 이면 알아본다', () => {
    expect(isPhoneVerifyRequiredFailure('본인인증이 필요합니다', 403)).toBe(true);
  });

  it('상태코드를 못 받은 회도 문장으로 알아본다', () => {
    expect(isPhoneVerifyRequiredFailure('휴대폰 본인인증을 먼저 완료해주세요.', null)).toBe(true);
  });

  it('★다른 실패에는 안 붙는다★ — 엉뚱한 안내는 고객을 헤매게 한다', () => {
    expect(isPhoneVerifyRequiredFailure('이미 사용 중인 아이디입니다', 400)).toBe(false);
    expect(isPhoneVerifyRequiredFailure('가입 실패 (HTTP 500)', 500)).toBe(false);
    expect(isPhoneVerifyRequiredFailure('', 403)).toBe(false);
    expect(isPhoneVerifyRequiredFailure(null, 403)).toBe(false);
    expect(isPhoneVerifyRequiredFailure(undefined, undefined)).toBe(false);
    // 403 이라도 본인인증과 무관한 거절에는 안 붙인다.
    expect(isPhoneVerifyRequiredFailure('접근 권한이 없습니다', 403)).toBe(false);
  });
});

describe('30분 지나 403 을 또 만나도 가리킨 버튼이 실제로 눌린다(2026-10-24, 조각 ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ ㊁)', () => {
  it('되돌리지 않으면 verified 상태에서 버튼이 영원히 잠겨 있다 — 되돌려야 하는 이유', () => {
    // 인증을 끝낸 뒤 30분을 넘기면 서버는 또 403 을 내지만, 화면의 verifyStage 는
    // 여전히 'verified' 다 — 이 상태로는 버튼이 안 눌린다(지금 겪는 결함 그 자체).
    expect(phoneVerifyView('verified', '01012345678', false).buttonEnabled).toBe(false);
  });

  it("'idle' 로 되돌리면(onChangePhone 과 같은 리셋) 같은 번호로 다시 누를 수 있다", () => {
    const reopened = phoneVerifyView('idle', '01012345678', false, 0);
    expect(reopened.buttonEnabled).toBe(true);
    expect(reopened.codeOpen).toBe(false);
    expect(reopened.doneText).toBeNull();
  });

  it('signup.tsx 의 403 분기가 실제로 그 네 칸을 되돌린다 — 안내가 가리킨 버튼이 눌리게', () => {
    const branch = SIGNUP_SCREEN.slice(SIGNUP_SCREEN.indexOf('isPhoneVerifyRequiredFailure(msg'));
    const body = branch.slice(0, branch.indexOf('Alert.alert(view.title'));
    expect(body).toContain("setVerifyStage('idle');");
    expect(body).toContain("setCode('');");
    expect(body).toContain("setVerifyErr('');");
    expect(body).toContain('setResendLeft(0);');
  });
});

describe('안내 문장은 있는 것만 가리킨다', () => {
  it('폰 화면에 실재하는 버튼 이름을 쓴다', () => {
    expect(PHONE_VERIFY_REQUIRED_ACTION_TEXT).toContain('인증번호 받기');
  });

  it('인증번호 칸 옆 버튼 이름이 있다', () => {
    expect(PHONE_VERIFY_CONFIRM_LABEL).toBe('확인');
  });
});
