import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dcaNextTriggerNote, dcaNextTriggerPrice, DCA_NEXT_TRIGGER_DEFAULT_AVG_LABEL } from './dcaNextTriggerNote';
import { scheduledPriceText } from '../api/client';

/**
 * ★폰 카드가 「체결 50주 @ 68,500원」 을 찍어 두고 ⟪다음 물타기는 어디서 나가나⟫ 를
 * 0글자로 두었다 (2026-10-07 · 조각 `ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ⁴`)★
 *
 * 엔진이 재는 기준은 ★직전 차수 체결가★ 다(`_dca_should_add` ·
 * `scheduled_strategy_engine.py:3125`~`:3128`). 2차가 체결되는 자리에서 엔진은
 * 평단(`entry_fill_price`)과 기준가(`dca_last_fill_price`)에 **서로 다른 값**을
 * 적으므로(`:3193`~`:3198`) 카드의 가격으로 셈한 수는 엔진의 수가 아니다.
 * 폰에는 전략 상세 화면이 없어 이 카드가 그 사실을 볼 수 있는 유일한 자리인데,
 * `alpha-mobile/` 전체 `dca_last_fill_price` grep 이 ★0건★ 이었다(선언조차 0줄).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 문장이 PC 한 벌과 ★같은 글자★ 인가 — 같은 전략을 PC·폰이 다르게 말하면 안 된다
 *   ⑵ 폰 카드에 맞는 칸 이름(「체결」/확인 전 `null`)이 실제로 그 글자를 바꾸는가
 *   ⑶ **카드가 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 0픽셀이다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 못 찾으면 던진다(§178).
 */

const CARD = 'app/(tabs)/scheduled.tsx';
const DTO = 'src/api/client.ts';

/** 「그리는 글자」만 남긴다 — 줄 주석·블록 주석을 떼고 본다. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 2차까지 들어간 국내주식 전략 — 평단 68,500 · 직전 차수 체결가 67,000 · 하락 5%. */
const ENTERED = {
  status: 'entered',
  buyHalted: false,
  tiers: 3,
  currentTier: 2,
  dropPct: 5,
  lastFillPrice: 67000,
  entryFillPrice: 68500,
  assetClass: 'kr_stock',
} as const;

describe('엔진과 같은 식으로 다음 차수 가격을 센다', () => {
  it('직전 차수 체결가에서 하락% — 평단에서 재지 않는다', () => {
    // 평단(68,500)으로 쟀다면 65,075 다. 엔진은 67,000 × 0.95 를 본다.
    expect(dcaNextTriggerPrice(ENTERED)).toBeCloseTo(63650, 6);
    expect(dcaNextTriggerPrice(ENTERED)).not.toBeCloseTo(65075, 6);
  });

  it('기준가가 없으면 평단으로 떨어진다 — `or` 의 순서까지 엔진과 같다', () => {
    expect(dcaNextTriggerPrice({ ...ENTERED, lastFillPrice: 0 })).toBeCloseTo(68500 * 0.95, 6);
  });
});

describe('폰 카드에 찍히는 글자 — 칸 이름은 부르는 쪽이 넘긴다', () => {
  it('확인된 회엔 「체결」 을 가리킨다 — 그 글자가 바로 윗줄에 실제로 선다', () => {
    expect(dcaNextTriggerNote({ ...ENTERED, avgLabel: '체결' })).toBe(
      '다음 3차 물타기는 63,650원 이하가 되면 매수됩니다 (직전 차수 체결가 67,000원 에서 5% 하락). ' +
        '★위 「체결」 68,500원 기준이 아닙니다★ — 차수가 체결될 때마다 기준은 그 차수의 체결가로 바뀌어서, ' +
        '지금은 68,500원 이 기준보다 위에 있습니다.',
    );
  });

  it('접수만 된 회엔 이름을 안 부른다 — 그 가격은 가정값이다(§178)', () => {
    const note = dcaNextTriggerNote({ ...ENTERED, avgLabel: null });
    expect(note).toContain('★위에 찍힌 68,500원 기준이 아닙니다★');
    // 화면에 없는 칸 이름을 가리키지 않는다 — 빈 따옴표도 서지 않는다.
    expect(note).not.toContain('「');
  });

  it('이 카드엔 「평단」 이 0글자다 — 기본값을 그대로 걸면 거짓이 된다', () => {
    expect(DCA_NEXT_TRIGGER_DEFAULT_AVG_LABEL).toBe('평단');
    // ★그리는 글자로 센다★ 주석은 빼고 본다 — 이 회차가 그 사실을 주석으로 적어 뒀다.
    expect(stripComments(src(CARD))).not.toContain('평단');
    // 그래서 카드는 반드시 칸 이름을 **넘긴다**(아래 배선 시험이 그 줄을 못 박는다).
    expect(dcaNextTriggerNote(ENTERED)).toContain('위 「평단」');
  });

  it('가격 표기는 이 앱 한 벌이다 — 자산군마다 단위·자릿수가 다르다', () => {
    const krw = dcaNextTriggerNote({ ...ENTERED, avgLabel: '체결' }) ?? '';
    expect(krw).toContain(scheduledPriceText(63650, 'kr_stock'));
    const usd = dcaNextTriggerNote({
      ...ENTERED,
      assetClass: 'us_stock',
      lastFillPrice: 200,
      entryFillPrice: 210,
      avgLabel: '체결',
    }) ?? '';
    expect(usd).toContain(scheduledPriceText(190, 'us_stock'));
    expect(usd).not.toContain('원');
  });
});

describe('모르면 침묵한다 — 「곧 들어옵니다」 로 바꿔 적지 않는다(§178)', () => {
  for (const [why, patch] of [
    ['진입 전', { status: 'pending_entry' }],
    ['분할매수 중', { status: 'entering' }],
    ['분할매도 중', { status: 'exiting' }],
    ['청산됨', { status: 'exited' }],
    ['매수정지', { buyHalted: true }],
    ['단발 진입', { tiers: 1 }],
    ['하락 트리거 0', { dropPct: 0 }],
    ['남은 차수 0', { currentTier: 3 }],
    ['기준가·평단 둘 다 0', { lastFillPrice: 0, entryFillPrice: 0 }],
  ] as const) {
    it(`${why} — 0픽셀이다`, () => {
      expect(dcaNextTriggerNote({ ...ENTERED, ...patch, avgLabel: '체결' })).toBeNull();
    });
  }

  it('구버전 서버가 기준가 칸을 안 줘도 평단으로 말한다 — 침묵하지 않는다', () => {
    const note = dcaNextTriggerNote({ ...ENTERED, lastFillPrice: undefined, avgLabel: '체결' });
    // 기준가가 평단으로 떨어진 회다 — 68,500 × 0.95 = 65,075.
    expect(note).toContain('다음 3차 물타기는 65,075원 이하가 되면 매수됩니다');
    expect(note).toContain('직전 차수 체결가 68,500원');
    // 평단과 기준이 같은 수이므로 「… 기준이 아닙니다」 꼬리는 붙지 않는다.
    expect(note).not.toContain('기준이 아닙니다');
  });
});

describe('카드가 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('DTO 가 서버 칸을 더는 버리지 않는다', () => {
    expect(src(DTO)).toContain('dca_last_fill_price?: number | null;');
  });

  it('카드가 한 벌을 들여와 서버 칸을 그대로 넘긴다 — 트리거를 다시 셈하지 않는다', () => {
    const code = src(CARD);
    expect(code).toContain("import { dcaNextTriggerNote } from '../../src/lib/dcaNextTriggerNote';");
    expect(code).toContain('lastFillPrice: s.dca_last_fill_price,');
    expect(code).toContain('entryFillPrice: s.entry_fill_price,');
    //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ)★ ⟪샀는지 자체를 모르는⟫ 회에만 이름을 뺀다 —
    //:   PC 세 화면이 같은 자리에서 쓰는 그 판정(`entryFillQtyPending`)이다.
    expect(code).toContain(
      "avgLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '체결',",
    );
    // 식을 화면이 베끼지 않았다 — `1 - drop/100` 이 카드 안에 0곳이다.
    expect(code).not.toContain('dca_drop_pct / 100');
  });

  it('자리가 「체결 … @ 가격」 바로 아래다 — 「위」 가 가리킬 글자가 늘 윗줄에 선다', () => {
    const code = src(CARD);
    const fill = code.indexOf(
      '{entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)}',
    );
    const half = code.indexOf('halfSoldEntryQtyNote({');
    const next = code.indexOf('dcaNextTriggerNote({');
    const sellCond = code.indexOf('<Text style={styles.detailLabel}>매도조건</Text>');
    expect(fill).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(fill);
    expect(next).toBeGreaterThan(half);
    expect(sellCond).toBeGreaterThan(next);
  });

  it('읽기 한 줄뿐이다 — 저장된 값을 한 글자도 안 고친다', () => {
    const lib = src('src/lib/dcaNextTriggerNote.ts');
    // 판정 한 벌에 서버를 건드리는 자리가 0개다(주문·저장 경로 0줄).
    expect(lib).not.toContain('fetch(');
    expect(lib).not.toContain('api.');
  });
});
