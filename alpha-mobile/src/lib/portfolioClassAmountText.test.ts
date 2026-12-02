/**
 * 폰 「자산군별 비중」 줄이 ⟪못 읽은 0원⟫ 을 금액처럼 적지 않는가 (2026-10-08).
 *
 * ★되돌려 깨뜨려 봤다★ `classAssetText` 의 `asset_known === false` 가지를 지우면
 *   아래 ⑴⑵ 가 빨강이 된다 — 그 가지가 이 결함을 막는 유일한 자리다.
 */
import { describe, it, expect } from 'vitest';
import {
  CLASS_ASSET_UNKNOWN,
  CLASS_CASH_UNKNOWN,
  classAssetText,
  classBarPct,
  classCashText,
} from './portfolioClassAmountText';

/** 화면이 쓰는 그 `fmtKRW`(`app/portfolio.tsx`) — 글자가 같아야 비교가 뜻이 있다. */
function fmtKRW(v: number): string {
  if (Math.abs(v) >= 1_0000_0000) return `${(v / 1_0000_0000).toFixed(2)}억`;
  if (Math.abs(v) >= 1_0000) return `${(v / 1_0000).toFixed(0)}만`;
  return v.toLocaleString();
}

describe('단정한 자산군 — 종전과 한 글자도 같다', () => {
  it('금액과 비중을 그대로 적는다', () => {
    const v = { asset_krw: 12_000_000, cash_krw: 5_000_000, pct: 31.4,
                asset_known: true, cash_known: true };
    expect(classAssetText(v, fmtKRW)).toBe('1200만 (31.4%)');
    expect(classCashText(v, fmtKRW)).toBe('500만');
    expect(classBarPct(v)).toBe(31.4);
  });

  it('보유 0종목인 회의 평가금액 0 은 확정이다 — 침묵시키지 않는다', () => {
    const v = { asset_krw: 0, cash_krw: 10_000_000, pct: 0,
                asset_known: true, cash_known: true };
    expect(classAssetText(v, fmtKRW)).toBe('0 (0.0%)');
    expect(classCashText(v, fmtKRW)).toBe('1000만');
  });
});

describe('못 읽은 자산군 — 0 을 금액으로 적지 않는다', () => {
  it('⑴ 실계좌만 있는 자산군(금액을 더하는 코드가 0줄이다)', () => {
    const v = { asset_krw: 0, cash_krw: 0, pct: 0,
                asset_known: false, cash_known: false };
    expect(classAssetText(v, fmtKRW)).toBe(CLASS_ASSET_UNKNOWN);
    expect(classAssetText(v, fmtKRW)).not.toContain('0.0%');
    expect(classCashText(v, fmtKRW)).toBe(CLASS_CASH_UNKNOWN);
  });

  it('⑵ 보유 종목 현재가를 못 가져온 자산군 — 현금만 확정이다', () => {
    const v = { asset_krw: 0, cash_krw: 5_000_000, pct: 0,
                asset_known: false, cash_known: true };
    expect(classAssetText(v, fmtKRW)).toBe(CLASS_ASSET_UNKNOWN);
    expect(classCashText(v, fmtKRW)).toBe('500만');   // 현금은 시세가 필요 없다
  });

  it('막대는 0 이다 — 못 읽은 값으로 길이를 그리지 않는다', () => {
    expect(classBarPct({ pct: 77, asset_known: false })).toBe(0);
  });
});

describe('§178 — 모르면 침묵한다', () => {
  it('구버전 서버(칸 없음)는 종전 글자를 한 글자도 바꾸지 않는다', () => {
    const v = { asset_krw: 12_000_000, cash_krw: 5_000_000, pct: 31.4 };
    expect(classAssetText(v, fmtKRW)).toBe('1200만 (31.4%)');
    expect(classCashText(v, fmtKRW)).toBe('500만');
    expect(classBarPct(v)).toBe(31.4);
  });

  it('칸이 비거나 꼴이 틀린 값을 NaN·undefined 로 흘리지 않는다', () => {
    expect(classAssetText(null, fmtKRW)).toBe('0 (0.0%)');
    expect(classAssetText({ asset_krw: null, pct: undefined }, fmtKRW)).toBe('0 (0.0%)');
    expect(classCashText(undefined, fmtKRW)).toBe('0');
    expect(classBarPct(null)).toBe(0);
  });

  it('막대는 100%를 넘지 않고 음수로도 안 간다', () => {
    expect(classBarPct({ pct: 140, asset_known: true })).toBe(100);
    expect(classBarPct({ pct: -5, asset_known: true })).toBe(0);
  });
});
