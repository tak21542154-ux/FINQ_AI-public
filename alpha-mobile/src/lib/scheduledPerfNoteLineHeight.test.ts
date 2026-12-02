import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_PERF_NOTE_LINE_HEIGHT } from './scheduledPerfNoteLineHeight';
import { scheduledPaperNote } from './scheduledPaperNote';
import { fxNoteTextToday, FX_UNKNOWN_NOTE } from './fxNote';
import { scheduledPerfView } from './scheduledPerfState';

/**
 * ★큰글씨 고객이 「전략 성과」 카드의 단서 셋을 줄끼리 붙어 읽다 만다★
 *
 * 카드 맨 아래에 잇달아 서는 흐린 단서 한 벌이다 — 위 타일의 수에 **모의투자로 낸 돈**이
 * 섞였다 · 해외 실현손익을 **어느 환율로** 환산했다(또는 환율을 못 받았다) · 이 성과는
 * **낡은 값**이거나 아예 못 받았다. 못 읽으면 고객은 연습 수익을 실계좌 수익으로,
 * 짐작 환율 원화를 확정 금액으로, 낡은 성과를 지금 성과로 읽는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다.
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 단서 셋의 글자 크기 — 전부 `FontSize.xs`(11) 이다. */
const FONT_SIZE = 11;

const LIST = 'app/(tabs)/scheduled.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('성과 단서의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_PERF_NOTE_LINE_HEIGHT).toBe(16);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_PERF_NOTE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_PERF_NOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
    // 줄상자가 사실상 안 남는다 — 1.01 도 못 넘는다.
    expect(ratio).toBeLessThan(1.01);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    expect(scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_PERF_NOTE_LINE_HEIGHT,
    );
  });

  it('배율을 못 읽은 회에는 적어 둔 값 그대로다 — 모르는 채 키우지 않는다(§178)', () => {
    expect(scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, undefined)).toBe(16);
    expect(scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, NaN)).toBe(16);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 안드로이드에서 이 카드 안쪽은 **295px**
   * (360 − 카드 marginHorizontal 16×2 − 카드 padding 16×2 − 테두리 hairline).
   * 100%(fs 11)에서 295px 한 줄에 들어가는 한글 단서는 **약 31자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_100 = 31;

  it('모의투자 단서는 금액이 붙는 꼴에서 145% 두 줄이다', () => {
    const note = scheduledPaperNote({ paper_closed_trades: 12, paper_realized_pnl: 1250000 });
    // 32자 — 295px 에서 100~130% 1줄 · 145% 2줄.
    expect(note.length).toBeGreaterThan(KO_PER_LINE_100);
    // 「연습으로 낸 돈이 섞였다」는 이 말이 안 읽히면 실계좌 수익으로 읽힌다.
    expect(note).toContain('모의투자 청산');
  });

  it('금액을 못 받은 회의 모의투자 단서는 네 배율 전부 한 줄이다 — 그 회엔 붙을 일이 없다', () => {
    const note = scheduledPaperNote({ paper_closed_trades: 1, paper_realized_pnl: null });
    // 17자 — 이 단서가 낼 수 있는 가장 짧은 꼴. 줄 높이만 커지고 잃는 것은 0개다.
    expect(note.length).toBeLessThanOrEqual(KO_PER_LINE_100);
  });

  it('환율 단서는 시세를 못 받은 회에 100% 두 줄 · 115~145% 세 줄이다', () => {
    const note = fxNoteTextToday({ days: 1, rate: 1350, source: 'fallback' });
    // 72자 — 「정확하지 않을 수 있습니다」가 이 안에 있다.
    expect(note.length).toBeGreaterThan(KO_PER_LINE_100 * 2);
    expect(note).toContain(FX_UNKNOWN_NOTE);
  });

  it('낡은 성과 고지는 115% 부터 두 줄이다', () => {
    const view = scheduledPerfView({
      attempted: true,
      fetched: false,
      perf: { closed_trades: 3 },
    });
    expect(view.notice).toBeTruthy();
    // 31자 — 100% 1줄 · 115~145% 2줄. 사유가 붙는 회는 더 길어진다.
    expect((view.notice ?? '').length).toBeGreaterThanOrEqual(KO_PER_LINE_100);
    expect(view.notice).toContain('최신 값을 받지 못했습니다');
  });

  it('성과 조회 실패 고지는 배율 1 에서 이미 두 줄이다', () => {
    const view = scheduledPerfView({ attempted: true, fetched: false, perf: null });
    expect(view.notice).toBeTruthy();
    // 37자 — 100~130% 2줄 · 145% 3줄.
    expect((view.notice ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(view.notice).toContain('다시 시도해주세요');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 단서만 그대로 붙는다', () => {
  it('목록 화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(LIST);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledPerfNoteLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, fontScale)',
    );
  });

  for (const style of ['perfPaperNote', 'perfFxNote', 'perfNotice'] as const) {
    it(`${style} 이 배선되어 있다 — 하나만 빠져도 그 단서는 그대로 붙는다`, () => {
      const code = src(LIST);
      // `perfPaperNote`·`perfFxNote` 는 한 줄 배열이고 `perfNotice` 는 실패색과 같이
      // 쓰이는 여러 줄 배열이다 — 줄바꿈·들여쓰기에 기대지 않고 «바로 뒤에 오는가» 만 본다.
      const head = 'styles.' + style + ',';
      const at = code.indexOf(head);
      expect(at, `${style} 배선 자리를 못 찾았다`).toBeGreaterThan(-1);
      expect(code.slice(at + head.length).trimStart().startsWith('perfNoteLH')).toBe(true);
    });

    it(`${style} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(LIST);
      expect(code).not.toContain(`style={styles.${style}}`);
    });

    it(`${style} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(LIST);
      // StyleSheet 의 그 블록만 잘라 본다 — 선언 자리에서 닫는 중괄호까지.
      const at = code.indexOf('\n  ' + style + ': {');
      expect(at, `${style} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('\n  },', at);
      expect(end).toBeGreaterThan(at);
      const block = code.slice(at, end);
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 셋이 같다 — 비가 갈리면 한 단서만 붙는다.
      expect(block).toContain('fontSize: FontSize.xs');
    });
  }

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(LIST);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseCircuit, fontScale)',
    );
  });
});
