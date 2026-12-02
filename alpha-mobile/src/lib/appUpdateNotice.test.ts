import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  appUpdateLabel,
  appUpdateNotice,
  compareVersions,
  fetchVersionWithDeadline,
  isUpdateTappable,
  parseVersion,
  VERSION_CHECK_TIMEOUT_MS,
} from './appUpdateNotice';

describe('parseVersion', () => {
  it('평범한 버전', () => expect(parseVersion('1.2.0')).toEqual([1, 2, 0]));
  it('v 접두사와 접미사를 무시한다', () =>
    expect(parseVersion('v1.2.0-rc1')).toEqual([1, 2, 0]));
  it('숫자 마디가 없으면 null', () => expect(parseVersion('unknown')).toBeNull());
  it('빈 값/비문자열은 null', () => {
    expect(parseVersion('')).toBeNull();
    expect(parseVersion(null)).toBeNull();
    expect(parseVersion(undefined)).toBeNull();
  });
});

describe('compareVersions', () => {
  it('마디 수가 달라도 0 으로 채워 비교한다', () =>
    expect(compareVersions('1.2', '1.2.0')).toBe(0));
  it('1.2.0 < 1.10.0 — 문자열 비교면 뒤집힌다', () =>
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1));
  it('더 높은 쪽이 양수', () => expect(compareVersions('2.0.0', '1.9.9')).toBe(1));
  it('한쪽이라도 못 읽으면 null', () => {
    expect(compareVersions('1.0.0', 'nightly')).toBeNull();
    expect(compareVersions(undefined, '1.0.0')).toBeNull();
  });
});

describe('appUpdateNotice', () => {
  it('서버가 모르면 아무 말도 하지 않는다 (§178)', () => {
    expect(appUpdateNotice('1.0.0', { latest_version: null, available: true })).toEqual({
      kind: 'unknown',
    });
  });

  it('응답 자체가 없으면(요청 실패) unknown', () => {
    expect(appUpdateNotice('1.0.0', null).kind).toBe('unknown');
    expect(appUpdateNotice('1.0.0', undefined).kind).toBe('unknown');
  });

  it('설치본이 낮으면 새 버전을 알린다', () => {
    expect(appUpdateNotice('1.0.0', { latest_version: '1.2.0', available: true })).toEqual({
      kind: 'update',
      latest: '1.2.0',
      downloadable: true,
    });
  });

  it('새 버전이 있어도 서버가 파일을 못 주면 내려받기를 권하지 않는다', () => {
    const n = appUpdateNotice('1.0.0', { latest_version: '1.2.0', available: false });
    expect(n).toEqual({ kind: 'update', latest: '1.2.0', downloadable: false });
    expect(isUpdateTappable(n)).toBe(false);
  });

  it('같으면 최신', () => {
    expect(appUpdateNotice('1.2.0', { latest_version: '1.2.0', available: true })).toEqual({
      kind: 'latest',
      latest: '1.2.0',
    });
  });

  it('설치본이 더 높아도 최신 — 되돌리라고 하지 않는다', () => {
    expect(appUpdateNotice('1.3.0', { latest_version: '1.2.0', available: true }).kind).toBe(
      'latest',
    );
  });

  it('버전을 못 읽으면 unknown', () => {
    expect(appUpdateNotice('nightly', { latest_version: '1.2.0', available: true }).kind).toBe(
      'unknown',
    );
  });
});

describe('appUpdateLabel', () => {
  it('unknown 이면 줄을 그리지 않는다', () =>
    expect(appUpdateLabel({ kind: 'unknown' })).toBeNull());
  it('내려받을 수 있으면 그렇게 적는다', () =>
    expect(appUpdateLabel({ kind: 'update', latest: '1.2.0', downloadable: true })).toContain(
      '내려받기',
    ));
  it('내려받을 수 없으면 권하지 않는다', () => {
    const label = appUpdateLabel({ kind: 'update', latest: '1.2.0', downloadable: false });
    expect(label).toContain('내려받을 수 없습니다');
  });
  it('최신이면 최신이라고만 적는다', () =>
    expect(appUpdateLabel({ kind: 'latest', latest: '1.2.0' })).toBe('최신 버전입니다'));
  it('물어봤다가 실패했으면(unreachable) 그 사실을 적는다 — unknown 과 다른 문구', () => {
    const label = appUpdateLabel({ kind: 'unreachable' });
    expect(label).toContain('확인하지 못했습니다');
    expect(label).not.toBe(appUpdateLabel({ kind: 'unknown' }));
  });
});

describe('fetchVersionWithDeadline — 타임아웃(Q-197)', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  /** 서버가 TCP 는 받아주고 한 바이트도 안 보내는 회 — 실제 장애 모양 그대로. */
  function silentServer(calls: (RequestInit | undefined)[]) {
    return vi.fn((_url: string, init?: RequestInit) => {
      calls.push(init);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
  }

  it(`응답 없는 서버를 ${VERSION_CHECK_TIMEOUT_MS}ms 뒤 스스로 중단한다`, async () => {
    const calls: (RequestInit | undefined)[] = [];
    globalThis.fetch = silentServer(calls) as unknown as typeof globalThis.fetch;

    const settled = fetchVersionWithDeadline('https://api.krai.co.kr/download/version').then(
      (v) => ({ ok: true as const, value: v }),
      (e) => ({ ok: false as const, error: e }),
    );
    await vi.advanceTimersByTimeAsync(VERSION_CHECK_TIMEOUT_MS + 1_000);
    const r = await settled;

    expect(calls).toHaveLength(1);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.name).toBe('AbortError');
  });

  it(`${VERSION_CHECK_TIMEOUT_MS}ms 안에 응답하면 중단하지 않는다`, async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ latest_version: '1.2.0' }), { status: 200 })),
    ) as unknown as typeof globalThis.fetch;

    const res = await fetchVersionWithDeadline('https://api.krai.co.kr/download/version');
    expect(res.status).toBe(200);
  });
});
