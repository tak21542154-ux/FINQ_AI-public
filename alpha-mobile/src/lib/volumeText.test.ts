import { describe, expect, it } from 'vitest';
import { formatVolumeText, volumeMetricLabel } from './volumeText';

describe('volumeMetricLabel', () => {
  it('코인 세 갈래는 금액을 잰다 — 거래대금', () => {
    expect(volumeMetricLabel('crypto')).toBe('거래대금');
    expect(volumeMetricLabel('spot')).toBe('거래대금');
    expect(volumeMetricLabel('futures')).toBe('거래대금');
  });

  it('주식은 주 수를 잰다 — 거래량 (종전 그대로)', () => {
    expect(volumeMetricLabel('stock')).toBe('거래량');
    expect(volumeMetricLabel('us_stock')).toBe('거래량');
  });
});

describe('formatVolumeText — KRW·null 은 종전 표기 그대로', () => {
  it('자릿수 규칙이 바뀌지 않는다', () => {
    expect(formatVolumeText(1_309_181_723, 'KRW')).toBe('13.1억');
    expect(formatVolumeText(2_500_000_000_000, 'KRW')).toBe('2.5조');
    expect(formatVolumeText(35_000, null)).toBe('3.5만');
    expect(formatVolumeText(1234, null)).toBe('1,234');
  });

  it('통화를 덧붙이지 않는다', () => {
    expect(formatVolumeText(1_309_181_723, 'KRW')).not.toContain('USDT');
    expect(formatVolumeText(1_309_181_723, null)).not.toContain('USDT');
  });
});

describe('formatVolumeText — USDT 는 통화를 밝힌다', () => {
  // 2026-08-28 KST 바이낸스 공개 API 실측값
  it('현물 BTC/USDT 24h 거래대금', () => {
    expect(formatVolumeText(1_309_181_723.35, 'USDT')).toBe('13.1억 USDT');
  });

  it('무기한 BTC/USDT:USDT 24h 거래대금', () => {
    expect(formatVolumeText(13_263_900_103.75, 'USDT')).toBe('132.6억 USDT');
  });

  it('SOL·PEPE 도 같다', () => {
    expect(formatVolumeText(549_916_024.6, 'USDT')).toBe('5.5억 USDT');
    expect(formatVolumeText(44_545_934.99, 'USDT')).toBe('4454.6만 USDT');
  });

  it('숫자 부분은 KRW 와 한 글자도 다르지 않다 — 값이 아니라 단위만 밝힌다', () => {
    const v = 1_309_181_723.35;
    expect(formatVolumeText(v, 'USDT')).toBe(`${formatVolumeText(v, 'KRW')} USDT`);
  });
});

describe('formatVolumeText — 값이 없으면 지어내지 않는다', () => {
  it('0·음수·비수치는 - 로 낸다', () => {
    for (const c of ['KRW', 'USDT', null] as const) {
      expect(formatVolumeText(0, c)).toBe('-');
      expect(formatVolumeText(-1, c)).toBe('-');
      expect(formatVolumeText(NaN, c)).toBe('-');
      expect(formatVolumeText(Infinity, c)).toBe('-');
      expect(formatVolumeText(null, c)).toBe('-');
      expect(formatVolumeText(undefined, c)).toBe('-');
    }
  });
});
