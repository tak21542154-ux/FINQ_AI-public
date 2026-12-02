/**
 * StrategyPanel.tsx — 메인 전략 패널 (STRATEGY_SPEC.md 2-4 와이어프레임 구현)
 *
 * 매수전략: dgap, 배수(multi), 최대차수(limit_step), 분할매수(bsec/bcnt), 1회금액(pd_amt)
 * 매도전략: 차수별 탭(1~10차), 목표수익(target), 절반매도(target_gravity),
 *           보유선(holdv), 손절(cut), 분할매도(ssec/scnt)
 * 보유현황: 수량/평균가/손익/수익률
 * 차수별 테이블: 차수/매수가/수량/매입금/누적
 * 예상손절가 + 총투입금액
 * [전략실행] [정지] [설정] 버튼
 */
import { useState, useCallback, useEffect, useMemo } from "react";
import { authFetch } from "@/lib/auth";
import { apiFailReason } from "@/lib/apiFailReason";
import {
  STRATEGY_CODE_PLACEHOLDER,
  STRATEGY_NAME_PLACEHOLDER,
  strategyStartFault,
} from "@/lib/strategyPanelSymbol";
import {
  RUN_FLAG_STARTED_TEXT,
  RUN_FLAG_STOPPED_TEXT,
  strategyRunEngineNotice,
  strategyRunStatusView,
} from "@/lib/strategyRunEngineNotice";

// ── 색상 상수 ─────────────────────────────────────────────
const BG_INPUT  = '#1a0f0f';
const BG_PANEL  = '#231815';
const BORDER    = '#2e1f1f';
const BORDER_HL = '#3a2020';
const TEXT_MAIN = '#ffffff';
const TEXT_SUB  = '#858b92';
const TEXT_DIM  = '#4a4a4a';
const RED       = '#c94060';
const RED_DARK  = '#8e0a23';
const BLUE      = '#4a9eff';
const GREEN     = '#30D158';
const GOLD      = '#fff000';

// ── 타입 ──────────────────────────────────────────────────
interface StepStrategy {
  step: number;
  target: number;        // 목표수익률 %
  target_gravity: number; // 절반매도 기준 %
  holdv: number;         // 보유선 %
  cut: number;           // 손절선 %
  ssec: number;          // 분할매도 간격(초)
  scnt: number;          // 분할매도 횟수
}

interface StepData {
  step: number;
  buyPrice: number;
  qty: number;
  amount: number;
  cumQty: number;
  cumAmount: number;
}

interface MainStrategy {
  id?: number;
  shcode: string;
  hname: string;
  pd_amt: number;
  dgap: number;
  multi: number;
  limit_step: number;
  bsec: number;
  bcnt: number;
  step: number;          // 현재 진행 차수
  step_data: StepData[];
  step_stg: StepStrategy[];
  status: string;
}

interface HoldingInfo {
  qty: number;
  avgPrice: number;
  pnl: number;
  pnlRate: number;
  currentStep: number;
  maxStep: number;
}

type ApiStatus = "idle" | "loading" | "ok" | "error";

// ── 기본값 ────────────────────────────────────────────────
const defaultStepStg = (step: number): StepStrategy => ({
  step,
  target: step <= 2 ? 5.0 : step <= 5 ? 3.0 : 2.0,
  target_gravity: 50,
  holdv: -3.0,
  cut: -7.0,
  ssec: 10,
  scnt: 5,
});

const defaultStrategy: MainStrategy = {
  // ★손박음 종목을 걷어냈다(조각 `strategyPanelSymbol`)★ 이 패널은 `strategyId` 를
  //   아무도 넘기지 않아 늘 이 값을 그린다 — 「삼성전자 005930」 을 두면 고객이
  //   고른 적 없는 종목이 ⟪내가 걸어 둔 전략⟫ 처럼 보이고, [▶ 전략실행] 이 그대로
  //   보냈다. 빈 글자로 시작하고 칸은 `placeholder` 로만 말한다(§178).
  shcode: "",
  hname: "",
  pd_amt: 500000,
  dgap: 5.0,
  multi: 1,
  limit_step: 3,
  bsec: 10,
  bcnt: 10,
  step: 0,
  step_data: [],
  step_stg: Array.from({ length: 10 }, (_, i) => defaultStepStg(i + 1)),
  status: "ready",
};

// ── API 유틸 ──────────────────────────────────────────────
/**
 * ★종전 결함★ 이 함수가 ⟪맨 `fetch`⟫ 여서 Authorization 헤더가 ★0개★ 였다.
 *   이 패널이 부르는 네 라우트(`/api/strategy/main` 생성·상세·start·stop)는
 *   전부 `get_current_user`(HTTPBearer · `app/api/deps.py:12`)를 끼고 있어
 *   토큰 없는 요청을 ★전부 거절★ 한다 ⇒ 전략 불러오기는 `catch { }` 에 삼켜
 *   빈 패널로, [전략실행]·[정지] 는 「Not authenticated」 로 끝났다.
 *   ★`authFetch` 로 바꾼다★ — 토큰을 붙이고 401 에는 갱신 후 1회 재시도한다
 *   (형제 화면 `SubStrategy` 가 이미 쓰는 한 벌이다).
 */
async function apiCall(method: string, path: string, body?: object): Promise<any> {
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

// ── 스타일 상수 ───────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  backgroundColor: BG_INPUT,
  border: `1px solid ${BORDER}`,
  borderRadius: '3px',
  color: TEXT_MAIN,
  fontSize: '11px',
  padding: '2px 5px',
  fontFamily: 'monospace',
  textAlign: 'right',
  outline: 'none',
};

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
};

const labelStyle: React.CSSProperties = {
  fontSize: '10px',
  color: TEXT_SUB,
  width: '52px',
  flexShrink: 0,
};

const sectionHeader: React.CSSProperties = {
  fontSize: '10px',
  fontWeight: 'bold',
  color: RED,
  padding: '4px 0 2px',
  borderBottom: `1px solid ${BORDER}`,
  marginBottom: '4px',
  letterSpacing: '0.5px',
};

interface StrategyPanelProps {
  onOpenSettings?: () => void;
  strategyId?: number;
}

export default function StrategyPanel({ onOpenSettings, strategyId }: StrategyPanelProps) {
  const [stg, setStg] = useState<MainStrategy>({ ...defaultStrategy });
  const [activeStepTab, setActiveStepTab] = useState(1);
  const [aiMode, setAiMode] = useState(false);
  const [noConsecutiveBuy, setNoConsecutiveBuy] = useState(false);

  // 보유현황 (실제론 API에서 가져옴)
  const [holding, setHolding] = useState<HoldingInfo>({
    qty: 0, avgPrice: 0, pnl: 0, pnlRate: 0, currentStep: 0, maxStep: 3,
  });

  const [apiStatus, setApiStatus] = useState<ApiStatus>("idle");
  const [apiMsg, setApiMsg] = useState("");

  // 전략 로드
  useEffect(() => {
    if (strategyId) {
      apiCall("GET", `/api/strategy/main/${strategyId}`)
        .then((data: any) => {
          if (data?.strategy) {
            setStg(data.strategy);
            if (data.holding) setHolding(data.holding);
          }
        })
        .catch(() => { /* silent */ });
    }
  }, [strategyId]);

  // 필드 업데이트
  const updateField = useCallback(<K extends keyof MainStrategy>(key: K, val: MainStrategy[K]) => {
    setStg(prev => ({ ...prev, [key]: val }));
  }, []);

  // 차수별 전략 업데이트
  const updateStepStg = useCallback(<K extends keyof StepStrategy>(step: number, key: K, val: StepStrategy[K]) => {
    setStg(prev => ({
      ...prev,
      step_stg: prev.step_stg.map(s => s.step === step ? { ...s, [key]: val } : s),
    }));
  }, []);

  const currentStepStg = useMemo(
    () => stg.step_stg.find(s => s.step === activeStepTab) || defaultStepStg(activeStepTab),
    [stg.step_stg, activeStepTab]
  );

  // 차수별 테이블 데이터 (보유 데이터 + 빈 행)
  const tableData = useMemo(() => {
    const rows: { step: number; buyPrice: string; qty: string; amount: string; cumAmount: string }[] = [];
    let cumQty = 0;
    let cumAmt = 0;

    for (let i = 1; i <= stg.limit_step; i++) {
      const sd = stg.step_data.find(d => d.step === i);
      if (sd) {
        cumQty += sd.qty;
        cumAmt += sd.amount;
        rows.push({
          step: i,
          buyPrice: sd.buyPrice.toLocaleString(),
          qty: `${sd.qty.toLocaleString()} (${cumQty.toLocaleString()})`,
          amount: `${sd.amount.toLocaleString()} (${cumAmt.toLocaleString()})`,
          cumAmount: cumAmt.toLocaleString(),
        });
      } else {
        rows.push({ step: i, buyPrice: '-', qty: '-', amount: '-', cumAmount: '-' });
      }
    }
    return rows;
  }, [stg.step_data, stg.limit_step]);

  // 예상손절가 계산
  const estCutPrice = useMemo(() => {
    if (holding.avgPrice <= 0) return 0;
    const cutPct = currentStepStg.cut;
    return Math.round(holding.avgPrice * (1 + cutPct / 100));
  }, [holding.avgPrice, currentStepStg.cut]);

  // 총투입금액
  const totalInvested = useMemo(() => {
    return stg.step_data.reduce((sum, d) => sum + d.amount, 0);
  }, [stg.step_data]);

  // ── 전략실행 ────────────────────────────────────────────
  const handleStart = useCallback(async () => {
    // ★앞문 — 고객이 고르지 않은 종목으로는 나가지 않는다★ 단추가 꺼져 있어도
    //   엔터·자동완성으로 여기 닿을 수 있으므로 ⟪보내기 직전⟫ 에 한 번 더 센다.
    const fault = strategyStartFault(stg.shcode, stg.hname);
    if (fault !== null) {
      setApiStatus("error");
      setApiMsg("❌ " + fault);
      return;
    }
    setApiStatus("loading");
    setApiMsg("");
    try {
      const payload = {
        shcode: stg.shcode,
        hname: stg.hname,
        pd_amt: stg.pd_amt,
        dgap: stg.dgap,
        multi: stg.multi,
        limit_step: stg.limit_step,
        bsec: stg.bsec,
        bcnt: stg.bcnt,
        step_stg: stg.step_stg,
        ai_mode: aiMode,
        no_consecutive_buy: noConsecutiveBuy,
      };

      if (stg.id) {
        await apiCall("POST", `/api/strategy/main/${stg.id}/start`, payload);
      } else {
        const res = await apiCall("POST", "/api/strategy/main", payload);
        if (res?.id) updateField("id", res.id);
      }
      updateField("status", "running");
      setApiStatus("ok");
      setApiMsg(RUN_FLAG_STARTED_TEXT);
    } catch (e: any) {
      setApiStatus("error");
      setApiMsg("❌ " + (e.message || String(e)));
    }
  }, [stg, aiMode, noConsecutiveBuy, updateField]);

  // ── 전략정지 ────────────────────────────────────────────
  const handleStop = useCallback(async () => {
    setApiStatus("loading");
    setApiMsg("");
    try {
      if (stg.id) {
        await apiCall("POST", `/api/strategy/main/${stg.id}/stop`);
      }
      updateField("status", "stopped");
      setApiStatus("ok");
      setApiMsg(RUN_FLAG_STOPPED_TEXT);
    } catch (e: any) {
      setApiStatus("error");
      setApiMsg("❌ " + (e.message || String(e)));
    }
  }, [stg.id, updateField]);

  // ★누르기 전에 말한다★ 단추의 잠금과 아래 사유 줄이 ⟪같은 한 벌⟫ 을 본다 —
  //   갈라지면 화면이 ⟪왜 안 눌리는지⟫ 를 말하지 못한다.
  const startFault = useMemo(
    () => strategyStartFault(stg.shcode, stg.hname),
    [stg.shcode, stg.hname]
  );

  /* ★상태 글자·색을 화면이 제 손으로 고르지 않는다★ `running` 에 초록 「실행중」 을
     주면 ⟪주문이 나간다⟫ 는 뜻이 되는데, 이 전략을 읽는 엔진이 0곳이다
     (`strategyRunEngineNotice` 머리말 ⑴~⑶). 판정은 그 한 벌이 한다. */
  const runStatus = strategyRunStatusView(stg.status);
  const statusColor = runStatus.tone === "flagged" ? GOLD : runStatus.tone === "stopped" ? RED : TEXT_SUB;
  const statusLabel = runStatus.text;

  return (
    <div
      className="h-full flex flex-col overflow-hidden"
      style={{ backgroundColor: BG_PANEL, border: `1px solid ${BORDER}` }}
    >
      {/* ── 헤더 ── */}
      <div style={{
        backgroundColor: '#1a0f0f',
        padding: '5px 8px',
        borderBottom: `1px solid ${BORDER}`,
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
      }}>
        <span style={{ fontSize: '11px', fontWeight: 'bold', color: RED }}>⚡</span>
        <span style={{ fontSize: '10px', color: TEXT_SUB }}>전략매매</span>
        <span style={{ fontSize: '10px', color: TEXT_DIM }}>—</span>
        <input
          value={stg.hname}
          onChange={e => updateField("hname", e.target.value)}
          placeholder={STRATEGY_NAME_PLACEHOLDER}
          style={{ ...inputStyle, flex: 1, textAlign: 'left', fontWeight: 'bold', backgroundColor: BG_PANEL }}
        />
        <input
          value={stg.shcode}
          onChange={e => updateField("shcode", e.target.value)}
          placeholder={STRATEGY_CODE_PLACEHOLDER}
          style={{ ...inputStyle, width: '58px', color: GREEN, textAlign: 'center', backgroundColor: BG_PANEL }}
        />
        <span style={{ fontSize: '9px', color: statusColor, fontWeight: 'bold' }}>{statusLabel}</span>
      </div>

      {/* ── 폼 영역 ── */}
      <div className="flex-1 overflow-y-auto" style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>

        {/* ── 매수전략 섹션 ── */}
        <div style={sectionHeader}>📉 매수전략</div>

        {/* 하락폭 | 배수 | 최대차수 */}
        <div style={rowStyle}>
          <span style={labelStyle}>하락폭</span>
          <select
            value={stg.dgap}
            onChange={e => updateField("dgap", parseFloat(e.target.value))}
            style={{ ...inputStyle, flex: 'none', width: '50px', color: RED }}
          >
            {[1,2,3,4,5,7,10,15,20].map(v => (
              <option key={v} value={v} style={{ backgroundColor: BG_PANEL }}>-{v}%</option>
            ))}
          </select>
          <span style={{ fontSize: '10px', color: TEXT_DIM }}>|</span>
          <span style={{ ...labelStyle, width: '24px' }}>배수</span>
          <select
            value={stg.multi}
            onChange={e => updateField("multi", parseInt(e.target.value))}
            style={{ ...inputStyle, flex: 'none', width: '46px' }}
          >
            {[1,2,3,4,5,6,7,8,9,10].map(v => (
              <option key={v} value={v} style={{ backgroundColor: BG_PANEL }}>{v}배수</option>
            ))}
          </select>
          <span style={{ fontSize: '10px', color: TEXT_DIM }}>|</span>
          <select
            value={stg.limit_step}
            onChange={e => updateField("limit_step", parseInt(e.target.value))}
            style={{ ...inputStyle, flex: 'none', width: '38px' }}
          >
            {[1,2,3,4,5,6,7,8,9,10].map(v => (
              <option key={v} value={v} style={{ backgroundColor: BG_PANEL }}>{v}차</option>
            ))}
          </select>
        </div>

        {/* 분할매수 | 1회금액 */}
        <div style={rowStyle}>
          <span style={labelStyle}>분할매수</span>
          <input
            type="number"
            value={stg.bsec}
            onChange={e => updateField("bsec", parseInt(e.target.value) || 10)}
            style={{ ...inputStyle, width: '32px' }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>초×</span>
          <input
            type="number"
            value={stg.bcnt}
            onChange={e => updateField("bcnt", parseInt(e.target.value) || 10)}
            style={{ ...inputStyle, width: '32px' }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>회</span>
          <span style={{ fontSize: '10px', color: TEXT_DIM }}>|</span>
          <span style={{ ...labelStyle, width: '34px' }}>1회금</span>
          <input
            type="number"
            value={stg.pd_amt}
            onChange={e => updateField("pd_amt", parseInt(e.target.value) || 500000)}
            style={{ ...inputStyle, flex: 1 }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>원</span>
        </div>

        {/* AI | 연속매수금지 */}
        <div style={{ ...rowStyle, justifyContent: 'flex-end', gap: '4px' }}>
          <button
            onClick={() => setAiMode(v => !v)}
            style={{
              backgroundColor: aiMode ? BLUE : '#2e1f1f',
              border: 'none',
              borderRadius: '3px',
              color: aiMode ? '#fff' : TEXT_SUB,
              fontSize: '9px',
              padding: '2px 6px',
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >AI</button>
          <button
            onClick={() => setNoConsecutiveBuy(v => !v)}
            style={{
              backgroundColor: noConsecutiveBuy ? RED_DARK : '#2e1f1f',
              border: 'none',
              borderRadius: '3px',
              color: noConsecutiveBuy ? '#fff' : TEXT_SUB,
              fontSize: '9px',
              padding: '2px 6px',
              cursor: 'pointer',
            }}
          >연속매수금지</button>
        </div>

        {/* ── 매도전략 섹션 ── */}
        <div style={sectionHeader}>📈 매도전략 — 차수별</div>

        {/* 차수 탭 */}
        <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap' }}>
          {Array.from({ length: stg.limit_step }, (_, i) => i + 1).map(r => (
            <button
              key={r}
              onClick={() => setActiveStepTab(r)}
              style={{
                padding: '2px 5px',
                fontSize: '9px',
                borderRadius: '3px',
                border: `1px solid ${activeStepTab === r ? RED_DARK : BORDER}`,
                backgroundColor: activeStepTab === r ? RED_DARK : BG_INPUT,
                color: activeStepTab === r ? '#fff' : TEXT_SUB,
                cursor: 'pointer',
                fontWeight: activeStepTab === r ? 'bold' : 'normal',
                minWidth: '24px',
              }}
            >{r}차</button>
          ))}
        </div>

        {/* 목표 | 절반매도 */}
        <div style={rowStyle}>
          <span style={labelStyle}>목표</span>
          <input
            type="number"
            step="0.5"
            value={currentStepStg.target}
            onChange={e => updateStepStg(activeStepTab, "target", parseFloat(e.target.value) || 5)}
            style={{ ...inputStyle, width: '38px', color: GREEN }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>%</span>
          <span style={{ fontSize: '10px', color: TEXT_DIM }}>|</span>
          <span style={{ ...labelStyle, width: '42px' }}>절반매도</span>
          <select
            value={currentStepStg.target_gravity}
            onChange={e => updateStepStg(activeStepTab, "target_gravity", parseInt(e.target.value))}
            style={{ ...inputStyle, flex: 'none', width: '46px' }}
          >
            {[0,10,20,30,40,50,60,70,80,90,100].map(v => (
              <option key={v} value={v} style={{ backgroundColor: BG_PANEL }}>{v}%</option>
            ))}
          </select>
        </div>

        {/* 보유선 | 손절 */}
        <div style={rowStyle}>
          <span style={labelStyle}>보유선</span>
          <input
            type="number"
            step="0.5"
            value={currentStepStg.holdv}
            onChange={e => updateStepStg(activeStepTab, "holdv", parseFloat(e.target.value) || -3)}
            style={{ ...inputStyle, width: '38px', color: GOLD }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>%</span>
          <span style={{ fontSize: '10px', color: TEXT_DIM }}>|</span>
          <span style={{ ...labelStyle, width: '24px' }}>손절</span>
          <input
            type="number"
            step="0.5"
            value={currentStepStg.cut}
            onChange={e => updateStepStg(activeStepTab, "cut", parseFloat(e.target.value) || -7)}
            style={{ ...inputStyle, width: '38px', color: RED }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>%</span>
        </div>

        {/* 분할매도 */}
        <div style={rowStyle}>
          <span style={labelStyle}>분할매도</span>
          <input
            type="number"
            value={currentStepStg.ssec}
            onChange={e => updateStepStg(activeStepTab, "ssec", parseInt(e.target.value) || 10)}
            style={{ ...inputStyle, width: '32px' }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>초×</span>
          <input
            type="number"
            value={currentStepStg.scnt}
            onChange={e => updateStepStg(activeStepTab, "scnt", parseInt(e.target.value) || 5)}
            style={{ ...inputStyle, width: '32px' }}
          />
          <span style={{ fontSize: '9px', color: TEXT_DIM }}>회</span>
        </div>

        {/* ── 보유현황 ── */}
        <div style={sectionHeader}>💼 보유현황</div>
        <div style={{
          backgroundColor: BG_INPUT,
          border: `1px solid ${BORDER}`,
          borderRadius: '4px',
          padding: '5px 8px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '3px 12px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>수량</span>
            <span style={{ fontSize: '10px', color: TEXT_MAIN, fontFamily: 'monospace' }}>
              {holding.qty > 0 ? `${holding.qty.toLocaleString()}주` : '-'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>평균가</span>
            <span style={{ fontSize: '10px', color: TEXT_MAIN, fontFamily: 'monospace' }}>
              {holding.avgPrice > 0 ? `${holding.avgPrice.toLocaleString()}원` : '-'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>손익</span>
            <span style={{ fontSize: '10px', color: holding.pnlRate >= 0 ? GREEN : RED, fontFamily: 'monospace' }}>
              {holding.pnl !== 0 ? `${holding.pnl > 0 ? '+' : ''}${holding.pnlRate.toFixed(2)}%` : '-'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>진행</span>
            <span style={{ fontSize: '10px', color: GOLD, fontFamily: 'monospace' }}>
              {holding.currentStep > 0 ? `${holding.currentStep}/${holding.maxStep}차` : '-'}
            </span>
          </div>
        </div>

        {/* ── 차수별 테이블 ── */}
        <div style={sectionHeader}>📊 차수별 테이블</div>
        <div style={{ marginTop: '2px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px' }}>
            <thead>
              <tr style={{ backgroundColor: '#1a0f0f' }}>
                {['차', '매수가', '수량(누적)', '매입금(누적)'].map(h => (
                  <th key={h} style={{
                    padding: '3px 4px',
                    color: TEXT_SUB,
                    textAlign: h === '차' ? 'center' : 'right',
                    border: `1px solid ${BORDER}`,
                    fontWeight: 'normal',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableData.map(row => (
                <tr key={row.step} style={{
                  backgroundColor: row.step % 2 === 0 ? '#1a0f0f' : BG_PANEL,
                }}>
                  <td style={{
                    padding: '2px 4px',
                    color: row.step <= stg.step ? GOLD : TEXT_MAIN,
                    textAlign: 'center',
                    border: `1px solid ${BORDER}`,
                    fontWeight: row.step <= stg.step ? 'bold' : 'normal',
                  }}>{row.step}</td>
                  <td style={{ padding: '2px 4px', color: TEXT_SUB, textAlign: 'right', border: `1px solid ${BORDER}`, fontFamily: 'monospace' }}>{row.buyPrice}</td>
                  <td style={{ padding: '2px 4px', color: TEXT_SUB, textAlign: 'right', border: `1px solid ${BORDER}`, fontFamily: 'monospace' }}>{row.qty}</td>
                  <td style={{ padding: '2px 4px', color: TEXT_SUB, textAlign: 'right', border: `1px solid ${BORDER}`, fontFamily: 'monospace' }}>{row.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ── 예상손절가 + 총투입금액 ── */}
        <div style={{
          backgroundColor: BG_INPUT,
          border: `1px solid ${BORDER}`,
          borderRadius: '3px',
          padding: '4px 8px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>예상손절 </span>
            <span style={{ fontSize: '10px', color: RED, fontFamily: 'monospace', fontWeight: 'bold' }}>
              {estCutPrice > 0 ? `${estCutPrice.toLocaleString()}원` : '-'}
            </span>
          </div>
          <div>
            <span style={{ fontSize: '9px', color: TEXT_DIM }}>총투입 </span>
            <span style={{ fontSize: '10px', color: TEXT_MAIN, fontFamily: 'monospace', fontWeight: 'bold' }}>
              {totalInvested > 0 ? `${totalInvested.toLocaleString()}원` : '-'}
            </span>
          </div>
        </div>
      </div>

      {/* ── 하단: API 메시지 + 액션 버튼 ── */}
      <div style={{ padding: '6px 8px', borderTop: `1px solid ${BORDER}`, flexShrink: 0 }}>
        {apiMsg && (
          <div style={{
            marginBottom: '4px',
            fontSize: '10px',
            /* ★「✅」 를 쓰지 않는다★ [실행]·[정지] 는 ⟪표시⟫ 만 바꾸므로 성공 초록이
               아니라 경고색으로 적는다 — 종전에는 초록 체크가 ⟪주문이 걸렸다⟫ 로 읽혔다. */
            color: apiMsg.startsWith('▶') || apiMsg.startsWith('⏹') ? GOLD : RED,
            textAlign: 'center',
          }}>{apiMsg}</div>
        )}

        {/* ★왜 [▶ 전략실행] 이 안 눌리는지 적는다★ 서버가 뭔가 말한 회(`apiMsg`)에는
            같은 자리에서 두 번 말하지 않는다. 종목이 다 적히면 ★0픽셀★ 이다. */}
        {!apiMsg && startFault !== null && (
          <div style={{
            marginBottom: '4px',
            fontSize: '10px',
            color: GOLD,
            textAlign: 'center',
            lineHeight: 1.35,
          }}>{startFault}</div>
        )}

        {/* ★누르기 전에 말한다★ [▶ 전략실행] 이 하는 일은 ⟪실행 표시를 저장하는 것⟫
            이다 — 이 전략을 받아 주문을 내는 엔진이 0곳이다(근거는 그 한 벌 머리말).
            `apiMsg` 가 같은 사실을 이미 적은 회에는 두 번 말하지 않는다. */}
        {!apiMsg && (
          <div style={{
            marginBottom: '4px',
            fontSize: '10px',
            color: GOLD,
            textAlign: 'left',
            lineHeight: 1.35,
          }}>{strategyRunEngineNotice("main")}</div>
        )}

        <div style={{ display: 'flex', gap: '4px' }}>
          {/* 전략실행 */}
          <button
            onClick={handleStart}
            disabled={apiStatus === 'loading' || stg.status === 'running' || startFault !== null}
            style={{
              flex: 1,
              backgroundColor: stg.status === 'running' ? '#2a4a2a' : GREEN,
              border: 'none',
              borderRadius: '4px',
              color: stg.status === 'running' ? GREEN : '#000',
              fontSize: '11px',
              fontWeight: 'bold',
              padding: '6px',
              cursor: stg.status === 'running' || startFault !== null ? 'not-allowed' : 'pointer',
              letterSpacing: '1px',
              opacity: stg.status === 'running' ? 0.6 : startFault !== null ? 0.5 : 1,
            }}
          >
            {apiStatus === 'loading' ? '⏳...' : '▶ 전략실행'}
          </button>

          {/* 정지 */}
          <button
            onClick={handleStop}
            disabled={apiStatus === 'loading' || stg.status !== 'running'}
            style={{
              flex: 1,
              backgroundColor: stg.status === 'running' ? RED_DARK : '#2e1f1f',
              border: `1px solid ${stg.status === 'running' ? RED : BORDER}`,
              borderRadius: '4px',
              color: stg.status === 'running' ? '#fff' : TEXT_DIM,
              fontSize: '11px',
              fontWeight: 'bold',
              padding: '6px',
              cursor: stg.status !== 'running' ? 'not-allowed' : 'pointer',
              letterSpacing: '1px',
              opacity: stg.status !== 'running' ? 0.5 : 1,
            }}
          >
            ⏹ 정지
          </button>

          {/* 설정 */}
          <button
            onClick={onOpenSettings}
            style={{
              flex: 0.6,
              backgroundColor: '#2e1f1f',
              border: `1px solid ${BORDER}`,
              borderRadius: '4px',
              color: TEXT_SUB,
              fontSize: '11px',
              padding: '6px',
              cursor: 'pointer',
            }}
          >
            ⚙ 설정
          </button>
        </div>
      </div>
    </div>
  );
}
