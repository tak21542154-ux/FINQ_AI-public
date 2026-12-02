import { useState, useEffect } from "react";
import ThemeScreen from "@/components/ThemeScreen";
import MultiOrderBook from "@/components/MultiOrderBook";
import AIReport from "@/components/AIReport";
import CryptoTrading from "@/components/CryptoTrading";
import FuturesTrading from "@/components/FuturesTrading";
import type { SectionTheme } from "@/App";
import { BRIDGE_URL } from "@/lib/config";
import { authFetch } from "@/lib/auth";
import { WATCHLIST_ROUTE, type WatchlistLoad, type WatchlistTone } from "@/lib/watchlistShape";
// ★「관심」 탭에 ⟪담는 길⟫ 이 0개였다★ 판정·글자·저장은 `stockWatchlist` 한 벌이 낸다.
import {
  STOCK_WATCH_EVENT,
  isStockWatched,
  loadStockWatchlist,
  saveStockWatchlist,
  stockWatchStarTitle,
  stockWatchView,
  toggleStockWatch,
  type StoredStock,
} from "@/lib/stockWatchlist";
import { PROFIT_HISTORY_PATH, PROFIT_HISTORY_BASIS, profitHistoryView, type ProfitHistoryLoad } from "@/lib/profitHistoryShape";
import {
  STRATEGY_TAB_ROUTE, STRATEGY_TAB_BASIS, STRATEGY_TAB_UNKNOWN, strategyTabView,
  strategyPnlText, strategyPnlTone, strategyTradeCountText,
  type StrategyTabLoad,
} from "@/lib/strategyTabRows";
import { balanceSummaryView } from "@/lib/balanceSummaryView";
import { depositTileView } from "@/lib/depositTileView";
import {
  bridgeRows, bridgeTableView, readBridgeTable, type BridgeLoad,
} from "@/lib/bridgeTableState";
import { pendingCancelAction } from "@/lib/pendingCancelAction";

function fmt(n: number) { return n.toLocaleString("ko-KR"); }

// ★미체결 [취소] — 이 화면에 ⟪취소 요청을 보내는 자리⟫ 가 0건이다★
// 사유·근거는 `lib/pendingCancelAction` 머리말(§178). 브릿지에 `POST /order/cancel`
// 이 있고 `bridgeApi.orderCancel()` 도 있지만 ★이 앱에서 부르는 자리가 0건★ 이다 —
// 실자금 주문을 ⟪여는⟫ 것은 소유자 판단이라 레인이 혼자 켜지 않는다.
// 보내는 자리가 생기는 날 ★이 한 칸만 참으로★ 바꾸면 종전 모양으로 돌아온다.
const PENDING_CANCEL_WIRED = false;

// 관심 탭 색 — ★못 재 것은 색으로도 말하지 않는다★ (종전엔 `0` 이 발간(상승)으로 칠해진다)
function toneClass(t: WatchlistTone) {
  if (t === "up") return "text-[#FF231F]";
  if (t === "down") return "text-[#007AFF]";
  return "text-[#9999bb]";
}

type TabKey = "balance" | "executed" | "pending" | "strategy" | "watchlist" | "profit" | "profitTrend" | "aiReport" | "theme" | "multiob" | "crypto" | "futures";

interface PortfolioProps {
  onStockSelect?: (code: string) => void;
  onThemeChange?: (theme: SectionTheme) => void;
}

// 탭별 테마 매핑
const TAB_THEME_MAP: Partial<Record<TabKey, SectionTheme>> = {
  crypto: "crypto",
  futures: "futures",
};

const STOCK_TABS: TabKey[] = ["balance", "executed", "pending", "strategy", "watchlist", "profit", "profitTrend", "aiReport", "theme", "multiob"];

type BridgeHolding = { shcode: string; hname: string; qty: number; avg_price: number; current_price: number; profit?: number; profit_rate: number };
type BridgeExec = { time: string; code: string; name: string; type: string; qty: number; price: number; order_no: string; status: string };
type BridgePending = { time: string; code: string; name: string; type: string; qty: number; price: number; order_no: string; status: string; remain_qty?: number };
/** 브릿지 `/chejan` 한 줄(화면이 「미체결」 로 걸러 쓰는 그 꼴). */
type BridgeChejan = { timestamp: string; code: string; name: string; order_type: string; remain_qty?: number; order_qty: number; order_price: number; order_no: string; order_status: string };

export default function Portfolio({ onThemeChange, onStockSelect }: PortfolioProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("balance");
  // ★세 표는 ⟪못 받은 것⟫ 을 「없습니다」 로 적지 않는다 — 판정·글자는 `bridgeTableState` 머리말이 사유다★
  const [balanceLoad, setBalanceLoad] = useState<BridgeLoad<BridgeHolding>>({ kind: "loading" });
  const [executedLoad, setExecutedLoad] = useState<BridgeLoad<BridgeExec>>({ kind: "loading" });
  const [pendingLoad, setPendingLoad] = useState<BridgeLoad<BridgePending>>({ kind: "loading" });
  const [bridgeDeposit, setBridgeDeposit] = useState<number | null>(null);
  const [strategyLoad, setStrategyLoad] = useState<StrategyTabLoad>({ kind: "loading" });
  const [watchlistLoad, setWatchlistLoad] = useState<WatchlistLoad>({ kind: "loading" });
  /** 이 브라우저에 담아 둔 관심종목 — 상단 도구막대의 ☆ 가 적는 그 목록이다. */
  const [localWatch, setLocalWatch] = useState<StoredStock[]>([]);
  const [profitLoad, setProfitLoad] = useState<ProfitHistoryLoad>({ kind: "loading" });

  // bridge 잔고 조회
  useEffect(() => {
    fetch(`${BRIDGE_URL}/balance`)
      .then(r => r.json())
      .then(d => {
        setBalanceLoad(readBridgeTable<BridgeHolding>(d, "balance"));
        if (d?.ok && d.deposit != null) setBridgeDeposit(d.deposit);
      })
      .catch(() => setBalanceLoad({ kind: "offline" }));
  }, []);

  // bridge 체결내역 조회
  useEffect(() => {
    fetch(`${BRIDGE_URL}/executions`)
      .then(r => r.json())
      .then(d => setExecutedLoad(readBridgeTable<BridgeExec>(d, "executed")))
      .catch(() => setExecutedLoad({ kind: "offline" }));
  }, []);

  // bridge 미체결 조회 (chejan: remain_qty > 0 인 것만)
  useEffect(() => {
    fetch(`${BRIDGE_URL}/chejan`, { signal: AbortSignal.timeout(3000) })
      .then(r => r.json())
      .then(d => {
        const raw = readBridgeTable<BridgeChejan>(d, "pending");
        if (raw.kind === "ok") {
          const pending = raw.rows
            .filter((c) => (c.remain_qty ?? 0) > 0)
            .map((c) => ({
              time: c.timestamp?.slice(8, 14) ?? "",
              code: c.code,
              name: c.name,
              type: c.order_type === "2" ? "sell" : "buy",
              qty: c.remain_qty ?? c.order_qty,
              price: c.order_price,
              order_no: c.order_no,
              status: c.order_status ?? "대기",
            }));
          setPendingLoad({ kind: "ok", rows: pending });
        } else {
          setPendingLoad(raw as BridgeLoad<BridgePending>);
        }
      })
      .catch(() => setPendingLoad({ kind: "offline" }));
  }, []);

  // 전략 현황 조회 (백엔드) — ★토큰·칸 이름·「수익률」 열은 `strategyTabRows` 머리말이 사유다★
  useEffect(() => {
    let alive = true;
    authFetch(STRATEGY_TAB_ROUTE)
      .then(async r => {
        if (!r.ok) return { kind: "failed", status: r.status } as StrategyTabLoad;
        return { kind: "ok", raw: await r.json() } as StrategyTabLoad;
      })
      .catch(() => ({ kind: "failed" }) as StrategyTabLoad)
      .then(next => { if (alive) setStrategyLoad(next); });
    return () => { alive = false; };
  }, []);

  // 이 브라우저에 담아 둔 관심종목 읽기 — 도구막대에서 담으면 곧바로 여기 선다.
  useEffect(() => {
    const read = () => setLocalWatch(loadStockWatchlist(typeof window === "undefined" ? null : window.localStorage));
    read();
    if (typeof window === "undefined") return;
    window.addEventListener(STOCK_WATCH_EVENT, read);
    return () => window.removeEventListener(STOCK_WATCH_EVENT, read);
  }, []);

  const unwatch = (code: string, name: string) => {
    const next = toggleStockWatch(localWatch, { code, name });
    setLocalWatch(next);
    if (typeof window !== "undefined") {
      saveStockWatchlist(window.localStorage, next);
      window.dispatchEvent(new Event(STOCK_WATCH_EVENT));
    }
  };

  // 관심종목 조회 (백엔드) — ★주소·토큰·칸 이름은 `watchlistShape` 머리말이 사유다★
  useEffect(() => {
    let alive = true;
    authFetch(WATCHLIST_ROUTE)
      .then(async r => {
        if (!r.ok) return { kind: "failed", status: r.status } as WatchlistLoad;
        return { kind: "ok", raw: await r.json() } as WatchlistLoad;
      })
      .catch(() => ({ kind: "failed" }) as WatchlistLoad)
      .then(next => { if (alive) setWatchlistLoad(next); });
    return () => { alive = false; };
  }, []);

  // 수익 히스토리 조회 (백엔드) — ★주소·토큰·누적 셈은 `profitHistoryShape` 머리말이 사유다★
  useEffect(() => {
    let alive = true;
    authFetch(PROFIT_HISTORY_PATH)
      .then(async r => {
        if (!r.ok) return { kind: "failed", status: r.status } as ProfitHistoryLoad;
        return { kind: "ok", raw: await r.json() } as ProfitHistoryLoad;
      })
      .catch(() => ({ kind: "failed" }) as ProfitHistoryLoad)
      .then(next => { if (alive) setProfitLoad(next); });
    return () => { alive = false; };
  }, []);

  // 잔고 데이터: bridge 실데이터, 미연결시 빈 배열
  // ★서버 줄 + 이 기기에 담아 둔 줄★ — 서버가 주는 날 그 줄이 먼저 선다(한 벌이 판정).
  const watchlistBox = stockWatchView(watchlistLoad, localWatch);
  const profitTrend = profitHistoryView(profitLoad);
  const strategyBox = strategyTabView(strategyLoad);
  const balanceBox = bridgeTableView("balance", balanceLoad);
  const executedBox = bridgeTableView("executed", executedLoad);
  const balanceData = balanceBox.rows;

  // 탭 전환 시 테마 업데이트
  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    const theme = TAB_THEME_MAP[key] ?? "stock";
    onThemeChange?.(theme);
  };

  const tabs: { key: TabKey; label: string }[] = [
    { key: "balance", label: "잔고" },
    { key: "executed", label: "체결" },
    { key: "pending", label: "미체결" },
    { key: "strategy", label: "전략" },
    { key: "watchlist", label: "관심" },
    { key: "profit", label: "수익현황" },
    { key: "profitTrend", label: "수익추이" },
    { key: "aiReport", label: "AI 리포트" },
    { key: "theme", label: "테마" },
    { key: "multiob", label: "멀티호가" },
    { key: "crypto", label: "🟡 코인매매" },
    { key: "futures", label: "🟣 선물" },
  ];

  // ★요약 두 칸은 ⟪아직 못 받은 잔고⟫ 를 0 으로 적지 않는다(§178)★ 판정·글자·색을
  //   `balanceSummaryView` 한 벌에서 받는다 — `liveBalance` 를 ⟪`?? []` 로 뭉개지 않고⟫
  //   그대로 넘긴다(null = 못 받았다 · [] = 받았고 보유 0종목).
  const summary = balanceSummaryView(bridgeRows(balanceLoad));

  // ★⟪예수금⟫ 칸도 형제 셋과 같은 줄에 선다(§178)★ 종전에는 사유가 ★0글자★ 고
  //   값이 없는 회에도 ⟪상승 빨강⟫ 이었으며, ⟪기다리는 중⟫·⟪브릿지가 안 떠 있다⟫·
  //   ⟪거절⟫·⟪`deposit` 칸이 없다⟫ 네 갈래가 전부 같은 `-` 였다 — 판정·글자·색을
  //   `depositTileView` 한 벌에서 받는다(그 파일 머리말이 사유다).
  const depositTile = depositTileView(balanceLoad, bridgeDeposit);

  // 탭 색상 계산
  const getTabClass = (key: TabKey) => {
    const isActive = activeTab === key;
    if (key === "crypto") {
      return isActive
        ? "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all border-b-2 border-[#f59e0b] text-[#f59e0b]"
        : "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all border-b-2 border-transparent text-[#f59e0b]/60 hover:text-[#f59e0b]";
    }
    if (key === "futures") {
      return isActive
        ? "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all border-b-2 border-[#7c3aed] text-[#a855f7]"
        : "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all border-b-2 border-transparent text-[#7c3aed]/60 hover:text-[#a855f7]";
    }
    return isActive
      ? "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all tab-active"
      : "flex-shrink-0 px-2 py-1.5 text-[10px] font-bold transition-all tab-inactive hover:text-[#e8e8f0]";
  };

  return (
    <div className="panel h-full flex flex-col theme-transition">
      {/* Tabs */}
      <div className="flex border-b border-[#2a2a4a] overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => handleTabChange(tab.key)}
            className={getTabClass(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Summary Strip */}
      {activeTab === "balance" && (
        <div className="px-2 py-1 bg-[#16213e] border-b border-[#2a2a4a] flex gap-4">
          <div className="text-[10px]" title={summary.title || undefined}>
            <span className="text-[#9999bb]">평가손익 </span>
            <span className={`font-bold font-mono ${summary.profitClass}`}>
              {summary.profitText}
            </span>
          </div>
          <div className="text-[10px]" title={summary.title || undefined}>
            <span className="text-[#9999bb]">수익률 </span>
            <span className={`font-bold font-mono ${summary.rateClass}`}>
              {summary.rateText}
            </span>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-auto">
        {/* Balance Tab */}
        {activeTab === "balance" && (
          <table className="w-full text-[10px]">
            <thead>
              <tr className="border-b border-[#2a2a4a] bg-[#16213e]">
                {["종목", "수량", "평균가", "현재가", "손익", "수익률"].map((h) => (
                  <th key={h} className="px-1.5 py-1 text-[#9999bb] font-normal text-left whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {balanceBox.empty ? (
                <tr><td colSpan={6} className="p-0"><div className="state-wrap"><div className="state-icon">{balanceBox.empty.icon}</div><div className="state-title">{balanceBox.empty.title}</div><div className="state-hint">{balanceBox.empty.hint}</div></div></td></tr>
              ) : balanceBox.rows.map((b) => {
                const pl = b.profit ?? (b.current_price - b.avg_price) * b.qty;
                const plRate = b.profit_rate ?? (b.avg_price > 0 ? ((b.current_price - b.avg_price) / b.avg_price) * 100 : 0);
                return (
                <tr key={b.shcode} className="border-b border-[#2a2a4a] hover:bg-[#252550] transition-colors cursor-pointer" onClick={() => onStockSelect?.(b.shcode)}>
                  <td className="px-1.5 py-1">
                    <div className="text-[#e8e8f0] font-bold truncate max-w-[60px]">{b.hname}</div>
                    <div className="text-[#9999bb]">{b.shcode}</div>
                  </td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{b.qty}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(b.avg_price)}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(b.current_price)}</td>
                  <td className={`px-1.5 py-1 font-mono font-bold ${pl >= 0 ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                    {pl >= 0 ? "+" : ""}{fmt(Math.round(pl))}
                  </td>
                  <td className={`px-1.5 py-1 font-mono font-bold ${plRate >= 0 ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                    {plRate >= 0 ? "+" : ""}{plRate.toFixed(2)}%
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {/* Executed Tab */}
        {activeTab === "executed" && (
          <table className="w-full text-[10px]">
            <thead>
              <tr className="border-b border-[#2a2a4a] bg-[#16213e]">
                {["시간", "종목", "구분", "수량", "가격", "금액"].map((h) => (
                  <th key={h} className="px-1.5 py-1 text-[#9999bb] font-normal text-left whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {executedBox.empty ? (
                <tr><td colSpan={6} className="p-0"><div className="state-wrap"><div className="state-icon">{executedBox.empty.icon}</div><div className="state-title">{executedBox.empty.title}</div><div className="state-hint">{executedBox.empty.hint}</div></div></td></tr>
              ) : executedBox.rows.map((e, i) => (
                <tr key={i} className="border-b border-[#2a2a4a] hover:bg-[#252550] transition-colors">
                  <td className="px-1.5 py-1 text-[#9999bb] font-mono">{e.time}</td>
                  <td className="px-1.5 py-1">
                    <div className="text-[#e8e8f0] truncate max-w-[55px]">{e.name || e.code}</div>
                  </td>
                  <td className="px-1.5 py-1">
                    <span className={`font-bold ${e.type === "buy" ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                      {e.type === "buy" ? "매수" : "매도"}
                    </span>
                  </td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{e.qty}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(e.price)}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(e.qty * e.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Pending Tab */}
        {activeTab === "pending" && (() => {
          const pendingBox = bridgeTableView("pending", pendingLoad);
          const cancel = pendingCancelAction(PENDING_CANCEL_WIRED);
          return (
          <table className="w-full text-[10px]">
            <thead>
              <tr className="border-b border-[#2a2a4a] bg-[#16213e]">
                {["시간", "종목", "구분", "수량", "가격", "금액", "상태"].map((h) => (
                  <th key={h} className="px-1.5 py-1 text-[#9999bb] font-normal text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pendingBox.empty ? (
                <tr><td colSpan={7} className="p-0"><div className="state-wrap"><div className="state-icon">{pendingBox.empty.icon}</div><div className="state-title">{pendingBox.empty.title}</div><div className="state-hint">{pendingBox.empty.hint}</div></div></td></tr>
              ) : pendingBox.rows.map((p, i) => (
                <tr key={i} className="border-b border-[#2a2a4a] hover:bg-[#252550] transition-colors">
                  <td className="px-1.5 py-1 text-[#9999bb] font-mono">{p.time}</td>
                  <td className="px-1.5 py-1">
                    <div className="text-[#e8e8f0] truncate max-w-[55px]">{p.name}</div>
                  </td>
                  <td className="px-1.5 py-1">
                    <span className={`font-bold ${p.type === "buy" ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                      {p.type === "buy" ? "매수" : "매도"}
                    </span>
                  </td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{p.qty}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(p.price)}</td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{fmt(p.qty * p.price)}</td>
                  <td className="px-1.5 py-1">
                    <span className="text-[#ffcc00] text-[10px]">{p.status}</span>
                    <button
                      type="button"
                      disabled={!cancel.enabled}
                      title={cancel.note || undefined}
                      aria-label={cancel.note ? `${cancel.label} — ${cancel.note}` : cancel.label}
                      className={`ml-1 text-[9px] ${cancel.className}`}
                    >{cancel.label}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          );
        })()}

        {/* Strategy Tab */}
        {activeTab === "strategy" && (
          <div className="p-2 flex flex-col gap-2">
            {strategyBox.notice && (
              <div className="state-wrap"><div className="state-icon">🧠</div><div className="state-title">{strategyBox.notice.title}</div><div className="state-hint">{strategyBox.notice.hint}</div></div>
            )}
            {strategyBox.rows.map((s) => (
              <div key={s.key} className="bg-[#16213e] rounded border border-[#2a2a4a] p-2">
                <div className="flex items-center justify-between mb-1 gap-1">
                  {/* ★이름은 ⟪고객이 지은 100자⟫ 다 — 접어서 다 보여 주고 상태 글자를 밀어내지 않는다★
                      (`models.py:137` `String(100)` · 형제 조각 `ᵈʳᵛ-ˢᵗᵍⁿᵃᵐᵉʷʳᵃᵖ` 가 잰 그 자리다) */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${s.running ? "bg-[#00cc88]" : "bg-[#555577]"}`} />
                    <span className="text-[11px] text-[#e8e8f0] font-bold break-words">{s.name}</span>
                  </div>
                  <span className={`text-[10px] shrink-0 ${s.running ? "text-[#00cc88]" : "text-[#9999bb]"}`}>
                    {s.statusLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div className="min-w-0">
                    <span className="text-[#9999bb]">종목 </span>
                    <span className="text-white break-words">{s.symbolText ?? STRATEGY_TAB_UNKNOWN}</span>
                  </div>
                  <div>
                    <span className="text-[#9999bb]">손익 </span>
                    <span className={`font-mono font-bold ${toneClass(strategyPnlTone(s.pnl))}`}>
                      {strategyPnlText(s.pnl)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9999bb]">거래 </span>
                    <span className="font-mono font-bold text-white">{strategyTradeCountText(s.tradeCount)}</span>
                  </div>
                </div>
              </div>
            ))}
            {strategyBox.rows.length > 0 && (
              <div className="text-[9px] text-[#9999bb] leading-snug">{STRATEGY_TAB_BASIS}</div>
            )}
          </div>
        )}

        {/* Watchlist Tab */}
        {activeTab === "watchlist" && (
          <table className="w-full text-[10px]">
            <thead>
              <tr className="border-b border-[#2a2a4a] bg-[#16213e]">
                {["종목", "현재가", "등락", "등락률"].map((h) => (
                  <th key={h} className="px-1.5 py-1 text-[#9999bb] font-normal text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {watchlistBox.empty && (
                <tr><td colSpan={4} className="p-0"><div className="state-wrap"><div className="state-icon">⭐</div><div className="state-title">{watchlistBox.empty.title}</div><div className="state-hint">{watchlistBox.empty.hint}</div></div></td></tr>
              )}
              {watchlistBox.rows.map((w) => (
                <tr key={w.code} className="border-b border-[#2a2a4a] hover:bg-[#252550] transition-colors cursor-pointer" onClick={() => onStockSelect?.(w.code)}>
                  <td className="px-1.5 py-1">
                    <div className="flex items-center gap-1">
                      {/* ★빼는 길★ 이 기기에 담은 줄만 여기서 뺄 수 있다(서버 줄은 서버가 가진 것). */}
                      {isStockWatched(localWatch, w.code) && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); unwatch(w.code, w.name); }}
                          title={stockWatchStarTitle(true, w.name)}
                          aria-label={stockWatchStarTitle(true, w.name)}
                          className="leading-none hover:opacity-80"
                          style={{ color: "#ffc53d", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                        >
                          ★
                        </button>
                      )}
                      <div className="text-[#e8e8f0] font-bold">{w.name}</div>
                    </div>
                    <div className="text-[#9999bb]">{w.code}</div>
                  </td>
                  <td className="px-1.5 py-1 font-mono text-[#e8e8f0]">{w.priceText}</td>
                  <td className={`px-1.5 py-1 font-mono font-bold ${toneClass(w.priceTone)}`}>
                    {w.changeText}
                  </td>
                  <td className={`px-1.5 py-1 font-mono font-bold ${toneClass(w.rateTone)}`}>
                    {w.changeRateText}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {activeTab === "watchlist" && (watchlistBox.serverNote || watchlistBox.quoteNote) && (
          <div className="px-1.5 py-1 text-[9px] text-[#9999bb] leading-snug">
            {watchlistBox.serverNote && <div>{watchlistBox.serverNote}</div>}
            {watchlistBox.quoteNote && <div>{watchlistBox.quoteNote}</div>}
          </div>
        )}

        {/* Profit Tab */}
        {activeTab === "profit" && (
          <div className="p-2">
            <div className="grid grid-cols-2 gap-2 mb-3">
              {[
                { label: "평가손익", value: summary.profitText, cls: summary.profitClass, note: summary.profitKnown ? "" : summary.title },
                { label: "수익률", value: summary.rateText, cls: summary.rateClass, note: summary.rateKnown ? "" : summary.title },
                { label: "예수금", value: depositTile.text, cls: depositTile.cls, note: depositTile.note },
                { label: "보유종목", value: summary.countText, cls: summary.countClass, note: summary.countKnown ? "" : summary.title },
              ].map(({ label, value, cls, note }) => (
                <div key={label} className="bg-[#16213e] rounded border border-[#2a2a4a] p-2 text-center" title={note || undefined}>
                  <div className="text-[10px] text-[#9999bb] mb-1">{label}</div>
                  <div className={`text-sm font-bold font-mono ${cls}`}>{value}</div>
                </div>
              ))}
            </div>
            <div className="text-[10px] text-[#9999bb] mb-1">종목별 수익 TOP 5</div>
            {[...balanceData]
              .sort((a, b) => {
                const pa = a.profit ?? (a.current_price - a.avg_price) * a.qty;
                const pb = b.profit ?? (b.current_price - b.avg_price) * b.qty;
                return pb - pa;
              })
              .slice(0, 5)
              .map((b) => {
                const pl = b.profit ?? (b.current_price - b.avg_price) * b.qty;
                return (
                <div key={b.shcode} className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] text-[#e8e8f0] w-20 truncate">{b.hname}</span>
                  <div className="flex-1 bg-[#16213e] rounded-sm h-3 relative">
                    <div
                      className={`absolute top-0 h-full rounded-sm ${pl >= 0 ? "bg-[#FF231F]" : "bg-[#007AFF]"} opacity-70`}
                      style={{ width: `${Math.min(100, Math.abs(pl) / 5000)}%` }}
                    />
                  </div>
                  <span className={`text-[10px] font-mono font-bold w-20 text-right ${pl >= 0 ? "text-[#FF231F]" : "text-[#007AFF]"}`}>
                    {pl >= 0 ? "+" : ""}{fmt(Math.round(pl))}
                  </span>
                </div>
                );
              })}
          </div>
        )}

        {/* Profit Trend Tab */}
        {activeTab === "profitTrend" && (
          <div className="p-2">
            <div className="text-[10px] text-[#9999bb]">{profitTrend.headline}</div>
            <div className="text-[9px] text-[#555577] mb-2">{PROFIT_HISTORY_BASIS}</div>
            <svg width="100%" height="120" viewBox="0 0 400 120" preserveAspectRatio="none">
              {/* Grid */}
              {[0, 30, 60, 90, 120].map((y) => (
                <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#2a2a4a" strokeWidth="0.5" />
              ))}

              {/* Zero line */}
              {profitTrend.points.length > 1 ? (() => {
                const minV = Math.min(...profitTrend.points.map((d) => d.cumulative));
                const maxV = Math.max(...profitTrend.points.map((d) => d.cumulative));
                const range = maxV - minV || 1;
                const zeroY = 10 + ((maxV - 0) / range) * 100;

                const path = profitTrend.points.map((d, i) => {
                  const x = (i / (profitTrend.points.length - 1)) * 400;
                  const y = 10 + ((maxV - d.cumulative) / range) * 100;
                  return `${i === 0 ? "M" : "L"}${x},${y}`;
                }).join(" ");

                const area = `${path} L400,${zeroY < 110 ? Math.min(110, zeroY) : 110} L0,${zeroY < 110 ? Math.min(110, zeroY) : 110} Z`;

                return (
                  <>
                    <line x1="0" y1={Math.max(10, Math.min(110, zeroY))} x2="400" y2={Math.max(10, Math.min(110, zeroY))}
                      stroke="#555577" strokeWidth="0.8" strokeDasharray="3,3" />
                    <path d={area} fill="rgba(255,35,31,0.08)" />
                    <path d={path} fill="none" stroke="#FF231F" strokeWidth="1.5" />
                  </>
                );
              })() : (
                <text x="200" y="60" textAnchor="middle" fill="#555577" fontSize="10">{profitTrend.notice?.title}</text>
              )}

              {/* Date labels */}
              {profitTrend.points.filter((_, i) => i % 7 === 0).map((d, i) => (
                <text key={i} x={(profitTrend.points.indexOf(d) / Math.max(profitTrend.points.length - 1, 1)) * 390} y="115" fill="#555577" fontSize="8">{d.date}</text>
              ))}
            </svg>

            {/* ★못 그린 까닭은 그 자리에 적는다 — 「없다」 고 단정하지 않는다★ */}
            {profitTrend.notice && (
              <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">{profitTrend.notice.hint}</div>
            )}

            <div className="mt-2 text-[10px] text-[#9999bb]">일별 손익</div>
            <div className="flex gap-0.5 mt-1">
              {profitTrend.points.slice(-20).map((d, i) => (
                <div
                  key={i}
                  title={`${d.date}: ${d.daily >= 0 ? "+" : ""}${fmt(d.daily)}`}
                  className={`flex-1 rounded-sm ${d.daily >= 0 ? "bg-[#FF231F]" : "bg-[#007AFF]"} opacity-70`}
                  style={{ height: `${Math.max(2, Math.abs(d.daily) / 5000)}px` }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Theme Tab */}
        {activeTab === "theme" && (
          <div className="h-full">
            <ThemeScreen />
          </div>
        )}

        {/* Multi OrderBook Tab */}
        {activeTab === "multiob" && (
          <div className="h-full">
            <MultiOrderBook />
          </div>
        )}

        {/* AI Report Tab */}
        {activeTab === "aiReport" && (
          <div className="h-full">
            <AIReport />
          </div>
        )}

        {/* Crypto Trading Tab */}
        {activeTab === "crypto" && (
          <div className="h-full flex flex-col">
            {/* 섹션 배지 */}
            <div className="flex items-center gap-2 px-2 py-1 border-b border-[#3a2e00] bg-[#1a1500]/80">
              {/* 용어 5체계 정합: 이 탭은 업비트 KRW 마켓 전용 → '코인 KR' ('코인 현물'=CCXT 글로벌 현물과 구분) */}
              <span className="section-badge section-badge-crypto">🟡 코인 KR (업비트)</span>
              <span className="text-[9px] text-[#f59e0b]/50">업비트 KRW 마켓</span>
            </div>
            <div className="flex-1 overflow-auto">
              <CryptoTrading />
            </div>
          </div>
        )}

        {/* Futures Trading Tab */}
        {activeTab === "futures" && (
          <div className="h-full flex flex-col">
            {/* 섹션 배지 */}
            <div className="flex items-center gap-2 px-2 py-1 border-b border-[#2d1f4a] bg-[#0f0a1a]/80">
              <span className="section-badge section-badge-futures">🟣 선물</span>
              <span className="section-badge section-badge-futures-warning">⚠️ 고위험</span>
              <span className="text-[9px] text-[#a855f7]/50">Futures / Derivatives</span>
            </div>
            <div className="flex-1 overflow-auto">
              <FuturesTrading />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
