import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORDER_LIMIT_BLOCK_REASON, strategyOrderLimitNote } from './strategyOrderLimitNote';

/** 운영 체험판 한도(`order_validator.DEFAULT_LIMITS`) — 종목당 50만원. */
const TRIAL_PER_STOCK = 500_000;

/** 걸리는 최소 꼴 — 실계좌·원화·한도 있음. */
const base = {
  perTierAmount: 1_000_000,
  entrySizeType: 'krw',
  perStockLimit: TRIAL_PER_STOCK,
  isMock: false,
} as const;

describe('strategyOrderLimitNote — 엔진이 막는 그 수를 등록 전에 적는다', () => {
  it('1회 투입이 한도를 넘으면 한 줄이 선다', () => {
    const note = strategyOrderLimitNote(base);
    expect(note).toContain('1차 투입 금액 1,000,000원');
    expect(note).toContain('종목당 주문 한도(500,000원)');
    expect(note).toContain(ORDER_LIMIT_BLOCK_REASON);
    expect(note).toContain('1개 회차가 모두');
  });

  it('한도와 딱 같은 금액은 넘은 것이 아니다 — 엔진과 같은 `>` 다', () => {
    expect(strategyOrderLimitNote({ ...base, perTierAmount: TRIAL_PER_STOCK })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perTierAmount: TRIAL_PER_STOCK + 1 })).not.toBeNull();
  });

  it('합계가 아니라 ★회차별 주문 금액★ 으로 견준다', () => {
    // 1차 30만 · 2차 60만 — 합계 90만이지만 엔진이 막는 것은 2차 한 건이다.
    const note = strategyOrderLimitNote({
      ...base,
      perTierAmount: 300_000,
      dcaEnabled: true,
      tiers: 2,
      multiplier: 2,
      dropPct: 5,
    });
    expect(note).toContain('2차 투입 금액 600,000원');
    expect(note).toContain('2개 회차 중 1개가');
  });

  it('전부 넘으면 「모두」 로 센다', () => {
    const note = strategyOrderLimitNote({
      ...base,
      dcaEnabled: true,
      tiers: 3,
      multiplier: 2,
      dropPct: 5,
    });
    expect(note).toContain('3개 회차가 모두');
  });

  it('하락 트리거가 0 이면 엔진은 2차를 안 산다 — 회차는 1 로 센다', () => {
    const note = strategyOrderLimitNote({
      ...base,
      dcaEnabled: true,
      tiers: 3,
      multiplier: 2,
      dropPct: 0,
    });
    expect(note).toContain('1개 회차가 모두');
    expect(note).not.toContain('3개 회차');
  });

  it('차수 스위치가 꺼져 있으면 저장된 회차 수를 쓰지 않는다', () => {
    const note = strategyOrderLimitNote({
      ...base,
      dcaEnabled: false,
      tiers: 3,
      multiplier: 2,
      dropPct: 5,
    });
    expect(note).toContain('1개 회차가 모두');
  });

  it('`dcaPlannedTotal` 과 같은 클램프다 — 회차 11 은 10 으로 잘린다', () => {
    const note = strategyOrderLimitNote({
      ...base,
      dcaEnabled: true,
      tiers: 11,
      multiplier: 1,
      dropPct: 5,
    });
    expect(note).toContain('10개 회차가 모두');
  });
});

describe('§178 — 모르면 침묵한다(「안전하다」로 바꿔 적지 않는다)', () => {
  it('모의계좌는 엔진이 면제한다', () => {
    expect(strategyOrderLimitNote({ ...base, isMock: true })).toBeNull();
  });

  it('모의인지 모르면(계좌 목록 전) 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, isMock: null })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, isMock: undefined })).toBeNull();
  });

  it('한도 칸이 없는 낡은 백엔드는 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, perStockLimit: null })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perStockLimit: undefined })).toBeNull();
  });

  it('한도가 수로 안 읽히거나 0 이하면 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, perStockLimit: 0 })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perStockLimit: -1 })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perStockLimit: Number.NaN })).toBeNull();
    expect(
      strategyOrderLimitNote({ ...base, perStockLimit: '500000' as unknown as number }),
    ).toBeNull();
  });

  it('달러 계좌(해외주식·글로벌)는 원 한도와 견주지 않는다 — 환율 0건', () => {
    expect(strategyOrderLimitNote({ ...base, entrySizeType: 'usdt' })).toBeNull();
  });

  it('국내 선물·옵션은 1회 투입이 계약 수다 — 금액을 모른다', () => {
    expect(strategyOrderLimitNote({ ...base, entrySizeType: 'shares' })).toBeNull();
  });

  it('1회 투입금을 아직 안 넣었으면 0픽셀', () => {
    expect(strategyOrderLimitNote({ ...base, perTierAmount: 0 })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perTierAmount: Number.NaN })).toBeNull();
    expect(strategyOrderLimitNote({ ...base, perTierAmount: null })).toBeNull();
  });

  it('한도를 지어내지 않는다 — 이 파일에 500000 이 0곳이다', () => {
    const src = readFileSync(join(__dirname, 'strategyOrderLimitNote.ts'), 'utf8');
    const code = src.slice(src.indexOf('export interface'));
    expect(code).not.toMatch(/500[,_]?000/);
  });

  it('등급을 올리라고 말하지 않는다(사람이 정할 몫)', () => {
    const note = strategyOrderLimitNote(base) ?? '';
    for (const word of ['업그레이드', '상향', '결제', '구매']) {
      expect(note).not.toContain(word);
    }
  });
});

describe('PC 와 갈리지 않는다', () => {
  it('데스크톱 한 벌과 같은 판정 문장이다', () => {
    const desktop = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'strategyOrderLimitNote.ts'),
      'utf8',
    );
    expect(desktop).toContain("ORDER_LIMIT_BLOCK_REASON = '종목당 주문 한도 초과'");
    expect(desktop).toContain('차 투입 금액 ');
    expect(desktop).toContain('내 등급의 종목당 주문 한도(');
    expect(desktop).toContain('개 회차가 모두');
    expect(desktop).toContain('개가');
    // ★한도를 보는 자리 이름만 기기마다 다르다★ PC 는 창 이름, 폰은 설정 두 걸음.
    expect(desktop).toContain('「🔑 내 라이선스」');
    expect(strategyOrderLimitNote(base)).toContain('「설정 → 내 라이선스」');
  });
});

describe('폼 배선 — 순수함수만 초록인 일을 막는다', () => {
  const form = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf8');

  it('폼이 이 한 벌을 부르고 그 결과를 그린다', () => {
    expect(form).toMatch(/from\s+['"]\.\.\/src\/lib\/strategyOrderLimitNote['"]/);
    expect(form).toMatch(/strategyOrderLimitNote\s*\(/);
    expect(form).toMatch(/\{orderLimitNote\s*&&/);
  });

  it('한도는 서버가 준 값만 쓴다 — 폼에 한도 숫자 0곳', () => {
    const wiring = form.slice(form.indexOf('perStockLimit'));
    expect(wiring).toContain('order_limits');
    expect(form).not.toMatch(/perStockLimit[^\n]*500000/);
  });

  it('모의 판정은 ★고른 계좌★ 를 본다(활성 계좌가 아니다)', () => {
    expect(form).toMatch(/isMock:\s*selected\s*\?/);
  });

  it('자리는 ‹진입 사이즈› 칸 아래다 — 매도 조건보다 위', () => {
    const at = form.indexOf('{orderLimitNote &&');
    expect(at).toBeGreaterThan(form.indexOf('진입 사이즈 *'));
    expect(at).toBeLessThan(form.indexOf('매도 조건 *'));
  });

  it('등록을 막지 않는다 — 제출 게이트에 이 판정 0건', () => {
    const submit = form.slice(form.indexOf('const onSubmit'), form.indexOf('const onSubmit') + 6000);
    expect(submit).not.toContain('orderLimitNote');
  });
});
