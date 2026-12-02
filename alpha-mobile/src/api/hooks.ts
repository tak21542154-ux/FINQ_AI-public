import { useState, useEffect, useCallback } from 'react';
import api from './client';
import { alphaWs, QuoteData, ExecutionData } from '../services/websocket';

// Generic fetch hook
function useApi<T>(fetcher: () => Promise<{ data: T }>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetcher();
      setData(res.data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, deps);

  useEffect(() => { refresh(); }, [refresh]);

  return { data, loading, error, refresh };
}

// === Account ===
export function useAccountSummary() { return useApi(() => api.getAccountSummary()); }
export function useHoldings() { return useApi(() => api.getHoldings()); }
export function useExecuted() { return useApi(() => api.getExecuted()); }
export function usePending() { return useApi(() => api.getPending()); }
export function useProfit(days?: number) {
  return useApi(() => api.getProfit(days), [days]);
}

// === Market ===
export function useIndices() { return useApi(() => api.getIndices()); }
export function useOrderbook(code: string) { return useApi(() => api.getOrderbook(code), [code]); }
export function useChart(code: string, period?: string) {
  return useApi(() => api.getChart(code, period), [code, period]);
}

// === Strategy ===
export function useStrategies() { return useApi(() => api.getStrategies()); }

// === Stocks ===
export function useSearchStocks(filter?: string) { return useApi(() => api.searchStocks(filter), [filter]); }
export function useWatchlist() { return useApi(() => api.getWatchlist()); }

// === Info ===
export function useNews() { return useApi(() => api.getNews()); }
export function useDisclosure() { return useApi(() => api.getDisclosure()); }

// === Messages ===
export function useMessages() { return useApi(() => api.getMessages()); }

// ── 실시간 훅 ────────────────────────────────────────────────────

/**
 * useRealtimeQuote(code)
 * 특정 종목의 실시간 시세를 구독한다.
 * 컴포넌트 unmount 시 자동으로 구독 해제.
 */
export function useRealtimeQuote(code: string) {
  const [quote, setQuote] = useState<QuoteData | null>(null);

  useEffect(() => {
    if (!code) return;

    alphaWs.connect();
    alphaWs.subscribeQuote(code, setQuote);

    return () => {
      alphaWs.unsubscribeQuote(code, setQuote);
    };
  }, [code]);

  return quote;
}

/**
 * useRealtimeOrders()
 * 실시간 체결 알림을 구독하고 최근 체결 목록을 유지한다.
 * maxItems: 최대 보관 건수 (기본 50)
 */
export function useRealtimeOrders(maxItems = 50) {
  const [orders, setOrders] = useState<ExecutionData[]>([]);

  useEffect(() => {
    alphaWs.connect();

    const unsub = alphaWs.onExecution((execution) => {
      setOrders(prev => [execution, ...prev].slice(0, maxItems));
    });

    return () => { unsub(); };
  }, [maxItems]);

  const clear = useCallback(() => setOrders([]), []);

  return { orders, clear };
}
