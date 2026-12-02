import { describe, it, expect } from 'vitest';
import {
  resolveFillIsMock,
  fillAccountTag,
  fillNotificationTitle,
  FILL_ACCOUNT_LIVE_NOTE,
  FILL_ACCOUNT_PAPER_NOTE,
} from './fillAccountTag';

describe('resolveFillIsMock — 서버 값이 먼저, 없으면 스토어, 그래도 없으면 모른다', () => {
  const rows = [
    { id: 1, is_mock: true },
    { id: 2, is_mock: false },
  ];

  it('서버가 실어 준 값을 그대로 쓴다', () => {
    expect(resolveFillIsMock(true, 2, rows)).toBe(true);
    expect(resolveFillIsMock(false, 1, rows)).toBe(false);
  });

  it('구 백엔드(값 없음)면 같은 id 의 계좌로 가른다', () => {
    expect(resolveFillIsMock(undefined, 1, rows)).toBe(true);
    expect(resolveFillIsMock(null, 2, rows)).toBe(false);
  });

  it('★모르면 null★ 계좌를 못 찾으면 실계좌라고 단정하지 않는다', () => {
    expect(resolveFillIsMock(undefined, 99, rows)).toBeNull();
    expect(resolveFillIsMock(undefined, 1, [])).toBeNull();
    expect(resolveFillIsMock(undefined, 1, null)).toBeNull();
    expect(resolveFillIsMock(undefined, null, rows)).toBeNull();
  });

  it('스토어 줄에 is_mock 이 없으면 그것도 모르는 것이다', () => {
    expect(resolveFillIsMock(undefined, 3, [{ id: 3 }])).toBeNull();
    expect(resolveFillIsMock(undefined, 3, [{ id: 3, is_mock: null }])).toBeNull();
  });
});

describe('fillAccountTag — 뱃지', () => {
  it('모의는 「모의」, 실계좌는 「실계좌」', () => {
    expect(fillAccountTag(true).label).toBe('모의');
    expect(fillAccountTag(false).label).toBe('실계좌');
  });

  it('실계좌만 live 다 — 색을 가르는 근거', () => {
    expect(fillAccountTag(false).live).toBe(true);
    expect(fillAccountTag(true).live).toBe(false);
  });

  it('★모르면 아무 말도 하지 않는다(§178)★ 뱃지 자체를 그리지 않는다', () => {
    for (const v of [null, undefined]) {
      const t = fillAccountTag(v);
      expect(t.label).toBeNull();
      expect(t.note).toBeNull();
      expect(t.live).toBe(false);
    }
  });

  it('설명 문장은 PC 와 같은 글자다 — 같은 체결을 다르게 부르지 않는다', () => {
    expect(fillAccountTag(true).note).toBe(FILL_ACCOUNT_PAPER_NOTE);
    expect(fillAccountTag(false).note).toBe(FILL_ACCOUNT_LIVE_NOTE);
    expect(FILL_ACCOUNT_PAPER_NOTE).toContain('실제 돈은 나가지 않았습니다');
    expect(FILL_ACCOUNT_LIVE_NOTE).toContain('실제 자금이 움직였습니다');
  });
});

describe('fillNotificationTitle — 앱을 안 볼 때 읽는 유일한 줄', () => {
  it('아는 계좌면 화면 뱃지와 같은 글자를 앞에 붙인다', () => {
    expect(fillNotificationTitle('buy', false)).toBe('실계좌 매수 체결');
    expect(fillNotificationTitle('sell', false)).toBe('실계좌 매도 체결');
    expect(fillNotificationTitle('buy', true)).toBe('모의 매수 체결');
    expect(fillNotificationTitle('sell', true)).toBe('모의 매도 체결');
  });

  it('★모르면 종전 그대로★ 알림은 되돌릴 수 없다 — 지어내지 않는다', () => {
    expect(fillNotificationTitle('buy', null)).toBe('매수 체결');
    expect(fillNotificationTitle('sell', undefined)).toBe('매도 체결');
  });

  it('모르는 side 는 매도로 적던 종전 규칙 그대로다(문구를 새로 만들지 않았다)', () => {
    expect(fillNotificationTitle('', null)).toBe('매도 체결');
  });

  it('알림 제목이 뱃지와 두 벌이 되지 않는다', () => {
    for (const v of [true, false]) {
      const label = fillAccountTag(v).label!;
      expect(fillNotificationTitle('buy', v).startsWith(label)).toBe(true);
    }
  });
});
