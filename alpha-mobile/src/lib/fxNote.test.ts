import { describe, it, expect } from 'vitest';
import { pickFxNote, formatFxRate, fxNoteText, fxNoteTextToday, FX_UNKNOWN_NOTE } from './fxNote';

describe('pickFxNote', () => {
  it('환산이 한 건도 없으면 null — 없는 환산을 밝히지 않는다(§178)', () => {
    expect(pickFxNote([{ fx_usd_krw: null }, {}, { fx_usd_krw: undefined }])).toBeNull();
    expect(pickFxNote([])).toBeNull();
    expect(pickFxNote(null)).toBeNull();
    expect(pickFxNote(undefined)).toBeNull();
  });

  it('가장 최근(배열 뒤쪽) 환율과 환산 일수를 돌려준다', () => {
    const note = pickFxNote([
      { fx_usd_krw: 1300 },
      { fx_usd_krw: null },
      { fx_usd_krw: 1350 },
    ]);
    expect(note).toEqual({ rate: 1350, days: 2 });
  });

  it('0·음수·NaN 은 환율이 아니다', () => {
    expect(pickFxNote([{ fx_usd_krw: 0 }, { fx_usd_krw: -1 }, { fx_usd_krw: NaN }])).toBeNull();
    expect(pickFxNote([{ fx_usd_krw: 1350 }, { fx_usd_krw: 0 }])).toEqual({ rate: 1350, days: 1 });
  });
});

describe('문구', () => {
  it('목록: 일수와 적용 환율을 함께 밝혀 검산 가능하게 한다', () => {
    expect(fxNoteText({ rate: 1350, days: 3 })).toBe(
      '해외 실현손익 3일치를 원화로 환산했습니다 · 1 USD=1,350원',
    );
  });

  it('오늘 요약: 하루치라 일수를 쓰지 않는다', () => {
    expect(fxNoteTextToday({ rate: 1350, days: 1 })).toBe(
      '해외 실현손익 원화 환산 포함 · 1 USD=1,350원',
    );
  });

  it('환율 소수점은 최대 2자리', () => {
    expect(formatFxRate(1352.456)).toBe('1,352.46');
    expect(formatFxRate(1350)).toBe('1,350');
  });
});

// ── 그 환율이 «시세» 였는지 (2026-09-04 조각 ㋿¹⁰⁶) ──────────────────────────
// 백엔드가 시세를 못 구한 시간에는 상수 1,350 을 쓴다. 그것을 「적용 환율」이라
// 적으면 고객이 증권사 명세와 검산하다 어긋난 이유를 영영 모른다.
describe('폴백 환율은 시세가 아니다', () => {
  it('rate 를 낸 바로 그 날의 출처를 함께 낸다 — 다른 날 것을 섞지 않는다', () => {
    // 마지막 환산일(1350)이 폴백이면, 앞선 날이 시세였어도 화면이 내는 환율은 폴백이다.
    expect(
      pickFxNote([
        { fx_usd_krw: 1300, fx_source: 'live' },
        { fx_usd_krw: 1350, fx_source: 'fallback' },
      ]),
    ).toEqual({ rate: 1350, days: 2, source: 'fallback' });
  });

  it('환산이 없던 날(환율 null)의 출처는 남지 않는다', () => {
    expect(
      pickFxNote([
        { fx_usd_krw: 1392.5, fx_source: 'live' },
        { fx_usd_krw: null, fx_source: 'fallback' },
      ]),
    ).toEqual({ rate: 1392.5, days: 1, source: 'live' });
  });

  it('목록: 폴백이면 환율 조각만 사유로 바뀌고 일수·환산 사실은 남는다', () => {
    expect(fxNoteText({ rate: 1350, days: 3, source: 'fallback' })).toBe(
      `해외 실현손익 3일치를 원화로 환산했습니다 · ${FX_UNKNOWN_NOTE}`,
    );
  });

  it('오늘 요약: 폴백이면 사유를 낸다', () => {
    expect(fxNoteTextToday({ rate: 1350, days: 1, source: 'fallback' })).toBe(
      `해외 실현손익 원화 환산 포함 · ${FX_UNKNOWN_NOTE}`,
    );
  });

  it('구버전 백엔드(출처 없음)는 종전 그대로 환율을 낸다 — 없는 근거로 지우지 않는다', () => {
    expect(fxNoteText({ rate: 1350, days: 3 })).toBe(
      '해외 실현손익 3일치를 원화로 환산했습니다 · 1 USD=1,350원',
    );
    expect(fxNoteTextToday({ rate: 1350, days: 1, source: null })).toBe(
      '해외 실현손익 원화 환산 포함 · 1 USD=1,350원',
    );
    // 'live'·'env'·'cache' 등 «fallback 이 아닌» 모든 어휘는 시세로 본다.
    for (const src of ['live', 'env', 'cache']) {
      expect(fxNoteTextToday({ rate: 1350, days: 1, source: src })).toContain('1 USD=1,350원');
    }
  });
});
