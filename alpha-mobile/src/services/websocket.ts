/**
 * 알파시스템 WebSocket 클라이언트
 * - 자동 재연결 (5초 간격)
 * - 메시지 핸들러: 시세(quote) / 체결(execution) / 전략(strategy) / 잔고(instance_sync)
 * - React Hook: useRealtimeData()
 *
 * ★이 소켓은 토큰을 싣는다 — 종전에는 «한 글자도» 안 실었다(2026-09-30)★
 *   `new WebSocket(WS_URL)` 이라 이 연결은 **언제나 익명**이었다. 그래서 서버가
 *   주인에게만 보내는 것(`send_to_user`)은 한 건도 못 받았고, 대신 잔고 스냅샷
 *   (`instance_sync`)이 **전체 방송**이었기 때문에 «남의 보유 종목까지 받아서»
 *   내 것만 골라 쓰고 있었다(`store/instances.tsx` 의 `APPLY_SYNC` 는 내 목록에
 *   있는 id 만 반영한다). 백엔드가 그 방송을 주인 한 사람에게로 좁히면
 *   (`instance_sync_engine._broadcast_snapshot`) 토큰 없는 이 소켓은 **제 잔고마저
 *   못 받는다** — 그래서 두 고침은 한 조각이다.
 *
 * ★재발급 판정은 새로 짓지 않는다★ 「토큰을 못 썼다」(`auth: 'token_rejected'`)를
 *   읽는 규칙은 `lib/wsReauth` 한 벌이고, 커뮤니티 소켓·PC 가 쓰는 그것과 같다.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
// WS URL 은 중앙 config 모듈에서만 정의 (src/lib/config.ts) — INTEGRATION_CONFIG.md 기준.
import { WS_URL } from '../lib/config';
import api from '../api/client';
import { shouldReauthWs, type WsAuthState } from '../lib/wsReauth';
import {
  createWsConnectionSubscribers,
  type WsConnectionHandler,
} from '../lib/wsStatusDot';

// ── 타입 정의 ────────────────────────────────────────────────────

export interface QuoteData {
  code: string;
  name?: string;
  price: number;
  // v9.4: live_price_cache 브로드캐스트에서는 일부 필드만 존재할 수 있음
  change?: number;
  changeRate?: number;
  volume?: number;
  timestamp?: string;
  source?: string;
  updated_at?: number;
}

export interface ExecutionData {
  orderId: string;
  code: string;
  name?: string;
  side: 'BUY' | 'SELL';
  qty: number;
  price: number;
  amount: number;
  executedAt: string;
}

export interface StrategyData {
  strategyId: number;
  name: string;
  status: 'RUNNING' | 'STOPPED' | 'ERROR';
  message?: string;
  updatedAt: string;
}

// v9: 인스턴스별 1~3초 주기 잔고/수익 broadcast
export interface InstanceSyncData {
  instance_id: number;
  asset: number;
  pnl: number;
  pnl_rate: number;
  holdings?: Array<{
    code: string;
    name: string;
    qty: number;
    avg_price: number;
    current_price: number;
    eval: number;
    pnl: number;
    pnl_rate: number;
  }>;
  ts: number;
}

export type WsMessageType = 'quote' | 'execution' | 'strategy' | 'instance_sync' | 'orderbook' | 'connected' | 'pong' | 'subscribed' | 'unsubscribed' | 'error';

export interface WsMessage {
  type: WsMessageType;
  code?: string;
  data?: QuoteData | ExecutionData | StrategyData | InstanceSyncData;
  message?: string;
  /** 핸드셰이크(`connected`)에만 실린다 — 서버가 이 연결의 토큰을 어떻게 봤는가. */
  auth?: WsAuthState;
}

type QuoteHandler = (data: QuoteData) => void;
type ExecutionHandler = (data: ExecutionData) => void;
type StrategyHandler = (data: StrategyData) => void;
type InstanceSyncHandler = (data: InstanceSyncData) => void;

// ── 설정 ────────────────────────────────────────────────────────

// WS_URL 은 src/lib/config 에서 import (fallback = Render wss, dev = localhost)
const RECONNECT_INTERVAL_MS = 5000;
// src/store/auth.ts 의 TOKEN_KEY 와 동일 키 (access token 영속 위치).
// 커뮤니티 소켓(`hooks/useCommunityRealtime.ts`)도 같은 키를 읽는다.
const TOKEN_KEY = 'alpha_token';

// ── AlphaWebSocket 클래스 ────────────────────────────────────────

class AlphaWebSocket {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private shouldReconnect = true;
  // 토큰을 읽는 동안(비동기) teardown/재호출이 끼어드는 경합을 막는 세대 카운터.
  private generation = 0;
  private opening = false;
  // ★재발급은 한 세션에 한 번★ 서버가 재발급 뒤에도 또 거절하는 회(시계 어긋남 ·
  //   서명 키 교체)에 재연결 폭풍이 나면 폰은 배터리부터 먹는다.
  private reauthTried = false;
  // 방금 재발급받은 액세스 토큰 — 다음 연결 한 번에만 쓴다(영속 저장을 안 기다린다).
  private freshToken: string | null = null;

  private quoteHandlers: Map<string, Set<QuoteHandler>> = new Map();
  private executionHandlers: Set<ExecutionHandler> = new Set();
  private strategyHandlers: Set<StrategyHandler> = new Set();
  private instanceSyncHandlers: Set<InstanceSyncHandler> = new Set();
  /**
   * 연결 상태 구독자 명부 — ★붙는 순간 «지금 값» 을 알려 준다★
   *
   * 종전에는 맨 `Set` 이라 `add` 만 했다. 연결 사실은 `onopen` 이 **그때 붙어
   * 있던 구독자에게만** 한 번 외치고 사라지므로, 소켓이 열린 뒤에 만들어진 탭의
   * 헤더는 「열렸다」를 들을 기회가 영영 없어 점이 회색으로 굳었다
   * (`lib/wsStatusDot` 머리말이 센 그대로).
   */
  private connection = createWsConnectionSubscribers(() => this.isConnected());

  private subscribedCodes: Set<string> = new Set();

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.opening) return;       // 토큰을 읽는 중이다 — 소켓을 둘 맺지 않는다
    this.shouldReconnect = true;
    void this.openSocket();
  }

  /**
   * 로그인·로그아웃으로 토큰이 바뀐 회 — 새 토큰으로 다시 맺는다.
   * (`store/auth.ts` 가 커뮤니티 소켓과 **같은 자리에서** 부른다.)
   */
  reconnect() {
    this.reauthTried = false;       // 새 세션에는 재발급 기회를 한 번 새로 준다
    this.restartSocket();
  }

  /** 소켓만 다시 맺는다 — 재발급 기회(`reauthTried`)는 부르는 쪽이 정한다. */
  private restartSocket() {
    if (!this.shouldReconnect) return;   // disconnect() 뒤에는 되살리지 않는다
    this.teardownSocket();
    this.connect();
  }

  /** 지금 소켓을 조용히 접는다 — 재연결 예약도 취소하고, 콜백도 떼어 낸다. */
  private teardownSocket() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.generation += 1;   // 진행 중인 openSocket() 의 결과를 폐기한다
    this.opening = false;
    const ws = this.ws;
    this.ws = null;
    // ★열려 있던 소켓을 접는 회는 «끊겼다» 고 말한다★ 아래에서 `onclose` 를 떼고
    //   닫으므로 그 통로로는 아무 말도 안 나간다. 안 말하면 재연결 사이(토큰 읽기 +
    //   핸드셰이크)에 점이 **초록인 채로** 남아, 아무것도 안 흐르는 동안 흐르는 척한다.
    //   열린 적 없는 소켓(CONNECTING)은 초록이라고 말한 적도 없으니 그대로 둔다.
    const wasOpen = ws?.readyState === WebSocket.OPEN;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try { ws.close(); } catch { /* 이미 닫힘 */ }
    }
    if (wasOpen) this.connection.notify(false);
  }

  private async openSocket() {
    const gen = ++this.generation;
    this.opening = true;

    // 방금 재발급받은 것이 있으면 그것을 먼저 쓴다(한 번만) — `reauthAndReconnect`.
    let token: string | null = this.freshToken;
    this.freshToken = null;
    if (!token) {
      try { token = await AsyncStorage.getItem(TOKEN_KEY); } catch { /* 익명 연결 */ }
    }

    // 토큰을 읽는 사이에 teardown/재호출이 있었으면 이 시도는 버린다.
    if (gen !== this.generation || !this.shouldReconnect) { this.opening = false; return; }
    this.opening = false;

    // ★토큰이 없으면 종전 그대로 익명으로 맺는다★ 시세는 공개라 끊으면 비로그인
    //   고객이 볼 것까지 잃는다(라우트 docstring 의 「연결 거부 금지」 그대로다).
    const url = token ? `${WS_URL}?token=${encodeURIComponent(token)}` : WS_URL;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      console.log('[WS] 연결됨');
      this.connection.notify(true);
      // 재연결 시 구독 복원
      this.subscribedCodes.forEach(code => this.sendSubscribeQuote(code));
    };

    this.ws.onmessage = (event: MessageEvent) => {
      try {
        const msg: WsMessage = JSON.parse(event.data);
        this.handleMessage(msg);
      } catch {
        console.warn('[WS] 파싱 실패:', event.data);
      }
    };

    this.ws.onerror = (err) => {
      console.warn('[WS] 오류:', err);
    };

    this.ws.onclose = () => {
      console.log('[WS] 연결 종료');
      this.connection.notify(false);
      this.ws = null;
      if (this.shouldReconnect) {
        this.scheduleReconnect();
      }
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      console.log('[WS] 재연결 시도...');
      this.connect();
    }, RECONNECT_INTERVAL_MS);
  }

  /**
   * 핸드셰이크가 「토큰을 못 썼다」고 한 회 — 재발급 한 번, 재연결 한 번.
   * ★실패해도 끊지 않는다★ 익명 연결로 남아 시세는 계속 흐른다. 정말로 세션이
   * 끝난 것이라면 다음 API 호출의 401 갈래가 로그인 화면으로 보낸다 — 그 판정을
   * 여기서 두 벌로 짓지 않는다.
   */
  private async reauthAndReconnect() {
    let token: string | null = null;
    try {
      token = await api.refreshAccessToken();
    } catch (e) {
      // ★재발급이 던져도 소켓은 끊지 않는다★ 익명 연결로 남아 시세는 계속 흐른다.
      //   (unhandled rejection 으로 앱이 노란 경고를 띄우던 자리 — 2026-10-28)
      console.warn('[WS] 토큰 재발급 실패 — 익명 연결 유지', e);
      return;
    }
    if (!token) return;
    if (!this.shouldReconnect) return;
    this.freshToken = token;
    this.restartSocket();
  }

  private handleMessage(msg: WsMessage) {
    // ★종전엔 이 메시지를 아예 안 읽었다★ 만료된 토큰으로 맺힌 연결이 영영 익명으로
    //   남아, 주인에게만 가는 잔고 스냅샷(`instance_sync`)·체결(`execution`)이
    //   한 건도 안 왔다. 화면에는 「실시간 연결됨」만 떠 있었다.
    if (msg.type === 'connected') {
      if (shouldReauthWs(msg, this.reauthTried)) {
        this.reauthTried = true;
        void this.reauthAndReconnect();
      }
      return;
    }

    switch (msg.type) {
      case 'quote':
        if (msg.code && msg.data) {
          const handlers = this.quoteHandlers.get(msg.code);
          handlers?.forEach(h => h(msg.data as QuoteData));
        }
        break;
      case 'execution':
        if (msg.data) {
          this.executionHandlers.forEach(h => h(msg.data as ExecutionData));
        }
        break;
      case 'strategy':
        if (msg.data) {
          this.strategyHandlers.forEach(h => h(msg.data as StrategyData));
        }
        break;
      case 'instance_sync':
        if (msg.data) {
          this.instanceSyncHandlers.forEach(h => h(msg.data as InstanceSyncData));
        }
        break;
      default:
        break;
    }
  }

  private send(payload: object) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private sendSubscribeQuote(code: string) {
    this.send({ action: 'subscribe_quote', code });
  }

  // ── 구독 관리 ──────────────────────────────────────────────────

  subscribeQuote(code: string, handler: QuoteHandler) {
    if (!this.quoteHandlers.has(code)) {
      this.quoteHandlers.set(code, new Set());
    }
    this.quoteHandlers.get(code)!.add(handler);
    this.subscribedCodes.add(code);
    this.sendSubscribeQuote(code);
  }

  unsubscribeQuote(code: string, handler: QuoteHandler) {
    const handlers = this.quoteHandlers.get(code);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.quoteHandlers.delete(code);
        this.subscribedCodes.delete(code);
        this.send({ action: 'unsubscribe_quote', code });
      }
    }
  }

  onExecution(handler: ExecutionHandler) {
    this.executionHandlers.add(handler);
    return () => this.executionHandlers.delete(handler);
  }

  onStrategy(handler: StrategyHandler) {
    this.strategyHandlers.add(handler);
    return () => this.strategyHandlers.delete(handler);
  }

  // v9: instance_sync 이벤트 구독
  onInstanceSync(handler: InstanceSyncHandler) {
    this.instanceSyncHandlers.add(handler);
    return () => this.instanceSyncHandlers.delete(handler);
  }

  /**
   * 연결 상태를 구독한다. ★붙는 그 자리에서 «지금 연결돼 있는가» 를 한 번 받는다★
   *
   * 종전에는 명부에 이름만 올렸다 — 그래서 늦게 붙은 구독자(소켓이 열린 뒤에 처음
   * 들어간 탭의 헤더)는 영영 오프라인으로 남았다.
   */
  onConnectionChange(handler: WsConnectionHandler): () => void {
    return this.connection.subscribe(handler);
  }

  ping() {
    this.send({ action: 'ping' });
  }

  disconnect() {
    this.shouldReconnect = false;
    // 토큰을 읽는 중이던 시도까지 함께 버린다 — 안 그러면 방금 끊은 뒤에
    // 소켓 하나가 되살아난다.
    this.teardownSocket();
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

// 싱글턴
export const alphaWs = new AlphaWebSocket();

// ── React Hook: useRealtimeData ──────────────────────────────────

export interface RealtimeState {
  connected: boolean;
  lastQuote: QuoteData | null;
  lastExecution: ExecutionData | null;
  lastStrategy: StrategyData | null;
}

/**
 * 기본 실시간 연결 훅
 * 앱 루트에서 한 번만 마운트하고 연결 상태를 공유할 때 사용
 */
export function useRealtimeData() {
  const [connected, setConnected] = useState(false);
  const [lastExecution, setLastExecution] = useState<ExecutionData | null>(null);
  const [lastStrategy, setLastStrategy] = useState<StrategyData | null>(null);

  useEffect(() => {
    alphaWs.connect();

    const unsubConn = alphaWs.onConnectionChange(setConnected);
    const unsubExec = alphaWs.onExecution(setLastExecution);
    const unsubStrat = alphaWs.onStrategy(setLastStrategy);

    return () => {
      unsubConn();
      unsubExec();
      unsubStrat();
    };
  }, []);

  return { connected, lastExecution, lastStrategy };
}
