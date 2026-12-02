// 폰 「비밀번호 찾기」 › ★기본 탭인 「휴대폰」★ 번호 칸이 ⟪누르기 전에⟫ 말하는가.
//
// ★왜 이 시험이 있는가★ 이 조각이 고친 것은 «판정» 이 아니라 «언제 읽히는가» 다.
// 글자는 한 자도 안 바뀌었다(`RESET_PHONE_FAULT`) — 종전에는 [인증번호 받기] 를
// ★누른 뒤★ 에만 읽혔고, 번호를 덜 적은 고객은 그 말을 «내 계정은 다른 번호인가»
// 로 읽고 돌아섰다. 그런데 이 탭은 enumeration 방지 때문에 ⟪맞았는지⟫ 를 영원히
// 말할 수 없는 탭이고(`password_reset.py` `_GENERIC_PHONE_REQUEST_MESSAGE`),
// 무료체험 가입은 이메일이 ★선택★ 이라 옆 탭(이메일)이 ★없는 고객★ 이 있다.
//
// 그래서 순수 함수만으로는 모자라다 — ★화면이 그 함수를 부르는가★ 를 소스로 센다.
// (PC 는 2026-10-03 `408b51b77` 이 같은 자리를 먼저 세웠다. 이 시험이 그 원문을
//  읽어 ★자릿수와 글자가 갈리지 않았는가★ 를 못 박는다.)

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  resetPhoneFieldNotice,
  phoneRequestFault,
  phoneDigits,
  PHONE_MIN_DIGITS,
  RESET_PHONE_FAULT,
  RESET_USERNAME_FAULT,
} from './passwordResetForm';
import { PHONE_VERIFY_MIN_DIGITS } from './phoneVerifyView';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const PC_RULE = read('../../../alpha-desktop/src/lib/passwordResetPhoneRule.ts');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');

describe('resetPhoneFieldNotice — 비워 둔 회는 0픽셀이다', () => {
  it('빈 칸·화면을 막 연 회는 한 글자도 없다', () => {
    expect(resetPhoneFieldNotice('')).toBeNull();
  });

  it('숫자가 0개인 회도 0픽셀이다 — 그 회는 앞문의 몫이다', () => {
    // 칸이 `[^0-9-]` 를 털어내므로 고객이 남길 수 있는 비숫자는 하이픈이다.
    expect(resetPhoneFieldNotice('-')).toBeNull();
    expect(resetPhoneFieldNotice('---')).toBeNull();
    expect(resetPhoneFieldNotice('   ')).toBeNull();
  });
});

describe('resetPhoneFieldNotice — 모자란 자릿수에만 선다', () => {
  it('★「010」 세 글자★ 는 말해 준다 — 종전엔 그대로 서버로 나갔다', () => {
    expect(resetPhoneFieldNotice('010')).toBe(RESET_PHONE_FAULT);
  });

  it('덜 적은 번호 전부에 선다(1~8자리)', () => {
    for (const v of ['0', '01', '010', '0101', '010123', '010-123', '01012345']) {
      expect(phoneDigits(v).length).toBeLessThan(PHONE_MIN_DIGITS);
      expect(resetPhoneFieldNotice(v)).toBe(RESET_PHONE_FAULT);
    }
  });

  it('★9자리부터는 종전과 같이 지나간다★ — 옛 회원을 막지 않는다', () => {
    expect(resetPhoneFieldNotice('021234567')).toBeNull();
    expect(resetPhoneFieldNotice('02-123-4567')).toBeNull();
    expect(resetPhoneFieldNotice('01012345678')).toBeNull();
    expect(resetPhoneFieldNotice('010-1234-5678')).toBeNull();
  });

  it('하이픈은 자릿수로 세지 않는다 — 서버 `_digits` 와 같은 눈이다', () => {
    // 글자 수는 10 인데 ★숫자는 8★ 이라 선다(종전 앞문·서버 `_digits` 와 같은 눈이다).
    expect(phoneDigits('010-1234-5')).toHaveLength(8);
    expect(resetPhoneFieldNotice('010-1234-5')).toBe(RESET_PHONE_FAULT);
    // 거꾸로 — 글자 수 17 에 ★숫자는 9★ 라 지나간다.
    expect(phoneDigits('0-1-0-1-2-3-4-5-6')).toHaveLength(9);
    expect(resetPhoneFieldNotice('0-1-0-1-2-3-4-5-6')).toBeNull();
  });

  it('★형식(011·016·02)은 보지 않는다★ 자릿수 하나다', () => {
    expect(resetPhoneFieldNotice('0111234567')).toBeNull();
    expect(resetPhoneFieldNotice('0161234567')).toBeNull();
    expect(resetPhoneFieldNotice('123456789')).toBeNull();
  });
});

describe('글자는 앞문과 ★같은 하나★ 다 — 같은 사정에 두 말을 하지 않는다', () => {
  it('아이디가 있는 회의 앞문 글자와 칸 아래 줄이 같다', () => {
    for (const v of ['010', '0101234', '010-123']) {
      expect(phoneRequestFault('hong', v)).toBe(resetPhoneFieldNotice(v));
    }
  });

  it('★아이디가 먼저다 — 순서는 종전 그대로★', () => {
    expect(phoneRequestFault('', '010')).toBe(RESET_USERNAME_FAULT);
    expect(phoneRequestFault('  ', '')).toBe(RESET_USERNAME_FAULT);
  });

  it('★빈 칸을 누른 회는 종전 그대로★ 아이디 → 번호 순으로 말한다', () => {
    expect(resetPhoneFieldNotice('')).toBeNull();
    expect(phoneRequestFault('hong', '')).toBe(RESET_PHONE_FAULT);
  });
});

describe('배선 — 화면이 그 함수를 실제로 부른다', () => {
  it('화면이 번호 칸의 값으로 그 줄을 셈한다', () => {
    expect(SCREEN).toContain('resetPhoneFieldNotice,');
    expect(SCREEN).toContain('const phoneNotice = resetPhoneFieldNotice(phone);');
  });

  it('★그 줄은 번호 칸 바로 아래이고 [인증번호 받기] 보다 위다★', () => {
    const field = SCREEN.indexOf('keyboardType="phone-pad"');
    const line = SCREEN.indexOf('{phoneNotice ?');
    // ★주석이 아니라 «그려지는 글자» 를 센다★ 위 머리주석이 같은 낱말을 적고 있다.
    const button = SCREEN.indexOf('>인증번호 받기<');
    expect(field).toBeGreaterThan(0);
    expect(line).toBeGreaterThan(field);
    expect(button).toBeGreaterThan(line);
  });

  it('★그 줄이 서 있는 동안 [인증번호 받기] 가 잠긴다(종전엔 언제나 눌렸다)★', () => {
    expect(SCREEN).toContain('disabled={loading || !!phoneNotice}');
    expect(SCREEN).toContain('(loading || !!phoneNotice) && styles.primaryBtnDisabled');
    // 종전 모양이 남아 있으면 둘 중 하나만 고쳐진 것이다.
    const at = SCREEN.indexOf('onPress={onPhoneRequest}');
    expect(at).toBeGreaterThan(0);
    const open = SCREEN.lastIndexOf('<TouchableOpacity', at);
    expect(SCREEN.slice(open, at)).not.toContain('loading && styles.primaryBtnDisabled');
  });

  it('새 색·새 한 벌을 안 지었다 — 가입 화면과 같은 글자꼴 한 벌이다', () => {
    expect(SCREEN).toContain('{phoneNotice ? <Text style={styles.emailNoticeText}>{phoneNotice}</Text> : null}');
  });

  it('★앞문은 그대로 남아 있다★ 잠금이 풀리는 길이 늘어도 말없이 나가지 않는다', () => {
    expect(SCREEN).toContain('const fault = phoneRequestFault(username, phone);');
  });

  it('★이메일 탭은 0줄 바뀜★ 그 칸의 줄과 잠금이 종전 그대로다', () => {
    expect(SCREEN).toContain('const emailNotice = resetEmailFieldNotice(email);');
    expect(SCREEN).toContain('disabled={loading || !!emailNotice}');
  });

  it('★enumeration 방지는 한 줄도 안 건드렸다★ 단계 넘김·안내가 그대로다', () => {
    expect(SCREEN).toContain("setPhoneStage('confirm')");
    expect(SCREEN).toContain('passwordResetSmsSentNote');
  });
});

describe('어긋남 — 자릿수와 글자가 세 자리에서 같은가', () => {
  it('★자릿수는 백엔드에서 왔다★ 두 라우트가 똑같은 수로 가른다', () => {
    expect(PHONE_MIN_DIGITS).toBe(9);
    // ★숫자 `9` 를 세지 않는다 — 백엔드가 그 수에 ⟪이름⟫ 을 붙였다(2026-10-17)★
    //   종전에는 `len(phone_in) >= 9` 가 ★두 줄★ 있는지를 셌다. 그런데 그 뒤
    //   `ᵈʳᵛ-ʳˢᵗᵖʰˢʰᵖ`·`6bbfe9012` 가 두 라우트의 앞문을 ★같은 함수 하나★
    //   (`_reset_phone_fault`)로 모으고 수를 `RESET_PHONE_MIN_DIGITS` 로 뽑았다 —
    //   ⟪대칭⟫ 은 깨진 것이 아니라 ★더 세졌다⟫(갈라질 자리가 0곳이 됐다).
    //   그래서 ⟪글자 `9`⟫ 가 아니라 ⟪그 한 벌을 둘 다 부르는가⟫ 를 센다.
    const m = BACKEND.match(/RESET_PHONE_MIN_DIGITS = (\d+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(PHONE_MIN_DIGITS);
    // ①요청·②확인 ★둘 다★ 그 한 벌을 부른다. 한쪽이 빠지면 여기가 빨개진다.
    const calls = BACKEND.match(/_reset_phone_fault\(username, data\.phone\)/g) ?? [];
    expect(calls.length).toBe(2);
    // 그 한 벌이 재는 것이 ⟪그 이름의 수⟫ 임을 못 박는다(상수만 남고 판정이
    //   딴 수로 갈리면 여기가 빨개진다).
    expect(BACKEND).toContain('if len(_digits(phone)) < RESET_PHONE_MIN_DIGITS:');
  });

  it('PC 형제와 자릿수가 같다', () => {
    const m = PC_RULE.match(/RESET_PHONE_MIN_DIGITS = (\d+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(PHONE_MIN_DIGITS);
  });

  it('PC 형제와 ★글자까지★ 같다 — 같은 고객이 두 기기를 번갈아 쓴다', () => {
    expect(PC_RULE).toContain(`RESET_PHONE_FAULT = '${RESET_PHONE_FAULT}'`);
  });

  it('★가입 칸의 10 을 들이지 않았다★ 9자리로 박힌 옛 회원이 이 화면의 고객이다', () => {
    expect(PHONE_VERIFY_MIN_DIGITS).toBe(10);
    expect(PHONE_MIN_DIGITS).toBeLessThan(PHONE_VERIFY_MIN_DIGITS);
    // 가입 칸이 막는 9자리 번호는 ★이 화면에서는 지나가야 한다★
    expect(resetPhoneFieldNotice('021234567')).toBeNull();
  });

  it('PC 도 같은 자리를 둘 다 갖고 있다(칸 아래 줄 · 단추 잠금)', () => {
    const PC_MODAL = read('../../../alpha-desktop/src/components/login/PasswordResetModal.tsx');
    expect(PC_MODAL).toContain('passwordResetPhoneFieldNotice(phone)');
    expect(PC_MODAL).toContain("submitButton('인증번호 받기', phoneFieldNotice !== null)");
  });
});
