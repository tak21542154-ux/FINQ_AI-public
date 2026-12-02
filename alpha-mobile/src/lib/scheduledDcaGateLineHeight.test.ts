import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_DCA_GATE_LINE_HEIGHT } from './scheduledDcaGateLineHeight';
import { creditStrategyNote } from './creditStrategyNote';
import { autoHoldNote } from './autoHoldNote';
import { buyAtCloseSavedNote } from './buyAtCloseSaved';

/**
 * ★큰글씨 고객이 「돈이 왜 안 들어가고 있나」 상자를 줄끼리 붙어 읽다 만다★
 *
 * `dcaGateNote` 는 예약매매 **목록**(여덟 자리)과 **등록 폼**(다섯 자리)이 같이 쓰는
 * ⚠️ 상자다. 적는 것은 전부 «저장은 됐는데 엔진이 그대로 돌지는 않는다» 는 사실이다.
 * 못 읽으면 고객은 등록해 둔 대로 돈이 들어가고 있다고 **믿은 채** 기다린다.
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
/** 이 상자의 글자 크기 — 두 화면 모두 `fontSize: 11` 이다. */
const FONT_SIZE = 11;

const LIST = 'app/(tabs)/scheduled.tsx';
const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('⚠️ 상자의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_DCA_GATE_LINE_HEIGHT).toBe(16);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_DCA_GATE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_DCA_GATE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
    // 줄상자가 사실상 안 남는다 — 1.01 도 못 넘는다.
    expect(ratio).toBeLessThan(1.01);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    expect(scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, 1)).toBe(SCHEDULED_DCA_GATE_LINE_HEIGHT);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 안드로이드에서 목록 상자 안쪽은 **294px**
   * (312 − padding 8×2 − 테두리 1×2 · 312 = 360 − margin 12×2 − padding 12×2).
   * 100%(fs 11)에서 294px 한 줄에 들어가는 한글은 **약 35자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   * (등록 폼 상자는 padding 10 이라 더 좁다 — 줄이 더 늘면 늘지 줄지 않는다.)
   */
  const KO_PER_LINE_100 = 35;

  it('가장 짧은 자리(신용융자 고지)조차 배율 1 에서 이미 두 줄이다', () => {
    const note = creditStrategyNote({ useCredit: true });
    expect(note).toBeTruthy();
    // 56자 · 294px 에서 100% 2줄 · 145% 3줄.
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(note).toContain('손실 확대 위험');
  });

  it('종가매수 고지는 100% 세 줄 · 145% 다섯 줄이다', () => {
    const note = buyAtCloseSavedNote({
      buyAtClose: true,
      assetClass: 'stock',
      status: 'pending_entry',
      closeTimeKst: '15:20',
    });
    expect(note).toBeTruthy();
    // 103자.
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100 * 2);
  });

  it('자동보유선 고지는 100% 다섯 줄 · 145% 일곱 줄이 넘는다', () => {
    const note = autoHoldNote({
      enabled: true,
      firstPct: 5,
      stepPct: 3,
      scalePct: 30,
      level: 0,
    });
    expect(note).toBeTruthy();
    // 153자 — 익절·절반매도·트레일링이 평가되지 않는다는 말이 여기 들어 있다.
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100 * 4);
    expect(note).toContain('손절만');
  });
});

describe('그 계산을 두 화면이 실제로 부른다 — 배선이 빠지면 그 상자만 그대로 붙는다', () => {
  for (const [name, rel, count] of [
    ['목록', LIST, 9],
    // ★아홉째 자리는 ⟪청산을 지정가로 걸어 두는 전략⟫ 줄이다★
    //   (`exitOrderTypeSavedNote` · 2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵖʰⁿ` · `69edaa735`) —
    //   ★그 조각이 이 셈을 고치지 않아 이 시험이 ⟪여덟⟫ 에 멈춰 있었다★ 2026-10-15
    //   디벨롭 회차가 세어 아홉으로 고쳤다(화면 쪽은 0줄 바뀜 — 배선은 처음부터 있었다).
    // 일곱째 자리는 분할 횟수 두 칸을 말하는 ⚠️ 줄이다(`splitCountEntry` · 2026-10-08).
    // 여덟째 자리는 내 등급의 종목당 주문 한도를 말하는 ⚠️ 줄이다
    //   (`strategyOrderLimitNote` · 2026-10-08 · 조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂).
    // ★아홉째 자리는 ⟪일일 매수 한도⟫ 줄이다★ 종목당 줄 바로 아래에 서는 두 번째
    //   한도이고(`strategyDailyOrderLimitNote` · 2026-10-09 · 조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)
    //   ★이 화면에서 가장 긴 ⚠️ 문장★ 이라 배율이 빠지면 가장 먼저 잘린다.
    // ★열째 자리는 ⟪이 계좌에서 영영 안 도는 지표 진입 조건⟫ 줄이다★
    //   (`scheduledIndicatorAssetBlockNote` · 2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿ`) —
    //   서버가 400 으로 거절할 조합을 누르기 전에 적는 그 줄이고 ★110자가 넘는다★.
    // ★열한째 자리는 ⟪이 계좌에서 언제 눌러도 영영 숫자를 못 내는 30일 미리보기⟫ 줄이다★
    //   (`backtestPreviewBlockNote` · 2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿᵛ`) —
    //   서버가 ⟪진입 조건을 보기 전에⟫ 숫자 없이 사유만 돌려주는 그 계좌를
    //   누르기 전에 적는 줄이고 ★이 화면에서 가장 긴 ⚠️ 문장(180자가 넘는다)★ 이다.
    // ★열두째 자리는 ⟪청산 조각이 거래소 최소 주문금액에 못 미치는 분할매도⟫ 줄이다★
    //   (`scheduledExitMinOrderNote` · 2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ`) — 익절·손절이
    //   걸려도 그 매도가 거부되어 포지션이 남는다는 그 줄이고 ★160자가 넘는다★
    //   (PC 등록폼과 한 벌 · `check_qty_text_parity.py`).
    // ★열셋째 자리는 ⟪국내 선물·옵션 계좌의 [30일 미리보기]⟫ 줄이다★
    //   (`previewBlockNote` · 조각 `5d82d0e15`) — 그 조각이 자리를 더하고 이 수를
    //   안 고쳐 예약작업이 매 2시간 빨강이었다(2026-10-16 에 세어 고쳤다 · 화면 0픽셀 변동).
    // ★열넷째 자리는 ⟪이 계좌의 매수가능 금액으로는 회차를 다 못 채운다⟫ 줄이다★
    //   (`strategyCashNote` · 2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`) — 위 두 한도를
    //   통과해도 ⟪돈⟫ 이 모자라면 증권사가 되돌린다는 그 줄이고, 자리·상자·줄높이가
    //   한도 두 줄과 ★같은 한 벌★ 이다(PC 짝 `strategyDepositNote` · `3eea2d9b4`).
    ['등록 폼', FORM, 14],
  ] as const) {
    it(`${name}이 배율을 시스템에서 읽고 이 값을 들여온다`, () => {
      const code = src(rel);
      expect(code).toContain('const { fontScale } = useWindowDimensions();');
      expect(code).toContain('scheduledDcaGateLineHeight');
      expect(code).toContain(
        'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
      );
    });

    it(`${name}의 ${count}자리가 전부 배선되어 있다 — 하나만 빠져도 그 상자는 그대로 붙는다`, () => {
      const code = src(rel);
      const hits = code.match(/style=\{\[styles\.dcaGateNote, dcaGateLH\]\}/g) ?? [];
      expect(hits.length).toBe(count);
    });

    it(`${name}에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(rel);
      expect(code).not.toContain('style={styles.dcaGateNote}');
    });

    it(`${name}의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(rel);
      const block = /dcaGateNote: \{[^}]*\}/.exec(code);
      expect(block, 'dcaGateNote 스타일을 못 찾았다').toBeTruthy();
      expect(/lineHeight/.test(block?.[0] ?? '')).toBe(false);
      // 글자 크기는 그대로 두 화면이 같다 — 비가 갈리면 한쪽만 붙는다.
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
  });
});
