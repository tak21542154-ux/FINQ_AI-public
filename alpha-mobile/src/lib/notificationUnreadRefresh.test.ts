import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { bindUnreadRefresh } from './notificationUnreadRefresh';
import { emitNotificationReceived, subscribeNotificationReceived } from './notificationBus';

describe('bindUnreadRefresh — 머무는 동안 도착한 알림도 센다', () => {
  it('푸시가 도착하면 다시 센다', () => {
    const recount = vi.fn();
    const off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    emitNotificationReceived();
    expect(recount).toHaveBeenCalledTimes(1);
    off();
  });

  it('여러 번 도착하면 그 수만큼 센다', () => {
    const recount = vi.fn();
    const off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    emitNotificationReceived();
    emitNotificationReceived();
    emitNotificationReceived();
    expect(recount).toHaveBeenCalledTimes(3);
    off();
  });

  it('★묶기 전에는 0건이다★ — 구독 없이 온 회는 세지 않는다', () => {
    const recount = vi.fn();
    emitNotificationReceived();
    const off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    expect(recount).not.toHaveBeenCalled();
    off();
  });

  it('★그만둔 뒤에 도착한 회는 0건 센다★ — 떠난 화면이 조회를 내보내지 않는다', () => {
    const recount = vi.fn();
    const off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    off();
    emitNotificationReceived();
    expect(recount).not.toHaveBeenCalled();
  });

  it('버스가 이미 지운 리스너를 한 번 더 불러도 세지 않는다', () => {
    const recount = vi.fn();
    let captured: (() => void) | null = null;
    const off = bindUnreadRefresh((l) => {
      captured = l;
      return () => {};
    }, recount);
    off();
    captured!();
    expect(recount).not.toHaveBeenCalled();
  });

  it('두 번 그만둬도 안전하다 — 구독 해제는 한 번만 부른다', () => {
    const unsub = vi.fn();
    const off = bindUnreadRefresh(() => unsub, vi.fn());
    off();
    off();
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('구독 해제가 터져도 삼킨다 — 그 뒤에 온 회도 세지 않는다', () => {
    const recount = vi.fn();
    let captured: (() => void) | null = null;
    const off = bindUnreadRefresh((l) => {
      captured = l;
      return () => { throw new Error('boom'); };
    }, recount);
    expect(() => off()).not.toThrow();
    captured!();
    expect(recount).not.toHaveBeenCalled();
  });

  it('두 배지(상단줄 점·시스템 탭)가 같은 회에 같이 센다', () => {
    const header = vi.fn();
    const systemTab = vi.fn();
    const offHeader = bindUnreadRefresh(subscribeNotificationReceived, header);
    const offSystem = bindUnreadRefresh(subscribeNotificationReceived, systemTab);
    emitNotificationReceived();
    expect(header).toHaveBeenCalledTimes(1);
    expect(systemTab).toHaveBeenCalledTimes(1);
    offHeader();
    offSystem();
  });

  it('한쪽이 터져도 나머지 배지는 갱신된다(버스가 삼킨다)', () => {
    const good = vi.fn();
    const offBad = bindUnreadRefresh(subscribeNotificationReceived, () => {
      throw new Error('boom');
    });
    const offGood = bindUnreadRefresh(subscribeNotificationReceived, good);
    expect(() => emitNotificationReceived()).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
    offBad();
    offGood();
  });

  it('★수명이 포커스와 같다★ — 떠났다 돌아오면 다시 듣는다', () => {
    const recount = vi.fn();
    let off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    off();
    emitNotificationReceived();
    expect(recount).not.toHaveBeenCalled();
    off = bindUnreadRefresh(subscribeNotificationReceived, recount);
    emitNotificationReceived();
    expect(recount).toHaveBeenCalledTimes(1);
    off();
  });
});

/**
 * 배선은 `src/hooks/**` 에 있어 vitest include 밖이다(`vitest.config.ts` 머리말 —
 * `react-native` 를 import 하는 파일은 여기서 못 돌린다). 그래서 **소스를 직접 열어**
 * 잰다 — 이 배선이 사라지는 날 이 시험이 먼저 빨강이 된다.
 */
describe('배선 — useNotificationUnread 가 「푸시 도착」을 듣는가(소스로 잰다)', () => {
  const src = readFileSync(
    join(__dirname, '..', 'hooks', 'useNotificationUnread.ts'),
    'utf-8',
  );

  it('버스와 묶는 한 벌을 둘 다 import 한다', () => {
    expect(src).toContain("from '../lib/notificationBus'");
    expect(src).toContain("from '../lib/notificationUnreadRefresh'");
  });

  it('`bindUnreadRefresh(subscribeNotificationReceived, …)` 로 묶는다', () => {
    expect(src).toMatch(/bindUnreadRefresh\(\s*subscribeNotificationReceived\s*,/);
  });

  it('★수명이 포커스와 같다★ — `useFocusEffect` 안에서 묶고 정리에서 푼다', () => {
    const focus = src.indexOf('useFocusEffect');
    const bind = src.indexOf('bindUnreadRefresh(subscribeNotificationReceived');
    expect(focus).toBeGreaterThan(-1);
    expect(bind).toBeGreaterThan(focus);
    expect(src).toMatch(/return \(\) => \{ off\(\);/);
  });

  it('★타이머는 여전히 0개다★ — 주기 조회를 걸지 않았다(폰 배터리)', () => {
    expect(src).not.toContain('setInterval');
    expect(src).not.toContain('setTimeout');
  });
});
