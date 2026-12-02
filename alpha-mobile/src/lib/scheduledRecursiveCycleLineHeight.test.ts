import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT } from './scheduledRecursiveCycleLineHeight';
import { SCHEDULED_CHECK_NOTE_LINE_HEIGHTS } from './scheduledCheckNoteLineHeight';
import { recursiveCycleExhausted, recursiveCycleNote } from './recursiveCycleNote';

/**
 * ★큰글씨 고객의 예약매매 카드에서 「반복매매 진행·한도」 한 줄이 붙는다★
 *
 * 폰에는 전략 상세 화면이 없다 — 「최대 3회」로 걸어 둔 전략이 한도를 다 채워
 * 엔진이 영영 재무장을 그만두었는지를 고객이 볼 곳은 이 카드의 이 한 줄뿐이다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 두 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀를
 *      **판정 함수를 실제로 불러** 받아 길이로 못 박는다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `fontSize: 11` 을 숫자로 적는다 — `FontSize.xs` 와 같은 수다. */
const FS = 11;

const SCREEN = 'app/(tabs)/scheduled.tsx';
/** 같은 삼항의 두 갈래 — 색만 다르고 자리·폭·글자 크기가 같다. */
const STYLE_NAMES = ['recursiveCycleNote', 'recursiveCycleDoneNote'] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어(이 파일은 LF 2,388 ·
 * CRLF 13) 줄 끝을 가정하는 패턴이 조용히 빗나간다 — 여는 줄과 닫는 줄을 글자로 찾는다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const tail = code.indexOf('\n  },', head);
  if (tail < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, tail);
}

describe('반복매매 진행 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 갈래마다 베끼면 갈린다', () => {
    expect(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT).toBe(16);
  });

  it('두 갈래가 `fontSize: 11` 이라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    const code = src(SCREEN);
    for (const name of STYLE_NAMES) {
      expect(styleBlock(code, name), name).toContain('fontSize: 11,');
    }
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.01);
  });

  it('112% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT;
    expect(lh / (FS * 1.11)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.12)).toBeLessThan(KO_MIN_RATIO);
  });

  it('이웃한 fs 10 자리와 값을 섞지 않았다 — 글자 크기가 다르면 따로 간다', () => {
    expect(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT).not.toBe(
      SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote,
    );
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 문장이 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭은 **312px** 다 — 360 − `itemCard` marginHorizontal
   * (`Spacing.lg` = 12)×2 − `itemCard` paddingHorizontal 12×2. 이 `<Text>` 는
   * `itemCard` 직속이고 상자가 안 씌워져 있다.
   * 145%(fs 15.95)에서 312px 한 줄에 들어가는 한글은 **약 18자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_312_145 = 18;

  /** 화면이 붙이는 머리글자까지 붙여 실제로 그려지는 글귀를 만든다. */
  function drawn(input: Parameters<typeof recursiveCycleNote>[0]): string {
    const note = recursiveCycleNote(input);
    expect(note).not.toBeNull();
    return `${recursiveCycleExhausted(input) ? '✓ ' : '↻ '}${note}`;
  }

  it('한도를 다 채운 줄은 115% 부터 두 줄이다 — 「이제 안 삽니다」 를 말하는 자리다', () => {
    const s = drawn({ recursive: true, maxCycles: 3, cycleCount: 3 });
    expect(s).toBe('✓ 반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다');
    // 38자 · 312px 에서 100% 1줄이지만 115% 부터 2줄이다.
    expect(s.length).toBeGreaterThan(KO_PER_LINE_312_145);
  });

  it('한도가 세 자리인 회는 100% 에서도 이미 두 줄이다', () => {
    const s = drawn({ recursive: true, maxCycles: 100, cycleCount: 100 });
    expect(s).toBe('✓ 반복매매 100회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다');
    expect(s.length).toBeGreaterThan(KO_PER_LINE_312_145 * 2);
  });

  it('무제한(만료까지) 줄도 115% 부터 두 줄이다', () => {
    const s = drawn({ recursive: true, maxCycles: 0, cycleCount: 4 });
    expect(s).toBe('↻ 반복매매 재진입 누적 4회 — 만료 전까지 횟수 제한이 없습니다');
    expect(s.length).toBeGreaterThan(KO_PER_LINE_312_145);
  });

  it('가장 짧은 축(↻ 진행 중)도 145% 에서는 두 줄이다 — 한 줄뿐인 회가 없다', () => {
    const s = drawn({ recursive: true, maxCycles: 3, cycleCount: 1 });
    expect(s).toBe('↻ 반복매매 3회 중 1회 끝 — 2회 더 재진입합니다');
    expect(s.length).toBeGreaterThan(KO_PER_LINE_312_145);
  });

  it('반복매매를 안 쓰는 고객 화면에는 그 줄이 아예 안 선다 — 없던 줄을 만들지 않았다', () => {
    expect(recursiveCycleNote({ recursive: false, maxCycles: 3, cycleCount: 2 })).toBeNull();
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3 })).toBeNull();
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledRecursiveCycleLineHeight');
  });

  it('배선이 한 벌 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT, fontScale)',
    );
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of STYLE_NAMES) {
      expect(styleBlock(code, name), name).not.toContain('lineHeight');
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다 — 두 갈래가 한 삼항에서만 쓰인다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'style={[done ? styles.recursiveCycleDoneNote : styles.recursiveCycleNote, recursiveCycleLH]}',
    );
    for (const name of STYLE_NAMES) {
      expect(code, name).not.toContain(`style={styles.${name}}`);
      // 두 이름은 서로의 앞토막이 아니다(`…CycleNote` vs `…CycleDoneNote`) — 글자로 세도 갈리지 않는다.
      expect(code.split(`styles.${name}`).length - 1, name).toBe(1);
    }
  });

  it('앞 조각이 고친 점검 진단 두 줄 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    for (const k of ['checkNote', 'exitUnconfirmed']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });
});
