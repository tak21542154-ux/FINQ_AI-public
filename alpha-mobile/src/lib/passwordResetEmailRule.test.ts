import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RESET_EMAIL_FAULT,
  RESET_EMAIL_WHY_NOTICE,
  resetEmailFieldNotice,
  resetRequestFault,
} from './passwordResetForm';
import {
  EMAIL_MAX_LEN,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  EMAIL_WHY_SIGNUP_NOTICE,
  emailOk,
} from './emailRule';

/**
 * 폰 「비밀번호 찾기」 › 이메일 갈래가 ★꼴이 틀린 주소를 말없이 받았다★
 * (2026-10-03 · 조각 `ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ` ㊁ — PC 몫은 `c857fb0f8` 가 닫았다)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 종전 잣대를 지나갔던 넷과 101자가 이제 걸리는가 · 멀쩡한 값은 0픽셀인가
 *   ⑵ ★화면 배선★ 그 줄이 실제로 칸 아래에 서고 단추가 잠기는가 · 저장 앞문이
 *      한 번 더 보는가 (단추만 잠그면 잠금이 풀리는 길이 늘 때 말없이 서버로 간다)
 *   ⑶ ★두 기기가 갈라지지 않는가★ PC `passwordResetEmailRule` 원문을 읽어 견준다
 *   ⑷ ★안 건드린 것★ enumeration 방지 · 휴대폰 갈래 · 빈 칸 문장
 */

const here = (...p: string[]) => resolve(__dirname, ...p);
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8');

const SCREEN = read('..', '..', 'app', 'password-reset.tsx');
const LIB = read('passwordResetForm.ts');
const PC_RULE = read('..', '..', '..', 'alpha-desktop', 'src', 'lib', 'passwordResetEmailRule.ts');

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('resetEmailFieldNotice — 종전 잣대를 지나갔던 주소들', () => {
  /** node 로 직접 재어 적은 넷이다 — 넷 다 `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` 를 지난다. */
  const PASSED_BEFORE = ['hong@gmail..com', 'hong@gmail.c', 'hong@gmail.c0m', 'hong@-gmail.com'];

  it('넷 다 종전 정규식은 지나간다 (그래서 결함이 실재했다)', () => {
    const before = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const v of PASSED_BEFORE) expect(before.test(v)).toBe(true);
  });

  it('넷 다 이제는 ★누르기 전에★ 이유가 적힌다', () => {
    for (const v of PASSED_BEFORE) {
      expect(emailOk(v)).toBe(false);
      expect(resetEmailFieldNotice(v)).toBe(`${EMAIL_FORMAT_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`);
    }
  });

  it(`${EMAIL_MAX_LEN}자를 넘으면 자릿수를 말한다 — 그 주소는 DB 에 존재할 수 없다`, () => {
    const long = `${'h'.repeat(91)}@gmail.com`; // 101자
    expect(long.length).toBe(EMAIL_MAX_LEN + 1);
    expect(resetEmailFieldNotice(long)).toBe(`${EMAIL_TOO_LONG_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`);
  });

  it(`정확히 ${EMAIL_MAX_LEN}자는 통과한다 (경계를 한 칸 밀지 않았다)`, () => {
    const edge = `${'h'.repeat(90)}@gmail.com`;
    expect(edge.length).toBe(EMAIL_MAX_LEN);
    expect(resetEmailFieldNotice(edge)).toBeNull();
  });

  it('멀쩡한 주소·빈 칸은 0픽셀이다', () => {
    for (const v of ['hong@gmail.com', 'a@b.co', '  hong@gmail.com  ', '', '   ']) {
      expect(resetEmailFieldNotice(v)).toBeNull();
    }
  });

  it('자리채움·오타 도메인은 막지 않는다 — 이 화면은 그것을 알 수 없다(§178)', () => {
    expect(resetEmailFieldNotice('hong@finq.local')).toBeNull();
    expect(resetEmailFieldNotice('hong@gmail.con')).toBeNull();
  });

  it('가입용 둘째 문장을 쓰지 않는다 — 이 화면에서 그 말은 거짓이다', () => {
    const notice = resetEmailFieldNotice('hong@gmail..com') ?? '';
    expect(notice).not.toContain(EMAIL_WHY_SIGNUP_NOTICE);
    expect(notice).toContain('재설정 코드');
    expect(notice).not.toContain('보냈습니다');
  });
});

describe('resetRequestFault — 누른 뒤의 앞문', () => {
  it('빈 칸은 종전 글자 그대로다 (한 글자도 안 바뀌었다)', () => {
    expect(RESET_EMAIL_FAULT).toBe('올바른 이메일 주소를 입력해주세요.');
    expect(resetRequestFault('')).toBe(RESET_EMAIL_FAULT);
    expect(resetRequestFault('   ')).toBe(RESET_EMAIL_FAULT);
  });

  it('칸 아래 줄이 선 회에는 ★같은 글자로★ 막는다 (두 말을 하지 않는다)', () => {
    for (const v of ['hong@gmail..com', 'hong@gmail.c', `${'h'.repeat(91)}@gmail.com`]) {
      expect(resetRequestFault(v)).toBe(resetEmailFieldNotice(v));
    }
  });

  it('멀쩡한 주소는 종전 그대로 지나간다', () => {
    expect(resetRequestFault('hong@gmail.com')).toBeNull();
  });
});

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('화면이 그 줄을 실제로 세운다', () => {
  it('이메일 칸 바로 아래에 그 줄이 있다', () => {
    expect(SCREEN).toContain('const emailNotice = resetEmailFieldNotice(email);');
    expect(SCREEN).toContain(
      '{emailNotice ? <Text style={styles.emailNoticeText}>{emailNotice}</Text> : null}',
    );
    const inputAt = SCREEN.indexOf('placeholder="you@example.com"');
    const noticeAt = SCREEN.indexOf('{emailNotice ?');
    const btnAt = SCREEN.indexOf('재설정 코드 받기', inputAt);
    expect(inputAt).toBeGreaterThan(0);
    expect(noticeAt).toBeGreaterThan(inputAt); // 칸 뒤
    expect(noticeAt).toBeLessThan(btnAt); //       단추 앞
  });

  it('그 줄이 선 동안 [재설정 코드 받기] 가 잠긴다', () => {
    expect(SCREEN).toContain('disabled={loading || !!emailNotice}');
    expect(SCREEN).toContain('(loading || !!emailNotice) && styles.primaryBtnDisabled');
  });

  it('★저장 앞문이 한 번 더 본다★ 잠금이 풀려도 말없이 서버로 안 나간다', () => {
    /* ★이 시험이 세는 자리가 2026-10-03 에 옮겨졌다(§178)★ 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁ 이
       발급을 `requestEmailCode()` 한 자리로 묶었다(첫 요청·재전송이 같은 길을 탄다).
       뜻은 그대로다 — ⟪앞문이 먼저고 그 다음이 서버다⟫ 를 그 두 자리에서 센다. */
    const at = SCREEN.indexOf('const onRequest');
    const body = SCREEN.slice(at, SCREEN.indexOf('const onEmailResend', at));
    expect(body).toContain('resetRequestFault(email)');
    expect(body.indexOf('resetRequestFault')).toBeLessThan(body.indexOf('requestEmailCode'));
    // 서버를 부르는 자리는 그 한 곳뿐이다 — 앞문을 돌아가는 길이 없다
    expect(SCREEN.match(/await requestPasswordReset\(/g)?.length).toBe(1);
  });

  it('그 줄의 글자색은 오류색이고 `lineHeight` 를 두지 않는다 (큰글씨 배율)', () => {
    expect(SCREEN).toContain('emailNoticeText: { marginTop: 6, color: Colors.error, fontSize: 12 },');
  });
});

/* ── ⑶ 두 기기가 갈라지지 않는다 ────────────────────────────────────── */

describe('PC 와 같은 말을 한다 (원문을 읽어 견준다)', () => {
  it('둘째 문장이 PC `RESET_EMAIL_WHY_NOTICE` 와 글자까지 같다', () => {
    const m = PC_RULE.match(/RESET_EMAIL_WHY_NOTICE = '([^']+)'/);
    expect(m).not.toBeNull();
    expect(RESET_EMAIL_WHY_NOTICE).toBe(m![1]);
  });

  it('빈 칸 문장이 PC `RESET_EMAIL_BLANK_FAULT` 와 글자까지 같다', () => {
    const m = PC_RULE.match(/RESET_EMAIL_BLANK_FAULT = '([^']+)'/);
    expect(m).not.toBeNull();
    expect(RESET_EMAIL_FAULT).toBe(m![1]);
  });

  it('PC 도 `emailRule.emailOk` 한 벌을 부른다 (두 기기가 같은 잣대다)', () => {
    expect(PC_RULE).toContain("from './emailRule'");
    expect(PC_RULE).toContain('emailOk(v)');
  });

  it('★제 정규식을 다시 들지 않는다★ 사본이 돌아오면 깨진다', () => {
    expect(LIB).not.toContain('[^\\s@]+@[^\\s@]+');
    expect(LIB).toContain("from './emailRule'");
  });

  it('PC 쪽을 가리키던 거짓 주석이 남아 있지 않다', () => {
    expect(LIB).not.toContain('PC `emailLooksValid` 와 같은 잣대');
  });
});

/* ── ⑷ 안 건드린 것 ─────────────────────────────────────────────────── */

describe('enumeration 방지와 휴대폰 갈래는 0줄 바뀌었다', () => {
  it('요청 뒤 안내는 여전히 성공/실패를 가르지 않는다', () => {
    /* ★세는 자리가 `requestEmailCode()` 로 옮겨졌다(조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁)★ —
       첫 요청과 재전송이 ★같은 안내★ 를 쓴다는 뜻이기도 하다. */
    const at = SCREEN.indexOf('const requestEmailCode');
    const body = SCREEN.slice(at, SCREEN.indexOf('const onRequest', at));
    expect(body).toContain('passwordResetSentNote(res)');
    expect(body).toContain("setStage('confirm')");
    // 「못 찾았다」를 새로 말하지 않는다
    expect(body).not.toContain('찾을 수 없');
    expect(body).not.toContain('등록되지 않');
  });

  it('휴대폰② 확정 단추는 ★제 칸의 줄★ 로 잠근다 — 이메일 줄이 그 갈래로 새지 않는다', () => {
    /* ★이 시험은 두 번 셈이 줄었다(§178)★
       ⑴ 2026-10-03 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁ 가 ★이메일 확정★ 을 코드 칸 잠금
         (`disabled={loading || !!codeNotice}`)으로 바꿨다.
       ⑵ 같은 날 조각 `ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ` ㊁ 가 ★휴대폰 확정★ 도 제 칸 잠금
         (`disabled={loading || !!smsNotice}`)으로 바꿨다 — 그 전에는 이 창에서
         안 잠기는 확정 단추가 그 하나였다.
       이 묶음이 지키려는 것은 ⟪이메일 잣대가 휴대폰 갈래로 새지 않는다⟫ 이므로,
       세는 것을 「`loading` 만 본다」 에서 「★제 칸의 줄★ 만 본다」 로 좁힌다. */
    const at = SCREEN.indexOf('onPress={onPhoneConfirm}');
    expect(at).toBeGreaterThan(0);
    const btn = SCREEN.slice(SCREEN.lastIndexOf('<TouchableOpacity', at), at + 200);
    expect(btn).toContain('disabled={loading || !!smsNotice}');
    expect(btn).not.toContain('emailNotice');
    expect(btn).not.toContain('codeNotice');
    expect(SCREEN).not.toContain('phoneRequestFault(username, phone) || emailNotice');
  });

  it('휴대폰 갈래 판정 한 벌은 이메일 잣대를 부르지 않는다', () => {
    const at = LIB.indexOf('export function phoneRequestFault');
    const body = LIB.slice(at, LIB.indexOf('export function phoneDigits', at));
    expect(body).not.toContain('emailOk');
    expect(body).not.toContain('resetEmailFieldNotice');
  });
});
