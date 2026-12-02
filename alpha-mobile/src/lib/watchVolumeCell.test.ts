import { describe, it, expect } from 'vitest';
import { watchVolumeCellText } from './watchVolumeCell';

describe('watchVolumeCellText — 관심종목 「거래량·대금」 칸', () => {
  describe('글로벌 현물·선물 — 원화 줄 사이에서 원으로 읽히던 자리(조각 ㉠-11)', () => {
    it('선물 24h 거래대금에 통화를 함께 적는다', () => {
      // 2026-08-28 실측값(바이낸스 BTC/USDT:USDT quoteVolume)
      expect(watchVolumeCellText('futures', 13_263_900_103.75)).toBe('132.6억 USDT');
    });

    it('현물도 같다', () => {
      expect(watchVolumeCellText('spot', 1_309_181_723)).toBe('13.1억 USDT');
    });

    it('작은 값에도 통화가 빠지지 않는다', () => {
      expect(watchVolumeCellText('spot', 44_545_935)).toBe('4454.6만 USDT');
    });
  });

  describe('코인(원화) — `조` 자리가 없어 칸을 넘기던 자리', () => {
    it('1조가 넘는 거래대금은 조로 적는다', () => {
      expect(watchVolumeCellText('crypto', 1_309_181_723_000)).toBe('1.3조');
    });

    it('원화 줄에는 통화를 덧붙이지 않는다 — 이 목록에서 원은 함축된다', () => {
      expect(watchVolumeCellText('crypto', 852_300_000_000)).toBe('8523.0억');
    });
  });

  describe('주식 — 종전과 한 글자도 다르지 않다', () => {
    it('국내주식 거래량(주)', () => {
      expect(watchVolumeCellText('stock', 12_345_678)).toBe('1234.6만');
      expect(watchVolumeCellText('stock', 987)).toBe('987');
    });

    it('해외주식 거래량(주)', () => {
      expect(watchVolumeCellText('us_stock', 45_678_901)).toBe('4567.9만');
    });
  });

  describe('값이 없는 줄 — 0 을 「거래가 없었다」로 만들지 않는다(§178)', () => {
    it.each([null, undefined, 0, -1, NaN])('%s 는 하이픈이다', (v) => {
      expect(watchVolumeCellText('crypto', v as number | null)).toBe('-');
      expect(watchVolumeCellText('stock', v as number | null)).toBe('-');
      expect(watchVolumeCellText('futures', v as number | null)).toBe('-');
    });
  });
});
