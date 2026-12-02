import { describe, it, expect } from 'vitest';
import {
  cryptoStopResultNote,
  CRYPTO_STOP_RESULT_TITLE,
  CRYPTO_STOP_NOT_MEASURED_TEXT,
} from './cryptoStopResultNote';

describe('cryptoStopResultNote', () => {
  it('잰 회차는 이번 가동 손익과 거래횟수를 말한다', () => {
    const note = cryptoStopResultNote({
      ok: true,
      status: 'stopped',
      pnl: 12345.4,
      trade_count: 7,
      numbers_measured: true,
    });
    expect(note).toBe('이번 가동 손익 +12,345원 · 거래 7회');
  });

  it('손실은 부호를 감추지 않는다', () => {
    expect(
      cryptoStopResultNote({ pnl: -8900, trade_count: 3, numbers_measured: true }),
    ).toBe('이번 가동 손익 -8,900원 · 거래 3회');
  });

  it('0원은 0원이라고 말한다 — 「-0원」으로 새지 않는다', () => {
    expect(cryptoStopResultNote({ pnl: -0.2, trade_count: 0, numbers_measured: true })).toBe(
      '이번 가동 손익 +0원 · 거래 0회',
    );
  });

  it('★§178★ 못 잰 회차는 숫자를 옮겨 적지 않고 못 쟀다고 말한다', () => {
    // 워커가 갈려 러너가 이쪽에 없던 회차. `pnl` 은 **전에 적혀 있던 값**이다.
    const note = cryptoStopResultNote({
      pnl: 999999,
      trade_count: 120,
      numbers_measured: false,
    });
    expect(note).toBe(CRYPTO_STOP_NOT_MEASURED_TEXT);
    expect(note).not.toContain('999,999');
  });

  it('칸이 없는 옛 서버는 종전과 같이 조용하다', () => {
    expect(cryptoStopResultNote({ ok: true, status: 'stopped', pnl: 100 })).toBeNull();
  });

  it('[시작] 응답에는 그 칸이 없다 — 부르는 쪽이 갈래를 나눌 필요가 없다', () => {
    expect(cryptoStopResultNote({ ok: true, status: 'running' })).toBeNull();
  });

  it('「쟀다」는데 숫자가 없으면 지어내지 않는다', () => {
    expect(cryptoStopResultNote({ numbers_measured: true, pnl: null })).toBeNull();
    expect(cryptoStopResultNote({ numbers_measured: true })).toBeNull();
    expect(cryptoStopResultNote({ numbers_measured: true, pnl: 'NaN' })).toBeNull();
  });

  it('DB JSON 왕복으로 문자열이 된 숫자까지는 받는다', () => {
    expect(
      cryptoStopResultNote({ numbers_measured: true, pnl: '1500.6', trade_count: '2' }),
    ).toBe('이번 가동 손익 +1,501원 · 거래 2회');
  });

  it('거래횟수를 못 믿을 때는 손익만 말한다 — 「0회」로 바꿔 읽지 않는다', () => {
    expect(cryptoStopResultNote({ numbers_measured: true, pnl: 500 })).toBe(
      '이번 가동 손익 +500원',
    );
    expect(cryptoStopResultNote({ numbers_measured: true, pnl: 500, trade_count: -1 })).toBe(
      '이번 가동 손익 +500원',
    );
    // JS 에서 Number(true) 는 1 이다 — 불리언을 횟수로 읽지 않는다.
    expect(cryptoStopResultNote({ numbers_measured: true, pnl: 500, trade_count: true })).toBe(
      '이번 가동 손익 +500원',
    );
  });

  it('본문 모양을 믿지 않는다', () => {
    expect(cryptoStopResultNote(null)).toBeNull();
    expect(cryptoStopResultNote(undefined)).toBeNull();
    expect(cryptoStopResultNote('중지 완료')).toBeNull();
    expect(cryptoStopResultNote({ numbers_measured: 'true', pnl: 1 })).toBeNull();
  });

  it('제목은 경고가 아니다 — 중지는 됐다', () => {
    expect(CRYPTO_STOP_RESULT_TITLE).toBe('전략을 중지했습니다');
    expect(CRYPTO_STOP_RESULT_TITLE).not.toContain('실패');
  });
});
