import { describe, it, expect } from 'vitest';
import { scheduledPaperNote, SCHEDULED_PAPER_NOTE_HEAD } from './scheduledPaperNote';

describe('scheduledPaperNote — 합계에 섞인 «연습으로 낸 돈» 을 갈라 적는다', () => {
  it('연습 청산이 있으면 건수와 금액을 적는다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 1, paper_realized_pnl: 1250000 }))
      .toBe(`${SCHEDULED_PAPER_NOTE_HEAD} 1건 · +1,250,000원 포함`);
  });

  it('연습분이 손실이면 부호를 그대로 적는다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 2, paper_realized_pnl: -12000 }))
      .toBe(`${SCHEDULED_PAPER_NOTE_HEAD} 2건 · -12,000원 포함`);
  });

  it('연습분이 0건이면 한 글자도 안 낸다 — 실계좌만 굴린 고객은 종전 그대로다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 0, paper_realized_pnl: 0 })).toBe('');
  });

  it('★못 갈랐으면 0건이라 말하지 않는다★ null 도 침묵이다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: null, paper_realized_pnl: null })).toBe('');
  });

  it('구버전 백엔드(필드 없음)도 같은 침묵', () => {
    expect(scheduledPaperNote({})).toBe('');
    expect(scheduledPaperNote(null)).toBe('');
    expect(scheduledPaperNote(undefined)).toBe('');
  });

  it('건수만 알고 금액을 못 받으면 건수만 적는다 — 0원이라 적지 않는다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 3 }))
      .toBe(`${SCHEDULED_PAPER_NOTE_HEAD} 3건 포함`);
  });

  it('연습분이 본전(0원)이어도 건수가 있으면 적는다 — 0건과 다른 일이다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 1, paper_realized_pnl: 0 }))
      .toBe(`${SCHEDULED_PAPER_NOTE_HEAD} 1건 · 0원 포함`);
  });

  it('수가 아닌 값은 못 갈랐다로 본다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: Number.NaN })).toBe('');
    expect(scheduledPaperNote({ paper_closed_trades: -1 })).toBe('');
  });

  it('금액이 NaN 이면 건수만 적는다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 2, paper_realized_pnl: Number.NaN }))
      .toBe(`${SCHEDULED_PAPER_NOTE_HEAD} 2건 포함`);
  });
});
