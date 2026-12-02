import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { SOCIAL_LOGIN_ENABLED } from './featureFlags';

describe('소셜 로그인 플래그', () => {
  it('false 이고 login.tsx 가 플래그로 버튼 블록을 감싼다', () => {
    expect(SOCIAL_LOGIN_ENABLED).toBe(false);
    const src = readFileSync(join(__dirname, '../../app/login.tsx'), 'utf8');
    expect(src).toContain("SOCIAL_LOGIN_ENABLED } from '../src/lib/featureFlags'");
    expect(src).toMatch(/\{SOCIAL_LOGIN_ENABLED && \(\s*<>[\s\S]*handleSnsLogin\('kakao'\)[\s\S]*handleSnsLogin\('google'\)[\s\S]*<\/>\s*\)\}/);
  });
});
