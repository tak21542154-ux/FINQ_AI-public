/**
 * 모의투자 체결 알림의 비용 한 줄 — 순수 판정 + 화면 배선(소스 대조).
 *
 * ★배선은 순수 함수가 못 본다★ vitest 가 이 화면을 컴포넌트로 두지 않으므로,
 * 화면이 이 함수를 **실제로 부르는지**는 소스로 대조한다
 * (같은 레포의 `enginePulse.test.ts` 가 쓰는 방식 그대로다).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { paperFillCostNote, joinCostParts, FILL_COST_SEP } from './paperFillCostNote';

describe('paperFillCostNote — 서버가 말한 것만 적는다', () => {
  it('국내주식 매수 — 수수료만 (거래세는 매수에 0)', () => {
    expect(paperFillCostNote({ commission: 105, tax: 0 }, 'kr_stock')).toBe('수수료 105원');
  });

  it('국내주식 매도 — 수수료 · 거래세 둘 다 · 순서는 PC 와 같다', () => {
    expect(paperFillCostNote({ commission: 105, tax: 1050 }, 'kr_stock'))
      .toBe('수수료 105원 · 거래세 1,050원');
  });

  it('해외주식은 달러로 적는다 — 센트가 사라지지 않는다', () => {
    expect(paperFillCostNote({ commission: 2.5, tax: 0 }, 'us_stock')).toBe('수수료 $2.50');
  });

  it('코인은 거래세가 없다 — 「거래세 0원」이라고 말하지 않는다', () => {
    expect(paperFillCostNote({ commission: 500, tax: 0 }, 'crypto')).toBe('수수료 500원');
  });

  it('옛 백엔드처럼 칸이 아예 없으면 null — 줄이 한 글자도 안 바뀐다', () => {
    expect(paperFillCostNote({}, 'kr_stock')).toBeNull();
    expect(paperFillCostNote(null, 'kr_stock')).toBeNull();
    expect(paperFillCostNote(undefined, 'kr_stock')).toBeNull();
  });

  it('둘 다 0 이면 null — 「수수료 0원」을 지어내지 않는다', () => {
    expect(paperFillCostNote({ commission: 0, tax: 0 }, 'kr_stock')).toBeNull();
  });

  it('값이 수가 아니거나 NaN·음수면 모르는 것으로 본다 — 「수수료 —」가 안 생긴다', () => {
    expect(paperFillCostNote({ commission: NaN, tax: NaN }, 'kr_stock')).toBeNull();
    expect(paperFillCostNote({ commission: -5 }, 'kr_stock')).toBeNull();
    expect(paperFillCostNote({ commission: '105' as unknown as number }, 'kr_stock')).toBeNull();
    expect(paperFillCostNote({ commission: Infinity }, 'kr_stock')).toBeNull();
  });

  it('세금만 아는 회에도 아는 쪽만 적는다', () => {
    expect(paperFillCostNote({ tax: 1050 }, 'kr_stock')).toBe('거래세 1,050원');
  });
});

describe('joinCostParts — 빈 조각에 구분자를 남기지 않는다', () => {
  it('둘 다 있으면 PC 와 같은 구분자로 잇는다', () => {
    expect(joinCostParts('실시간 호가 기준 체결', '수수료 105원'))
      .toBe(`실시간 호가 기준 체결${FILL_COST_SEP}수수료 105원`);
  });

  it('체결 근거가 빈 회에 구분자가 머리에 남지 않는다 (PC 의 그 자리와 다른 점)', () => {
    expect(joinCostParts('', '수수료 105원')).toBe('수수료 105원');
    expect(joinCostParts(null, '수수료 105원')).toBe('수수료 105원');
  });

  it('비용을 모르는 회에는 종전 문구 그대로다 — 0글자 바뀜', () => {
    expect(joinCostParts('현재가 기준 체결 (호가 미연동)', null))
      .toBe('현재가 기준 체결 (호가 미연동)');
  });

  it('할 말이 하나도 없으면 빈 문자열 — 부르는 쪽의 filter(Boolean) 이 줄을 버린다', () => {
    expect(joinCostParts(null, null)).toBe('');
  });
});

describe('폰 모의투자 계좌 화면이 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'paper-account.tsx'), 'utf-8');

  it('체결 알림이 서버가 준 결과를 그대로 넘긴다', () => {
    expect(src).toContain('joinCostParts(fillLabel(r), paperFillCostNote(r, market))');
  });

  it('자산군을 함께 넘긴다 — 달러 계좌에 「원」을 붙이지 않는다', () => {
    expect(src).toContain('paperFillCostNote(r, market)');
  });
});
