/**
 * SubStrategy.tsx — 서브 전략 페이지 (STRATEGY_SPEC.md 3-2 와이어프레임)
 *
 * 탭: 모멘텀 / 손절추적 / 그리드 / DCA
 * 기존 StrategyConfigModal.tsx 기능을 이 페이지로 이동
 * 전략 목록 + 생성/편집 + 백테스트
 */
import { useState, useCallback, useEffect } from "react";
import { authFetch } from "@/lib/auth";
import { apiFailReason } from "@/lib/apiFailReason";
import { BRIDGE_URL } from "@/lib/config";
import {
  backtestResultView,
  backtestStatusMessage,
  type BacktestRawLike,
  type BacktestTone,
} from "@/lib/backtestResultView";
import {
  krStockSearchPath,
  parseStockSearch,
  resolveStockQuery,
  stockSearchView,
  SERVER_IDLE,
  type StockHit,
  type StockSearchServer,
} from "@/lib/stockSearch";
import { isStockCode, stockCodeNameView } from "@/lib/stockCodeName";
import { subStrategyCardSymbol, subStrategyUpdateBody } from "@/lib/subStrategyStock";
import { subStrategyListView, type SubStrategyListLoad } from "@/lib/subStrategyList";
import { gridBudgetView } from "@/lib/gridBudgetNote";
import {
  RUN_FLAG_STARTED_TEXT,
  RUN_FLAG_STOPPED_TEXT,
  strategyRunEngineNotice,
  strategyRunStatusView,
} from "@/lib/strategyRunEngineNotice";

// ── 색상 ──────────────────────────────────────────────────
const C = {
  BG: '#1a1a2e',
  BG_PANEL: '#231815',
  BG_INPUT: '#1a0f0f',
  BG_CARD: '#171017',
  BORDER: '#2e1f1f',
  RED: '#c94060',
  RED_DARK: '#8e0a23',
  GREEN: '#30D158',
  BLUE: '#4a9eff',
  GOLD: '#fff000',
  TEXT: '#ffffff',
  TEXT_SUB: '#858b92',
  TEXT_DIM: '#4a4a4a',
} as const;

/** 순수 판정이 낸 색 이름을 이 화면의 색 상수로 옮긴다. */
const BACKTEST_TONE: Record<BacktestTone, string> = {
  green: C.GREEN,
  red: C.RED,
  gold: C.GOLD,
  text: C.TEXT,
  dim: C.TEXT_DIM,
};

// ── 타입 ──────────────────────────────────────────────────
type SubStrategyType = "momentum" | "trailing" | "grid" | "dca";

interface SubStrategyItem {
  id?: number;
  name: string;
  type: SubStrategyType;
  shcode: string;
  hname: string;
  config: SubStrategyConfig;
  invest_amount: number;
  status: string;
  created_at?: string;
}

interface SubStrategyConfig {
  // 모멘텀
  rsi_period?: number;
  rsi_oversold?: number;
  rsi_overbought?: number;
  macd_fast?: number;
  macd_slow?: number;
  macd_signal?: number;
  volume_threshold?: number;
  // 손절추적 (트레일링 스탑)
  trail_pct?: number;
  trail_target?: number;
  trail_stop?: number;
  // 그리드
  grid_count?: number;
  grid_upper?: number;
  grid_lower?: number;
  grid_per_amount?: number;
  // DCA
  dca_interval?: "daily" | "weekly" | "monthly";
  dca_time?: string;
  dca_amount?: number;
  // 공통 매도
  target_pct?: number;
  stop_loss_pct?: number;
}

/**
 * 서버 응답 ★그대로★ — `/api/strategy/sub/{id}/backtest` 는 엔진이 아직 없어
 * `available: false` 와 네 칸 `null` 을 보낸다(§178). 숫자라고 적지 않는다.
 */
type BacktestResult = BacktestRawLike;

// ── API 유틸 ──────────────────────────────────────────────
/**
 * ★종전 결함★ 이 함수가 ⟪맨 `fetch`⟫ 여서 Authorization 헤더가 ★0개★ 였다.
 *   `/api/strategy/sub` 는 `get_current_user`(HTTPBearer)를 끼고 있어
 *   (`app/api/deps.py:12`) 토큰 없는 요청을 ★전부 거절★ 한다 ⇒ 목록은 빈
 *   화면(`loadList` 가 조용히 삼킨다)으로, [저장]·[실행] 은 「Not authenticated」
 *   로 끝났다. ★`authFetch` 로 바꾼다★ — 토큰을 붙이고 401 에는 갱신 후 1회
 *   재시도한다(같은 화면의 종목 검색이 이미 쓰는 한 벌이다).
 */
async function apiCall(method: string, path: string, body?: object): Promise<any> {
  const res = await authFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => String(res.status));
    // 서버가 말한 ⟪사유⟫ 를 고객이 읽을 수 있게 꺼낸다(JSON 덩어리를 그대로 띄우지 않는다).
    throw new Error(apiFailReason(text, res.status));
  }
  return res.json().catch(() => ({ ok: true }));
}

// ── 기본 설정 ─────────────────────────────────────────────
const defaultConfigs: Record<SubStrategyType, SubStrategyConfig> = {
  momentum: {
    rsi_period: 14, rsi_oversold: 30, rsi_overbought: 70,
    macd_fast: 12, macd_slow: 26, macd_signal: 9,
    volume_threshold: 200,
    target_pct: 8.0, stop_loss_pct: 5.0,
  },
  trailing: {
    trail_pct: 3.0, trail_target: 8.0, trail_stop: 5.0,
    target_pct: 8.0, stop_loss_pct: 5.0,
  },
  grid: {
    grid_count: 10, grid_upper: 0, grid_lower: 0,
    grid_per_amount: 100000,
  },
  dca: {
    dca_interval: "daily", dca_time: "09:00", dca_amount: 100000,
  },
};

const newStrategy = (type: SubStrategyType): SubStrategyItem => ({
  name: "",
  type,
  shcode: "",
  hname: "",
  config: { ...defaultConfigs[type] },
  invest_amount: 1000000,
  status: "ready",
});

// ── 스타일 ────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  backgroundColor: C.BG_INPUT,
  border: `1px solid ${C.BORDER}`,
  borderRadius: '4px',
  color: C.TEXT,
  fontSize: '12px',
  padding: '5px 8px',
  fontFamily: 'monospace',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  fontSize: '11px',
  color: C.TEXT_SUB,
  marginBottom: '3px',
  display: 'block',
};

const fieldRow: React.CSSProperties = {
  display: 'flex',
  gap: '10px',
  alignItems: 'flex-start',
};

/** 그리드 탭의 안내 상자 — 종전 미리보기 상자와 ★한 글자도 같은 꼴★ 이다. */
const gridNoteBox: React.CSSProperties = {
  marginTop: '10px',
  padding: '8px',
  backgroundColor: '#0d0d1a',
  border: `1px solid ${C.BORDER}`,
  borderRadius: '4px',
  fontSize: '10px',
  color: C.TEXT_DIM,
  lineHeight: 1.6,
};

// ── 서브 컴포넌트 ─────────────────────────────────────────
function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', ...style }}>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  );
}

function NumField({ label, value, onChange, suffix, step, min, max, style }: {
  label: string; value: number; onChange: (v: number) => void;
  suffix?: string; step?: number; min?: number; max?: number;
  style?: React.CSSProperties;
}) {
  return (
    <Field label={label} style={style}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <input
          type="number"
          value={value}
          step={step ?? 1}
          min={min}
          max={max}
          onChange={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) onChange(v); }}
          style={{ ...inputStyle, textAlign: 'right' }}
        />
        {suffix && <span style={{ fontSize: '11px', color: C.TEXT_SUB, flexShrink: 0 }}>{suffix}</span>}
      </div>
    </Field>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: '11px', fontWeight: 700, color: C.RED_DARK,
      borderBottom: `1px solid ${C.RED_DARK}`,
      paddingBottom: '4px', marginBottom: '8px', marginTop: '6px',
      letterSpacing: '0.5px',
    }}>{children}</div>
  );
}

// ── 탭 정의 ───────────────────────────────────────────────
const TABS: { key: SubStrategyType; label: string; emoji: string }[] = [
  { key: "momentum", label: "모멘텀", emoji: "📈" },
  { key: "trailing", label: "손절추적", emoji: "🔒" },
  { key: "grid",     label: "그리드", emoji: "📐" },
  { key: "dca",      label: "DCA",    emoji: "📅" },
];

// ── 메인 컴포넌트 ─────────────────────────────────────────
export default function SubStrategy() {
  const [activeTab, setActiveTab] = useState<SubStrategyType>("momentum");
  const [list, setList] = useState<SubStrategyItem[]>([]);
  const [editing, setEditing] = useState<SubStrategyItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "testing" | "starting" | "stopping">("idle");
  const [msg, setMsg] = useState("");
  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);

  /* ★그리드 예산 줄이 ⟪예수금⟫ 과는 0회 견줬다★(BACKLOG `ᵈʳᵛ-ʷᵉᵉᵍʳᵈᵇᵍᵗ` ㊂) — `Portfolio.tsx`
     가 쥔 `bridgeDeposit` 은 그 화면의 state라 여기서 못 읽는다(다른 컴포넌트 트리). 20분
     한 조각으로 ⟪가게⟫ 를 떼는 대신, 그 화면과 같은 읽기전용 `/balance` 호출을 여기서
     한 번 더 한다(§178 — 등록을 막지 않고, 못 받으면 조용히 모른다로 남는다). */
  const [bridgeDeposit, setBridgeDeposit] = useState<number | null>(null);
  useEffect(() => {
    fetch(`${BRIDGE_URL}/balance`)
      .then(r => r.json())
      .then(d => { if (d?.ok && typeof d.deposit === "number") setBridgeDeposit(d.deposit); })
      .catch(() => {});
  }, []);

  /* ★목록 조회의 사정을 쥔다★ 종전에는 실패를 통째로 버려(빈 `catch`) 401·500·
     네트워크 끊김이 전부 「전략 없음」 으로 나갔다 — 고객이 ⟪제 전략이 사라졌다⟫ 고
     읽고 같은 전략을 다시 만들 수 있었다(§178). 판정·글자는 `subStrategyList` 한 벌. */
  const [listLoad, setListLoad] = useState<SubStrategyListLoad>({ kind: "loading" });

  /* 목록 로드 — ★`apiCall` 을 쓰지 않는다★ 그 한 벌은 ⟪사유 글자⟫ 를 내주는데
     이 자리가 필요한 것은 ⟪상태코드⟫ 다(401 이면 다시 로그인 · 5xx 면 잠시 후).
     형제 화면이 쓰는 꼴과 같다(`CryptoTrading.fetchBalance`). */
  const loadList = useCallback(async () => {
    let res: Response;
    try {
      res = await authFetch(`/api/strategy/sub?type=${activeTab}`);
    } catch {
      // 응답 자체를 못 받았다 — ⟪0건⟫ 이 아니라 ⟪못 물어봤다⟫ 다.
      setListLoad({ kind: "failed", status: null });
      return;
    }
    if (!res.ok) {
      // ★사유를 남긴다★ 직전 목록은 지우지 않는다(지우면 ⟪사라졌다⟫ 가 더 그럴듯해진다).
      setListLoad({ kind: "failed", status: res.status });
      return;
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      setListLoad({ kind: "badShape" });
      return;
    }
    const rows = (data as { strategies?: unknown } | null)?.strategies;
    if (Array.isArray(rows)) {
      setList(rows as SubStrategyItem[]);
      setListLoad({ kind: "ok", rows: rows.length });
    } else {
      // 받았는데 목록 칸이 없다 — ⟪0건⟫ 이라 단정하지 않는다(§178).
      setListLoad({ kind: "badShape" });
    }
  }, [activeTab]);

  useEffect(() => { loadList(); }, [loadList]);

  // 탭 변경
  const handleTabChange = useCallback((tab: SubStrategyType) => {
    setActiveTab(tab);
    /* ★앞 탭의 줄을 새 탭 이름 아래 두지 않는다★ 조회가 끝나기 전까지는
       ⟪받아 오는 중⟫ 이다 — 모멘텀 전략을 「그리드 전략 목록」 으로 적지 않는다. */
    setList([]);
    setListLoad({ kind: "loading" });
    setEditing(null);
    setIsNew(false);
    setBacktestResult(null);
    setMsg("");
  }, []);

  // 전략 클릭 → 편집
  const handleEdit = useCallback((item: SubStrategyItem) => {
    setEditing({ ...item });
    setCodeTouched(false);
    setCodeServer(SERVER_IDLE);
    setIsNew(false);
    setBacktestResult(null);
    setMsg("");
  }, []);

  // 신규 생성
  const handleNew = useCallback(() => {
    setEditing(newStrategy(activeTab));
    setCodeTouched(false);
    setCodeServer(SERVER_IDLE);
    setIsNew(true);
    setBacktestResult(null);
    setMsg("");
  }, [activeTab]);

  // 설정 변경
  const updateConfig = useCallback(<K extends keyof SubStrategyConfig>(key: K, val: SubStrategyConfig[K]) => {
    setEditing(prev => prev ? { ...prev, config: { ...prev.config, [key]: val } } : null);
  }, []);

  const updateField = useCallback(<K extends keyof SubStrategyItem>(key: K, val: SubStrategyItem[K]) => {
    setEditing(prev => prev ? { ...prev, [key]: val } : null);
  }, []);

  // ──────────────────────────────────────────────────────────────────────
  // ★종목을 ⟪이름으로⟫ 찾는다★
  //
  // ★종전 결함★ 이 화면의 「종목코드」·「종목명」 은 ★맨 입력 두 칸★ 이었다 —
  //   찾는 자리가 0곳이어서 전략을 걸려면 ⟪6자리 코드를 외워 치고⟫ 이름까지
  //   손으로 적어야 했다. 국내 상장종목은 약 2,900개다.
  // ★새 라우트 0개·백엔드 0파일★ 서버 전 종목 검색과 판정·글자 한 벌
  //   (`lib/stockSearch`)은 상단 검색창(`TopToolbar`)이 쓰는 것 ★그대로★ 다.
  // ★이 화면은 기본 종목을 0개 들고 있다★ 그래서 `local: []` 이고
  //   `localScope: false` 다 — 서버가 못 답한 회에 「기본 종목 안에서만
  //   찾았습니다」 라고 적으면 거짓이 된다(§178).
  const [symOpen, setSymOpen] = useState(false);
  const [symServer, setSymServer] = useState<StockSearchServer>(SERVER_IDLE);
  const symQuery = editing?.hname ?? "";

  // 타이핑이 멈춘 뒤에만 한 번 묻는다(250ms) · 떠난 요청은 끊는다.
  //   ★목록에서 전략을 고를 때는 묻지 않는다★ `symOpen` 이 false 면 0회다
  //   (그 회에 `hname` 이 채워지는 것은 고객이 ⟪찾는⟫ 것이 아니다).
  useEffect(() => {
    if (!symOpen) return;
    const q = symQuery.trim();
    if (!q) { setSymServer(SERVER_IDLE); return; }
    const ctl = new AbortController();
    setSymServer(prev => ({ ...prev, kind: "loading" }));
    const timer = setTimeout(() => {
      authFetch(krStockSearchPath(q), { signal: ctl.signal })
        .then(async res => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then(body => setSymServer(parseStockSearch(body)))
        .catch(e => {
          if (ctl.signal.aborted) return;
          // 사유를 지어내지 않는다 — 서버 글자가 없으면 한 벌의 기본 사유를 쓴다.
          void e;
          setSymServer({ kind: "fail", items: [], available: false, reason: "" });
        });
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [symQuery, symOpen]);

  const symView = stockSearchView({
    query: symOpen ? symQuery : "",
    local: [],
    server: symServer,
    localScope: false,
  });

  // 고른 줄이 ★두 칸을 함께★ 채운다 — 코드와 이름이 어긋난 전략이 안 만들어진다.
  const pickSymbol = useCallback((hit: StockHit) => {
    setEditing(prev => prev ? { ...prev, shcode: hit.code, hname: hit.name } : null);
    setSymOpen(false);
    setSymServer(SERVER_IDLE);
    setCodeTouched(false);
    setCodeServer(SERVER_IDLE);
  }, []);

  // ★고를 수 없으면 아무 종목도 지어내지 않는다★ 판정은 `resolveStockQuery` 한 벌.
  const symKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { setSymOpen(false); return; }
    if (e.key !== "Enter") return;
    const hit = resolveStockQuery(symQuery, symView.rows);
    if (hit) pickSymbol(hit);
  };

  // ──────────────────────────────────────────────────────────────────────
  // ★코드를 치면 ⟪종목명을 되찾는다⟫★ (직전 조각의 ⟪반대 방향⟫)
  //
  // ★종전 결함★ 「종목명」 칸은 이름으로 찾게 됐지만, 고객이 아는 것이 ⟪6자리
  //   코드⟫ 뿐이면(증권사 HTS·앱이 코드로 적는다) 이름은 ★손으로 적거나 비워
  //   둬야★ 했다 — 비운 채 저장하면 서버가 그대로 받아
  //   (`strategy_main_sub.py:379`) 좌측 목록에 ⟪이름 없는 카드⟫ 가 섰다.
  // ★새 라우트 0개·백엔드 0파일★ 같은 라우트가 6자리를 ⟪코드 정확일치⟫ 로 받는다.
  // ★목록에서 전략을 고를 때는 0회 묻는다★ `codeTouched` 가 막는다(고객이 코드
  //   칸을 ⟪치는⟫ 회에만 묻는다).
  const [codeTouched, setCodeTouched] = useState(false);
  const [codeServer, setCodeServer] = useState<StockSearchServer>(SERVER_IDLE);
  const codeQuery = editing?.shcode ?? "";

  useEffect(() => {
    if (!codeTouched) return;
    const c = codeQuery.trim();
    if (!isStockCode(c)) { setCodeServer(SERVER_IDLE); return; }
    const ctl = new AbortController();
    setCodeServer(prev => ({ ...prev, kind: "loading" }));
    const timer = setTimeout(() => {
      authFetch(krStockSearchPath(c, 1), { signal: ctl.signal })
        .then(async res => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then(body => setCodeServer(parseStockSearch(body)))
        .catch(e => {
          if (ctl.signal.aborted) return;
          // 사유를 지어내지 않는다 — 글자가 없으면 한 벌의 기본 사유를 쓴다.
          void e;
          setCodeServer({ kind: "fail", items: [], available: false, reason: "" });
        });
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [codeQuery, codeTouched]);

  const codeView = stockCodeNameView({
    code: codeTouched ? codeQuery : "",
    name: editing?.hname ?? "",
    server: codeServer,
  });

  // ★비어 있는 칸만 채운다★ 고객이 적어 둔 이름을 덮지 않는다(한 벌이 판정한다).
  useEffect(() => {
    if (!codeView.fill) return;
    setEditing(prev => (prev && !prev.hname.trim() ? { ...prev, hname: codeView.fill } : prev));
  }, [codeView.fill]);

  // 저장
  const handleSave = useCallback(async () => {
    if (!editing) return;
    setStatus("saving");
    setMsg("");
    try {
      if (isNew) {
        const res = await apiCall("POST", "/api/strategy/sub", {
          name: editing.name,
          type: editing.type,
          shcode: editing.shcode,
          hname: editing.hname,
          config: editing.config,
          invest_amount: editing.invest_amount,
        });
        if (res?.id) {
          setEditing(prev => prev ? { ...prev, id: res.id } : null);
          setIsNew(false);
        }
      } else if (editing.id) {
        // ★고친 종목이 ⟪실제로⟫ 저장된다★ 어제까지 이 본문에 종목 두 칸이 0개여서
        //   종목을 바꿔 저장해도 그대로였다(화면은 「저장 완료」 를 띄웠다). 한 벌이 싣는다.
        await apiCall("PUT", `/api/strategy/sub/${editing.id}`, subStrategyUpdateBody({
          name: editing.name,
          shcode: editing.shcode,
          hname: editing.hname,
          config: editing.config,
          invest_amount: editing.invest_amount,
        }));
      }
      setMsg("✅ 저장 완료");
      loadList();
    } catch (e: any) {
      setMsg("❌ " + (e.message || String(e)));
    }
    setStatus("idle");
  }, [editing, isNew, loadList]);

  // 백테스트
  const handleBacktest = useCallback(async () => {
    if (!editing) return;
    setStatus("testing");
    setMsg("");
    setBacktestResult(null);
    try {
      const res = await apiCall("POST", `/api/strategy/sub/${editing.id || 0}/backtest`, {
        type: editing.type,
        shcode: editing.shcode,
        config: editing.config,
        invest_amount: editing.invest_amount,
      });
      setBacktestResult(res);
      setMsg(backtestStatusMessage(backtestResultView(res)));
    } catch (e: any) {
      setMsg("❌ " + (e.message || String(e)));
    }
    setStatus("idle");
  }, [editing]);

  // 실행
  const handleStart = useCallback(async () => {
    if (!editing?.id) { setMsg("❌ 먼저 저장하세요."); return; }
    setStatus("starting");
    setMsg("");
    try {
      await apiCall("POST", `/api/strategy/sub/${editing.id}/start`);
      setEditing(prev => prev ? { ...prev, status: "running" } : null);
      setMsg(RUN_FLAG_STARTED_TEXT);
      loadList();
    } catch (e: any) {
      setMsg("❌ " + (e.message || String(e)));
    }
    setStatus("idle");
  }, [editing, loadList]);

  // 정지
  // ★왜 생겼나 — 2026-10-17 에 셌다(§178)★ 이 화면의 단추는 [백테스트]·[저장]·
  //   [실행] ★셋뿐★ 이었고, 백엔드에도 `/api/strategy/sub/{id}/stop` 이 ★0개★
  //   였다(메인에는 있었다). 그래서 고객이 [실행] 을 한 번 누르면 그 전략의
  //   ⟪실행 표시⟫ 가 ★영구히 남고 내릴 길이 없었다★ — 좌측 목록 카드는 계속
  //   「● 실행 표시(주문 없음)」 을 적고, `is_active` 를 읽는 백엔드 두 자리
  //   (「실행 중인 전략 목록」 조회 · 파라미터 최적화 제안)가 그것을 계속 집었다.
  //   메인 쪽 `StrategyPanel` 의 [⏹ 정지] 와 ⟪한 벌로⟫ 움직인다(글자·색 포함).
  const handleStop = useCallback(async () => {
    if (!editing?.id) { setMsg("❌ 먼저 저장하세요."); return; }
    setStatus("stopping");
    setMsg("");
    try {
      await apiCall("POST", `/api/strategy/sub/${editing.id}/stop`);
      setEditing(prev => prev ? { ...prev, status: "stopped" } : null);
      setMsg(RUN_FLAG_STOPPED_TEXT);
      loadList();
    } catch (e: any) {
      setMsg("❌ " + (e.message || String(e)));
    }
    setStatus("idle");
  }, [editing, loadList]);

  /* 목록 영역이 적을 것 — 글자·색은 한 벌(`subStrategyList`)이 고른다. */
  const listView = subStrategyListView(
    listLoad.kind === "ok" ? { kind: "ok", rows: list.length } : listLoad,
  );

  return (
    <div style={{
      height: '100%', display: 'flex', flexDirection: 'column',
      backgroundColor: C.BG, color: C.TEXT,
    }}>
      {/* ── 상단 헤더 ── */}
      <div style={{
        padding: '10px 16px',
        borderBottom: `1px solid ${C.BORDER}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#0d0d1a',
      }}>
        <span style={{ fontSize: '14px', fontWeight: 700 }}>🔵 서브 전략</span>
        <button
          onClick={handleNew}
          style={{
            backgroundColor: C.BLUE,
            border: 'none',
            borderRadius: '4px',
            color: '#fff',
            fontSize: '11px',
            fontWeight: 'bold',
            padding: '5px 12px',
            cursor: 'pointer',
          }}
        >+ 전략 생성</button>
      </div>

      {/* ── 탭 바 ── */}
      <div style={{
        display: 'flex',
        borderBottom: `1px solid ${C.BORDER}`,
        backgroundColor: '#0f0f1e',
        flexShrink: 0,
      }}>
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => handleTabChange(t.key)}
            style={{
              flex: 1,
              padding: '9px 4px',
              fontSize: '12px',
              fontWeight: activeTab === t.key ? 700 : 400,
              color: activeTab === t.key ? '#fff' : C.TEXT_SUB,
              backgroundColor: activeTab === t.key ? C.BLUE : 'transparent',
              border: 'none',
              borderBottom: activeTab === t.key ? `2px solid ${C.BLUE}` : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.15s',
            }}
          >{t.emoji} {t.label}</button>
        ))}
      </div>

      {/* ── 본문: 목록 + 편집폼 ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* 좌측: 전략 목록 */}
        <div style={{
          width: '200px',
          borderRight: `1px solid ${C.BORDER}`,
          overflowY: 'auto',
          padding: '8px',
          flexShrink: 0,
        }}>
          <div style={{ fontSize: '10px', color: C.TEXT_DIM, marginBottom: '6px' }}>
            {TABS.find(t => t.key === activeTab)?.label} 전략 목록
          </div>
          {/* ★⟪받는 중⟫·⟪못 받았다⟫·⟪정말 0건⟫ 이 서로 다른 글자다★ 종전에는 셋이
              전부 「전략 없음」 이었다. 고장인 회에는 ⟪직전 목록⟫ 을 지우지 않고
              사유를 그 위에 적는다 — 지우면 ⟪사라졌다⟫ 가 더 그럴듯해진다. */}
          {listView.kind === "note" && (
            <div style={{
              fontSize: '11px',
              color: listView.failed ? C.RED : C.TEXT_DIM,
              padding: list.length === 0 ? '20px 0' : '4px 0 8px',
              textAlign: 'center',
              lineHeight: 1.5,
              wordBreak: 'keep-all',
            }}>
              {listView.note}
            </div>
          )}
          {list.map(item => (
            <div
              key={item.id}
              onClick={() => handleEdit(item)}
              style={{
                padding: '6px 8px',
                marginBottom: '4px',
                backgroundColor: editing?.id === item.id ? '#1a1a3a' : C.BG_CARD,
                border: `1px solid ${editing?.id === item.id ? C.BLUE : C.BORDER}`,
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              <div style={{
                fontSize: '11px',
                color: C.TEXT,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>{item.name || `전략 #${item.id}`}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                {/* ★이름 없이 저장된 전략도 ⟪어느 종목⟫ 인지 보인다★ 이름이 없으면 코드를 적는다. */}
                <span style={{ fontSize: '9px', color: C.TEXT_DIM }}>{subStrategyCardSymbol(item)}</span>
                {/* ★영문을 그대로 적지도, 초록 「실행중」 으로 적지도 않는다★ 종전에는
                    서버의 `running` 을 ★초록 영문★ 으로 찍었다 — 이 전략을 받아 주문을
                    내는 엔진이 0곳인데(`strategyRunEngineNotice` 머리말 ⑴~⑶) 그 색이
                    ⟪돌고 있다⟫ 로 읽혔다. 글자·색은 그 한 벌이 고른다. */}
                {(() => {
                  const st = strategyRunStatusView(item.status);
                  return (
                    <span style={{
                      fontSize: '9px',
                      color: st.tone === 'flagged' ? C.GOLD : st.tone === 'stopped' ? C.RED : C.TEXT_DIM,
                    }}>{st.text}</span>
                  );
                })()}
              </div>
            </div>
          ))}
        </div>

        {/* 우측: 편집 폼 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
          {!editing ? (
            <div style={{ fontSize: '12px', color: C.TEXT_DIM, textAlign: 'center', paddingTop: '40px' }}>
              좌측에서 전략을 선택하거나 [+ 전략 생성]을 누르세요
            </div>
          ) : (
            <>
              {/* 기본 정보 */}
              <SectionTitle>📋 기본 정보</SectionTitle>
              <Field label="전략명">
                <input
                  value={editing.name}
                  onChange={e => updateField("name", e.target.value)}
                  placeholder={`예: 삼성전자 ${TABS.find(t => t.key === editing.type)?.label}`}
                  style={inputStyle}
                />
              </Field>
              <div style={{ ...fieldRow, marginTop: '8px' }}>
                <Field label="종목코드" style={{ flex: 1 }}>
                  <input
                    value={editing.shcode}
                    onChange={e => { updateField("shcode", e.target.value); setCodeTouched(true); }}
                    placeholder="005930"
                    autoComplete="off"
                    style={{ ...inputStyle, color: C.GREEN, fontFamily: 'monospace' }}
                  />
                  {/* ★코드를 치면 이름을 되찾는다★ 비어 있으면 채우고, 적어 둔 이름과
                      어긋나면 ⟪상장 종목명⟫ 을 적어 준다(덮지 않는다 — 고객이 누른다).
                      못 받은 회·없는 코드는 ★사유만★ 적는다(§178 · 0픽셀이 기본). */}
                  {codeView.note && (
                    <div style={{ marginTop: '3px', fontSize: '10px', color: C.TEXT_SUB, lineHeight: 1.45 }}>
                      {codeView.listedName && <span style={{ color: C.GOLD }}>⚠ </span>}
                      {codeView.note}
                      {codeView.listedName && (
                        <button
                          type="button"
                          onClick={() => updateField("hname", codeView.listedName)}
                          style={{
                            marginLeft: '5px', padding: '1px 5px', fontSize: '10px',
                            color: C.TEXT, backgroundColor: C.BG_CARD,
                            border: `1px solid ${C.BORDER}`, borderRadius: '3px', cursor: 'pointer',
                          }}
                        >종목명 채우기</button>
                      )}
                    </div>
                  )}
                </Field>
                {/* ★이름으로 찾는 칸★ 치면 상장목록(약 2,900종목)에서 후보가 서고,
                    고른 줄이 ⟪종목코드·종목명 두 칸⟫ 을 함께 채운다. 어제처럼
                    손으로 적어 두는 것도 ★그대로 된다★(고객이 하던 것을 안 줄인다). */}
                <Field label="종목명 (이름으로 찾기)" style={{ flex: 2, position: 'relative' }}>
                  <input
                    value={editing.hname}
                    onChange={e => { updateField("hname", e.target.value); setSymOpen(true); }}
                    onFocus={() => { if (editing.hname.trim()) setSymOpen(true); }}
                    onKeyDown={symKeyDown}
                    placeholder="삼성전자"
                    autoComplete="off"
                    style={inputStyle}
                  />
                  {(symView.rows.length > 0 || symView.note) && (
                    <div style={{
                      position: 'absolute', top: '100%', left: 0, zIndex: 50,
                      width: '100%', minWidth: '200px', maxHeight: '220px', overflowY: 'auto',
                      marginTop: '2px', borderRadius: '4px',
                      backgroundColor: C.BG_PANEL, border: `1px solid ${C.BORDER}`,
                      boxShadow: '0 6px 20px rgba(0,0,0,0.5)',
                    }}>
                      {symView.rows.map(s => (
                        <div
                          key={s.code}
                          onMouseDown={e => { e.preventDefault(); pickSymbol(s); }}
                          title={s.caution || undefined}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '6px',
                            padding: '5px 7px', fontSize: '11px', cursor: 'pointer',
                            borderBottom: `1px solid ${C.BORDER}`,
                          }}
                        >
                          <span style={{ color: C.TEXT, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                          {/* ★거래소가 붙인 주의는 숨기지 않는다★ 없으면 0픽셀이다. */}
                          {s.caution && <span style={{ color: C.GOLD, fontSize: '10px', flexShrink: 0 }}>⚠</span>}
                          <span style={{ color: C.TEXT_SUB, fontFamily: 'monospace', flexShrink: 0 }}>{s.code}</span>
                        </div>
                      ))}
                      {/* ★못 찾은 회를 ⟪없다⟫ 로 두지 않는다★ 사유를 적는다(§178). */}
                      {symView.note && (
                        <div style={{ padding: '5px 7px', color: C.TEXT_SUB, fontSize: '10px', lineHeight: 1.45 }}>
                          {symView.note}
                        </div>
                      )}
                    </div>
                  )}
                </Field>
              </div>
              <div style={{ marginTop: '8px' }}>
                <NumField
                  label="투자금"
                  value={editing.invest_amount}
                  onChange={v => updateField("invest_amount", v)}
                  step={100000}
                  min={100000}
                  suffix="원"
                />
              </div>

              {/* ── 모멘텀 설정 ── */}
              {editing.type === "momentum" && (
                <>
                  <SectionTitle>📈 매수조건 (RSI + MACD + 거래량)</SectionTitle>
                  <div style={fieldRow}>
                    <NumField label="RSI 기간" value={editing.config.rsi_period ?? 14} onChange={v => updateConfig("rsi_period", v)} step={1} min={5} max={50} style={{ flex: 1 }} />
                    <NumField label="RSI 과매도" value={editing.config.rsi_oversold ?? 30} onChange={v => updateConfig("rsi_oversold", v)} step={1} min={10} max={50} style={{ flex: 1 }} />
                    <NumField label="RSI 과매수" value={editing.config.rsi_overbought ?? 70} onChange={v => updateConfig("rsi_overbought", v)} step={1} min={50} max={90} style={{ flex: 1 }} />
                  </div>
                  <div style={{ ...fieldRow, marginTop: '8px' }}>
                    <NumField label="MACD Fast" value={editing.config.macd_fast ?? 12} onChange={v => updateConfig("macd_fast", v)} step={1} min={3} style={{ flex: 1 }} />
                    <NumField label="MACD Slow" value={editing.config.macd_slow ?? 26} onChange={v => updateConfig("macd_slow", v)} step={1} min={5} style={{ flex: 1 }} />
                    <NumField label="MACD Signal" value={editing.config.macd_signal ?? 9} onChange={v => updateConfig("macd_signal", v)} step={1} min={3} style={{ flex: 1 }} />
                  </div>
                  <div style={{ marginTop: '8px' }}>
                    <NumField label="거래량 조건 (전일 대비 %)" value={editing.config.volume_threshold ?? 200} onChange={v => updateConfig("volume_threshold", v)} step={10} min={100} suffix="%" />
                  </div>
                  <SectionTitle>🎯 매도조건</SectionTitle>
                  <div style={fieldRow}>
                    <NumField label="목표가" value={editing.config.target_pct ?? 8} onChange={v => updateConfig("target_pct", v)} step={0.5} suffix="%" style={{ flex: 1 }} />
                    <NumField label="손절" value={editing.config.stop_loss_pct ?? 5} onChange={v => updateConfig("stop_loss_pct", v)} step={0.5} suffix="%" style={{ flex: 1 }} />
                  </div>
                  <div style={{
                    marginTop: '10px',
                    padding: '8px',
                    backgroundColor: '#0d0d1a',
                    border: `1px solid ${C.BORDER}`,
                    borderRadius: '4px',
                    fontSize: '10px',
                    color: C.TEXT_DIM,
                    lineHeight: 1.6,
                  }}>
                    매수조건: RSI {"<"} {editing.config.rsi_oversold} AND MACD 골든크로스<br/>
                    거래량 {">"} 전일 {editing.config.volume_threshold}%
                  </div>
                </>
              )}

              {/* ── 손절추적 (트레일링 스탑) 설정 ── */}
              {editing.type === "trailing" && (
                <>
                  <SectionTitle>🔒 트레일링 스탑 설정</SectionTitle>
                  <NumField label="추적 하락폭 (고점 대비)" value={editing.config.trail_pct ?? 3} onChange={v => updateConfig("trail_pct", v)} step={0.5} min={0.5} suffix="%" />
                  <div style={{ ...fieldRow, marginTop: '8px' }}>
                    <NumField label="목표가" value={editing.config.trail_target ?? 8} onChange={v => updateConfig("trail_target", v)} step={0.5} suffix="%" style={{ flex: 1 }} />
                    <NumField label="손절" value={editing.config.trail_stop ?? 5} onChange={v => updateConfig("trail_stop", v)} step={0.5} suffix="%" style={{ flex: 1 }} />
                  </div>
                  <div style={{
                    marginTop: '10px',
                    padding: '8px',
                    backgroundColor: '#0d0d1a',
                    border: `1px solid ${C.BORDER}`,
                    borderRadius: '4px',
                    fontSize: '10px',
                    color: C.TEXT_DIM,
                    lineHeight: 1.6,
                  }}>
                    트레일링: 고점 대비 -{editing.config.trail_pct}% 하락 시 매도<br/>
                    목표: +{editing.config.trail_target}% | 손절: -{editing.config.trail_stop}%
                  </div>
                </>
              )}

              {/* ── 그리드 설정 ── */}
              {editing.type === "grid" && (
                <>
                  <SectionTitle>📐 그리드 전략 설정</SectionTitle>
                  <NumField label="격자 수" value={editing.config.grid_count ?? 10} onChange={v => updateConfig("grid_count", v)} step={1} min={2} max={50} suffix="개" />
                  <div style={{ ...fieldRow, marginTop: '8px' }}>
                    <NumField label="상단 가격" value={editing.config.grid_upper ?? 0} onChange={v => updateConfig("grid_upper", v)} step={100} min={0} suffix="원" style={{ flex: 1 }} />
                    <NumField label="하단 가격" value={editing.config.grid_lower ?? 0} onChange={v => updateConfig("grid_lower", v)} step={100} min={0} suffix="원" style={{ flex: 1 }} />
                  </div>
                  <div style={{ marginTop: '8px' }}>
                    <NumField label="격자당 매수금액" value={editing.config.grid_per_amount ?? 100000} onChange={v => updateConfig("grid_per_amount", v)} step={10000} min={10000} suffix="원" />
                  </div>
                  {/* ★가격 띠와 무관한 수는 가격 띠에 가두지 않는다★ 종전에는
                      ⟪격자를 전부 채울 때의 총액⟫ 이 아래 상자 안에 있어서
                      ‹상단·하단 가격›(기본 0)을 넣지 않은 고객에게는 0픽셀이었다.
                      판정·글자는 `lib/gridBudgetNote` 한 벌이고 여기서 짓지 않는다. */}
                  {(() => {
                    const budget = gridBudgetView({
                      investAmount: editing.invest_amount,
                      gridCount: editing.config.grid_count ?? 10,
                      gridPerAmount: editing.config.grid_per_amount ?? 100000,
                      deposit: bridgeDeposit,
                    });
                    if (!budget.totalText) return null;
                    return (
                      <div style={gridNoteBox}>
                        {budget.totalText}
                        {budget.overNote ? (
                          <>
                            <br/>
                            <span style={{ color: C.RED }}>⚠ {budget.overNote}</span>
                          </>
                        ) : null}
                        {budget.depositNote ? (
                          <>
                            <br/>
                            <span style={{ color: C.RED }}>⚠ {budget.depositNote}</span>
                          </>
                        ) : null}
                      </div>
                    );
                  })()}
                  {editing.config.grid_upper && editing.config.grid_lower && editing.config.grid_count ? (
                    <div style={gridNoteBox}>
                      격자 간격: {((editing.config.grid_upper - editing.config.grid_lower) / editing.config.grid_count).toLocaleString()}원
                    </div>
                  ) : null}
                </>
              )}

              {/* ── DCA 설정 ── */}
              {editing.type === "dca" && (
                <>
                  <SectionTitle>📅 DCA (적립식) 설정</SectionTitle>
                  <Field label="매수 주기">
                    <select
                      value={editing.config.dca_interval ?? "daily"}
                      onChange={e => updateConfig("dca_interval", e.target.value as "daily" | "weekly" | "monthly")}
                      style={{ ...inputStyle, cursor: 'pointer' }}
                    >
                      <option value="daily" style={{ backgroundColor: C.BG_INPUT }}>매일</option>
                      <option value="weekly" style={{ backgroundColor: C.BG_INPUT }}>매주</option>
                      <option value="monthly" style={{ backgroundColor: C.BG_INPUT }}>매월</option>
                    </select>
                  </Field>
                  <div style={{ ...fieldRow, marginTop: '8px' }}>
                    <Field label="매수 시간" style={{ flex: 1 }}>
                      <input
                        type="time"
                        value={editing.config.dca_time ?? "09:00"}
                        onChange={e => updateConfig("dca_time", e.target.value)}
                        style={inputStyle}
                      />
                    </Field>
                    <NumField
                      label="1회 매수금액"
                      value={editing.config.dca_amount ?? 100000}
                      onChange={v => updateConfig("dca_amount", v)}
                      step={10000}
                      min={10000}
                      suffix="원"
                      style={{ flex: 1 }}
                    />
                  </div>
                </>
              )}

              {/* ── 백테스트 결과 ── */}
              {backtestResult && (() => {
                const view = backtestResultView(backtestResult);
                return (
                <div style={{ marginTop: '12px' }}>
                  <SectionTitle>📊 백테스트 결과</SectionTitle>
                  {view.kind === 'unavailable' ? (
                    /* 서버가 못 쟀다고 한 회 — 숫자를 0 으로 메우지 않고 사유를 적는다(§178). */
                    <div style={{ fontSize: '10px', color: C.TEXT_SUB, lineHeight: 1.6 }}>
                      {view.reason}
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                        {view.cards.map(({ label, value, tone }) => (
                          <div key={label} style={{
                            backgroundColor: '#0a0a0a',
                            border: `1px solid ${C.BORDER}`,
                            borderRadius: '5px',
                            padding: '6px 8px',
                            textAlign: 'center',
                          }}>
                            <div style={{ fontSize: '9px', color: C.TEXT_DIM, marginBottom: '2px' }}>{label}</div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: BACKTEST_TONE[tone], fontFamily: 'monospace' }}>{value}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ fontSize: '9px', color: '#666', marginTop: '6px' }}>
                        * 과거 데이터 기반 시뮬레이션. 미래 수익 보장 아님.
                      </div>
                    </>
                  )}
                </div>
                );
              })()}

              {/* ── 상태 메시지 ── */}
              {msg && (
                <div style={{
                  marginTop: '10px',
                  fontSize: '11px',
                  textAlign: 'center',
                  /* ★「▶」 에 초록을 주지 않는다★ [실행] 은 ⟪표시⟫ 만 저장하므로
                     성공 초록이 아니라 경고색이다(저장 완료 「✅」 는 그대로 초록). */
                  color: msg.startsWith('✅') ? C.GREEN : (msg.startsWith('▶') || msg.startsWith('⏹')) ? C.GOLD : msg.startsWith('📊') ? C.BLUE : C.RED,
                }}>{msg}</div>
              )}

              {/* ★누르기 전에 말한다★ [▶ 실행] 이 하는 일은 ⟪실행 표시를 저장하는 것⟫
                  이다 — 이 전략을 받아 주문을 내는 엔진이 0곳이다(근거는 그 한 벌 머리말).
                  `msg` 가 같은 사실을 이미 적은 회에는 두 번 말하지 않는다. */}
              {!msg && (
                <div style={{
                  marginTop: '12px',
                  fontSize: '10px',
                  color: C.GOLD,
                  lineHeight: 1.45,
                }}>{strategyRunEngineNotice("sub")}</div>
              )}

              {/* ── 하단 버튼 ── */}
              <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                <button
                  onClick={handleBacktest}
                  disabled={status === "testing"}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: C.BLUE,
                    backgroundColor: '#0a1a2a',
                    border: `1px solid ${C.BLUE}`,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    opacity: status === "testing" ? 0.6 : 1,
                  }}
                >{status === "testing" ? "⏳..." : "📊 백테스트"}</button>

                <button
                  onClick={handleSave}
                  disabled={status === "saving"}
                  style={{
                    flex: 1.2,
                    padding: '8px 0',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#fff',
                    backgroundColor: C.RED_DARK,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    opacity: status === "saving" ? 0.6 : 1,
                  }}
                >{status === "saving" ? "⏳..." : "💾 저장"}</button>

                <button
                  onClick={handleStart}
                  disabled={status === "starting" || !editing.id}
                  style={{
                    flex: 1.2,
                    padding: '8px 0',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#000',
                    backgroundColor: C.GREEN,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    opacity: (status === "starting" || !editing.id) ? 0.6 : 1,
                  }}
                >{status === "starting" ? "⏳..." : "▶ 실행"}</button>

                {/* ★[⏹ 정지]★ 켠 ⟪실행 표시⟫ 를 내린다 — 종전에는 이 화면에 단추도
                    라우트도 0개였다. 잠금·색은 메인 패널의 [⏹ 정지] 와 같은 규칙이다
                    (표시가 켜져 있지 않으면 눌리지 않는다). */}
                <button
                  onClick={handleStop}
                  disabled={status === "stopping" || !editing.id || editing.status !== "running"}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: editing.status === "running" ? '#fff' : C.TEXT_DIM,
                    backgroundColor: editing.status === "running" ? C.RED_DARK : '#2e1f1f',
                    border: `1px solid ${editing.status === "running" ? C.RED : C.BORDER}`,
                    borderRadius: '4px',
                    cursor: editing.status === "running" ? 'pointer' : 'not-allowed',
                    opacity: (status === "stopping" || editing.status !== "running") ? 0.5 : 1,
                  }}
                >{status === "stopping" ? "⏳..." : "⏹ 정지"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
