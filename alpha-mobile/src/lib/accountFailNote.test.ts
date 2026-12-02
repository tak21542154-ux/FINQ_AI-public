import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  accountFailNote,
  HOLDINGS_ROUTE,
  EXECUTED_ROUTE,
  PENDING_ROUTE,
  PROFIT_ROUTE,
} from './accountFailNote';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

// 실제로 `src/api/client.ts` 가 던지는 말들 (client.ts:95·143·146·158)
const AUTH = new Error('인증 만료');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const DETAIL503 = new Error('API Error: 503 — 증권사 서버 점검 중입니다');
const NETWORK = new Error('Network request failed');

describe('accountFailNote — 계좌 탭이 막혔을 때', () => {
  // 가장 흔한 갈래다. 계좌 라우트는 전부 로그인이 필요한데, 여태 화면은
  // 통신을 의심하게 만들어 다시 로그인할 일에 새로고침만 반복하게 했다.
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    expect(accountFailNote(HOLDINGS_ROUTE, AUTH)).toBe(
      '인증 만료\n요청: 잔고 /api/account/holdings',
    );
  });

  it('백엔드가 지은 사유는 접두사를 떼고 그대로 전한다', () => {
    expect(accountFailNote(EXECUTED_ROUTE, DETAIL503)).toBe(
      '증권사 서버 점검 중입니다\n요청: 체결 /api/account/executed',
    );
  });

  it('콜드스타트 안내도 그대로 전한다 — 기다리면 풀릴 일이다', () => {
    const note = accountFailNote(PENDING_ROUTE, COLD);
    expect(note).toContain('절전에서 깨어나는 중일 수 있습니다');
    expect(note).toContain('요청: 미체결 /api/account/pending');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    expect(accountFailNote(PROFIT_ROUTE, NETWORK)).toBe(
      `${NETWORK_FAIL_TEXT}\n요청: 수익현황 /api/account/profit`,
    );
  });

  it('그 밖의 기술 문자열은 기존 문구를 앞세우고 뒤로 내린다 — 상태코드는 단서다', () => {
    expect(accountFailNote(PROFIT_ROUTE, new Error('API Error: 500'))).toBe(
      `${DEFAULT_QUOTE_FAIL_HINT}\n요청: 수익현황 /api/account/profit · API Error: 500`,
    );
  });

  // 사유를 한 마디도 못 얻어도 **어느 요청이 막혔는지**는 늘 말한다.
  it('사유가 없어도 라우트는 밝힌다', () => {
    expect(accountFailNote(HOLDINGS_ROUTE, undefined)).toBe(
      `${DEFAULT_QUOTE_FAIL_HINT}\n요청: 잔고 /api/account/holdings`,
    );
  });

  // 경로가 틀리면 문의를 받았을 때 엉뚱한 라우트를 뒤지게 된다.
  // `src/api/client.ts:246~257` 과 같은 문자열이어야 한다.
  it('네 라우트의 경로는 client.ts 가 실제로 두드리는 경로다', () => {
    expect([
      HOLDINGS_ROUTE.path, EXECUTED_ROUTE.path, PENDING_ROUTE.path, PROFIT_ROUTE.path,
    ]).toEqual([
      '/api/account/holdings', '/api/account/executed', '/api/account/pending', '/api/account/profit',
    ]);
  });
});
