// 실 WebSocket 시세 구독 훅 (v9.4)
// 백엔드 /ws/realtime → live_price_cache → broadcast_quote 체인의 종착점

import { useEffect, useState } from 'react';
import { alphaWs, type QuoteData } from '../services/websocket';

export interface LiveQuote {
  code: string;
  price: number | null;
  volume?: number;
  source?: string;
  updatedAt?: number;
  lastSeenAt: number;
}

/** 한 종목 실시간 시세 구독. code 가 falsy 면 구독 ✗. */
export function useRealtimePrice(code: string | null | undefined): LiveQuote | null {
  const [quote, setQuote] = useState<LiveQuote | null>(null);

  useEffect(() => {
    if (!code) return;
    const handler = (data: QuoteData) => {
      const matches = data.code === code || (data as any).code === code;
      if (!matches) return;
      setQuote({
        code,
        price: typeof data.price === 'number' ? data.price : null,
        volume: data.volume,
        source: data.source,
        updatedAt: data.updated_at,
        lastSeenAt: Date.now(),
      });
    };
    alphaWs.subscribeQuote(code, handler);
    return () => alphaWs.unsubscribeQuote(code, handler);
  }, [code]);

  return quote;
}

/** 여러 종목 동시 구독 → Map 반환. */
export function useRealtimePrices(codes: string[]): Map<string, LiveQuote> {
  const [quotes, setQuotes] = useState<Map<string, LiveQuote>>(new Map());

  useEffect(() => {
    if (codes.length === 0) return;
    const handlers: Array<{ code: string; fn: (d: QuoteData) => void }> = [];
    for (const code of codes) {
      const fn = (data: QuoteData) => {
        setQuotes((prev) => {
          const next = new Map(prev);
          next.set(code, {
            code,
            price: typeof data.price === 'number' ? data.price : null,
            volume: data.volume,
            source: data.source,
            updatedAt: data.updated_at,
            lastSeenAt: Date.now(),
          });
          return next;
        });
      };
      alphaWs.subscribeQuote(code, fn);
      handlers.push({ code, fn });
    }
    return () => {
      for (const { code, fn } of handlers) alphaWs.unsubscribeQuote(code, fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes.join(',')]);

  return quotes;
}
