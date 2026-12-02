import { useState, useEffect, useRef, useCallback, useMemo } from "react";

function fmt(n: number) { return n.toLocaleString("ko-KR"); }
function pctChange(cur: number, prev: number): string {
  if (!prev) return "0.00";
  return ((cur - prev) / prev * 100).toFixed(2);
}

// ── Types ────────────────────────────────────────────────────────────
interface OrderLevel { price: number; volume: number; cumVolume: number; }
interface Snapshot {
  time: string;
  asks: OrderLevel[];
  bids: OrderLevel[];
  price: number;
  volume: number;
  totalAskVol: number;
  totalBidVol: number;
  vwap: number;
}
interface Candle { time: string; open: number; high: number; low: number; close: number; volume: number; }
interface TradeRecord { time: string; price: number; volume: number; side: "buy" | "sell"; aggressor: boolean; }
interface VolumeProfile { price: number; buyVol: number; sellVol: number; }
interface Bookmark { idx: number; time: string; price: number; label: string; }
// v5 types
interface DeltaBar { idx: number; time: string; buyVol: number; sellVol: number; delta: number; cumDelta: number; }
interface HeatmapCell { price: number; timeIdx: number; intensity: number; }
interface FlowAlert { time: string; type: "large" | "sweep" | "imbalance"; message: string; side: "buy" | "sell" | "neutral"; }
// v6 types
interface BidAskRatioPoint { idx: number; ratio: number; }
interface TradeIntensityBar { idx: number; time: string; intensity: number; buyIntensity: number; sellIntensity: number; }

// ── Simulation Data Generator ────────────────────────────────────────
function generateCandles(basePrice: number, count = 78): Candle[] {
  let price = basePrice;
  return Array.from({ length: count }, (_, i) => {
    const h = 9 * 60 + i * 5;
    const hh = Math.floor(h / 60).toString().padStart(2, "0");
    const mm = (h % 60).toString().padStart(2, "0");
    const open = price;
    const delta = (Math.random() - 0.48) * basePrice * 0.003;
    price = Math.max(basePrice * 0.8, Math.min(basePrice * 1.2, price + delta));
    const close = price;
    const high = Math.max(open, close) + Math.random() * basePrice * 0.002;
    const low = Math.min(open, close) - Math.random() * basePrice * 0.002;
    const volume = Math.floor(Math.random() * 50000) + 5000;
    return { time: `${hh}:${mm}`, open, high, low, close: Math.round(close), volume };
  });
}

function generateSnapshot(basePrice: number, candleIdx: number): Snapshot {
  const price = basePrice + Math.floor((Math.random() - 0.5) * basePrice * 0.02);
  let cumAsk = 0;
  const asks = Array.from({ length: 10 }, (_, i) => {
    const vol = Math.floor(Math.random() * 20000) + 500;
    cumAsk += vol;
    return { price: price + (i + 1) * Math.ceil(basePrice * 0.001), volume: vol, cumVolume: cumAsk };
  });
  let cumBid = 0;
  const bids = Array.from({ length: 10 }, (_, i) => {
    const vol = Math.floor(Math.random() * 20000) + 500;
    cumBid += vol;
    return { price: price - (i + 1) * Math.ceil(basePrice * 0.001), volume: vol, cumVolume: cumBid };
  });
  const totalAsk = asks.reduce((s, a) => s + a.volume, 0);
  const totalBid = bids.reduce((s, b) => s + b.volume, 0);
  const hh = Math.floor((9 * 60 + candleIdx * 5) / 60).toString().padStart(2, "0");
  const mm = ((9 * 60 + candleIdx * 5) % 60).toString().padStart(2, "0");
  return { time: `${hh}:${mm}`, asks, bids, price, volume: Math.floor(Math.random() * 100000) + 10000, totalAskVol: totalAsk, totalBidVol: totalBid, vwap: price + Math.floor((Math.random() - 0.5) * 200) };
}

function generateTrades(basePrice: number): TradeRecord[] {
  return Array.from({ length: 30 }, (_, i) => {
    const side = Math.random() > 0.5 ? "buy" : "sell" as const;
    return {
      time: `${String(9 + Math.floor(i / 5)).padStart(2, "0")}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}`,
      price: basePrice + Math.floor((Math.random() - 0.5) * basePrice * 0.01),
      volume: Math.floor(Math.random() * 5000) + 100,
      side,
      aggressor: Math.random() > 0.6,
    };
  });
}

function generateVolumeProfile(candles: Candle[], maxIdx: number): VolumeProfile[] {
  const slice = candles.slice(0, maxIdx + 1);
  if (!slice.length) return [];
  const min = Math.min(...slice.map(c => c.low));
  const max = Math.max(...slice.map(c => c.high));
  const step = (max - min) / 20 || 1;
  return Array.from({ length: 20 }, (_, i) => {
    const p = min + step * i;
    const bv = Math.floor(Math.random() * 30000) + 1000;
    const sv = Math.floor(Math.random() * 30000) + 1000;
    return { price: Math.round(p), buyVol: bv, sellVol: sv };
  });
}

// v5: Delta bar generator
function generateDeltaBars(candles: Candle[], maxIdx: number): DeltaBar[] {
  let cumDelta = 0;
  return candles.slice(0, maxIdx + 1).map((c, i) => {
    const buyVol = Math.floor(c.volume * (0.35 + Math.random() * 0.3));
    const sellVol = c.volume - buyVol;
    const delta = buyVol - sellVol;
    cumDelta += delta;
    return { idx: i, time: c.time, buyVol, sellVol, delta, cumDelta };
  });
}

// v5: Heatmap data generator (volume concentration per price/time)
function generateHeatmap(candles: Candle[], maxIdx: number): HeatmapCell[] {
  const slice = candles.slice(0, maxIdx + 1);
  if (!slice.length) return [];
  const cells: HeatmapCell[] = [];
  const minP = Math.min(...slice.map(c => c.low));
  const maxP = Math.max(...slice.map(c => c.high));
  const step = (maxP - minP) / 15 || 1;
  slice.forEach((c, i) => {
    for (let p = 0; p < 15; p++) {
      const price = minP + step * p;
      if (price >= c.low && price <= c.high) {
        const dist = Math.abs(price - c.close) / (c.high - c.low || 1);
        cells.push({ price, timeIdx: i, intensity: (1 - dist) * c.volume / 50000 });
      }
    }
  });
  return cells;
}

// v6: Bid/Ask ratio trend
function generateBidAskRatioTrend(candles: Candle[], maxIdx: number): BidAskRatioPoint[] {
  return candles.slice(0, maxIdx + 1).map((_, i) => {
    // Simulate bid/ask ratio oscillating around 50% with noise
    const base = 50 + Math.sin(i * 0.15) * 15;
    const noise = (Math.random() - 0.5) * 10;
    return { idx: i, ratio: Math.max(10, Math.min(90, base + noise)) };
  });
}

// v6: Trade intensity per candle
function generateTradeIntensity(candles: Candle[], maxIdx: number): TradeIntensityBar[] {
  return candles.slice(0, maxIdx + 1).map((c, i) => {
    const buyI = Math.floor(c.volume * (0.3 + Math.random() * 0.4));
    const sellI = c.volume - buyI;
    return { idx: i, time: c.time, intensity: c.volume, buyIntensity: buyI, sellIntensity: sellI };
  });
}

// v6: Bid/Ask Ratio Line component
function BidAskRatioLine({ points, width, height }: { points: BidAskRatioPoint[]; width: number; height: number }) {
  if (points.length < 2) return null;
  const pts = points.map((p, i) => {
    const x = (i / points.length) * width;
    const y = height - (p.ratio / 100) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const lastPt = points[points.length - 1];
  const color = lastPt.ratio > 55 ? "#FF231F" : lastPt.ratio < 45 ? "#007AFF" : "#888";
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#ddd" strokeWidth="0.3" strokeDasharray="2,2" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="0.8" opacity="0.8" />
      <text x={2} y={8} fontSize={5} fill="#666" fontFamily="monospace">B/A Ratio {lastPt.ratio.toFixed(0)}%</text>
    </svg>
  );
}

// v6: Trade Intensity Bars component
function TradeIntensityBars({ bars, width, height }: { bars: TradeIntensityBar[]; width: number; height: number }) {
  if (!bars.length) return null;
  const maxI = Math.max(...bars.map(b => b.intensity), 1);
  const barW = Math.max(1, width / bars.length - 0.5);
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {bars.map((b, i) => {
        const x = (i / bars.length) * width;
        const totalH = (b.intensity / maxI) * (height - 4);
        const buyH = (b.buyIntensity / b.intensity) * totalH;
        const sellH = totalH - buyH;
        return (
          <g key={i}>
            <rect x={x} y={height - totalH} width={barW} height={buyH} fill="rgba(255,35,31,0.45)" />
            <rect x={x} y={height - sellH} width={barW} height={sellH} fill="rgba(0,122,255,0.45)" />
          </g>
        );
      })}
      <text x={2} y={8} fontSize={5} fill="#666" fontFamily="monospace">체결강도</text>
    </svg>
  );
}

// v5: Flow alert generator
function generateFlowAlerts(trades: TradeRecord[], threshold: number): FlowAlert[] {
  const alerts: FlowAlert[] = [];
  trades.forEach(t => {
    if (t.volume >= threshold * 5) {
      alerts.push({ time: t.time, type: "sweep", message: `🌊 스윕 ${fmt(t.volume)}주 (${t.side === "buy" ? "매수" : "매도"})`, side: t.side });
    } else if (t.volume >= threshold * 3) {
      alerts.push({ time: t.time, type: "large", message: `⚡ 대량 ${fmt(t.volume)}주`, side: t.side });
    }
  });
  return alerts.slice(-8);
}

const STOCKS = [
  { code: "005930", name: "삼성전자", price: 55400 },
  { code: "000660", name: "SK하이닉스", price: 178000 },
  { code: "035720", name: "카카오", price: 53200 },
  { code: "035420", name: "NAVER", price: 204000 },
  { code: "051910", name: "LG화학", price: 395000 },
  { code: "006400", name: "삼성SDI", price: 412000 },
  { code: "068270", name: "셀트리온", price: 175800 },
  { code: "105560", name: "KB금융", price: 62000 },
];

const SPEEDS = [1, 2, 4, 8, 16, 32];

// ── Sub Components ───────────────────────────────────────────────────

// Imbalance bar
function ImbalanceBar({ buyPct }: { buyPct: number }) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="text-[6px] text-[#FF231F]">{buyPct.toFixed(0)}</span>
      <div className="w-12 h-1.5 bg-[#007AFF] rounded-full overflow-hidden relative">
        <div className="absolute left-0 top-0 h-full bg-[#FF231F] rounded-full transition-all duration-300" style={{ width: `${buyPct}%` }} />
      </div>
      <span className="text-[6px] text-[#007AFF]">{(100 - buyPct).toFixed(0)}</span>
    </div>
  );
}

// Flow delta summary
function FlowDelta({ trades }: { trades: TradeRecord[] }) {
  const { buy, sell } = trades.reduce((acc, t) => {
    if (t.side === "buy") acc.buy += t.volume;
    else acc.sell += t.volume;
    return acc;
  }, { buy: 0, sell: 0 });
  const delta = buy - sell;
  return (
    <div className="text-[7px]">
      <span className={delta >= 0 ? "text-[#FF231F]" : "text-[#007AFF]"}>
        Δ {delta >= 0 ? "+" : ""}{fmt(delta)}
      </span>
    </div>
  );
}

// Mini depth chart (in orderbook footer)
function MiniDepthChart({ asks, bids }: { asks: OrderLevel[]; bids: OrderLevel[] }) {
  const width = 175;
  const height = 30;
  const bidsSorted = [...bids].sort((a, b) => b.price - a.price);
  const asksSorted = [...asks].sort((a, b) => a.price - b.price);
  const allPrices = [...bidsSorted.map(b => b.price), ...asksSorted.map(a => a.price)];
  if (!allPrices.length) return null;
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;
  const maxCum = Math.max(bidsSorted.reduce((s, b) => s + b.volume, 0), asksSorted.reduce((s, a) => s + a.volume, 0), 1);
  const toX = (p: number) => ((p - minPrice) / priceRange) * width;
  const toYd = (v: number) => height - (v / maxCum) * (height - 8) - 4;
  let cumB = 0;
  const bidPts: string[] = [];
  bidsSorted.forEach(b => { bidPts.push(`${toX(b.price).toFixed(1)},${toYd(cumB).toFixed(1)}`); cumB += b.volume; bidPts.push(`${toX(b.price).toFixed(1)},${toYd(cumB).toFixed(1)}`); });
  const bidFill = bidPts.length > 0 ? `${toX(bidsSorted[0].price).toFixed(1)},${height} ${bidPts.join(" ")} ${toX(bidsSorted[bidsSorted.length - 1].price).toFixed(1)},${height}` : "";
  let cumA = 0;
  const askPts: string[] = [];
  asksSorted.forEach(a => { askPts.push(`${toX(a.price).toFixed(1)},${toYd(cumA).toFixed(1)}`); cumA += a.volume; askPts.push(`${toX(a.price).toFixed(1)},${toYd(cumA).toFixed(1)}`); });
  const askFill = askPts.length > 0 ? `${toX(asksSorted[0].price).toFixed(1)},${height} ${askPts.join(" ")} ${toX(asksSorted[asksSorted.length - 1].price).toFixed(1)},${height}` : "";
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map(f => (<line key={f} x1={0} y1={height * f} x2={width} y2={height * f} stroke="#e0e0e0" strokeWidth="0.3" />))}
      {bidFill && <polygon points={bidFill} fill="rgba(255,35,31,0.15)" stroke="#FF231F" strokeWidth="0.8" />}
      {askFill && <polygon points={askFill} fill="rgba(0,122,255,0.15)" stroke="#007AFF" strokeWidth="0.8" />}
      <text x={4} y={10} fontSize={6} fill="#FF231F" fontFamily="monospace" fontWeight="bold">BID</text>
      <text x={width - 22} y={10} fontSize={6} fill="#007AFF" fontFamily="monospace" fontWeight="bold">ASK</text>
    </svg>
  );
}

// Full depth chart
function DepthChart({ asks, bids, width, height }: { asks: OrderLevel[]; bids: OrderLevel[]; width: number; height: number }) {
  const bidsSorted = [...bids].sort((a, b) => b.price - a.price);
  const asksSorted = [...asks].sort((a, b) => a.price - b.price);
  const allPrices = [...bidsSorted.map(b => b.price), ...asksSorted.map(a => a.price)];
  if (!allPrices.length) return null;
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;
  const maxCum = Math.max(bidsSorted.reduce((s, b) => s + b.volume, 0), asksSorted.reduce((s, a) => s + a.volume, 0), 1);
  const toX = (p: number) => ((p - minPrice) / priceRange) * width;
  const toYd = (v: number) => height - (v / maxCum) * (height - 8) - 4;
  let cumB = 0;
  const bidPts: string[] = [];
  bidsSorted.forEach(b => { bidPts.push(`${toX(b.price).toFixed(1)},${toYd(cumB).toFixed(1)}`); cumB += b.volume; bidPts.push(`${toX(b.price).toFixed(1)},${toYd(cumB).toFixed(1)}`); });
  const bidFill = bidPts.length > 0 ? `${toX(bidsSorted[0].price).toFixed(1)},${height} ${bidPts.join(" ")} ${toX(bidsSorted[bidsSorted.length - 1].price).toFixed(1)},${height}` : "";
  let cumA = 0;
  const askPts: string[] = [];
  asksSorted.forEach(a => { askPts.push(`${toX(a.price).toFixed(1)},${toYd(cumA).toFixed(1)}`); cumA += a.volume; askPts.push(`${toX(a.price).toFixed(1)},${toYd(cumA).toFixed(1)}`); });
  const askFill = askPts.length > 0 ? `${toX(asksSorted[0].price).toFixed(1)},${height} ${askPts.join(" ")} ${toX(asksSorted[asksSorted.length - 1].price).toFixed(1)},${height}` : "";
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map(f => (<line key={f} x1={0} y1={height * f} x2={width} y2={height * f} stroke="#e0e0e0" strokeWidth="0.3" />))}
      {bidFill && <polygon points={bidFill} fill="rgba(255,35,31,0.15)" stroke="#FF231F" strokeWidth="0.8" />}
      {askFill && <polygon points={askFill} fill="rgba(0,122,255,0.15)" stroke="#007AFF" strokeWidth="0.8" />}
      <text x={4} y={10} fontSize={6} fill="#FF231F" fontFamily="monospace" fontWeight="bold">BID</text>
      <text x={width - 22} y={10} fontSize={6} fill="#007AFF" fontFamily="monospace" fontWeight="bold">ASK</text>
    </svg>
  );
}

// v5: Delta Histogram Component
function DeltaHistogram({ bars, width, height }: { bars: DeltaBar[]; width: number; height: number }) {
  if (!bars.length) return null;
  const maxAbsDelta = Math.max(...bars.map(b => Math.abs(b.delta)), 1);
  const barW = Math.max(1, width / bars.length - 0.5);
  const midY = height / 2;
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <line x1={0} y1={midY} x2={width} y2={midY} stroke="#aaa" strokeWidth="0.3" />
      {bars.map((b, i) => {
        const x = (i / bars.length) * width;
        const barH = (Math.abs(b.delta) / maxAbsDelta) * (height / 2 - 2);
        const y = b.delta >= 0 ? midY - barH : midY;
        const color = b.delta >= 0 ? "rgba(255,35,31,0.6)" : "rgba(0,122,255,0.6)";
        return <rect key={i} x={x} y={y} width={barW} height={barH} fill={color} />;
      })}
      <text x={2} y={8} fontSize={5} fill="#666" fontFamily="monospace">Δ Delta</text>
    </svg>
  );
}

// v5: Cumulative Delta Line
function CumDeltaLine({ bars, width, height }: { bars: DeltaBar[]; width: number; height: number }) {
  if (bars.length < 2) return null;
  const maxAbs = Math.max(...bars.map(b => Math.abs(b.cumDelta)), 1);
  const midY = height / 2;
  const pts = bars.map((b, i) => {
    const x = (i / bars.length) * width;
    const y = midY - (b.cumDelta / maxAbs) * (height / 2 - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const lastBar = bars[bars.length - 1];
  const color = lastBar.cumDelta >= 0 ? "#FF231F" : "#007AFF";
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <line x1={0} y1={midY} x2={width} y2={midY} stroke="#ddd" strokeWidth="0.3" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1" opacity="0.8" />
      <text x={2} y={8} fontSize={5} fill="#666" fontFamily="monospace">ΣΔ {fmt(lastBar.cumDelta)}</text>
    </svg>
  );
}

// v5: Heatmap Overlay
function HeatmapOverlay({ cells, candles, chartW, chartH }: { cells: HeatmapCell[]; candles: Candle[]; chartW: number; chartH: number }) {
  if (!cells.length || !candles.length) return null;
  const minP = Math.min(...candles.map(c => c.low));
  const maxP = Math.max(...candles.map(c => c.high));
  const range = maxP - minP || 1;
  return (
    <g>
      {cells.map((c, i) => {
        const x = (c.timeIdx / candles.length) * chartW;
        const y = chartH - ((c.price - minP) / range) * (chartH - 10) - 5;
        const w = Math.max(2, chartW / candles.length);
        const h = Math.max(2, (chartH - 10) / 15);
        const alpha = Math.min(0.6, c.intensity);
        return <rect key={i} x={x} y={y - h / 2} width={w} height={h} fill={`rgba(142, 10, 35, ${alpha})`} rx={1} />;
      })}
    </g>
  );
}

// v5: Flow Alert Panel
function FlowAlertPanel({ alerts }: { alerts: FlowAlert[] }) {
  if (!alerts.length) return null;
  return (
    <div className="flex flex-col gap-px overflow-y-auto" style={{ maxHeight: "100%" }}>
      {alerts.map((a, i) => (
        <div key={i} className="flex items-center gap-1 px-1 py-px border-b border-[#f0f0f0]"
          style={{ background: a.type === "sweep" ? "rgba(142,10,35,0.08)" : "transparent", minHeight: 14 }}>
          <span className="text-[6px] text-[#999] font-mono">{a.time.slice(0, 5)}</span>
          <span className={`text-[7px] font-bold ${a.side === "buy" ? "text-[#FF231F]" : a.side === "sell" ? "text-[#007AFF]" : "text-[#666]"}`}>
            {a.message}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────
export default function OrderBookPlayer() {
  const [selectedCode, setSelectedCode] = useState("005930");
  const [selectedDate, setSelectedDate] = useState("2026-03-25");
  const [isLoaded, setIsLoaded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showGuide, setShowGuide] = useState(true);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [showVolume, setShowVolume] = useState(true);
  const [showVwap, setShowVwap] = useState(true);
  const [showVolumeProfile, setShowVolumeProfile] = useState(false);
  const [viewMode, setViewMode] = useState<"standard" | "cumulative">("standard");
  const [tradeFilter, setTradeFilter] = useState<"all" | "buy" | "sell">("all");
  // v4 states
  const [showDepthChart, setShowDepthChart] = useState(false);
  const [showTickChart, setShowTickChart] = useState(false);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [prevSnapshot, setPrevSnapshot] = useState<Snapshot | null>(null);
  const [blinkLevels, setBlinkLevels] = useState<Set<number>>(new Set());
  // v5 states
  const [showDelta, setShowDelta] = useState(false);
  const [showCumDelta, setShowCumDelta] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [rightPanel, setRightPanel] = useState<"trades" | "alerts">("trades");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [replayHistory, setReplayHistory] = useState<{ idx: number; snap: Snapshot }[]>([]);
  // v6 states
  const [showBidAskRatio, setShowBidAskRatio] = useState(false);
  const [showIntensity, setShowIntensity] = useState(false);
  const [showVpocLine, setShowVpocLine] = useState(false);
  const [replayIdx, setReplayIdx] = useState<number | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const blinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stock = STOCKS.find(s => s.code === selectedCode) || STOCKS[0];
  const prevPrice = currentIdx > 0 && candles.length > 0 ? candles[currentIdx - 1]?.close : stock.price;

  // Volume profile data
  const volumeProfile = useMemo(() => {
    if (!showVolumeProfile || !candles.length) return [];
    return generateVolumeProfile(candles, currentIdx);
  }, [candles, currentIdx, showVolumeProfile]);

  // v4: POC
  const pocPrice = useMemo(() => {
    if (!volumeProfile.length) return null;
    let maxVol = 0;
    let poc = volumeProfile[0].price;
    volumeProfile.forEach(vp => {
      const total = vp.buyVol + vp.sellVol;
      if (total > maxVol) { maxVol = total; poc = vp.price; }
    });
    return poc;
  }, [volumeProfile]);

  // Filtered trades
  const filteredTrades = useMemo(() => {
    if (tradeFilter === "all") return trades;
    return trades.filter(t => t.side === tradeFilter);
  }, [trades, tradeFilter]);

  // v4: Average trade volume & large trade threshold
  const avgTradeVol = useMemo(() => {
    if (!trades.length) return 0;
    return trades.reduce((s, t) => s + t.volume, 0) / trades.length;
  }, [trades]);
  const largeTradeThreshold = avgTradeVol * 3;

  // VWAP line data
  const vwapLine = useMemo(() => {
    if (!candles.length) return [];
    let cumPV = 0, cumV = 0;
    return candles.slice(0, currentIdx + 1).map(c => {
      cumPV += c.close * c.volume;
      cumV += c.volume;
      return cumV > 0 ? cumPV / cumV : c.close;
    });
  }, [candles, currentIdx]);

  // v4: Tick chart data
  const tickData = useMemo(() => {
    if (!candles.length) return [];
    return candles.slice(0, currentIdx + 1).map(c => c.close);
  }, [candles, currentIdx]);

  // v4: Spread
  const spread = useMemo(() => {
    if (!snapshot || !snapshot.asks.length || !snapshot.bids.length) return null;
    const bestAsk = Math.min(...snapshot.asks.map(a => a.price));
    const bestBid = Math.max(...snapshot.bids.map(b => b.price));
    return { value: bestAsk - bestBid, bestAsk, bestBid };
  }, [snapshot]);

  // v5: Delta bars
  const deltaBars = useMemo(() => {
    if (!candles.length || (!showDelta && !showCumDelta)) return [];
    return generateDeltaBars(candles, currentIdx);
  }, [candles, currentIdx, showDelta, showCumDelta]);

  // v5: Heatmap cells
  const heatmapCells = useMemo(() => {
    if (!showHeatmap || !candles.length) return [];
    return generateHeatmap(candles, currentIdx);
  }, [candles, currentIdx, showHeatmap]);

  // v5: Flow alerts
  const flowAlerts = useMemo(() => {
    if (!trades.length) return [];
    return generateFlowAlerts(trades, avgTradeVol);
  }, [trades, avgTradeVol]);

  // v6: Bid/Ask ratio trend
  const bidAskRatioTrend = useMemo(() => {
    if (!showBidAskRatio || !candles.length) return [];
    return generateBidAskRatioTrend(candles, currentIdx);
  }, [candles, currentIdx, showBidAskRatio]);

  // v6: Trade intensity
  const tradeIntensity = useMemo(() => {
    if (!showIntensity || !candles.length) return [];
    return generateTradeIntensity(candles, currentIdx);
  }, [candles, currentIdx, showIntensity]);

  // v5: Order imbalance ratio (top 3 levels)
  const imbalanceRatio = useMemo(() => {
    if (!snapshot) return null;
    const topAsk = snapshot.asks.slice(0, 3).reduce((s, a) => s + a.volume, 0);
    const topBid = snapshot.bids.slice(0, 3).reduce((s, b) => s + b.volume, 0);
    const total = topAsk + topBid;
    if (!total) return null;
    return { ratio: (topBid - topAsk) / total, bidPct: topBid / total * 100, askPct: topAsk / total * 100 };
  }, [snapshot]);

  // v4: Order book change detection
  useEffect(() => {
    if (!snapshot || !prevSnapshot) return;
    const changed = new Set<number>();
    const buildMap = (levels: OrderLevel[]) => {
      const m = new Map<number, number>();
      levels.forEach(l => m.set(l.price, l.volume));
      return m;
    };
    const prevAsks = buildMap(prevSnapshot.asks);
    const prevBids = buildMap(prevSnapshot.bids);
    snapshot.asks.forEach(a => {
      const prev = prevAsks.get(a.price);
      if (prev && prev > 0) {
        const changePct = Math.abs(a.volume - prev) / prev;
        if (changePct >= 0.3) changed.add(a.price);
      }
    });
    snapshot.bids.forEach(b => {
      const prev = prevBids.get(b.price);
      if (prev && prev > 0) {
        const changePct = Math.abs(b.volume - prev) / prev;
        if (changePct >= 0.3) changed.add(b.price);
      }
    });
    if (changed.size > 0) {
      setBlinkLevels(changed);
      if (blinkTimerRef.current) clearTimeout(blinkTimerRef.current);
      blinkTimerRef.current = setTimeout(() => setBlinkLevels(new Set()), 800);
    }
  }, [snapshot, prevSnapshot]);

  // Load data
  const handleLoad = useCallback(() => {
    const c = generateCandles(stock.price);
    setCandles(c);
    setCurrentIdx(0);
    const snap = generateSnapshot(stock.price, 0);
    setSnapshot(snap);
    setPrevSnapshot(null);
    setTrades(generateTrades(stock.price));
    setIsLoaded(true);
    setIsPlaying(false);
    setBookmarks([]);
    setBlinkLevels(new Set());
    setReplayHistory([]);
  }, [stock.price]);

  // Update snapshot with prev tracking
  const updateSnapshot = useCallback((newSnap: Snapshot) => {
    setPrevSnapshot(prev => snapshot);
    setSnapshot(newSnap);
  }, [snapshot]);

  // v5: Save to replay history
  const saveReplayPoint = useCallback((idx: number, snap: Snapshot) => {
    setReplayHistory(prev => {
      const next = [...prev, { idx, snap }];
      return next.length > 200 ? next.slice(-200) : next;
    });
  }, []);

  // v4: Add bookmark
  const addBookmark = useCallback(() => {
    if (!isLoaded || !candles.length) return;
    const c = candles[currentIdx];
    if (!c) return;
    const exists = bookmarks.some(b => b.idx === currentIdx);
    if (exists) return;
    setBookmarks(prev => [...prev, {
      idx: currentIdx,
      time: c.time,
      price: c.close,
      label: `#${prev.length + 1} ${c.time}`,
    }].sort((a, b) => a.idx - b.idx));
  }, [isLoaded, candles, currentIdx, bookmarks]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isLoaded) return;
      switch (e.key) {
        case " ": e.preventDefault(); setIsPlaying(v => !v); break;
        case "ArrowRight":
          e.preventDefault();
          setCurrentIdx(prev => {
            const next = Math.min(candles.length - 1, prev + (e.shiftKey ? 10 : 1));
            const newSnap = generateSnapshot(stock.price, next);
            updateSnapshot(newSnap);
            saveReplayPoint(next, newSnap);
            setTrades(generateTrades(stock.price + (Math.random() - 0.5) * 1000));
            return next;
          });
          break;
        case "ArrowLeft":
          e.preventDefault();
          setCurrentIdx(prev => {
            const next = Math.max(0, prev - (e.shiftKey ? 10 : 1));
            const newSnap = generateSnapshot(stock.price, next);
            updateSnapshot(newSnap);
            return next;
          });
          break;
        case "Home": e.preventDefault(); setCurrentIdx(0); updateSnapshot(generateSnapshot(stock.price, 0)); break;
        case "End": e.preventDefault(); setCurrentIdx(candles.length - 1); updateSnapshot(generateSnapshot(stock.price, candles.length - 1)); break;
        case "1": case "2": case "3": case "4": case "5": case "6":
          e.preventDefault(); setSpeed(SPEEDS[parseInt(e.key) - 1] || 4); break;
        case "v": case "V": e.preventDefault(); setShowVolume(v => !v); break;
        case "w": case "W": e.preventDefault(); setShowVwap(v => !v); break;
        case "p": case "P": e.preventDefault(); setShowVolumeProfile(v => !v); break;
        case "c": case "C": e.preventDefault(); setViewMode(v => v === "standard" ? "cumulative" : "standard"); break;
        case "t": case "T": e.preventDefault(); setShowTickChart(v => !v); break;
        case "b": case "B": e.preventDefault(); addBookmark(); break;
        case "d": case "D": e.preventDefault(); setShowDepthChart(v => !v); break;
        // v5 shortcuts
        case "f": case "F": e.preventDefault(); setShowDelta(v => !v); break;
        case "g": case "G": e.preventDefault(); setShowCumDelta(v => !v); break;
        case "h": case "H": e.preventDefault(); setShowHeatmap(v => !v); break;
        case "a": case "A": e.preventDefault(); setRightPanel(v => v === "trades" ? "alerts" : "trades"); break;
        case "?": e.preventDefault(); setShowShortcuts(v => !v); break;
        // v6 shortcuts
        case "r": case "R": e.preventDefault(); setShowBidAskRatio(v => !v); break;
        case "i": case "I": e.preventDefault(); setShowIntensity(v => !v); break;
        case "o": case "O": e.preventDefault(); setShowVpocLine(v => !v); break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isLoaded, candles.length, stock.price, updateSnapshot, addBookmark, saveReplayPoint]);

  // Play/pause
  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!isPlaying || !isLoaded) return;
    intervalRef.current = setInterval(() => {
      setCurrentIdx(prev => {
        const next = prev + 1;
        if (next >= candles.length) { setIsPlaying(false); return prev; }
        const newSnap = generateSnapshot(stock.price, next);
        setPrevSnapshot(_ => snapshot);
        setSnapshot(newSnap);
        saveReplayPoint(next, newSnap);
        if (next % 2 === 0) setTrades(generateTrades(stock.price + (Math.random() - 0.5) * 1000));
        return next;
      });
    }, Math.max(50, 500 / speed));
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isPlaying, speed, isLoaded, candles.length, stock.price, snapshot, saveReplayPoint]);

  // Chart dimensions
  const chartW = 500, chartH = 80, volH = 25;
  const deltaH = showDelta ? 30 : 0;
  const cumDeltaH = showCumDelta ? 25 : 0;
  const depthChartH = showDepthChart ? 50 : 0;
  const bidAskRatioH = showBidAskRatio ? 25 : 0;
  const intensityH = showIntensity ? 25 : 0;
  const minP = candles.length ? Math.min(...candles.map(c => c.low)) : 0;
  const maxP = candles.length ? Math.max(...candles.map(c => c.high)) : 1;
  const range = maxP - minP || 1;
  const toY = (p: number) => chartH - ((p - minP) / range) * (chartH - 10) - 5;
  const maxVol = snapshot ? Math.max(...snapshot.asks.map(a => a.volume), ...snapshot.bids.map(b => b.volume)) : 1;
  const maxCumVol = snapshot ? Math.max(...snapshot.asks.map(a => a.cumVolume), ...snapshot.bids.map(b => b.cumVolume)) : 1;
  const maxCandleVol = candles.length ? Math.max(...candles.map(c => c.volume)) : 1;
  const buyPressure = snapshot ? snapshot.totalBidVol / (snapshot.totalAskVol + snapshot.totalBidVol) * 100 : 50;
  const maxVP = volumeProfile.length ? Math.max(...volumeProfile.map(v => v.buyVol + v.sellVol)) : 1;
  const priceColor = isLoaded && snapshot && snapshot.price >= prevPrice ? "#FF231F" : "#007AFF";

  const blinkStyle: React.CSSProperties = {
    animation: "obBlink 0.4s ease-in-out 2",
  };

  return (
    <div ref={containerRef} className="h-full flex flex-col bg-[#f0f0f0] text-[#1a1a1a] relative" style={{ fontFamily: "monospace", minHeight: 0 }} tabIndex={0}>
      {/* Blink keyframes */}
      <style>{`
        @keyframes obBlink {
          0%, 100% { background-color: transparent; }
          50% { background-color: rgba(142, 10, 35, 0.18); }
        }
        @keyframes v5pulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
      `}</style>

      {/* Usage Guide Overlay */}
      {showGuide && (
        <div className="absolute inset-0 flex items-center justify-center z-50 bg-black/40">
          <div className="bg-white rounded-lg shadow-xl p-5 max-w-md w-full mx-4 border border-gray-200">
            <div className="text-[13px] font-bold text-[#1a1a1a] mb-3">🎯 호가플레이어 v6 이용안내</div>
            <ol className="space-y-1.5 text-[11px] text-[#333] list-decimal list-inside">
              <li>종목명과 거래일을 먼저 선택 후 <b>불러오기</b>를 누르세요.</li>
              <li>차트 클릭으로 원하는 시간대 이동 가능합니다.</li>
              <li>호가창에서 <b>누적잔량</b> 모드로 전환 가능합니다.</li>
              <li>거래량 프로필(P)로 가격대별 매매 분포를 확인하세요.</li>
              <li><b>뎁스차트(D)</b>로 bid/ask 누적잔량 시각화를 확인하세요.</li>
              <li><b>틱차트(T)</b>로 캔들 대신 라인차트를 볼 수 있습니다.</li>
              <li><b>북마크(B)</b>로 현재 시점을 저장, 원클릭 이동 가능합니다.</li>
              <li className="text-[#8e0a23] font-bold">🆕 <b>델타(F)</b>로 매수/매도 체결 차이를 히스토그램으로 확인!</li>
              <li className="text-[#8e0a23] font-bold">🆕 <b>누적델타(G)</b>로 주도세력 방향을 추적!</li>
              <li className="text-[#8e0a23] font-bold">🆕 <b>히트맵(H)</b>으로 거래 집중 가격대를 시각화!</li>
              <li className="text-[#8e0a23] font-bold">🆕 <b>알림(A)</b>으로 대량체결/스윕 실시간 감지!</li>
              <li className="text-[#7c3aed] font-bold">🆕 <b>B/A비율(R)</b>로 매수매도 세력 추이 분석!</li>
              <li className="text-[#059669] font-bold">🆕 <b>체결강도(I)</b>로 시간대별 체결 집중도 확인!</li>
              <li className="text-[#8e0a23] font-bold">🆕 <b>VPOC(O)</b>로 최다거래 가격대 차트라인!</li>
              <li className="text-[#666] font-bold">🆕 <b>리플레이 스크러버</b>로 재생 이력 탐색!</li>
            </ol>
            <div className="mt-3 pt-2 border-t border-gray-200">
              <div className="text-[10px] font-bold text-[#1a1a1a] mb-1.5">⌨️ 키보드 단축키</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[9px] text-[#555]">
                <span><b>Space</b> 재생/정지</span>
                <span><b>←→</b> 1봉 이동</span>
                <span><b>Shift+←→</b> 10봉 이동</span>
                <span><b>Home/End</b> 처음/끝</span>
                <span><b>1~6</b> 속도 선택</span>
                <span><b>V</b> 거래량 토글</span>
                <span><b>W</b> VWAP 토글</span>
                <span><b>P</b> 거래량 프로필</span>
                <span><b>C</b> 누적잔량 토글</span>
                <span><b>T</b> 틱차트 토글</span>
                <span><b>D</b> 뎁스차트 토글</span>
                <span><b>B</b> 북마크 추가</span>
                <span className="text-[#8e0a23]"><b>F</b> 델타 히스토그램</span>
                <span className="text-[#8e0a23]"><b>G</b> 누적 델타</span>
                <span className="text-[#8e0a23]"><b>H</b> 히트맵 오버레이</span>
                <span className="text-[#8e0a23]"><b>A</b> 체결/알림 토글</span>
                <span className="text-[#7c3aed]"><b>R</b> B/A 비율</span>
                <span className="text-[#059669]"><b>I</b> 체결강도</span>
                <span className="text-[#8e0a23]"><b>O</b> VPOC 라인</span>
                <span className="text-[#8e0a23]"><b>?</b> 단축키 도움말</span>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-[10px] text-[#666] cursor-pointer">
                <input type="checkbox" className="w-3 h-3" />
                이 창 다시 열지 않음
              </label>
              <button onClick={() => setShowGuide(false)} className="text-[11px] text-[#8e0a23] hover:underline font-bold">닫기</button>
            </div>
          </div>
        </div>
      )}

      {/* v5: Keyboard shortcuts floating tooltip */}
      {showShortcuts && !showGuide && (
        <div className="absolute top-10 right-2 z-40 bg-white/95 border border-[#ccc] rounded-lg shadow-lg p-3 w-48">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[9px] font-bold">⌨️ 단축키</span>
            <button onClick={() => setShowShortcuts(false)} className="text-[8px] text-[#999]">✕</button>
          </div>
          <div className="grid gap-0.5 text-[7px] text-[#555]">
            {[
              ["Space", "재생/정지"], ["←→", "1봉 이동"], ["Shift+←→", "10봉"],
              ["V", "거래량"], ["W", "VWAP"], ["P", "프로필"], ["C", "누적잔량"],
              ["T", "틱차트"], ["D", "뎁스"], ["B", "북마크"],
              ["F", "델타"], ["G", "누적델타"], ["H", "히트맵"], ["A", "알림"],
              ["R", "B/A비율"], ["I", "체결강도"], ["O", "VPOC"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between"><span className="font-bold">{k}</span><span>{v}</span></div>
            ))}
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className="flex items-center gap-2 px-2 py-1.5 bg-[#e8e8e8] border-b border-[#ccc] flex-wrap">
        <select
          value={selectedCode}
          onChange={e => { setSelectedCode(e.target.value); setIsLoaded(false); }}
          className="bg-white border border-[#ccc] rounded px-1.5 py-0.5 text-[10px] outline-none"
        >
          {STOCKS.map(s => (
            <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
          ))}
        </select>
        <div className="text-[11px] font-bold" style={{ color: priceColor }}>
          {isLoaded && snapshot ? fmt(snapshot.price) : "0"}
          {isLoaded && snapshot && (
            <span className="ml-1 text-[8px]">
              ({snapshot.price >= prevPrice ? "▲" : "▼"}{pctChange(snapshot.price, prevPrice)}%)
            </span>
          )}
        </div>
        {isLoaded && snapshot && (
          <>
            <div className="text-[8px] text-[#666]">
              거래량 <b>{fmt(snapshot.volume)}</b>
            </div>
            {showVwap && (
              <div className="text-[8px] text-[#b07000]">
                VWAP <b>{fmt(snapshot.vwap)}</b>
              </div>
            )}
            <ImbalanceBar buyPct={buyPressure} />
            <FlowDelta trades={trades} />
            {spread && (
              <div className="text-[8px] text-[#8e0a23]">
                스프레드 <b>{fmt(spread.value)}</b>
              </div>
            )}
            {/* v5: Order imbalance indicator */}
            {imbalanceRatio && (
              <div className="text-[7px] px-1 py-px rounded" style={{
                background: imbalanceRatio.ratio > 0.2 ? "rgba(255,35,31,0.1)" : imbalanceRatio.ratio < -0.2 ? "rgba(0,122,255,0.1)" : "rgba(128,128,128,0.1)",
                color: imbalanceRatio.ratio > 0.2 ? "#FF231F" : imbalanceRatio.ratio < -0.2 ? "#007AFF" : "#666",
              }}>
                OIR {(imbalanceRatio.ratio * 100).toFixed(0)}%
                {imbalanceRatio.ratio > 0.3 && " 🔥"}
                {imbalanceRatio.ratio < -0.3 && " 🧊"}
              </div>
            )}
          </>
        )}
        <div className="flex-1" />
        <input
          type="date"
          value={selectedDate}
          onChange={e => { setSelectedDate(e.target.value); setIsLoaded(false); }}
          className="bg-white border border-[#ccc] rounded px-1.5 py-0.5 text-[10px] outline-none"
        />
        <button
          onClick={handleLoad}
          className="bg-[#8e0a23] text-white px-2.5 py-0.5 rounded text-[10px] font-bold hover:opacity-90 transition-opacity"
        >
          불러오기
        </button>
      </div>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Orderbook */}
        <div className="flex flex-col border-r border-[#ccc] bg-white" style={{ width: "175px", minWidth: "155px" }}>
          <div className="flex items-center justify-between bg-[#e8e8e8] border-b border-[#ccc] px-1 py-0.5">
            <span className="text-[8px] text-[#666]">
              {viewMode === "standard" ? "잔량" : "누적잔량"}
            </span>
            <div className="flex gap-0.5">
              <button onClick={() => setViewMode("standard")} className={`px-1 text-[7px] rounded ${viewMode === "standard" ? "bg-[#8e0a23] text-white" : "text-[#999]"}`}>기본</button>
              <button onClick={() => setViewMode("cumulative")} className={`px-1 text-[7px] rounded ${viewMode === "cumulative" ? "bg-[#8e0a23] text-white" : "text-[#999]"}`}>누적</button>
            </div>
            <span className="text-[8px] text-[#007AFF]">가격</span>
          </div>
          {/* Ask total */}
          <div className="flex justify-between px-1 py-0.5 bg-[#f0f8ff] border-b border-[#ccc]">
            <span className="text-[7px] text-[#007AFF] font-bold">총 매도</span>
            <span className="text-[7px] text-[#007AFF] font-mono font-bold">{snapshot ? fmt(snapshot.totalAskVol) : "-"}</span>
          </div>
          {/* Ask */}
          <div className="flex flex-col-reverse overflow-hidden" style={{ flex: "1 1 0" }}>
            {(snapshot?.asks || Array.from({ length: 10 }, () => ({ price: 0, volume: 0, cumVolume: 0 }))).slice(0, 10).map((a, i) => {
              const displayVol = viewMode === "cumulative" ? a.cumVolume : a.volume;
              const barMax = viewMode === "cumulative" ? maxCumVol : maxVol;
              const isBlink = blinkLevels.has(a.price);
              return (
                <div key={i} className="flex items-center relative border-b border-[#f0f0f0]"
                  style={{ minHeight: "14px", ...(isBlink ? blinkStyle : {}) }}>
                  <div className="absolute right-0 h-full bg-[#007AFF]"
                    style={{ width: `${displayVol ? (displayVol / barMax) * 100 : 0}%`, opacity: viewMode === "cumulative" ? 0.08 : 0.12, transition: "width 0.2s" }} />
                  <span className="flex-1 text-[8px] font-mono text-[#007AFF] z-10 px-1">
                    {displayVol ? fmt(displayVol) : "-"}
                  </span>
                  <span className="text-[8px] font-mono text-[#007AFF] z-10 px-1">
                    {a.price ? fmt(a.price) : "-"}
                  </span>
                  {isBlink && <span className="absolute right-0.5 top-0.5 text-[5px] text-[#8e0a23]">●</span>}
                </div>
              );
            })}
          </div>

          {/* Current price + Spread */}
          <div className="flex flex-col border-y border-[#ccc] relative overflow-hidden"
            style={{ background: snapshot && snapshot.price >= prevPrice ? "#fff0f0" : "#f0f4ff" }}>
            <div className="absolute inset-0" style={{
              background: `linear-gradient(90deg, transparent 0%, ${snapshot && snapshot.price >= prevPrice ? "rgba(255,35,31,0.06)" : "rgba(0,122,255,0.06)"} 50%, transparent 100%)`,
            }} />
            {spread && (
              <div className="flex items-center justify-center py-px z-10" style={{ background: "rgba(142,10,35,0.06)" }}>
                <span className="text-[6px] font-mono text-[#8e0a23] font-bold">
                  SPREAD {fmt(spread.value)} ({spread.bestBid ? (spread.value / spread.bestBid * 100).toFixed(3) : "0"}%)
                </span>
              </div>
            )}
            <div className="flex items-center justify-center py-0.5">
              <span className="text-[11px] font-bold font-mono z-10" style={{ color: priceColor }}>
                {isLoaded && snapshot ? fmt(snapshot.price) : "---"}
              </span>
              {isLoaded && snapshot && (
                <span className="text-[7px] ml-1 z-10" style={{ color: priceColor }}>
                  {snapshot.price >= prevPrice ? "▲" : "▼"}
                </span>
              )}
            </div>
          </div>

          {/* Bid */}
          <div className="flex flex-col overflow-hidden" style={{ flex: "1 1 0" }}>
            {(snapshot?.bids || Array.from({ length: 10 }, () => ({ price: 0, volume: 0, cumVolume: 0 }))).slice(0, 10).map((b, i) => {
              const displayVol = viewMode === "cumulative" ? b.cumVolume : b.volume;
              const barMax = viewMode === "cumulative" ? maxCumVol : maxVol;
              const isBlink = blinkLevels.has(b.price);
              return (
                <div key={i} className="flex items-center relative border-b border-[#f0f0f0]"
                  style={{ minHeight: "14px", ...(isBlink ? blinkStyle : {}) }}>
                  <div className="absolute left-0 h-full bg-[#FF231F]"
                    style={{ width: `${displayVol ? (displayVol / barMax) * 100 : 0}%`, opacity: viewMode === "cumulative" ? 0.08 : 0.12, transition: "width 0.2s" }} />
                  <span className="flex-1 text-[8px] font-mono text-[#FF231F] z-10 px-1">
                    {b.price ? fmt(b.price) : "-"}
                  </span>
                  <span className="text-[8px] font-mono text-[#FF231F] z-10 px-1">
                    {displayVol ? fmt(displayVol) : "-"}
                  </span>
                  {isBlink && <span className="absolute left-0.5 top-0.5 text-[5px] text-[#8e0a23]">●</span>}
                </div>
              );
            })}
          </div>
          {/* Bid total */}
          <div className="flex justify-between px-1 py-0.5 bg-[#fff0f0] border-t border-[#ccc]">
            <span className="text-[7px] text-[#FF231F] font-bold">총 매수</span>
            <span className="text-[7px] text-[#FF231F] font-mono font-bold">{snapshot ? fmt(snapshot.totalBidVol) : "-"}</span>
          </div>
          {/* Mini Depth Chart */}
          {isLoaded && snapshot && (
            <div className="border-t border-[#ccc]" style={{ height: 30 }}>
              <MiniDepthChart asks={snapshot.asks} bids={snapshot.bids} />
            </div>
          )}
        </div>

        {/* Chart area + VP + Trade/Alert Panel */}
        <div className="flex-1 flex min-w-0 overflow-hidden">
          {/* Volume Profile */}
          {showVolumeProfile && isLoaded && volumeProfile.length > 0 && (
            <div className="flex flex-col border-r border-[#ddd] bg-[#fafafa]" style={{ width: "60px", minWidth: "50px" }}>
              <div className="bg-[#e8e8e8] border-b border-[#ccc] px-1 py-0.5 text-[7px] text-[#666] text-center font-bold">
                VP {pocPrice !== null && <span className="text-[#8e0a23]">POC</span>}
              </div>
              <div className="flex-1 overflow-hidden relative">
                {volumeProfile.slice(0, 20).map((vp, i) => {
                  const totalVol = vp.buyVol + vp.sellVol;
                  const w = (totalVol / maxVP) * 100;
                  const buyPctVP = totalVol > 0 ? (vp.buyVol / totalVol) * 100 : 50;
                  const isPOC = pocPrice !== null && vp.price === pocPrice;
                  return (
                    <div key={i} className="flex items-center relative"
                      style={{
                        height: `${100 / Math.min(20, volumeProfile.length)}%`,
                        background: isPOC ? "rgba(142,10,35,0.12)" : "transparent",
                      }}>
                      <div className="flex h-[60%] w-full" style={{ paddingRight: 2 }}>
                        <div style={{ width: `${w * buyPctVP / 100}%`, background: isPOC ? "rgba(142,10,35,0.6)" : "rgba(255,35,31,0.35)", borderRadius: "2px 0 0 2px" }} />
                        <div style={{ width: `${w * (100 - buyPctVP) / 100}%`, background: isPOC ? "rgba(142,10,35,0.45)" : "rgba(0,122,255,0.35)", borderRadius: "0 2px 2px 0" }} />
                      </div>
                      {isPOC && <span className="absolute right-0.5 text-[5px] font-bold text-[#8e0a23]">◆</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chart area */}
          <div className="flex-1 flex flex-col min-w-0 bg-white overflow-hidden">
            <div className="flex-1 overflow-hidden relative">
              <svg
                width="100%"
                height="100%"
                viewBox={`0 0 ${chartW} ${chartH + (showVolume ? volH : 0)}`}
                preserveAspectRatio="none"
                className="cursor-crosshair"
                onClick={(e) => {
                  if (!isLoaded || candles.length === 0) return;
                  const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width;
                  const idx = Math.floor(x * candles.length);
                  const clamped = Math.max(0, Math.min(candles.length - 1, idx));
                  setCurrentIdx(clamped);
                  const newSnap = generateSnapshot(stock.price, clamped);
                  updateSnapshot(newSnap);
                  setTrades(generateTrades(stock.price + (Math.random() - 0.5) * 1000));
                }}
              >
                {/* Grid lines */}
                {[0, 20, 40, 60, 80].map(y => (
                  <line key={y} x1="0" y1={y} x2={chartW} y2={y} stroke="#e8e8e8" strokeWidth="0.5" />
                ))}

                {/* v5: Heatmap overlay (behind candles) */}
                {showHeatmap && heatmapCells.length > 0 && (
                  <HeatmapOverlay cells={heatmapCells} candles={candles} chartW={chartW} chartH={chartH} />
                )}

                {/* Tick chart OR Candles */}
                {showTickChart ? (
                  tickData.length > 1 && (
                    <polyline
                      points={tickData.map((p, i) => `${(i / candles.length) * chartW},${toY(p)}`).join(" ")}
                      fill="none" stroke="#8e0a23" strokeWidth="1.2" opacity="0.9"
                    />
                  )
                ) : (
                  candles.map((c, i) => {
                    const x = (i / candles.length) * chartW;
                    const w = Math.max(1, (chartW / candles.length) - 0.5);
                    const color = c.close >= c.open ? "#FF231F" : "#007AFF";
                    const isActive = i <= currentIdx;
                    return (
                      <g key={i} opacity={isActive ? 1 : 0.25}>
                        <line x1={x + w / 2} y1={toY(c.high)} x2={x + w / 2} y2={toY(c.low)} stroke={color} strokeWidth="0.5" />
                        <rect x={x} y={Math.min(toY(c.open), toY(c.close))} width={Math.max(1, w - 0.5)} height={Math.max(1, Math.abs(toY(c.open) - toY(c.close)))} fill={color} />
                      </g>
                    );
                  })
                )}

                {/* VWAP line */}
                {showVwap && vwapLine.length > 1 && (
                  <polyline points={vwapLine.map((v, i) => `${(i / candles.length) * chartW},${toY(v)}`).join(" ")} fill="none" stroke="#b07000" strokeWidth="1" strokeDasharray="3,2" opacity="0.7" />
                )}

                {/* v6: VPOC horizontal line */}
                {showVpocLine && pocPrice !== null && (
                  <g>
                    <line x1={0} y1={toY(pocPrice)} x2={chartW} y2={toY(pocPrice)} stroke="#8e0a23" strokeWidth="0.8" strokeDasharray="4,2" opacity="0.6" />
                    <rect x={chartW - 38} y={toY(pocPrice) - 5} width={36} height={10} rx={2} fill="#8e0a23" opacity="0.8" />
                    <text x={chartW - 20} y={toY(pocPrice) + 2} textAnchor="middle" fill="white" fontSize="4.5" fontWeight="bold">VPOC</text>
                  </g>
                )}

                {/* Bookmark markers */}
                {bookmarks.map((bm, i) => {
                  const x = (bm.idx / candles.length) * chartW;
                  return (
                    <g key={`bm${i}`}>
                      <line x1={x} y1={0} x2={x} y2={chartH + (showVolume ? volH : 0)} stroke="#8e0a23" strokeWidth="0.6" strokeDasharray="1,2" opacity="0.5" />
                      <circle cx={x} cy={4} r={2.5} fill="#8e0a23" opacity="0.8" />
                      <text x={x} y={3.5} textAnchor="middle" fill="white" fontSize="3" fontWeight="bold">{i + 1}</text>
                    </g>
                  );
                })}

                {/* Volume bars */}
                {showVolume && candles.map((c, i) => {
                  const x = (i / candles.length) * chartW;
                  const w = Math.max(1, (chartW / candles.length) - 0.5);
                  const vBarH = (c.volume / maxCandleVol) * volH;
                  const color = c.close >= c.open ? "rgba(255,35,31,0.4)" : "rgba(0,122,255,0.4)";
                  const isActive = i <= currentIdx;
                  return <rect key={`v${i}`} x={x} y={chartH + volH - vBarH} width={Math.max(1, w - 0.5)} height={vBarH} fill={color} opacity={isActive ? 1 : 0.2} />;
                })}
                {showVolume && <line x1="0" y1={chartH} x2={chartW} y2={chartH} stroke="#ccc" strokeWidth="0.5" strokeDasharray="2,2" />}

                {/* Playhead */}
                {isLoaded && candles.length > 0 && (
                  <>
                    <line x1={(currentIdx / candles.length) * chartW} y1="0" x2={(currentIdx / candles.length) * chartW} y2={chartH + (showVolume ? volH : 0)} stroke="#ffcc00" strokeWidth="1.2" strokeDasharray="2,2" />
                    <rect x={(currentIdx / candles.length) * chartW - 20} y={toY(candles[currentIdx]?.close || 0) - 6} width="40" height="12" rx="2" fill={priceColor} opacity="0.9" />
                    <text x={(currentIdx / candles.length) * chartW} y={toY(candles[currentIdx]?.close || 0) + 2} textAnchor="middle" fill="white" fontSize="5" fontWeight="bold">
                      {candles[currentIdx]?.close ? fmt(candles[currentIdx].close) : ""}
                    </text>
                  </>
                )}
              </svg>
              {/* Time labels */}
              <div className="absolute bottom-0 left-0 right-0 flex justify-between px-1">
                {["09:00","10:00","11:00","12:00","13:00","14:00","15:00"].map(t => (
                  <span key={t} className="text-[7px] text-[#999]">{t}</span>
                ))}
              </div>
              {/* Legend */}
              {isLoaded && (
                <div className="absolute top-1 right-1 flex gap-2">
                  {showVwap && <span className="text-[7px] text-[#b07000] bg-white/80 px-1 rounded">━ VWAP</span>}
                  {showTickChart && <span className="text-[7px] text-[#8e0a23] bg-white/80 px-1 rounded">━ TICK</span>}
                  {showHeatmap && <span className="text-[7px] text-[#8e0a23] bg-white/80 px-1 rounded">▓ HEAT</span>}
                </div>
              )}
            </div>

            {/* Depth Chart panel */}
            {showDepthChart && isLoaded && snapshot && (
              <div className="border-t border-[#ccc]" style={{ height: depthChartH }}>
                <DepthChart asks={snapshot.asks} bids={snapshot.bids} width={chartW} height={depthChartH} />
              </div>
            )}

            {/* v5: Delta Histogram */}
            {showDelta && isLoaded && deltaBars.length > 0 && (
              <div className="border-t border-[#ccc]" style={{ height: deltaH }}>
                <DeltaHistogram bars={deltaBars} width={chartW} height={deltaH} />
              </div>
            )}

            {/* v5: Cumulative Delta Line */}
            {showCumDelta && isLoaded && deltaBars.length > 0 && (
              <div className="border-t border-[#ccc]" style={{ height: cumDeltaH }}>
                <CumDeltaLine bars={deltaBars} width={chartW} height={cumDeltaH} />
              </div>
            )}

            {/* v6: Bid/Ask Ratio Trend */}
            {showBidAskRatio && isLoaded && bidAskRatioTrend.length > 0 && (
              <div className="border-t border-[#ccc]" style={{ height: bidAskRatioH }}>
                <BidAskRatioLine points={bidAskRatioTrend} width={chartW} height={bidAskRatioH} />
              </div>
            )}

            {/* v6: Trade Intensity */}
            {showIntensity && isLoaded && tradeIntensity.length > 0 && (
              <div className="border-t border-[#ccc]" style={{ height: intensityH }}>
                <TradeIntensityBars bars={tradeIntensity} width={chartW} height={intensityH} />
              </div>
            )}
          </div>

          {/* Right Panel: Trade Log OR Flow Alerts */}
          <div className="flex flex-col border-l border-[#ccc] bg-white" style={{ width: "125px", minWidth: "110px" }}>
            {/* Panel tabs */}
            <div className="bg-[#e8e8e8] border-b border-[#ccc] px-1 py-0.5 flex items-center gap-1">
              <button onClick={() => setRightPanel("trades")}
                className={`text-[7px] font-bold px-1 rounded ${rightPanel === "trades" ? "bg-[#555] text-white" : "text-[#999]"}`}>체결</button>
              <button onClick={() => setRightPanel("alerts")}
                className={`text-[7px] font-bold px-1 rounded ${rightPanel === "alerts" ? "bg-[#8e0a23] text-white" : "text-[#999]"}`}>
                알림 {flowAlerts.length > 0 && <span className="text-[5px]" style={{ animation: "v5pulse 1s infinite" }}>●</span>}
              </button>
              {rightPanel === "trades" && (
                <div className="flex gap-px ml-auto">
                  {(["all", "buy", "sell"] as const).map(f => (
                    <button key={f} onClick={() => setTradeFilter(f)}
                      className={`px-1 text-[6px] rounded ${tradeFilter === f ? f === "buy" ? "bg-[#FF231F] text-white" : f === "sell" ? "bg-[#007AFF] text-white" : "bg-[#555] text-white" : "text-[#999]"}`}>
                      {f === "all" ? "전체" : f === "buy" ? "매수" : "매도"}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {rightPanel === "trades" ? (
              <>
                <div className="flex-1 overflow-y-auto" style={{ maxHeight: "100%" }}>
                  {filteredTrades.map((t, i) => {
                    const isLargeTrade = largeTradeThreshold > 0 && t.volume >= largeTradeThreshold;
                    return (
                      <div key={i} className="flex justify-between items-center px-1 py-px border-b border-[#f0f0f0]"
                        style={{ minHeight: "14px", background: isLargeTrade ? "rgba(142,10,35,0.1)" : "transparent" }}>
                        <span className="text-[7px] text-[#999] font-mono">{t.time.slice(0, 8)}</span>
                        <span className={`text-[7px] font-mono font-bold ${t.side === "buy" ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                          {fmt(t.price)}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <span className="text-[7px] text-[#666] font-mono" style={{ fontWeight: isLargeTrade ? 800 : 400 }}>
                            {t.volume}
                          </span>
                          {isLargeTrade && <span className="text-[7px]" title="대량체결">⚡🔥</span>}
                          {!isLargeTrade && t.aggressor && <span className="text-[6px]" title="적극적 체결">⚡</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {isLoaded && trades.length > 0 && (
                  <div className="px-1 py-0.5 bg-[#f8f8f8] border-t border-[#ccc]">
                    <div className="flex justify-between text-[6px]">
                      <span className="text-[#FF231F]">매수 {trades.filter(t => t.side === "buy").length}</span>
                      <span className="text-[#007AFF]">매도 {trades.filter(t => t.side === "sell").length}</span>
                    </div>
                    {largeTradeThreshold > 0 && (
                      <div className="text-[6px] text-[#8e0a23] font-bold">
                        ⚡ 대량 {trades.filter(t => t.volume >= largeTradeThreshold).length}건
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* v5: Flow Alerts panel */
              <>
                <div className="flex-1 overflow-y-auto">
                  <FlowAlertPanel alerts={flowAlerts} />
                  {flowAlerts.length === 0 && (
                    <div className="flex items-center justify-center h-full text-[8px] text-[#999]">
                      아직 알림 없음
                    </div>
                  )}
                </div>
                <div className="px-1 py-0.5 bg-[#f8f8f8] border-t border-[#ccc]">
                  <div className="text-[6px] text-[#666]">
                    🌊 스윕 {flowAlerts.filter(a => a.type === "sweep").length} | ⚡ 대량 {flowAlerts.filter(a => a.type === "large").length}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Bookmark bar */}
      {bookmarks.length > 0 && (
        <div className="flex items-center gap-1 px-2 py-0.5 bg-[#f5f0f2] border-t border-[#ddd]">
          <span className="text-[7px] text-[#8e0a23] font-bold">📌 북마크</span>
          <div className="flex gap-1 overflow-x-auto flex-1">
            {bookmarks.map((bm, i) => (
              <button key={i} onClick={() => {
                setCurrentIdx(bm.idx);
                const newSnap = generateSnapshot(stock.price, bm.idx);
                updateSnapshot(newSnap);
                setTrades(generateTrades(stock.price + (Math.random() - 0.5) * 1000));
              }}
                className="px-1.5 py-px rounded text-[7px] font-mono whitespace-nowrap transition-colors"
                style={{ background: currentIdx === bm.idx ? "#8e0a23" : "#e0d5d8", color: currentIdx === bm.idx ? "#fff" : "#8e0a23" }}>
                #{i + 1} {bm.time} ({fmt(bm.price)})
              </button>
            ))}
          </div>
          <button onClick={() => setBookmarks([])} className="text-[7px] text-[#999] hover:text-[#8e0a23]" title="전체 삭제">✕</button>
        </div>
      )}

      {/* Control bar */}
      <div className="flex items-center gap-2 px-2 py-1 bg-[#e0e0e0] border-t border-[#ccc] flex-wrap">
        <button onClick={() => { setCurrentIdx(0); updateSnapshot(generateSnapshot(stock.price, 0)); }} disabled={!isLoaded}
          className="text-[11px] text-[#333] hover:text-black disabled:opacity-30" title="처음으로">⏮</button>
        <button onClick={() => setIsPlaying(v => !v)} disabled={!isLoaded}
          className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[12px] disabled:opacity-30 transition-colors"
          style={{ background: isPlaying ? "#8e0a23" : "#555" }}>{isPlaying ? "⏸" : "▶"}</button>
        <button onClick={() => {
          if (!isLoaded || currentIdx >= candles.length - 1) return;
          const next = Math.min(candles.length - 1, currentIdx + 10);
          setCurrentIdx(next);
          updateSnapshot(generateSnapshot(stock.price, next));
        }} disabled={!isLoaded} className="text-[11px] text-[#333] hover:text-black disabled:opacity-30" title="앞으로">⏭</button>

        <div className="w-px h-4 bg-[#bbb] mx-1" />

        {SPEEDS.map(s => (
          <button key={s} onClick={() => setSpeed(s)}
            className={`px-1.5 py-0.5 text-[9px] rounded font-bold transition-colors ${speed === s ? "bg-[#007AFF] text-white" : "bg-[#ccc] text-[#333] hover:bg-[#bbb]"}`}>×{s}</button>
        ))}

        <div className="flex-1" />

        {isLoaded && candles.length > 0 && (
          <span className="text-[9px] text-[#666] font-mono">
            {candles[currentIdx]?.time || "--:--"} ({currentIdx + 1}/{candles.length})
          </span>
        )}

        {/* Toggle buttons */}
        <div className="flex gap-1 flex-wrap">
          <button onClick={() => setShowVolume(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showVolume ? "bg-[#FFD60A] text-[#333]" : "bg-[#ccc] text-[#666]"}`} title="거래량 (V)">VOL</button>
          <button onClick={() => setShowVwap(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showVwap ? "bg-[#b07000] text-white" : "bg-[#ccc] text-[#666]"}`} title="VWAP (W)">VWAP</button>
          <button onClick={() => setShowVolumeProfile(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showVolumeProfile ? "bg-[#7c3aed] text-white" : "bg-[#ccc] text-[#666]"}`} title="프로필 (P)">VP</button>
          <button onClick={() => setShowDepthChart(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showDepthChart ? "bg-[#8e0a23] text-white" : "bg-[#ccc] text-[#666]"}`} title="뎁스 (D)">DEPTH</button>
          <button onClick={() => setShowTickChart(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showTickChart ? "bg-[#8e0a23] text-white" : "bg-[#ccc] text-[#666]"}`} title="틱차트 (T)">TICK</button>
          {/* v5 toggles */}
          <button onClick={() => setShowDelta(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showDelta ? "bg-[#e85d04] text-white" : "bg-[#ccc] text-[#666]"}`} title="델타 (F)">Δ</button>
          <button onClick={() => setShowCumDelta(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showCumDelta ? "bg-[#e85d04] text-white" : "bg-[#ccc] text-[#666]"}`} title="누적델타 (G)">ΣΔ</button>
          <button onClick={() => setShowHeatmap(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showHeatmap ? "bg-[#d00000] text-white" : "bg-[#ccc] text-[#666]"}`} title="히트맵 (H)">🔥</button>
          {/* v6 toggles */}
          <button onClick={() => setShowBidAskRatio(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showBidAskRatio ? "bg-[#7c3aed] text-white" : "bg-[#ccc] text-[#666]"}`} title="매수매도비 (R)">B/A</button>
          <button onClick={() => setShowIntensity(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showIntensity ? "bg-[#059669] text-white" : "bg-[#ccc] text-[#666]"}`} title="체결강도 (I)">INT</button>
          <button onClick={() => setShowVpocLine(v => !v)}
            className={`px-1.5 py-0.5 text-[8px] rounded font-bold transition-colors ${showVpocLine ? "bg-[#8e0a23] text-white" : "bg-[#ccc] text-[#666]"}`} title="VPOC라인 (O)">VPOC</button>
        </div>

        <button onClick={() => setShowShortcuts(v => !v)} className="text-[9px] text-[#666] hover:text-[#333]" title="단축키 (?)">⌨️</button>
        <button onClick={() => setShowGuide(true)} className="text-[9px] text-[#666] hover:text-[#333] hover:underline">이용안내</button>
      </div>

      {/* v6: Replay Scrubber */}
      {replayHistory.length > 1 && isLoaded && (
        <div className="flex items-center gap-1 px-2 py-0.5 bg-[#f5f5f0] border-t border-[#ddd]">
          <span className="text-[7px] text-[#666] font-bold">🔄 리플레이</span>
          <input
            type="range"
            min={0}
            max={replayHistory.length - 1}
            value={replayIdx ?? replayHistory.length - 1}
            onChange={(e) => {
              const ri = parseInt(e.target.value);
              setReplayIdx(ri);
              const entry = replayHistory[ri];
              if (entry) {
                setCurrentIdx(entry.idx);
                setSnapshot(entry.snap);
              }
            }}
            className="flex-1 h-1 accent-[#8e0a23]"
          />
          <span className="text-[7px] text-[#999] font-mono">
            {replayIdx !== null ? replayHistory[replayIdx]?.snap.time || "--" : replayHistory[replayHistory.length - 1]?.snap.time || "--"}
          </span>
          <button onClick={() => setReplayIdx(null)} className="text-[7px] text-[#8e0a23] hover:underline">리셋</button>
        </div>
      )}
    </div>
  );
}
