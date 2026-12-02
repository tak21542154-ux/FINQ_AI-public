/**
 * Dashboard.tsx — 종합 대시보드
 * 전략 현황 요약 카드 · 오늘 수익/손실 · 실행 중인 전략 수
 *
 * ★수를 짓는 자리가 이 파일에 0곳이다★ 토큰·칸 이름·⟪지어낸 총 투자금⟫ 의 사유는
 *   `lib/dashboardStatTiles` 머리말에 있고, 줄을 읽는 일은 형제 「전략」 탭과 ★같은
 *   한 벌★(`lib/strategyTabRows`)이 한다 — 사본 0개.
 */

import React, { useEffect, useState, useCallback } from "react";
import { authFetch } from "@/lib/auth";
import {
  STRATEGY_TAB_ROUTE,
  STRATEGY_TAB_UNKNOWN,
  strategyPnlText,
  strategyPnlTone,
  strategyTabView,
  strategyTradeCountText,
  type StrategyTabLoad,
  type StrategyTabRow,
} from "@/lib/strategyTabRows";
import { dashboardStatTiles } from "@/lib/dashboardStatTiles";

// tailwind.config / globals.css 토큰과 일치 (alpha-* 팔레트)
const C = {
  BG:       "#1e1e1e",   // alpha-bg
  CARD:     "#231815",   // alpha-surface
  BORDER:   "#2e1f1f",   // alpha-border
  HEADER:   "#1a0f0f",   // toolbar-bg
  BURGUNDY: "#8e0a23",   // alpha-red
  BURG_L:   "#c94060",
  TEXT:     "#ffffff",   // alpha-text
  SUB:      "#858b92",   // alpha-muted
  DIM:      "#4a4a4a",   // text-muted
  GREEN:    "#30D158",
  RED:      "#c94060",
  BLUE:     "#4a9eff",
  GOLD:     "#fff000",
} as const;

function StatCard({
  label,
  value,
  sub,
  color,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  color?: string;
  icon: string;
}) {
  const accent = color ?? C.SUB;
  return (
    <div
      className="stat-card"
      style={{
        position: "relative",
        padding: "12px 14px 12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 5,
        flex: 1,
        minWidth: 130,
        overflow: "hidden",
      }}
    >
      {/* 좌측 액센트 바 */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: 3,
          backgroundColor: accent,
          opacity: 0.85,
        }}
      />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span
          style={{
            fontSize: 10,
            color: C.SUB,
            letterSpacing: "0.02em",
          }}
        >
          {label}
        </span>
        <span
          style={{
            fontSize: 14,
            lineHeight: 1,
            opacity: 0.9,
          }}
        >
          {icon}
        </span>
      </div>
      <div style={{ fontSize: 17, fontWeight: 700, color: color ?? C.TEXT, fontFamily: "monospace", letterSpacing: "-0.01em" }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 10, color: C.DIM }}>{sub}</div>}
    </div>
  );
}

/**
 * 한 줄. ★서버 `StrategyOut` 에 ⟪있는 칸⟫ 만 읽는다★ — 종전엔 `is_running`·`pnl_pct`·
 * `stock_name`·`broker` 를 읽어 살아 있는 전략에도 「대기 · +0원 · +0.00%」 를 적었다.
 * 수익률은 서버에 ⟪잰 값이 0개⟫ 라 형제 탭과 같이 ★거래 횟수★ 를 그 자리에 놓는다.
 */
function StrategyRow({ s }: { s: StrategyTabRow }) {
  const tone = strategyPnlTone(s.pnl);
  const pnlColor = tone === "up" ? C.GREEN : tone === "down" ? C.RED : C.SUB;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 12px",
        borderBottom: `1px solid ${C.BORDER}`,
        backgroundColor: s.running ? "rgba(48,209,88,0.03)" : "transparent",
      }}
    >
      {/* Running indicator */}
      <div
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          backgroundColor: s.running ? C.GREEN : C.DIM,
          flexShrink: 0,
          boxShadow: s.running ? `0 0 6px ${C.GREEN}` : "none",
        }}
      />

      {/* Stock info — ★종목을 안 보낸 회는 `—` 다★ 이름을 지어내지 않는다. */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color: C.TEXT, fontWeight: s.running ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as React.CSSProperties}>
          {s.symbolText ?? STRATEGY_TAB_UNKNOWN}
        </div>
        <div style={{ fontSize: 9, color: C.DIM, fontFamily: "monospace" }}>
          {s.name}
        </div>
      </div>

      {/* PnL — ★적힌 적이 없으면 `—` 고, 0 은 상승색이 아니다★ */}
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: pnlColor,
            fontFamily: "monospace",
          }}
        >
          {s.pnl === null ? STRATEGY_TAB_UNKNOWN : `${strategyPnlText(s.pnl)}원`}
        </div>
        <div style={{ fontSize: 9, color: C.DIM }}>
          {strategyTradeCountText(s.tradeCount)}
        </div>
      </div>

      {/* Status badge — ★`is_active` 가 아니라 `settings.status` 가 말한다★ */}
      <div
        style={{
          fontSize: 9,
          padding: "2px 7px",
          borderRadius: 10,
          border: `1px solid ${s.running ? C.GREEN : C.DIM}`,
          color: s.running ? C.GREEN : C.DIM,
          flexShrink: 0,
        }}
      >
        {s.statusLabel}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [load, setLoad] = useState<StrategyTabLoad>({ kind: "loading" });
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  /**
   * ★토큰과 함께 묻는다★ 종전 생 `fetch` 는 언제나 401 이었다(`dashboardStatTiles` ⑴).
   * ★실패한 회차의 사유를 쥔다★ 종전 `catch` 는 사정을 통째로 버리고 ⟪0건⟫ 으로
   *   바꿔 적었다 — 그 거짓이 네 타일과 목록 빈상태에 함께 섰다.
   */
  const fetchData = useCallback(async () => {
    let next: StrategyTabLoad;
    try {
      const res = await authFetch(STRATEGY_TAB_ROUTE);
      next = res.ok
        ? { kind: "ok", raw: await res.json() }
        : { kind: "failed", status: res.status };
    } catch {
      next = { kind: "failed" };
    }
    setLoad(next);
    setLoading(false);
    // ★못 물어본 회차에는 시각을 찍지 않는다★ 종전엔 401 로 끝난 회차에도
    //   「업데이트 HH:MM:SS」 가 찍혀 ⟪방금 잰 0⟫ 처럼 읽혔다(§178).
    if (next.kind !== "ok") return;
    const now = new Date();
    setLastUpdated(
      `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`
    );
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // ★줄을 읽는 일도, 타일의 수를 내는 일도 이 파일이 하지 않는다★
  const view = strategyTabView(loading ? { kind: "loading" } : load);
  const tiles = dashboardStatTiles(view);
  const pnlColor =
    tiles.pnlTone === "up" ? C.GREEN : tiles.pnlTone === "down" ? C.RED : C.SUB;

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: C.BG,
        color: C.TEXT,
        fontFamily: "monospace",
        overflowY: "auto",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "10px 16px",
          borderBottom: `1px solid ${C.BORDER}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          backgroundColor: C.HEADER,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: C.TEXT, letterSpacing: "0.01em" }}>📊 종합 대시보드</span>
          <span style={{ fontSize: 10, color: C.DIM, letterSpacing: "0.08em" }}>ALPHA SYSTEM</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {lastUpdated && (
            <span style={{ fontSize: 9, color: C.DIM }}>
              업데이트 {lastUpdated}
            </span>
          )}
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              fontSize: 10,
              padding: "4px 11px",
              backgroundColor: "transparent",
              border: `1px solid ${C.BURGUNDY}`,
              borderRadius: 5,
              color: C.BURG_L,
              cursor: loading ? "default" : "pointer",
              opacity: loading ? 0.6 : 1,
              transition: "background-color 0.15s, color 0.15s",
            }}
            onMouseEnter={(e) => { if (!loading) { const b = e.currentTarget as HTMLButtonElement; b.style.backgroundColor = C.BURGUNDY; b.style.color = "#fff"; } }}
            onMouseLeave={(e) => { const b = e.currentTarget as HTMLButtonElement; b.style.backgroundColor = "transparent"; b.style.color = C.BURG_L; }}
          >
            {loading ? "불러오는 중…" : "🔄 새로고침"}
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div style={{ padding: "12px 16px", flexShrink: 0 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {/* ★네 타일의 수와 글자는 `dashboardStatTiles` 한 벌이 낸다★ 못 물어본 회·
              0건인 회는 네 칸 모두 `—` 와 사유이고, ★0 을 상승색으로 칠하지 않는다★. */}
          <StatCard
            icon="📈"
            label="오늘 수익/손실"
            value={tiles.pnlText}
            sub={tiles.pnlSub}
            color={pnlColor}
          />
          <StatCard
            icon="▶"
            label="실행 중인 전략"
            value={tiles.runningText}
            sub={tiles.runningSub}
            color={tiles.running === null ? C.SUB : C.BLUE}
          />
          <StatCard
            icon="🏆"
            label="수익 전략"
            value={tiles.winningText}
            sub={tiles.winningSub}
            color={tiles.winning === null ? C.SUB : C.GOLD}
          />
          <StatCard
            icon="💰"
            label="총 투자금"
            value={tiles.investedText}
            sub={tiles.investedSub}
            color={C.SUB}
          />
        </div>
      </div>

      {/* ★「오늘 수익/투자금 비율」 바를 지웠다★ 그 바는 `stats.total_invested > 0`
          뒤에서만 섰고, 그 분모는 ⟪전략 수 × 500만원⟫ 이라 ★늘 참★ 이었다 — 즉 그
          바와 퍼센트는 ⟪지어낸 수⟫ 하나로만 그려졌다(`dashboardStatTiles` ⑷).
          투자금을 적는 칸이 이 라우트에 생기는 날 되살릴 자리다(§178). */}

      {/* Strategy list */}
      <div
        style={{
          flex: 1,
          margin: "0 16px 16px",
          backgroundColor: C.CARD,
          border: `1px solid ${C.BORDER}`,
          borderRadius: 8,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* List header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            borderBottom: `1px solid ${C.BORDER}`,
            backgroundColor: C.HEADER,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: C.TEXT }}>전략 현황</span>
          <div style={{ display: "flex", gap: 10, fontSize: 9, color: C.DIM }}>
            {/* ★못 물어본 회는 `—` 다★ 종전엔 401 에도 「실행중 0 · 대기 0」 이 섰다. */}
            <span>
              <span style={{ color: C.GREEN }}>●</span> 실행중{" "}
              {view.notice !== null ? STRATEGY_TAB_UNKNOWN : view.rows.filter((r) => r.running).length}
            </span>
            <span>
              <span style={{ color: C.DIM }}>●</span> 대기{" "}
              {view.notice !== null ? STRATEGY_TAB_UNKNOWN : view.rows.filter((r) => !r.running).length}
            </span>
          </div>
        </div>

        {/* Rows */}
        <div style={{ overflowY: "auto", flex: 1 }}>
          {loading ? (
            // 스켈레톤 로딩 — 실제 행 레이아웃과 동일한 리듬
            <div>
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 12px",
                    borderBottom: `1px solid ${C.BORDER}`,
                  }}
                >
                  <div className="skeleton" style={{ width: 6, height: 6, borderRadius: "50%" }} />
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
                    <div className="skeleton" style={{ width: "45%", height: 9 }} />
                    <div className="skeleton" style={{ width: "70%", height: 7 }} />
                  </div>
                  <div className="skeleton" style={{ width: 56, height: 12 }} />
                </div>
              ))}
            </div>
          ) : view.notice !== null ? (
            /* ★⟪못 받았다⟫ 와 ⟪0건이다⟫ 를 다른 말로 적는다★ 종전엔 401 에도
               「등록된 전략이 없습니다」 가 섰다 — 글자는 형제 한 벌이 짓는다. */
            <div className="state-wrap">
              <div className="state-icon">📭</div>
              <div className="state-title">{view.notice.title}</div>
              <div className="state-hint">{view.notice.hint}</div>
              <button className="state-retry" onClick={fetchData}>새로고침</button>
            </div>
          ) : (
            view.rows.map((r) => <StrategyRow key={r.key} s={r} />)
          )}
        </div>
      </div>
    </div>
  );
}
