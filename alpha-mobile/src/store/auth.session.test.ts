/**
 * 「앱을 껐다 켜면 로그인이 유지되는가」를 못질하는 시험.
 *
 * ── 왜 이 파일이 생겼나 ────────────────────────────────────────────────────
 * 2026-09-16 에뮬레이터 실측. v1.0.6 에 시험 계정으로 로그인한 뒤 앱을
 * 강제 종료하고 다시 켰더니 —
 *
 *   · 홈은 「안녕하세요, qaverify2026님」이라고 **이름은 불렀고**
 *   · 그 아래 모든 칸은 「자산을 불러오지 못했습니다 / 로그인하시면 볼 수 있습니다」
 *   · 로그인 화면으로 보내지도 않았다
 *
 * 회장님이 「열리긴 열리는데 안에 내용들이 많이 깨져 보인다」고 하신 화면이
 * 바로 이것이었다. 까닭은 단순했다 — `auth.restore()` 는 처음부터 있었지만
 * **부르는 곳이 한 군데도 없었다**(`grep` 으로 확인: `api.setToken` 호출자는
 * `saveSession`·`restore` 둘뿐, `restore` 호출자는 0). 토큰은 저장은 잘 되고
 * 꺼내지지를 않았다.
 *
 * 그리고 같은 화면의 「자동 로그인」체크박스는 `autoLogin` 상태를 만들어 두고
 * **한 번도 읽지 않아** 켜도 꺼도 결과가 같았다(§178 — 있다고 해 놓고 없는 자리).
 *
 * ── 이 시험이 지키는 것 ────────────────────────────────────────────────────
 * 1. 저장된 세션은 되살아난다(=토큰이 api 클라이언트에 실린다).
 * 2. 자동 로그인을 «끈» 사람의 세션은 되살아나지 않고, 저장분도 지워진다.
 * 3. 그 표식이 «없던» 고객(이 회차 이전 가입자)은 종전 그대로 되살아난다.
 * 4. 세션이 바뀌면 듣는 쪽(=인스턴스 store)에게 알린다 — 로그인 직후 홈이
 *    로그인 전 실패를 그대로 달고 있던 문제의 배선.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// ── 밖에서 받는 것 넷만 갈아 끼운다 ────────────────────────────────────────
const mem: Record<string, string> = {};
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => (k in mem ? mem[k] : null)),
    setItem: vi.fn(async (k: string, v: string) => { mem[k] = v; }),
    removeItem: vi.fn(async (k: string) => { delete mem[k]; }),
    multiRemove: vi.fn(async (ks: string[]) => { ks.forEach((k) => delete mem[k]); }),
  },
}));

const client = { token: null as string | null, refresh: null as string | null };
/* 로그아웃을 서버 접속 기록에 남기는 호출 — «불렸는가»와 «그때 토큰이 아직 있었는가»를
   같이 담는다. 지운 뒤에 부르면 주인 없는 요청이 되기 때문이다. */
const logoutCalls: Array<{ tokenAtCall: string | null }> = [];
/* ★`vi.hoisted` 인 이유★ 아래 `vi.mock` 의 `setOnSessionExpired` 는 store 가 **모듈을
   읽는 순간** 불린다(그 위의 `setToken` 들과 달리 시험 중이 아니다). 보통 `const` 에
   담으면 그때는 아직 초기화 전이라 TDZ 로 죽는다. */
const expiry = vi.hoisted(() => ({ onExpired: null as (() => void) | null }));
vi.mock('../api/client', () => ({
  default: {
    setToken: (t: string) => { client.token = t; },
    setRefreshToken: (t: string | null) => { client.refresh = t; },
    clearToken: () => { client.token = null; client.refresh = null; },
    setOnTokensRefreshed: () => {},
    // 세션 «만료» 통로 — store 가 모듈을 읽을 때 꽂는다. 붙잡아 뒀다가 시험에서 당긴다.
    setOnSessionExpired: (cb: (() => void) | null) => { expiry.onExpired = cb; },
    recordLogout: async () => { logoutCalls.push({ tokenAtCall: client.token }); return true; },
    login: vi.fn(),
    // WS 재인증 갈래(`services/websocket.ts`)가 대역에서 부른다 — 없으면 unhandled rejection 으로 vitest 가 exit 1.
    refreshAccessToken: async () => null,
  },
}));

vi.mock('../hooks/useCommunityRealtime', () => ({
  communityRealtime: { reconnect: vi.fn() },
}));
vi.mock('../lib/tradeLogCache', () => ({ clearTradeLogCache: vi.fn() }));

import auth from './auth';
/* ★위 `vi.mock('../api/client')` 이 호이스팅되므로 이것은 **그 대역**이다★
   (`tsc --noEmit` 이 동적 import 를 막는다 — 정적으로 들여온다.) */
import api from '../api/client';

const TOKEN_KEY = 'alpha_token';
const REFRESH_KEY = 'alpha_refresh_token';
const USER_KEY = 'alpha_user';
const AUTO_LOGIN_KEY = 'alpha_auto_login';

beforeEach(() => {
  Object.keys(mem).forEach((k) => delete mem[k]);
  client.token = null;
  client.refresh = null;
  logoutCalls.length = 0;
});

/* ── 로그아웃이 «접속 기록»에 남는가 (2026-09-30 · 조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ) ───────────
   ★왜 이 시험이 생겼나★ 백엔드 `access_logs.VALID_EVENTS` 에 `logout` 이 있고
   `lib/accessLogView.accessEventLabel` 이 「로그아웃」이라는 이름표까지 갖고 있었는데
   **적는 자리가 0건**이었다. 그래서 고객의 보안 화면(「내 기록 › 접속」)에는 들어온
   자리만 줄줄이 서고 «내가 끝낸 자리»는 한 줄도 없었다 — 「이 기기 세션을 내가
   닫았나」를 가를 단서가 0곳이었다. */
describe('로그아웃 — ★고객이 끝낸 자리가 접속 기록에 한 줄 남는다★', () => {
  it('고객이 누른 로그아웃은 «토큰을 버리기 전에» 서버에 남긴다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');

    await auth.logout();

    expect(logoutCalls).toHaveLength(1);
    // ★지운 뒤에 부르면 주인 없는 요청이 된다★ 서버는 토큰으로만 누구인지 안다.
    expect(logoutCalls[0].tokenAtCall).toBe('ACCESS-1');
    // 그리고 로그아웃 자체는 종전과 똑같이 끝난다.
    expect(client.token).toBeNull();
    expect(mem['alpha_token']).toBeUndefined();
  });

  it('★세션 «만료»는 안 남긴다 — 고객이 누른 적이 없다(§178)★', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');

    // 서버가 들고 있던 세션을 거절한 회 — `api.setOnSessionExpired` 로 꽂힌 그 통로다.
    expiry.onExpired?.();
    await new Promise((r) => setTimeout(r, 0));

    expect(logoutCalls).toHaveLength(0);
    // 정리는 그대로 된다 — 안 남길 뿐이다.
    expect(client.token).toBeNull();
    expect(mem['alpha_token']).toBeUndefined();
  });

  it('기록이 실패해도 로그아웃은 끝난다 — best-effort 다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    const orig = api.recordLogout;
    api.recordLogout = async () => { throw new Error('네트워크가 끊겼다'); };
    try {
      await auth.logout();
    } finally {
      api.recordLogout = orig;
    }

    expect(client.token).toBeNull();
    expect(mem['alpha_token']).toBeUndefined();
  });
});

describe('앱을 껐다 켰을 때 — ★이름만 기억하고 로그인은 푸는 일이 없다★', () => {
  it('로그인해 둔 세션은 되살아난다 (토큰이 클라이언트에 실린다)', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');

    // 앱이 꺼졌다 — 메모리는 날아가고 저장소만 남는다.
    client.token = null;
    client.refresh = null;

    const ok = await auth.restore();

    expect(ok).toBe(true);
    expect(client.token).toBe('ACCESS-1');
    expect(client.refresh).toBe('REFRESH-1');
  });

  it('★고쳐진 그 자리★ 되살리지 않으면 이름은 남고 토큰은 없다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    client.token = null;

    // 복원을 «안 부른» 상태 — 2026-09-16 이전의 앱이 이랬다.
    expect(await auth.getUser()).toBe('qaverify2026'); // 인사는 된다
    expect(client.token).toBeNull();                   // API 는 전부 401 이다

    // 부르면 그 어긋남이 사라진다.
    await auth.restore();
    expect(client.token).toBe('ACCESS-1');
  });

  it('한 번도 로그인한 적 없으면 false — 오류가 아니다', async () => {
    expect(await auth.restore()).toBe(false);
    expect(client.token).toBeNull();
  });

  it('로그아웃한 뒤에는 되살아나지 않는다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    await auth.logout();

    expect(await auth.restore()).toBe(false);
    expect(client.token).toBeNull();
  });
});

describe('「자동 로그인」체크박스 — ★켜고 끄는 것이 실제로 갈린다★', () => {
  it('끄고 로그인하면 다음에 켤 때 되살아나지 않는다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026', { remember: false });
    client.token = null;

    expect(await auth.restore()).toBe(false);
    expect(client.token).toBeNull();
  });

  it('끈 세션은 «남겨 두지 않고 지운다» — 다음 사람이 집어도 들어갈 것이 없다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026', { remember: false });
    await auth.restore();

    expect(mem[TOKEN_KEY]).toBeUndefined();
    expect(mem[REFRESH_KEY]).toBeUndefined();
    expect(mem[USER_KEY]).toBeUndefined();
    expect(mem[AUTO_LOGIN_KEY]).toBeUndefined();
  });

  it('켜고 로그인하면 되살아난다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026', { remember: true });
    client.token = null;

    expect(await auth.restore()).toBe(true);
    expect(client.token).toBe('ACCESS-1');
  });

  it('회원가입처럼 체크박스가 없는 길은 켠 것으로 친다(기본값)', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', '화면검증요원'); // opts 없음
    client.token = null;

    expect(await auth.restore()).toBe(true);
  });

  it('★이 표식이 생기기 전 고객★ 표식이 아예 없으면 종전대로 되살린다', async () => {
    // 옛 버전에서 만들어진 저장 상태를 손으로 재현한다 — 표식 칸이 없다.
    mem[TOKEN_KEY] = 'OLD-ACCESS';
    mem[REFRESH_KEY] = 'OLD-REFRESH';
    mem[USER_KEY] = '기존고객';

    expect(await auth.restore()).toBe(true);
    expect(client.token).toBe('OLD-ACCESS');
  });
});

describe('세션이 바뀌면 알린다 — ★로그인했는데 홈이 모르는 일이 없다★', () => {
  it('로그인하면 true 로 알린다', async () => {
    const seen: boolean[] = [];
    const off = auth.onSessionChange((v) => seen.push(v));

    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    off();

    expect(seen).toEqual([true]);
  });

  it('로그아웃하면 false 로 알린다', async () => {
    const seen: boolean[] = [];
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    const off = auth.onSessionChange((v) => seen.push(v));

    await auth.logout();
    off();

    expect(seen).toEqual([false]);
  });

  it('앱을 켜며 복원해도 알린다 — 복원은 조용한 로그인이다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');

    const seen: boolean[] = [];
    const off = auth.onSessionChange((v) => seen.push(v));
    await auth.restore();
    off();

    expect(seen).toEqual([true]);
  });

  it('복원할 것이 없으면 «알리지 않는다» — 없는 로그인을 알리지 않는다', async () => {
    const seen: boolean[] = [];
    const off = auth.onSessionChange((v) => seen.push(v));
    await auth.restore();
    off();

    expect(seen).toEqual([]);
  });

  it('구독을 끊으면 더는 안 온다', async () => {
    const seen: boolean[] = [];
    const off = auth.onSessionChange((v) => seen.push(v));
    off();

    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    expect(seen).toEqual([]);
  });

  it('듣는 쪽 하나가 터져도 나머지에게는 닿는다', async () => {
    const seen: string[] = [];
    const offA = auth.onSessionChange(() => { throw new Error('구독자 폭발'); });
    const offB = auth.onSessionChange(() => { seen.push('B'); });

    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    offA(); offB();

    expect(seen).toEqual(['B']);
  });

  it('여럿이 들으면 모두에게 간다', async () => {
    const seen: string[] = [];
    const offA = auth.onSessionChange(() => seen.push('A'));
    const offB = auth.onSessionChange(() => seen.push('B'));

    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    offA(); offB();

    expect(seen.sort()).toEqual(['A', 'B']);
  });
});

describe('바꾸지 «않은» 것 — 되돌림 방지', () => {
  it('저장 키 이름은 그대로다 — 바꾸면 기존 고객이 통째로 로그아웃된다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');

    expect(mem[TOKEN_KEY]).toBe('ACCESS-1');
    expect(mem[REFRESH_KEY]).toBe('REFRESH-1');
    expect(mem[USER_KEY]).toBe('qaverify2026');
  });

  it('refresh 토큰이 없어도 access 만으로 저장·복원된다', async () => {
    await auth.saveSession('ACCESS-1', null, 'qaverify2026');
    client.token = null;

    expect(await auth.restore()).toBe(true);
    expect(client.token).toBe('ACCESS-1');
    expect(client.refresh).toBeNull();
  });

  it('로그아웃은 저장된 것을 모두 지운다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    await auth.logout();

    expect(mem[TOKEN_KEY]).toBeUndefined();
    expect(mem[REFRESH_KEY]).toBeUndefined();
    expect(mem[USER_KEY]).toBeUndefined();
    expect(await auth.getUser()).toBeNull();
  });
});

/* ──────────────────────────────────────────────────────────────────────────
 * 세션이 «정말로» 끝난 회 (2026-09-16)
 *
 * 고치기 전: `client.ts` 는 토큰만 비우고 끝났다. 저장소에는 만료된 토큰이 그대로
 * 남아 다음에 앱을 켜면 `restore()` 가 그것을 되살렸고(그리고 또 401), 듣는 쪽은
 * 아무 말도 못 들어 로그인 화면으로 보내지도 못했다.
 * ────────────────────────────────────────────────────────────────────────── */
describe('세션 만료 — ★저장분까지 정리하고, 듣는 쪽에 알린다★', () => {
  it('만료가 오면 저장된 토큰이 지워져 다음에 켤 때 되살아나지 않는다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    expect(mem[TOKEN_KEY]).toBe('ACCESS-1');

    expect(expiry.onExpired).toBeTypeOf('function');
    expiry.onExpired!();
    await new Promise((r) => setTimeout(r, 0));   // 정리는 비동기다

    expect(mem[TOKEN_KEY]).toBeUndefined();
    expect(mem[REFRESH_KEY]).toBeUndefined();
    expect(await auth.restore()).toBe(false);
  });

  it('★로그인 화면으로 보내는 쪽이 듣는다★ — 정리가 끝난 뒤에 온다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    let heardWithToken: string | undefined = 'still-there';
    const off = auth.onSessionExpired(() => { heardWithToken = mem[TOKEN_KEY]; });

    expiry.onExpired!();
    await new Promise((r) => setTimeout(r, 0));
    off();

    expect(heardWithToken).toBeUndefined();       // 들었고, 그때 이미 지워져 있었다
  });

  it('구독을 끊으면 더 이상 듣지 않는다', async () => {
    let heard = 0;
    const off = auth.onSessionExpired(() => { heard += 1; });
    off();

    expiry.onExpired!();
    await new Promise((r) => setTimeout(r, 0));

    expect(heard).toBe(0);
  });
});

/**
 * 첫 로그인 직후 「지문으로 들어오시겠어요?」에서 「켜기」를 누른 회.
 *
 * ★왜 별도 통로가 필요했나★ (2026-09-16)
 *   `saveSession` 은 세션이 «생길 때» 저장처로 밀고, 꽂아 준 쪽(`app/_layout.tsx`)은
 *   그때 「켜 둔 사람인가」를 보고 넣을지 정한다. 그런데 이 팝업은 **로그인이 끝난
 *   뒤**에 켠다 — 세션이 그대로라 아무것도 밀리지 않아 저장처가 빈 채로 남는다.
 *   켜지기만 하고 안 되는 그 상태가 바로 앞 회차가 고친 결함이다.
 */
describe('켠 자리에서 생체 저장처를 채운다 — ★켜기만 하고 안 되는 일이 없다★', () => {
  beforeEach(() => { auth.setSecureRefreshSink(null); });

  it('지금 쓰는 refresh 토큰이 저장처로 간다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    const seen: (string | null)[] = [];
    auth.setSecureRefreshSink(async (t) => { seen.push(t); });

    expect(await auth.pushSecureRefreshNow()).toBe('stored');
    expect(seen).toEqual(['REFRESH-1']);
  });

  it('★저장처가 터지면 「넣었다」고 하지 않는다(§178)★ 부르는 쪽이 「켰습니다」를 못 적게', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    auth.setSecureRefreshSink(async () => { throw new Error('keychain locked'); });

    expect(await auth.pushSecureRefreshNow()).toBe('store-failed');
  });

  it('★「밀 토큰이 없다」와 「못 넣었다」를 가른다★ — 고객이 할 일이 다르다', async () => {
    // 토큰이 없는 회: 다시 로그인하면 풀린다.
    let called = 0;
    auth.setSecureRefreshSink(async () => { called += 1; });
    expect(await auth.pushSecureRefreshNow()).toBe('no-token');
    expect(called).toBe(0);

    // 토큰은 있는데 못 넣은 회: 다시 로그인해도 같은 자리에서 또 멎는다.
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    auth.setSecureRefreshSink(async () => { throw new Error('keychain locked'); });
    expect(await auth.pushSecureRefreshNow()).toBe('store-failed');
  });

  it('저장처가 아직 안 꽂혔으면 «못 넣었다» — 토큰은 들고 있으니 no-token 이 아니다', async () => {
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    expect(await auth.pushSecureRefreshNow()).toBe('store-failed');
  });

  it('★값은 내주지 않는다★ 있는지 없는지만 답한다', async () => {
    expect(await auth.hasStoredRefreshToken()).toBe(false);
    await auth.saveSession('ACCESS-1', 'REFRESH-1', 'qaverify2026');
    expect(await auth.hasStoredRefreshToken()).toBe(true);
    await auth.logout();
    expect(await auth.hasStoredRefreshToken()).toBe(false);
  });

  it('refresh 없이 들어온 회(서버가 안 준 회)는 켤 거리가 없다', async () => {
    await auth.saveSession('ACCESS-1', null, 'qaverify2026');
    auth.setSecureRefreshSink(async () => {});

    expect(await auth.hasStoredRefreshToken()).toBe(false);
    expect(await auth.pushSecureRefreshNow()).toBe('no-token');
  });
});
