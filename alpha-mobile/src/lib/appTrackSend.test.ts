/**
 * 사용 기록을 **보내는 쪽**이 지켜야 할 셋을 못질한다.
 *
 * ① 고객의 것을 보내지 않는다(값은 `appTrackPath` 가 정한다).
 * ② 앱을 방해하지 않는다 — 실패해도 throw 하지 않는다.
 * ③ 같은 화면을 두 번 세지 않는다 — 부풀린 숫자로 판단하지 않기 위해서다(§178).
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// `config` 가 `__DEV__` 를 본다 — vitest 설정이 false 로 치환해 준다.
import {
  track,
  trackAppOpen,
  setTrackEnabled,
  __resetTrackStateForTest,
  TRACK_SESSION_ID,
} from '../services/appTrack';

type Sent = { url: string; body: any };
let sent: Sent[] = [];
let mode: 'ok' | 'reject' | 'throw' = 'ok';

beforeEach(() => {
  sent = [];
  mode = 'ok';
  __resetTrackStateForTest();
  (globalThis as any).fetch = vi.fn((url: string, init: any) => {
    if (mode === 'throw') throw new TypeError('fetch 자체가 터졌다');
    sent.push({ url, body: JSON.parse(init.body) });
    if (mode === 'reject') return Promise.reject(new Error('Network request failed'));
    return Promise.resolve({ ok: true, status: 200 });
  });
});

afterEach(() => {
  delete (globalThis as any).fetch;
});

describe('★고객의 것을 보내지 않는다★', () => {
  it('쿼리가 붙은 경로라도 화면 이름만 나간다', () => {
    track('pageview', '/order?code=005930&side=buy&qty=10');
    expect(sent).toHaveLength(1);
    expect(sent[0].body.path).toBe('/app/order');
    expect(JSON.stringify(sent[0].body)).not.toContain('005930');
  });

  it('보내는 몸통에 숫자로 된 고객 값이 없다', () => {
    track('pageview', '/community-detail?id=8821&from=push');
    expect(sent[0].body.path).toBe('/app/community-detail');
    expect(sent[0].body.path).not.toMatch(/\d/);
  });

  it('보내는 칸이 셋뿐이다 — 필요 없는 것을 얹지 않는다', () => {
    track('pageview', '/login');
    expect(Object.keys(sent[0].body).sort()).toEqual(['event', 'path', 'session_id']);
  });

  it('세션 값은 «실행» 을 가리킨다 — 사람을 가리키는 값이 아니다', () => {
    expect(TRACK_SESSION_ID.startsWith('app-')).toBe(true);
    expect(TRACK_SESSION_ID).not.toMatch(/qaverify|@|010-/);
  });
});

describe('★같은 화면을 두 번 세지 않는다★', () => {
  it('연속으로 같은 경로면 한 번만 보낸다', () => {
    track('pageview', '/(tabs)/index');
    track('pageview', '/(tabs)/index');
    track('pageview', '/(tabs)/index');
    expect(sent).toHaveLength(1);
  });

  it('쿼리만 달라도 같은 화면이면 한 번이다', () => {
    track('pageview', '/order?code=005930');
    track('pageview', '/order?code=000660');
    expect(sent).toHaveLength(1);
  });

  it('다른 화면으로 옮기면 다시 센다', () => {
    track('pageview', '/(tabs)/index');
    track('pageview', '/my-license');
    track('pageview', '/(tabs)/index');
    expect(sent.map((s) => s.body.path))
      .toEqual(['/app/tabs/index', '/app/my-license', '/app/tabs/index']);
  });

  it('app_open 은 중복 규칙과 무관하다 — 켤 때마다 한 번이다', () => {
    trackAppOpen();
    trackAppOpen();
    expect(sent).toHaveLength(2);
  });
});

describe('★기록이 앱을 방해하지 않는다★', () => {
  it('서버가 거절해도 throw 하지 않는다', () => {
    mode = 'reject';
    expect(() => track('pageview', '/login')).not.toThrow();
  });

  it('fetch 자체가 터져도 throw 하지 않는다', () => {
    mode = 'throw';
    expect(() => track('pageview', '/login')).not.toThrow();
  });

  it('fetch 가 아예 없는 환경에서도 터지지 않는다', () => {
    delete (globalThis as any).fetch;
    expect(() => track('pageview', '/login')).not.toThrow();
  });

  it('보내기를 기다리게 하지 않는다 — 반환값이 없다(동기)', () => {
    expect(track('pageview', '/login')).toBeUndefined();
  });
});

describe('서버가 아는 이벤트만 보낸다', () => {
  it('모르는 이벤트는 아예 안 나간다', () => {
    track('custom' as any, '/login');
    track('order_placed' as any, '/order');
    expect(sent).toHaveLength(0);
  });

  it('아는 것은 나간다', () => {
    track('pageview', '/login');
    track('signup_start', '/signup');
    expect(sent.map((s) => s.body.event)).toEqual(['pageview', 'signup_start']);
  });
});

describe('끌 수 있다', () => {
  it('꺼 두면 한 건도 안 나간다', () => {
    setTrackEnabled(false);
    track('pageview', '/login');
    trackAppOpen();
    expect(sent).toHaveLength(0);
  });
});

describe('보내는 곳', () => {
  it('운영 백엔드의 /api/track 이다', () => {
    track('pageview', '/login');
    expect(sent[0].url).toBe('https://api.krai.co.kr/api/track');
  });
});
