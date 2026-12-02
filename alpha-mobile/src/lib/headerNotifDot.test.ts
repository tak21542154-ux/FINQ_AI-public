import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  headerNotifAccessibilityLabel,
  shouldShowHeaderNotifDot,
} from './headerNotifDot';
import { NOTIFICATION_BADGE_MAX, notificationBadgeText } from './notificationsRead';

describe('shouldShowHeaderNotifDot — 점을 켤 회인가', () => {
  it('안 읽은 것이 없으면 안 켠다 — 종전에는 이 회에도 빨갰다', () => {
    expect(shouldShowHeaderNotifDot(0)).toBe(false);
  });

  it('한 건이라도 있으면 켠다', () => {
    expect(shouldShowHeaderNotifDot(1)).toBe(true);
    expect(shouldShowHeaderNotifDot(12)).toBe(true);
    expect(shouldShowHeaderNotifDot(1000)).toBe(true);
  });

  it('모르는 회에는 안 켠다(§178) — 수가 아니거나 0 이하', () => {
    for (const bad of [-1, NaN, Infinity, null, undefined, '3', {}, []]) {
      expect(shouldShowHeaderNotifDot(bad)).toBe(false);
    }
  });

  it('★배지가 숫자를 찍는 회와 «정확히 같은 회»에만 켜진다★ 둘이 갈리면 고객이 어느 쪽을 믿을지 모른다', () => {
    for (const n of [-2, -1, 0, 0.4, 1, 1.9, 2, 98, 99, 100, 5000, NaN, null, undefined, '7']) {
      expect(shouldShowHeaderNotifDot(n)).toBe(notificationBadgeText(n) !== null);
    }
  });
});

describe('headerNotifAccessibilityLabel — 점을 못 보는 고객이 듣는 말', () => {
  it('켤 수가 아닌 회에는 종전 라벨 그대로다 — 없는 말을 안 붙인다', () => {
    expect(headerNotifAccessibilityLabel(0)).toBe('알림');
    expect(headerNotifAccessibilityLabel(undefined)).toBe('알림');
    expect(headerNotifAccessibilityLabel(-1)).toBe('알림');
  });

  it('건수를 읽어 준다', () => {
    expect(headerNotifAccessibilityLabel(1)).toBe('알림 · 안 읽음 1건');
    expect(headerNotifAccessibilityLabel(12)).toBe('알림 · 안 읽음 12건');
  });

  it('★많은 회의 표식은 배지와 같은 한 벌이다★', () => {
    expect(headerNotifAccessibilityLabel(NOTIFICATION_BADGE_MAX + 1))
      .toBe(`알림 · 안 읽음 ${NOTIFICATION_BADGE_MAX}+건`);
  });

  it('라벨이 켜지는 회와 점이 켜지는 회가 같다', () => {
    for (const n of [0, 1, 99, 100, -1, NaN, null, undefined]) {
      expect(headerNotifAccessibilityLabel(n) !== '알림').toBe(shouldShowHeaderNotifDot(n));
    }
  });
});

/**
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ 판정이 아무리 옳아도 헤더가 그것을
 * 안 부르면 점은 종전처럼 언제나 빨갛다. 헤더·레이아웃은 `expo-router`·
 * `@expo/vector-icons` 를 타서 이 러너가 못 그리므로 **소스로 센다**
 * (`notificationUnreadSource.test.ts` 와 같은 까닭).
 */
const HEADER = readFileSync(join(__dirname, '..', 'ui', 'TopHeader.tsx'), 'utf-8');
const TAB_LAYOUT = readFileSync(
  join(__dirname, '..', '..', 'app', '(tabs)', '_layout.tsx'),
  'utf-8',
);

describe('배선 — 상단줄 알림 점', () => {
  it('★점이 조건 없이 그려지던 자리가 사라졌다★', () => {
    // 종전: `{/* … */}` 다음 줄에 그냥 `<View style={styles.notifDot} />` 였다.
    expect(HEADER).not.toMatch(/^\s*<View style=\{styles\.notifDot\} \/>\s*$/m);
  });

  it('헤더가 한 벌 판정을 거쳐 점을 세운다', () => {
    expect(HEADER).toMatch(
      /\{shouldShowHeaderNotifDot\(props\.notificationUnread\)\s*&&\s*<View style=\{styles\.notifDot\} \/>\}/,
    );
  });

  it('접근성 라벨도 같은 한 벌이 만든다 — 굳은 `"알림"` 이 아니다', () => {
    expect(HEADER).toContain('accessibilityLabel={headerNotifAccessibilityLabel(props.notificationUnread)}');
    expect(HEADER).not.toContain('accessibilityLabel="알림"');
  });

  it('★건수는 «한 번» 세어 넘긴다★ 헤더가 탭마다 만들어지므로 헤더가 세면 조회가 탭 수만큼 나간다', () => {
    expect(HEADER).not.toContain('useNotificationUnread');
    expect(TAB_LAYOUT).toContain('useNotificationUnread');
    expect(TAB_LAYOUT).toMatch(/const notificationUnread = useNotificationUnread\(\);/);
    expect(TAB_LAYOUT).toMatch(
      /<TopHeader variant="main" notificationUnread=\{notificationUnread\} \/>/,
    );
  });

  it('세는 규칙은 여전히 한 벌이다 — 헤더가 제 셈을 짓지 않는다', () => {
    expect(HEADER).not.toContain('notificationUnreadCount');
    expect(HEADER).not.toContain('getNotifications');
  });
});
