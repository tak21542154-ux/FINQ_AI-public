import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABEL,
  filterByNotificationKind,
  notificationKind,
  notificationKindEmptyNote,
} from './notificationKindFilter';

const row = (id: string, type: string) => ({ id, type });

describe('notificationKind', () => {
  it('다섯은 그대로 받는다', () => {
    for (const k of NOTIFICATION_KINDS) expect(notificationKind(k)).toBe(k);
  });

  it('모르는 종류는 지어내지 않고 system 으로 받는다', () => {
    // ★서버가 여섯째를 늘리는 날 폰이 그 줄을 «잃지» 않아야 한다★
    for (const bad of ['MARGIN_CALL', '', '  ', null, undefined, 0, {}]) {
      expect(notificationKind(bad)).toBe('system');
    }
  });

  it('대소문자·여백은 서버 쪽 꼴을 받아 준다', () => {
    expect(notificationKind(' STOP_LOSS ')).toBe('stop_loss');
    expect(notificationKind('Execution')).toBe('execution');
  });
});

describe('filterByNotificationKind', () => {
  const items = [
    row('a', 'execution'),
    row('b', 'stop_loss'),
    row('c', 'system'),
    row('d', 'target'),
    row('e', 'signal'),
    row('f', 'stop_loss'),
  ];

  it('전체(null)는 손대지 않고 순서까지 그대로다', () => {
    expect(filterByNotificationKind(items, null).map((i) => i.id)).toEqual([
      'a', 'b', 'c', 'd', 'e', 'f',
    ]);
  });

  it('손절·실패만 고르면 그 둘만 남고 순서가 안 바뀐다', () => {
    expect(filterByNotificationKind(items, 'stop_loss').map((i) => i.id)).toEqual(['b', 'f']);
  });

  it('다섯 칩이 빠짐없이 목록을 덮는다 — 어느 줄도 안 사라진다', () => {
    const seen = NOTIFICATION_KINDS.flatMap((k) =>
      filterByNotificationKind(items, k).map((i) => i.id),
    );
    expect(seen.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('모르는 종류가 온 줄은 브리핑·요약 칩에 담긴다(사라지지 않는다)', () => {
    const withUnknown = [...items, row('g', 'MARGIN_CALL')];
    expect(filterByNotificationKind(withUnknown, 'system').map((i) => i.id)).toEqual(['c', 'g']);
    const seen = NOTIFICATION_KINDS.flatMap((k) =>
      filterByNotificationKind(withUnknown, k).map((i) => i.id),
    );
    expect(seen).toHaveLength(withUnknown.length);
  });

  it('원래 배열을 건드리지 않는다', () => {
    const src = [...items];
    filterByNotificationKind(src, 'target');
    expect(src.map((i) => i.id)).toEqual(items.map((i) => i.id));
  });
});

describe('notificationKindEmptyNote (§178)', () => {
  it('종류를 안 골랐으면 화면 종전 문구를 쓰게 null 을 준다', () => {
    expect(notificationKindEmptyNote(null, false)).toBeNull();
    expect(notificationKindEmptyNote(null, true)).toBeNull();
  });

  it('골라서 0건이면 「알림이 없다」가 아니라 «그 종류가» 없다고 말한다', () => {
    expect(notificationKindEmptyNote('stop_loss', false)).toBe('「손절·실패」 알림이 없습니다');
    expect(notificationKindEmptyNote('execution', true)).toBe('안 읽은 「체결」 알림이 없습니다');
  });

  it('다섯 다 제 이름을 되읽어 준다', () => {
    for (const k of NOTIFICATION_KINDS) {
      expect(notificationKindEmptyNote(k, false)).toContain(NOTIFICATION_KIND_LABEL[k]);
    }
  });
});

/**
 * ★표를 베껴 적지 않는다★ 종류 이름·칩 순서의 정본은 PC 알림함이다. 여기서 사본을
 * 만들면 한쪽만 고쳐지는 날 두 기기가 「체결」을 다른 이름으로 부른다 — 그래서 이
 * 시험은 PC 파일을 **직접 열어** 잰다.
 */
describe('PC 알림함과 같은 이름·같은 순서다 (사본 금지)', () => {
  const root = join(__dirname, '..', '..', '..');
  const viewSrc = readFileSync(
    join(root, 'alpha-desktop', 'src', 'lib', 'notificationsView.ts'),
    'utf8',
  );
  const panelSrc = readFileSync(
    join(root, 'alpha-desktop', 'src', 'components', 'notifications', 'NotificationsPanel.tsx'),
    'utf8',
  );

  it('PC BADGE 의 label 과 글자까지 같다', () => {
    const badge = viewSrc.slice(viewSrc.indexOf('const BADGE'));
    for (const k of NOTIFICATION_KINDS) {
      const m = new RegExp(`${k}:[ ]*[{][^}]*label:[ ]*'([^']+)'`).exec(badge);
      expect(m, `PC BADGE 에 ${k} 가 없다`).not.toBeNull();
      expect(m![1]).toBe(NOTIFICATION_KIND_LABEL[k]);
    }
  });

  it('PC FILTERS 의 칩 순서와 같고, 어느 쪽에도 없는 종류가 0건이다', () => {
    // 표 시작은 `= [` 다 — `const FILTERS` 뒤의 첫 `]` 는 타입(`[]`) 쪽이라 못 쓴다.
    const open = panelSrc.indexOf('= [', panelSrc.indexOf('const FILTERS'));
    const filters = panelSrc.slice(open, panelSrc.indexOf(']', open));
    const ids = [...filters.matchAll(/id: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(ids).toEqual([...NOTIFICATION_KINDS]);
  });
});
