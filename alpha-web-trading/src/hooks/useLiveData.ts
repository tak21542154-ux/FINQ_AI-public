/**
 * useLiveData — v4 아키텍처 WebSocket 실시간 훅
 * ==================================================
 * 브릿지(Windows) → /ws/broker → 서버 캐시 → /ws/ui → 이 훅
 *
 * 사용법:
 *   const { quote, orderbook, connected, subscribe } = useLiveData("005930");
 *
 * 자동 기능:
 *   - 연결 시 캐시 스냅샷 즉시 수신
 *   - 종목 subscribe/unsubscribe 지원
 *   - 연결 끊기면 3초 후 자동 재연결 (최대 10회)
 *   - 컴포넌트 언마운트 시 clean up
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { BACKEND_WS_UI_URL, BRIDGE_URL, BRIDGE_WS_URL } from "@/lib/config";
import { NO_REACH_REASON } from "@/lib/orderbookCodeView";

// ── 타입 ───────────────────────────────────────────────────────────────────────

export interface QuoteData {
  code: string;
  name?: string;
  price: number;
  change: number;
  changeRate: number;
  open: number;
  high: number;
  low: number;
  base: number;
  volume: number;
  per?: number;
  pbr?: number;
  marketCap?: number;
}

export interface OrderbookEntry {
  price: number;
  qty: number;
}

export interface OrderbookData {
  asks: OrderbookEntry[];  // 매도호가 (낮은 가격이 [0])
  bids: OrderbookEntry[];  // 매수호가 (높은 가격이 [0])
}

export interface ExecutionData {
  code: string;
  price: number;
  qty: number;
  side: "buy" | "sell";
  at: string;
}

export interface LiveDataState {
  quote: QuoteData | null;
  orderbook: OrderbookData | null;
  execution: ExecutionData | null;
  connected: boolean;
  bridgeConnected: boolean;
  /**
   * 지금 쥐고 있는 `quote`·`orderbook` 이 **어느 종목 것인가**.
   *
   * ★왜 싣는가(§178 · 2026-10-16)★ 종전에는 `code` 가 바뀌어도 앞 종목의 값을
   * 비우지 않아, 새 종목 회신이 오기 전까지 ⟪앞 종목의 시세·호가⟫ 가 새 종목 것인
   * 척 그려졌다. 브릿지는 ⟪실패도 HTTP 200⟫ 이라(`{"ok": false}`) 그 회신이
   * ★영영 안 오는 회★ 가 있다. 쥔 값에 종목을 ★함께 적어★ 화면이 가릴 수 있게 한다.
   */
  dataCode: string | null;
  /** 브릿지가 밝힌 사유(`/quote` 의 `error`). 모르면 `null` — 지어내지 않는다. */
  quoteReason: string | null;
  /**
   * 브릿지가 밝힌 사유(**`/orderbook` 의 `error`**). 모르면 `null`.
   *
   * ★왜 ⟪따로⟫ 쥐는가(§178 · 2026-10-16)★ 이 훅은 `/quote` 와 `/orderbook` 을
   * ★따로★ 두드린다 — 한쪽만 실패하는 회가 있다. 종전에는 호가 쪽 사유를 쥔
   * 자리가 ★0곳★ 이라 화면(`OrderBook.tsx`)이 호가 표의 빈 자리에 ⟪시세⟫ 사유를
   * 적었다 ⇒ ⒜ 시세는 왔고 호가만 못 온 회에는 `quoteReason` 이 `null` 이라
   * ★아무 사유도 못 적었고★, ⒝ 둘이 다른 사유로 실패한 회에는 ★호가 자리에
   * 시세의 사유★ 가 섰다(다른 거짓말이다). 형제 패널(`MultiOrderBook`)은 이미
   * `obReason` 을 따로 쥔다 — 같은 규약으로 맞춘다.
   */
  obReason: string | null;
}

// ── 설정 ───────────────────────────────────────────────────────────────────────

// 백엔드 브리지 중계 UI 채널(/ws/ui). 중앙 config 사용 — 브리지 WS 와 겸용 금지.
const WS_URL = BACKEND_WS_UI_URL;

const MAX_RECONNECT = 10;
const RECONNECT_DELAY_MS = 3000;

// ── 훅 ────────────────────────────────────────────────────────────────────────

export function useLiveData(initialCode?: string) {
  const [state, setState] = useState<LiveDataState>({
    quote: null,
    orderbook: null,
    execution: null,
    connected: false,
    bridgeConnected: false,
    dataCode: null,
    quoteReason: null,
    obReason: null,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectCount = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subscribedCodes = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  // ── 메시지 파싱 ────────────────────────────────────────────────────────────

  const handleMessage = useCallback((raw: string) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const type = msg.type as string;

    switch (type) {
      case "connected":
        setState((s) => ({ ...s, connected: true }));
        break;

      case "snapshot": {
        // { type: "snapshot", data: { quotes: {...}, orderbooks: {...} } }
        const data = msg.data as {
          quotes: Record<string, QuoteData>;
          orderbooks: Record<string, OrderbookData>;
        };
        // 구독 중인 종목 데이터 추출
        Array.from(subscribedCodes.current).forEach((code) => {
          const q = data?.quotes?.[code];
          const ob = data?.orderbooks?.[code];
          if (q || ob) {
            setState((s) => ({
              ...s,
              quote: q ? { ...q, code } : s.quote,
              orderbook: ob ?? s.orderbook,
            }));
          }
        });
        break;
      }

      case "quote": {
        const code = msg.code as string;
        const quoteData = msg.data as QuoteData;
        if (subscribedCodes.current.has(code)) {
          setState((s) => ({
            ...s,
            quote: { ...quoteData, code },
          }));
        }
        break;
      }

      case "orderbook": {
        const code = msg.code as string;
        if (subscribedCodes.current.has(code)) {
          setState((s) => ({
            ...s,
            orderbook: {
              asks: (msg.asks as OrderbookEntry[]) ?? [],
              bids: (msg.bids as OrderbookEntry[]) ?? [],
            },
          }));
        }
        break;
      }

      case "execution": {
        const execData = msg.data as ExecutionData;
        if (
          !execData?.code ||
          subscribedCodes.current.has(execData.code)
        ) {
          setState((s) => ({ ...s, execution: execData }));
        }
        break;
      }

      case "subscribed":
        // 구독 확인 — 필요시 처리
        break;

      case "unsubscribed":
        break;

      case "pong":
        break;

      default:
        break;
    }
  }, []);

  // ── WebSocket 연결 ────────────────────────────────────────────────────────

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectCount.current = 0;
        setState((s) => ({ ...s, connected: true }));
        // 이전에 구독하던 종목 재구독
        Array.from(subscribedCodes.current).forEach((code) => {
          ws.send(JSON.stringify({ action: "subscribe", code }));
        });
        // ping 30초마다
        const pingId = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ action: "ping" }));
          } else {
            clearInterval(pingId);
          }
        }, 30_000);
      };

      ws.onmessage = (e) => handleMessage(e.data);

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setState((s) => ({ ...s, connected: false }));
        wsRef.current = null;
        if (reconnectCount.current < MAX_RECONNECT) {
          reconnectCount.current += 1;
          reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY_MS);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      // 연결 실패 — 재시도
      if (reconnectCount.current < MAX_RECONNECT) {
        reconnectCount.current += 1;
        reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY_MS);
      }
    }
  }, [handleMessage]);

  // ── 종목 구독/해제 ─────────────────────────────────────────────────────────

  const subscribe = useCallback((code: string) => {
    subscribedCodes.current.add(code);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: "subscribe", code }));
    }
  }, []);

  const unsubscribe = useCallback((code: string) => {
    subscribedCodes.current.delete(code);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: "unsubscribe", code }));
    }
  }, []);

  // ── 초기 연결 및 초기 종목 구독 ──────────────────────────────────────────

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connect]);

  useEffect(() => {
    if (initialCode) {
      subscribe(initialCode);
      return () => unsubscribe(initialCode);
    }
  }, [initialCode, subscribe, unsubscribe]);

  return {
    ...state,
    subscribe,
    unsubscribe,
  };
}

// ── 싱글턴 공유 훅 (여러 컴포넌트에서 같은 WS 사용) ─────────────────────────
// 사용법: useSharedLiveData("005930") — 앱 레벨에서 한 번만 WS 연결

type Listener = (state: LiveDataState) => void;

class SharedLiveDataManager {
  private ws: WebSocket | null = null;
  private listeners: Set<Listener> = new Set();
  private subscribedCodes: Set<string> = new Set();
  private state: LiveDataState = {
    quote: null,
    orderbook: null,
    execution: null,
    connected: false,
    bridgeConnected: false,
    dataCode: null,
    quoteReason: null,
    obReason: null,
  };
  private reconnectCount = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  addListener(fn: Listener) {
    this.listeners.add(fn);
    fn(this.state); // 즉시 현재 상태 전달
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.connect();
    }
  }

  removeListener(fn: Listener) {
    this.listeners.delete(fn);
    if (this.listeners.size === 0) {
      this.ws?.close();
      this.ws = null;
    }
  }

  subscribe(code: string) {
    this.subscribedCodes.add(code);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: "subscribe", code }));
    }
  }

  unsubscribe(code: string) {
    this.subscribedCodes.delete(code);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: "unsubscribe", code }));
    }
  }

  private setState(partial: Partial<LiveDataState>) {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((fn) => fn(this.state));
  }

  private connect() {
    try {
      const ws = new WebSocket(WS_URL);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectCount = 0;
        this.setState({ connected: true });
        Array.from(this.subscribedCodes).forEach((code) => {
          ws.send(JSON.stringify({ action: "subscribe", code }));
        });
      };

      ws.onmessage = (e) => this.handleMessage(e.data);

      ws.onclose = () => {
        this.setState({ connected: false });
        this.ws = null;
        if (this.listeners.size > 0 && this.reconnectCount < MAX_RECONNECT) {
          this.reconnectCount += 1;
          this.reconnectTimer = setTimeout(() => this.connect(), RECONNECT_DELAY_MS);
        }
      };

      ws.onerror = () => ws.close();
    } catch {
      if (this.reconnectCount < MAX_RECONNECT) {
        this.reconnectCount += 1;
        this.reconnectTimer = setTimeout(() => this.connect(), RECONNECT_DELAY_MS);
      }
    }
  }

  private handleMessage(raw: string) {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    switch (msg.type as string) {
      case "quote": {
        const code = msg.code as string;
        if (this.subscribedCodes.has(code)) {
          this.setState({ quote: { ...(msg.data as QuoteData), code } });
        }
        break;
      }
      case "orderbook": {
        const code = msg.code as string;
        if (this.subscribedCodes.has(code)) {
          this.setState({
            orderbook: {
              asks: (msg.asks as OrderbookEntry[]) ?? [],
              bids: (msg.bids as OrderbookEntry[]) ?? [],
            },
          });
        }
        break;
      }
      case "execution":
        this.setState({ execution: msg.data as ExecutionData });
        break;
      case "snapshot": {
        const data = (msg.data || {}) as {
          quotes?: Record<string, QuoteData>;
          orderbooks?: Record<string, OrderbookData>;
        };
        if (!data) break;
        Array.from(this.subscribedCodes).forEach((code) => {
          const q = data?.quotes?.[code];
          const ob = data?.orderbooks?.[code];
          if (q) this.setState({ quote: { ...q, code } });
          if (ob) this.setState({ orderbook: ob });
        });
        break;
      }
    }
  }
}

const sharedManager = new SharedLiveDataManager();

// REST 폴링 — WebSocket 연결 안 되면 bridge REST API로 시세 가져오기 (중앙 config)
const BRIDGE_REST = BRIDGE_URL;

export function useSharedLiveData(code?: string) {
  const [state, setState] = useState<LiveDataState>({
    quote: null,
    orderbook: null,
    execution: null,
    connected: false,
    bridgeConnected: false,
    dataCode: null,
    quoteReason: null,
    obReason: null,
  });

  // WS 연결 (bridge가 WS를 지원하면 자동 업그레이드)
  useEffect(() => {
    if (!code) return;
    let ws: WebSocket | null = null;
    let pingId: ReturnType<typeof setInterval> | null = null;
    try {
      ws = new WebSocket(BRIDGE_WS_URL);
      ws.onopen = () => {
        // 연결 즉시 종목 구독 → bridge가 register_realtime 호출
        try { ws?.send(JSON.stringify({ action: "subscribe", code })); } catch {}
        // 30초마다 ping (WS 유지)
        pingId = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ action: "ping" })); } catch {}
          }
        }, 30_000);
        setState(prev => ({ ...prev, connected: true }));
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === "quote" && msg.code === code) {
            // ★`dataCode` 를 같이 적는다★ WS 만으로 도는 회에도 화면이 ⟪어느 종목
            //   값인지⟫ 를 가릴 수 있어야 한다(REST 폴링 갈래와 같은 규약).
            setState(prev => ({ ...prev, quote: { ...msg.data, code } as QuoteData, connected: true, dataCode: code, quoteReason: null }));
          } else if (msg.type === "orderbook" && msg.code === code) {
            // bridge: msg.data = {ok, asks, bids, currentPrice}
            // backend /ws/ui: msg.asks/msg.bids 직접 (data 없음)
            const ob = msg.data
              ? msg.data
              : { asks: msg.asks ?? [], bids: msg.bids ?? [] };
            // 호가가 ⟪온⟫ 회다 — 쥐고 있던 사유를 지운다(종전 사유가 남으면 그 다음
            //   빈 회에 ★철 지난 사유★ 를 적게 된다).
            setState(prev => ({ ...prev, orderbook: ob as OrderbookData, dataCode: code, obReason: null }));
          }
        } catch {}
      };
      ws.onclose = () => {
        if (pingId) { clearInterval(pingId); pingId = null; }
        setState(prev => ({ ...prev, connected: false }));
      };
    } catch {}
    return () => {
      if (pingId) clearInterval(pingId);
      ws?.close();
    };
  }, [code]);

  // Bridge REST 폴링 — 5초마다 시세+호가
  useEffect(() => {
    if (!code) return;
    
    const fetchData = async () => {
      try {
        // 시세
        const qr = await fetch(`${BRIDGE_REST}/quote?code=${code}`);
        // ★HTTP 가 200 이 아니면 ⟪응답을 못 받은 회⟫ 다★ 사유를 ⟪닿지 못했음⟫ 으로
        //   적는다 — 브릿지가 밝힌 말이 아니므로 지어내지 않고 확인한 사실만 적는다.
        const q = qr.ok ? await qr.json() : null;
        if (q?.ok && q.price) {
          setState(prev => ({
            ...prev,
            quote: { ...q, code } as QuoteData,
            connected: true,
            bridgeConnected: true,
            // ★쥔 값이 어느 종목 것인지 함께 적는다★ 화면이 가릴 수 있게 한다.
            dataCode: code,
            quoteReason: null,
          }));
        } else {
          // ★브릿지는 ⟪실패도 HTTP 200⟫ 이다★ 사유를 쥐어 화면이 적게 한다 —
          //   `{"ok": false, "error": "not connected" | "no data"}`
          //   (`broker_bridge/bridge_server.py`). ★앞 종목 값을 되살리지 않는다.★
          setState(prev => ({
            ...prev,
            quoteReason:
              typeof q?.error === "string"
                ? q.error
                : q === null
                  ? NO_REACH_REASON
                  : prev.quoteReason,
          }));
        }
      } catch {
        // 응답 자체가 안 온 회(브릿지 미기동·끊김·시간초과) — 종전엔 ★아무 말도
        //   쥐지 않아★ 화면이 사유 없는 빈 자리만 그렸다.
        setState(prev => ({ ...prev, quoteReason: NO_REACH_REASON }));
      }

      try {
        // 호가
        const or2 = await fetch(`${BRIDGE_REST}/orderbook?code=${code}`);
        const ob = or2.ok ? await or2.json() : null;
        if (ob?.ok) {
          setState(prev => ({
            ...prev,
            orderbook: ob as OrderbookData,
            // 호가도 ⟪어느 종목 것인지⟫ 를 같이 적는다(브릿지 응답에 코드가 없다).
            dataCode: code,
            obReason: null,
          }));
        } else {
          // ★★호가 쪽 사유를 쥐는 자리 — 종전엔 ⟪0곳⟫ 이었다(§178 · 2026-10-16)★★
          //   그래서 화면이 호가 표의 빈 자리에 ⟪시세⟫ 사유를 적었다. `/orderbook`
          //   은 제 사유를 따로 준다 — 미연결 `"not connected"`(`bridge_server.py`)
          //   · 캐시에 없음 `"no data"`. ★여기서 쥐지 않으면 적을 말이 없다.★
          setState(prev => ({
            ...prev,
            obReason:
              typeof ob?.error === "string"
                ? ob.error
                : ob === null
                  ? NO_REACH_REASON
                  : prev.obReason,
          }));
        }
      } catch {
        setState(prev => ({ ...prev, obReason: NO_REACH_REASON }));
      }
    };

    // ★★종목이 바뀌면 ⟪앞 종목의 값을 버린다⟫(§178 · 2026-10-16)★★
    //   종전에는 비우는 자리가 ★0곳★ 이라, 새 종목 회신이 오기 전까지 — 브릿지가
    //   `{"ok": false}` 로 답하는 회에는 ★영영★ — 앞 종목의 시세·호가가 새 종목
    //   것인 척 남았다. 그 호가 줄을 누르면 `App.tsx` 가 그 값을 ⟪새 종목⟫ 의
    //   지정가로 넘긴다(`onPriceClick` → `OrderPanel currentPrice`).
    setState(prev => ({ ...prev, quote: null, orderbook: null, dataCode: null, quoteReason: null, obReason: null }));

    // 종목 변경 시 bridge에 알림
    fetch(`${BRIDGE_REST}/switch?code=${code}`).catch(() => {});
    
    // 즉시 1회 + 5초 폴링
    fetchData();
    const timer = setInterval(fetchData, 5000);
    return () => clearInterval(timer);
  }, [code]);

  return {
    ...state,
    subscribe: (c: string) => sharedManager.subscribe(c),
    unsubscribe: (c: string) => sharedManager.unsubscribe(c),
  };
}
