import { describe, it, expect, vi } from 'vitest';
import { installGlobalErrorNotice, type ErrorUtilsLike } from './installGlobalErrorNotice';
import { GLOBAL_ERROR_TITLE, createNoticeGate } from './globalErrorNotice';
import { createRecentErrorLog } from './recentErrors';

function fakeErrorUtils() {
  let handler: ((err: unknown, isFatal?: boolean) => void) | undefined;
  const eu: ErrorUtilsLike = {
    getGlobalHandler: () => handler,
    setGlobalHandler: h => {
      handler = h;
    },
  };
  return {
    eu,
    fire: (err: unknown, isFatal?: boolean) => handler?.(err, isFatal),
    current: () => handler,
  };
}

function base(overrides: Record<string, unknown> = {}) {
  const notify = vi.fn();
  return {
    notify,
    opts: {
      notify,
      now: () => 0,
      gate: createNoticeGate(0, 0),
      errorUtils: null,
      enableRejectionTracker: null,
      warn: () => {},
      // 앱 공용 기록(`recentErrors`)을 테스트가 더럽히지 않게 제 것을 넣는다.
      log: createRecentErrorLog(),
      ...overrides,
    },
  };
}

describe('던져진 오류(ErrorUtils)', () => {
  it('고객에게 알린다', () => {
    const f = fakeErrorUtils();
    const { notify, opts } = base({ errorUtils: f.eu });
    installGlobalErrorNotice(opts as never);
    f.fire(new Error('잔고를 불러오지 못했습니다'));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain('잔고를 불러오지 못했습니다');
    expect(notify.mock.calls[0][1]).toMatch(/자동으로 접수되지 않습니다/);
  });

  it('★먼저 있던 핸들러를 그대로 이어 부른다★ 치명 오류 처리를 삼키지 않는다', () => {
    const prev = vi.fn();
    let handler: ((e: unknown, f?: boolean) => void) | undefined;
    const eu: ErrorUtilsLike = {
      getGlobalHandler: () => prev,
      setGlobalHandler: h => {
        handler = h;
      },
    };
    const { opts } = base({ errorUtils: eu });
    installGlobalErrorNotice(opts as never);
    const err = new Error('죽는 오류');
    handler!(err, true);
    expect(prev).toHaveBeenCalledWith(err, true);
  });

  it('이전 핸들러가 터져도 우리 알림은 이미 나갔다', () => {
    const prev = vi.fn(() => {
      throw new Error('핸들러가 또 터짐');
    });
    let handler: ((e: unknown, f?: boolean) => void) | undefined;
    const eu: ErrorUtilsLike = {
      getGlobalHandler: () => prev,
      setGlobalHandler: h => {
        handler = h;
      },
    };
    const { notify, opts } = base({ errorUtils: eu });
    installGlobalErrorNotice(opts as never);
    expect(() => handler!(new Error('원래 오류'))).not.toThrow();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('우리가 일부러 끊은 요청은 알리지 않는다', () => {
    const f = fakeErrorUtils();
    const { notify, opts } = base({ errorUtils: f.eu });
    installGlobalErrorNotice(opts as never);
    const err = new Error('Aborted');
    err.name = 'AbortError';
    f.fire(err);
    expect(notify).not.toHaveBeenCalled();
  });

  it('떼면 먼저 있던 핸들러로 되돌린다', () => {
    const prev = vi.fn();
    const f = fakeErrorUtils();
    f.eu.setGlobalHandler(prev);
    const { notify, opts } = base({ errorUtils: f.eu });
    const off = installGlobalErrorNotice(opts as never);
    off();
    expect(f.current()).toBe(prev);
    f.fire(new Error('그 뒤의 오류'));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('샌 거절(rejection tracker)', () => {
  it('★운영 빌드에서 조용히 사라지던 것을 고객에게 알린다★', () => {
    let onUnhandled: ((id: unknown, r: unknown) => void) | undefined;
    const enable = vi.fn((o: { onUnhandled: (id: unknown, r: unknown) => void }) => {
      onUnhandled = o.onUnhandled;
    });
    const { notify, opts } = base({ enableRejectionTracker: enable });
    installGlobalErrorNotice(opts as never);
    expect(enable).toHaveBeenCalledTimes(1);
    onUnhandled!(1, new Error('주문 목록을 불러오지 못했습니다'));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain('주문 목록을 불러오지 못했습니다');
  });

  it('★개발자가 보던 콘솔 줄을 뺏지 않는다★ RN 이 쓰던 문장을 그대로 남긴다', () => {
    let onUnhandled: ((id: unknown, r: unknown) => void) | undefined;
    const warn = vi.fn();
    const { opts } = base({
      warn,
      enableRejectionTracker: (o: { onUnhandled: (id: unknown, r: unknown) => void }) => {
        onUnhandled = o.onUnhandled;
      },
    });
    installGlobalErrorNotice(opts as never);
    onUnhandled!(7, new Error('boom'));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('Possible unhandled promise rejection (id: 7)');
    expect(warn.mock.calls[0][0]).toContain('boom');
  });

  it('사유를 못 뽑아도 실패했다는 사실은 알린다', () => {
    let onUnhandled: ((id: unknown, r: unknown) => void) | undefined;
    const { notify, opts } = base({
      enableRejectionTracker: (o: { onUnhandled: (id: unknown, r: unknown) => void }) => {
        onUnhandled = o.onUnhandled;
      },
    });
    installGlobalErrorNotice(opts as never);
    onUnhandled!(2, {});
    expect(notify).toHaveBeenCalledWith(GLOBAL_ERROR_TITLE, expect.any(String));
  });

  it('추적기를 못 켜도 던져진 오류 쪽은 그대로 듣는다', () => {
    const f = fakeErrorUtils();
    const { notify, opts } = base({
      errorUtils: f.eu,
      enableRejectionTracker: () => {
        throw new Error('Hermes 아님');
      },
    });
    expect(() => installGlobalErrorNotice(opts as never)).not.toThrow();
    f.fire(new Error('그래도 알린다'));
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('떼고 나면 뒤늦게 온 거절에도 아무 말 안 한다(추적기는 끌 수 없다)', () => {
    let onUnhandled: ((id: unknown, r: unknown) => void) | undefined;
    const { notify, opts } = base({
      enableRejectionTracker: (o: { onUnhandled: (id: unknown, r: unknown) => void }) => {
        onUnhandled = o.onUnhandled;
      },
    });
    const off = installGlobalErrorNotice(opts as never);
    off();
    onUnhandled!(3, new Error('나중에 온 것'));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('되풀이 묶기와 안전장치', () => {
  it('같은 사유가 폴링으로 되풀이돼도 한 번만 뜬다', () => {
    const f = fakeErrorUtils();
    let t = 0;
    const { notify, opts } = base({
      errorUtils: f.eu,
      now: () => t,
      gate: createNoticeGate(60_000, 0),
    });
    installGlobalErrorNotice(opts as never);
    for (let i = 0; i < 5; i++) {
      t = i * 1_000;
      f.fire(new Error('시세를 불러오지 못했습니다'));
    }
    expect(notify).toHaveBeenCalledTimes(1);
    t = 61_000;
    f.fire(new Error('시세를 불러오지 못했습니다'));
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('알리다가 터져도 앱으로 다시 던지지 않는다', () => {
    const f = fakeErrorUtils();
    const { opts } = base({
      errorUtils: f.eu,
      notify: () => {
        throw new Error('토스트가 터짐');
      },
    });
    installGlobalErrorNotice(opts as never);
    expect(() => f.fire(new Error('원래 오류'))).not.toThrow();
  });

  it('두 통로가 다 없어도 설치는 조용히 성공한다', () => {
    const { opts } = base();
    expect(() => installGlobalErrorNotice(opts as never)()).not.toThrow();
  });
});


// ─────────────────────────────────────────────────────────────────────────────
// 조각 ⓑ-1″ — 배너가 사라져도 게시판에 옮겨 적을 재료는 남아야 한다
// ─────────────────────────────────────────────────────────────────────────────
describe('사라진 배너를 담아 두기', () => {
  it('알린 오류를 기록에 담는다', () => {
    const f = fakeErrorUtils();
    const log = createRecentErrorLog();
    const { opts } = base({ errorUtils: f.eu, log });
    installGlobalErrorNotice(opts as never);
    f.fire(new Error('시세를 불러오지 못했습니다'));
    const [item] = log.list();
    expect(log.list()).toHaveLength(1);
    expect(item.text).toContain('시세를 불러오지 못했습니다');
    expect(item.count).toBe(1);
  });

  it('★문지기에 막혀 배너가 안 떠도 횟수는 센다★ 몇 번 떴는가가 아니라 몇 번 일어났는가다', () => {
    const f = fakeErrorUtils();
    const log = createRecentErrorLog();
    const { notify, opts } = base({
      errorUtils: f.eu,
      log,
      gate: createNoticeGate(60_000, 0),
      now: () => 0,
    });
    installGlobalErrorNotice(opts as never);
    for (let i = 0; i < 5; i += 1) f.fire(new Error('시세를 불러오지 못했습니다'));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(log.list()).toHaveLength(1);
    expect(log.list()[0].count).toBe(5);
  });

  it('알리지 않기로 한 것(우리가 끊은 요청)은 기록에도 안 담는다', () => {
    const f = fakeErrorUtils();
    const log = createRecentErrorLog();
    const err = new Error('Aborted');
    err.name = 'AbortError';
    const { notify, opts } = base({ errorUtils: f.eu, log });
    installGlobalErrorNotice(opts as never);
    f.fire(err);
    expect(notify).not.toHaveBeenCalled();
    expect(log.list()).toEqual([]);
  });

  it('샌 거절도 담는다', () => {
    const log = createRecentErrorLog();
    let opt: { onUnhandled: (id: unknown, r: unknown) => void } | null = null;
    const { opts } = base({
      log,
      enableRejectionTracker: (o: never) => {
        opt = o;
      },
    });
    installGlobalErrorNotice(opts as never);
    opt!.onUnhandled(1, new Error('주문 목록을 불러오지 못했습니다'));
    expect(log.list()[0].text).toContain('주문 목록을 불러오지 못했습니다');
  });

  it('담다가 터져도 알림은 그대로 뜬다 — 기록은 부수적이다', () => {
    const f = fakeErrorUtils();
    const { notify, opts } = base({
      errorUtils: f.eu,
      log: {
        record: () => {
          throw new Error('기록이 터짐');
        },
        list: () => [],
        clear: () => {},
      },
    });
    installGlobalErrorNotice(opts as never);
    expect(() => f.fire(new Error('원래 오류'))).not.toThrow();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('뗀 뒤에는 담지도 않는다', () => {
    const f = fakeErrorUtils();
    const log = createRecentErrorLog();
    const { opts } = base({ errorUtils: f.eu, log });
    const off = installGlobalErrorNotice(opts as never);
    off();
    f.fire(new Error('뗀 뒤의 오류'));
    expect(log.list()).toEqual([]);
  });
});
