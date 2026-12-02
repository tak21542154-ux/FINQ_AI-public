import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ `notificationUnreadAfterFetch` 가
 * 아무리 옳아도, 배지를 앉히는 자리가 서버의 `partial` 칸을 안 넘기면 고객 화면은
 * 종전 그대로다(`api/client.sessionExpired.test.ts` 와 같은 까닭).
 * 훅은 `useFocusEffect`·AsyncStorage 를 타서 이 러너가 못 돌리므로 소스로 센다.
 */
const HOOK = readFileSync(
  join(__dirname, '..', 'hooks', 'useNotificationUnread.ts'),
  'utf-8',
);

describe('useNotificationUnread — 반쪽 조회 배선', () => {
  it('배지에 앉히는 자리가 한 벌 판정을 거친다', () => {
    expect(HOOK).toMatch(/setUnread\(\s*\(prev\)\s*=>\s*notificationUnreadAfterFetch\(/);
  });

  it('서버가 준 `partial` 칸을 그대로 넘긴다 — 화면이 지어내지 않는다', () => {
    expect(HOOK).toMatch(/notificationUnreadAfterFetch\(prev,\s*counted,\s*r\.data\?\.partial\)/);
  });

  it('세는 규칙은 여전히 한 벌이다 — 배지가 목록과 갈리지 않는다', () => {
    expect(HOOK).toContain('notificationUnreadCount(items, local)');
  });
});
