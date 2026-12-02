// 폰 「회원가입」 휴대폰 인증번호 ★[재발송] 쿨다운★ — 조각 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈᵐᵇ`
//
// ★종전★ 이 단추를 잠그는 것은 `phoneVerifyView(stage, phone, busy)` 하나였고 그
// 한 벌에 쿨다운 칸이 ★0개★ 였다 — `busy` 는 요청이 ⟪날아가 있는 동안만⟫ 참이라
// 응답이 오는 그 순간부터 단추가 다시 눌렸다. 60초 안에 누른 회는 한 통도 안 나간
// 429 이고, 넘겨 누른 회는 ⟪하루 다섯⟫ 중 하나를 깎는다 — 다섯이 차면 ★그날 가입을
// 못 한다★(`alpha-backend/app/api/routes/auth.py:753`·`:759`).
//
// 여기서 지키는 것 ::
//   ⑴ 수를 지어내지 않는다 — 서버의 `resend_after` 를 읽고, 없으면 60으로만 떨어진다
//   ⑵ 괄호 토막이 형제(비밀번호 재설정)·PC 가입 창과 ★글자까지 같다★
//   ⑶ 잠기는 것은 [재발송] 하나뿐이고 [인증번호 받기] 앞문은 종전 그대로다
//   ⑷ 화면이 그 셋을 실제로 배선했다 (`app/signup.tsx`)
//   ⑸ 쿨다운 글자가 번호 칸을 제 내용보다 좁게 깎지 않는다 (쟀다)
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIGNUP_RESEND_NOUN,
  signupResendCooldownSec,
  signupResendLabel,
  signupResendReady,
} from './signupPhoneResend';
import { SMS_RESEND_COOLDOWN_SEC, resendLabel, resendReady } from './passwordResetForm';
import { phoneVerifyView } from './phoneVerifyView';
import {
  PHONE_VERIFY_ROW_METRICS,
  phoneVerifyInputInnerWidth,
  phoneVerifyNeededWidth,
  phoneVerifyRowLayout,
} from './phoneVerifyRowLayout';

const SCREEN = readFileSync(join(__dirname, '..', '..', 'app', 'signup.tsx'), 'utf-8');

describe('signupResendCooldownSec — 서버가 말해 준 초를 쓴다', () => {
  it('★`resend_after` 를 그대로 읽는다★', () => {
    expect(signupResendCooldownSec({ ok: true, resend_after: 60 })).toBe(60);
    expect(signupResendCooldownSec({ ok: true, resend_after: 30 })).toBe(30);
  });

  it('★소수는 올림이다 — 「0초 후 가능」 이라 적으면서 잠겨 있지 않게★', () => {
    expect(signupResendCooldownSec({ resend_after: 12.1 })).toBe(13);
  });

  it('★문자로 와도 읽는다(프록시가 꼴을 바꾼 회)★', () => {
    expect(signupResendCooldownSec({ resend_after: '45' })).toBe(45);
  });

  it('★칸이 없으면 지어내지 않고 이 앱이 쓰는 값으로 떨어진다★', () => {
    expect(signupResendCooldownSec({ ok: true })).toBe(SMS_RESEND_COOLDOWN_SEC);
    expect(signupResendCooldownSec(null)).toBe(SMS_RESEND_COOLDOWN_SEC);
    expect(signupResendCooldownSec(undefined)).toBe(SMS_RESEND_COOLDOWN_SEC);
  });

  it('★0·음수·쓰레기로는 떨어지지 않는다 — 0 이면 고치려던 것이 그대로다★', () => {
    for (const bad of [0, -1, 'soon', NaN, {}, []]) {
      expect(signupResendCooldownSec({ resend_after: bad })).toBe(SMS_RESEND_COOLDOWN_SEC);
    }
  });

  it('★그 바닥값은 백엔드가 가진 60초다★', () => {
    expect(SMS_RESEND_COOLDOWN_SEC).toBe(60);
  });
});

describe('signupResendLabel — 괄호 토막은 형제 글자 그대로', () => {
  it('★낱말은 종전 단추의 것 그대로다(새 어휘 0글자)★', () => {
    expect(SIGNUP_RESEND_NOUN).toBe('재발송');
    expect(signupResendLabel(0)).toBe('재발송');
  });

  it('★괄호 토막을 형제의 ⟪출력에서⟫ 읽어 견준다 — 두 자리가 따로 못 흐른다★', () => {
    for (const sec of [1, 7, 60]) {
      const sibling = resendLabel('인증번호', sec); // 「인증번호 재전송 (N초 후 가능)」
      const bracket = sibling.slice(sibling.indexOf(' ('));
      expect(signupResendLabel(sec)).toBe(`${SIGNUP_RESEND_NOUN}${bracket}`);
    }
  });

  it('★남은 초는 올림이다★', () => {
    expect(signupResendLabel(0.2)).toBe('재발송 (1초 후 가능)');
  });

  it('★0 이하·숫자가 아니면 괄호를 안 붙인다(거짓을 안 적는다)★', () => {
    expect(signupResendLabel(-3)).toBe('재발송');
    expect(signupResendLabel(NaN)).toBe('재발송');
  });
});

describe('signupResendReady — 판정은 형제 그 한 벌이다', () => {
  it('★새 판정 0줄 — 형제와 모든 입력에서 같은 답★', () => {
    for (const sec of [-1, 0, 0.5, 1, 60, NaN]) {
      for (const busy of [true, false]) {
        expect(signupResendReady(sec, busy)).toBe(resendReady(sec, busy));
      }
    }
  });

  it('★쿨다운이 남았거나 보내는 중이면 못 누른다★', () => {
    expect(signupResendReady(1, false)).toBe(false);
    expect(signupResendReady(0, true)).toBe(false);
    expect(signupResendReady(0, false)).toBe(true);
  });
});

describe('phoneVerifyView — 그 셋이 한 벌 안에서 맞물린다', () => {
  const PHONE = '01012345678';

  it('★보낸 뒤 쿨다운 동안 [재발송] 이 잠기고 남은 초를 적는다(종전 0글자)★', () => {
    const v = phoneVerifyView('sent', PHONE, false, 42);
    expect(v.buttonLabel).toBe('재발송 (42초 후 가능)');
    expect(v.buttonEnabled).toBe(false);
  });

  it('★0 이 되면 다시 눌리고 글자도 돌아온다★', () => {
    const v = phoneVerifyView('sent', PHONE, false, 0);
    expect(v.buttonLabel).toBe('재발송');
    expect(v.buttonEnabled).toBe(true);
  });

  it('★아직 한 통도 안 보낸 앞문은 종전 그대로다 — 우리가 닫지 않는다★', () => {
    const v = phoneVerifyView('idle', PHONE, false, 60);
    expect(v.buttonLabel).toBe('인증번호 받기');
    expect(v.buttonEnabled).toBe(true);
  });

  it('★인증이 끝난 회는 종전 그대로 「인증완료」 이고 잠겨 있다★', () => {
    const v = phoneVerifyView('verified', PHONE, false, 60);
    expect(v.buttonLabel).toBe('인증완료');
    expect(v.buttonEnabled).toBe(false);
  });

  it('★이 칸을 안 주는 종전 호출은 한 글자도 안 바뀐다★', () => {
    for (const stage of ['idle', 'sent', 'verified'] as const) {
      for (const busy of [true, false]) {
        expect(phoneVerifyView(stage, PHONE, busy)).toEqual(
          phoneVerifyView(stage, PHONE, busy, 0),
        );
      }
    }
    expect(phoneVerifyView('sent', PHONE, false).buttonLabel).toBe('재발송');
  });

  it('★쿨다운은 ⟪더⟫ 막지 않는다 — 인증번호 칸은 그대로 열려 있다★', () => {
    expect(phoneVerifyView('sent', PHONE, false, 60).codeOpen).toBe(true);
  });

  it('★짧은 번호는 종전 그대로 못 누른다(쿨다운과 무관하게)★', () => {
    expect(phoneVerifyView('idle', '010', false, 0).buttonEnabled).toBe(false);
  });
});

describe('app/signup.tsx — 화면이 실제로 그 셋을 배선했다', () => {
  it('★남은 초를 들고 있고 1초마다 줄인다★', () => {
    expect(SCREEN).toContain('const [resendLeft, setResendLeft] = useState(0)');
    expect(SCREEN).toContain('setResendLeft((v) => (v > 0 ? v - 1 : 0))');
  });

  it('★그 초를 한 벌에 넘겨 단추 글자·잠금이 같은 답을 본다★', () => {
    expect(SCREEN).toContain('phoneVerifyView(verifyStage, phone, otpBusy, resendLeft)');
    expect(SCREEN).toContain('disabled={!verify.buttonEnabled}');
    expect(SCREEN).toContain('{verify.buttonLabel}');
  });

  it('★서버가 준 초를 심는다 — 상수를 박지 않았다★', () => {
    expect(SCREEN).toContain('const res = await api.phoneVerifyRequest(phone)');
    expect(SCREEN).toContain('setResendLeft(signupResendCooldownSec(res))');
  });

  it('★손잡이 첫 줄이 같은 판정으로 막는다 — 잠긴 단추가 한 통도 안 보낸다★', () => {
    expect(SCREEN).toContain(
      "if (verifyStage === 'sent' && !signupResendReady(resendLeft, otpBusy)) return;",
    );
  });

  it('★번호를 고치면 쿨다운을 걷는다 — 서버의 60초는 ⟪그 번호⟫ 에 걸린 것이다★', () => {
    const onChange = SCREEN.slice(SCREEN.indexOf('const onChangePhone'));
    const body = onChange.slice(0, onChange.indexOf('\n  };'));
    expect(body).toContain('setResendLeft(0)');
  });

  it('★[확인]·[가입하기] 는 한 줄도 안 건드렸다 — 잠기는 것은 [재발송] 뿐★', () => {
    expect(SCREEN).toContain('disabled={!verifyCodeConfirmEnabled}');
    expect(SCREEN).not.toContain('resendLeft > 0 && styles');
  });
});

describe('쿨다운 글자가 번호 칸을 제 내용보다 좁게 깎지 않는다 (쟀다 · 2026-10-08)', () => {
  const CD = PHONE_VERIFY_ROW_METRICS.resendCountdownLabelWidth;

  it('★그 글자가 이제 가장 넓다★', () => {
    expect(CD).toBeGreaterThan(PHONE_VERIFY_ROW_METRICS.buttonLabelWidth);
  });

  it('★종전 폭으로 재면 「버틴다」 고 잘못 세는 자리가 있다 — 그 셋을 쟀다★', () => {
    for (const [w, scale] of [
      [360, 1.3],
      [390, 1.45],
      [430, 1.6],
    ] as const) {
      expect(phoneVerifyRowLayout(w, scale)).toBe('row'); // 종전 판정
      expect(phoneVerifyInputInnerWidth(w, scale, CD)).toBeLessThan(
        phoneVerifyNeededWidth(scale),
      ); // 쿨다운 글자로는 모자란다
      expect(phoneVerifyRowLayout(w, scale, CD)).toBe('stack'); // 그래서 내린다
    }
  });

  it('★100% 는 가장 좁은 폰에서도 한 줄로 버틴다 — 없던 문제를 만들지 않는다★', () => {
    expect(phoneVerifyInputInnerWidth(360, 1, CD)).toBeGreaterThan(phoneVerifyNeededWidth(1));
    expect(phoneVerifyRowLayout(360, 1, CD)).toBe('row');
  });

  it('★화면이 ⟪보낸 뒤⟫ 구간에만 그 폭으로 잰다★', () => {
    expect(SCREEN).toContain('PHONE_VERIFY_ROW_METRICS.resendCountdownLabelWidth');
    expect(SCREEN).toContain("verifyStage === 'sent'");
  });
});
