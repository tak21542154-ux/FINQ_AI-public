import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT, NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';
import {
  cryptoToggleFailNote,
  cryptoToggleRoute,
  CRYPTO_TOGGLE_FAIL_TITLE,
} from './cryptoToggleFailNote';

describe('cryptoToggleRoute', () => {
  it('켜져 있던 전략을 누르면 중지 경로다', () => {
    expect(cryptoToggleRoute(7, true)).toEqual({
      label: '코인 전략 중지',
      path: '/api/crypto/strategy/7/stop',
    });
  });

  it('꺼져 있던 전략을 누르면 시작 경로다', () => {
    expect(cryptoToggleRoute(7, false)).toEqual({
      label: '코인 전략 시작',
      path: '/api/crypto/strategy/7/start',
    });
  });
});

describe('cryptoToggleFailNote', () => {
  it('★이 조각이 고친 것★ 거래소 API 키 미등록은 그대로 전한다 — 네트워크를 의심시키지 않는다', () => {
    const note = cryptoToggleFailNote(3, false, new Error('API Error: 400 — upbit API KEY 미등록'));
    expect(note).toContain('upbit API KEY 미등록');
    expect(note).not.toContain('네트워크 상태를 확인한 뒤');
    expect(note).toContain('요청: 코인 전략 시작 /api/crypto/strategy/3/start');
  });

  it('전략이 사라진 갈래(404)도 서버가 한 말 그대로다', () => {
    const note = cryptoToggleFailNote(9, true, new Error('API Error: 404 — 전략 없음'));
    expect(note).toContain('전략 없음');
    expect(note).toContain('요청: 코인 전략 중지 /api/crypto/strategy/9/stop');
  });

  it('세션이 끊긴 갈래는 다시 눌러도 안 풀린다 — 통신을 의심시키지 않는다', () => {
    const note = cryptoToggleFailNote(1, false, new Error('인증 만료'));
    expect(note).toContain('인증 만료');
    expect(note).not.toContain('네트워크 상태를 확인한 뒤');
  });

  it('서버가 깨어나는 중이라는 말도 버리지 않는다', () => {
    const err = new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다');
    expect(cryptoToggleFailNote(2, true, err)).toContain('절전에서 깨어나는 중');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = cryptoToggleFailNote(5, false, new Error('Network request failed'));
    expect(note).toContain(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
  });

  // ── 조각 ᵈʳᵛ-g⁴ — 서버가 답한 회를 「네트워크를 확인하라」고 하던 것 ──────
  it('★이 조각이 고친 것★ 서버가 500 으로 답한 회를 고객 탓으로 단정하지 않는다', () => {
    // `POST /api/crypto/strategy/{id}/stop` 은 try/except 가 없어(`crypto.py:1164`)
    // 터지면 Starlette 기본 본문(`Internal Server Error`)이 나가고, JSON 이 아니라
    // `client.ts:242` 가 사유 없이 `API Error: 500` 만 던진다. Render 의 502·503 도 같다.
    const note = cryptoToggleFailNote(5, false, new Error('API Error: 500'));
    expect(note).not.toContain('네트워크 상태를 확인');
    expect(note).toContain('API Error: 500');
  });

  it('사유를 못 얻은 회의 말은 제품 공통 한 벌이다 — 여기서 새로 짓지 않는다', () => {
    const note = cryptoToggleFailNote(5, false, new Error('API Error: 500'));
    expect(
      note.startsWith(
        `서버에 반영되지 않았습니다. ${DEFAULT_QUOTE_FAIL_HINT} ${NETWORK_FAIL_RETRY_ADVICE}`,
      ),
    ).toBe(true);
  });

  it('할 일 한 줄은 그대로 남는다 — 고객이 무엇을 할지 읽을 수 있어야 한다', () => {
    expect(cryptoToggleFailNote(5, false, new Error('API Error: 500'))).toContain(
      '다시 시도해 주세요',
    );
  });

  it('닿지 못한 회는 이 갈래로 오지 않는다 — 제 문장을 따로 쓴다', () => {
    const unreached = cryptoToggleFailNote(5, false, new Error('Network request failed'));
    expect(unreached).toContain(NETWORK_FAIL_TEXT);
    expect(unreached).not.toContain(DEFAULT_QUOTE_FAIL_HINT);
  });

  it('사유가 무엇이든 「서버에 반영되지 않았습니다」는 첫 줄에 남는다 — 성공으로 위장하지 않는다(§178)', () => {
    for (const err of [
      new Error('API Error: 400 — upbit API KEY 미등록'),
      new Error('인증 만료'),
      new Error('Network request failed'),
      new Error('API Error: 500'),
      null,
    ]) {
      expect(cryptoToggleFailNote(4, true, err).startsWith('서버에 반영되지 않았습니다.')).toBe(true);
    }
  });

  it('제목은 시작·중지 어느 갈래에서도 참이라 종전 그대로다', () => {
    expect(CRYPTO_TOGGLE_FAIL_TITLE).toBe('전략 상태를 변경하지 못했습니다');
  });
});
