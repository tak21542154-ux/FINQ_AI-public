/**
 * ForceChart — 세력 분석 차트
 * 원본 알파시스템 세력차트 재현
 * 일봉 캔들차트 + 세력매수/매도 강도 바 차트
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { API_BASE } from "@/lib/config";

const BG     = '#231815';
const BG2    = '#1a0f0f';
const BORDER = '#2e1f1f';
const TEXT   = '#ffffff';
const SUB    = '#858b92';
const RED    = '#c94060';
const BLUE   = '#4a9eff';
const GREEN  = '#30D158';
const RED_DK = '#8e0a23';
const GOLD   = '#fff000';
const DIM    = '#4a4a4a';

interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  forceStrength: number; // 양수=매수강도, 음수=매도강도
}

// 초기 빈 상태 — API에서 실데이터 로드

export default function ForceChart() {
  const canvasRef        = useRef<HTMLCanvasElement>(null);
  const forceCanvasRef   = useRef<HTMLCanvasElement>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [stockCode, setStockCode] = useState("005930");
  const [stockName, setStockName] = useState("삼성전자");
  const [threshold, setThreshold] = useState(3.0);
  const [hoverIdx, setHoverIdx]   = useState<number | null>(null);

  // 실데이터 fetch (bridge API)
  const fetchCandles = useCallback(async (code: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/market/force-chart?code=${code}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.candles) && data.candles.length > 0) {
          setCandles(data.candles as Candle[]);
          if (data.name) setStockName(data.name as string);
          return;
        }
      }
    } catch { /* API 실패 */ }
  }, []);

  useEffect(() => {
    fetchCandles(stockCode);
  }, [stockCode, fetchCandles]);

  const buyCount  = candles.filter(c => c.forceStrength >= threshold).length;
  const sellCount = candles.filter(c => c.forceStrength <= -threshold).length;
  const total     = candles.length;

  // 메인 캔들 차트 그리기
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);

    if (candles.length === 0) return;

    const prices = candles.flatMap(c => [c.high, c.low]);
    const pMax   = Math.max(...prices);
    const pMin   = Math.min(...prices);
    const pRange = pMax - pMin || 1;

    const padL   = 8;
    const padR   = 8;
    const padT   = 10;
    const padB   = 20;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const cw     = chartW / candles.length;
    const body   = Math.max(1, cw * 0.6);

    const toY = (p: number) => padT + chartH - ((p - pMin) / pRange) * chartH;

    // 그리드 라인
    ctx.strokeStyle = "#2a1515";
    ctx.lineWidth   = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
    }

    // 세력 마킹 배경
    candles.forEach((c, i) => {
      const x  = padL + cw * i + cw / 2;
      if (Math.abs(c.forceStrength) >= threshold) {
        const color = c.forceStrength > 0 ? "rgba(201,64,96,0.12)" : "rgba(74,158,255,0.12)";
        ctx.fillStyle = color;
        ctx.fillRect(padL + cw * i, padT, cw, chartH);
      }
    });

    // 캔들 그리기
    candles.forEach((c, i) => {
      const x    = padL + cw * i + cw / 2;
      const isUp = c.close >= c.open;

      // 색상: 세력강도에 따라 강조
      const isBuyForce  = c.forceStrength >= threshold;
      const isSellForce = c.forceStrength <= -threshold;

      const bodyColor =
        isBuyForce  ? "#ff4466" :
        isSellForce ? "#2266ff" :
        isUp        ? RED       : BLUE;

      ctx.strokeStyle = bodyColor;
      ctx.lineWidth   = 0.8;

      // 심지
      ctx.beginPath();
      ctx.moveTo(x, toY(c.high));
      ctx.lineTo(x, toY(c.low));
      ctx.stroke();

      // 몸통
      const top = toY(Math.max(c.open, c.close));
      const bot = toY(Math.min(c.open, c.close));
      const bh  = Math.max(1, bot - top);

      ctx.fillStyle = bodyColor;
      ctx.fillRect(x - body / 2, top, body, bh);

      // 호버 강조
      if (hoverIdx === i) {
        ctx.strokeStyle = GOLD;
        ctx.lineWidth   = 1.5;
        ctx.strokeRect(x - body / 2 - 1, top - 1, body + 2, bh + 2);
      }
    });

    // 날짜 레이블 (6개)
    ctx.fillStyle = SUB;
    ctx.font      = "9px monospace";
    ctx.textAlign = "center";
    const step = Math.floor(candles.length / 5);
    for (let i = 0; i < candles.length; i += step) {
      const x = padL + cw * i + cw / 2;
      ctx.fillText(candles[i].date.slice(5), x, H - 4);
    }
  }, [candles, hoverIdx, threshold]);

  // 세력 강도 바 차트
  useEffect(() => {
    const canvas = forceCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);

    const padL  = 8;
    const padR  = 8;
    const padT  = 4;
    const padB  = 4;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const cw     = chartW / candles.length;
    const midY   = padT + chartH / 2;

    // 기준선 (0)
    ctx.strokeStyle = "#444";
    ctx.lineWidth   = 0.5;
    ctx.beginPath();
    ctx.moveTo(padL, midY);
    ctx.lineTo(W - padR, midY);
    ctx.stroke();

    // 임계값 선
    const threshY = (chartH / 2) * (threshold / 10);
    ctx.strokeStyle = "rgba(255,255,0,0.3)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, midY - threshY);
    ctx.lineTo(W - padR, midY - threshY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(padL, midY + threshY);
    ctx.lineTo(W - padR, midY + threshY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 강도 바
    const maxStrength = 10;
    candles.forEach((c, i) => {
      const x  = padL + cw * i;
      const bw = Math.max(1, cw - 1);
      const barH = (Math.abs(c.forceStrength) / maxStrength) * (chartH / 2);

      const isBuy  = c.forceStrength > 0;
      const isOver = Math.abs(c.forceStrength) >= threshold;

      ctx.fillStyle =
        isOver
          ? (isBuy ? "#ff4466" : "#2266ff")
          : (isBuy ? "rgba(201,64,96,0.4)" : "rgba(74,158,255,0.4)");

      if (isBuy) {
        ctx.fillRect(x, midY - barH, bw, barH);
      } else {
        ctx.fillRect(x, midY, bw, barH);
      }

      // 수치 표시 (임계 초과 시)
      if (isOver && i % 5 === 0) {
        ctx.fillStyle = isOver ? (isBuy ? RED : BLUE) : DIM;
        ctx.font      = "7px monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          c.forceStrength.toFixed(1),
          x + bw / 2,
          isBuy ? midY - barH - 2 : midY + barH + 8,
        );
      }
    });
  }, [candles, threshold]);

  return (
    <div style={{
      backgroundColor: BG,
      height: "100%",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    }}>
      {/* 툴바 */}
      <div style={{
        padding: "5px 8px",
        backgroundColor: BG2,
        borderBottom: `1px solid ${BORDER}`,
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "12px", fontWeight: "bold", color: TEXT }}>세력 분석 차트</span>
        <input
          value={stockCode}
          onChange={e => setStockCode(e.target.value)}
          placeholder="종목코드"
          style={{
            width: "70px", padding: "3px 5px", fontSize: "11px",
            backgroundColor: BG, border: `1px solid ${BORDER}`,
            borderRadius: "3px", color: TEXT, outline: "none",
          }}
        />
        <input
          value={stockName}
          onChange={e => setStockName(e.target.value)}
          placeholder="종목명"
          style={{
            width: "80px", padding: "3px 5px", fontSize: "11px",
            backgroundColor: BG, border: `1px solid ${BORDER}`,
            borderRadius: "3px", color: TEXT, outline: "none",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "4px", marginLeft: "auto" }}>
          <span style={{ fontSize: "10px", color: SUB }}>세력 임계</span>
          <input
            type="range"
            min={1} max={8} step={0.5}
            value={threshold}
            onChange={e => setThreshold(parseFloat(e.target.value))}
            style={{ width: "80px", accentColor: RED }}
          />
          <span style={{ fontSize: "11px", color: GOLD, fontFamily: "monospace", minWidth: "32px" }}>
            {threshold.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* 세력 통계 */}
      <div style={{
        padding: "4px 8px",
        backgroundColor: "#180d0d",
        borderBottom: `1px solid ${BORDER}`,
        display: "flex",
        gap: "16px",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "11px", color: RED }}>
          매수강도 {threshold.toFixed(2)}% 이상 <strong>{buyCount}/{total}</strong>
        </span>
        <span style={{ fontSize: "11px", color: BLUE }}>
          매도강도 -{threshold.toFixed(2)}% 이하 <strong>{sellCount}/{total}</strong>
        </span>
        <span style={{ fontSize: "11px", color: SUB, marginLeft: "auto" }}>
          조회기간: 최근 {total}일 ({candles[0]?.date} ~ {candles[candles.length - 1]?.date})
        </span>
      </div>

      {/* 캔들 차트 */}
      <div style={{ flex: 3, position: "relative", overflow: "hidden" }}>
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: "100%", display: "block" }}
          width={900}
          height={300}
          onMouseMove={e => {
            const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
            const x    = e.clientX - rect.left;
            const idx  = Math.floor((x / rect.width) * candles.length);
            setHoverIdx(idx >= 0 && idx < candles.length ? idx : null);
          }}
          onMouseLeave={() => setHoverIdx(null)}
        />
        {hoverIdx !== null && candles[hoverIdx] && (
          <div style={{
            position: "absolute", top: "4px", left: "8px",
            backgroundColor: "rgba(0,0,0,0.8)",
            border: `1px solid ${BORDER}`,
            borderRadius: "4px",
            padding: "4px 8px",
            fontSize: "10px",
            color: TEXT,
            pointerEvents: "none",
          }}>
            <div>{candles[hoverIdx].date}</div>
            <div>시가: {candles[hoverIdx].open.toLocaleString()}</div>
            <div>고가: <span style={{ color: RED }}>{candles[hoverIdx].high.toLocaleString()}</span></div>
            <div>저가: <span style={{ color: BLUE }}>{candles[hoverIdx].low.toLocaleString()}</span></div>
            <div>종가: {candles[hoverIdx].close.toLocaleString()}</div>
            <div style={{ marginTop: "2px", color: candles[hoverIdx].forceStrength > 0 ? RED : BLUE }}>
              세력강도: {candles[hoverIdx].forceStrength > 0 ? "+" : ""}{candles[hoverIdx].forceStrength.toFixed(2)}%
            </div>
          </div>
        )}
      </div>

      {/* 구분선 */}
      <div style={{ height: "1px", backgroundColor: BORDER, flexShrink: 0 }} />

      {/* 세력 강도 바 차트 */}
      <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
        <div style={{ position: "absolute", top: "4px", left: "8px", fontSize: "10px", color: SUB, zIndex: 1 }}>
          세력 강도
        </div>
        <canvas
          ref={forceCanvasRef}
          style={{ width: "100%", height: "100%", display: "block" }}
          width={900}
          height={100}
        />
      </div>

      {/* 범례 */}
      <div style={{
        padding: "3px 8px",
        backgroundColor: BG2,
        borderTop: `1px solid ${BORDER}`,
        display: "flex",
        gap: "12px",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "10px", color: RED }}>■ 세력매수</span>
        <span style={{ fontSize: "10px", color: BLUE }}>■ 세력매도</span>
        <span style={{ fontSize: "10px", color: GOLD }}>--- 임계값({threshold.toFixed(1)}%)</span>
      </div>
    </div>
  );
}
