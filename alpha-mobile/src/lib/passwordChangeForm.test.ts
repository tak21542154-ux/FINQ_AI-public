/**
 * passwordChangeForm — 판정 시험 + **배선 대조**
 *
 * ★배선 대조를 같이 둔다★ 판정만 초록이고 화면이 안 부르면 고객에게는 아무 일도
 * 일어나지 않는다. 그래서 ⑴ 화면이 이 한 벌을 부르는지 ⑵ 어댑터가 새 토큰쌍을
 * 갈아 끼우는지 ⑶ 설정·접속기록에서 그 화면으로 가는 길이 있는지를 소스로 못 박는다.
 * ★문구는 PC 원문을 그대로 물고 있다★ 같은 사정을 기기마다 다르게 말하면 둘 중
 * 하나가 곧 거짓이 된다.
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  passwordChangeFault,
  passwordChangeOutcome,
  passwordChangeNote,
  CHANGE_CURRENT_FAULT,
  PASSWORD_UNCONFIRMED_NOTE,
  PASSWORD_REJECTED_NOTE,
  PASSWORD_CHANGED_TEXT,
} from './passwordChangeForm';
import { RESET_PASSWORD_SHORT, RESET_PASSWORD_MISMATCH } from './passwordResetForm';

const MOBILE_ROOT = path.resolve(__dirname, '../..');
const PC_ROOT = path.resolve(MOBILE_ROOT, '../alpha-desktop');
const read = (p: string) => fs.readFileSync(p, 'utf8');

describe('passwordChangeFault — 보내기 전에 막을 것', () => {
  it('현재 비밀번호가 비면 그것부터 말한다', () => {
    expect(passwordChangeFault('', 'abcd', 'abcd')).toBe(CHANGE_CURRENT_FAULT);
  });

  it('현재 → 길이 → 일치 순서다(두 잘못이 겹쳐도 앞엣것을 말한다)', () => {
    expect(passwordChangeFault('', 'a', 'b')).toBe(CHANGE_CURRENT_FAULT);
    expect(passwordChangeFault('old', 'a', 'b')).toBe(RESET_PASSWORD_SHORT);
    expect(passwordChangeFault('old', 'abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
  });

  it('4자 이상이고 두 칸이 같으면 막지 않는다', () => {
    expect(passwordChangeFault('old', 'abcd', 'abcd')).toBeNull();
  });

  it('★현재와 같은 비밀번호를 화면이 막지 않는다★ 그 판정은 서버가 해시로 한다', () => {
    expect(passwordChangeFault('same1234', 'same1234', 'same1234')).toBeNull();
  });
});

describe('passwordChangeOutcome — 성공 위장 금지(세 갈래)', () => {
  it('ok 가 명시적으로 true 일 때만 바뀐 것이다', () => {
    expect(passwordChangeOutcome({ ok: true })).toBe('changed');
  });

  it('★모름이 성공보다 먼저다★ unconfirmed 는 ok 를 들고 와도 모름이다', () => {
    expect(passwordChangeOutcome({ ok: true, unconfirmed: true })).toBe('unconfirmed');
    expect(passwordChangeOutcome({ ok: false, unconfirmed: true })).toBe('unconfirmed');
  });

  it('아무것도 못 받았으면 실패가 아니라 모름이다', () => {
    expect(passwordChangeOutcome(null)).toBe('unconfirmed');
    expect(passwordChangeOutcome(undefined)).toBe('unconfirmed');
  });

  it('서버가 거절하면 거절이다', () => {
    expect(passwordChangeOutcome({ ok: false })).toBe('rejected');
  });
});

describe('passwordChangeNote — 무슨 말을 하는가', () => {
  it('모름은 「다시 시도」가 아니라 로그인으로 확인하라고 한다', () => {
    expect(passwordChangeNote({ ok: false, unconfirmed: true })).toBe(PASSWORD_UNCONFIRMED_NOTE);
    expect(PASSWORD_UNCONFIRMED_NOTE).toContain('확인하지 못했습니다');
    expect(PASSWORD_UNCONFIRMED_NOTE).not.toContain('다시 시도');
  });

  it('거절은 서버가 준 말을 그대로 싣는다', () => {
    expect(passwordChangeNote({ ok: false, message: '현재 비밀번호가 일치하지 않습니다.' }))
      .toBe('현재 비밀번호가 일치하지 않습니다.');
  });

  it('사유가 없으면 지어내지 않고 기본 문장이다', () => {
    expect(passwordChangeNote({ ok: false })).toBe(PASSWORD_REJECTED_NOTE);
    expect(passwordChangeNote({ ok: false, message: '   ' })).toBe(PASSWORD_REJECTED_NOTE);
  });
});

describe('★문구는 PC 원문 그대로다★', () => {
  const pcState = read(path.join(PC_ROOT, 'src/lib/passwordChangeState.ts'));
  const pcModal = read(path.join(PC_ROOT, 'src/components/modals/ChangePasswordModal.tsx'));

  it('모름 안내가 PC 와 한 글자도 같다', () => {
    expect(pcState).toContain('비밀번호가 바뀌었는지 확인하지 못했습니다');
    expect(pcState).toContain('로그인되지 않으면 기존 비밀번호가 그대로입니다.');
    expect(PASSWORD_UNCONFIRMED_NOTE).toContain('비밀번호가 바뀌었는지 확인하지 못했습니다');
    expect(PASSWORD_UNCONFIRMED_NOTE).toContain('로그인되지 않으면 기존 비밀번호가 그대로입니다.');
  });

  it('거절 기본 문장·현재 비밀번호 문장·성공 문장이 PC 와 같다', () => {
    expect(pcState).toContain(PASSWORD_REJECTED_NOTE);
    expect(pcModal).toContain(CHANGE_CURRENT_FAULT);
    expect(pcModal).toContain(PASSWORD_CHANGED_TEXT);
  });
});

describe('★배선 대조 — 고객에게 닿는가★', () => {
  const screen = read(path.join(MOBILE_ROOT, 'app/password-change.tsx'));
  const client = read(path.join(MOBILE_ROOT, 'src/api/client.ts'));
  const settings = read(path.join(MOBILE_ROOT, 'app/settings.tsx'));
  const accessLogs = read(path.join(MOBILE_ROOT, 'app/access-logs.tsx'));

  it('화면이 판정 한 벌을 부른다(제 if 를 짓지 않는다)', () => {
    expect(screen).toContain('passwordChangeFault(');
    expect(screen).toContain('passwordChangeOutcome(');
    expect(screen).toContain('passwordChangeNote(');
  });

  it('화면이 어댑터를 부른다', () => {
    expect(screen).toContain('api.changePassword(');
  });

  it('어댑터가 백엔드 라우트를 두드린다', () => {
    expect(client).toContain('/api/auth/password/change');
    expect(client).toContain('current_password');
    expect(client).toContain('new_password');
  });

  it('★어댑터가 새 토큰쌍을 갈아 끼운다★ 안 하면 바꾸자마자 401 로 튕긴다', () => {
    const body = client.slice(client.indexOf('async changePassword('));
    const end = body.indexOf('\n  }\n');
    const fn = body.slice(0, end);
    expect(fn).toContain('access_token');
    expect(fn).toContain('refresh_token');
    expect(fn).toContain('onTokensRefreshed');
  });

  it('★본문을 못 읽은 회를 성공으로 읽지 않는다★', () => {
    const body = client.slice(client.indexOf('async changePassword('));
    const end = body.indexOf('\n  }\n');
    expect(body.slice(0, end)).toContain('unconfirmed: true');
  });

  it('설정 「보안」에서 그 화면으로 가는 길이 있다', () => {
    expect(settings).toContain("'/password-change'");
    expect(settings).toContain('비밀번호 변경');
  });

  it('★접속 기록이 시키는 일을 할 손잡이가 그 화면에 있다★', () => {
    expect(accessLogs).toContain('비밀번호를 바꾸세요');
    expect(accessLogs).toContain("'/password-change'");
  });
});
