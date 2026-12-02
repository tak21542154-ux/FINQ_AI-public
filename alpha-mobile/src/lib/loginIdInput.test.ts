/**
 * 폰 로그인 칸이 **이메일도 받는다고 말하는가** (조각 `ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ¹` ㈎).
 *
 * ★서버는 이미 받는다★ `auth_service.resolve_login_user` — 아이디를 먼저 찾고, 못 찾고
 * 입력에 `@` 가 있을 때만 이메일로 한 번 더 찾는다(앞 조각 `ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ`).
 * 깨져 있던 것은 **말**이다 — 이 화면의 칸은 `placeholder="아이디"` 한 낱말뿐이었다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { LOGIN_ID_BLANK_NOTE, LOGIN_ID_PLACEHOLDER } from './loginIdInput';
import { RESET_ID_LABEL, RESET_ID_PLACEHOLDER, RESET_USERNAME_FAULT } from './passwordResetForm';

const SCREEN = readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8');

describe('말 — 서버가 받는 두 가지를 그대로 적는다', () => {
  it('흐린 글씨가 이메일을 말한다', () => {
    expect(LOGIN_ID_PLACEHOLDER).toContain('아이디');
    expect(LOGIN_ID_PLACEHOLDER).toContain('이메일');
  });

  it('비워 두고 누른 회의 말도 이메일을 말한다', () => {
    expect(LOGIN_ID_BLANK_NOTE).toContain('이메일');
    expect(LOGIN_ID_BLANK_NOTE).toContain('비밀번호');
  });

  it('★없는 것을 말하지 않는다(§178)★ 아이디를 찾아 준다고 하지 않는다', () => {
    // 백엔드 아이디 찾기 라우트는 여전히 0곳이다(`findIdSource.test.ts`).
    for (const s of [LOGIN_ID_PLACEHOLDER, LOGIN_ID_BLANK_NOTE]) {
      expect(s).not.toContain('찾기');
      expect(s).not.toContain('찾아');
    }
  });
});

describe('배선 — 화면이 그 말을 실제로 그린다', () => {
  it('손으로 적지 않고 한 벌을 쓴다', () => {
    expect(SCREEN).toContain('placeholder={LOGIN_ID_PLACEHOLDER}');
    expect(SCREEN).toContain('LOGIN_ID_BLANK_NOTE');
  });

  it('★종전 결함 그대로의 글자가 안 남았다★', () => {
    expect(SCREEN).not.toContain('placeholder="아이디"');
    expect(SCREEN).not.toContain("'아이디와 비밀번호를 입력하세요'");
  });
});

describe('고객이 잃는 것이 0건이다', () => {
  it('★뒤집혔다 — 비밀번호 재설정 화면도 이제 이메일을 말한다★', () => {
    // 종전 이 시험은 「재설정 화면은 여전히 「아이디」다」를 못 박았다. 그 까닭
    // (「`reset-by-phone` 은 `username` 한 칸만 본다」)이 `da233ea78` 로 사라졌다 —
    // `password_reset.py:435`·`:496` 이 로그인과 같은 `resolve_login_user` 를 쓴다.
    // 지우지 않고 뒤집는다(되돌아가는 날 볼 수 있어야 한다).
    const reset = readFileSync(join(__dirname, '..', '..', 'app', 'password-reset.tsx'), 'utf-8');
    expect(reset).not.toContain('placeholder="아이디 입력"');
    expect(reset).toContain('placeholder={RESET_ID_PLACEHOLDER}');
    expect(reset).toContain('{RESET_ID_LABEL}');
    for (const s of [RESET_ID_LABEL, RESET_ID_PLACEHOLDER, RESET_USERNAME_FAULT]) {
      expect(s).toContain('이메일');
      // ★없는 것을 말하지 않는다(§178)★ 아이디 찾기 라우트는 여전히 0곳이다.
      expect(s).not.toContain('찾기');
      expect(s).not.toContain('찾아');
    }
  });

  it('재설정 말이 PC 와 글자까지 같다 — 같은 고객이 두 기기를 번갈아 쓴다', () => {
    const pcLib = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'loginIdInput.ts'),
      'utf-8',
    );
    expect(pcLib).toContain(`LOGIN_ID_LABEL = '${RESET_ID_LABEL}'`);
    expect(pcLib).toContain(`LOGIN_ID_PLACEHOLDER = '${RESET_ID_PLACEHOLDER}'`);
    expect(pcLib).toContain(`RESET_ID_BLANK_NOTE = '${RESET_USERNAME_FAULT}'`);
  });

  it('★이메일 갈래는 안 건드렸다(§178)★ 그 칸은 이메일만 받는다', () => {
    const reset = readFileSync(join(__dirname, '..', '..', 'app', 'password-reset.tsx'), 'utf-8');
    expect(reset).toContain('placeholder="you@example.com"');
  });

  it('보내는 값은 종전 그대로다 — 앞뒤 공백만 뗀다', () => {
    expect(SCREEN).toContain('auth.login(id.trim(), pw');
  });

  it('칸이 대문자로 바뀌지 않는다 — 이메일을 대문자로 받으면 고객이 다시 치게 된다', () => {
    expect(SCREEN).toContain('autoCapitalize="none"');
  });
});
