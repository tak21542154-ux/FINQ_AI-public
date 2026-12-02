// 조각 ㊳¹⁰ — 폰 라이브 매매 신호 빈상태가 실패 사유를 버리지 않는다.
import { describe, it, expect } from 'vitest';
import { signalsFailNote, signalsRoute, SIGNALS_FAIL_TITLE } from './signalsFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

describe('signalsFailNote', () => {
  it('세션이 끊겼으면 «네트워크·서버 상태를 확인하라» 고 하지 않는다', () => {
    const note = signalsFailNote('kospi', new Error('인증 만료'));
    expect(note).toContain('인증 만료');
    expect(note).not.toContain('네트워크·서버 상태를 확인해 주세요.');
  });

  it('서버가 준 detail 을 버리지 않는다', () => {
    const note = signalsFailNote('crypto', new Error('API Error: 503 — 신호 스캐너 점검 중입니다'));
    expect(note).toContain('신호 스캐너 점검 중입니다');
  });

  it('콜드스타트(응답 없음)는 받은 말 그대로 전한다', () => {
    const note = signalsFailNote(
      'kospi',
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    );
    expect(note).toContain('절전에서 깨어나는 중');
  });

  it('어느 자산군의 어느 라우트가 막혔는지 한 줄로 남긴다', () => {
    const note = signalsFailNote('crypto', new Error('인증 만료'));
    expect(note).toContain('요청: Crypto 매매 신호 /api/ai/autoresearch/signals?asset_class=crypto');
    expect(signalsRoute('kospi').path).toBe('/api/ai/autoresearch/signals?asset_class=kospi');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구 그대로다', () => {
    expect(signalsFailNote('kospi', undefined)).toContain('네트워크·서버 상태를 확인해 주세요.');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = signalsFailNote('kospi', new Error('Network request failed'));
    expect(note.split('\n')[0]).toBe(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
  });

  it('기술 문자열뿐이면 종전 문구를 앞세우고 원문은 뒤로 내린다', () => {
    const note = signalsFailNote('kospi', new Error('API Error: 500'));
    expect(note.split('\n')[0]).toBe('네트워크·서버 상태를 확인해 주세요.');
    expect(note).toContain('API Error: 500');
  });

  it('§178 뒷문장은 어느 갈래에서도 마지막 줄에 남는다', () => {
    for (const err of [undefined, new Error('인증 만료'), new Error('Network request failed')]) {
      const lines = signalsFailNote('kospi', err).split('\n');
      expect(lines[lines.length - 1]).toBe('예시 신호로 대체하지 않습니다.');
    }
  });

  it('제목은 종전 그대로다 — 원인을 단정하지 않는다', () => {
    expect(SIGNALS_FAIL_TITLE).toBe('신호를 불러오지 못했습니다');
  });
});
