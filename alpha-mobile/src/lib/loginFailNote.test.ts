/**
 * 로그인 실패 문구 — 서버가 한 말을 덮어쓰지 않는다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁴).
 *
 * 잰 것(추측 0건) :: `auth_service.login_user` 가 내는 상태코드는 401·403·429 이고,
 * `client.ts` 는 **로그인 401 만** `AuthExpiredError('인증 만료')` 로 바꿔 던진다
 * (`:236` — `/api/auth/` 는 refresh 재시도 대상이 아니다). 나머지는
 * `API Error: <status> — <detail>` 그대로 올라온다.
 */
import { describe, it, expect } from 'vitest';
import {
  loginFailNote,
  LOGIN_BAD_CREDENTIALS_TEXT,
  LOGIN_UNKNOWN_FALLBACK,
  LOGIN_NETWORK_TITLE,
  LOGIN_FAIL_TITLE,
} from './loginFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { AuthExpiredError } from './authExpired';

describe('loginFailNote — 서버가 401 로 거절한 회', () => {
  it('client.ts 가 다는 표식(AuthExpiredError)이면 종전 문구 그대로다', () => {
    expect(loginFailNote(new AuthExpiredError())).toEqual({
      title: LOGIN_FAIL_TITLE,
      body: LOGIN_BAD_CREDENTIALS_TEXT,
    });
  });

  it('상태코드가 정확히 401 인 회도 같은 문구다', () => {
    expect(loginFailNote(new Error('API Error: 401'))).toEqual({
      title: LOGIN_FAIL_TITLE,
      body: LOGIN_BAD_CREDENTIALS_TEXT,
    });
  });
});

describe('★이 조각이 고친 것 — 비밀번호가 맞는데 막힌 고객★', () => {
  it('403 「비활성화된 계정입니다.」를 「비밀번호가 올바르지 않습니다」로 덮지 않는다', () => {
    // 이용권 만료(`license_service.lock_expired_accounts`)·운영자 차단
    // (`admin_members.py:182`)이 `User.is_active=False` 로 만든 그 회다.
    const note = loginFailNote(new Error('API Error: 403 — 비활성화된 계정입니다.'));
    expect(note.body).toBe('비활성화된 계정입니다.');
    expect(note.body).not.toBe(LOGIN_BAD_CREDENTIALS_TEXT);
    expect(note.title).toBe(LOGIN_FAIL_TITLE);
  });

  it('400 도 마찬가지 — 서버가 적어 보낸 사유가 그대로 간다', () => {
    expect(loginFailNote(new Error('API Error: 400 — 아이디 형식이 올바르지 않습니다.')).body)
      .toBe('아이디 형식이 올바르지 않습니다.');
  });

  it('사유 없이 상태코드만 온 403 은 숫자를 안 버린다 — 지어내지도 않는다', () => {
    expect(loginFailNote(new Error('API Error: 403')).body)
      .toBe(`${LOGIN_UNKNOWN_FALLBACK} (403)`);
  });

  it('「인증」이 섞인 서버 사유를 「비밀번호가 틀렸다」로 삼키지 않는다', () => {
    // 종전 `/401|인증/i` 는 **부분 일치**라 이 문장을 credential 갈래로 끌어갔다.
    expect(loginFailNote(new Error('API Error: 403 — 본인인증이 만료되었습니다.')).body)
      .toBe('본인인증이 만료되었습니다.');
  });
});

describe('loginFailNote — 종전 갈래는 한 글자도 안 바뀐다', () => {
  it('429 잠금 안내는 서버 문장 그대로다', () => {
    expect(loginFailNote(new Error('API Error: 429 — 로그인 시도가 너무 많습니다. 12분 후 다시 시도하세요.')))
      .toEqual({
        title: LOGIN_FAIL_TITLE,
        body: '로그인 시도가 너무 많습니다. 12분 후 다시 시도하세요.',
      });
  });

  it('DB 가 죽은 회(503)의 한국어가 그대로 선다', () => {
    const detail = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.'
      + ' 고객님 설정 문제가 아닙니다. 잠시 후 다시 시도해 주시고, 계속되면 문의해 주세요.'
      + ' (오류 종류: OperationalError)';
    expect(loginFailNote(new Error(`API Error: 503 — ${detail}`)).body).toBe(detail);
  });

  it('서버에 닿지도 못한 회는 제품 한 벌을 쓴다', () => {
    expect(loginFailNote(new Error('Network request failed'))).toEqual({
      title: LOGIN_NETWORK_TITLE,
      body: NETWORK_FAIL_TEXT,
    });
  });

  it('사유가 아예 없으면 지어내지 않는다', () => {
    expect(loginFailNote(new Error('')).body).toBe(LOGIN_UNKNOWN_FALLBACK);
  });
});
