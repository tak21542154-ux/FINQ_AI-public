import { describe, it, expect } from 'vitest';
import { scheduledExtremeRows, scheduledExitReasonLabel } from './scheduledBestWorst';

const KR = {
  id: 11,
  symbol: '005930',
  symbol_name: '삼성전자',
  realized_pnl: 123456.4,
  realized_pnl_raw: 123456.4,
  currency: 'KRW',
  realized_pnl_pct: 2.345,
  exit_reason: 'take_profit',
};

const US = {
  id: 22,
  symbol: 'TSLA',
  symbol_name: '테슬라',
  realized_pnl: -120000,
  realized_pnl_raw: -89.2,
  currency: 'USD',
  realized_pnl_pct: -3.1,
  exit_reason: 'stop_loss',
};

describe('scheduledExtremeRows', () => {
  it('청산이 하나도 없으면(서버가 null) 아무 줄도 안 그린다', () => {
    expect(scheduledExtremeRows({ best: null, worst: null, closedTrades: 0 })).toEqual([]);
    expect(scheduledExtremeRows({})).toEqual([]);
  });

  it('best·worst 가 다르면 두 줄을 낸다', () => {
    const rows = scheduledExtremeRows({ best: KR, worst: US, closedTrades: 5 });
    expect(rows.map((r) => r.key)).toEqual(['best', 'worst']);
    expect(rows[0].label).toBe('가장 잘된 청산');
    expect(rows[1].label).toBe('가장 못된 청산');
  });

  it('청산 1건이면 같은 전략이라 한 줄로 합친다 — 두 줄로 그리면 청산이 둘인 줄 안다', () => {
    const rows = scheduledExtremeRows({ best: KR, worst: KR, closedTrades: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('only');
    expect(rows[0].label).toBe('유일한 청산');
  });

  it('id 가 같으면 closedTrades 를 못 믿어도 한 줄로 합친다', () => {
    const rows = scheduledExtremeRows({ best: KR, worst: { ...KR }, closedTrades: 7 });
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('only');
  });

  it('손익이 같아도 서로 다른 전략이면 합치지 않는다', () => {
    const twin = { ...KR, id: 99, symbol: '000660', symbol_name: 'SK하이닉스' };
    const rows = scheduledExtremeRows({ best: KR, worst: twin, closedTrades: 2 });
    expect(rows.map((r) => r.name)).toEqual(['삼성전자', 'SK하이닉스']);
  });

  it('한쪽만 오면 유일한 청산으로 낸다', () => {
    expect(scheduledExtremeRows({ best: KR, worst: null }).map((r) => r.key)).toEqual(['only']);
    expect(scheduledExtremeRows({ best: null, worst: US }).map((r) => r.name)).toEqual(['테슬라']);
  });
});

describe('표기', () => {
  it('손익은 원 단위 반올림 + 부호, 수익률은 소수 2자리', () => {
    const [r] = scheduledExtremeRows({ best: KR, worst: null });
    expect(r.pnlText).toBe('+123,456원');
    expect(r.pctText).toBe('+2.35%');
    expect(r.positive).toBe(true);
  });

  it('손실은 파랑(positive=false)이고 부호가 붙는다', () => {
    const [r] = scheduledExtremeRows({ best: null, worst: US });
    expect(r.pnlText).toBe('-120,000원');
    expect(r.pctText).toBe('-3.10%');
    expect(r.positive).toBe(false);
  });

  it('0원 청산은 수익도 손실도 아니라 색을 안 칠한다', () => {
    const [r] = scheduledExtremeRows({ best: { ...KR, realized_pnl: 0, realized_pnl_pct: 0 }, worst: null });
    expect(r.pnlText).toBe('0원');
    expect(r.pctText).toBe('0.00%');
    expect(r.positive).toBeNull();
  });

  it('원화 환산이 일어난 청산만 원본 통화를 덧붙인다', () => {
    const [us] = scheduledExtremeRows({ best: null, worst: US });
    expect(us.rawText).toBe('USD -89.20');
    const [kr] = scheduledExtremeRows({ best: KR, worst: null });
    expect(kr.rawText).toBeNull();
  });

  it('값이 없으면 0 으로 위장하지 않고 —/빈칸으로 둔다', () => {
    const [r] = scheduledExtremeRows({ best: { id: 1, symbol: 'BTC' }, worst: null });
    expect(r.pnlText).toBe('—');
    expect(r.pctText).toBe('');
    expect(r.rawText).toBeNull();
    expect(r.positive).toBeNull();
    expect(r.name).toBe('BTC');
  });

  it('종목명·심볼이 둘 다 없으면 —', () => {
    const [r] = scheduledExtremeRows({ best: { id: 1, symbol: '  ', symbol_name: '' }, worst: null });
    expect(r.name).toBe('—');
  });
});

describe('scheduledExitReasonLabel', () => {
  it('실전 엔진이 넣는 사유를 고객 말로 바꾼다', () => {
    expect(scheduledExitReasonLabel('take_profit')).toBe('목표가 도달(TP)');
    expect(scheduledExitReasonLabel('stop_loss')).toBe('손절가 도달(SL)');
    expect(scheduledExitReasonLabel('trailing_stop')).toBe('트레일링 스탑');
    expect(scheduledExitReasonLabel('hold_line_stop')).toBe('자동보유선 이탈');
    expect(scheduledExitReasonLabel('circuit_breaker')).toBe('서킷브레이커 정지(주문 연속 실패)');
    expect(scheduledExitReasonLabel('auto_hold_done')).toBe('자동보유 종료');
    expect(scheduledExitReasonLabel('close_time')).toBe('종가 청산');
    // 자동보유선(#8) 두 갈래 — 표에 없어서 영문 내부 이름이 그대로 보이던 자리다
    // (`scheduled_strategy_engine.py:4487`·`:3154` → `:2453` 이 행에 적는다).
    expect(scheduledExitReasonLabel('auto_hold_floor')).toBe('자동보유선 플로어');
    expect(scheduledExitReasonLabel('auto_hold_final')).toBe('자동보유선 마무리');
  });

  it('모르는 사유는 지우지 않고 원문 그대로 남긴다', () => {
    expect(scheduledExitReasonLabel('some_new_reason')).toBe('some_new_reason');
  });

  it('빈 사유는 빈칸이다', () => {
    expect(scheduledExitReasonLabel(null)).toBe('');
    expect(scheduledExitReasonLabel('  ')).toBe('');
  });
});
