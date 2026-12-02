'use client';
/**
 * OrderBook — v5 Alpha System 시그니처 디자인 적용
 * =============================================
 * 변경 이력:
 *   2026-03-24  v4 WebSocket 실시간 연동
 *   2026-03-25  v5 딥 버건디 색상 체계, 숫자 우측 정렬, 정렬 통일
 */
import { useState, useEffect, useMemo } from 'react';
// Mock 제거 — bridge 실데이터 사용
import { useSharedLiveData } from '@/hooks/useLiveData';
import {
  emptyOrderbookStock,
  orderbookDataIsForCode,
  orderbookQuoteView,
  orderbookRowsEmptyNote,
  type OrderbookStock,
} from '@/lib/orderbookCodeView';

function formatNumber(n: number | undefined | null): string {
  if (n == null || typeof n !== 'number' || isNaN(n)) return '0';
  return n.toLocaleString('ko-KR');
}

/**
 * ★칸의 타입을 한 벌(`lib/orderbookCodeView`)에서 받는다 — ⟪모르는 칸은 `null`⟫★
 * 종전 `StockInfo` 는 전부 `number` 라 씨앗값 `0` 밖에 쓸 수 없었고, 그 `0` 이
 * 첫 회신 전 머리줄에 「0 ▲0 +0.00%」 로 ★상승 빨강★ 으로 떴다(§178).
 */
type StockInfo = OrderbookStock;

interface OrderEntry {
  price: number;
  qty: number;
}

interface Props {
  code?: string;
  onPriceClick?: (price: number) => void;
}

export default function OrderBook({ code = '005930', onPriceClick }: Props) {
  const { quote, orderbook, connected, dataCode, quoteReason, obReason } = useSharedLiveData(code);

  /**
   * ★손에 든 값이 ⟪고객이 고른 그 종목⟫ 것인가★ 아니면 ★한 글자도 쓰지 않는다.★
   * 종전에는 이 판정이 ★0곳★ 이라 앞 종목의 시세·호가가 새 종목 것인 척 그려졌다.
   */
  const mine = orderbookDataIsForCode(code, dataCode);

  const [stock, setStock] = useState<StockInfo>(() => emptyOrderbookStock(code));
  const [orderBook, setOrderBook] = useState<{
    asks: OrderEntry[];
    bids: OrderEntry[];
    currentPrice: number | null;
  }>({
    asks: [],
    bids: [],
    currentPrice: null,
  });

  const [lastUpdate, setLastUpdate] = useState<string>('대기 중');
  const dataSource = connected ? 'WS 실시간' : '대기 중';

  /**
   * ★★종목이 바뀌면 화면이 쥔 값도 ⟪버린다⟫(§178 · 2026-10-16)★★
   * 훅이 state 를 비워도 이 화면은 제 state 를 `?? prev` 로 떠받쳐 앞 종목 값을
   * 계속 그렸다. 비우는 자리가 ★0곳★ 이었다.
   */
  useEffect(() => {
    setStock(emptyOrderbookStock(code));
    setOrderBook({ asks: [], bids: [], currentPrice: null });
    setLastUpdate('대기 중');
  }, [code]);


  useEffect(() => {
    if (!quote || !mine) return;
    setStock((prev) => ({
      ...prev,
      code: quote.code ?? prev.code,
      name: quote.name ?? prev.name,
      price: quote.price ?? prev.price,
      change: quote.change ?? prev.change,
      changeRate: quote.changeRate ?? prev.changeRate,
      open: quote.open ?? prev.open,
      high: quote.high ?? prev.high,
      low: quote.low ?? prev.low,
      base: quote.base ?? prev.base,
      volume: quote.volume ?? prev.volume,
      per: quote.per ?? prev.per,
      pbr: quote.pbr ?? prev.pbr,
    }));
    setLastUpdate(new Date().toLocaleTimeString('ko-KR'));
  }, [quote, mine]);

  useEffect(() => {
    if (!orderbook || !mine) return;
    // bridge는 {price, volume}, 프론트는 {price, qty} — 매핑
    const mapEntries = (entries: any[]) => 
      (entries || []).map((e: any) => ({ price: e.price, qty: e.volume ?? e.qty ?? 0 }));
    setOrderBook((prev) => ({
      ...prev,
      asks: mapEntries(orderbook.asks) ?? prev.asks,
      bids: mapEntries(orderbook.bids) ?? prev.bids,
      currentPrice: quote?.price ?? prev.currentPrice,
    }));
    setLastUpdate(new Date().toLocaleTimeString('ko-KR'));
  }, [orderbook, quote, mine]);

  const maxVol = useMemo(
    () =>
      Math.max(
        ...orderBook.asks.map((a) => a.qty ?? 0),
        ...orderBook.bids.map((b) => b.qty ?? 0),
        1,
      ),
    [orderBook],
  );

  /**
   * ★머리줄 글자·색을 이 화면이 짓지 않는다★ 형제 호가창(멀티호가)과 같은 한 벌
   * (`lib/orderbookCodeView` → `multiOrderbookQuote`)이 낸다 — 실시세가 아니면
   * `—` 와 ⟪브릿지가 밝힌 사유⟫ 이고, 변동은 따로 묻는다.
   * 종전엔 씨앗값 `0` 이 「0 ▲0 +0.00%」 를 ★상승 빨강★ 으로 적었다(§178).
   */
  const quoteView = orderbookQuoteView(stock, quoteReason);
  /** 모르면 ⟪중립색⟫ 이다 — 종전 `null >= 0` 은 참이라 ★빨강★ 으로 떨어졌다. */
  const priceColor =
    quoteView.up === null ? '#858b92' : quoteView.up ? '#8e0a23' : '#007AFF';

  return (
    <div className="flex flex-col h-full text-xs" style={{ backgroundColor: '#231815' }}>

      {/* ── 헤더 ── */}
      <div className="flex-shrink-0 px-2 py-1.5" style={{ borderBottom: '1px solid #2e1f1f' }}>
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-white text-xs">{stock.name}</span>
            <span className="text-[10px]" style={{ color: '#858b92' }}>{stock.code}</span>
          </div>
          {/* 연결 상태 */}
          <div
            className={`text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1 ${
              connected
                ? 'border'
                : ''
            }`}
            style={connected
              ? { backgroundColor: 'rgba(0,180,60,0.15)', color: '#00b43c', borderColor: 'rgba(0,180,60,0.4)' }
              : { color: '#858b92' }
            }
          >
            {connected && (
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
            )}
            {connected ? lastUpdate : dataSource}
          </div>
        </div>

        {/* 현재가 + 등락 — ★모르는 회에는 수를 적지 않고 ⟪사유⟫ 를 적는다★ */}
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-bold font-mono" style={{ color: priceColor }}>
            {quoteView.priceText}
          </span>
          {/* 등락은 ⟪잰 회⟫ 에만 선다 — 모르면 0픽셀이다(`▲0 (0.00%)` 가 0건). */}
          {quoteView.changeText && (
            <span className="text-[10px] font-mono" style={{ color: priceColor }}>
              {quoteView.changeText}
            </span>
          )}
          {quoteView.note && (
            <span className="text-[10px]" style={{ color: '#858b92' }}>
              {quoteView.note}
            </span>
          )}
        </div>
      </div>

      {/* ── 호가 컬럼 헤더 ── */}
      <div
        className="flex-shrink-0 grid grid-cols-2 px-2 py-0.5 text-[9px]"
        style={{ backgroundColor: '#1e1e1e', borderBottom: '1px solid #2e1f1f', color: '#858b92' }}
      >
        <span className="text-left">잔량</span>
        <span className="text-right">가격</span>
      </div>

      {/* ── 호가창 스크롤 영역 ── */}
      <div className="flex-1 overflow-y-auto">

        {/* 매도호가 (역순 — 낮은 가격이 아래에) */}
        {/* ★사유를 지어내지 않는다★ 종전엔 늘 「장 마감」 이라고 ★단정★ 했다 —
            브릿지 미연결·종목 전환 직후·휴장이 모두 이 자리로 떨어지는데 잰 적이
            0회였다(§178). 이제 ⟪브릿지가 밝힌 사유⟫ 만 옮긴다.
            ★★그 사유는 ⟪호가⟫ 쪽(`obReason`)이다 — 종전엔 ⟪시세⟫ 쪽(`quoteReason`)
            이었다(§178 · 2026-10-16)★★ 훅은 `/quote` 와 `/orderbook` 을 ★따로★
            두드린다 ⇒ ⒜ 시세는 왔고 호가만 못 온 회에는 `quoteReason` 이 `null` 이라
            ★사유를 한 글자도 못 적었고★, ⒝ 둘이 다른 사유로 실패한 회에는 이 자리에
            ★시세의 사유★ 가 섰다. 형제 패널(`MultiOrderBook`)과 같은 규약이다. */}
        {orderBook.asks.length === 0 ? (
          <div style={{textAlign:"center",color:"#555",padding:20,fontSize:11}}>{orderbookRowsEmptyNote(obReason)}</div>
        ) : [...orderBook.asks].reverse().slice(0, 10).map((ask, i) => {
          const vol = ask.qty ?? 0;
          const barW = Math.round((vol / maxVol) * 60);
          return (
            <div
              key={i}
              className="relative grid grid-cols-2 px-2 cursor-pointer hover:bg-[#1a1a3a]"
              style={{ height: '18px', alignItems: 'center' }}
              onClick={() => onPriceClick?.(ask.price)}
            >
              {/* 배경 바 (우측) */}
              <div
                className="absolute right-0 top-0 h-full"
                style={{ width: `${barW}%`, backgroundColor: 'rgba(0,80,200,0.12)' }}
              />
              {/* 잔량 (좌측 정렬) */}
              <span
                className="relative z-10 font-mono text-[10px] text-left tabular-nums"
                style={{ color: '#4a9eff' }}
              >
                {formatNumber(vol)}
              </span>
              {/* 가격 (우측 정렬) */}
              <span
                className="relative z-10 font-mono text-[10px] text-right tabular-nums"
                style={{ color: '#4a9eff' }}
              >
                {formatNumber(ask.price)}
              </span>
            </div>
          );
        })}

        {/* 현재가 구분선 */}
        <div
          className="flex items-center justify-between px-2"
          style={{
            height: '22px',
            backgroundColor: '#1a0a0d',
            borderTop: '1px solid #8e0a23',
            borderBottom: '1px solid #8e0a23',
          }}
        >
          {/* ★구분선도 같은 한 벌을 쓴다★ 종전 `orderBook.currentPrice || stock.price`
              는 씨앗값 `0` 을 그대로 「0」 으로 적었다. */}
          <span className="font-bold font-mono text-xs tabular-nums" style={{ color: priceColor }}>
            {quoteView.priceText}
          </span>
          {quoteView.changeText && (
            <span className="text-[10px] font-mono" style={{ color: priceColor }}>
              {quoteView.changeText}
            </span>
          )}
        </div>

        {/* 매수호가 */}
        {orderBook.bids.slice(0, 10).map((bid, i) => {
          const vol = bid.qty ?? 0;
          const barW = Math.round((vol / maxVol) * 60);
          return (
            <div
              key={i}
              className="relative grid grid-cols-2 px-2 cursor-pointer hover:bg-[#1a1a3a]"
              style={{ height: '18px', alignItems: 'center' }}
              onClick={() => onPriceClick?.(bid.price)}
            >
              {/* 배경 바 (좌측) */}
              <div
                className="absolute left-0 top-0 h-full"
                style={{ width: `${barW}%`, backgroundColor: 'rgba(142,10,35,0.12)' }}
              />
              {/* 가격 (좌측 정렬) */}
              <span
                className="relative z-10 font-mono text-[10px] text-left tabular-nums"
                style={{ color: '#c94060' }}
              >
                {formatNumber(bid.price)}
              </span>
              {/* 잔량 (우측 정렬) */}
              <span
                className="relative z-10 font-mono text-[10px] text-right tabular-nums"
                style={{ color: '#c94060' }}
              >
                {formatNumber(vol)}
              </span>
            </div>
          );
        })}
      </div>

      {/* ── 시고저/지표 ── */}
      <div
        className="flex-shrink-0 p-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]"
        style={{ borderTop: '1px solid #2e1f1f' }}
      >
        {[
          { label: '시가', value: formatNumber(stock.open) },
          { label: '고가', value: formatNumber(stock.high) },
          { label: '저가', value: formatNumber(stock.low) },
          { label: '기준', value: formatNumber(stock.base) },
        ].map(({ label, value }) => (
          <div key={label} className="flex justify-between">
            <span style={{ color: '#858b92' }}>{label}</span>
            <span className="font-mono tabular-nums" style={{ color: '#e0e0e0' }}>{value}</span>
          </div>
        ))}
        {[
          { label: 'PER',  value: `${stock.per}x` },
          { label: 'PBR',  value: `${stock.pbr}x` },
        ].map(({ label, value }) => (
          <div key={label} className="flex justify-between">
            <span style={{ color: '#858b92' }}>{label}</span>
            <span className="font-mono tabular-nums" style={{ color: '#e0e0e0' }}>{value}</span>
          </div>
        ))}
        <div className="flex justify-between col-span-2">
          <span style={{ color: '#858b92' }}>거래량</span>
          <span className="font-mono tabular-nums" style={{ color: '#e0e0e0' }}>{formatNumber(stock.volume)}</span>
        </div>
      </div>
    </div>
  );
}
