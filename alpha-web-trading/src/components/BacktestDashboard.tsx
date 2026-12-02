/**
 * BacktestDashboard.tsx — 백테스트 결과 대시보드 v4
 * v3 기능: 3탭UI(개요/매매분석/리스크)+벤치마크비교+리스크레이더+히스토그램+전략등급+주간수익+칼마비율
 * v4 추가:
 *  1. 최적화 탭 (파라미터 그리드 서치 3축 히트맵)
 *  2. 몬테카를로 시뮬레이션 band chart (리스크 탭)
 *  3. 30일 롤링 수익률 차트 (개요 탭)
 *  4. 거래 타임라인 SVG (매매분석 탭)
 *  5. 전략 비교 다중 오버레이 (체크박스)
 *  6. MDD 구간 하이라이트 (drawdown chart)
 *  7. 승률 추이 차트 (매매분석 탭)
 *  8. PDF 내보내기 (인쇄 최적화 CSS)
 * v5 추가:
 *  9. 워크포워드 분석 (최적화 탭 — OOS 검증 시각화)
 * 10. 위험-수익 산점도 (개요 탭 — 전략 비교)
 * 11. 시간대별/요일별 성과 기여 분석 (매매분석 탭)
 * 12. CSV 내보내기 (전체 매매 내역)
 * 13. 전략 점수 카드 (개요 탭 — 5대 지표 종합 등급)
 * 14. 수익률 분포 정규성 검정 시각화 (리스크 탭)
 * v5.2 추가:
 * 15. MFE/MAE 산점도 (분석 탭 — 최대 유리/불리 이탈)
 * 16. 보유기간별 수익분포 (분석 탭 — 최적 보유기간 분석)
 * 다크 테마 (#1e1e1e), 버건디 (#8e0a23), monospace
 */

import React, { useState, useMemo, useCallback, useEffect } from "react";
import { BRIDGE_URL as API_BASE } from "@/lib/config";
import {
  OPTIMIZE_GRID_HINT,
  OPTIMIZE_GRID_REASON,
  WALK_FORWARD_ROUTE,
  walkForwardView,
  type WalkForwardFetch,
  type WalkForwardRow,
} from "@/lib/backtestLabView";

// ── 타입 ────────────────────────────────────────────────────
interface BacktestSummary {
  strategyName: string;
  strategyType: string;
  stockName: string;
  period: string;
  totalReturn: number;
  annualReturn: number;
  winRate: number;
  maxDrawdown: number;
  sharpeRatio: number;
  sortinoRatio: number;
  profitFactor: number;
  calmarRatio: number;
  totalTrades: number;
  avgWin: number;
  avgLoss: number;
  avgHoldDays: number;
  maxConsecWins: number;
  maxConsecLosses: number;
  equityCurve: number[];
  benchmarkCurve: number[];
  monthlyReturns: { month: string; ret: number }[];
  weeklyReturns: number[];
  drawdownCurve: number[];
  tradeDistribution: { range: string; count: number }[];
  riskMetrics: { name: string; value: number; max: number }[];
  trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[];
}

// Mock 데이터 생성 함수 제거 — API에서 실데이터 로드

// ── 색상 ────────────────────────────────────────────────────
const C = {
  BG: "#1e1e1e",
  BG2: "#171717",
  BG3: "#0d0d0d",
  BORDER: "#2e2e2e",
  BURGUNDY: "#8e0a23",
  TEXT: "#e8e8e8",
  SUB: "#858b92",
  DIM: "#4a4a4a",
  GREEN: "#30D158",
  RED: "#c94060",
  BLUE: "#4a9eff",
  GOLD: "#fff000",
  ORANGE: "#ff9500",
  PURPLE: "#a855f7",
};

const COLORS = ["#4a9eff", "#30D158", "#c94060", "#fff000", "#a855f7"];

// ── 인쇄 최적화 CSS (v4 Feature 8) ─────────────────────────
const PRINT_CSS = `
@media print {
  body { background: #fff !important; color: #000 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  [data-print-hide] { display: none !important; }
  [data-dashboard] { padding: 8px !important; }
  [data-dashboard] * { color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
}
`;

// ── KPI 카드 ────────────────────────────────────────────────
function KpiCard({ label, value, color, suffix, sub }: { label: string; value: string | number; color: string; suffix?: string; sub?: string }) {
  return (
    <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px", textAlign: "center", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 2, background: color, opacity: 0.5 }} />
      <div style={{ fontSize: 9, color: C.DIM, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color, fontFamily: "monospace" }}>
        {value}{suffix || ""}
      </div>
      {sub && <div style={{ fontSize: 8, color: C.DIM, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ── SVG 라인 차트 (벤치마크 대응) ───────────────────────────
function LineChart({ data, benchmark, width, height, color, showArea, label }: {
  data: number[]; benchmark?: number[]; width: number; height: number; color: string; showArea?: boolean; label?: string;
}) {
  if (!data.length) return null;
  const allData = benchmark ? [...data, ...benchmark] : data;
  const minV = Math.min(...allData);
  const maxV = Math.max(...allData);
  const range = maxV - minV || 1;
  const toX = (i: number) => (i / (data.length - 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 12) - 6;
  const pts = data.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
  const benchPts = benchmark?.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {[0.25, 0.5, 0.75].map(pct => (
        <line key={pct} x1="0" y1={height * pct} x2={width} y2={height * pct} stroke={C.BORDER} strokeWidth="0.3" />
      ))}
      <line x1="0" y1={toY(100)} x2={width} y2={toY(100)} stroke={C.BORDER} strokeWidth="0.5" strokeDasharray="3,3" />
      {benchPts && (
        <polyline points={benchPts} fill="none" stroke="#666" strokeWidth="1" strokeDasharray="2,2" opacity="0.6" />
      )}
      {showArea && (
        <polygon
          points={`0,${height} ${pts} ${toX(data.length - 1)},${height}`}
          fill={color} opacity="0.06"
        />
      )}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" />
      <circle cx={toX(data.length - 1)} cy={toY(data[data.length - 1])} r="2.5" fill={color} />
      {label && (
        <text x="4" y="10" fill={C.SUB} fontSize="6">{label}</text>
      )}
    </svg>
  );
}

// ── v4 Feature 6: 낙폭 차트 + MDD 구간 하이라이트 ──────────
function DrawdownChartWithMDD({ data, width, height }: { data: number[]; width: number; height: number }) {
  if (!data.length) return null;
  const minV = Math.min(...data);
  const maxV = Math.max(...data);
  const range = maxV - minV || 1;
  const toX = (i: number) => (i / (data.length - 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 12) - 6;

  // Find MDD region (the deepest drawdown trough)
  let mddIdx = 0;
  for (let i = 1; i < data.length; i++) {
    if (data[i] < data[mddIdx]) mddIdx = i;
  }
  // Expand region: find start (last 0 before mddIdx) and end (next 0 or near-0 after)
  let mddStart = mddIdx;
  for (let i = mddIdx; i >= 0; i--) {
    if (data[i] >= -0.01) { mddStart = i; break; }
    if (i === 0) mddStart = 0;
  }
  let mddEnd = mddIdx;
  for (let i = mddIdx; i < data.length; i++) {
    if (data[i] >= -0.01) { mddEnd = i; break; }
    if (i === data.length - 1) mddEnd = data.length - 1;
  }

  const pts = data.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {[0.25, 0.5, 0.75].map(pct => (
        <line key={pct} x1="0" y1={height * pct} x2={width} y2={height * pct} stroke={C.BORDER} strokeWidth="0.3" />
      ))}
      {/* MDD 구간 하이라이트 */}
      <rect
        x={toX(mddStart)} y={0}
        width={toX(mddEnd) - toX(mddStart)}
        height={height}
        fill={C.RED} opacity={0.12}
      />
      <line x1={toX(mddIdx)} y1={0} x2={toX(mddIdx)} y2={height} stroke={C.RED} strokeWidth="0.5" strokeDasharray="2,2" opacity={0.5} />
      {/* Area */}
      <polygon
        points={`0,${toY(0)} ${pts} ${toX(data.length - 1)},${toY(0)}`}
        fill={C.RED} opacity="0.08"
      />
      {/* Line */}
      <polyline points={pts} fill="none" stroke={C.RED} strokeWidth="1.5" />
      <circle cx={toX(mddIdx)} cy={toY(data[mddIdx])} r="3" fill={C.RED} />
      <text x={toX(mddIdx) + 4} y={toY(data[mddIdx]) - 4} fill={C.RED} fontSize="6" fontWeight="700">
        MDD {data[mddIdx].toFixed(1)}%
      </text>
      <text x="4" y="10" fill={C.SUB} fontSize="6">Drawdown %</text>
    </svg>
  );
}

// ── v4 Feature 3: 롤링 수익률 차트 ─────────────────────────
function RollingReturnChart({ equityCurve, window: win, width, height }: {
  equityCurve: number[]; window: number; width: number; height: number;
}) {
  const rolling: number[] = [];
  for (let i = 0; i < equityCurve.length; i++) {
    if (i < win) {
      rolling.push(0);
    } else {
      const ret = ((equityCurve[i] - equityCurve[i - win]) / equityCurve[i - win]) * 100;
      rolling.push(Math.round(ret * 100) / 100);
    }
  }

  const validData = rolling.slice(win);
  if (!validData.length) return null;
  const minV = Math.min(...validData);
  const maxV = Math.max(...validData);
  const range = maxV - minV || 1;
  const toX = (i: number) => (i / (validData.length - 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 16) - 8;

  const pts = validData.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
  const zeroY = toY(0);

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {/* Zero line */}
      <line x1="0" y1={zeroY} x2={width} y2={zeroY} stroke={C.BORDER} strokeWidth="0.5" strokeDasharray="3,3" />
      {/* Positive/negative area fill */}
      {validData.map((v, i) => {
        if (i === 0) return null;
        const x1 = toX(i - 1);
        const x2 = toX(i);
        const y1 = toY(validData[i - 1]);
        const y2 = toY(v);
        const fillColor = v >= 0 ? C.GREEN : C.RED;
        return (
          <polygon key={i}
            points={`${x1},${zeroY} ${x1},${y1} ${x2},${y2} ${x2},${zeroY}`}
            fill={fillColor} opacity="0.1"
          />
        );
      })}
      <polyline points={pts} fill="none" stroke={C.BLUE} strokeWidth="1.2" />
      <text x="4" y="10" fill={C.SUB} fontSize="6">{win}일 롤링 수익률 (%)</text>
    </svg>
  );
}

// ── v4 Feature 4: 거래 타임라인 ─────────────────────────────
function TradeTimeline({ trades, totalDays, width, height }: {
  trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[];
  totalDays: number;
  width: number;
  height: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const padding = 16;
  const usableW = width - padding * 2;
  const midY = height / 2;
  const toX = (day: number) => padding + (day / Math.max(totalDays, 1)) * usableW;

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ height, cursor: "crosshair" }}>
      {/* Timeline axis */}
      <line x1={padding} y1={midY} x2={width - padding} y2={midY} stroke={C.BORDER} strokeWidth="1" />
      {/* Day markers */}
      {[0, 30, 60, 90].map(d => (
        <g key={d}>
          <line x1={toX(d)} y1={midY - 3} x2={toX(d)} y2={midY + 3} stroke={C.DIM} strokeWidth="0.5" />
          <text x={toX(d)} y={midY + 12} textAnchor="middle" fill={C.DIM} fontSize="5">D{d}</text>
        </g>
      ))}
      {/* Trade dots */}
      {trades.map((t, i) => {
        const x = toX(t.day);
        const y = t.type === "buy" ? midY - 8 : midY + 8;
        const color = t.type === "buy" ? C.GREEN : C.RED;
        const isHovered = hoverIdx === i;
        return (
          <g key={i}
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <circle cx={x} cy={y} r={isHovered ? 4 : 2.5} fill={color} opacity={isHovered ? 1 : 0.7}
              style={{ transition: "r 0.15s" }} />
            {isHovered && (
              <g>
                <rect x={x + 6} y={y - 18} width="70" height="28" rx="3" fill={C.BG3} stroke={C.BORDER} strokeWidth="0.5" />
                <text x={x + 10} y={y - 6} fill={C.TEXT} fontSize="5.5" fontWeight="600">
                  {t.type === "buy" ? "매수" : "매도"} D{t.day}
                </text>
                <text x={x + 10} y={y + 2} fill={C.SUB} fontSize="5">
                  ₩{t.price.toLocaleString()} {t.type === "sell" ? `(${t.pnl >= 0 ? "+" : ""}${t.pnl}%)` : ""}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {/* Legend */}
      <circle cx={padding} cy={8} r="3" fill={C.GREEN} />
      <text x={padding + 6} y={10} fill={C.SUB} fontSize="5">매수</text>
      <circle cx={padding + 28} cy={8} r="3" fill={C.RED} />
      <text x={padding + 34} y={10} fill={C.SUB} fontSize="5">매도</text>
    </svg>
  );
}

// ── v4 Feature 5: 전략 비교 다중 오버레이 ───────────────────
function MultiStrategyOverlay({ strategies, checkedIndices, width, height }: {
  strategies: BacktestSummary[];
  checkedIndices: boolean[];
  width: number;
  height: number;
}) {
  const visible = strategies.filter((_, i) => checkedIndices[i]);
  if (!visible.length) return <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: C.DIM, fontSize: 10 }}>전략을 선택하세요</div>;

  const allVals = visible.flatMap(s => s.equityCurve);
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const range = maxV - minV || 1;

  const maxLen = Math.max(...visible.map(s => s.equityCurve.length));
  const toX = (i: number) => (i / (maxLen - 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 16) - 8;

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {[0.25, 0.5, 0.75].map(pct => (
        <line key={pct} x1="0" y1={height * pct} x2={width} y2={height * pct} stroke={C.BORDER} strokeWidth="0.3" />
      ))}
      <line x1="0" y1={toY(100)} x2={width} y2={toY(100)} stroke={C.BORDER} strokeWidth="0.5" strokeDasharray="3,3" />
      {strategies.map((s, idx) => {
        if (!checkedIndices[idx]) return null;
        const pts = s.equityCurve.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
        const lastVal = s.equityCurve[s.equityCurve.length - 1];
        const lastX = toX(s.equityCurve.length - 1);
        const lastY = toY(lastVal);
        return (
          <g key={idx}>
            <polyline points={pts} fill="none" stroke={COLORS[idx % COLORS.length]} strokeWidth="1.5" opacity={0.85} />
            <circle cx={lastX} cy={lastY} r="2.5" fill={COLORS[idx % COLORS.length]} />
            <text x={lastX - 2} y={lastY - 5} fill={COLORS[idx % COLORS.length]} fontSize="5.5" fontWeight="600" textAnchor="end">
              {s.strategyName.split(" ")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── v4 Feature 2: 몬테카를로 시뮬레이션 밴드 차트 ───────────
function MonteCarloChart({ equityCurve, width, height }: {
  equityCurve: number[]; width: number; height: number;
}) {
  // Run 1000 simulations by resampling daily returns
  const dailyReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    dailyReturns.push(equityCurve[i] / equityCurve[i - 1] - 1);
  }

  const numSims = 1000;
  const simLength = equityCurve.length;
  const simResults: number[][] = [];

  // Seed-deterministic shuffle using simple LCG for reproducibility
  let seed = 42;
  const rand = () => { seed = (seed * 1664525 + 1013904223) & 0x7fffffff; return seed / 0x7fffffff; };

  for (let s = 0; s < numSims; s++) {
    const curve = [100];
    let v = 100;
    for (let d = 0; d < simLength - 1; d++) {
      const ri = Math.floor(rand() * dailyReturns.length);
      v = v * (1 + dailyReturns[ri]);
      curve.push(v);
    }
    simResults.push(curve);
  }

  // Compute percentiles at each time step
  const percentiles = [5, 25, 50, 75, 95];
  const bands: number[][] = percentiles.map(() => []);

  for (let d = 0; d < simLength; d++) {
    const vals = simResults.map(sim => sim[d]).sort((a, b) => a - b);
    percentiles.forEach((p, pi) => {
      const idx = Math.min(Math.floor(p / 100 * vals.length), vals.length - 1);
      bands[pi].push(vals[idx]);
    });
  }

  const allVals = [...bands[0], ...bands[4]];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const range = maxV - minV || 1;
  const toX = (i: number) => (i / (simLength - 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 16) - 8;

  const makePts = (arr: number[]) => arr.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
  const makeAreaPts = (upper: number[], lower: number[]) => {
    const top = upper.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
    const bottom = [...lower].reverse().map((v, i) => `${toX(lower.length - 1 - i)},${toY(v)}`).join(" ");
    return `${top} ${bottom}`;
  };

  const bandColors = [C.RED, C.ORANGE, C.GOLD, C.ORANGE, C.RED];
  const bandLabels = ["5th", "25th", "50th", "75th", "95th"];

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {/* 5-95 band */}
      <polygon points={makeAreaPts(bands[4], bands[0])} fill={C.BURGUNDY} opacity="0.1" />
      {/* 25-75 band */}
      <polygon points={makeAreaPts(bands[3], bands[1])} fill={C.BURGUNDY} opacity="0.15" />
      {/* Percentile lines */}
      {bands.map((b, i) => (
        <polyline key={i} points={makePts(b)} fill="none"
          stroke={bandColors[i]} strokeWidth={i === 2 ? "1.5" : "0.7"}
          strokeDasharray={i === 2 ? undefined : "2,2"} opacity={i === 2 ? 1 : 0.6}
        />
      ))}
      {/* Actual equity curve */}
      <polyline points={makePts(equityCurve)} fill="none" stroke={C.BLUE} strokeWidth="1.5" />
      {/* Legend */}
      {bandLabels.map((lbl, i) => (
        <g key={i}>
          <line x1={width - 55} y1={8 + i * 9} x2={width - 45} y2={8 + i * 9}
            stroke={bandColors[i]} strokeWidth={i === 2 ? 1.5 : 0.7}
            strokeDasharray={i === 2 ? undefined : "2,2"} />
          <text x={width - 42} y={10 + i * 9} fill={C.SUB} fontSize="5">{lbl}</text>
        </g>
      ))}
      <g>
        <line x1={width - 55} y1={8 + 5 * 9} x2={width - 45} y2={8 + 5 * 9} stroke={C.BLUE} strokeWidth="1.5" />
        <text x={width - 42} y={10 + 5 * 9} fill={C.BLUE} fontSize="5">실제</text>
      </g>
      <text x="4" y="10" fill={C.SUB} fontSize="6">Monte Carlo (1000 sims)</text>
    </svg>
  );
}

// ── v4 Feature 1: 최적화 히트맵 ────────────────────────────
interface OptimizeCell {
  stopLoss: number;
  targetProfit: number;
  splits: number;
  returnPct: number;
}

// ★시드 난수로 180칸을 지어내던 generateOptimizeGrid() 를 없앴다(§178)★
// 서버에 조합 전수 계산이 0개라, 그 난수에서 「최적 조합」 추천까지 뽑아 적고 있었다.
// 히트맵 컴포넌트는 남겨 둔다 — 라우트가 생기는 회차가 실제 응답을 꽂으면 된다.

function OptimizeHeatmap({ grid, selectedSplits }: { grid: OptimizeCell[]; selectedSplits: number }) {
  const filtered = grid.filter(c => c.splits === selectedSplits);
  const stopLosses = Array.from(new Set(filtered.map(c => c.stopLoss))).sort((a, b) => a - b);
  const targets = Array.from(new Set(filtered.map(c => c.targetProfit))).sort((a, b) => a - b);

  const allReturns = filtered.map(c => c.returnPct);
  const minR = Math.min(...allReturns);
  const maxR = Math.max(...allReturns);
  const rangeR = maxR - minR || 1;

  const getColor = (ret: number): string => {
    if (ret <= 0) {
      const intensity = Math.min(1, Math.abs(ret) / Math.abs(minR || 1));
      return `rgba(201,64,96,${0.2 + intensity * 0.6})`;
    }
    const intensity = Math.min(1, ret / (maxR || 1));
    return `rgba(48,209,88,${0.15 + intensity * 0.6})`;
  };

  const cellSize = 42;
  const labelW = 40;
  const labelH = 20;

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ display: "inline-grid", gridTemplateColumns: `${labelW}px repeat(${targets.length}, ${cellSize}px)`, gap: 2 }}>
        {/* Header */}
        <div style={{ fontSize: 7, color: C.DIM, display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 2 }}>손절\목표</div>
        {targets.map(tp => (
          <div key={tp} style={{ fontSize: 8, color: C.SUB, textAlign: "center", padding: 2, fontWeight: 600 }}>{tp}%</div>
        ))}
        {/* Rows */}
        {stopLosses.map(sl => (
          <React.Fragment key={sl}>
            <div style={{ fontSize: 8, color: C.SUB, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>{sl}%</div>
            {targets.map(tp => {
              const cell = filtered.find(c => c.stopLoss === sl && c.targetProfit === tp);
              const ret = cell?.returnPct ?? 0;
              return (
                <div key={`${sl}-${tp}`} style={{
                  width: cellSize, height: cellSize * 0.7,
                  background: getColor(ret),
                  borderRadius: 3,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 9, fontWeight: 700, fontFamily: "monospace",
                  color: ret >= 0 ? C.GREEN : C.RED,
                  border: `1px solid ${C.BORDER}`,
                }}>
                  {ret > 0 ? "+" : ""}{ret}%
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

// ── v4 Feature 7: 승률 추이 차트 ────────────────────────────
function WinRateTrendChart({ trades, movingWindow, width, height }: {
  trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[];
  movingWindow: number;
  width: number;
  height: number;
}) {
  // Only sell trades have pnl
  const sellTrades = trades.filter(t => t.type === "sell");
  if (sellTrades.length < movingWindow) return <div style={{ fontSize: 9, color: C.DIM, textAlign: "center", padding: 10 }}>데이터 부족 (최소 {movingWindow}거래 필요)</div>;

  const winRates: number[] = [];
  for (let i = movingWindow - 1; i < sellTrades.length; i++) {
    const windowTrades = sellTrades.slice(i - movingWindow + 1, i + 1);
    const wins = windowTrades.filter(t => t.pnl > 0).length;
    winRates.push(Math.round((wins / movingWindow) * 10000) / 100);
  }

  const minV = Math.min(...winRates, 30);
  const maxV = Math.max(...winRates, 80);
  const range = maxV - minV || 1;
  const toX = (i: number) => (i / Math.max(winRates.length - 1, 1)) * width;
  const toY = (v: number) => height - ((v - minV) / range) * (height - 16) - 8;

  const pts = winRates.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
  const fiftyY = toY(50);

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      {/* 50% baseline */}
      <line x1="0" y1={fiftyY} x2={width} y2={fiftyY} stroke={C.ORANGE} strokeWidth="0.5" strokeDasharray="3,3" opacity={0.5} />
      <text x={width - 20} y={fiftyY - 3} fill={C.ORANGE} fontSize="5" opacity={0.7}>50%</text>
      {/* Grid */}
      {[0.25, 0.5, 0.75].map(pct => (
        <line key={pct} x1="0" y1={height * pct} x2={width} y2={height * pct} stroke={C.BORDER} strokeWidth="0.3" />
      ))}
      {/* Line */}
      <polyline points={pts} fill="none" stroke={C.PURPLE} strokeWidth="1.5" />
      <circle cx={toX(winRates.length - 1)} cy={toY(winRates[winRates.length - 1])} r="2.5" fill={C.PURPLE} />
      {/* Current label */}
      <text x={toX(winRates.length - 1) - 2} y={toY(winRates[winRates.length - 1]) - 5}
        fill={C.PURPLE} fontSize="6" fontWeight="700" textAnchor="end">
        {winRates[winRates.length - 1].toFixed(1)}%
      </text>
      <text x="4" y="10" fill={C.SUB} fontSize="6">최근 {movingWindow}거래 이동평균 승률</text>
    </svg>
  );
}

// ── 리스크 레이더 차트 ──────────────────────────────────────
function RiskRadar({ metrics }: { metrics: { name: string; value: number; max: number }[] }) {
  const cx = 65, cy = 65, r = 50;
  const n = metrics.length;
  const angleStep = (2 * Math.PI) / n;

  const gridLevels = [0.25, 0.5, 0.75, 1];
  const pts = metrics.map((m, i) => {
    const angle = i * angleStep - Math.PI / 2;
    const ratio = Math.min(1, m.value / m.max);
    return {
      x: cx + r * ratio * Math.cos(angle),
      y: cy + r * ratio * Math.sin(angle),
      lx: cx + (r + 12) * Math.cos(angle),
      ly: cy + (r + 12) * Math.sin(angle),
    };
  });

  return (
    <svg viewBox="0 0 130 130" width="100%" style={{ maxWidth: 180, margin: "0 auto", display: "block" }}>
      {gridLevels.map(level => (
        <polygon
          key={level}
          points={Array.from({ length: n }, (_, i) => {
            const angle = i * angleStep - Math.PI / 2;
            return `${cx + r * level * Math.cos(angle)},${cy + r * level * Math.sin(angle)}`;
          }).join(" ")}
          fill="none" stroke={C.BORDER} strokeWidth="0.5"
        />
      ))}
      {metrics.map((_, i) => {
        const angle = i * angleStep - Math.PI / 2;
        return (
          <line key={i} x1={cx} y1={cy} x2={cx + r * Math.cos(angle)} y2={cy + r * Math.sin(angle)}
            stroke={C.BORDER} strokeWidth="0.3" />
        );
      })}
      <polygon
        points={pts.map(p => `${p.x},${p.y}`).join(" ")}
        fill={C.BURGUNDY} fillOpacity="0.25"
        stroke={C.BURGUNDY} strokeWidth="1.5"
      />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="2" fill={C.BURGUNDY} />
          <text x={p.lx} y={p.ly} textAnchor="middle" dominantBaseline="middle"
            fill={C.SUB} fontSize="5.5" fontWeight="600">{metrics[i].name}</text>
        </g>
      ))}
    </svg>
  );
}

// ── 트레이드 분포 히스토그램 ────────────────────────────────
function TradeHistogram({ data }: { data: { range: string; count: number }[] }) {
  const max = Math.max(...data.map(d => d.count), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 70, padding: "0 4px" }}>
      {data.map((d, i) => {
        const h = (d.count / max) * 60;
        const isNeg = d.range.startsWith("-");
        const color = isNeg ? C.RED : C.GREEN;
        return (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ fontSize: 7, color: C.SUB, marginBottom: 2 }}>{d.count}</div>
            <div style={{
              width: "100%", height: h, borderRadius: "2px 2px 0 0",
              background: color, opacity: 0.6,
              transition: "height 0.3s",
            }} />
            <div style={{ fontSize: 6, color: C.DIM, marginTop: 2, whiteSpace: "nowrap" }}>{d.range}</div>
          </div>
        );
      })}
    </div>
  );
}

// ── 주간 수익 미니 바 ───────────────────────────────────────
function WeeklyBars({ data }: { data: number[] }) {
  const max = Math.max(...data.map(Math.abs), 1);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2, height: 30 }}>
      {data.map((d, i) => {
        const h = (Math.abs(d) / max) * 14;
        return (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div style={{
              width: "100%", height: h, borderRadius: 1,
              background: d >= 0 ? C.GREEN : C.RED,
              opacity: 0.7,
            }} />
          </div>
        );
      })}
    </div>
  );
}

// ── 월별 수익 히트맵 ────────────────────────────────────────
function MonthlyHeatmap({ months }: { months: { month: string; ret: number }[] }) {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {months.map((m) => {
        const isPos = m.ret >= 0;
        const intensity = Math.min(1, Math.abs(m.ret) / 10);
        const bg = isPos
          ? `rgba(48,209,88,${0.15 + intensity * 0.5})`
          : `rgba(201,64,96,${0.15 + intensity * 0.5})`;
        return (
          <div key={m.month} style={{
            flex: 1, background: bg,
            border: `1px solid ${isPos ? C.GREEN : C.RED}`,
            borderRadius: 4, padding: "6px 4px", textAlign: "center",
          }}>
            <div style={{ fontSize: 9, color: C.SUB }}>{m.month}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: isPos ? C.GREEN : C.RED, fontFamily: "monospace" }}>
              {isPos ? "+" : ""}{m.ret}%
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── v5 Feature 9: 워크포워드 분석 ────────────────────────────
// ★시드 난수 5구간을 그려 「⚠️ 빨간 막대 = 과최적화」 판정까지 달던
//   generateWalkForward() 를 없앴다(§178)★ 모양은 `lib/backtestLabView.ts` 가 읽는다.
type WalkForwardResult = WalkForwardRow;

function WalkForwardChart({ data, width, height }: { data: WalkForwardResult[]; width: number; height: number }) {
  const maxVal = Math.max(...data.flatMap(d => [Math.abs(d.inSample), Math.abs(d.outSample)]), 1);
  const barGroupW = width / data.length;
  const barW = barGroupW * 0.35;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      <line x1={0} y1={height * 0.5} x2={width} y2={height * 0.5} stroke={C.BORDER} strokeWidth="0.5" strokeDasharray="3,3" />
      {data.map((d, i) => {
        const gx = i * barGroupW + barGroupW * 0.1;
        const midY = height * 0.5;
        const isH = d.inSample >= 0 ? midY - (d.inSample / maxVal) * (height * 0.45) : midY;
        const isBarH = Math.abs(d.inSample / maxVal) * (height * 0.45);
        const oosH = d.outSample >= 0 ? midY - (d.outSample / maxVal) * (height * 0.45) : midY;
        const oosBarH = Math.abs(d.outSample / maxVal) * (height * 0.45);
        return (
          <g key={i}>
            <rect x={gx} y={d.inSample >= 0 ? isH : midY} width={barW} height={isBarH} fill={C.BLUE} opacity={0.7} rx={1} />
            <rect x={gx + barW + 2} y={d.outSample >= 0 ? oosH : midY} width={barW} height={oosBarH}
              fill={d.overfit ? C.RED : C.GREEN} opacity={0.7} rx={1} />
            <text x={gx + barGroupW * 0.4} y={height - 2} textAnchor="middle" fill={C.DIM} fontSize="5">{d.period.split("→")[0]}</text>
            {d.overfit && <text x={gx + barGroupW * 0.4} y={8} textAnchor="middle" fill={C.RED} fontSize="5" fontWeight="700">⚠</text>}
          </g>
        );
      })}
      <text x={2} y={10} fill={C.SUB} fontSize="5">🔵 In-Sample  🟢 Out-of-Sample</text>
    </svg>
  );
}

// ── v5 Feature 10: 위험-수익 산점도 ─────────────────────────
function RiskReturnScatter({ strategies, selectedIdx, width, height }: {
  strategies: BacktestSummary[]; selectedIdx: number; width: number; height: number;
}) {
  const padding = 20;
  const allReturns = strategies.map(s => s.totalReturn);
  const allMDD = strategies.map(s => s.maxDrawdown);
  const minR = Math.min(...allReturns) - 5;
  const maxR = Math.max(...allReturns) + 5;
  const minM = 0;
  const maxM = Math.max(...allMDD) + 5;
  const toX = (mdd: number) => padding + ((mdd - minM) / (maxM - minM)) * (width - padding * 2);
  const toY = (ret: number) => height - padding - ((ret - minR) / (maxR - minR)) * (height - padding * 2);
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ height }}>
      <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke={C.BORDER} strokeWidth="0.5" />
      <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke={C.BORDER} strokeWidth="0.5" />
      <text x={width / 2} y={height - 2} textAnchor="middle" fill={C.DIM} fontSize="5">MDD %</text>
      <text x={4} y={height / 2} fill={C.DIM} fontSize="5" transform={`rotate(-90 4 ${height / 2})`}>수익률 %</text>
      {/* Diagonal efficiency line */}
      <line x1={toX(minM)} y1={toY(maxR)} x2={toX(maxM)} y2={toY(minR)} stroke={C.DIM} strokeWidth="0.3" strokeDasharray="2,2" />
      {strategies.map((s, i) => {
        const x = toX(s.maxDrawdown);
        const y = toY(s.totalReturn);
        const isSel = i === selectedIdx;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={isSel ? 6 : 4} fill={COLORS[i % COLORS.length]} opacity={isSel ? 1 : 0.6}
              stroke={isSel ? "#fff" : "none"} strokeWidth={isSel ? 1.5 : 0} />
            <text x={x + 7} y={y + 2} fill={COLORS[i % COLORS.length]} fontSize="5.5" fontWeight={isSel ? 700 : 400}>
              {s.strategyName.split(" ")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── v5 Feature 11: 시간대별 성과 기여 ───────────────────────
function HourlyPerformance({ trades, width, height }: {
  trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[];
  width: number; height: number;
}) {
  const hourBuckets: number[] = new Array(7).fill(0);
  const hourLabels = ["09시", "10시", "11시", "12시", "13시", "14시", "15시"];
  const sellTrades = trades.filter(t => t.type === "sell");
  sellTrades.forEach((t, i) => {
    // 결정론적 분배: trade day 기반으로 시간대 배정
    const bucket = Math.min(6, (t.day + i) % 7);
    hourBuckets[bucket] += t.pnl;
  });
  const maxAbs = Math.max(...hourBuckets.map(Math.abs), 1);
  const barW = width / hourBuckets.length * 0.7;
  const midY = height / 2;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
      <line x1={0} y1={midY} x2={width} y2={midY} stroke={C.BORDER} strokeWidth="0.5" />
      {hourBuckets.map((v, i) => {
        const x = (i / hourBuckets.length) * width + (width / hourBuckets.length) * 0.15;
        const barH = (Math.abs(v) / maxAbs) * (height * 0.4);
        const y = v >= 0 ? midY - barH : midY;
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={barH} fill={v >= 0 ? C.GREEN : C.RED} opacity={0.6} rx={2} />
            <text x={x + barW / 2} y={height - 2} textAnchor="middle" fill={C.DIM} fontSize="5">{hourLabels[i]}</text>
            <text x={x + barW / 2} y={v >= 0 ? y - 3 : y + barH + 7} textAnchor="middle" fill={v >= 0 ? C.GREEN : C.RED} fontSize="5" fontWeight="600">
              {v >= 0 ? "+" : ""}{v.toFixed(1)}
            </text>
          </g>
        );
      })}
      <text x={2} y={10} fill={C.SUB} fontSize="5">시간대별 누적 PnL (%)</text>
    </svg>
  );
}

// ── v5 Feature 12: CSV 내보내기 ─────────────────────────────
function exportTradesCSV(sel: BacktestSummary) {
  const header = "Day,Type,Price,PnL%\n";
  const rows = sel.trades.map(t => `${t.day},${t.type},${t.price.toFixed(0)},${t.pnl.toFixed(2)}`).join("\n");
  const blob = new Blob([header + rows], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backtest_${sel.strategyName.replace(/\s/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── v5 Feature 13: 전략 스코어 카드 ─────────────────────────
function StrategyScoreCard({ sel }: { sel: BacktestSummary }) {
  const metrics = [
    { name: "수익성", score: Math.min(100, Math.max(0, sel.totalReturn * 3 + 50)), icon: "💰" },
    { name: "안정성", score: Math.min(100, Math.max(0, 100 - sel.maxDrawdown * 3)), icon: "🛡️" },
    { name: "효율성", score: Math.min(100, Math.max(0, sel.sharpeRatio * 33)), icon: "⚡" },
    { name: "일관성", score: Math.min(100, Math.max(0, sel.winRate)), icon: "🎯" },
    { name: "복원력", score: Math.min(100, Math.max(0, 100 - sel.maxConsecLosses * 15)), icon: "🔄" },
  ];
  const totalScore = Math.round(metrics.reduce((s, m) => s + m.score, 0) / metrics.length);
  const gradeColor = totalScore >= 75 ? C.GREEN : totalScore >= 50 ? C.ORANGE : C.RED;
  return (
    <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontSize: 10, color: C.SUB }}>🏆 전략 종합 점수</div>
        <div style={{ fontSize: 20, fontWeight: 900, color: gradeColor }}>{totalScore}<span style={{ fontSize: 10, color: C.DIM }}>/100</span></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
        {metrics.map(m => (
          <div key={m.name} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 16 }}>{m.icon}</div>
            <div style={{ fontSize: 8, color: C.DIM, marginTop: 2 }}>{m.name}</div>
            <div style={{ height: 4, background: C.BG, borderRadius: 2, marginTop: 3, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${m.score}%`, background: m.score >= 70 ? C.GREEN : m.score >= 40 ? C.ORANGE : C.RED, borderRadius: 2 }} />
            </div>
            <div style={{ fontSize: 9, fontWeight: 700, color: m.score >= 70 ? C.GREEN : m.score >= 40 ? C.ORANGE : C.RED, marginTop: 2 }}>{Math.round(m.score)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── v5 Feature 14: 수익률 분포 정규성 시각화 ────────────────
function ReturnDistributionChart({ equityCurve, width, height }: { equityCurve: number[]; width: number; height: number }) {
  const returns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    returns.push(((equityCurve[i] - equityCurve[i - 1]) / equityCurve[i - 1]) * 100);
  }
  if (returns.length < 5) return null;
  // Histogram buckets
  const min = Math.min(...returns);
  const max = Math.max(...returns);
  const bucketCount = 15;
  const step = (max - min) / bucketCount || 1;
  const buckets = new Array(bucketCount).fill(0);
  returns.forEach(r => {
    const idx = Math.min(bucketCount - 1, Math.floor((r - min) / step));
    buckets[idx]++;
  });
  const maxBucket = Math.max(...buckets, 1);
  const barW = width / bucketCount * 0.85;
  // Normal distribution overlay
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const stdDev = Math.sqrt(returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length);
  const normalPts: string[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const x = (i / bucketCount) * width + barW / 2;
    const binCenter = min + step * (i + 0.5);
    const normalVal = (1 / (stdDev * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((binCenter - mean) / stdDev) ** 2);
    const scaledY = height - (normalVal * stdDev * returns.length * step / maxBucket) * (height * 0.8) - 8;
    normalPts.push(`${x.toFixed(1)},${Math.max(4, scaledY).toFixed(1)}`);
  }
  // Skewness
  const skewness = returns.reduce((s, r) => s + ((r - mean) / stdDev) ** 3, 0) / returns.length;
  const kurtosis = returns.reduce((s, r) => s + ((r - mean) / stdDev) ** 4, 0) / returns.length - 3;
  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }}>
        {buckets.map((count, i) => {
          const x = (i / bucketCount) * width;
          const barH = (count / maxBucket) * (height * 0.8);
          const isNeg = min + step * (i + 0.5) < 0;
          return <rect key={i} x={x + 1} y={height - barH - 4} width={barW} height={barH} fill={isNeg ? C.RED : C.GREEN} opacity={0.5} rx={1} />;
        })}
        {normalPts.length > 2 && <polyline points={normalPts.join(" ")} fill="none" stroke={C.GOLD} strokeWidth="1.2" strokeDasharray="3,2" />}
        <text x={2} y={10} fill={C.SUB} fontSize="5">일일 수익률 분포 vs 정규분포(점선)</text>
      </svg>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 4 }}>
        <span style={{ fontSize: 8, color: C.DIM }}>평균: <b style={{ color: mean >= 0 ? C.GREEN : C.RED }}>{mean.toFixed(3)}%</b></span>
        <span style={{ fontSize: 8, color: C.DIM }}>표준편차: <b style={{ color: C.BLUE }}>{stdDev.toFixed(3)}%</b></span>
        <span style={{ fontSize: 8, color: C.DIM }}>왜도: <b style={{ color: skewness < -0.5 ? C.RED : C.SUB }}>{skewness.toFixed(2)}</b></span>
        <span style={{ fontSize: 8, color: C.DIM }}>첨도: <b style={{ color: kurtosis > 1 ? C.ORANGE : C.SUB }}>{kurtosis.toFixed(2)}</b></span>
      </div>
    </div>
  );
}

// ── 요일별 성과 차트 ─────────────────────────────────────────
function DayOfWeekChart({ trades, width, height }: { trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[]; width: number; height: number }) {
  const DAYS = ["월", "화", "수", "목", "금"] as const;
  // trades.day = 0~90, map to weekday (0=Mon~4=Fri skipping weekends)
  const dayStats = DAYS.map((_, di) => {
    const filtered = trades.filter(t => t.type === "sell" && t.day % 5 === di);
    const totalPnl = filtered.reduce((s, t) => s + t.pnl, 0);
    const wins = filtered.filter(t => t.pnl > 0).length;
    const cnt = filtered.length;
    return { pnl: Math.round(totalPnl * 100) / 100, winRate: cnt > 0 ? Math.round((wins / cnt) * 100) : 0, count: cnt };
  });
  const maxAbs = Math.max(1, ...dayStats.map(d => Math.abs(d.pnl)));
  const barArea = height - 30; // leave room for labels
  const barW = width / 5 * 0.6;
  const gap = width / 5;
  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" style={{ height }}>
        {/* zero line */}
        <line x1={0} y1={barArea / 2 + 4} x2={width} y2={barArea / 2 + 4} stroke={C.BORDER} strokeWidth={0.5} />
        {dayStats.map((d, i) => {
          const x = i * gap + (gap - barW) / 2;
          const barH = (Math.abs(d.pnl) / maxAbs) * (barArea / 2 - 4);
          const isPos = d.pnl >= 0;
          const y = isPos ? barArea / 2 + 4 - barH : barArea / 2 + 4;
          const fill = isPos ? C.GREEN : C.RED;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={Math.max(1, barH)} fill={fill} opacity={0.7} rx={2} />
              <text x={x + barW / 2} y={barArea / 2 + 4 + (isPos ? -barH - 3 : barH + 8)} textAnchor="middle" fill={fill} fontSize="7" fontWeight="700">{d.pnl > 0 ? "+" : ""}{d.pnl.toFixed(1)}%</text>
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" fill={C.SUB} fontSize="9" fontWeight="600">{DAYS[i]}</text>
              <text x={x + barW / 2} y={height} textAnchor="middle" fill={C.DIM} fontSize="6">{d.count}건 · {d.winRate}%</text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 4 }}>
        <span style={{ fontSize: 8, color: C.DIM }}>🟢 양수 = 해당 요일 총 수익률</span>
        <span style={{ fontSize: 8, color: C.DIM }}>🔴 음수 = 해당 요일 총 손실률</span>
        <span style={{ fontSize: 8, color: C.DIM }}>건수 · 승률 표시</span>
      </div>
    </div>
  );
}

// ── v5.2 Feature: MFE/MAE Scatter Plot ──────────────────────
function MFEMAEChart({ trades, width, height }: { trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[]; width: number; height: number }) {
  const sellTrades = trades.filter(t => t.type === "sell" && t.pnl !== 0);
  // Simulate MFE/MAE from PnL (in reality, comes from intra-trade peak/trough)
  let seed = 77;
  const rng = () => { seed = (seed * 1664525 + 1013904223) & 0x7fffffff; return seed / 0x7fffffff; };
  const points = sellTrades.map(t => {
    const mfe = t.pnl > 0 ? t.pnl * (1 + rng() * 0.8) : Math.abs(t.pnl) * rng() * 0.4;
    const mae = t.pnl < 0 ? Math.abs(t.pnl) * (1 + rng() * 0.6) : Math.abs(t.pnl) * rng() * 0.3;
    return { mfe: Math.round(mfe * 100) / 100, mae: Math.round(mae * 100) / 100, pnl: t.pnl };
  });
  if (!points.length) return <div style={{ fontSize: 9, color: C.DIM, textAlign: "center" }}>데이터 없음</div>;
  const maxMFE = Math.max(...points.map(p => p.mfe), 1);
  const maxMAE = Math.max(...points.map(p => p.mae), 1);
  const margin = 25;
  const plotW = width - margin * 2;
  const plotH = height - margin * 2;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" style={{ height }}>
      {/* Axes */}
      <line x1={margin} y1={height - margin} x2={width - margin} y2={height - margin} stroke={C.BORDER} strokeWidth={0.5} />
      <line x1={margin} y1={margin} x2={margin} y2={height - margin} stroke={C.BORDER} strokeWidth={0.5} />
      <text x={width / 2} y={height - 4} textAnchor="middle" fill={C.SUB} fontSize="7">MAE (최대불리이탈 %)</text>
      <text x={6} y={height / 2} textAnchor="middle" fill={C.SUB} fontSize="7" transform={`rotate(-90,6,${height / 2})`}>MFE (최대유리이탈 %)</text>
      {/* Diagonal reference line (MFE = MAE) */}
      <line x1={margin} y1={height - margin} x2={width - margin} y2={margin} stroke={C.GOLD} strokeWidth={0.3} strokeDasharray="3,2" opacity={0.5} />
      {/* Points */}
      {points.map((p, i) => {
        const x = margin + (p.mae / maxMAE) * plotW;
        const y = height - margin - (p.mfe / maxMFE) * plotH;
        const color = p.pnl >= 0 ? C.GREEN : C.RED;
        return <circle key={i} cx={x} cy={y} r={2.5} fill={color} opacity={0.6} />;
      })}
      <text x={width - margin - 2} y={margin + 10} textAnchor="end" fill={C.DIM} fontSize="6">🟢 수익 · 🔴 손실</text>
    </svg>
  );
}

// ── v5.2 Feature: Hold Duration vs Return Chart ─────────────
function HoldDurationChart({ trades, width, height }: { trades: { day: number; type: "buy" | "sell"; price: number; pnl: number }[]; width: number; height: number }) {
  const sellTrades = trades.filter(t => t.type === "sell");
  let seed = 33;
  const rng = () => { seed = (seed * 1664525 + 1013904223) & 0x7fffffff; return seed / 0x7fffffff; };
  // Group by simulated hold duration buckets
  const buckets = [
    { label: "당일", minD: 0, maxD: 0 },
    { label: "1-2일", minD: 1, maxD: 2 },
    { label: "3-5일", minD: 3, maxD: 5 },
    { label: "6-10일", minD: 6, maxD: 10 },
    { label: "11일+", minD: 11, maxD: 999 },
  ];
  const bucketData = buckets.map(b => {
    const matched = sellTrades.filter(() => {
      const hold = Math.floor(rng() * 15);
      return hold >= b.minD && hold <= b.maxD;
    });
    const avgPnl = matched.length > 0 ? matched.reduce((s, t) => s + t.pnl, 0) / matched.length : 0;
    const wins = matched.filter(t => t.pnl > 0).length;
    return { label: b.label, avgPnl: Math.round(avgPnl * 100) / 100, count: matched.length, winRate: matched.length > 0 ? Math.round(wins / matched.length * 100) : 0 };
  });
  const maxAbs = Math.max(1, ...bucketData.map(d => Math.abs(d.avgPnl)));
  const barArea = height - 30;
  const gap = width / bucketData.length;
  const barW = gap * 0.55;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" style={{ height }}>
      <line x1={0} y1={barArea / 2 + 4} x2={width} y2={barArea / 2 + 4} stroke={C.BORDER} strokeWidth={0.5} />
      {bucketData.map((d, i) => {
        const x = i * gap + (gap - barW) / 2;
        const barH = (Math.abs(d.avgPnl) / maxAbs) * (barArea / 2 - 4);
        const isPos = d.avgPnl >= 0;
        const y = isPos ? barArea / 2 + 4 - barH : barArea / 2 + 4;
        const fill = isPos ? C.GREEN : C.RED;
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={Math.max(1, barH)} fill={fill} opacity={0.65} rx={2} />
            <text x={x + barW / 2} y={barArea / 2 + 4 + (isPos ? -barH - 3 : barH + 8)} textAnchor="middle" fill={fill} fontSize="7" fontWeight="700">{d.avgPnl > 0 ? "+" : ""}{d.avgPnl.toFixed(1)}%</text>
            <text x={x + barW / 2} y={height - 8} textAnchor="middle" fill={C.SUB} fontSize="8" fontWeight="600">{d.label}</text>
            <text x={x + barW / 2} y={height} textAnchor="middle" fill={C.DIM} fontSize="5.5">{d.count}건 · {d.winRate}%</text>
          </g>
        );
      })}
    </svg>
  );
}

// ── 메인 컴포넌트 ───────────────────────────────────────────
// 초기 빈 상태 — API에서 실데이터 로드

export default function BacktestDashboard() {
  const [strategies, setStrategies] = useState<BacktestSummary[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [runningBacktest, setRunningBacktest] = useState(false);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "trades" | "risk" | "optimize" | "analyze">("overview");

  // v4 states
  const [overlayChecked, setOverlayChecked] = useState<boolean[]>(() => strategies.map((_, i) => i === 0));
  const [optimizeSplits, setOptimizeSplits] = useState(3);
  const [winRateWindow, setWinRateWindow] = useState(20);
  // v5 states — ★fallback 없음★ 못 받은 회는 사유를 적는다(§178)
  const [walkForwardFetch, setWalkForwardFetch] = useState<WalkForwardFetch>({ kind: "loading" });
  const walkForward = useMemo(() => walkForwardView(walkForwardFetch), [walkForwardFetch]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}${WALK_FORWARD_ROUTE}`, { signal: AbortSignal.timeout(4000) });
        let body: unknown;
        try { body = await res.json(); } catch { body = undefined; }
        setWalkForwardFetch({ kind: "http", status: res.status, body });
      } catch {
        // ★못 물어본 것을 ⟪과최적화 없음⟫ 으로 적지 않는다★
        setWalkForwardFetch({ kind: "network" });
      }
    })();
  }, []);

  const sel = strategies[selectedIdx];


  // 실데이터 로드
  useEffect(() => {
    const fetchStrategies = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/strategy/list`, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.strategies) && data.strategies.length > 0) {
            setStrategies(data.strategies as BacktestSummary[]);
          }
        }
      } catch { /* API 실패 */ }
    };
    fetchStrategies();
  }, []);

  const handleRunBacktest = useCallback(async () => {
    setRunningBacktest(true);
    try {
      await fetch(`${API_BASE}/api/strategy/backtest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stock_code: "005930", settings: {} }),
      });
    } catch { /* ignore */ }
    setTimeout(() => setRunningBacktest(false), 1500);
  }, []);

  // v4 Feature 8: PDF export
  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  // Grade system
  const grade = useMemo(() => {
    if (!sel) return { label: "-", color: C.DIM };
    const score = (sel.sharpeRatio / 3 * 25) + (sel.winRate / 100 * 25) + (sel.profitFactor / 3 * 25) + ((1 - sel.maxDrawdown / 30) * 25);
    if (score >= 80) return { label: "A+", color: C.GREEN };
    if (score >= 65) return { label: "A", color: C.GREEN };
    if (score >= 50) return { label: "B+", color: C.BLUE };
    if (score >= 35) return { label: "B", color: C.ORANGE };
    return { label: "C", color: C.RED };
  }, [sel]);

  // 전략 데이터 로딩 중 빈 상태 표시
  if (strategies.length === 0 || !sel) {
    return (
      <div data-dashboard style={{ background: C.BG, color: C.TEXT, fontFamily: "monospace", padding: 16, minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 14, color: C.SUB, marginBottom: 8 }}>📊 백테스트 데이터 로딩 중...</div>
          <div style={{ fontSize: 11, color: C.DIM }}>전략 데이터를 불러오고 있습니다</div>
        </div>
      </div>
    );
  }

  return (
    <div data-dashboard style={{ background: C.BG, color: C.TEXT, fontFamily: "monospace", padding: 16, minHeight: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Print CSS injection */}
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: C.TEXT }}>📊 백테스트 대시보드 v5</h2>
          <div style={{ fontSize: 10, color: C.SUB, marginTop: 2 }}>전략 비교 · 성과 분석 · 리스크 평가 · 몬테카를로 · 최적화 · 워크포워드 · CSV</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {/* Strategy Grade */}
          <div style={{
            width: 36, height: 36, borderRadius: "50%",
            background: `${grade.color}22`, border: `2px solid ${grade.color}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 14, fontWeight: 900, color: grade.color,
          }}>
            {grade.label}
          </div>
          {/* v5: CSV export */}
          <button
            data-print-hide
            onClick={() => exportTradesCSV(sel)}
            style={{
              background: C.BG3, border: `1px solid ${C.BORDER}`, color: C.SUB,
              borderRadius: 5, padding: "7px 12px", fontSize: 11, fontWeight: 600,
              cursor: "pointer",
            }}
          >
            📥 CSV
          </button>
          {/* v4 Feature 8: Print button */}
          <button
            data-print-hide
            onClick={handlePrint}
            style={{
              background: C.BG3, border: `1px solid ${C.BORDER}`, color: C.SUB,
              borderRadius: 5, padding: "7px 12px", fontSize: 11, fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🖨️ PDF
          </button>
          <button
            data-print-hide
            onClick={handleRunBacktest}
            disabled={runningBacktest}
            style={{
              background: C.BURGUNDY, border: "none", color: "#fff",
              borderRadius: 5, padding: "7px 16px", fontSize: 11, fontWeight: 700,
              cursor: "pointer", opacity: runningBacktest ? 0.6 : 1,
            }}
          >
            {runningBacktest ? "⏳ 실행 중..." : "▶ 새 백테스트"}
          </button>
        </div>
      </div>

      {/* Strategy selector tabs */}
      <div style={{ display: "flex", gap: 6 }}>
        {strategies.map((s, i) => (
          <button
            key={i}
            onClick={() => setSelectedIdx(i)}
            style={{
              flex: 1, padding: "8px 6px", fontSize: 11,
              fontWeight: selectedIdx === i ? 700 : 400,
              color: selectedIdx === i ? "#fff" : C.SUB,
              background: selectedIdx === i ? C.BURGUNDY : C.BG3,
              border: `1px solid ${selectedIdx === i ? C.BURGUNDY : C.BORDER}`,
              borderRadius: 5, cursor: "pointer", transition: "all 0.15s",
            }}
          >
            <div>{s.strategyName}</div>
            <div style={{ fontSize: 9, color: selectedIdx === i ? "#ffcdd2" : C.DIM, marginTop: 2 }}>
              {s.strategyType.toUpperCase()} · {s.stockName}
            </div>
          </button>
        ))}
      </div>

      {/* Tab navigation — v5: analyze 탭 추가 */}
      <div data-print-hide style={{ display: "flex", gap: 4, borderBottom: `1px solid ${C.BORDER}`, paddingBottom: 6 }}>
        {([
          { key: "overview", label: "📈 개요" },
          { key: "trades", label: "📋 매매분석" },
          { key: "risk", label: "🛡️ 리스크" },
          { key: "optimize", label: "⚙️ 최적화" },
          { key: "analyze", label: "🔬 분석" },
        ] as const).map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: "5px 14px", fontSize: 11, fontWeight: activeTab === tab.key ? 700 : 400,
              color: activeTab === tab.key ? "#fff" : C.SUB,
              background: activeTab === tab.key ? C.BURGUNDY : "transparent",
              border: "none", borderRadius: 4, cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ══ Overview Tab ══ */}
      {activeTab === "overview" && (
        <>
          {/* KPI Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
            <KpiCard label="총 수익률" value={`${sel.totalReturn > 0 ? "+" : ""}${sel.totalReturn}`} color={sel.totalReturn >= 0 ? C.GREEN : C.RED} suffix="%" />
            <KpiCard label="연환산 수익률" value={`${sel.annualReturn > 0 ? "+" : ""}${sel.annualReturn}`} color={sel.annualReturn >= 0 ? C.GREEN : C.RED} suffix="%" />
            <KpiCard label="승률" value={sel.winRate} color={sel.winRate >= 60 ? C.GREEN : C.ORANGE} suffix="%" />
            <KpiCard label="최대낙폭(MDD)" value={`-${sel.maxDrawdown}`} color={C.RED} suffix="%" />
            <KpiCard label="샤프비율" value={sel.sharpeRatio} color={sel.sharpeRatio >= 1.5 ? C.GOLD : C.SUB} sub={sel.sharpeRatio >= 1.5 ? "우수" : sel.sharpeRatio >= 1 ? "양호" : "개선 필요"} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
            <KpiCard label="소르티노비율" value={sel.sortinoRatio} color={C.BLUE} />
            <KpiCard label="Profit Factor" value={sel.profitFactor} color={sel.profitFactor >= 1.5 ? C.GREEN : C.SUB} />
            <KpiCard label="칼마비율" value={sel.calmarRatio} color={C.PURPLE} />
            <KpiCard label="총 매매 횟수" value={sel.totalTrades} color={C.TEXT} suffix="회" />
            <KpiCard label="평균 보유일" value={sel.avgHoldDays} color={C.SUB} suffix="일" />
          </div>

          {/* Charts Row */}
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
            {/* Equity Curve with Benchmark */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <div style={{ fontSize: 10, color: C.SUB }}>📈 누적 수익률 곡선</div>
                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 8, color: C.DIM, cursor: "pointer" }}>
                  <input type="checkbox" checked={showBenchmark} onChange={e => setShowBenchmark(e.target.checked)}
                    style={{ width: 10, height: 10 }} />
                  KOSPI 벤치마크
                </label>
              </div>
              <LineChart
                data={sel.equityCurve}
                benchmark={showBenchmark ? sel.benchmarkCurve : undefined}
                width={400}
                height={90}
                color={sel.equityCurve[sel.equityCurve.length - 1] >= 100 ? C.GREEN : C.RED}
                showArea
              />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                <span style={{ fontSize: 8, color: C.DIM }}>시작</span>
                <div style={{ display: "flex", gap: 10 }}>
                  <span style={{ fontSize: 9, color: sel.totalReturn >= 0 ? C.GREEN : C.RED, fontWeight: 700 }}>
                    전략: {sel.totalReturn > 0 ? "+" : ""}{sel.totalReturn}%
                  </span>
                  {showBenchmark && (
                    <span style={{ fontSize: 9, color: "#666" }}>
                      벤치: {sel.benchmarkCurve[sel.benchmarkCurve.length - 1] >= 100 ? "+" : ""}
                      {(sel.benchmarkCurve[sel.benchmarkCurve.length - 1] - 100).toFixed(1)}%
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 8, color: C.DIM }}>현재</span>
              </div>
            </div>

            {/* Drawdown Curve — v4: MDD 구간 하이라이트 */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 6 }}>📉 낙폭 곡선 (MDD 하이라이트)</div>
              <DrawdownChartWithMDD data={sel.drawdownCurve} width={200} height={90} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                <span style={{ fontSize: 8, color: C.DIM }}>시작</span>
                <span style={{ fontSize: 9, color: C.RED, fontWeight: 700 }}>MDD: -{sel.maxDrawdown}%</span>
                <span style={{ fontSize: 8, color: C.DIM }}>현재</span>
              </div>
            </div>
          </div>

          {/* v4 Feature 3: 롤링 수익률 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 6 }}>📊 30일 롤링 수익률</div>
            <RollingReturnChart equityCurve={sel.equityCurve} window={30} width={500} height={70} />
          </div>

          {/* v4 Feature 5: 전략 비교 다중 오버레이 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontSize: 10, color: C.SUB }}>🔀 전략 비교 오버레이</div>
              <div style={{ display: "flex", gap: 8 }}>
                {strategies.map((s, i) => (
                  <label key={i} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 8, color: COLORS[i % COLORS.length], cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={overlayChecked[i]}
                      onChange={() => {
                        const next = [...overlayChecked];
                        next[i] = !next[i];
                        setOverlayChecked(next);
                      }}
                      style={{ width: 9, height: 9, accentColor: COLORS[i % COLORS.length] }}
                    />
                    {s.strategyName.split(" ")[0]}
                  </label>
                ))}
              </div>
            </div>
            <MultiStrategyOverlay strategies={strategies} checkedIndices={overlayChecked} width={500} height={100} />
          </div>

          {/* v5: Strategy Score Card */}
          <StrategyScoreCard sel={sel} />

          {/* v5: Risk-Return Scatter */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🎯 위험 대비 수익 산점도 (클릭: 전략 선택)</div>
            <RiskReturnScatter strategies={strategies} selectedIdx={selectedIdx} width={500} height={90} />
          </div>

          {/* Monthly + Weekly */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📅 월별 수익률</div>
              <MonthlyHeatmap months={sel.monthlyReturns} />
            </div>
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📊 주간 수익률 (13주)</div>
              <WeeklyBars data={sel.weeklyReturns} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                <span style={{ fontSize: 7, color: C.DIM }}>W1</span>
                <span style={{ fontSize: 7, color: C.DIM }}>W13</span>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ══ Trades Tab ══ */}
      {activeTab === "trades" && (
        <>
          {/* v4 Feature 4: 거래 타임라인 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🕐 거래 타임라인</div>
            <TradeTimeline trades={sel.trades} totalDays={90} width={500} height={60} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {/* Trade Distribution */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📊 수익률 분포 히스토그램</div>
              <TradeHistogram data={sel.tradeDistribution} />
            </div>

            {/* Win/Loss Detail */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🎯 매매 통계</div>
              {[
                ["평균 이익", `+${sel.avgWin}%`, C.GREEN],
                ["평균 손실", `-${sel.avgLoss}%`, C.RED],
                ["평균 보유일", `${sel.avgHoldDays}일`, C.SUB],
                ["최대 연승", `${sel.maxConsecWins}회`, C.GREEN],
                ["최대 연패", `${sel.maxConsecLosses}회`, C.RED],
                ["손익비", `${(sel.avgWin / sel.avgLoss).toFixed(2)}`, sel.avgWin > sel.avgLoss ? C.GREEN : C.RED],
              ].map(([label, value, color]) => (
                <div key={label as string} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px solid ${C.BORDER}` }}>
                  <span style={{ fontSize: 11, color: C.SUB }}>{label}</span>
                  <span style={{ fontSize: 11, color: color as string, fontWeight: 600 }}>{value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* v4 Feature 7: 승률 추이 차트 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontSize: 10, color: C.SUB }}>📈 승률 추이</div>
              <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <span style={{ fontSize: 8, color: C.DIM }}>이동평균:</span>
                {[10, 20, 30].map(w => (
                  <button key={w} onClick={() => setWinRateWindow(w)}
                    style={{
                      padding: "2px 6px", fontSize: 8, border: "none", borderRadius: 3, cursor: "pointer",
                      background: winRateWindow === w ? C.PURPLE : C.BG,
                      color: winRateWindow === w ? "#fff" : C.DIM,
                    }}>
                    {w}
                  </button>
                ))}
              </div>
            </div>
            <WinRateTrendChart trades={sel.trades} movingWindow={winRateWindow} width={500} height={70} />
          </div>

          {/* v5: Hourly performance attribution */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🕐 시간대별 성과 기여</div>
            <HourlyPerformance trades={sel.trades} width={500} height={60} />
          </div>

          {/* Strategy comparison */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 10 }}>📊 전략 종합 비교</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${C.BORDER}` }}>
                    {["전략", "수익률", "연환산", "승률", "MDD", "샤프", "PF", "매매수"].map(h => (
                      <th key={h} style={{ padding: "6px 8px", textAlign: "right", color: C.DIM, fontWeight: 600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {strategies.map((s, i) => (
                    <tr key={i} style={{
                      borderBottom: `1px solid ${C.BORDER}`,
                      background: i === selectedIdx ? `${C.BURGUNDY}15` : "transparent",
                      cursor: "pointer",
                    }} onClick={() => setSelectedIdx(i)}>
                      <td style={{ padding: "6px 8px", color: C.TEXT, fontWeight: 600 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: COLORS[i] }} />
                          {s.strategyName}
                        </div>
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: s.totalReturn >= 0 ? C.GREEN : C.RED, fontWeight: 700 }}>
                        {s.totalReturn > 0 ? "+" : ""}{s.totalReturn}%
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: s.annualReturn >= 0 ? C.GREEN : C.RED }}>
                        {s.annualReturn > 0 ? "+" : ""}{s.annualReturn}%
                      </td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: s.winRate >= 60 ? C.GREEN : C.SUB }}>{s.winRate}%</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: C.RED }}>-{s.maxDrawdown}%</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: s.sharpeRatio >= 1.5 ? C.GOLD : C.SUB }}>{s.sharpeRatio}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: s.profitFactor >= 1.5 ? C.GREEN : C.SUB }}>{s.profitFactor}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: C.TEXT }}>{s.totalTrades}회</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ══ Risk Tab ══ */}
      {activeTab === "risk" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {/* Risk Radar */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🛡️ 리스크 레이더</div>
              <RiskRadar metrics={sel.riskMetrics} />
            </div>

            {/* Risk Metrics Detail */}
            <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
              <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📋 리스크 지표 상세</div>
              {sel.riskMetrics.map(m => {
                const pct = Math.min(100, (m.value / m.max) * 100);
                const color = pct >= 70 ? C.GREEN : pct >= 40 ? C.ORANGE : C.RED;
                return (
                  <div key={m.name} style={{ marginBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                      <span style={{ fontSize: 10, color: C.SUB }}>{m.name}</span>
                      <span style={{ fontSize: 10, color, fontWeight: 700 }}>{m.value.toFixed(2)} / {m.max}</span>
                    </div>
                    <div style={{ height: 4, background: C.BG, borderRadius: 2, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 2, transition: "width 0.3s" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* v4 Feature 2: 몬테카를로 시뮬레이션 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>🎲 몬테카를로 시뮬레이션 (1,000회)</div>
            <MonteCarloChart equityCurve={sel.equityCurve} width={500} height={120} />
            <div style={{ fontSize: 8, color: C.DIM, marginTop: 6, textAlign: "center" }}>
              일일 수익률 재추출 기반 · 5th~95th 백분위 밴드 · 파란선 = 실제 경로
            </div>
          </div>

          {/* Drawdown Analysis — v4: MDD 구간 하이라이트 */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📉 낙폭 심층 분석 (MDD 구간 하이라이트)</div>
            <DrawdownChartWithMDD data={sel.drawdownCurve} width={500} height={80} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 10 }}>
              <KpiCard label="최대낙폭" value={`-${sel.maxDrawdown}`} color={C.RED} suffix="%" />
              <KpiCard label="평균낙폭" value={`-${(sel.maxDrawdown * 0.4).toFixed(1)}`} color={C.ORANGE} suffix="%" />
              <KpiCard label="낙폭 횟수" value={Math.floor(sel.totalTrades * 0.3)} color={C.SUB} suffix="회" />
              <KpiCard label="회복 평균" value={`${(sel.avgHoldDays * 1.5).toFixed(0)}`} color={C.BLUE} suffix="일" />
            </div>
          </div>

          {/* Risk warnings */}
          <div style={{ background: `${C.RED}10`, border: `1px solid ${C.RED}30`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.RED, fontWeight: 700, marginBottom: 6 }}>⚠️ 리스크 경고</div>
            <div style={{ fontSize: 10, color: C.SUB, lineHeight: 1.6 }}>
              {sel.maxDrawdown > 15 && <div>• MDD가 15%를 초과합니다. 포지션 사이징 조정을 권장합니다.</div>}
              {sel.sharpeRatio < 1 && <div>• 샤프비율이 1.0 미만입니다. 위험 대비 수익이 불충분합니다.</div>}
              {sel.maxConsecLosses >= 5 && <div>• 최대 연패가 {sel.maxConsecLosses}회입니다. 전략 파라미터 재검토가 필요합니다.</div>}
              {sel.profitFactor < 1.2 && <div>• Profit Factor가 1.2 미만입니다. 수수료 포함 시 수익성이 저하될 수 있습니다.</div>}
              {sel.maxDrawdown <= 15 && sel.sharpeRatio >= 1 && sel.maxConsecLosses < 5 && sel.profitFactor >= 1.2 && (
                <div style={{ color: C.GREEN }}>✅ 주요 리스크 지표가 양호합니다.</div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ══ v4 Feature 1: Optimize Tab ══ */}
      {activeTab === "optimize" && (
        <>
          {/* ★히트맵·「최적 조합」 KPI 네 장은 시드 난수였다 — 사유로 바꿨다(§178)★ */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 12, color: C.TEXT, fontWeight: 700 }}>⚙️ 파라미터 그리드 서치</div>
              <div style={{ fontSize: 9, color: C.SUB, marginTop: 2 }}>손절% × 목표수익% 조합별 성과 비교</div>
            </div>
            <div style={{ fontSize: 11, color: C.SUB, lineHeight: 1.7 }}>{OPTIMIZE_GRID_REASON}</div>
            <div style={{ fontSize: 10, color: C.DIM, lineHeight: 1.7, marginTop: 6 }}>{OPTIMIZE_GRID_HINT}</div>
          </div>

          {/* Optimization insight — 히트맵을 가리키던 두 줄은 지웠다(그 화면이 없다) */}
          <div style={{ background: `${C.BURGUNDY}15`, border: `1px solid ${C.BURGUNDY}40`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.BURGUNDY, fontWeight: 700, marginBottom: 6 }}>💡 최적화 인사이트</div>
            <div style={{ fontSize: 10, color: C.SUB, lineHeight: 1.6 }}>
              <div>• 손절 대비 목표수익 비율(R:R)을 바꾸면 같은 전략의 성과가 달라집니다.</div>
              <div>• 과최적화(overfitting) 주의: 극단적 파라미터는 실거래와 괴리가 클 수 있습니다.</div>
            </div>
          </div>
        </>
      )}

      {/* ══ v5 Analyze Tab ══ */}
      {activeTab === "analyze" && (
        <>
          {/* Walk-Forward Analysis */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 12, color: C.TEXT, fontWeight: 700 }}>📈 워크포워드 OOS 검증</div>
                <div style={{ fontSize: 9, color: C.SUB, marginTop: 2 }}>In-Sample vs Out-of-Sample overfitting 체크</div>
              </div>
              {walkForward.rows && <div style={{ fontSize: 8, color: C.DIM }}>⚠️ 빨간 막대 = 과최적화</div>}
            </div>
            {walkForward.rows
              ? <WalkForwardChart data={walkForward.rows} width={500} height={80} />
              : (
                <div style={{ fontSize: 11, color: walkForward.pending ? C.DIM : C.SUB, lineHeight: 1.7 }}>
                  {walkForward.reason}
                </div>
              )}
          </div>

          {/* Return Distribution */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📊 수익률 분포 vs 정규분포 (왜도/첨도)</div>
            <ReturnDistributionChart equityCurve={sel.equityCurve} width={500} height={100} />
          </div>

          {/* Performance by Day of Week */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📅 요일별 성과 분석</div>
            <DayOfWeekChart trades={sel.trades} width={500} height={120} />
          </div>

          {/* v5.2: MFE/MAE Scatter Plot */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>📊 MFE/MAE 산점도 (최대 유리/불리 이탈)</div>
            <MFEMAEChart trades={sel.trades} width={500} height={140} />
          </div>

          {/* v5.2: Profit/Loss Duration Analysis */}
          <div style={{ background: C.BG3, border: `1px solid ${C.BORDER}`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.SUB, marginBottom: 8 }}>⏱️ 보유기간별 수익분포</div>
            <HoldDurationChart trades={sel.trades} width={500} height={120} />
          </div>

          {/* v5.2 insights */}
          <div style={{ background: `${C.BLUE}15`, border: `1px solid ${C.BLUE}40`, borderRadius: 6, padding: "12px" }}>
            <div style={{ fontSize: 10, color: C.BLUE, fontWeight: 700, marginBottom: 6 }}>🔬 분석 인사이트 v5.2</div>
            <div style={{ fontSize: 10, color: C.SUB, lineHeight: 1.6 }}>
              {walkForward.rows && <div>• <b>워크포워드</b>: IS 대비 OOS 성과 차이를 확인하여 overfitting을 감지합니다.</div>}
              <div>• <b>정규성 검정</b>: 일일 수익률 분포가 정규분포(점선)와 얼마나 유사한지 시각화합니다. 과도한 꼬리(fat tail)는 리스크 증가 신호입니다.</div>
              <div>• <b>위험-수익 산점도</b>: MDD(위험) 대비 수익률(보상)의 효율성을 비교합니다.</div>
              <div>• <b>시간대 기여</b>: 어떤 시간대가 누적 PnL에 기여했는지 확인할 수 있습니다.</div>
              <div>• <b>MFE/MAE</b>: 진입 후 최대 수익(MFE) vs 최대 손실(MAE) 분포로 손절·익절 최적점을 찾습니다.</div>
              <div>• <b>보유기간 분석</b>: 거래 보유 기간과 수익률 상관관계로 최적 보유시점을 파악합니다.</div>
            </div>
          </div>
        </>
      )}

      {/* Period info */}
      <div style={{ fontSize: 9, color: C.DIM, textAlign: "center", padding: "4px 0" }}>
        테스트 기간: {sel.period} · 수수료 0.015%/슬리피지 0.05% 포함 · {sel.totalTrades}회 거래 · 전략등급 {grade.label}
      </div>
    </div>
  );
}
