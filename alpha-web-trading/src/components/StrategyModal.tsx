/**
 * StrategyModal.tsx — 전략 설정 모달
 *
 * 기획서 UI 기준:
 *  - 1차~4차 탭
 *  - 목표선 설정 (목표수익률 + 보유수익비율)
 *  - 보유선 설정 (자동/수동/사용안함)
 *  - 분할 설정 (횟수 + 간격)
 *  - 손절선 설정 (손절비율 + 전량/분할)
 *  - 반격(매대) 설정 (사용여부 + 반격조건%)
 *  - 차수별 매수 계획 미리보기 테이블
 *  - [초기화] [삭제] [저장] 버튼
 */

import React, { useState, useCallback } from 'react';
import { authFetch } from '@/lib/auth';

// ── 타입 정의 ──────────────────────────────────────────────────────────────

interface RoundStrategy {
  /** 목표 수익률 (%) */
  targetProfitPct: number;
  /** 목표 달성 후 보유 수익 비율 (%) — 수익의 N%를 계속 보유 */
  holdProfitRatio: number;
  /** 보유선 모드: 'auto' | 'manual' | 'none' */
  holdMode: 'auto' | 'manual' | 'none';
  /** 보유선 수동 시간(분) */
  holdManualMinutes: number;
  /** 분할 매수 횟수 */
  splitBuyCount: number;
  /** 분할 매수 간격(초) */
  splitBuyInterval: number;
  /** 분할 매도 횟수 */
  splitSellCount: number;
  /** 분할 매도 간격(초) */
  splitSellInterval: number;
  /** 손절 비율 (%) */
  stopLossPct: number;
  /** 손절 방식: 'all' | 'split' */
  stopLossMode: 'all' | 'split';
  /** 반격(매대) 사용 여부 */
  counterattackEnabled: boolean;
  /** 반격 조건 — 손절가 대비 추가 하락 (%) */
  counterattackTriggerPct: number;
}

interface BuyPlanRow {
  round: number;
  dropPct: number;
  multiplier: number;
  baseAmount: number;
  estimatedPrice: number;
  estimatedQty: number;
  estimatedAmount: number;
}

interface StrategyModalProps {
  isOpen: boolean;
  onClose: () => void;
  stockCode?: string;
  stockName?: string;
  currentPrice?: number;
}

// ── 기본값 ──────────────────────────────────────────────────────────────────

const DEFAULT_ROUND_STRATEGY: RoundStrategy = {
  targetProfitPct: 2.0,
  holdProfitRatio: 50,
  holdMode: 'auto',
  holdManualMinutes: 120,
  splitBuyCount: 1,
  splitBuyInterval: 10,
  splitSellCount: 3,
  splitSellInterval: 30,
  stopLossPct: 5.0,
  stopLossMode: 'all',
  counterattackEnabled: false,
  counterattackTriggerPct: 5.0,
};

function createDefaultStrategies(): Record<number, RoundStrategy> {
  return {
    1: { ...DEFAULT_ROUND_STRATEGY },
    2: { ...DEFAULT_ROUND_STRATEGY, targetProfitPct: 2.5, stopLossPct: 6.0 },
    3: { ...DEFAULT_ROUND_STRATEGY, targetProfitPct: 3.0, stopLossPct: 7.0 },
    4: { ...DEFAULT_ROUND_STRATEGY, targetProfitPct: 3.5, stopLossPct: 8.0 },
  };
}

// 차수별 매수 계획 미리보기 계산
function calcBuyPlan(
  baseAmount: number,
  basePrice: number,
  dropRates: number[],
  multipliers: number[],
): BuyPlanRow[] {
  return dropRates.map((drop, idx) => {
    const round = idx + 1;
    const mult = multipliers[idx] ?? 1;
    const estimatedPrice = basePrice * (1 - drop / 100);
    const estimatedAmount = baseAmount * mult;
    const estimatedQty = estimatedPrice > 0 ? Math.floor(estimatedAmount / estimatedPrice) : 0;
    return {
      round,
      dropPct: drop,
      multiplier: mult,
      baseAmount,
      estimatedPrice: Math.round(estimatedPrice),
      estimatedQty,
      estimatedAmount: estimatedQty * Math.round(estimatedPrice),
    };
  });
}

// ── 컴포넌트 ────────────────────────────────────────────────────────────────

export default function StrategyModal({
  isOpen,
  onClose,
  stockCode = '005930',
  stockName = '삼성전자',
  currentPrice = 74800,
}: StrategyModalProps) {
  const [activeRound, setActiveRound] = useState<1 | 2 | 3 | 4>(1);
  const [strategies, setStrategies] = useState<Record<number, RoundStrategy>>(
    createDefaultStrategies,
  );

  // 매수 계획 설정
  const [baseAmount, setBaseAmount] = useState(100000);
  const [dropRates] = useState([3.0, 5.0, 7.0, 10.0]);
  const [multipliers] = useState([1.0, 1.5, 2.0, 3.0]);

  const currentStrategy = strategies[activeRound];

  const updateStrategy = useCallback(
    (patch: Partial<RoundStrategy>) => {
      setStrategies((prev) => ({
        ...prev,
        [activeRound]: { ...prev[activeRound], ...patch },
      }));
    },
    [activeRound],
  );

  const handleReset = () => {
    setStrategies(createDefaultStrategies());
    setActiveRound(1);
  };

  const handleDelete = () => {
    if (window.confirm(`${stockName}(${stockCode}) 전략을 삭제하시겠습니까?`)) {
      onClose();
    }
  };

  const handleSave = async () => {
    try {
      // authFetch: 중앙 config API_BASE + Bearer 자동 부착 + 401 시 refresh 재시도
      const res = await authFetch(`/api/strategy/${stockCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stockCode, stockName, strategies, baseAmount }),
      });
      if (!res.ok) throw new Error(`저장 실패 (${res.status})`);
      alert('전략이 저장되었습니다.');
      onClose();
    } catch (err: any) {
      console.error('전략 저장 오류:', err);
      alert(`전략 저장 실패: ${err.message || '서버 오류'}`);
    }
  };

  const buyPlan = calcBuyPlan(baseAmount, currentPrice, dropRates, multipliers);

  if (!isOpen) return null;

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        {/* 헤더 */}
        <div style={styles.header}>
          <h2 style={styles.title}>
            전략 설정 — {stockName}
            <span style={styles.code}> {stockCode}</span>
          </h2>
          <button onClick={onClose} style={styles.closeBtn}>✕</button>
        </div>

        <div style={styles.body}>
          {/* 차수 탭 */}
          <div style={styles.roundTabs}>
            {([1, 2, 3, 4] as const).map((r) => (
              <button
                key={r}
                onClick={() => setActiveRound(r)}
                style={{
                  ...styles.roundTab,
                  ...(activeRound === r ? styles.roundTabActive : {}),
                }}
              >
                {r}차
              </button>
            ))}
          </div>

          {/* ① 목표선 설정 */}
          <Section title="① 목표선 설정">
            <FormRow label="목표수익률">
              <NumberInput
                value={currentStrategy.targetProfitPct}
                onChange={(v) => updateStrategy({ targetProfitPct: v })}
                step={0.1}
                min={0.1}
              />
              <span style={styles.unit}>%</span>
            </FormRow>
            <FormRow label="보유수익비율">
              <NumberInput
                value={currentStrategy.holdProfitRatio}
                onChange={(v) => updateStrategy({ holdProfitRatio: v })}
                step={5}
                min={0}
                max={100}
              />
              <span style={styles.unit}>%</span>
              <span style={styles.hint}>목표 도달 후 보유 비율</span>
            </FormRow>
          </Section>

          {/* ② 보유선 설정 */}
          <Section title="② 보유선 설정">
            <FormRow label="보유선 모드">
              <RadioGroup
                options={[
                  { value: 'auto', label: '자동' },
                  { value: 'manual', label: '수동' },
                  { value: 'none', label: '사용안함' },
                ]}
                value={currentStrategy.holdMode}
                onChange={(v) => updateStrategy({ holdMode: v as RoundStrategy['holdMode'] })}
              />
            </FormRow>
            {currentStrategy.holdMode === 'manual' && (
              <FormRow label="보유 시간">
                <NumberInput
                  value={currentStrategy.holdManualMinutes}
                  onChange={(v) => updateStrategy({ holdManualMinutes: v })}
                  step={10}
                  min={1}
                />
                <span style={styles.unit}>분</span>
              </FormRow>
            )}
          </Section>

          {/* ③ 분할 설정 */}
          <Section title="③ 분할 설정">
            <FormRow label="분할매수">
              <NumberInput
                value={currentStrategy.splitBuyCount}
                onChange={(v) => updateStrategy({ splitBuyCount: v })}
                step={1}
                min={1}
                max={20}
              />
              <span style={styles.unit}>회</span>
              <NumberInput
                value={currentStrategy.splitBuyInterval}
                onChange={(v) => updateStrategy({ splitBuyInterval: v })}
                step={5}
                min={1}
              />
              <span style={styles.unit}>초</span>
            </FormRow>
            <FormRow label="분할매도">
              <NumberInput
                value={currentStrategy.splitSellCount}
                onChange={(v) => updateStrategy({ splitSellCount: v })}
                step={1}
                min={1}
                max={20}
              />
              <span style={styles.unit}>회</span>
              <NumberInput
                value={currentStrategy.splitSellInterval}
                onChange={(v) => updateStrategy({ splitSellInterval: v })}
                step={5}
                min={1}
              />
              <span style={styles.unit}>초</span>
            </FormRow>
          </Section>

          {/* ④ 손절선 설정 */}
          <Section title="④ 손절선 설정">
            <FormRow label="손절비율">
              <NumberInput
                value={currentStrategy.stopLossPct}
                onChange={(v) => updateStrategy({ stopLossPct: v })}
                step={0.5}
                min={0.5}
              />
              <span style={styles.unit}>%</span>
            </FormRow>
            <FormRow label="손절방식">
              <RadioGroup
                options={[
                  { value: 'all', label: '전량' },
                  { value: 'split', label: '분할' },
                ]}
                value={currentStrategy.stopLossMode}
                onChange={(v) => updateStrategy({ stopLossMode: v as RoundStrategy['stopLossMode'] })}
              />
            </FormRow>
          </Section>

          {/* ⑤ 반격(매대) 설정 */}
          <Section title="⑤ 반격(매대) 설정" highlight>
            <FormRow label="반격 사용">
              <label style={styles.toggle}>
                <input
                  type="checkbox"
                  checked={currentStrategy.counterattackEnabled}
                  onChange={(e) =>
                    updateStrategy({ counterattackEnabled: e.target.checked })
                  }
                  style={{ marginRight: 8 }}
                />
                {currentStrategy.counterattackEnabled ? (
                  <span style={{ color: '#22c55e', fontWeight: 700 }}>사용</span>
                ) : (
                  <span style={{ color: '#94a3b8' }}>사용안함</span>
                )}
              </label>
            </FormRow>
            {currentStrategy.counterattackEnabled && (
              <FormRow label="반격 조건">
                <span style={styles.hint}>손절가 대비</span>
                <NumberInput
                  value={currentStrategy.counterattackTriggerPct}
                  onChange={(v) => updateStrategy({ counterattackTriggerPct: v })}
                  step={0.5}
                  min={0.5}
                />
                <span style={styles.unit}>% 추가 하락 시 재매수</span>
              </FormRow>
            )}
            {currentStrategy.counterattackEnabled && (
              <div style={styles.counterattackInfo}>
                💡 손절 후 추가{' '}
                <strong>{currentStrategy.counterattackTriggerPct}%</strong> 하락 시
                자동 재매수합니다.
              </div>
            )}
          </Section>

          {/* ⑥ 차수별 매수 계획 미리보기 */}
          <Section title="⑥ 차수별 매수 계획 미리보기">
            <div style={styles.previewNote}>
              기준가: {currentPrice.toLocaleString()}원 / 기준금액:{' '}
              <NumberInput
                value={baseAmount}
                onChange={setBaseAmount}
                step={10000}
                min={10000}
              />
              원
            </div>
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHead}>
                  <th style={styles.th}>차수</th>
                  <th style={styles.th}>하락폭</th>
                  <th style={styles.th}>배수</th>
                  <th style={styles.th}>예상가</th>
                  <th style={styles.th}>수량</th>
                  <th style={styles.th}>매수금액</th>
                </tr>
              </thead>
              <tbody>
                {buyPlan.map((row) => (
                  <tr key={row.round} style={row.round === activeRound ? styles.tableRowActive : styles.tableRow}>
                    <td style={styles.td}>{row.round}차</td>
                    <td style={{ ...styles.td, color: '#ef4444' }}>-{row.dropPct}%</td>
                    <td style={styles.td}>{row.multiplier}배</td>
                    <td style={styles.td}>{row.estimatedPrice.toLocaleString()}원</td>
                    <td style={styles.td}>{row.estimatedQty}주</td>
                    <td style={{ ...styles.td, fontWeight: 600 }}>
                      {row.estimatedAmount.toLocaleString()}원
                    </td>
                  </tr>
                ))}
                <tr style={styles.tableTotal}>
                  <td colSpan={4} style={{ ...styles.td, fontWeight: 700 }}>합계</td>
                  <td style={{ ...styles.td, fontWeight: 700 }}>
                    {buyPlan.reduce((s, r) => s + r.estimatedQty, 0)}주
                  </td>
                  <td style={{ ...styles.td, fontWeight: 700, color: '#3b82f6' }}>
                    {buyPlan.reduce((s, r) => s + r.estimatedAmount, 0).toLocaleString()}원
                  </td>
                </tr>
              </tbody>
            </table>
          </Section>
        </div>

        {/* 하단 버튼 */}
        <div style={styles.footer}>
          <button onClick={handleReset} style={styles.btnReset}>초기화</button>
          <button onClick={handleDelete} style={styles.btnDelete}>삭제</button>
          <button onClick={handleSave} style={styles.btnSave}>저장</button>
        </div>
      </div>
    </div>
  );
}

// ── 서브 컴포넌트 ────────────────────────────────────────────────────────────

function Section({
  title,
  highlight,
  children,
}: {
  title: string;
  highlight?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        ...styles.section,
        ...(highlight ? styles.sectionHighlight : {}),
      }}
    >
      <div style={styles.sectionTitle}>{title}</div>
      {children}
    </div>
  );
}

function FormRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={styles.formRow}>
      <span style={styles.formLabel}>{label}</span>
      <div style={styles.formControls}>{children}</div>
    </div>
  );
}

function NumberInput({
  value,
  onChange,
  step = 1,
  min,
  max,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      value={value}
      step={step}
      min={min}
      max={max}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (!isNaN(v)) onChange(v);
      }}
      style={styles.numInput}
    />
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
    <div style={{ display: 'flex', gap: 8 }}>
      {options.map((opt) => (
        <label key={opt.value} style={styles.radioLabel}>
          <input
            type="radio"
            value={opt.value}
            checked={value === opt.value}
            onChange={() => onChange(opt.value)}
            style={{ marginRight: 4 }}
          />
          {opt.label}
        </label>
      ))}
    </div>
  );
}

// ── 스타일 ───────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  modal: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    width: '95%',
    maxWidth: 680,
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    border: '1px solid #334155',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    borderBottom: '1px solid #334155',
  },
  title: {
    margin: 0,
    fontSize: 18,
    fontWeight: 700,
    color: '#f1f5f9',
  },
  code: {
    fontSize: 13,
    color: '#64748b',
    fontWeight: 400,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    fontSize: 20,
    cursor: 'pointer',
    padding: '4px 8px',
    borderRadius: 6,
  },
  body: {
    overflowY: 'auto',
    padding: '16px 20px',
    flex: 1,
  },
  roundTabs: {
    display: 'flex',
    gap: 8,
    marginBottom: 16,
  },
  roundTab: {
    padding: '8px 20px',
    borderRadius: 8,
    border: '1px solid #334155',
    backgroundColor: '#0f172a',
    color: '#94a3b8',
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: 14,
  },
  roundTabActive: {
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
    color: '#fff',
  },
  section: {
    backgroundColor: '#0f172a',
    borderRadius: 12,
    padding: '14px 16px',
    marginBottom: 12,
    border: '1px solid #1e293b',
  },
  sectionHighlight: {
    border: '1px solid #22c55e44',
    backgroundColor: '#052e16',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: 700,
    color: '#60a5fa',
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  formRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  formLabel: {
    minWidth: 80,
    fontSize: 13,
    color: '#94a3b8',
  },
  formControls: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap' as const,
  },
  unit: {
    fontSize: 12,
    color: '#64748b',
  },
  hint: {
    fontSize: 11,
    color: '#475569',
  },
  numInput: {
    width: 80,
    padding: '6px 10px',
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: 6,
    color: '#f1f5f9',
    fontSize: 13,
    textAlign: 'right' as const,
  },
  radioLabel: {
    display: 'flex',
    alignItems: 'center',
    fontSize: 13,
    color: '#cbd5e1',
    cursor: 'pointer',
  },
  toggle: {
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    fontSize: 14,
  },
  counterattackInfo: {
    marginTop: 8,
    padding: '8px 12px',
    backgroundColor: '#052e16',
    borderRadius: 8,
    border: '1px solid #166534',
    fontSize: 12,
    color: '#86efac',
  },
  previewNote: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 10,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: 13,
  },
  tableHead: {
    backgroundColor: '#1e293b',
  },
  th: {
    padding: '8px 10px',
    textAlign: 'center' as const,
    color: '#64748b',
    fontWeight: 600,
    borderBottom: '1px solid #334155',
  },
  tableRow: {
    borderBottom: '1px solid #1e293b',
  },
  tableRowActive: {
    borderBottom: '1px solid #1e293b',
    backgroundColor: '#1e3a5f',
  },
  tableTotal: {
    backgroundColor: '#1e293b',
    borderTop: '2px solid #334155',
  },
  td: {
    padding: '8px 10px',
    textAlign: 'center' as const,
    color: '#cbd5e1',
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 10,
    padding: '14px 20px',
    borderTop: '1px solid #334155',
  },
  btnReset: {
    padding: '10px 20px',
    borderRadius: 8,
    border: '1px solid #334155',
    backgroundColor: '#1e293b',
    color: '#94a3b8',
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: 14,
  },
  btnDelete: {
    padding: '10px 20px',
    borderRadius: 8,
    border: '1px solid #ef444455',
    backgroundColor: '#450a0a',
    color: '#fca5a5',
    fontWeight: 600,
    cursor: 'pointer',
    fontSize: 14,
  },
  btnSave: {
    padding: '10px 28px',
    borderRadius: 8,
    border: 'none',
    backgroundColor: '#3b82f6',
    color: '#fff',
    fontWeight: 700,
    cursor: 'pointer',
    fontSize: 14,
  },
};
