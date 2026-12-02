import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strategyCashNote, strategyCashShortfall } from './strategyCashNote';
import { buyableState, CASH_FIELD_ORDERABLE } from './buyableCash';
import { CAPACITY_BUY_REJECT } from './orderConfirmCapacity';

/**
 * ★`buyableState` 를 ⟪실제로 거쳐서⟫ 입력을 만든다★ 손으로 `{kind:'have',…}` 를 지으면
 * 그 함수가 바뀔 때 이 시험이 ⟪거짓 초록⟫ 이 된다 — 등록 폼이 넘기는 것은 그 함수의
 * 결과다(배선 그대로).
 */
function cashOf(raw: Record<string, unknown>) {
  return buyableState({ loading: false, loaded: true, error: null, raw, instanceId: 7 });
}

/** 칸 이름을 ⟪확인한⟫ 회 — 「매수가능」이라 부를 수 있다. */
function namedCash(amount: number) {
  return cashOf({
    available_cash: amount,
    cash_field: CASH_FIELD_ORDERABLE,
    cash_field_expected: true,
  });
}

/** 이름표를 아예 다루지 않는 증권사(키움 브리지가 아닌 갈래) — 그 값도 주문가능현금이다. */
function unlabeledCash(amount: number) {
  return cashOf({ available_cash: amount });
}

const BASE = {
  entrySizeType: 'krw',
  entrySizeValue: 1_000_000,
  tiers: 3,
  multiplier: 2,
  dropPct: 3,
  assetClass: 'stock',
} as const;

describe('strategyCashShortfall — 판정', () => {
  it('회차를 다 채우면 넘치는 전략에 ⟪몇 차까지 들어가는지⟫ 를 센다', () => {
    // 1차 100만 · 배수2 · 3차 ⇒ 100 + 200 + 400 = 700만. 현금 250만이면 2차까지(300만? 아니다)
    // 누계: 1차 100만(≤250만 ✓) · 2차 누계 300만(>250만 ✗) ⇒ 1차까지.
    const s = strategyCashShortfall({ ...BASE, cash: namedCash(2_500_000) });
    expect(s).not.toBeNull();
    expect(s!.tiers).toBe(3);
    expect(s!.fitTiers).toBe(1);
    expect(s!.total).toBe(7_000_000);
    expect(s!.cash).toBe(2_500_000);
    expect(s!.firstAmount).toBe(1_000_000);
  });

  it('1차부터 넘으면 `fitTiers` 가 0 이다', () => {
    const s = strategyCashShortfall({ ...BASE, cash: namedCash(500_000) });
    expect(s!.fitTiers).toBe(0);
  });

  it('누계로 견준다 — 차수마다 다시 서는 한도가 아니다', () => {
    // 1차 100만 · 배수1 · 3차 ⇒ 300만. 현금 150만이면 ⟪주문 단위⟫ 로는 셋 다 통과지만
    // 쓴 돈은 돌아오지 않으므로 1차까지다.
    const s = strategyCashShortfall({
      ...BASE, multiplier: 1, cash: namedCash(1_500_000),
    });
    expect(s!.total).toBe(3_000_000);
    expect(s!.fitTiers).toBe(1);
  });

  it('넘치지 않으면 침묵한다', () => {
    expect(strategyCashShortfall({ ...BASE, cash: namedCash(7_000_000) })).toBeNull();
  });

  it('딱 맞는 회를 모자란다고 하지 않는다(부동소수 여유)', () => {
    const s = strategyCashShortfall({
      ...BASE, entrySizeValue: 1_000_000 / 3, multiplier: 1, tiers: 3, cash: namedCash(1_000_000),
    });
    expect(s).toBeNull();
  });

  it('이름표를 안 다루는 증권사의 현금도 견준다(그 값이 주문가능현금이다)', () => {
    const s = strategyCashShortfall({ ...BASE, cash: unlabeledCash(2_500_000) });
    expect(s).not.toBeNull();
    expect(s!.budgetWord).toBe('매수가능');
  });
});

describe('strategyCashShortfall — §178 침묵 갈래', () => {
  it('아직 안 물은 회', () => {
    const cash = buyableState({ loading: false, loaded: false, error: null, raw: null, instanceId: 7 });
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('묻는 중인 회', () => {
    const cash = buyableState({ loading: true, loaded: false, error: null, raw: null, instanceId: 7 });
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('조회가 실패한 회 — 「돈이 없다」로 바꿔 적지 않는다', () => {
    const cash = buyableState({
      loading: false, loaded: false, error: new Error('boom'), raw: null, instanceId: 7,
    });
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('계좌를 안 고른 회', () => {
    const cash = buyableState({ loading: false, loaded: false, error: null, raw: null, instanceId: null });
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('서버가 금액을 못 낸 회(중지된 계좌·코인 계좌·못 읽은 잔고)', () => {
    for (const reason of ['not_running', 'use_crypto_balance', 'unreadable_balance']) {
      const cash = cashOf({ available_cash: null, reason });
      expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
    }
  });

  it('★칸 이름을 확인하지 못한 회 — 옛 키움 브리지는 ⟪계좌 총액⟫ 을 싣는다★', () => {
    const cash = cashOf({ available_cash: 2_500_000, cash_field: '', cash_field_expected: true });
    expect(cash.kind).toBe('have');
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('이 화면이 모르는 이름표가 온 회도 침묵한다', () => {
    const cash = cashOf({
      available_cash: 2_500_000, cash_field: '추정예탁자산', cash_field_expected: true,
    });
    expect(strategyCashShortfall({ ...BASE, cash })).toBeNull();
  });

  it('국내주식 계좌가 아닌 회 — 환율을 지어내지 않는다', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options', null]) {
      expect(strategyCashShortfall({ ...BASE, assetClass: ac, cash: namedCash(1) })).toBeNull();
    }
  });

  it('1회 투입이 금액이 아닌 회(계약 수·잔고 비율)', () => {
    for (const t of ['shares', 'percent_balance', 'usdt', '', null]) {
      expect(strategyCashShortfall({ ...BASE, entrySizeType: t, cash: namedCash(1) })).toBeNull();
    }
  });

  it('1차 투입금이 0 이하거나 숫자가 아닌 회', () => {
    for (const v of [0, -1, NaN]) {
      expect(strategyCashShortfall({ ...BASE, entrySizeValue: v, cash: namedCash(1) })).toBeNull();
    }
  });

  it('★하락 트리거가 0 이면 2차 이후는 들어가지 않으므로 1차만 센다★', () => {
    // 1차 100만뿐이고 현금 250만이면 ⟪넘치지 않는다⟫ — 안 들어갈 돈으로 경고하지 않는다.
    expect(strategyCashShortfall({ ...BASE, dropPct: 0, cash: namedCash(2_500_000) })).toBeNull();
    // 그 회에 1차조차 넘으면 ⟪1차짜리⟫ 로 말한다.
    const s = strategyCashShortfall({ ...BASE, dropPct: 0, cash: namedCash(500_000) });
    expect(s!.tiers).toBe(1);
    expect(s!.total).toBe(1_000_000);
  });

  it('하락 트리거를 모르는 회(구버전 서버)는 종전 판단을 바꾸지 않는다', () => {
    const s = strategyCashShortfall({ ...BASE, dropPct: null, cash: namedCash(2_500_000) });
    expect(s!.tiers).toBe(3);
  });

  it('`cash` 를 아예 안 넘긴 회', () => {
    expect(strategyCashShortfall({ ...BASE, cash: null })).toBeNull();
    expect(strategyCashShortfall({ ...BASE })).toBeNull();
  });
});

describe('strategyCashNote — 문장', () => {
  it('여러 회차 회는 ⟪필요한 금액·읽은 금액·몇 차까지⟫ 를 적는다', () => {
    const note = strategyCashNote({ ...BASE, cash: namedCash(2_500_000) })!;
    expect(note).toContain('3개 회차를 다 채우면 7,000,000원이 필요한데');
    expect(note).toContain('이 계좌에서 읽은 매수가능 금액은 2,500,000원입니다');
    expect(note).toContain('1차까지만 들어가고');
    expect(note).toContain(CAPACITY_BUY_REJECT);
    expect(note).toContain('입금하거나 회차·배수를 줄여주세요.');
    expect(note.startsWith('⚠️ ')).toBe(true);
  });

  it('1차부터 넘는 회는 ⟪한 주도 안 들어간다⟫ 를 적는다', () => {
    const note = strategyCashNote({ ...BASE, cash: namedCash(500_000) })!;
    expect(note).toContain('1차 투입 금액 1,000,000원이 이 계좌에서 읽은 매수가능 금액 500,000원을 넘습니다');
    expect(note).toContain('1차부터 한 주도 들어가지 않습니다.');
    expect(note).toContain('입금하거나 1회 투입금을 줄여주세요.');
  });

  it('침묵하는 회는 `null` 이다(화면 0픽셀)', () => {
    expect(strategyCashNote({ ...BASE, cash: namedCash(9_000_000) })).toBeNull();
  });

  it('★거절 낱말을 두 벌로 짓지 않았다★ 수동 주문 확인창과 같은 한 벌이다', () => {
    expect(CAPACITY_BUY_REJECT).toBe('증권사가 「주문가능금액 부족」으로 거절할 수 있습니다.');
  });

  it('★컴플라이언스★ 금지표현을 쓰지 않는다', () => {
    const notes = [
      strategyCashNote({ ...BASE, cash: namedCash(2_500_000) })!,
      strategyCashNote({ ...BASE, cash: namedCash(500_000) })!,
    ];
    for (const n of notes) {
      for (const banned of ['자동매매', '수익보장', '투자자문', '일임', '원금보장']) {
        expect(n).not.toContain(banned);
      }
    }
  });
});

describe('배선·안전 — 형제 시험들과 같은 꼴로 센다', () => {
  const form = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf8');
  const lib = readFileSync(join(__dirname, 'strategyCashNote.ts'), 'utf8');

  it('폼이 이 한 벌을 부르고 그 결과를 그린다', () => {
    expect(form).toMatch(/from\s+['"]\.\.\/src\/lib\/strategyCashNote['"]/);
    expect(form).toMatch(/strategyCashNote\s*\(/);
    expect(form).toMatch(/\{cashShortNote\s*&&/);
  });

  it('폼이 ⟪그 계좌⟫ 를 READ-ONLY 라우트로 묻고, 계좌가 바뀌면 다시 묻는다', () => {
    expect(form).toMatch(/api\.getInstanceStockBalance\(instanceId\)/);
    expect(form).toMatch(/\[instanceId, selected\?\.asset_class\]/);
  });

  it('★판정 한 벌은 제 손으로 조회하지 않는다★ (순수 모듈 · import 셋뿐)', () => {
    expect(lib).not.toMatch(/fetch\s*\(/);
    expect(lib).not.toContain("from '../api/client'");
    expect(lib).not.toContain('react-native');
  });

  it('★실자금 주문 경로를 건드리지 않는다★', () => {
    expect(lib).not.toContain('_LIVE_ORDER_ENABLED');
    expect(lib).not.toContain('placeInstanceOrder');
    expect(form).not.toContain('_LIVE_ORDER_ENABLED');
  });

  it('★셈을 두 벌로 짓지 않았다★ 총액·들어가는 차수는 `dcaPlan` 한 벌이다', () => {
    expect(lib).toMatch(/from\s+'\.\/dcaPlan'/);
    expect(lib).toContain('dcaPlannedTotal');
    expect(lib).toContain('dcaTiersUnderCap');
    // 제 안에 Math.pow 로 다시 쌓는 자리가 없다(갈라지면 두 줄이 다른 수를 말한다).
    expect(lib).not.toContain('Math.pow');
  });

  it('★PC 짝이 서 있는 자리를 못박는다★ 한쪽이 지워지면 빨강이 된다', () => {
    const desktop = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'strategyDepositNote.ts'),
      'utf8',
    );
    expect(desktop).toContain('export function strategyDepositNote');
    expect(desktop).toContain('개 회차를 다 채우면 ');
  });
});

/**
 * ★두 번째 화면 — 「AI 포착」 간편등록 창 (2026-10-16 · 조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ`)★
 *
 * 그 창도 ⟪차수 물타기가 실린 전략⟫ 을 등록한다(`dca_max_tiers`·`dca_multiplier` —
 * 서버 제안값이라 고객이 고른 적도 없이 받는다). 그런데 `deposit`·`balance`·`buyable`
 * grep 이 ★0건★ 이었다 — 라이선스 한도 두 줄은 2026-10-09·10-16 에 세웠는데
 * ⟪계좌의 돈⟫ 은 0곳이라, 한도가 넉넉한 고객은 「등록됨」 을 읽고도 조건이 맞은 순간
 * 증권사 「주문가능금액 부족」 으로 되돌려졌다. 엔진은 등록한 화면을 안 본다.
 */
describe('「AI 포착」 간편등록 창도 같은 한 벌로 말한다', () => {
  const screen = readFileSync(join(__dirname, '..', '..', 'app', 'ai-picks.tsx'), 'utf8');

  it('창이 이 한 벌을 부르고 그 결과를 그린다', () => {
    expect(screen).toMatch(/from\s+['"]\.\.\/src\/lib\/strategyCashNote['"]/);
    expect(screen).toMatch(/strategyCashNote\s*\(/);
    expect(screen).toMatch(/\{cashShortNote\s*&&/);
  });

  it('⟪그 계좌⟫ 를 폼과 ★같은 READ-ONLY 라우트★ 로 묻는다', () => {
    expect(screen).toMatch(/api\.getInstanceStockBalance\(instanceId\)/);
    // 계좌를 바꾸면 다시 묻고, 모달이 닫힌 회에는 묻지 않는다.
    expect(screen).toContain('}, [target, instanceId, instances]);');
  });

  it('★국내주식 계좌가 아니면 두드리지도 않는다★ — 코인 후보도 등록하는 창이다', () => {
    expect(screen).toContain("(picked?.asset_class ?? 'stock') !== 'stock'");
  });

  it('★한도 두 줄과 ⟪같은 계획⟫ 을 본다★ — 한 화면이 두 수로 셈하지 않는다', () => {
    expect(screen).toContain('entrySizeValue: limitNoteInput.perTierAmount,');
    expect(screen).toContain('tiers: limitNoteInput.tiers,');
    expect(screen).toContain('multiplier: limitNoteInput.multiplier,');
    expect(screen).toContain('dropPct: limitNoteInput.dropPct,');
  });

  it('★자리는 한도 두 줄 바로 아래다★ — 청산 조건 요약보다 위', () => {
    const daily = screen.indexOf('{dailyOrderLimitNote && (');
    const cash = screen.indexOf('{cashShortNote && (');
    const sug = screen.indexOf('{/* 청산 조건 요약 (제안값) */}');
    expect(daily).toBeGreaterThan(-1);
    expect(cash).toBeGreaterThan(daily);
    expect(sug).toBeGreaterThan(cash);
  });

  it('★상자·줄높이를 새로 짓지 않았다★ 한도 두 줄과 같은 한 벌이다', () => {
    expect(screen).toContain('<Text style={[styles.orderLimitNote, orderLimitLH]}>{cashShortNote}</Text>');
  });

  it('★등록을 막지 않는다★ — 제출 경로·요청 본문에 이 판정 0건', () => {
    const submit = screen.slice(
      screen.indexOf('const submitRegister'),
      screen.indexOf('const closeModal') + 1,
    );
    expect(submit).not.toContain('cashShortNote');
    expect(submit).not.toContain('cashRaw');
    expect(submit).not.toContain('getInstanceStockBalance');
  });

  it('★실자금 주문 경로를 건드리지 않는다★', () => {
    expect(screen).not.toContain('_LIVE_ORDER_ENABLED');
    expect(screen).not.toContain('placeInstanceOrder');
  });
});
