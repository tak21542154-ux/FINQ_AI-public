import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_RETARGET_HINT_LINE_HEIGHT } from './scheduledRetargetHintLineHeight';
import { SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT } from './scheduledRecursiveCycleLineHeight';
import { SCHEDULED_CHECK_NOTE_LINE_HEIGHTS } from './scheduledCheckNoteLineHeight';
import {
  retargetCondsHint,
  CONDITION_SEARCH_ACTION_LABEL,
  CONDITION_SEARCH_WHERE,
} from './conditionSearchGuide';

/**
 * ★큰글씨 고객의 예약매매 카드에서 「조건식을 어떻게 되살리나」 안내가 붙는다★
 *
 * 폰에는 전략 상세 화면이 없다 — 조건검색식이 지워져 멈춘 전략을 폰만 쓰는 고객이
 * 되살리는 길은 이 카드의 이 자리뿐이다. 그런데 이 줄은 이 파일에서 **가장 여러
 * 줄**이 되는 자리다(312px · 배율 1 에서 이미 3줄 · 145% 에서 5줄).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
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
const STYLE_NAME = 'retargetEmpty';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어(이 파일은 LF 2,395 ·
 * CRLF 13) 줄 끝을 가정하는 패턴이 조용히 빗나간다 — 여는 줄과 닫는 줄을 글자로 찾는다.
 * ★이름이 겹치는 이웃이 있다★ 같은 파일에 `retargetEmptyBtn` 이 있어 `indexOf` 로
 * 앞토막을 잡으면 딴 덩이를 잘라 온다 — 여는 글자에 `: {` 까지 붙여 가른다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const tail = code.indexOf('\n  },', head);
  if (tail < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, tail);
}

describe('조건식 되살리기 안내 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_RETARGET_HINT_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `fontSize: 11` 이라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: 11,');
  });

  it('이웃 `retargetEmptyBtn` 을 잘라 오지 않는다 — 이름이 앞토막으로 겹친다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textMuted,');
    expect(block).not.toContain('marginTop: 8,');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_RETARGET_HINT_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_RETARGET_HINT_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.01);
  });

  it('112% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = SCHEDULED_RETARGET_HINT_LINE_HEIGHT;
    expect(lh / (FS * 1.11)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.12)).toBeLessThan(KO_MIN_RATIO);
  });

  it('이웃한 fs 10 자리와 값을 섞지 않았다 — 글자 크기가 다르면 따로 간다', () => {
    expect(SCHEDULED_RETARGET_HINT_LINE_HEIGHT).not.toBe(
      SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote,
    );
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_RETARGET_HINT_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = SCHEDULED_RETARGET_HINT_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭은 **312px** 다 — 360 − `itemCard` marginHorizontal
   * (`Spacing.lg` = 12)×2 − `itemCard` paddingHorizontal 12×2. 이 `<Text>` 를 감싼
   * `<View>` 에는 스타일이 없고 그 위는 `itemCard` 하나뿐이다(옆 `retargetBox` 는
   * 이 줄보다 앞에서 닫힌다).
   * 145%(fs 15.95)에서 312px 한 줄에 들어가는 한글은 **약 18자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_312_145 = 18;

  it('기본 회(조건식 0개)는 배율 1 에서 이미 3줄이고 145% 에서 5줄이다', () => {
    const h = retargetCondsHint(0, '');
    expect(h).not.toBeNull();
    expect(h!.text).toBe(
      '저장된 조건식이 없습니다 — 아래 [조건검색 열기] 를 누르면 조건식을 만들 수 '
      + '있습니다(적어 둔 전략은 그대로 있습니다). 나중에는 「정보」 탭 › 「조건검색」 '
      + '에서도 들어갈 수 있습니다.',
    );
    // 106자 · 312px · fs 11 — 100% 3줄 · 115% 4줄 · 145% 5줄(줄 사이가 넷이다).
    expect(h!.text.length).toBe(106);
    expect(h!.text.length).toBeGreaterThan(KO_PER_LINE_312_145 * 4);
  });

  it('그 안내는 누를 자리와 나중에 찾아올 자리를 **같은 한 벌**로 가리킨다 — 문구를 안 바꿨다', () => {
    const h = retargetCondsHint(0, '');
    expect(h!.text).toContain(`[${CONDITION_SEARCH_ACTION_LABEL}]`);
    expect(h!.text).toContain(CONDITION_SEARCH_WHERE);
    expect(h!.action).toEqual({ label: CONDITION_SEARCH_ACTION_LABEL, route: '/condition-search' });
  });

  it('목록을 못 읽은 회도 두 줄이 된다 — 사유가 붙는 만큼 길어진다', () => {
    const h = retargetCondsHint(0, '요청 시간이 초과되었습니다 (30초)');
    expect(h!.text).toBe('조건식 목록을 읽지 못했습니다 — 요청 시간이 초과되었습니다 (30초)');
    // 39자 · 115% 부터 2줄이다.
    expect(h!.text.length).toBeGreaterThan(KO_PER_LINE_312_145);
    // 못 읽은 회에는 «만들러 가라» 고 안 한다(§178) — 이미 만들어 둔 고객에게 거짓이 된다.
    expect(h!.action).toBeNull();
  });

  it('할 말이 없는 회에는 그 줄이 아예 안 선다 — 없던 줄을 만들지 않았다', () => {
    expect(retargetCondsHint(null, '')).toBeNull();   // 아직 안 읽었다
    expect(retargetCondsHint(3, '')).toBeNull();      // 고를 조건식이 있다
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledRetargetHintLineHeight');
  });

  it('배선이 한 벌 있다', () => {
    expect(src(SCREEN)).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_RETARGET_HINT_LINE_HEIGHT, fontScale)',
    );
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight');
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<Text style={[styles.retargetEmpty, retargetHintLH]}>{condsHint.text}</Text>');
    expect(code).not.toContain('style={styles.retargetEmpty}');
    // `retargetEmptyBtn` 이 따로 있으므로 이름만으로 세지 않고 **닫는 글자까지** 붙여 센다.
    expect(code.split('styles.retargetEmpty,').length - 1).toBe(1);
    expect(code.split('styles.retargetEmpty]').length - 1).toBe(0);
  });

  it('앞 조각이 고친 반복매매·점검 진단 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT, fontScale)',
    );
    for (const k of ['checkNote', 'exitUnconfirmed']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });
});
