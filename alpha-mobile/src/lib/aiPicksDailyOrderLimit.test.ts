import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { aiPickRegisterPlan } from './aiPickRegisterPlan';
import {
  strategyOrderLimitNote,
  strategyDailyOrderLimitNote,
  DAILY_ORDER_LIMIT_BLOCK_REASON,
} from './strategyOrderLimitNote';

/**
 * ★폰 「AI 포착 종목」 간편등록이 ⟪같은 날 누계로 막히는 차수⟫ 를 등록 «전»에 말한다★
 * (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′)
 *
 * 이 창은 ⟪고객이 금액을 치는 폼이 아니다⟫ — 기본 10만원과 서버 제안(차수·배수)으로
 * 스스로 금액을 정해 등록한다. 그래서 「차수별로는 종목당 한도를 한 번도 안 넘으면서
 * 같은 날 누계로는 넘는」 회를 고객이 만든 적도 없이 받는다. PC 의 같은 두 창은
 * `c952b85cb` 로 그 줄을 세웠고 이 창만 ★0곳★ 이었다(`grep daily` 0건).
 *
 * 재는 것은 셋이다 ::
 *   ⑴ 이 창이 실제로 싣는 계획(`aiPickRegisterPlan`)으로 그 줄이 서는가 ·
 *      §178 침묵 갈래는 0픽셀인가.
 *   ⑵ **화면이 그것을 부르고 그리는가** — 배선이 빠지면 순수함수만 초록이고 고객
 *      화면은 한 픽셀도 안 바뀐다(폰은 vitest 렌더 대상이 아니라 소스를 읽는다).
 *   ⑶ 두 줄이 ⟪같은 입력 객체⟫ 를 보는가 · 막지 않는가 · 새 수·새 요청이 0인가.
 */

const SCREEN = 'app/ai-picks.tsx';
const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 체험판 `middleware/order_validator.DEFAULT_LIMITS` 의 두 수. */
const PER_STOCK = 500000;
const DAILY = 1000000;

/** 화면이 부르는 그 꼴 그대로 — 1회 투입 단위는 이 창에서 늘 `'krw'` 다. */
function notes(
  entrySize: number,
  sug: Parameters<typeof aiPickRegisterPlan>[0],
  over: Partial<{
    perStockLimit: number | null;
    dailyLimit: number | null;
    usedTodayKrw: number | null;
    isMock: boolean | null;
  }> = {},
) {
  const plan = aiPickRegisterPlan(sug);
  const input = {
    perTierAmount: entrySize,
    dcaEnabled: plan.dcaEnabled,
    tiers: plan.tiers,
    multiplier: plan.multiplier,
    dropPct: plan.dropPct,
    entrySizeType: 'krw',
    perStockLimit: PER_STOCK as number | null,
    dailyLimit: DAILY as number | null,
    usedTodayKrw: null as number | null,
    isMock: false as boolean | null,
    ...over,
  };
  return {
    perStock: strategyOrderLimitNote(input),
    daily: strategyDailyOrderLimitNote(input),
  };
}

describe('이 창이 싣는 계획으로 누계 줄이 선다 — 엔진이 막는 그 수다', () => {
  it('★종목당을 한 번도 안 넘는데 누계로 3차가 막힌다★ — 종목당 줄은 0픽셀이다', () => {
    // 제안 3차 ×1 · 1회 투입 40만 → 차수는 40·40·40만(종목당 50만 안) · 누계 120만 > 100만.
    const { perStock, daily } = notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 });
    expect(perStock).toBeNull();
    expect(daily).toContain('3차(400,000원)');
    expect(daily).toContain('매수 누계가 1,200,000원');
    expect(daily).toContain(DAILY_ORDER_LIMIT_BLOCK_REASON);
  });

  it('★오늘 이미 쓴 금액을 받으면 그 수로 셈한다★ — 80만을 쓴 고객은 1차부터다', () => {
    const { daily } = notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 }, { usedTodayKrw: 800000 });
    expect(daily).toContain('오늘 이미 매수에 800,000원을 썼으므로');
    expect(daily).toContain('1차(400,000원)');
  });

  it('누계를 못 쟀으면(낡은 백엔드·조회 실패) 바닥 문장으로 물러난다 — 0 이라 적지 않는다', () => {
    const { daily } = notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 }, { usedTodayKrw: null });
    expect(daily).toContain('오늘 다른 주문이 0원이어도');
  });

  it('오늘 0원을 ★재 봤으면★ 그렇게 적는다 — «모름» 과 섞지 않는다', () => {
    const { daily } = notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 }, { usedTodayKrw: 0 });
    expect(daily).toContain('오늘 아직 매수에 쓴 금액이 없지만');
  });

  it('★종목당에 먼저 막히는 차수는 누계에 쌓지 않는다★ — 두 줄이 같은 차수를 두 번 탓하지 않는다', () => {
    // 제안 3차 ×2 · 1회 투입 30만 → 30·60·120만 · 2·3차는 종목당에서 막혀 전송조차 안 된다.
    // 남은 1차 30만은 누계 100만에 못 닿으므로 이 줄은 0픽셀이고 종목당 줄만 선다.
    const { perStock, daily } = notes(300000, { tiers: 3, drop_pct: 2, multiplier: 2 });
    expect(perStock).toContain('2차 투입 금액 600,000원');
    expect(daily).toBeNull();
  });

  it('하락 트리거가 0 이면 엔진이 2차를 안 산다 — 1차만 세므로 0픽셀', () => {
    expect(notes(400000, { tiers: 3, drop_pct: 0, multiplier: 1 }).daily).toBeNull();
  });

  it('기본값(10만원 · 1차)은 0픽셀이다 — 「안전하다」로 바꿔 적지 않는다(§178)', () => {
    expect(notes(100000, { tiers: 1, drop_pct: 0, multiplier: 1 }).daily).toBeNull();
  });

  it('모의계좌·모의인지 모름·일일 칸 없음·종목당 모름은 전부 0픽셀', () => {
    const sug = { tiers: 3, drop_pct: 2, multiplier: 1 };
    expect(notes(400000, sug, { isMock: true }).daily).toBeNull();
    expect(notes(400000, sug, { isMock: null }).daily).toBeNull();
    expect(notes(400000, sug, { dailyLimit: null }).daily).toBeNull();
    expect(notes(400000, sug, { perStockLimit: null }).daily).toBeNull();
  });

  it('★등급을 올리라고 말하지 않는다★(사람이 정할 몫) — 고객이 읽는 문장으로 센다', () => {
    const { daily } = notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 });
    for (const word of ['상향', '업그레이드', '결제', '올리']) expect(daily).not.toContain(word);
  });

  it('한도를 보는 자리는 폰의 그 길이다 — 「설정 → 내 라이선스」', () => {
    expect(notes(400000, { tiers: 3, drop_pct: 2, multiplier: 1 }).daily).toContain(
      '설정 → 내 라이선스',
    );
  });
});

describe('화면 배선 — 순수함수만 초록인 일을 막는다', () => {
  const code = src(SCREEN);

  it('창이 두 번째 한 벌을 들여와 부른다', () => {
    expect(code).toContain('strategyDailyOrderLimitNote');
    expect(code).toContain("from '../src/lib/strategyOrderLimitNote'");
    expect(code).toContain(
      'const dailyOrderLimitNote = strategyDailyOrderLimitNote(limitNoteInput);',
    );
  });

  it('★두 줄이 ⟪같은 입력 객체⟫ 를 본다★ — 갈라지면 한 화면이 두 계획으로 셈한다', () => {
    expect(code).toContain('const limitNoteInput = {');
    expect(code).toContain('const orderLimitNote = strategyOrderLimitNote(limitNoteInput);');
    // 인라인 객체로 되돌아가면 두 줄이 갈린다.
    expect(code).not.toContain('strategyOrderLimitNote({');
    expect(code).not.toContain('strategyDailyOrderLimitNote({');
    /* ★그 객체가 두 칸을 실제로 싣는가★ — 빠지면 함수가 늘 `null` 을 내어 화면이
       ⟪말없이 0픽셀⟫ 로 돌아간다(타입은 선택칸이라 `tsc` 가 안 잡는다). */
    const input = code.slice(
      code.indexOf('const limitNoteInput = {'),
      code.indexOf('const orderLimitNote = strategyOrderLimitNote(limitNoteInput);'),
    );
    expect(input).toContain('dailyLimit,');
    expect(input).toContain('usedTodayKrw,');
  });

  it('★같은 응답에서 함께 읽는다 — 새 요청 0건★', () => {
    expect(code).toContain('r.data?.limits?.order_limits?.daily ?? null');
    expect(code).toContain('r.data?.limits?.order_limits?.used_today ?? null');
    // 조회는 여전히 모달이 열린 회에만, 한 번뿐이다.
    expect(code).toContain('if (!target || perStockLimit !== null) return;');
    expect((code.match(/api\.getMyLicense\(\)/g) ?? []).length).toBe(1);
  });

  it('★조회 실패를 0 으로 바꿔 적지 않는다★ — 두 칸을 null 로 되돌린다', () => {
    const effect = code.slice(
      code.indexOf('if (!target || perStockLimit !== null) return;'),
      code.indexOf('const consentView'),
    );
    expect(effect).toContain('setDailyLimit(null);');
    expect(effect).toContain('setUsedTodayKrw(null);');
  });

  it('그 결과를 실제로 그린다 — 자리는 ⟪종목당 줄 바로 아래⟫ 다', () => {
    const perStockDrawn = code.indexOf('{orderLimitNote && (');
    const dailyDrawn = code.indexOf('{dailyOrderLimitNote && (');
    const sug = code.indexOf('{/* 청산 조건 요약 (제안값) */}');
    expect(perStockDrawn).toBeGreaterThan(-1);
    expect(dailyDrawn).toBeGreaterThan(perStockDrawn);
    expect(sug).toBeGreaterThan(dailyDrawn);
  });

  it('★새 생김새·새 수 0개★ — 위 줄과 같은 상자·같은 줄 높이 한 벌이다', () => {
    const drawn = code.slice(
      code.indexOf('{dailyOrderLimitNote && ('),
      code.indexOf('{/* 청산 조건 요약 (제안값) */}'),
    );
    expect(drawn).toContain('styles.orderLimitNote');
    expect(drawn).toContain('orderLimitLH');
    expect(drawn).not.toContain('lineHeight:');
  });

  it('★등록을 막지 않는다★ — 제출 게이트·요청 본문에 이 판정 0건', () => {
    const submit = code.slice(
      code.indexOf('const submitRegister'),
      code.indexOf('const closeModal') + 1,
    );
    expect(submit).not.toContain('dailyOrderLimitNote');
    expect(submit).not.toContain('dailyLimit');
    expect(submit).not.toContain('usedTodayKrw');
  });
});

describe('폰 「전략 등록」 폼과 갈리지 않는다', () => {
  it('두 화면이 같은 한 벌의 같은 함수를 부른다 — 한 글자도 다르지 않은 문장이다', () => {
    for (const rel of [SCREEN, FORM]) {
      expect(src(rel)).toContain('strategyDailyOrderLimitNote');
      expect(src(rel)).toContain("from '../src/lib/strategyOrderLimitNote'");
    }
  });
});
