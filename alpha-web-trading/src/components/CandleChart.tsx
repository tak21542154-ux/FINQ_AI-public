import { useState, useEffect, useMemo } from "react";
import { BRIDGE_URL as BRIDGE } from "@/lib/config";
import {
  aggregateCandles,
  candleEmptyView,
  candleSourceNote,
  CANDLE_PERIODS,
  type Candle,
  type CandlePeriod,
  candleLoadFailed,
  type CandleLoad,
} from "@/lib/candlePeriod";


function calcMA(data: Candle[], period: number): (number | null)[] {
  return data.map((_, i) => {
    if (i < period - 1) return null;
    const slice = data.slice(i - period + 1, i + 1);
    return slice.reduce((s, c) => s + c.close, 0) / period;
  });
}

export default function CandleChart({ code }: { code?: string } = {}) {
  const [showMA5, setShowMA5] = useState(true);
  const [showMA20, setShowMA20] = useState(true);
  const [range, setRange] = useState<CandlePeriod>("일봉");
  const [candles, setCandles] = useState<Candle[]>([]);
  interface QuoteResponse { name?: string; price: number; change?: number; changeRate?: number; open?: number; high?: number; low?: number; volume?: number; ok: boolean; }
  const [currentQuote, setCurrentQuote] = useState<QuoteResponse | null>(null);
  // ★조회가 어떻게 끝났는지 쥔다★ 종전에는 `catch {}` 가 사정을 버려서, 브릿지가
  //   안 떠 있거나 키움 로그인이 안 된 회에도 화면이 ⟪「불러오는 중」 을 영원히⟫
  //   적었다. 사유의 글자는 전부 `lib/candlePeriod` 가 낸다(이 파일에 0글자).
  const [load, setLoad] = useState<CandleLoad>({ kind: "loading" });

  // 종목 변경 시 과거 일봉 로드 + 현재가 폴링
  useEffect(() => {
    if (!code) return;
    let mounted = true;

    /**
     * 브릿지 응답에서 ⟪사유⟫ 를 읽는다. ★브릿지는 키움 미연결을 HTTP 200 +
     * `{"ok": false, "error": "not connected"}` 로 답한다★(`bridge_server.py:1116`)
     * — `r.ok` 만 보면 성공으로 읽히는 자리다.
     */
    const bodyFault = (d: unknown): CandleLoad => {
      const o = (d ?? {}) as { ok?: unknown; error?: unknown };
      const err = typeof o.error === "string" ? o.error : "";
      if (err.includes("not connected")) return { kind: "not-connected" };
      if (o.ok === false) return { kind: "no-data", note: err || undefined };
      return { kind: "no-data" };
    };

    // 1. 과거 일봉 데이터 (bridge /history)
    const loadHistory = async () => {
      try {
        const r = await fetch(`${BRIDGE}/history?code=${code}&count=60`);
        if (!mounted) return;
        if (!r.ok) { setLoad({ kind: "http", status: r.status }); return; }
        const d = await r.json().catch(() => null);
        if (!mounted) return;
        if (d && d.ok && Array.isArray(d.candles) && d.candles.length > 0) {
          setCandles(d.candles);
          setLoad({ kind: "ready" });
          return;
        }
        // ★「0개로 왔다」 와 「못 물어봤다」 는 다른 말이다★ 둘을 가려 적는다(§178).
        setLoad(bodyFault(d));
      } catch {
        // ⟪조회 자체가 안 됐다⟫ — 브릿지가 안 떠 있다.
        if (mounted) setLoad({ kind: "bridge-down" });
      }
    };

    // 2. 현재가 폴링 (5초마다)
    const pollQuote = async () => {
      try {
        const r = await fetch(`${BRIDGE}/quote?code=${code}`);
        if (r.ok && mounted) {
          const d = await r.json();
          if (d.ok && d.price) {
            setCurrentQuote(d);
            // 오늘 캔들 업데이트
            setCandles(prev => {
              const today = new Date().toISOString().slice(0, 10);
              const existing = [...prev];
              const lastIdx = existing.findIndex(c => c.date === today);
              const todayCandle: Candle = {
                date: today,
                open: d.open || d.price, close: d.price,
                high: d.high || d.price, low: d.low || d.price,
                volume: d.volume || 0,
              };
              if (lastIdx >= 0) { existing[lastIdx] = todayCandle; }
              else { existing.push(todayCandle); }
              return existing.slice(-60);
            });
            // ★현재가로 봉 하나가 섰으면 ⟪들어온 것⟫ 이다★ 일봉 TR 이 시간초과로
            //   비어 돌아온 회에도 이쪽이 서면 고객은 차트를 본다.
            setLoad({ kind: "ready" });
          }
        }
      } catch { /* 사유는 `/history` 쪽이 쥔다 — 같은 자리에서 두 번 말하지 않는다 */ }
    };

    // 종목 변경
    setCandles([]);
    setLoad({ kind: "loading" });
    fetch(`${BRIDGE}/switch?code=${code}`).catch(() => {});
    loadHistory();
    pollQuote();
    const t = setInterval(pollQuote, 5000);
    return () => { mounted = false; clearInterval(t); };
  }, [code]);

  // ★「주봉」·「월봉」 을 누른 회에 ⟪실제로 그 구간으로 묶어⟫ 그린다 —
  // 종전에는 이 줄이 늘 일봉이어서 버튼만 켜지고 캔들은 그대로였다.
  const data = useMemo(() => aggregateCandles(candles, range), [candles, range]);
  const sourceNote = candleSourceNote(candles.length, data.length, range);
  // ★그릴 것이 0개인 회의 사유를 가른다★ ⓐ 종목 안 고름 · ⓑ 아직 못 받음 ·
  // ⓒ 받았지만 그 구간이 완결되지 않음 · ⓓ ★못 물어봤음⟪브릿지·키움·HTTP⟫★ ·
  // ⓔ ★물어봤는데 0개★ — 종전에는 ⓒ 도 「불러오는 중」 이라 자료가 다 와 있는데도
  //    ⟪영원히 오는 중⟫ 으로 보였고, ⓓ·ⓔ 도 그 한 문장에 묻혀 ★고칠 수 있는 고장을
  //    고객이 못 봤다★.
  const empty = candleEmptyView(Boolean(code), candles.length, range, load);
  // ★캔들이 ⟪이미 있는⟫ 회에 조회가 깨지면 빈 상태가 안 선다★ 그 회는 화면이 ⟪낡은
  //   봉⟫ 을 말없이 그리게 되므로, 같은 사유를 머리말 한 줄로 적는다(§178).
  const staleNote = candles.length > 0 && candleLoadFailed(load) ? empty.title : null;
  
  const { priceMin, priceMax, volumeMax, ma5, ma20 } = useMemo(() => {
    if (data.length === 0) return { priceMin: 0, priceMax: 100, volumeMax: 1, ma5: [], ma20: [] };
    const rawMin = Math.min(...data.map(d => d.low));
    const rawMax = Math.max(...data.map(d => d.high));
    const pRange = rawMax - rawMin || rawMax * 0.02 || 100;
    const pMin = rawMin - pRange * 0.1;
    const pMax = rawMax + pRange * 0.1;
    const vMax = Math.max(...data.map(d => d.volume), 1);
    return { priceMin: pMin, priceMax: pMax, volumeMax: vMax, ma5: calcMA(data, 5), ma20: calcMA(data, 20) };
  }, [data]);

  const W = 800, H = 400, PAD = 60, CH = H - PAD * 2, VH = 60;

  return (
    <div className="panel h-full flex flex-col" style={{ background: "#1e1e1e", borderRadius: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", alignItems: "center", gap: 12, borderBottom: "1px solid #2e1f1f" }}>
        {/* 좌측: 봉 주기 세그먼트 */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 2, backgroundColor: "#1a0f0f", border: "1px solid #2e1f1f", borderRadius: 6, padding: 2 }}>
          {CANDLE_PERIODS.map(r => (
            <button key={r} onClick={() => setRange(r)}
              style={{ padding: "3px 11px", borderRadius: 4, border: "none", cursor: "pointer", fontSize: 11, fontWeight: 600,
                transition: "background-color 0.15s, color 0.15s",
                background: range === r ? "#8e0a23" : "transparent", color: range === r ? "#fff" : "#858b92" }}>{r}</button>
          ))}
        </div>
        {/* ★무엇으로 만든 값인지 적는다★ 주봉·월봉은 브릿지가 주는 일봉(최대 60개)을
            합산한 값이다 — 적지 않으면 「월봉 3개」 를 시장 전체의 월봉으로 읽는다(§178). */}
        {sourceNote && (
          <div style={{ fontSize: 10, color: "#858b92", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {sourceNote}
          </div>
        )}
        {staleNote && (
          <div style={{ fontSize: 10, color: "#f5a623", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            ⚠ {staleNote} · 아래 봉은 마지막으로 받은 값입니다
          </div>
        )}
        </div>
        {/* 우측: 현재가 + MA 토글 */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          {currentQuote && (
            <div style={{ fontSize: 11, color: (currentQuote.change ?? 0) >= 0 ? "#c94060" : "#4a9eff", fontFamily: "monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span style={{ color: "#ffffff", fontWeight: 700 }}>{currentQuote.name}</span>{" "}
              {currentQuote.price?.toLocaleString()}원 ({(currentQuote.changeRate ?? 0) > 0 ? "+" : ""}{(currentQuote.changeRate ?? 0).toFixed(2)}%)
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <label style={{ fontSize: 10, fontWeight: 600, color: showMA5 ? "#f5a623" : "#4a4a4a", cursor: "pointer" }}>
              <input type="checkbox" checked={showMA5} onChange={() => setShowMA5(!showMA5)} style={{ display: "none" }} /> ● MA5
            </label>
            <label style={{ fontSize: 10, fontWeight: 600, color: showMA20 ? "#c94060" : "#4a4a4a", cursor: "pointer" }}>
              <input type="checkbox" checked={showMA20} onChange={() => setShowMA20(!showMA20)} style={{ display: "none" }} /> ● MA20
            </label>
          </div>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="state-wrap" style={{ flex: 1 }}>
          <div className="state-icon">{empty.icon}</div>
          <div className="state-title">{empty.title}</div>
          <div className="state-hint">{empty.hint}</div>
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H + VH}`} style={{ flex: 1, width: "100%" }}>
          {/* 가격 눈금 */}
          {[0, 0.25, 0.5, 0.75, 1].map(r => {
            const y = PAD + CH * (1 - r);
            const p = priceMin + (priceMax - priceMin) * r;
            return (
              <g key={r}>
                <line x1={PAD} y1={y} x2={W - 10} y2={y} stroke="#2e1f1f" strokeWidth={0.5} />
                <text x={PAD - 4} y={y + 3} fill="#858b92" fontSize={8} textAnchor="end">{Math.round(p).toLocaleString()}</text>
              </g>
            );
          })}

          {/* 캔들 */}
          {data.map((c, i) => {
            const bw = Math.max(2, (W - PAD * 2) / data.length - 2);
            const x = PAD + i * ((W - PAD * 2) / data.length) + bw / 2;
            const isUp = c.close >= c.open;
            const color = isUp ? "#c94060" : "#4a9eff";
            const bodyTop = PAD + CH * (1 - (Math.max(c.open, c.close) - priceMin) / (priceMax - priceMin));
            const bodyBot = PAD + CH * (1 - (Math.min(c.open, c.close) - priceMin) / (priceMax - priceMin));
            const wickTop = PAD + CH * (1 - (c.high - priceMin) / (priceMax - priceMin));
            const wickBot = PAD + CH * (1 - (c.low - priceMin) / (priceMax - priceMin));
            const vh = (c.volume / volumeMax) * VH;

            return (
              <g key={i}>
                <line x1={x} y1={wickTop} x2={x} y2={wickBot} stroke={color} strokeWidth={1} />
                <rect x={x - bw / 2} y={bodyTop} width={bw} height={Math.max(1, bodyBot - bodyTop)} fill={color} rx={1} />
                <rect x={x - bw / 2} y={H + VH - vh} width={bw} height={vh} fill={color} opacity={0.3} rx={1} />
              </g>
            );
          })}

          {/* MA5 */}
          {showMA5 && ma5.length > 0 && (
            <polyline fill="none" stroke="#f5a623" strokeWidth={1}
              points={ma5.map((v, i) => v !== null ? `${PAD + i * ((W - PAD * 2) / data.length) + ((W - PAD * 2) / data.length) / 2},${PAD + CH * (1 - (v - priceMin) / (priceMax - priceMin))}` : "").filter(Boolean).join(" ")} />
          )}
          {/* MA20 */}
          {showMA20 && ma20.length > 0 && (
            <polyline fill="none" stroke="#c94060" strokeWidth={1}
              points={ma20.map((v, i) => v !== null ? `${PAD + i * ((W - PAD * 2) / data.length) + ((W - PAD * 2) / data.length) / 2},${PAD + CH * (1 - (v - priceMin) / (priceMax - priceMin))}` : "").filter(Boolean).join(" ")} />
          )}
        </svg>
      )}
    </div>
  );
}
