/**
 * CoinPortfolio.tsx — 코인 포트폴리오 대시보드
 * 실시간 잔고, 자산 배분, PnL 추이, 전략 현황을 통합 표시
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import { API_BASE, WS_BASE } from "@/lib/config";

// ── 색상 ────────────────────────────────────────────────────
const C = {
  BG:        "#0a0a0a",
  BG_CARD:   "#121212",
  BG_INPUT:  "#1a1a1a",
  BORDER:    "#2e2e2e",
  BURGUNDY:  "#8e0a23",
  TEXT:      "#e8e8e8",
  TEXT_SUB:  "#858b92",
  TEXT_DIM:  "#4a4a4a",
  GREEN:     "#30D158",
  RED:       "#c94060",
  BLUE:      "#4a9eff",
  GOLD:      "#f7a600",
  PURPLE:    "#a855f7",
} as const;

// ── 타입 ────────────────────────────────────────────────────
interface CoinBalance {
  symbol: string;
  amount: number;
  valuation: number;
  avgPrice?: number;
  currentPrice?: number;
  pnl?: number;
  pnlPct?: number;
}

interface StrategyStatus {
  id: number;
  name: string;
  type: string;
  symbol: string;
  exchange: string;
  enabled: boolean;
  pnl: number;
  tradeCount: number;
  status: string;
}

interface PortfolioData {
  totalValue: number;
  availableKrw: number;
  coins: CoinBalance[];
  strategies: StrategyStatus[];
  dailyPnl: number;
  dailyPnlPct: number;
}

// ── 컴포넌트 ────────────────────────────────────────────────

const coinColors: Record<string, string> = {
  BTC: "#f7931a", ETH: "#627eea", XRP: "#23292f", SOL: "#9945ff",
  ADA: "#0033ad", DOGE: "#c2a633", AVAX: "#e84142", DOT: "#e6007a",
  MATIC: "#8247e5", LINK: "#2a5ada", KRW: "#555",
};

export default function CoinPortfolio() {
  const [data, setData] = useState<PortfolioData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exchange, setExchange] = useState<"upbit" | "bithumb">("upbit");
  const [activeView, setActiveView] = useState<"overview" | "assets" | "strategies" | "history">("overview");
  const wsRef = useRef<WebSocket | null>(null);
  const [livePrice, setLivePrice] = useState<Record<string, number>>({});

  // ── 데이터 로드 ─────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      const [balRes, stratRes, tickerRes] = await Promise.all([
        fetch(`${API_BASE}/api/crypto/balance?exchange=${exchange}`).then(r => r.json()),
        fetch(`${API_BASE}/api/crypto/strategies`).then(r => r.json()),
        fetch(`${API_BASE}/api/crypto/tickers`).then(r => r.json()),
      ]);

      const priceMap: Record<string, number> = {};
      if (Array.isArray(tickerRes)) {
        tickerRes.forEach((t: any) => { priceMap[t.symbol] = t.price; });
      }

      const coins: CoinBalance[] = (balRes.coins || []).map((c: any) => {
        const cur = priceMap[c.symbol] || c.valuation / (c.amount || 1);
        const avg = c.avgPrice || c.valuation / (c.amount || 1);
        const pnl = (cur - avg) * c.amount;
        const pnlPct = avg > 0 ? ((cur - avg) / avg) * 100 : 0;
        return {
          symbol: c.symbol,
          amount: c.amount,
          valuation: c.amount * cur,
          avgPrice: avg,
          currentPrice: cur,
          pnl,
          pnlPct,
        };
      });

      const strategies: StrategyStatus[] = (stratRes.strategies || []).map((s: any) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        symbol: s.symbol,
        exchange: s.exchange,
        enabled: s.enabled,
        pnl: s.pnl || 0,
        tradeCount: s.trade_count || 0,
        status: s.status || "idle",
      }));

      const totalCoinValue = coins.reduce((s, c) => s + c.valuation, 0);
      const totalValue = (balRes.total_krw || 0);
      const availableKrw = balRes.available_krw || 0;
      const dailyPnl = coins.reduce((s, c) => s + (c.pnl || 0), 0);
      const dailyPnlPct = totalCoinValue > 0 ? (dailyPnl / (totalCoinValue - dailyPnl)) * 100 : 0;

      setData({
        totalValue,
        availableKrw,
        coins,
        strategies,
        dailyPnl,
        dailyPnlPct,
      });
    } catch (e) {
      console.error("[CoinPortfolio] fetch error:", e);
    } finally {
      setLoading(false);
    }
  }, [exchange]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── WebSocket 실시간 ────────────────────────────────────

  useEffect(() => {
    const wsUrl = `${WS_BASE}/ws/coin`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (data?.coins) {
        data.coins.forEach(c => {
          ws.send(JSON.stringify({ action: "subscribe", market: `KRW-${c.symbol}` }));
        });
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "coin_ticker" && msg.market) {
          const sym = msg.market.replace("KRW-", "");
          setLivePrice(prev => ({ ...prev, [sym]: msg.price }));
        }
      } catch {}
    };

    return () => { ws.close(); };
  }, [data?.coins?.length]);

  // ── 포맷 헬퍼 ───────────────────────────────────────────

  const fmt = (n: number) => n.toLocaleString("ko-KR");
  const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
  const pnlColor = (n: number) => n > 0 ? C.GREEN : n < 0 ? C.RED : C.TEXT_DIM;

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.TEXT_DIM }}>
        ⏳ 코인 포트폴리오 로딩중...
      </div>
    );
  }

  if (!data) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.RED }}>
        ❌ 포트폴리오 로드 실패
      </div>
    );
  }

  // ── 렌더링 ──────────────────────────────────────────────

  const cardStyle: React.CSSProperties = {
    backgroundColor: C.BG_CARD,
    border: `1px solid ${C.BORDER}`,
    borderRadius: 8,
    padding: "14px 16px",
  };

  return (
    <div style={{ backgroundColor: C.BG, color: C.TEXT, minHeight: "100vh", padding: "16px" }}>
      {/* 헤더 */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
          🪙 코인 포트폴리오
        </h2>
        <div style={{ display: "flex", gap: 6 }}>
          {(["upbit", "bithumb"] as const).map(ex => (
            <button
              key={ex}
              onClick={() => { setExchange(ex); setLoading(true); }}
              style={{
                padding: "5px 14px",
                fontSize: 11,
                fontWeight: exchange === ex ? 700 : 400,
                color: exchange === ex ? "#fff" : C.TEXT_SUB,
                backgroundColor: exchange === ex ? C.BLUE : C.BG_INPUT,
                border: `1px solid ${exchange === ex ? C.BLUE : C.BORDER}`,
                borderRadius: 5,
                cursor: "pointer",
              }}
            >
              {ex === "upbit" ? "업비트" : "빗썸"}
            </button>
          ))}
        </div>
      </div>

      {/* 총 자산 요약 */}
      <div style={{ ...cardStyle, marginBottom: 12, background: "linear-gradient(135deg, #121212 0%, #1a0a10 100%)", borderColor: C.BURGUNDY }}>
        <div style={{ fontSize: 11, color: C.TEXT_SUB, marginBottom: 4 }}>총 자산 평가</div>
        <div style={{ fontSize: 28, fontWeight: 700, fontFamily: "monospace", color: C.TEXT }}>
          ₩ {fmt(data.totalValue)}
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
          <div>
            <span style={{ fontSize: 10, color: C.TEXT_DIM }}>평가손익 </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: pnlColor(data.dailyPnl), fontFamily: "monospace" }}>
              {data.dailyPnl >= 0 ? "+" : ""}{fmt(Math.round(data.dailyPnl))}원
            </span>
          </div>
          <div>
            <span style={{ fontSize: 10, color: C.TEXT_DIM }}>수익률 </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: pnlColor(data.dailyPnlPct), fontFamily: "monospace" }}>
              {fmtPct(data.dailyPnlPct)}
            </span>
          </div>
          <div>
            <span style={{ fontSize: 10, color: C.TEXT_DIM }}>가용 KRW </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.TEXT, fontFamily: "monospace" }}>
              ₩{fmt(data.availableKrw)}
            </span>
          </div>
        </div>
      </div>

      {/* 탭 */}
      <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
        {([
          { key: "overview", label: "📊 개요" },
          { key: "assets", label: "💰 보유자산" },
          { key: "strategies", label: "⚙ 전략" },
          { key: "history", label: "📋 거래내역" },
        ] as const).map(t => (
          <button
            key={t.key}
            onClick={() => setActiveView(t.key)}
            style={{
              flex: 1,
              padding: "7px 4px",
              fontSize: 11,
              fontWeight: activeView === t.key ? 700 : 400,
              color: activeView === t.key ? "#fff" : C.TEXT_SUB,
              backgroundColor: activeView === t.key ? C.BURGUNDY : C.BG_INPUT,
              border: `1px solid ${activeView === t.key ? C.BURGUNDY : C.BORDER}`,
              borderRadius: 5,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 개요 탭 */}
      {activeView === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* 자산 배분 바 */}
          <div style={cardStyle}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.GOLD, marginBottom: 10 }}>🥧 자산 배분</div>
            <div style={{ display: "flex", height: 20, borderRadius: 4, overflow: "hidden", marginBottom: 10 }}>
              {data.coins.map((c, i) => {
                const ratio = data.totalValue > 0 ? (c.valuation / data.totalValue) * 100 : 0;
                return ratio > 0.5 ? (
                  <div
                    key={c.symbol}
                    style={{
                      width: `${ratio}%`,
                      backgroundColor: coinColors[c.symbol] || `hsl(${i * 40}, 60%, 50%)`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    title={`${c.symbol}: ${ratio.toFixed(1)}%`}
                  >
                    {ratio > 8 && <span style={{ fontSize: 9, fontWeight: 700, color: "#fff" }}>{c.symbol}</span>}
                  </div>
                ) : null;
              })}
              {data.availableKrw > 0 && (
                <div
                  style={{
                    width: `${(data.availableKrw / data.totalValue) * 100}%`,
                    backgroundColor: "#555",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {(data.availableKrw / data.totalValue) * 100 > 8 && (
                    <span style={{ fontSize: 9, color: "#ccc" }}>KRW</span>
                  )}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px" }}>
              {data.coins.map(c => (
                <div key={c.symbol} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: coinColors[c.symbol] || "#888" }} />
                  <span style={{ fontSize: 10, color: C.TEXT_SUB }}>{c.symbol}</span>
                  <span style={{ fontSize: 10, color: C.TEXT, fontFamily: "monospace" }}>
                    {((c.valuation / data.totalValue) * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 활성 전략 요약 */}
          <div style={cardStyle}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.BLUE, marginBottom: 10 }}>⚡ 활성 전략</div>
            {data.strategies.filter(s => s.status === "running").length === 0 ? (
              <div style={{ fontSize: 11, color: C.TEXT_DIM, textAlign: "center", padding: 10 }}>
                실행 중인 전략 없음
              </div>
            ) : (
              data.strategies.filter(s => s.status === "running").map(s => (
                <div
                  key={s.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 0",
                    borderBottom: `1px solid ${C.BORDER}`,
                  }}
                >
                  <div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.TEXT }}>{s.name}</span>
                    <span style={{ fontSize: 9, color: C.TEXT_DIM, marginLeft: 6 }}>{s.type} · {s.exchange}</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: pnlColor(s.pnl), fontFamily: "monospace" }}>
                      {s.pnl >= 0 ? "+" : ""}{fmt(Math.round(s.pnl))}
                    </div>
                    <div style={{ fontSize: 9, color: C.TEXT_DIM }}>{s.tradeCount}회 거래</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 보유자산 탭 */}
      {activeView === "assets" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {data.coins.map(c => {
            const live = livePrice[c.symbol] || c.currentPrice || 0;
            const livePnl = c.avgPrice ? (live - c.avgPrice) * c.amount : (c.pnl || 0);
            const livePnlPct = c.avgPrice && c.avgPrice > 0 ? ((live - c.avgPrice) / c.avgPrice) * 100 : (c.pnlPct || 0);

            return (
              <div key={c.symbol} style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{
                        width: 28, height: 28, borderRadius: 14,
                        backgroundColor: coinColors[c.symbol] || "#888",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 10, fontWeight: 700, color: "#fff",
                      }}>
                        {c.symbol.slice(0, 2)}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{c.symbol}</div>
                        <div style={{ fontSize: 10, color: C.TEXT_DIM }}>{c.amount.toFixed(8)} 개</div>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "monospace" }}>
                      ₩{fmt(Math.round(c.amount * live))}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: pnlColor(livePnl), fontFamily: "monospace" }}>
                      {livePnl >= 0 ? "+" : ""}{fmt(Math.round(livePnl))} ({fmtPct(livePnlPct)})
                    </div>
                  </div>
                </div>
                <div style={{
                  display: "flex", justifyContent: "space-between", marginTop: 8,
                  padding: "6px 8px", backgroundColor: C.BG, borderRadius: 4,
                }}>
                  <div>
                    <div style={{ fontSize: 9, color: C.TEXT_DIM }}>현재가</div>
                    <div style={{ fontSize: 11, fontFamily: "monospace", color: C.TEXT }}>₩{fmt(Math.round(live))}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 9, color: C.TEXT_DIM }}>평단가</div>
                    <div style={{ fontSize: 11, fontFamily: "monospace", color: C.TEXT }}>₩{fmt(Math.round(c.avgPrice || 0))}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 9, color: C.TEXT_DIM }}>수량</div>
                    <div style={{ fontSize: 11, fontFamily: "monospace", color: C.TEXT }}>{c.amount.toFixed(4)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 전략 탭 */}
      {activeView === "strategies" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {data.strategies.length === 0 ? (
            <div style={{ ...cardStyle, textAlign: "center", color: C.TEXT_DIM, padding: 30 }}>
              등록된 코인 전략 없음
            </div>
          ) : data.strategies.map(s => (
            <div key={s.id} style={{
              ...cardStyle,
              borderLeft: `3px solid ${s.status === "running" ? C.GREEN : s.status === "stopped" ? C.RED : C.TEXT_DIM}`,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{s.name}</div>
                  <div style={{ fontSize: 10, color: C.TEXT_DIM, marginTop: 2 }}>
                    {s.type} · {s.symbol} · {s.exchange}
                  </div>
                </div>
                <div style={{
                  fontSize: 10, fontWeight: 700,
                  padding: "3px 8px", borderRadius: 10,
                  backgroundColor: s.status === "running" ? "rgba(48,209,88,0.15)" : "rgba(201,64,96,0.15)",
                  color: s.status === "running" ? C.GREEN : C.RED,
                }}>
                  {s.status === "running" ? "🟢 실행중" : s.status === "stopped" ? "🔴 중지" : "⚪ 대기"}
                </div>
              </div>
              <div style={{
                display: "flex", gap: 16, marginTop: 8,
                padding: "6px 8px", backgroundColor: C.BG, borderRadius: 4,
              }}>
                <div>
                  <div style={{ fontSize: 9, color: C.TEXT_DIM }}>누적 PnL</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: pnlColor(s.pnl), fontFamily: "monospace" }}>
                    {s.pnl >= 0 ? "+" : ""}{fmt(Math.round(s.pnl))}원
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 9, color: C.TEXT_DIM }}>거래횟수</div>
                  <div style={{ fontSize: 12, fontWeight: 600, fontFamily: "monospace" }}>{s.tradeCount}회</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 거래내역 탭 (placeholder) */}
      {activeView === "history" && (
        <div style={{ ...cardStyle, textAlign: "center", color: C.TEXT_DIM, padding: 30 }}>
          📋 거래내역은 전략 실행 후 자동 기록됩니다
        </div>
      )}
    </div>
  );
}
