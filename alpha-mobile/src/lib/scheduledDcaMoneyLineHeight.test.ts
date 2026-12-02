import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_DCA_MONEY_LINE_HEIGHTS } from './scheduledDcaMoneyLineHeight';
import { dcaPlanNote, dcaTierProgressNote } from './dcaPlan';

/**
 * ★큰글씨 고객이 「물타기에 돈이 얼마나 들어가나」를 줄끼리 붙어 읽다 만다★
 *
 * 앞 조각(`edf820bc4`)이 고친 `dcaGateNote` 는 «돈이 왜 **안** 들어가나» 다.
 * 이 둘은 «**얼마가** 들어가나» 다 ::
 *   · `dcaTotal` — 물타기 총 투입금(⚠️ 상자) · 목록 ★두 자리★ + 등록 폼 ★두 자리★
 *     (총액 줄 바로 아래에 ⟪그 금액이 고객이 적어 둔 상한을 넘는가⟫ 가 잇달아 선다 —
 *      목록은 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵖʰⁿ` · 등록 폼은 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ` · 2026-10-16)
 *   · `dcaTier`  — 지금 몇 차까지 들어갔나(상자 없는 줄) · 목록 한 자리
 * 폰에는 전략 상세 화면이 없어서, 등록을 마친 고객이 자기가 얼마까지 사게 되는지
 * 다시 볼 곳은 이 두 줄뿐이다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다.
 *   ⑶ **두 화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 세 자리 전부 `fontSize: 11` 이다. */
const FONT_SIZE = 11;

const LIST = 'app/(tabs)/scheduled.tsx';
const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTotal).toBe(16);
    expect(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTier).toBe(16);
    expect(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaNext).toBe(16);
  });

  for (const key of ['dcaTotal', 'dcaTier', 'dcaNext'] as const) {
    const base = SCHEDULED_DCA_MONEY_LINE_HEIGHTS[key];

    it(`${key} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다`, () => {
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${key} — 145% 에서는 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
      // 줄상자가 사실상 안 남는다 — 1.01 도 못 넘는다(앞 조각들과 같은 수 1.003).
      expect(ratio).toBeLessThan(1.01);
    });

    it(`${key} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      const fixed = scaledLineHeight(base, SCALE_145);
      expect(fixed / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${key} — 배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
    });
  }
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * `dcaTotal` 은 ⚠️ 상자 안이라 안쪽이 **294px**
   * (312 − padding 8×2 − 테두리 1×2 · 312 = 360 − margin 12×2 − padding 12×2).
   * 100%(fs 11)에서 294px 한 줄에 들어가는 한글은 **약 35자**다.
   * `dcaTier` 는 상자가 없어 **312px** — 한 줄에 약 **37자**다.
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const TOTAL_PER_LINE_100 = 35;
  const TIER_PER_LINE_100 = 37;

  it('총 투입금 고지는 가장 짧은 꼴(달러)조차 배율 1 에서 이미 두 줄이다', () => {
    // 달러 표기가 원화보다 짧다 — 이 자리에서 가장 짧은 꼴이다(54자 · 100·145% 2줄).
    const note = dcaPlanNote({
      entrySizeType: 'usdt',
      entrySizeValue: 100,
      tiers: 3,
      multiplier: 2,
      dropPct: 5,
      assetClass: 'spot',
    });
    expect(note).toBeTruthy();
    expect(note).toContain('$');
    // ⚠️ 와 빈칸이 앞에 붙어 그려진다 — 그 두 글자까지 세야 실제 줄이 된다.
    expect(`⚠️ ${note}`.length).toBeGreaterThan(TOTAL_PER_LINE_100);
  });

  it('총 투입금 고지의 원화 꼴은 100% 두 줄 · 145% 세 줄이다', () => {
    const note = dcaPlanNote({
      entrySizeType: 'krw',
      entrySizeValue: 100000,
      tiers: 3,
      multiplier: 2,
      dropPct: 5,
      assetClass: 'stock',
    });
    expect(note).toBeTruthy();
    // 1회 100,000원·3차·배수2 = 700,000원. 고객이 거는 돈의 실제 액수다.
    expect(note).toContain('700,000원');
    expect(`⚠️ ${note}`.length).toBeGreaterThan(TOTAL_PER_LINE_100);
  });

  it('차수 줄은 짧은 갈래가 한 줄이다 — 그 회는 고칠 것이 0개라고 적어 둔다(§178)', () => {
    // 게이트 회 :: 하락 트리거가 0 이면 꼬리를 떼고 「물타기 1/3차 체결」만 남는다(11자).
    const gated = dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 0, status: 'entered' });
    expect(gated).toBe('물타기 1/3차 체결');
    expect((gated ?? '').length).toBeLessThan(TIER_PER_LINE_100);

    // 남은 차수를 세는 회(23자)도 네 배율 전부 한 줄이다.
    const left = dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 5, status: 'entered' });
    expect(left).toBe('물타기 1/3차 체결 — 2차가 남았습니다');
    expect((left ?? '').length).toBeLessThan(TIER_PER_LINE_100);
  });

  it('차수 줄의 긴 갈래는 115% 부터 두 줄이 된다 — 큰글씨 고객에게서만 붙는다', () => {
    // 분할매수 중(41자) — 100% 는 글자폭 312.0px 로 폭과 **같아 경계**고, 115% 부터 2줄이다.
    const entering = dcaTierProgressNote({
      tiers: 3,
      currentTier: 1,
      dropPct: 5,
      status: 'entering',
    });
    expect(entering).toBe('물타기 1/3차 진행 중 — 2차 이후는 분할매수가 끝난 뒤부터 매수됩니다');
    expect((entering ?? '').length).toBeGreaterThan(TIER_PER_LINE_100);

    // 청산 중(34자) — 100% 1줄 · 115% 부터 2줄.
    const exiting = dcaTierProgressNote({
      tiers: 3,
      currentTier: 1,
      dropPct: 5,
      status: 'exiting',
    });
    expect(exiting).toBe('물타기 1/3차 체결 — 분할매도 중이라 추가 매수는 없습니다');
    expect((exiting ?? '').length).toBeGreaterThan(30);
  });

  it('차수 줄의 10차 꼴은 배율 1 에서도 이미 두 줄이다', () => {
    // 43자 — 차수가 두 자리가 되면 기본 배율에서도 넘친다.
    const note = dcaTierProgressNote({
      tiers: 10,
      currentTier: 9,
      dropPct: 5,
      status: 'entering',
    });
    expect(note).toBe('물타기 9/10차 진행 중 — 10차 이후는 분할매수가 끝난 뒤부터 매수됩니다');
    expect((note ?? '').length).toBeGreaterThan(TIER_PER_LINE_100 + 4);
  });

  it('문장을 한 글자도 안 바꿨다 — 줄 높이만 고쳤다', () => {
    // 판정 함수의 출력은 그대로다(위 네 시험이 글자까지 못 박는다). 침묵 조건도 그대로 ::
    expect(dcaTierProgressNote({ tiers: 1, currentTier: 1, dropPct: 5 })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 0, dropPct: 5 })).toBeNull();
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: 0 }),
    ).toBeNull();
  });
});

describe('그 계산을 두 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('목록이 배율을 시스템에서 읽고 두 값을 다 들여온다', () => {
    const code = src(LIST);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledDcaMoneyLineHeight');
    for (const k of ['dcaTotal', 'dcaTier', 'dcaNext']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });

  it('등록 폼이 배율을 읽고 총 투입금 값을 들여온다 — 목록과 같은 값이다', () => {
    const code = src(FORM);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledDcaMoneyLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTotal, fontScale)',
    );
  });

  for (const [name, rel, style, lh, count] of [
    // ★2자리다★ 같은 자리에 ⟪얼마가 들어가나⟫(`dcaPlanNote`)와 ⟪그 금액이 고객이
    //   적어 둔 상한을 넘는가⟫(`dcaCapOverrunNote`)가 잇달아 선다 — 같은 크기의 글
    //   두 줄이므로 줄 높이 한 벌을 함께 쓴다(조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵖʰⁿ` · 2026-10-16).
    ['목록', LIST, 'dcaTotalNote', 'dcaTotalLH', 2],
    ['목록', LIST, 'dcaTierNote', 'dcaTierLH', 1],
    ['목록', LIST, 'dcaNextNote', 'dcaNextLH', 1],
    // ★등록 폼도 2자리다★ 목록과 같은 꼴로 ⟪총액⟫ 바로 아래에 ⟪상한을 넘는가⟫ 가
    //   잇달아 선다(조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ` · 2026-10-16 · 형제 ㊁ 를 닫았다).
    ['등록 폼', FORM, 'dcaTotalNote', 'dcaTotalLH', 2],
  ] as const) {
    it(`${name}의 ${style} ${count}자리가 배선되어 있다`, () => {
      const code = src(rel);
      const hits = code.match(new RegExp(`styles\\.${style}, ${lh}\\]`, 'g')) ?? [];
      expect(hits.length).toBe(count);
    });

    it(`${name}에 ${style} 의 배선 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(rel);
      expect(code).not.toContain(`style={styles.${style}}`);
    });

    it(`${name}의 ${style} StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(rel);
      const block = new RegExp(`\\n  ${style}: \\{[^}]*\\}`).exec(code);
      expect(block, `${style} 스타일을 못 찾았다`).toBeTruthy();
      expect(/lineHeight/.test(block?.[0] ?? '')).toBe(false);
      // 글자 크기는 그대로다 — 비가 갈리면 한쪽만 붙는다.
      expect(block?.[0]).toContain('fontSize: 11');
    });
  }

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(LIST);
    for (const k of ['pauseCircuit', 'pauseReason', 'pauseFail', 'pauseHint']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
    for (const k of ['buyHalted', 'noLiveOrder', 'deadRow']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
    for (const rel of [LIST, FORM]) {
      expect(src(rel), rel).toContain(
        'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
      );
    }
  });

  it('실자금 주문 경로는 0줄이다 — 그리는 이름만 바뀌었다', () => {
    // 이 조각은 판정 함수(`dcaPlan.ts`)를 한 줄도 고치지 않았다 — 계산이 그대로여야
    // 「얼마가 들어가나」가 그대로다(§178).
    const plan = src('src/lib/dcaPlan.ts');
    expect(plan).not.toContain('lineHeight');
    expect(plan).not.toContain('fontScale');
  });
});
