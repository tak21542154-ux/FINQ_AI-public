/**
 * ★왜 소스를 읽나★ `hooks/useCommunityRealtime.ts` 는 `react-native` 를 import 해
 * vitest 가 그대로 못 읽는다(`vitest.config.mts` 머리말). 순수 판정은
 * `wsReauth.test.ts` 가 보고, 여기서는 **그 판정이 실제로 연결부에 걸려 있는지**만
 * 못 박는다 — 판정만 있고 부르는 자리가 0곳이면 고객 화면은 한 픽셀도 안 바뀐다.
 * (PC 의 `wsReauthWiring.test.ts` 와 같은 수다.)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HOOK = readFileSync(resolve(__dirname, '../hooks/useCommunityRealtime.ts'), 'utf-8');

describe('useCommunityRealtime — 재발급 배선', () => {
  it('판정을 import 해서 쓴다(제 사본을 짓지 않는다)', () => {
    expect(HOOK).toContain("from '../lib/wsReauth'");
    expect(HOOK).toContain('shouldReauthWs(');
    expect(HOOK).not.toMatch(/auth\s*===\s*['"]token_rejected['"]/);
  });

  it('connected 메시지를 읽는다', () => {
    expect(HOOK).toMatch(/msg\.type === 'connected'/);
  });

  it('재발급은 한 벌(api/client refreshAccessToken)을 부른다', () => {
    expect(HOOK).toContain('api.refreshAccessToken(');
  });

  it('★한 번만★ 플래그로 막는다', () => {
    expect(HOOK).toMatch(/this\.reauthTried\s*=\s*true/);
  });

  it('재발급 뒤 받은 토큰으로 다시 맺는다(저장이 끝나길 기다리지 않는다)', () => {
    expect(HOOK).toContain('this.freshToken = token');
    expect(HOOK).toMatch(/let token: string \| null = this\.freshToken/);
  });
});
