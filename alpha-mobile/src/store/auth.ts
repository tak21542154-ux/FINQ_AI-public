import AsyncStorage from '@react-native-async-storage/async-storage';
import api, { type RefreshResponse } from '../api/client';
import { communityRealtime } from '../hooks/useCommunityRealtime';
import { alphaWs } from '../services/websocket';
import { clearTradeLogCache } from '../lib/tradeLogCache';
// 타입만 가져온다 — `biometricSetupOffer` 는 import 0개의 순수 모듈이라 이 store 의
// vitest 순수성(`vitest.config.mts` 머리말)을 깨지 않는다.
import type { SecureRefreshPushResult } from '../lib/biometricSetupOffer';

const TOKEN_KEY = 'alpha_token';
const REFRESH_KEY = 'alpha_refresh_token';
const USER_KEY = 'alpha_user';
/**
 * 「자동 로그인」체크박스의 값이 사는 곳.
 * ★여태 이 칸은 없었고, 체크박스는 아무 일도 하지 않았다★ `app/login.tsx` 가
 * `autoLogin` 상태를 만들어 두고 **한 번도 읽지 않았다**(§178 — 있다고 해 놓고 없는 자리).
 */
const AUTO_LOGIN_KEY = 'alpha_auto_login';

/* ── 생체인증이 읽어 갈 refresh 토큰을 넣어 주는 자리 ──────────────────────
   ★왜 콜백인가★ 저장처는 SecureStore(`src/services/biometric.ts`)인데, 그 파일은
   `expo-secure-store`·`react-native` 를 import 한다. 여기서 바로 부르면 이 store 는
   더 이상 순수 모듈이 아니게 되어 vitest 가 읽지 못한다(`vitest.config.mts` 머리말).
   그래서 `api.setOnTokensRefreshed` 와 같은 방식으로 **밖에서 꽂아 준다**
   (`app/_layout.tsx`). 안 꽂혀 있으면 아무 일도 일어나지 않는다 — 종전 그대로. */
type SecureRefreshSink = (token: string | null) => void | Promise<void>;
let secureRefreshSink: SecureRefreshSink | null = null;

function pushSecureRefresh(token: string | null) {
  if (!secureRefreshSink) return;
  // 저장처가 터져도 로그인은 끝까지 간다 — 생체는 «덤»이지 로그인의 조건이 아니다.
  try { Promise.resolve(secureRefreshSink(token)).catch(() => {}); } catch { /* 무시 */ }
}

// refresh 성공 시 새 access/refresh 토큰을 영속화 (api 클라이언트가 콜백 호출)
api.setOnTokensRefreshed((access, refresh) => {
  AsyncStorage.setItem(TOKEN_KEY, access).catch(() => {});
  if (refresh) AsyncStorage.setItem(REFRESH_KEY, refresh).catch(() => {});
  // ★refresh 토큰은 돌아간다(rotation)★ 여기서 같이 갈아 주지 않으면 SecureStore 의
  //   한 벌이 낡아, 다음에 생체로 들어오려 할 때 서버가 거절한다.
  if (refresh) pushSecureRefresh(refresh);
});

/* ── 세션이 바뀌었다고 알리는 자리 ───────────────────────────────────────────
   ★고친 것★ 2026-09-16 실측 — 로그인에 성공해도 홈의 「내 투자」가
   「로그인하시면 볼 수 있습니다」를 그대로 달고 있었다. 까닭은 순서다:
   `InstancesProvider` 가 **로그인 화면보다 위**(`app/_layout.tsx`)에 있어
   로그인 **전에** `/api/instances` 를 한 번 부르고, 그때 받은 실패를 들고
   있는다. 로그인은 화면만 바꿀 뿐 그 store 에게 아무 말도 하지 않았다.

   그래서 세션이 바뀌는 길목(`saveSession`·`logout`·`restore`)에서 한 번만
   알린다. 듣는 쪽이 각자 다시 부른다. ★React 상태가 아니라 모듈 구독인 이유★
   `auth` 는 화면 밖(서비스)에서도 불린다 — Context 로 올리면 그쪽이 못 듣는다. */
type SessionListener = (hasSession: boolean) => void;
const sessionListeners = new Set<SessionListener>();

/* ── 세션이 «정말로 끝났다»고 알리는 자리 ───────────────────────────────────
   ★위의 `onSessionChange` 와 다른 신호다★ 저 신호는 「지금 로그인 상태인가」라서
   처음 켠 사람의 `restore()` 실패에도 false 가 간다. 그것을 보고 로그인 화면으로
   밀면 둘러보지도 못하는 앱이 된다. 여기 오는 것은 **들고 있던 세션이 서버에게
   거절당한 회** 하나뿐이다(`src/api/client.ts` 의 `expireSession`). */
type ExpiryListener = () => void;
const expiryListeners = new Set<ExpiryListener>();

api.setOnSessionExpired(() => {
  // 저장분까지 정리하는 일은 `logout` 이 이미 한 벌 갖고 있다 — 그것을 그대로 쓴다.
  // (만료된 refresh 토큰을 SecureStore 에 남기면 다음에 지문으로 들어오려 할 때
  //  또 실패한다. `logout` 이 그 한 벌도 같이 지운다.)
  void (async () => {
    // ★여기는 «로그아웃» 이 아니다★ 서버가 들고 있던 세션을 거절한 회다. 접속 기록에
    //   「로그아웃」으로 적으면 고객이 «내가 눌렀다»고 읽는다 — 누른 적이 없다(§178).
    //   게다가 그 토큰은 이미 죽어 있어 기록 요청도 반드시 막힌다.
    try { await auth.logout('session-expired'); } catch { /* 정리 실패가 이동을 막지 않는다 */ }
    expiryListeners.forEach((fn) => {
      try { fn(); } catch { /* 듣는 쪽 오류가 나머지를 막지 않는다 */ }
    });
  })();
});

function notifySession(hasSession: boolean) {
  // 듣는 쪽 하나가 터져도 나머지에게는 닿아야 한다.
  sessionListeners.forEach((fn) => {
    try { fn(hasSession); } catch { /* 구독자 오류가 로그인을 뒤집지 않는다 */ }
  });
}

export const auth = {
  /**
   * 세션 변화 구독. 반환값을 부르면 구독이 끊긴다(useEffect cleanup 용).
   * `hasSession` 이 true 면 방금 로그인/복원, false 면 로그아웃이다.
   */
  onSessionChange(fn: SessionListener): () => void {
    sessionListeners.add(fn);
    return () => { sessionListeners.delete(fn); };
  },

  /**
   * 세션 **만료** 구독(로그인 화면으로 보내는 배선이 듣는다 — `app/_layout.tsx`).
   * 부를 때는 이미 저장분 정리가 끝나 있다. 반환값을 부르면 구독이 끊긴다.
   */
  onSessionExpired(fn: ExpiryListener): () => void {
    expiryListeners.add(fn);
    return () => { expiryListeners.delete(fn); };
  },

  /**
   * 생체인증 저장처를 꽂는다(`app/_layout.tsx` 가 한 번 부른다).
   * `null` 이 가면 지우라는 뜻이다.
   */
  setSecureRefreshSink(fn: SecureRefreshSink | null) {
    secureRefreshSink = fn;
  },

  async login(
    username: string,
    password: string,
    opts?: { remember?: boolean },
  ): Promise<boolean> {
    // 성공 시에만 true. 실패(오프라인/401 등)는 throw 하여 호출부가 사유를 표시할 수 있게 한다.
    const res = await api.login(username, password);
    const { access_token, refresh_token } = res.data;
    if (!access_token) throw new Error('로그인 응답에 토큰이 없습니다');
    await auth.saveSession(
      access_token, refresh_token ?? null, res.data.username ?? username, opts,
    );
    return true;
  },

  /**
   * 토큰 세션 저장 (로그인/회원가입 공용) — api 클라이언트 설정 + 영속화.
   *
   * `remember` 가 false 면 다음에 앱을 켤 때 **복원하지 않는다**(`restore` 가 지운다).
   * 기본값은 true — 회원가입처럼 체크박스가 없는 길로 들어온 고객을 끊지 않는다.
   */
  async saveSession(
    accessToken: string,
    refreshToken: string | null,
    username: string,
    opts?: { remember?: boolean },
  ) {
    const remember = opts?.remember !== false;
    api.setToken(accessToken);
    api.setRefreshToken(refreshToken);
    await AsyncStorage.setItem(TOKEN_KEY, accessToken);
    if (refreshToken) await AsyncStorage.setItem(REFRESH_KEY, refreshToken);
    await AsyncStorage.setItem(USER_KEY, username);
    await AsyncStorage.setItem(AUTO_LOGIN_KEY, remember ? '1' : '0');
    // ★생체인증이 읽어 갈 한 벌을 여기서 넣는다★ (2026-09-16)
    //   `biometricService.saveRefreshToken()` 을 부르는 곳이 **0곳**이어서
    //   SecureStore 는 늘 비어 있었고, 그래서 「지문 로그인」을 켜면 **반드시**
    //   실패했다. 세션이 생기는 길목은 여기 하나뿐이므로 여기서 넣는다.
    //   (꽂아 준 쪽이 «켜 둔 고객인지»를 보고 넣을지 말지를 정한다 —
    //    꺼 둔 사람의 폰에 자격증명을 남기지 않는다.)
    if (refreshToken) pushSecureRefresh(refreshToken);
    // ★그 사람의 매매 기록을 다음 사람에게 남기지 않는다★ 매매일지는 화면을 나갔다 와도
    // 자리를 지키려고 메모리에 한 벌 들고 있다. 계정이 바뀌면 그것부터 버린다.
    clearTradeLogCache();
    // 커뮤니티 WS 를 새 토큰으로 재연결 (per-user 알림 수신을 위해)
    communityRealtime.reconnect();
    // ★주 소켓도 같이 다시 맺는다★ 잔고 스냅샷(`instance_sync`)·체결(`execution`)은
    //   주인의 인증 연결로만 나간다 — 로그인 전에 익명으로 맺힌 채 두면 로그인해도
    //   내 계좌 숫자가 1~3초마다 갱신되지 않는다(2026-09-30).
    alphaWs.reconnect();
    notifySession(true);
  },

  /**
   * 로그아웃 — 폰에 남은 세션 흔적을 전부 지운다.
   *
   * @param reason 왜 끝나는가. `'user'`(기본) = 고객이 [로그아웃] 을 눌렀다 ·
   *   `'session-expired'` = 서버가 들고 있던 세션을 거절했다. ★이 가름이 접속
   *   기록에 닿는다★ — 누른 회만 「로그아웃」 한 줄을 남긴다.
   */
  async logout(reason: 'user' | 'session-expired' = 'user') {
    // ★토큰을 버리기 **전에** 남긴다★ 서버는 토큰으로만 누구인지 알아서, 지운 뒤에
    //   부르면 주인 없는 요청이 된다. 기다리지 않는 까닭은 — 기록은 best-effort 인데
    //   기다리면 네트워크가 느린 회에 [로그아웃] 이 멎은 것처럼 보인다.
    //   ★`void` 로만 두면 안 된다★ 안 잡힌 거부(unhandled rejection)가 되어, 시험
    //   하네스에서는 파일 전체가 빨개지고 기기에서는 콘솔에 남의 오류로 뜬다.
    //   부르는 것 자체가 터지는 회(구버전 클라이언트 등)까지 여기서 끝낸다.
    if (reason === 'user') {
      try {
        const p = api.recordLogout();
        if (p && typeof p.catch === 'function') {
          p.catch(() => { /* 기록 실패가 로그아웃을 막지 않는다 — best-effort */ });
        }
      } catch { /* 부르는 것조차 터져도 로그아웃은 그대로 끝난다 */ }
    }
    api.clearToken();
    await AsyncStorage.removeItem(TOKEN_KEY);
    await AsyncStorage.removeItem(REFRESH_KEY);
    await AsyncStorage.removeItem(USER_KEY);
    await AsyncStorage.removeItem(AUTO_LOGIN_KEY);
    // 나간 사람의 자격증명을 폰에 남기지 않는다 — SecureStore 의 한 벌도 같이 지운다.
    pushSecureRefresh(null);
    // 로그아웃하면 들고 있던 매매일지도 버린다(위와 같은 이유).
    clearTradeLogCache();
    // 커뮤니티 WS 를 익명 연결로 전환 (개인 알림 수신 중단)
    communityRealtime.reconnect();
    // 나간 사람의 잔고 스냅샷이 계속 흘러들지 않게 주 소켓도 익명으로 되돌린다.
    alphaWs.reconnect();
    notifySession(false);
  },

  /**
   * 앱을 켤 때 저장해 둔 세션을 api 클라이언트에 되살린다.
   *
   * ★이 함수는 **있었는데 아무도 부르지 않았다**★ (2026-09-16 실측)
   *   토큰은 `saveSession` 이 AsyncStorage 에 잘 넣고 있었지만, 앱을 껐다 켜면
   *   그것을 다시 꺼내 `api.setToken` 하는 곳이 한 군데도 없었다. 그 결과 —
   *   · 홈은 `alpha_user` 를 읽어 「안녕하세요, ○○님」이라고 **이름은** 부르고
   *   · 모든 API 는 토큰 없이 나가 401 → 화면마다 「로그인하시면 볼 수 있습니다」
   *   · 로그인 화면으로 보내지도 않는다
   *   즉 **이름은 기억하는데 로그인은 못 하는** 상태로 열렸다. 회장님이
   *   「열리긴 열리는데 안에 내용들이 많이 깨져 보인다」고 하신 그 화면이다.
   *
   * 반환값은 「되살렸는가」다 — 못 되살렸다고 해서 오류가 아니다(처음 켠 사람).
   */
  async restore(): Promise<boolean> {
    const [token, refresh, autoRaw] = await Promise.all([
      AsyncStorage.getItem(TOKEN_KEY),
      AsyncStorage.getItem(REFRESH_KEY),
      AsyncStorage.getItem(AUTO_LOGIN_KEY),
    ]);
    if (!token) return false;

    // ★자동 로그인을 끈 사람의 세션은 되살리지 않는다★ 남겨 두면 다음에 이 폰을
    //   집은 사람이 그대로 들어간다. 끈 것이 확실할 때(=`'0'`)만 지운다 —
    //   이 표식이 생기기 전에 로그인한 고객은 값이 없고, 그 사람은 지금까지
    //   「켜 둔 것」으로 살아왔으므로 되살리는 쪽이 종전 그대로다.
    if (autoRaw === '0') {
      await AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY, USER_KEY, AUTO_LOGIN_KEY]);
      return false;
    }

    api.setToken(token);
    api.setRefreshToken(refresh);
    notifySession(true);
    return true;
  },

  /**
   * 저장해 둔 refresh 토큰 하나로 **실제 로그인까지** 간다(생체인증 로그인).
   *
   * ★「토큰을 받았다」와 「로그인됐다」는 다른 말이다★ (2026-09-16 실측)
   *   종전 `app/login.tsx:87` 의 생체 성공 갈래는 토큰을 받아 들고
   *   `router.replace` 만 했다 — `api.setToken` 도 `saveSession` 도 없었다.
   *   그래서 지문이 통과해도 홈은 「로그인하시면 볼 수 있습니다」였다.
   *
   * 여기서 refresh 를 access 로 바꾸고(`/api/auth/refresh`) `saveSession` 까지
   * 마친다. 서버가 거절하면 **false 가 아니라 throw** 한다 — 부르는 쪽이
   * 「만료」와 「서버 불통」을 갈라 적어야 하기 때문이다(`lib/biometricLogin`).
   */
  async loginWithRefreshToken(refreshToken: string): Promise<boolean> {
    const res = await api.post<RefreshResponse>('/api/auth/refresh', {
      refresh_token: refreshToken,
    });
    const access = res?.data?.access_token;
    if (!access) return false;
    // 서버가 새 refresh 를 주면 그것으로 갈아탄다(rotation). 안 주면 쓰던 것 그대로.
    const nextRefresh = res.data.refresh_token ?? refreshToken;
    // 이름은 지난번 로그인이 남긴 것을 쓴다 — refresh 응답에는 이름이 없다.
    const username = (await AsyncStorage.getItem(USER_KEY)) ?? '';
    // 생체로 들어온 사람은 «기억해 달라»고 한 사람이다(그래서 켜 둔 것이다).
    await auth.saveSession(access, nextRefresh, username, { remember: true });
    return true;
  },

  /**
   * 지금 되살릴 수 있는 refresh 토큰이 있는가.
   * ★값은 내주지 않는다★ 있는지 없는지만 답한다(`api.hasToken()` 과 같은 이유 —
   * 시크릿을 화면 코드로 넘기지 않는다).
   */
  async hasStoredRefreshToken(): Promise<boolean> {
    return !!(await AsyncStorage.getItem(REFRESH_KEY));
  },

  /**
   * 지금 들고 있는 refresh 토큰을 생체 저장처로 **한 번 더** 민다.
   *
   * ★왜 필요한가★ `saveSession` 은 세션이 «생길 때» 밀고, 꽂아 준 쪽은 그때
   *   「켜 둔 사람인가」를 보고 넣을지 정한다. 그래서 **로그인한 뒤에 켠** 회는
   *   — 첫 로그인 직후의 「켜시겠어요?」가 바로 그 회다 — 세션이 그대로라
   *   아무것도 밀리지 않아 저장처가 빈 채로 남는다. 켜기만 하고 안 되는 그
   *   상태가 앞 회차가 고친 결함이었다.
   *
   * ★`saveSession` 의 fire-and-forget 과 달리 **기다린다**★ 부르는 쪽이
   *   「켰습니다」라고 적어도 되는지를 이 답으로 가르기 때문이다(§178).
   *
   * ★참/거짓이 아니라 «사유» 를 돌려준다(2026-09-16, 조각 ᵇⁱᵒ-c²)★ 여태
   *   `false` 하나였던 탓에 `app/login.tsx` 는 「밀 토큰이 없다」와 「들고는
   *   있는데 못 넣었다」를 못 갈라 둘 다 「다시 로그인하세요」로 적었다 —
   *   키체인이 잠겨 못 넣은 회에 그 말대로 하면 멀쩡한 세션만 버리고 같은
   *   자리에서 또 멎는다. 설정 화면은 앞에 `hasStoredRefreshToken()` 을 한 번
   *   더 물어 갈랐는데, 그것은 같은 것을 두 번 읽는 길 두 벌이었다.
   */
  async pushSecureRefreshNow(): Promise<SecureRefreshPushResult> {
    const token = await AsyncStorage.getItem(REFRESH_KEY);
    if (!token) return 'no-token';
    if (!secureRefreshSink) return 'store-failed';
    try {
      await secureRefreshSink(token);
      return 'stored';
    } catch {
      return 'store-failed';
    }
  },

  async getUser(): Promise<string | null> {
    return AsyncStorage.getItem(USER_KEY);
  },
};

export default auth;
