/**
 * 주 소켓(`services/websocket.ts`)이 **토큰을 싣는가** — 그리고 「못 썼다」는 답을 읽는가.
 *
 * ★왜 소스를 읽나★ 그 모듈은 `@react-native-async-storage/async-storage` 를 import 해
 * vitest 가 그대로 못 읽는다(`wsReauthWiring.test.ts` 와 같은 사정). 순수 판정은
 * `wsReauth.test.ts` 가 보고, 여기서는 **그 판정이 연결부에 걸려 있는지**만 못 박는다.
 *
 * ★무엇이 결함이었나(2026-09-30)★ 이 소켓은 `new WebSocket(WS_URL)` — 토큰을 한 글자도
 * 싣지 않아 **언제나 익명**이었다. 그래서 주인에게만 가는 것(`send_to_user`)은 한 건도
 * 못 받는다. 잔고 스냅샷(`instance_sync`)이 종전에는 **전체 방송**이라 그 사실이 가려져
 * 있었고, 백엔드가 그 방송을 주인 한 사람에게로 좁히는 순간 **내 잔고마저 못 받는다.**
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const WS = readFileSync(resolve(__dirname, '../services/websocket.ts'), 'utf-8');

describe('services/websocket — 토큰 배선', () => {
  it('저장된 액세스 토큰을 읽어 쿼리로 싣는다', () => {
    expect(WS).toContain("AsyncStorage.getItem(TOKEN_KEY)");
    expect(WS).toContain('`${WS_URL}?token=${encodeURIComponent(token)}`');
  });

  it('★토큰 없이 맺는 자리가 남아 있지 않다★ (익명 갈래는 삼항의 else 하나뿐)', () => {
    // 맺는 자리가 `WS_URL` 을 **그대로** 쓰면 토큰이 통째로 빠진 회가 산다.
    // (머리말이 종전 코드를 인용하므로 «맺는 문장» 만 본다.)
    expect(WS).toMatch(/this\.ws = new WebSocket\(url\)/);
    expect(WS).not.toMatch(/this\.ws = new WebSocket\(WS_URL\)/);
  });

  it('토큰이 없으면 종전대로 익명으로 맺는다 — 비로그인 시세를 끊지 않는다', () => {
    expect(WS).toMatch(/token \?[^:]+: WS_URL/);
  });

  it('판정을 import 해서 쓴다(제 사본을 짓지 않는다)', () => {
    expect(WS).toContain("from '../lib/wsReauth'");
    expect(WS).toContain('shouldReauthWs(');
    expect(WS).not.toMatch(/auth\s*===\s*['"]token_rejected['"]/);
  });

  it('connected 메시지를 읽는다', () => {
    expect(WS).toMatch(/msg\.type === 'connected'/);
  });

  it('재발급은 한 벌(api/client refreshAccessToken)을 부른다', () => {
    expect(WS).toContain('api.refreshAccessToken(');
  });

  it('★한 번만★ 플래그로 막는다', () => {
    expect(WS).toMatch(/this\.reauthTried\s*=\s*true/);
  });

  it('재발급 뒤 받은 토큰으로 다시 맺는다(저장이 끝나길 기다리지 않는다)', () => {
    expect(WS).toContain('this.freshToken = token');
    expect(WS).toMatch(/let token: string \| null = this\.freshToken/);
  });

  it('세션이 바뀌면 다시 맺을 손잡이가 있다', () => {
    expect(WS).toMatch(/\breconnect\(\)\s*\{/);
  });
});

describe('store/auth — 로그인·로그아웃이 주 소켓을 다시 맺는다', () => {
  const AUTH = readFileSync(resolve(__dirname, '../store/auth.ts'), 'utf-8');

  it('커뮤니티 소켓과 **같은 자리**에서 부른다 — 한쪽만 갈리면 답이 두 벌이 된다', () => {
    expect(AUTH).toContain("from '../services/websocket'");
    // 로그인(세션 생성)·로그아웃 두 자리 모두.
    expect(AUTH.match(/alphaWs\.reconnect\(\)/g)?.length).toBe(2);
    expect(AUTH.match(/communityRealtime\.reconnect\(\)/g)?.length).toBe(2);
  });
});
