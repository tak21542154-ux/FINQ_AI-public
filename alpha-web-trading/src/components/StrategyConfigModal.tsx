/**
 * StrategyConfigModal.tsx — 전략매매 설정창 (4탭)
 * 탭: [기본설정] [매수조건] [매도조건] [리스크관리]
 * 스타일: 다크 #1e1e1e, 버건디 #8e0a23
 */

import React, { useState, useCallback, useEffect } from "react";
import { authFetch } from "@/lib/auth";
import { apiFailReason } from "@/lib/apiFailReason";
import {
  backtestResultView,
  backtestCurvePoints,
  backtestStatusMessage,
  type BacktestRawLike,
  type BacktestTone,
} from "@/lib/backtestResultView";

// ── 색상 상수 ──────────────────────────────────────────────
const C = {
  BG_MODAL:   "#1e1e1e",
  BG_SECTION: "#171717",
  BG_INPUT:   "#121212",
  BORDER:     "#2e2e2e",
  BURGUNDY:   "#8e0a23",
  BURGUNDY_L: "#a50d2a",
  TEXT:       "#e8e8e8",
  TEXT_SUB:   "#858b92",
  TEXT_DIM:   "#4a4a4a",
  GREEN:      "#30D158",
  RED:        "#c94060",
  BLUE:       "#4a9eff",
  GOLD:       "#fff000",
} as const;

/** 순수 판정이 낸 색 이름을 이 화면의 색 상수로 옮긴다. */
const BACKTEST_TONE: Record<BacktestTone, string> = {
  green: C.GREEN,
  red: C.RED,
  gold: C.GOLD,
  text: C.TEXT,
  dim: C.TEXT_DIM,
};

// ── 타입 정의 ──────────────────────────────────────────────

type TradeType = "dgap" | "split_buy" | "stop_trailing" | "momentum";
type ExecutionMode = "confirm" | "auto";
type HoldPeriod = "day" | "2day" | "unlimited";
type CoinExchange = "upbit" | "bithumb";
type CoinStrategy = "grid" | "dca" | "volatility_breakout" | "momentum_coin";
type AssetType = "stock" | "coin";

export interface StrategyConfig {
  // 기본설정
  strategyName: string;
  stockCode: string;
  stockName: string;
  broker: string;
  account: string;
  tradeType: TradeType;

  // 매수조건
  buyStartPrice: number;
  buyMaxPrice: number;
  startChangeRate: number;
  volumeMultiplier: number;
  buyTimeStart: string;
  buyTimeEnd: string;
  onceAmount: number;
  splitCount: number;
  splitInterval: number;

  // 매도조건
  targetProfit: number;
  target1: number;
  target2: number;
  target3: number;
  stopLoss: number;
  timeStopMinutes: number;
  holdPeriod: HoldPeriod;

  // 리스크관리
  maxInvestAmount: number;
  maxConcurrentStocks: number;
  dailyMaxLoss: number;
  consecutiveLossLimit: number;

  // 실행 모드
  executionMode: ExecutionMode;

  // 넥스트레이드
  useNextTrade: boolean;

  // 코인 설정 (신규)
  assetType: AssetType;
  coinExchange: CoinExchange;
  coinMarket: string;
  coinStrategy: CoinStrategy;
  coinAccessKey: string;
  coinSecretKey: string;
  // 그리드 전략
  gridCount: number;
  gridIntervalPct: number;
  gridPerAmountKrw: number;
  gridPriceUpper: number;
  gridPriceLower: number;
  // DCA 전략
  dcaInterval: "daily" | "weekly" | "monthly";
  dcaBuyTime: string;
  dcaAmountKrw: number;
  // 변동성 돌파 전략
  vbKValue: number;
  vbInvestRatio: number;
  vbTakeProfit: number;
  vbStopLoss: number;
  vbSellAtClose: boolean;
  // 모멘텀(코인) 전략
  coinRsiPeriod: number;
  coinRsiOversold: number;
  coinRsiOverbought: number;
  coinMacdFast: number;
  coinMacdSlow: number;
  coinMacdSignal: number;
  coinCandleInterval: "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
  coinInvestRatio: number;
}

const DEFAULT_CONFIG: StrategyConfig = {
  strategyName: "",
  stockCode: "",
  stockName: "",
  broker: "키움증권",
  account: "",
  tradeType: "dgap",

  buyStartPrice: 0,
  buyMaxPrice: 0,
  startChangeRate: 0,
  volumeMultiplier: 1,
  buyTimeStart: "09:00",
  buyTimeEnd: "15:20",
  onceAmount: 1000000,
  splitCount: 3,
  splitInterval: 10,

  targetProfit: 3.0,
  target1: 0,
  target2: 0,
  target3: 0,
  stopLoss: 5.0,
  timeStopMinutes: 60,
  holdPeriod: "day",

  maxInvestAmount: 10000000,
  maxConcurrentStocks: 3,
  dailyMaxLoss: 500000,
  consecutiveLossLimit: 3,

  executionMode: "confirm",

  useNextTrade: false,

  // 코인 기본값
  assetType: "stock",
  coinExchange: "upbit",
  coinMarket: "KRW-BTC",
  coinStrategy: "dca",
  coinAccessKey: "",
  coinSecretKey: "",
  gridCount: 10,
  gridIntervalPct: 1.0,
  gridPerAmountKrw: 100000,
  gridPriceUpper: 0,
  gridPriceLower: 0,
  dcaInterval: "daily",
  dcaBuyTime: "09:00",
  dcaAmountKrw: 50000,
  vbKValue: 0.5,
  vbInvestRatio: 0.3,
  vbTakeProfit: 3.0,
  vbStopLoss: 2.0,
  vbSellAtClose: true,
  coinRsiPeriod: 14,
  coinRsiOversold: 30,
  coinRsiOverbought: 70,
  coinMacdFast: 12,
  coinMacdSlow: 26,
  coinMacdSignal: 9,
  coinCandleInterval: "1h",
  coinInvestRatio: 0.2,
};

export interface StrategyConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 전략 ID가 있으면 수정 모드, 없으면 신규 생성 */
  strategyId?: number | null;
  /** 기존 설정값 (수정 모드) */
  initialConfig?: Partial<StrategyConfig>;
  /** 저장/실행 성공 후 콜백 */
  onSaved?: () => void;
}

type Tab = "basic" | "buy" | "sell" | "risk" | "coin";

/**
 * ★종전 결함★ 이 함수가 ⟪맨 `fetch`⟫ 여서 Authorization 헤더가 ★0개★ 였다.
 *   이 설정창이 부르는 여덟 라우트(`/api/crypto/exchange-key` ·
 *   `/api/crypto/strategy`(생성·수정·start) · `/api/strategy`(생성·수정) ·
 *   `/api/strategy/run` · `/api/strategy/backtest`)는 ★전부★
 *   `get_current_user`(HTTPBearer · `app/api/deps.py:12`)를 끼고 있어
 *   토큰 없는 요청을 ★전부 거절★ 한다 ⇒ [저장]·[실행]·[백테스트] 가
 *   「Not authenticated」 로 끝났다.
 *   ★`authFetch` 로 바꾼다★ — 토큰을 붙이고 401 에는 갱신 후 1회 재시도한다
 *   (형제 화면 `SubStrategy` 가 이미 쓰는 한 벌이다).
 */
async function apiCall(method: string, path: string, body?: object): Promise<unknown> {
  const res = await authFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => String(res.status));
    // 서버가 말한 ⟪사유⟫ 를 꺼낸다 — JSON 덩어리를 고객 눈에 띄우지 않는다.
    throw new Error(apiFailReason(text, res.status));
  }
  return res.json().catch(() => ({ ok: true }));
}

// ── 공통 인풋 스타일 ───────────────────────────────────────

const inputBase: React.CSSProperties = {
  backgroundColor: C.BG_INPUT,
  border: `1px solid ${C.BURGUNDY}`,
  borderRadius: 4,
  color: C.TEXT,
  fontSize: 12,
  padding: "4px 8px",
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
};

const selectBase: React.CSSProperties = {
  ...inputBase,
  cursor: "pointer",
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  color: C.TEXT_SUB,
  marginBottom: 3,
  display: "block",
};

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 3,
};

const rowStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
};

// ── 서브 컴포넌트 ──────────────────────────────────────────

function Field({
  label,
  children,
  style,
}: {
  label: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ ...fieldStyle, ...style }}>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  );
}

function NumInput({
  value,
  onChange,
  suffix,
  step,
  min,
  max,
  style,
}: {
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 4 }}>
      <input
        type="number"
        value={value}
        step={step ?? 1}
        min={min}
        max={max}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) onChange(v);
        }}
        style={{ ...inputBase, ...style, textAlign: "right" }}
      />
      {suffix && (
        <span style={{ fontSize: 11, color: C.TEXT_SUB, flexShrink: 0 }}>{suffix}</span>
      )}
    </div>
  );
}

function RadioGroup({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
      {options.map((o) => (
        <label
          key={o.value}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            cursor: "pointer",
            fontSize: 12,
            color: value === o.value ? C.BURGUNDY_L : C.TEXT_SUB,
            fontWeight: value === o.value ? 700 : 400,
          }}
        >
          <input
            type="radio"
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            style={{ accentColor: C.BURGUNDY }}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 700,
        color: C.BURGUNDY_L,
        borderBottom: `1px solid ${C.BURGUNDY}`,
        paddingBottom: 5,
        marginBottom: 10,
        letterSpacing: 1,
      }}
    >
      {children}
    </div>
  );
}

// ── 메인 컴포넌트 ──────────────────────────────────────────

export default function StrategyConfigModal({
  isOpen,
  onClose,
  strategyId,
  initialConfig,
  onSaved,
}: StrategyConfigModalProps) {
  const [activeTab, setActiveTab] = useState<Tab>("basic");
  const [cfg, setCfg] = useState<StrategyConfig>({ ...DEFAULT_CONFIG, ...initialConfig });
  const [status, setStatus] = useState<"idle" | "saving" | "running" | "testing" | "ok" | "error">("idle");
  const [msg, setMsg] = useState("");
  /**
   * 서버 응답 ★그대로★ 든다 — `/api/strategy/backtest` 는 실데이터가 없거나 거래
   * 0건이면 `available: false` 와 `null` 을 보내고, `sharpe_ratio`·`equity_curve`
   * 는 ★응답에 없는 칸★ 이다. 여기서 `?? 0` 으로 메우면 화면이 재 본 적 없는
   * 수를 성적으로 적는다(§178).
   */
  const [backtestResult, setBacktestResult] = useState<BacktestRawLike | null>(null);
  const [createdCoinStrategyId, setCreatedCoinStrategyId] = useState<number | null>(null);

  // 초기 설정 변경 시 리셋
  useEffect(() => {
    if (initialConfig) {
      setCfg({ ...DEFAULT_CONFIG, ...initialConfig });
    } else {
      setCfg({ ...DEFAULT_CONFIG });
    }
    setActiveTab("basic");
    setStatus("idle");
    setMsg("");
    setCreatedCoinStrategyId(null);
  }, [isOpen, strategyId]);

  const set = useCallback(<K extends keyof StrategyConfig>(key: K, val: StrategyConfig[K]) => {
    setCfg((prev) => ({ ...prev, [key]: val }));
  }, []);

  if (!isOpen) return null;

  const isEditMode = !!strategyId;

  // ── API 핸들러 ─────────────────────────────────────────

  const buildPayload = () => ({
    name: cfg.strategyName || `${cfg.stockName}(${cfg.stockCode}) 전략`,
    strategy_type: cfg.tradeType.toUpperCase(),
    settings: { ...cfg },
  });

  const handleSave = async () => {
    setStatus("saving");
    setMsg("");

    // 간단한 클라이언트 측 검증
    if (cfg.assetType === "coin" && cfg.coinStrategy === "grid") {
      if (cfg.gridPriceUpper <= cfg.gridPriceLower) {
        setStatus("error");
        setMsg("❌ 그리드 전략: 상단 가격이 하단 가격보다 높아야 합니다.");
        return;
      }
      if (cfg.gridCount < 2) {
        setStatus("error");
        setMsg("❌ 그리드 전략: 격자 수는 최소 2 이상이어야 합니다.");
        return;
      }
    }

    try {
      if (cfg.assetType === "coin") {
        // 1) 저장 API KEY (입력된 경우)
        if (cfg.coinAccessKey || cfg.coinSecretKey) {
          await apiCall("POST", "/api/crypto/exchange-key", {
            exchange: cfg.coinExchange,
            access_key: cfg.coinAccessKey,
            secret_key: cfg.coinSecretKey,
          });
        }

        // 2) 코인 설정 payload 구성
        const coinSettings = {
          // Grid
          grid_count: cfg.gridCount,
          grid_interval_pct: cfg.gridIntervalPct,
          grid_per_amount_krw: cfg.gridPerAmountKrw,
          grid_price_upper: cfg.gridPriceUpper,
          grid_price_lower: cfg.gridPriceLower,
          // DCA
          dca_interval: cfg.dcaInterval,
          dca_buy_time: cfg.dcaBuyTime,
          dca_amount_krw: cfg.dcaAmountKrw,
          // Volatility
          vb_k_value: cfg.vbKValue,
          vb_invest_ratio: cfg.vbInvestRatio,
          vb_take_profit: cfg.vbTakeProfit,
          vb_stop_loss: cfg.vbStopLoss,
          vb_sell_at_close: cfg.vbSellAtClose,
          // Momentum
          coin_rsi_period: cfg.coinRsiPeriod,
          coin_rsi_oversold: cfg.coinRsiOversold,
          coin_rsi_overbought: cfg.coinRsiOverbought,
          coin_macd_fast: cfg.coinMacdFast,
          coin_macd_slow: cfg.coinMacdSlow,
          coin_macd_signal: cfg.coinMacdSignal,
          coin_candle_interval: cfg.coinCandleInterval,
          coin_invest_ratio: cfg.coinInvestRatio,
        };

        if (isEditMode && strategyId) {
          // 수정
          await apiCall("PUT", `/api/crypto/strategy/${strategyId}`, {
            name: cfg.strategyName,
            settings: coinSettings,
          });
          setCreatedCoinStrategyId(strategyId);
        } else {
          // 신규 생성
          const result = await apiCall("POST", "/api/crypto/strategy", {
            name: cfg.strategyName,
            strategy_type: cfg.coinStrategy,
            exchange: cfg.coinExchange,
            market: cfg.coinMarket,
            settings: coinSettings,
          }) as any;
          if (result?.ok && result.strategy_id) {
            setCreatedCoinStrategyId(result.strategy_id);
          }
        }
        setStatus("ok");
        setMsg("✅ 코인 전략 저장됨");
        onSaved?.();
      } else {
        // 주식 전략 (기존 동일)
        const payload = {
          name: cfg.strategyName || `${cfg.stockName}(${cfg.stockCode}) 전략`,
          strategy_type: cfg.tradeType.toUpperCase(),
          settings: { ...cfg },
        };
        if (isEditMode) {
          await apiCall("PUT", `/api/strategy/${strategyId}`, payload);
        } else {
          await apiCall("POST", "/api/strategy", payload);
        }
        setStatus("ok");
        setMsg("✅ 저장됨");
        onSaved?.();
      }
    } catch (e: unknown) {
      setStatus("error");
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    }
  };

  const handleRun = async () => {
    setStatus("running");
    setMsg("");
    try {
      if (cfg.assetType === "coin") {
        const sid = createdCoinStrategyId || strategyId;
        if (!sid) {
          setStatus("error");
          setMsg("❌ 먼저 전략을 저장하세요.");
          return;
        }
        await apiCall("POST", `/api/crypto/strategy/${sid}/start`);
        setStatus("ok");
        setMsg("▶ 코인 전략 실행됨");
        onSaved?.();
      } else {
        await apiCall("POST", "/api/strategy/run", {
          stock_code: cfg.stockCode,
          stock_name: cfg.stockName,
          strategy_type: cfg.tradeType,
          first_buy_price: cfg.buyStartPrice,
          buy_ratio: `${cfg.startChangeRate}%`,
          multiplier: `${cfg.volumeMultiplier}배수`,
          round_count: `${cfg.splitCount}차`,
          stop_loss: cfg.stopLoss,
          repeat: "사용안함",
          settings: { ...cfg },
        });
        setStatus("ok");
        setMsg("▶ 전략 실행됨");
        onSaved?.();
      }
    } catch (e: unknown) {
      setStatus("error");
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    }
  };

  const handleBacktest = async () => {
    // 코인 전략은 백테스트 미지원
    if (cfg.assetType === "coin") {
      setMsg("⚠️ 코인 백테스트는 준비 중입니다.");
      return;
    }
    setStatus("testing");
    setMsg("");
    setBacktestResult(null);
    try {
      const result = await apiCall("POST", "/api/strategy/backtest", {
        stock_code: cfg.stockCode,
        settings: { ...cfg },
      }) as BacktestRawLike;

      setBacktestResult(result);
      setStatus("ok");
      setMsg(backtestStatusMessage(backtestResultView(result)));
    } catch (e: unknown) {
      setStatus("error");
      setMsg("❌ " + (e instanceof Error ? e.message : String(e)));
    }
  };

  // ── 탭 컨텐츠 ─────────────────────────────────────────

  const tabs: { key: Tab; label: string }[] = [
    { key: "basic", label: "기본설정" },
    { key: "buy",   label: "매수조건" },
    { key: "sell",  label: "매도조건" },
    { key: "risk",  label: "리스크관리" },
    { key: "coin",  label: "🪙 코인" },
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.75)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          backgroundColor: C.BG_MODAL,
          border: `1px solid ${C.BURGUNDY}`,
          borderRadius: 8,
          width: "100%",
          maxWidth: 620,
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 16px 48px rgba(0,0,0,0.6)",
          overflow: "hidden",
        }}
      >
        {/* ── 헤더 ── */}
        <div
          style={{
            backgroundColor: "#0d0d0d",
            borderBottom: `1px solid ${C.BURGUNDY}`,
            padding: "10px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 700, color: C.TEXT }}>
            {isEditMode ? "⚙ 전략 수정" : "⚙ 전략 추가"}
            {cfg.stockName && (
              <span style={{ fontSize: 11, color: C.TEXT_SUB, marginLeft: 8 }}>
                — {cfg.stockName} {cfg.stockCode}
              </span>
            )}
          </span>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: C.TEXT_SUB,
              fontSize: 16,
              cursor: "pointer",
              padding: "2px 8px",
            }}
          >
            ✕
          </button>
        </div>

        {/* ── 탭 ── */}
        <div
          style={{
            display: "flex",
            borderBottom: `1px solid ${C.BORDER}`,
            flexShrink: 0,
            backgroundColor: "#0f0f0f",
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              style={{
                flex: 1,
                padding: "8px 4px",
                fontSize: 11,
                fontWeight: activeTab === t.key ? 700 : 400,
                color: activeTab === t.key ? "#fff" : C.TEXT_SUB,
                backgroundColor: activeTab === t.key ? C.BURGUNDY : "transparent",
                border: "none",
                borderBottom: activeTab === t.key ? `2px solid ${C.BURGUNDY_L}` : "2px solid transparent",
                cursor: "pointer",
                transition: "all 0.15s",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ── 탭 내용 ── */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {/* ────────── 기본설정 ────────── */}
          {activeTab === "basic" && (
            <>
              <SectionTitle>📋 기본 정보</SectionTitle>

              <Field label="전략명">
                <input
                  type="text"
                  value={cfg.strategyName}
                  onChange={(e) => set("strategyName", e.target.value)}
                  placeholder="예: 삼성전자 dgap 전략"
                  style={inputBase}
                />
              </Field>

              <div style={{ ...rowStyle }}>
                <Field label="종목 선택 (이름/코드)" style={{ flex: 2 }}>
                  <input
                    type="text"
                    value={cfg.stockName}
                    onChange={(e) => set("stockName", e.target.value)}
                    placeholder="종목명 검색..."
                    style={inputBase}
                  />
                </Field>
                <Field label="종목 코드" style={{ flex: 1 }}>
                  <input
                    type="text"
                    value={cfg.stockCode}
                    onChange={(e) => set("stockCode", e.target.value)}
                    placeholder="005930"
                    style={{ ...inputBase, color: C.GREEN, fontFamily: "monospace" }}
                  />
                </Field>
              </div>

              <div style={rowStyle}>
                <Field label="증권사" style={{ flex: 1 }}>
                  <select
                    value={cfg.broker}
                    onChange={(e) => set("broker", e.target.value)}
                    style={selectBase}
                  >
                    {["키움증권", "대신증권", "LS증권 (이베스트)", "KB증권", "미래에셋증권", "삼성증권", "NH투자증권"].map((b) => (
                      <option key={b} value={b} style={{ backgroundColor: C.BG_INPUT }}>
                        {b}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="계좌" style={{ flex: 1 }}>
                  <input
                    type="text"
                    value={cfg.account}
                    onChange={(e) => set("account", e.target.value)}
                    placeholder="계좌번호 입력"
                    style={inputBase}
                  />
                </Field>
              </div>

              <SectionTitle>📌 매매 유형</SectionTitle>
              <RadioGroup
                options={[
                  { value: "dgap", label: "dgap" },
                  { value: "split_buy", label: "분할매수" },
                  { value: "stop_trailing", label: "손절추적" },
                  { value: "momentum", label: "모멘텀" },
                ]}
                value={cfg.tradeType}
                onChange={(v) => set("tradeType", v as TradeType)}
              />

              {/* ── 실행 모드 ── */}
              <SectionTitle>⚡ 실행 모드</SectionTitle>
              <div style={{ display: "flex", gap: 8 }}>
                {([
                  { value: "confirm", label: "📋 확인 후 실행", desc: "조건 충족 시 팝업으로 고객 확인" },
                  { value: "auto", label: "⚡ 즉시 실행", desc: "확인 없이 자동 실행" },
                ] as { value: ExecutionMode; label: string; desc: string }[]).map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => set("executionMode", opt.value)}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      fontSize: 11,
                      fontWeight: cfg.executionMode === opt.value ? 700 : 400,
                      color: cfg.executionMode === opt.value ? "#fff" : C.TEXT_SUB,
                      backgroundColor: cfg.executionMode === opt.value ? C.BURGUNDY : "#1a1a1a",
                      border: `1px solid ${cfg.executionMode === opt.value ? C.BURGUNDY : C.BORDER}`,
                      borderRadius: 6,
                      cursor: "pointer",
                      transition: "all 0.15s",
                      textAlign: "left" as const,
                    }}
                  >
                    <div>{opt.label}</div>
                    <div style={{ fontSize: 9, color: cfg.executionMode === opt.value ? "rgba(255,255,255,0.7)" : C.TEXT_DIM, marginTop: 2 }}>
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
              {cfg.executionMode === "confirm" && (
                <div style={{ fontSize: 10, color: "#9999bb", padding: "6px 8px", backgroundColor: "#0d0d0d", borderRadius: 4, border: `1px solid ${C.BORDER}` }}>
                  조건 충족 시 확인 후 매수 — 고객이 직접 승인한 종목만 매수 대기에 추가됩니다.
                </div>
              )}
              {cfg.executionMode === "auto" && (
                <div style={{ fontSize: 10, color: "#f7a600", padding: "6px 8px", backgroundColor: "#0d0d0d", borderRadius: 4, border: "1px solid #f7a600" }}>
                  ⚠️ 즉시 실행 모드: 조건 충족 즉시 자동으로 매수 주문이 발생합니다. 신중히 설정하세요.
                </div>
              )}

              {/* ── 넥스트레이드 시간 옵션 ── */}
              <SectionTitle>🕐 거래 시간 설정</SectionTitle>
              <div
                style={{
                  backgroundColor: "#0d0d0d",
                  border: `1px solid ${cfg.useNextTrade ? "#4a9eff" : C.BORDER}`,
                  borderRadius: 6,
                  padding: "10px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  transition: "border-color 0.2s",
                }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor: "pointer",
                    fontSize: 12,
                    color: cfg.useNextTrade ? "#4a9eff" : C.TEXT_SUB,
                    fontWeight: cfg.useNextTrade ? 700 : 400,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={cfg.useNextTrade}
                    onChange={(e) => set("useNextTrade", e.target.checked)}
                    style={{ accentColor: "#4a9eff", width: 14, height: 14 }}
                  />
                  넥스트레이드 시간 활용
                  <span
                    style={{
                      fontSize: 10,
                      color: cfg.useNextTrade ? "#4a9eff" : C.TEXT_DIM,
                      backgroundColor: cfg.useNextTrade ? "rgba(74,158,255,0.1)" : "transparent",
                      border: `1px solid ${cfg.useNextTrade ? "#4a9eff" : C.TEXT_DIM}`,
                      borderRadius: 4,
                      padding: "1px 6px",
                      marginLeft: 4,
                    }}
                  >
                    ATS
                  </span>
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11, color: C.TEXT_SUB }}>운영시간</span>
                  <span
                    style={{
                      fontSize: 12,
                      fontFamily: "monospace",
                      fontWeight: 700,
                      color: cfg.useNextTrade ? "#4a9eff" : C.GREEN,
                    }}
                  >
                    {cfg.useNextTrade ? "08:00 ~ 20:00" : "09:00 ~ 15:30"}
                  </span>
                  <span style={{ fontSize: 10, color: C.TEXT_DIM }}>
                    {cfg.useNextTrade ? "(넥스트레이드 연장거래)" : "(KRX 정규장)"}
                  </span>
                </div>
                {cfg.useNextTrade && (
                  <div
                    style={{
                      fontSize: 10,
                      color: "#4a9eff",
                      backgroundColor: "rgba(74,158,255,0.05)",
                      borderRadius: 4,
                      padding: "6px 8px",
                      lineHeight: 1.6,
                    }}
                  >
                    프리마켓 08:00~08:50 · 메인마켓 09:00~15:20 · 애프터마켓 15:40~20:00
                    <br />
                    스톱지정가호가·중간가호가 주문 사용 가능
                  </div>
                )}
              </div>
            </>
          )}

          {/* ────────── 매수조건 ────────── */}
          {activeTab === "buy" && (
            <>
              <SectionTitle>🟢 매수 가격 조건</SectionTitle>

              <div style={rowStyle}>
                <Field label="매수시작가 (원)" style={{ flex: 1 }}>
                  <NumInput value={cfg.buyStartPrice} onChange={(v) => set("buyStartPrice", v)} step={100} min={0} />
                </Field>
                <Field label="매수상한가 (원)" style={{ flex: 1 }}>
                  <NumInput value={cfg.buyMaxPrice} onChange={(v) => set("buyMaxPrice", v)} step={100} min={0} />
                </Field>
              </div>

              <div style={rowStyle}>
                <Field label="시작 등락률 (%)" style={{ flex: 1 }}>
                  <NumInput
                    value={cfg.startChangeRate}
                    onChange={(v) => set("startChangeRate", v)}
                    step={0.1}
                    suffix="%"
                  />
                </Field>
                <Field label="거래량 조건 (배율)" style={{ flex: 1 }}>
                  <NumInput
                    value={cfg.volumeMultiplier}
                    onChange={(v) => set("volumeMultiplier", v)}
                    step={0.5}
                    min={0.1}
                    suffix="배"
                  />
                </Field>
              </div>

              <SectionTitle>⏰ 매수 시간대</SectionTitle>
              <div style={rowStyle}>
                <Field label="시작 시간" style={{ flex: 1 }}>
                  <input
                    type="time"
                    value={cfg.buyTimeStart}
                    onChange={(e) => set("buyTimeStart", e.target.value)}
                    style={inputBase}
                  />
                </Field>
                <Field label="종료 시간" style={{ flex: 1 }}>
                  <input
                    type="time"
                    value={cfg.buyTimeEnd}
                    onChange={(e) => set("buyTimeEnd", e.target.value)}
                    style={inputBase}
                  />
                </Field>
              </div>

              <SectionTitle>💰 매수 금액/분할</SectionTitle>
              <Field label="1회 매수금액 (원)">
                <NumInput
                  value={cfg.onceAmount}
                  onChange={(v) => set("onceAmount", v)}
                  step={100000}
                  min={10000}
                  suffix="원"
                />
              </Field>

              <div style={rowStyle}>
                <Field label="분할 횟수" style={{ flex: 1 }}>
                  <NumInput value={cfg.splitCount} onChange={(v) => set("splitCount", v)} step={1} min={1} max={20} suffix="회" />
                </Field>
                <Field label="분할 간격 (초)" style={{ flex: 1 }}>
                  <NumInput value={cfg.splitInterval} onChange={(v) => set("splitInterval", v)} step={5} min={1} suffix="초" />
                </Field>
              </div>
            </>
          )}

          {/* ────────── 매도조건 ────────── */}
          {activeTab === "sell" && (
            <>
              <SectionTitle>🎯 목표 수익 설정</SectionTitle>

              <Field label="목표 수익률 (%)">
                <NumInput
                  value={cfg.targetProfit}
                  onChange={(v) => set("targetProfit", v)}
                  step={0.1}
                  min={0.1}
                  suffix="%"
                />
              </Field>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={labelStyle}>분할 매도 목표가 (원)</label>
                <div style={rowStyle}>
                  {(["target1", "target2", "target3"] as const).map((key, i) => (
                    <Field key={key} label={`${i + 1}차 목표가`} style={{ flex: 1 }}>
                      <NumInput
                        value={cfg[key]}
                        onChange={(v) => set(key, v)}
                        step={100}
                        min={0}
                        suffix="원"
                      />
                    </Field>
                  ))}
                </div>
              </div>

              <SectionTitle>🛑 손절 설정</SectionTitle>

              <div style={rowStyle}>
                <Field label="손절 기준 (%)" style={{ flex: 1 }}>
                  <NumInput
                    value={cfg.stopLoss}
                    onChange={(v) => set("stopLoss", v)}
                    step={0.5}
                    min={0.1}
                    suffix="%"
                  />
                </Field>
                <Field label="시간 손절 (n분 후)" style={{ flex: 1 }}>
                  <NumInput
                    value={cfg.timeStopMinutes}
                    onChange={(v) => set("timeStopMinutes", v)}
                    step={10}
                    min={0}
                    suffix="분"
                  />
                </Field>
              </div>

              <Field label="보유 기간 제한">
                <RadioGroup
                  options={[
                    { value: "day", label: "당일" },
                    { value: "2day", label: "2일" },
                    { value: "unlimited", label: "무제한" },
                  ]}
                  value={cfg.holdPeriod}
                  onChange={(v) => set("holdPeriod", v as HoldPeriod)}
                />
              </Field>
            </>
          )}

          {/* ────────── 리스크관리 ────────── */}
          {activeTab === "risk" && (
            <>
              <SectionTitle>🛡 리스크 한도 설정</SectionTitle>

              <Field label="최대 투자금액 (원)">
                <NumInput
                  value={cfg.maxInvestAmount}
                  onChange={(v) => set("maxInvestAmount", v)}
                  step={1000000}
                  min={100000}
                  suffix="원"
                />
              </Field>

              <Field label="최대 동시 종목 수">
                <NumInput
                  value={cfg.maxConcurrentStocks}
                  onChange={(v) => set("maxConcurrentStocks", v)}
                  step={1}
                  min={1}
                  max={20}
                  suffix="종목"
                />
              </Field>

              <Field label="일일 최대 손실 (원)">
                <NumInput
                  value={cfg.dailyMaxLoss}
                  onChange={(v) => set("dailyMaxLoss", v)}
                  step={100000}
                  min={0}
                  suffix="원"
                />
              </Field>

              <Field label="연속 손실 횟수 제한">
                <NumInput
                  value={cfg.consecutiveLossLimit}
                  onChange={(v) => set("consecutiveLossLimit", v)}
                  step={1}
                  min={1}
                  max={20}
                  suffix="회"
                />
              </Field>

              {/* 요약 카드 */}
              <div
                style={{
                  backgroundColor: "#0d0d0d",
                  border: `1px solid ${C.BURGUNDY}`,
                  borderRadius: 6,
                  padding: "10px 14px",
                  marginTop: 4,
                }}
              >
                <div style={{ fontSize: 11, color: C.BURGUNDY_L, fontWeight: 700, marginBottom: 8 }}>
                  📊 설정 요약
                </div>
                {[
                  ["투자 종목", cfg.stockName || "-"],
                  ["매매 유형", cfg.tradeType],
                  ["1회 매수", `${cfg.onceAmount.toLocaleString()}원`],
                  ["목표 수익", `${cfg.targetProfit}%`],
                  ["손절 기준", `${cfg.stopLoss}%`],
                  ["최대 투자", `${cfg.maxInvestAmount.toLocaleString()}원`],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontSize: 11, color: C.TEXT_SUB }}>{k}</span>
                    <span style={{ fontSize: 11, color: C.TEXT, fontFamily: "monospace" }}>{v}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          {/* ────────── 코인 전략 탭 ────────── */}
          {activeTab === "coin" && (
            <>
              {/* 자산 유형 토글 */}
              <SectionTitle>📌 자산 유형</SectionTitle>
              <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                {(["stock", "coin"] as AssetType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => set("assetType", type)}
                    style={{
                      flex: 1,
                      padding: "8px 0",
                      fontSize: 12,
                      fontWeight: cfg.assetType === type ? 700 : 400,
                      color: cfg.assetType === type ? "#fff" : C.TEXT_SUB,
                      backgroundColor: cfg.assetType === type
                        ? type === "coin" ? "#f7a600" : C.BURGUNDY
                        : "#1a1a1a",
                      border: `1px solid ${cfg.assetType === type ? (type === "coin" ? "#f7a600" : C.BURGUNDY) : C.BORDER}`,
                      borderRadius: 6,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {type === "stock" ? "📈 주식" : "🪙 코인"}
                  </button>
                ))}
              </div>

              {cfg.assetType === "coin" && (
                <>
                  {/* 거래소 선택 */}
                  <SectionTitle>🏦 거래소</SectionTitle>
                  <div style={{ display: "flex", gap: 8 }}>
                    {(["upbit", "bithumb"] as CoinExchange[]).map((ex) => (
                      <button
                        key={ex}
                        onClick={() => set("coinExchange", ex)}
                        style={{
                          flex: 1,
                          padding: "8px 0",
                          fontSize: 12,
                          fontWeight: cfg.coinExchange === ex ? 700 : 400,
                          color: cfg.coinExchange === ex ? "#fff" : C.TEXT_SUB,
                          backgroundColor: cfg.coinExchange === ex ? "#4a9eff" : "#1a1a1a",
                          border: `1px solid ${cfg.coinExchange === ex ? "#4a9eff" : C.BORDER}`,
                          borderRadius: 6,
                          cursor: "pointer",
                          transition: "all 0.15s",
                        }}
                      >
                        {ex === "upbit" ? "업비트" : "빗썸"}
                      </button>
                    ))}
                  </div>

                  {/* 코인 선택 */}
                  <SectionTitle>🪙 코인 선택</SectionTitle>
                  <Field label="마켓 코드 (예: KRW-BTC)">
                    <select
                      value={cfg.coinMarket}
                      onChange={(e) => set("coinMarket", e.target.value)}
                      style={selectBase}
                    >
                      {[
                        "KRW-BTC", "KRW-ETH", "KRW-XRP", "KRW-SOL",
                        "KRW-ADA", "KRW-DOGE", "KRW-AVAX", "KRW-DOT",
                        "KRW-MATIC", "KRW-LINK",
                      ].map((m) => (
                        <option key={m} value={m} style={{ backgroundColor: C.BG_INPUT }}>{m}</option>
                      ))}
                    </select>
                  </Field>

                  {/* 코인 전략 선택 */}
                  <SectionTitle>⚙ 전략 선택</SectionTitle>
                  <RadioGroup
                    options={[
                      { value: "grid", label: "그리드" },
                      { value: "dca", label: "DCA" },
                      { value: "volatility_breakout", label: "변동성 돌파" },
                      { value: "momentum_coin", label: "모멘텀" },
                    ]}
                    value={cfg.coinStrategy}
                    onChange={(v) => set("coinStrategy", v as CoinStrategy)}
                  />

                  {/* 전략별 파라미터 */}
                  {cfg.coinStrategy === "grid" && (
                    <>
                      <SectionTitle>📐 그리드 설정</SectionTitle>
                      <div style={rowStyle}>
                        <Field label="그리드 수" style={{ flex: 1 }}>
                          <NumInput value={cfg.gridCount} onChange={(v) => set("gridCount", v)} step={1} min={2} max={50} suffix="개" />
                        </Field>
                        <Field label="간격 (%)" style={{ flex: 1 }}>
                          <NumInput value={cfg.gridIntervalPct} onChange={(v) => set("gridIntervalPct", v)} step={0.1} min={0.1} suffix="%" />
                        </Field>
                      </div>
                      <Field label="그리드당 매수금액">
                        <NumInput value={cfg.gridPerAmountKrw} onChange={(v) => set("gridPerAmountKrw", v)} step={10000} min={10000} suffix="원" />
                      </Field>
                      <div style={rowStyle}>
                        <Field label="상단 가격" style={{ flex: 1 }}>
                          <NumInput value={cfg.gridPriceUpper} onChange={(v) => set("gridPriceUpper", v)} step={1000000} min={0} suffix="원" />
                        </Field>
                        <Field label="하단 가격" style={{ flex: 1 }}>
                          <NumInput value={cfg.gridPriceLower} onChange={(v) => set("gridPriceLower", v)} step={1000000} min={0} suffix="원" />
                        </Field>
                      </div>
                    </>
                  )}

                  {cfg.coinStrategy === "dca" && (
                    <>
                      <SectionTitle>📅 DCA 설정</SectionTitle>
                      <Field label="매수 주기">
                        <select
                          value={cfg.dcaInterval}
                          onChange={(e) => set("dcaInterval", e.target.value as "daily" | "weekly" | "monthly")}
                          style={selectBase}
                        >
                          <option value="daily" style={{ backgroundColor: C.BG_INPUT }}>매일</option>
                          <option value="weekly" style={{ backgroundColor: C.BG_INPUT }}>매주</option>
                          <option value="monthly" style={{ backgroundColor: C.BG_INPUT }}>매월</option>
                        </select>
                      </Field>
                      <div style={rowStyle}>
                        <Field label="매수 시간" style={{ flex: 1 }}>
                          <input
                            type="time"
                            value={cfg.dcaBuyTime}
                            onChange={(e) => set("dcaBuyTime", e.target.value)}
                            style={inputBase}
                          />
                        </Field>
                        <Field label="1회 매수금액" style={{ flex: 1 }}>
                          <NumInput value={cfg.dcaAmountKrw} onChange={(v) => set("dcaAmountKrw", v)} step={10000} min={5000} suffix="원" />
                        </Field>
                      </div>
                    </>
                  )}

                  {cfg.coinStrategy === "volatility_breakout" && (
                    <>
                      <SectionTitle>📊 변동성 돌파 설정</SectionTitle>
                      <div style={rowStyle}>
                        <Field label="K 계수 (0.3~0.7)" style={{ flex: 1 }}>
                          <NumInput value={cfg.vbKValue} onChange={(v) => set("vbKValue", v)} step={0.05} min={0.1} max={1.0} />
                        </Field>
                        <Field label="투자 비율" style={{ flex: 1 }}>
                          <NumInput value={cfg.vbInvestRatio} onChange={(v) => set("vbInvestRatio", v)} step={0.05} min={0.05} max={1.0} suffix="%" />
                        </Field>
                      </div>
                      <div style={rowStyle}>
                        <Field label="목표 수익률" style={{ flex: 1 }}>
                          <NumInput value={cfg.vbTakeProfit} onChange={(v) => set("vbTakeProfit", v)} step={0.5} min={0.5} suffix="%" />
                        </Field>
                        <Field label="손절 기준" style={{ flex: 1 }}>
                          <NumInput value={cfg.vbStopLoss} onChange={(v) => set("vbStopLoss", v)} step={0.5} min={0.5} suffix="%" />
                        </Field>
                      </div>
                      <Field label="종가에 청산">
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12, color: C.TEXT }}>
                          <input
                            type="checkbox"
                            checked={cfg.vbSellAtClose}
                            onChange={(e) => set("vbSellAtClose", e.target.checked)}
                            style={{ accentColor: C.BURGUNDY }}
                          />
                          당일 종가(23:59) 자동 청산
                        </label>
                      </Field>
                    </>
                  )}

                  {cfg.coinStrategy === "momentum_coin" && (
                    <>
                      <SectionTitle>📈 모멘텀(RSI/MACD) 설정</SectionTitle>
                      <Field label="캔들 단위">
                        <select
                          value={cfg.coinCandleInterval}
                          onChange={(e) => set("coinCandleInterval", e.target.value as typeof cfg.coinCandleInterval)}
                          style={selectBase}
                        >
                          {["1m", "5m", "15m", "1h", "4h", "1d"].map((v) => (
                            <option key={v} value={v} style={{ backgroundColor: C.BG_INPUT }}>{v}</option>
                          ))}
                        </select>
                      </Field>
                      <div style={rowStyle}>
                        <Field label="RSI 기간" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinRsiPeriod} onChange={(v) => set("coinRsiPeriod", v)} step={1} min={5} max={50} />
                        </Field>
                        <Field label="RSI 과매도" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinRsiOversold} onChange={(v) => set("coinRsiOversold", v)} step={1} min={10} max={50} />
                        </Field>
                        <Field label="RSI 과매수" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinRsiOverbought} onChange={(v) => set("coinRsiOverbought", v)} step={1} min={50} max={90} />
                        </Field>
                      </div>
                      <div style={rowStyle}>
                        <Field label="MACD Fast" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinMacdFast} onChange={(v) => set("coinMacdFast", v)} step={1} min={3} />
                        </Field>
                        <Field label="MACD Slow" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinMacdSlow} onChange={(v) => set("coinMacdSlow", v)} step={1} min={5} />
                        </Field>
                        <Field label="Signal" style={{ flex: 1 }}>
                          <NumInput value={cfg.coinMacdSignal} onChange={(v) => set("coinMacdSignal", v)} step={1} min={3} />
                        </Field>
                      </div>
                      <Field label="투자 비율">
                        <NumInput value={cfg.coinInvestRatio} onChange={(v) => set("coinInvestRatio", v)} step={0.05} min={0.05} max={1.0} suffix="비율" />
                      </Field>
                    </>
                  )}

                  {/* API KEY 입력 */}
                  <SectionTitle>🔑 API KEY (암호화 저장)</SectionTitle>
                  <div
                    style={{
                      backgroundColor: "#0d0d0d",
                      border: `1px solid #f7a600`,
                      borderRadius: 6,
                      padding: "10px 14px",
                    }}
                  >
                    <div style={{ fontSize: 10, color: "#f7a600", marginBottom: 8 }}>
                      ⚠️ API KEY는 AES-256 암호화 후 서버에 저장됩니다
                    </div>
                    <Field label="Access Key">
                      <input
                        type="password"
                        value={cfg.coinAccessKey}
                        onChange={(e) => set("coinAccessKey", e.target.value)}
                        placeholder="거래소 API Access Key"
                        style={{ ...inputBase, fontFamily: "monospace" }}
                        autoComplete="off"
                      />
                    </Field>
                    <div style={{ marginTop: 8 }}>
                      <Field label="Secret Key">
                        <input
                          type="password"
                          value={cfg.coinSecretKey}
                          onChange={(e) => set("coinSecretKey", e.target.value)}
                          placeholder="거래소 API Secret Key"
                          style={{ ...inputBase, fontFamily: "monospace" }}
                          autoComplete="off"
                        />
                      </Field>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* ── 백테스트 결과 패널 ── */}
        {backtestResult && (() => {
          const view = backtestResultView(backtestResult);
          const curve = backtestCurvePoints(backtestResult);
          return (
          <div
            style={{
              borderTop: `1px solid ${C.BLUE}`,
              backgroundColor: "#050d15",
              padding: "12px 16px",
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: C.BLUE, marginBottom: 10 }}>
              📊 백테스트 결과
            </div>

            {view.kind === "unavailable" ? (
              /* 서버가 못 쟀다고 한 회 — 숫자를 0 으로 메우지 않고 사유를 적는다(§178). */
              <div style={{ fontSize: 10, color: C.TEXT_SUB, lineHeight: 1.6 }}>{view.reason}</div>
            ) : (
              <>
                {/* 지표 — 서버가 ⟪실제로 보낸⟫ 칸만 그린다 */}
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${view.cards.length}, 1fr)`, gap: 8, marginBottom: 10 }}>
                  {view.cards.map(({ label, value, tone }) => (
                    <div
                      key={label}
                      style={{
                        backgroundColor: "#0a0a0a",
                        border: `1px solid ${C.BORDER}`,
                        borderRadius: 5,
                        padding: "6px 8px",
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: 9, color: C.TEXT_DIM, marginBottom: 3 }}>{label}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: BACKTEST_TONE[tone], fontFamily: "monospace" }}>{value}</div>
                    </div>
                  ))}
                </div>

                {/* 백테스트 면책 */}
                <div style={{ fontSize: 9, color: "#666688", marginBottom: 6, lineHeight: 1.5 }}>
                  * 과거 데이터 기반 시뮬레이션입니다. 미래 수익을 보장하지 않습니다.
                </div>
              </>
            )}

            {/* 누적 수익률 라인 차트 (SVG) — 곡선이 ⟪실제로 온⟫ 회에만 그린다 */}
            {curve && (() => {
              const eq = curve;
              const W = 540, H = 60;
              const minV = Math.min(...eq);
              const maxV = Math.max(...eq);
              const range = maxV - minV || 1;
              const toX = (i: number) => (i / (eq.length - 1)) * W;
              const toY = (v: number) => H - ((v - minV) / range) * (H - 8) - 4;
              const pts = eq.map((v, i) => `${toX(i)},${toY(v)}`).join(" ");
              const areaPath = `M ${toX(0)},${H} L ${eq.map((v, i) => `${toX(i)},${toY(v)}`).join(" L ")} L ${toX(eq.length - 1)},${H} Z`;
              const final = eq[eq.length - 1];
              const isPos = final >= 100;
              const lineColor = isPos ? C.GREEN : C.RED;
              return (
                <div style={{ backgroundColor: "#0a0a0a", border: `1px solid ${C.BORDER}`, borderRadius: 5, padding: "6px 8px" }}>
                  <div style={{ fontSize: 9, color: C.TEXT_DIM, marginBottom: 4 }}>누적 수익률 곡선</div>
                  <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: 60 }}>
                    {/* Zero line */}
                    <line x1="0" y1={toY(100)} x2={W} y2={toY(100)} stroke={C.BORDER} strokeWidth="0.8" strokeDasharray="3,3" />
                    {/* Area fill */}
                    <path d={areaPath} fill={lineColor} opacity="0.08" />
                    {/* Line */}
                    <polyline points={pts} fill="none" stroke={lineColor} strokeWidth="1.5" />
                    {/* End dot */}
                    <circle cx={toX(eq.length - 1)} cy={toY(final)} r="3" fill={lineColor} />
                  </svg>
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 2 }}>
                    <span style={{ fontSize: 9, color: C.TEXT_DIM }}>시작</span>
                    <span style={{ fontSize: 9, color: lineColor, fontFamily: "monospace", fontWeight: 700 }}>
                      {isPos ? "+" : ""}{Math.round((final - 100) * 10) / 10}%
                    </span>
                    <span style={{ fontSize: 9, color: C.TEXT_DIM }}>현재</span>
                  </div>
                </div>
              );
            })()}
          </div>
          );
        })()}

        {/* ── 상태 메시지 ── */}
        {msg && (
          <div
            style={{
              padding: "6px 16px",
              fontSize: 11,
              textAlign: "center",
              backgroundColor: "#0d0d0d",
              color: msg.startsWith("❌") ? C.RED : msg.startsWith("📊") ? C.BLUE : C.GREEN,
              borderTop: `1px solid ${C.BORDER}`,
            }}
          >
            {msg}
          </div>
        )}

        {/* ── 하단 버튼 ── */}
        <div
          style={{
            display: "flex",
            gap: 8,
            padding: "10px 16px",
            borderTop: `1px solid ${C.BORDER}`,
            backgroundColor: "#0d0d0d",
            flexShrink: 0,
          }}
        >
          {/* 백테스트 */}
          <button
            onClick={handleBacktest}
            disabled={status === "testing" || cfg.assetType === "coin"}
            style={{
              flex: 1,
              padding: "8px 0",
              fontSize: 11,
              fontWeight: 700,
              color: cfg.assetType === "coin" ? C.TEXT_DIM : C.BLUE,
              backgroundColor: cfg.assetType === "coin" ? "#1a1a1a" : "#0a1a2a",
              border: `1px solid ${cfg.assetType === "coin" ? C.BORDER : C.BLUE}`,
              borderRadius: 4,
              cursor: cfg.assetType === "coin" ? "not-allowed" : "pointer",
              opacity: (status === "testing" || cfg.assetType === "coin") ? 0.6 : 1,
            }}
          >
            {status === "testing" ? "⏳..." : cfg.assetType === "coin" ? "🚫 백테스트" : "📊 백테스트"}
          </button>

          {/* 저장 */}
          <button
            onClick={handleSave}
            disabled={status === "saving"}
            style={{
              flex: 1.2,
              padding: "8px 0",
              fontSize: 11,
              fontWeight: 700,
              color: "#fff",
              backgroundColor: C.BURGUNDY,
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
              opacity: status === "saving" ? 0.6 : 1,
            }}
          >
            {status === "saving" ? "⏳ 저장중..." : "💾 저장"}
          </button>

          {/* 실행 */}
          <button
            onClick={handleRun}
            disabled={status === "running"}
            style={{
              flex: 1.2,
              padding: "8px 0",
              fontSize: 11,
              fontWeight: 700,
              color: "#000",
              backgroundColor: C.GREEN,
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
              opacity: status === "running" ? 0.6 : 1,
            }}
          >
            {status === "running" ? "⏳ 실행중..." : "▶ 실행"}
          </button>

          {/* 닫기 */}
          <button
            onClick={onClose}
            style={{
              flex: 0.8,
              padding: "8px 0",
              fontSize: 11,
              fontWeight: 700,
              color: C.TEXT_SUB,
              backgroundColor: "#1a1a1a",
              border: `1px solid ${C.BORDER}`,
              borderRadius: 4,
              cursor: "pointer",
            }}
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
