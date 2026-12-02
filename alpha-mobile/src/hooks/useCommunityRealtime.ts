// 커뮤니티 실시간 WS 훅 — 데스크톱 C3 과 동일 계약 (백엔드 /ws/realtime)
//
// 연결: {WS_URL}?token={access token} — 토큰 무효/부재여도 서버가 익명 연결 유지.
//   토큰이 있으면 per-user 알림(community_notify)까지 수신.
// 수신 계약 (alpha-backend/app/ws/realtime.py · api/routes/community.py):
//   {"type":"community_event","event":"new_post","post":{"id","title","author","created_at"}}
//   {"type":"community_event","event":"new_comment","post_id","comment":{...}}
//   {"type":"community_event","event":"like","post_id","likes"}
//   {"type":"community_notify","reason":"comment_on_my_post","post_id","comment_id","preview"}
//   그 외 type(quote/execution/...)·미지의 event/reason 은 무시 — 시세 메시지 공존.
//
// 동작:
//   - 지수 백오프 재연결 (1s → 2s → 4s ... 최대 30s)
//   - 서버가 핸드셰이크에 「토큰을 못 썼다」(auth: 'token_rejected')를 실어 보내면
//     그 회에만 재발급 한 번 · 재연결 한 번 (lib/wsReauth · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ¹)
//   - AppState: 백그라운드 진입 시 연결 해제, 복귀(active) 시 재연결
//   - 구독자 refcount 싱글턴 — 마지막 구독자 해제 시 소켓 종료
//   - §178: 연결 실패 시 조용히 폴백(기존 focus 재조회/pull-to-refresh 그대로). 가짜 이벤트 없음.

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WS_URL } from '../lib/config';
import api from '../api/client';
import { shouldReauthWs } from '../lib/wsReauth';

// ── 타입 (백엔드 페이로드 그대로) ────────────────────────────────

export interface CommunityEventNewPost {
  type: 'community_event';
  event: 'new_post';
  post: { id: number; title: string; author: string; created_at: string | null };
}

export interface CommunityEventNewComment {
  type: 'community_event';
  event: 'new_comment';
  post_id: number;
  comment: { id: number; author: string; created_at: string | null };
}

export interface CommunityEventLike {
  type: 'community_event';
  event: 'like';
  post_id: number;
  likes: number;
}

export type CommunityEvent =
  | CommunityEventNewPost
  | CommunityEventNewComment
  | CommunityEventLike;

export interface CommunityNotify {
  type: 'community_notify';
  reason: 'comment_on_my_post';
  post_id: number;
  comment_id: number;
  preview: string;
}

export interface CommunityRealtimeHandlers {
  onEvent?: (e: CommunityEvent) => void;
  onNotify?: (n: CommunityNotify) => void;
}

// ── 싱글턴 클라이언트 ────────────────────────────────────────────

// src/store/auth.ts 의 TOKEN_KEY 와 동일 키 (access token 영속 위치)
const TOKEN_KEY = 'alpha_token';
const MAX_RECONNECT_MS = 30_000;

class CommunityRealtimeClient {
  private ws: WebSocket | null = null;
  private subscribers = new Set<CommunityRealtimeHandlers>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private appStateSub: NativeEventSubscription | null = null;
  private appActive = AppState.currentState !== 'background';
  // 비동기 connect(토큰 조회) 중 teardown/재호출 경합 방지용 세대 카운터
  private generation = 0;
  // ★토큰 재발급은 한 세션에 한 번이다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹-⑵¹ⓐ¹)★
  //   재발급을 했는데도 서버가 또 `token_rejected` 를 주는 회에 재연결 폭풍이 나면
  //   폰은 배터리부터 먹는다. 판정은 `lib/wsReauth` 한 벌(PC 와 같은 것).
  private reauthTried = false;
  // 방금 재발급받은 액세스 토큰 — 다음 연결 한 번에만 쓴다.
  // (영속 저장은 기다리지 않는 쓰기라, 저장이 끝나길 기다렸다 읽으면 낡은 것을 집는다)
  private freshToken: string | null = null;

  /** 구독 등록. 반환된 함수로 해제. 첫 구독 시 연결, 마지막 해제 시 종료. */
  subscribe(handlers: CommunityRealtimeHandlers): () => void {
    this.subscribers.add(handlers);
    if (this.subscribers.size === 1) this.start();
    return () => {
      this.subscribers.delete(handlers);
      if (this.subscribers.size === 0) this.stop();
    };
  }

  /** 로그인/로그아웃 등 토큰 변경 시 새 토큰으로 재연결 (구독자 없으면 no-op). */
  reconnect() {
    // 세션이 바뀌었다 — 새 세션에는 재발급 기회를 한 번 새로 준다.
    this.reauthTried = false;
    this.restartSocket();
  }

  /** 소켓만 다시 맺는다(재발급 기회는 건드리지 않는다 — 부르는 자리가 그 갈래다). */
  private restartSocket() {
    if (this.subscribers.size === 0) return;
    this.teardownSocket();
    this.attempt = 0;
    this.connect();
  }

  private start() {
    this.appStateSub = AppState.addEventListener('change', this.onAppStateChange);
    this.appActive = AppState.currentState !== 'background';
    this.attempt = 0;
    this.connect();
  }

  private stop() {
    this.teardownSocket();
    this.appStateSub?.remove();
    this.appStateSub = null;
    this.attempt = 0;
  }

  private onAppStateChange = (state: AppStateStatus) => {
    if (state === 'background') {
      // 백그라운드 진입 — 연결 해제 (재연결 예약도 취소)
      this.appActive = false;
      this.teardownSocket();
    } else if (state === 'active') {
      const wasInactive = !this.appActive;
      this.appActive = true;
      if (wasInactive) {
        this.attempt = 0;
        this.connect();
      }
    }
    // 'inactive'(iOS 전환 순간) 은 유지 — 곧 active/background 로 확정됨
  };

  private teardownSocket() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try { ws.close(); } catch { /* 이미 닫힘 */ }
    }
  }

  private async connect() {
    if (this.subscribers.size === 0 || !this.appActive) return;
    if (this.ws) return; // 이미 연결(시도) 중
    const gen = ++this.generation;

    // 방금 재발급받은 것이 있으면 그것을 쓴다(한 번만) — 아래 `reauthAndReconnect`.
    let token: string | null = this.freshToken;
    this.freshToken = null;
    if (!token) {
      try { token = await AsyncStorage.getItem(TOKEN_KEY); } catch { /* 익명 연결 */ }
    }

    // 토큰 조회 중 teardown/재호출이 있었으면 이 시도는 폐기
    if (gen !== this.generation) return;
    if (this.ws || this.subscribers.size === 0 || !this.appActive) return;

    const url = token ? `${WS_URL}?token=${encodeURIComponent(token)}` : WS_URL;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws === ws) this.attempt = 0;
    };
    ws.onmessage = (ev: MessageEvent) => this.handleMessage(ev);
    ws.onerror = () => { /* onclose 가 뒤따름 — 거기서 재연결 */ };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.subscribers.size === 0 || !this.appActive) return;
    if (this.reconnectTimer) return;
    const delay = Math.min(1000 * 2 ** this.attempt, MAX_RECONNECT_MS);
    if (this.attempt < 5) this.attempt += 1; // 2^5=32s → 이후 30s 상한 고정
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  /**
   * 핸드셰이크가 「토큰을 못 썼다」고 한 회 — 재발급 한 번, 재연결 한 번.
   * ★실패해도 끊지 않는다★ 익명 연결로 남아 공개 이벤트는 계속 흐른다. 서버가 정말로
   * 거절한 것이라면 다음 API 호출의 401 갈래가 세션을 끝내고 로그인 화면으로 보낸다
   * (`api/client.ts` `expireSession`) — 여기서 그 판정을 두 벌로 짓지 않는다.
   */
  private async reauthAndReconnect() {
    const token = await api.refreshAccessToken();
    if (!token) return;
    if (this.subscribers.size === 0 || !this.appActive) return;
    this.freshToken = token;
    this.restartSocket();
  }

  private handleMessage(ev: MessageEvent) {
    let msg: any;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    // ★종전엔 이 메시지를 아예 안 읽어서, 만료된 토큰으로 맺힌 연결이 **영영 익명**으로
    //   남았다 — 내 글에 달린 댓글 알림(`community_notify`)이 한 건도 안 왔다.
    if (msg.type === 'connected') {
      if (shouldReauthWs(msg, this.reauthTried)) {
        this.reauthTried = true;
        void this.reauthAndReconnect();
      }
      return;
    }

    if (msg.type === 'community_event') {
      if (msg.event === 'new_post' || msg.event === 'new_comment' || msg.event === 'like') {
        const e = msg as CommunityEvent;
        this.subscribers.forEach((s) => { try { s.onEvent?.(e); } catch { /* 구독자 오류 격리 */ } });
      }
      // 미지의 event 는 무시
    } else if (msg.type === 'community_notify') {
      if (msg.reason === 'comment_on_my_post') {
        const n = msg as CommunityNotify;
        this.subscribers.forEach((s) => { try { s.onNotify?.(n); } catch { /* 구독자 오류 격리 */ } });
      }
      // 미지의 reason 은 무시
    }
    // 그 외 type(quote/execution/instance_sync/pong/...) 은 이 클라이언트 관심사 아님
  }
}

/** 앱 전역 싱글턴 — 화면 여러 곳에서 훅을 써도 소켓은 1개. */
export const communityRealtime = new CommunityRealtimeClient();

// ── React Hook ───────────────────────────────────────────────────

/**
 * 커뮤니티 실시간 이벤트 구독 훅.
 * 핸들러는 ref 로 보관하므로 매 렌더 새 함수를 넘겨도 재연결되지 않는다.
 */
export function useCommunityRealtime(handlers: CommunityRealtimeHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const sub: CommunityRealtimeHandlers = {
      onEvent: (e) => ref.current.onEvent?.(e),
      onNotify: (n) => ref.current.onNotify?.(n),
    };
    return communityRealtime.subscribe(sub);
  }, []);
}

export default useCommunityRealtime;
