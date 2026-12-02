import { describe, it, expect } from 'vitest';
import { instancesFailNote, INSTANCES_ROUTE, INSTANCES_FAIL_TITLE } from './instancesFailNote';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

// ★스토어가 실제로 넘기는 모양으로 쓴다★ `src/store/instances.tsx:157` 은
// `e?.message ?? '백엔드에 연결하지 못했습니다.'` 라 화면에 닿는 값은 **문자열**이다
// (Error 객체가 아니다). 그 차이를 놓치면 이 배선이 조용히 빈 줄을 낸다.
const AUTH = '인증 만료';
const COLD =
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.';
const DETAIL500 = 'API Error: 500 — 인스턴스 조회에 실패했습니다';
const CODE_ONLY = 'API Error: 404';
const NETWORK = 'Network request failed';
const STORE_FALLBACK = '백엔드에 연결하지 못했습니다.';

describe('instancesFailNote — 폰 인스턴스 탭 목록 조회가 막혔을 때', () => {
  // 이 회차가 고친 자리다. refresh 까지 실패한 뒤라 「다시 시도」를 아무리 눌러도
  // 안 풀리는데, 종전 화면은 네트워크를 확인하라고 말하고 있었다.
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    expect(instancesFailNote(AUTH)).toBe('인증 만료\n요청: 인스턴스 목록 /api/instances');
  });

  it('백엔드가 지은 사유는 접두사를 떼고 그대로 전한다', () => {
    expect(instancesFailNote(DETAIL500)).toBe(
      '인스턴스 조회에 실패했습니다\n요청: 인스턴스 목록 /api/instances',
    );
  });

  it('콜드스타트 안내도 그대로 전한다 — 기다리면 풀릴 일이다', () => {
    const note = instancesFailNote(COLD);
    expect(note).toContain('절전에서 깨어나는 중일 수 있습니다');
    expect(note).toContain('요청: 인스턴스 목록 /api/instances');
  });

  // ★상태코드를 지우지 않는다★ 사유가 없으면 고객이 문의할 때 그 숫자가 유일한 단서다.
  it('사유 없이 상태코드만 온 경우에도 코드가 화면에 남는다', () => {
    const note = instancesFailNote(CODE_ONLY);
    expect(note).toContain(DEFAULT_QUOTE_FAIL_HINT);
    expect(note).toContain('API Error: 404');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = instancesFailNote(NETWORK);
    expect(note.startsWith(NETWORK_FAIL_TEXT)).toBe(true);
    expect(note).not.toContain('Network request failed');
    expect(note).toContain(INSTANCES_ROUTE.path);
  });

  it('그 밖의 기술 문자열은 기존 문구를 앞세우고 뒤로 내린다', () => {
    const note = instancesFailNote(CODE_ONLY);
    expect(note.startsWith(DEFAULT_QUOTE_FAIL_HINT)).toBe(true);
    expect(note).toContain('API Error: 404');
  });

  // 스토어가 사유를 한 마디도 못 얻었을 때 넣는 그 문자열이다. 지어내지 않는다.
  it('스토어 기본 문구가 그대로 오면 그 말만 전한다', () => {
    expect(instancesFailNote(STORE_FALLBACK)).toBe(
      `${STORE_FALLBACK}\n요청: 인스턴스 목록 /api/instances`,
    );
  });

  it('라우트는 client.listInstances 가 두드리는 경로 그대로다', () => {
    expect(INSTANCES_ROUTE).toEqual({ label: '인스턴스 목록', path: '/api/instances' });
  });

  // 종전 제목은 `인증 만료`·`API Error: 500` 갈래에서 틀린 말이었다(연결은 됐다).
  it('제목이 원인을 단정하지 않는다', () => {
    expect(INSTANCES_FAIL_TITLE).toBe('인스턴스 목록을 불러오지 못했습니다');
    expect(INSTANCES_FAIL_TITLE).not.toContain('연결');
  });
});
