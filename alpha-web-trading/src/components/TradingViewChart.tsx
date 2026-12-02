import { useEffect, useRef } from "react";
import { futuresChartTv } from "../lib/futuresTickers";

interface TradingViewChartProps {
  /** CCXT-style exchange id: "tapbit" | "bybit" | "okx" | "binance" */
  exchange: string;
  /** CCXT-style symbol e.g. "BTC/USDT:USDT" */
  symbol: string;
  height?: number;
  interval?: string;
}

// TradingView 거래소 코드는 ★한 벌★ 이다 — `lib/futuresTickers` 의 `FUTURES_CHART_TV`.
//   사본을 여기 두면 ⟪TradingView 가 주지 않는 거래소⟫ 표와 갈려, 화면이 ★남의
//   거래소 캔들을 이 탭의 캔들로 적게★ 된다(§178).

/**
 * CCXT 심볼 "BTC/USDT:USDT" → TV 선물 심볼 "BYBIT:BTCUSDT.P"
 * 현물 "BTC/USDT" → "BYBIT:BTCUSDT"
 */
function toTvSymbol(ccxtSymbol: string, exchangeId: string): string {
  const tvEx = futuresChartTv(exchangeId);
  const [pair, settle] = ccxtSymbol.split(":");
  const [base, quote] = pair.split("/");
  const q = quote ?? "USDT";
  const suffix = settle ? ".P" : ""; // 선물이면 .P
  return `${tvEx}:${base}${q}${suffix}`;
}

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    TradingView?: any;
  }
}

let _scriptLoaded = false;
let _scriptCallbacks: Array<() => void> = [];

/** TradingView tv.js 스크립트를 한 번만 로드하고 콜백 처리 */
function loadTvScript(cb: () => void) {
  if (window.TradingView) { cb(); return; }
  _scriptCallbacks.push(cb);
  if (_scriptLoaded) return; // 이미 로드 중
  _scriptLoaded = true;
  const script = document.createElement("script");
  script.src = "https://s3.tradingview.com/tv.js";
  script.async = true;
  script.onload = () => {
    _scriptCallbacks.forEach(fn => fn());
    _scriptCallbacks = [];
  };
  document.head.appendChild(script);
}

export default function TradingViewChart({
  exchange,
  symbol,
  height = 280,
  interval = "1",
}: TradingViewChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tvSymbol = toTvSymbol(symbol, exchange);
  const prevSymbol = useRef<string>("");

  useEffect(() => {
    let destroyed = false;

    const initWidget = () => {
      if (!containerRef.current || destroyed) return;
      containerRef.current.innerHTML = "";
      const el = document.createElement("div");
      el.id = `tv_futures_${Math.random().toString(36).slice(2)}`;
      containerRef.current.appendChild(el);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      new (window.TradingView as any).widget({
        container_id: el.id,
        autosize: true,
        symbol: tvSymbol,
        interval,
        timezone: "Asia/Seoul",
        theme: "dark",
        style: "1",         // 캔들
        locale: "kr",
        toolbar_bg: "#0a0a14",
        enable_publishing: false,
        withdateranges: true,
        hide_side_toolbar: false,
        allow_symbol_change: false, // 심볼은 컴포넌트 props로 제어
        save_image: false,
        studies: [
          "RSI@tv-basicstudies",
          "MACD@tv-basicstudies",
          "BB@tv-basicstudies",
        ],
        overrides: {
          // 배경 / 그리드 — 알파시스템 다크 테마 (#0a0a14)
          "paneProperties.background": "#0a0a14",
          "paneProperties.backgroundGradientStartColor": "#0a0a14",
          "paneProperties.backgroundGradientEndColor": "#0d0d1e",
          "paneProperties.vertGridProperties.color": "#1e1e3a",
          "paneProperties.horzGridProperties.color": "#1e1e3a",
          "scalesProperties.textColor": "#666688",
          "scalesProperties.lineColor": "#1e1e3a",
          // 캔들 컬러 — 상승=빨간(한국식), 하락=파란
          "mainSeriesProperties.candleStyle.upColor": "#ef4444",
          "mainSeriesProperties.candleStyle.downColor": "#3b82f6",
          "mainSeriesProperties.candleStyle.borderUpColor": "#ef4444",
          "mainSeriesProperties.candleStyle.borderDownColor": "#3b82f6",
          "mainSeriesProperties.candleStyle.wickUpColor": "#ef4444",
          "mainSeriesProperties.candleStyle.wickDownColor": "#3b82f6",
        },
        loading_screen: { backgroundColor: "#0a0a14", foregroundColor: "#7c3aed" },
        custom_css_url: "",
      });
      prevSymbol.current = tvSymbol;
    };

    loadTvScript(initWidget);

    return () => {
      destroyed = true;
    };
  // tvSymbol이 바뀔 때마다 위젯 재초기화
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tvSymbol, interval, height]);

  return (
    <div
      className="w-full h-full bg-[#0a0a14] relative overflow-hidden"
      style={{ minHeight: height }}
    >
      {/* 심볼 배지 (위젯 로드 전 표시용) */}
      <div className="absolute top-1 left-2 z-10 text-[8px] text-[#a78bfa] font-mono pointer-events-none select-none">
        {tvSymbol} · {interval}분봉
      </div>
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
