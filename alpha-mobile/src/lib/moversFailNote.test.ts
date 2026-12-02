// 조각 ㊳⁸ — 폰 등락 상위 탭이 실패 사유를 버리지 않는다.
import { describe, it, expect } from 'vitest';
import { moversFailNote, MOVERS_FAIL_TITLE, MOVERS_ROUTE } from './moversFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

describe('moversFailNote', () => {
  it('세션이 끊겼으면 «네트워크를 확인하라» 고 하지 않는다', () => {
    const note = moversFailNote(new Error('인증 만료'));
    expect(note).toContain('인증 만료');
    expect(note).not.toContain('네트워크 또는 서버 연결을 확인');
  });

  it('서버가 준 detail 을 버리지 않는다', () => {
    const note = moversFailNote(new Error('API Error: 503 — 시세 서버 점검 중입니다'));
    expect(note).toContain('시세 서버 점검 중입니다');
  });

  it('콜드스타트(응답 없음)는 받은 말 그대로 전한다', () => {
    const note = moversFailNote(
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    );
    expect(note).toContain('절전에서 깨어나는 중');
  });

  it('어느 라우트가 막혔는지 한 줄로 남긴다', () => {
    const note = moversFailNote(new Error('인증 만료'));
    expect(note).toContain(`요청: ${MOVERS_ROUTE.label} ${MOVERS_ROUTE.path}`);
    expect(MOVERS_ROUTE.path).toBe('/api/market/movers');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구 그대로다', () => {
    expect(moversFailNote(undefined)).toContain(
      '네트워크 또는 서버 연결을 확인한 뒤 아래로 당겨 다시 시도해 주세요.',
    );
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = moversFailNote(new Error('Network request failed'));
    expect(note.split('\n')[0]).toBe(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
  });

  it('기술 문자열뿐이면 종전 문구를 앞세우고 원문은 뒤로 내린다', () => {
    const note = moversFailNote(new Error('API Error: 500'));
    expect(note.split('\n')[0]).toBe(
      '네트워크 또는 서버 연결을 확인한 뒤 아래로 당겨 다시 시도해 주세요.',
    );
    expect(note).toContain('API Error: 500');
  });

  it('사유가 있으면 다시 시도할 수 있다는 것도 남긴다 — 재시도 자리를 잃지 않는다', () => {
    expect(moversFailNote(new Error('인증 만료'))).toContain('아래로 당겨 다시 시도');
  });

  it('빈상태 제목은 종전 그대로 — 원인을 단정하지 않는다', () => {
    expect(MOVERS_FAIL_TITLE).toBe('시세를 불러오지 못했습니다');
  });

  it('설명 줄이 비지 않는다 — 어떤 값이 던져져도 고객이 읽을 말이 있다', () => {
    for (const err of [undefined, null, '', 0, new Error(''), {}]) {
      expect(moversFailNote(err).trim().length).toBeGreaterThan(0);
    }
  });
});
