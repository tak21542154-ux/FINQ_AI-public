/**
 * 오류 알림창에 **영어 인증 문구가 그대로 나가지 않는지** 못질한다.
 *
 * ── 왜 생겼나(2026-09-16 · 에뮬레이터에서 눈으로 봤다) ─────────────────────
 * 세션이 없는 채로 「인스턴스 추가」를 눌렀더니 이렇게 떴다:
 *
 *     등록 실패
 *     Not authenticated
 *
 * 한국 고객에게 FastAPI 의 영어 기본 문구가 그대로 나갔다. `apiErrorText()` 는
 * 「서버가 준 사유가 있으면 그 문장만 싣는다」가 원칙인데, 그 사유가 영어일 때를
 * 안 보고 있었다. 이 함수를 쓰는 파일이 **52개**라 같은 자리가 곳곳에 있다.
 *
 * ★빈상태 문구와 «다른» 말을 쓴다★ `quoteFailNote` 의
 * 「로그인하시면 볼 수 있습니다.」는 «보려다» 막힌 자리의 말이다. 여기는 고객이
 * 버튼을 눌러 무언가를 **하려던** 자리라 그 말이 어긋난다.
 */
import { describe, it, expect } from 'vitest';
import {
  apiErrorText,
  isNotLoggedInMessage,
  NOT_LOGGED_IN_ACTION_TEXT,
  NETWORK_FAIL_TEXT,
} from './apiErrorText';
// 빈상태 쪽이 같은 판정을 «다시 내보내는지» 도 함께 잰다(규칙이 두 벌이 되면 갈라진다).
import {
  isNotLoggedInMessage as reExported,
  NOT_LOGGED_IN_TEXT,
} from './quoteFailNote';

describe('★영어 인증 문구를 고객에게 보이지 않는다★', () => {
  it('실측한 그 회차 — `API Error: 401 — Not authenticated`', () => {
    expect(apiErrorText(new Error('API Error: 401 — Not authenticated'), '인스턴스를 등록하지 못했습니다.'))
      .toBe(NOT_LOGGED_IN_ACTION_TEXT);
  });

  it('접두사 없이 그 말만 와도 같다', () => {
    expect(apiErrorText(new Error('Not authenticated'), '기본값')).toBe(NOT_LOGGED_IN_ACTION_TEXT);
  });

  it('JWT 표준 문구도 같은 갈래다', () => {
    expect(apiErrorText(new Error('API Error: 401 — Could not validate credentials'), '기본값'))
      .toBe(NOT_LOGGED_IN_ACTION_TEXT);
  });

  it('대소문자가 달라도 잡는다', () => {
    expect(apiErrorText(new Error('NOT AUTHENTICATED'), '기본값')).toBe(NOT_LOGGED_IN_ACTION_TEXT);
  });

  it('★「하려던」 자리의 말이다★ 빈상태 문구를 쓰지 않는다', () => {
    expect(NOT_LOGGED_IN_ACTION_TEXT).not.toBe(NOT_LOGGED_IN_TEXT);
    expect(NOT_LOGGED_IN_ACTION_TEXT).not.toContain('볼 수 있습니다');
    expect(NOT_LOGGED_IN_ACTION_TEXT).toContain('로그인');
  });
});

describe('§178 — ★서버가 제 말로 알려 준 것은 그대로 전한다★', () => {
  it('한국어 세션 만료 문구는 손대지 않는다', () => {
    const msg = 'API Error: 401 — 세션이 만료되었습니다. 다시 로그인해주세요.';
    expect(apiErrorText(new Error(msg), '기본값')).toBe('세션이 만료되었습니다. 다시 로그인해주세요.');
  });

  it('「인증 만료」도 그대로다 — 다른 화면이 이 글자로 갈린다', () => {
    expect(apiErrorText(new Error('인증 만료'), '기본값')).toBe('인증 만료');
  });

  it('인증과 무관한 사유는 그대로 전한다', () => {
    expect(apiErrorText(new Error('API Error: 400 — 잔고가 부족합니다.'), '기본값'))
      .toBe('잔고가 부족합니다.');
  });
});

describe('바꾸지 «않은» 것 — 되돌림 방지', () => {
  it('서버에 닿지 못한 갈래는 그대로다', () => {
    expect(apiErrorText(new Error('Network request failed'), '기본값')).toBe(NETWORK_FAIL_TEXT);
  });

  it('사유 없이 상태코드만 오면 fallback + 코드', () => {
    expect(apiErrorText(new Error('API Error: 500'), '등록하지 못했습니다.'))
      .toBe('등록하지 못했습니다. (500)');
  });

  it('빈 메시지는 fallback', () => {
    expect(apiErrorText(new Error(''), '기본값')).toBe('기본값');
    expect(apiErrorText(null, '기본값')).toBe('기본값');
  });
});

describe('판정은 한 벌이다 — ★두 벌이 되면 한쪽만 고쳐진다★', () => {
  it('빈상태 쪽이 같은 함수를 다시 내보낸다', () => {
    expect(reExported).toBe(isNotLoggedInMessage);
  });

  it('판정 자체', () => {
    expect(isNotLoggedInMessage('Not authenticated')).toBe(true);
    expect(isNotLoggedInMessage('missing authorization header')).toBe(true);
    expect(isNotLoggedInMessage('세션이 만료되었습니다.')).toBe(false);
    expect(isNotLoggedInMessage('')).toBe(false);
    expect(isNotLoggedInMessage(null)).toBe(false);
    expect(isNotLoggedInMessage(undefined)).toBe(false);
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 동작이었다면 영어가 그대로 나갔다', () => {
    // 옛 코드: 사유가 있으면 그 문장만 싣는다 → 'Not authenticated'
    const before = 'Not authenticated';
    expect(before).toMatch(/^[\x00-\x7F]+$/);           // 순수 ASCII = 영어
    expect(apiErrorText(new Error(`API Error: 401 — ${before}`), 'x')).not.toBe(before);
  });
});
