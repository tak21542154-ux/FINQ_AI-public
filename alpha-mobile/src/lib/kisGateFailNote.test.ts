// 「🔌 KIS 실거래 게이트」 상태 조회가 막혔을 때의 안내문 (2026-10-02)
//
// ★이 회차가 고친 것은 «경로가 틀렸다» 다★ 종전 손글씨는 `/api/kis/gate` 였고
// 그 경로는 백엔드에 **없다**. 그래서 ⑴ 적히는 경로가 요청과 같은 값인지,
// ⑵ 로그인 전 갈래에 그 줄이 안 붙는지 둘을 못 박는다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kisGateFailNote, KIS_GATE_ROUTE } from './kisGateFailNote';
import { DEFAULT_QUOTE_FAIL_HINT, NOT_LOGGED_IN_TEXT } from './quoteFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

const TAIL = '요청: KIS 실거래 게이트 /api/brokers/kis/gate-status';

// `src/api/client.ts` 가 던지는 모양 그대로. 화면은 `.catch((e) => …)` 로 받는다.
const err = (msg: string) => new Error(msg);

describe('★없는 경로를 고객에게 주지 않는다★', () => {
  it('적히는 경로는 백엔드에 실제로 있는 것이다', () => {
    expect(KIS_GATE_ROUTE.path).toBe('/api/brokers/kis/gate-status');
  });

  // ★이 시험이 이 회차의 못이다★ 종전 글자로 되돌리면 여기서 빨강이 난다.
  it('종전 손글씨 경로(`/api/kis/gate`)는 어디에도 남지 않았다', () => {
    expect(KIS_GATE_ROUTE.path).not.toBe('/api/kis/gate');
    expect(kisGateFailNote(err('인증 만료'))).not.toContain('/api/kis/gate ');
    expect(kisGateFailNote(err('인증 만료')).endsWith('/api/kis/gate')).toBe(false);
  });

  // ★사본이 0곳인지 소스로 센다★ 상수를 옳게 적어 두고 요청은 딴 경로를 두드리면
  //   고객에게 주는 단서는 다시 거짓이 된다. 요청이 이 상수를 쓰는지 직접 본다.
  it('요청(`client.getKisGateStatus`)이 이 상수를 그대로 쓴다 — 베낀 경로 0곳', () => {
    const src = readFileSync(resolve(__dirname, '..', 'api', 'client.ts'), 'utf8');
    const fn = src.slice(src.indexOf('getKisGateStatus()'));
    const body = fn.slice(0, fn.indexOf('\n  }'));
    expect(body).toContain('KIS_GATE_ROUTE.path');
    expect(body).not.toContain("'/api/");
  });
});

describe('kisGateFailNote — 사유는 받은 말 그대로, 뒤에 라우트 한 줄', () => {
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    expect(kisGateFailNote(err('인증 만료'))).toBe(`인증 만료\n${TAIL}`);
  });

  it('백엔드가 지은 사유는 접두사를 떼고 그대로 전한다', () => {
    expect(kisGateFailNote(err('API Error: 503 — 게이트 상태를 읽지 못했습니다'))).toBe(
      `게이트 상태를 읽지 못했습니다\n${TAIL}`,
    );
  });

  it('사유 없이 상태코드만 온 회차도 코드가 화면에 남는다', () => {
    const note = kisGateFailNote(err('API Error: 502'));
    expect(note).toContain(DEFAULT_QUOTE_FAIL_HINT);
    expect(note).toContain('API Error: 502');
    expect(note).toContain(TAIL);
  });

  it('서버에 닿지 못한 회차는 영어를 그대로 싣지 않는다', () => {
    const note = kisGateFailNote(err('Network request failed'));
    expect(note).toBe(`${NETWORK_FAIL_TEXT}\n${TAIL}`);
    expect(note).not.toContain('Network request failed');
  });
});

describe('★로그인 전은 고장이 아니다 — 경로를 붙이지 않는다★', () => {
  // 종전 손글씨는 `apiErrorText` 뒤에 라우트 줄을 **무조건** 이어 붙였다.
  // 앱을 처음 연 고객이 「로그인이 필요합니다」 밑에서 서버 경로를 읽었다.
  it.each(['Not authenticated', 'API Error: 401 — Not authenticated', '유효하지 않은 토큰입니다.'])(
    '%s — 「로그인하시면 볼 수 있습니다.」 한 줄뿐이다',
    (msg) => {
      const note = kisGateFailNote(err(msg));
      expect(note).toBe(NOT_LOGGED_IN_TEXT);
      expect(note).not.toContain('요청:');
      expect(note).not.toContain('/api/');
    },
  );
});
