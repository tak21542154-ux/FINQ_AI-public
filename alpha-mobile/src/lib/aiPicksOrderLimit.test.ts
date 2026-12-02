import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { aiPickRegisterPlan } from './aiPickRegisterPlan';
import { strategyOrderLimitNote } from './strategyOrderLimitNote';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS } from './aiPicksOrderLimitLineHeight';
import { SCHEDULED_DCA_GATE_LINE_HEIGHT } from './scheduledDcaGateLineHeight';
import { AI_PICKS_MODAL_LINE_HEIGHTS } from './aiPicksModalLineHeight';

/**
 * ★「AI 포착」 간편등록이 ⟪내 등급에서 전송조차 되지 않는 금액⟫ 을 등록 «전»에 말한다★
 * (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`)
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 등록될 차수 세 수를 쥔 한 벌이 ⟪종전 삼항과 같은 값⟫ 을 내는가(요청 본문이
 *      어제와 같아야 한다 — 이 조각은 저장되는 값을 0글자 바꾸지 않았다).
 *   ⑵ 그 세 수로 한도 줄이 서는가 · §178 침묵 갈래는 0픽셀인가.
 *   ⑶ **화면이 그것을 실제로 부르고 그리는가** — 배선이 빠지면 순수함수만 초록이고
 *      고객 화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 *   ⑷ 그 줄이 큰글씨 고객 화면에서 붙지 않는가(줄 높이 한 벌).
 */

const SCREEN = 'app/ai-picks.tsx';
const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('aiPickRegisterPlan — 등록될 차수 세 수는 한 벌이 쥔다', () => {
  it('서버 제안이 2차 이상이면 그 수를 ★그대로★ 싣는다(손대지 않는다)', () => {
    expect(aiPickRegisterPlan({ tiers: 3, drop_pct: 2.5, multiplier: 1.8 })).toEqual({
      dcaEnabled: true,
      tiers: 3,
      dropPct: 2.5,
      multiplier: 1.8,
    });
  });

  it('제안이 1차면 물타기를 끈다 — 종전 삼항과 같은 1·0·1 이다', () => {
    expect(aiPickRegisterPlan({ tiers: 1, drop_pct: 2.5, multiplier: 1.8 })).toEqual({
      dcaEnabled: false,
      tiers: 1,
      dropPct: 0,
      multiplier: 1,
    });
  });

  it('제안이 통째로 없으면(지표를 못 받은 회) 1차짜리다', () => {
    expect(aiPickRegisterPlan(undefined).tiers).toBe(1);
    expect(aiPickRegisterPlan(null).dcaEnabled).toBe(false);
  });

  it('★종전 삼항과 한 값도 다르지 않다★ — 저장되는 값 0글자 바뀜', () => {
    const cases = [
      { tiers: 0, drop_pct: 1, multiplier: 2 },
      { tiers: 1, drop_pct: 1, multiplier: 2 },
      { tiers: 2, drop_pct: 0, multiplier: 1 },
      { tiers: 10, drop_pct: 3.5, multiplier: 3.5 },
      { tiers: 15, drop_pct: 1, multiplier: 1 },
    ];
    for (const sug of cases) {
      const plan = aiPickRegisterPlan(sug);
      // 종전 `submitRegister` 가 적던 바로 그 삼항 셋.
      expect(plan.tiers).toBe(sug && sug.tiers > 1 ? sug.tiers : 1);
      expect(plan.dropPct).toBe(sug && sug.tiers > 1 ? sug.drop_pct : 0);
      expect(plan.multiplier).toBe(sug && sug.tiers > 1 ? sug.multiplier : 1);
    }
  });
});

describe('그 세 수로 한도 줄이 선다 — 엔진이 막는 그 수다', () => {
  const limit = 500000; // 체험판 `DEFAULT_LIMITS` 종목당 50만원.

  /** 화면이 부르는 그 꼴 그대로 — 1회 투입 단위는 이 창에서 늘 `'krw'` 다. */
  function note(entrySize: number, sug: Parameters<typeof aiPickRegisterPlan>[0], isMock: boolean | null = false) {
    const plan = aiPickRegisterPlan(sug);
    return strategyOrderLimitNote({
      perTierAmount: entrySize,
      dcaEnabled: plan.dcaEnabled,
      tiers: plan.tiers,
      multiplier: plan.multiplier,
      dropPct: plan.dropPct,
      entrySizeType: 'krw',
      perStockLimit: limit,
      isMock,
    });
  }

  it('1회 투입이 한도를 넘으면 1차부터 적는다', () => {
    const text = note(1000000, { tiers: 1, drop_pct: 0, multiplier: 1 });
    expect(text).toContain('1차 투입 금액 1,000,000원');
    expect(text).toContain('종목당 주문 한도 초과');
  });

  it('★한도 안 금액이어도 제안 배수가 올라가면 뒤 회차가 막힌다★', () => {
    // 제안 3차 ×2 → 1차 300,000 · 2차 600,000 · 3차 1,200,000 ⟹ 둘이 막힌다.
    const text = note(300000, { tiers: 3, drop_pct: 2, multiplier: 2 });
    expect(text).toContain('2차 투입 금액 600,000원');
    expect(text).toContain('3개 회차 중 2개가');
  });

  it('하락 트리거가 0 이면 엔진이 2차를 안 산다 — 1차만 센다', () => {
    expect(note(300000, { tiers: 3, drop_pct: 0, multiplier: 2 })).toBeNull();
  });

  it('한도 안이면 0픽셀이다 — 「안전하다」로 바꿔 적지 않는다(§178)', () => {
    expect(note(100000, { tiers: 1, drop_pct: 0, multiplier: 1 })).toBeNull();
  });

  it('모의계좌는 엔진이 면제한다 — 0픽셀', () => {
    expect(note(1000000, { tiers: 1, drop_pct: 0, multiplier: 1 }, true)).toBeNull();
  });

  it('모의인지 모르면(계좌를 아직 안 골랐다) 0픽셀', () => {
    expect(note(1000000, { tiers: 1, drop_pct: 0, multiplier: 1 }, null)).toBeNull();
  });
});

describe('화면 배선 — 순수함수만 초록인 일을 막는다', () => {
  const code = src(SCREEN);

  it('창이 두 한 벌을 들여와 부른다', () => {
    expect(code).toContain("from '../src/lib/strategyOrderLimitNote'");
    expect(code).toContain("from '../src/lib/aiPickRegisterPlan'");
    /* ★2026-10-09 — 인라인 객체가 ⟪같은 입력 객체⟫ 로 바뀌었다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′)★
       일일 매수 한도 줄이 같은 자리에 섰고, 두 줄이 서로 다른 계획으로 셈하지 않게
       한 객체를 함께 본다. 느슨히 한 것이 아니라 ★그 객체까지 못 박는다★ —
       `aiPicksDailyOrderLimit.test.ts` 가 두 줄이 같은 객체를 보는 것을 또 센다. */
    expect(code).toContain('const limitNoteInput = {');
    expect(code).toContain('const orderLimitNote = strategyOrderLimitNote(limitNoteInput);');
  });

  it('★제출 경로와 그리는 자리가 ⟪같은 함수⟫ 를 부른다★ — 종전 삼항이 0곳이다', () => {
    expect(code).toContain('dca_max_tiers: plan.tiers,');
    expect(code).toContain('dca_drop_pct: plan.dropPct,');
    expect(code).toContain('dca_multiplier: plan.multiplier,');
    expect(code).not.toContain('sug.tiers > 1 ? sug.tiers');
    expect(code).not.toContain('sug.tiers > 1 ? sug.drop_pct');
    expect(code).not.toContain('sug.tiers > 1 ? sug.multiplier');
  });

  it('그 결과를 실제로 그린다', () => {
    expect(code).toContain('{orderLimitNote && (');
    expect(code).toContain('styles.orderLimitNote');
  });

  it('자리는 ‹진입 금액› 칸 아래다 — 청산 조건 요약보다 위', () => {
    const input = code.indexOf('placeholder="예: 100000"');
    const drawn = code.indexOf('{orderLimitNote && (');
    const sug = code.indexOf('{/* 청산 조건 요약 (제안값) */}');
    expect(input).toBeGreaterThan(-1);
    expect(drawn).toBeGreaterThan(input);
    expect(sug).toBeGreaterThan(drawn);
  });

  it('★모의 판정은 «고른 계좌» 를 본다★ — 활성 계좌가 아니다', () => {
    expect(code).toContain('matchInstances.find((i) => i.id === instanceId)?.is_mock ?? null');
  });

  it('한도는 서버가 준 값만 쓴다 — 창에 한도 숫자 0곳', () => {
    expect(code).toContain('r.data?.limits?.order_limits?.per_stock ?? null');
    expect(code).not.toContain('500000');
  });

  it('★상시 조회를 얹지 않았다★ — 모달이 열린 회에만, 한 번만 부른다', () => {
    expect(code).toContain('if (!target || perStockLimit !== null) return;');
  });

  it('★등록을 막지 않는다★ — 제출 게이트·요청 본문에 이 판정 0건', () => {
    const submit = code.slice(code.indexOf('const submitRegister'), code.indexOf('const closeModal') + 1);
    expect(submit).not.toContain('orderLimitNote');
    expect(submit).not.toContain('perStockLimit');
  });

  it('★등급을 올리라고 말하지 않는다★(사람이 정할 몫) — 고객이 읽는 문장으로 센다', () => {
    const text = strategyOrderLimitNote({
      perTierAmount: 1000000,
      dcaEnabled: false,
      tiers: 1,
      multiplier: 1,
      dropPct: 0,
      entrySizeType: 'krw',
      perStockLimit: 500000,
      isMock: false,
    });
    for (const word of ['상향', '업그레이드', '결제', '올리']) expect(text).not.toContain(word);
  });
});

describe('폰 「전략 등록」 폼과 갈리지 않는다', () => {
  it('같은 한 벌을 쓴다 — 두 화면이 같은 문장을 낸다', () => {
    expect(src(FORM)).toContain("from '../src/lib/strategyOrderLimitNote'");
    expect(src(SCREEN)).toContain("from '../src/lib/strategyOrderLimitNote'");
  });

  it('줄 높이도 그 폼의 같은 문장과 같은 수다(글자 크기 11 로 같다)', () => {
    expect(AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS.orderLimitNote).toBe(SCHEDULED_DCA_GATE_LINE_HEIGHT);
  });
});

describe('큰글씨 고객 화면 — 줄 높이', () => {
  const FONT_SIZE = 11;
  const KO_MIN_RATIO = 1.3;
  const SCALE_145 = 1.45;
  const base = AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS.orderLimitNote;

  it('기준값이 한 곳에만 있다 — StyleSheet 에 다시 적지 않았다', () => {
    expect(AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS).toEqual({ orderLimitNote: 16 });
    const code = src(SCREEN);
    const style = code.slice(code.indexOf('orderLimitNote: {'), code.indexOf('  modalSug: {'));
    expect(style).toContain('fontSize: 11');
    expect(style).not.toContain('lineHeight');
  });

  it('같은 화면의 모달 값에 묶지 않았다 — 근거도 폭도 다르다', () => {
    expect(AI_PICKS_MODAL_LINE_HEIGHTS.modalSugText).toBe(17);
    expect(base).toBe(16);
  });

  it('배율 1 고객 화면은 한글 줄상자보다 넉넉하다(기본 결함 0개)', () => {
    expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자보다 좁아진다 — 잘림이 아니라 «붙음» 이다', () => {
    const ratio = base / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다 — 화면이 그 셈을 부른다', () => {
    expect(scaledLineHeight(base, SCALE_145) / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
    expect(src(SCREEN)).toContain('orderLimitLH');
  });

  it('★이 문장은 모든 배율에서 여러 줄이다★ — 글귀를 베끼지 않고 실제로 받아 센다', () => {
    const text = strategyOrderLimitNote({
      perTierAmount: 1000000,
      dcaEnabled: false,
      tiers: 1,
      multiplier: 1,
      dropPct: 0,
      entrySizeType: 'krw',
      perStockLimit: 500000,
      isMock: false,
    });
    // 314px · fs 11 에 한 줄로 드는 한글은 약 28자다.
    expect((text ?? '').length).toBeGreaterThan(28 * 2);
  });
});
