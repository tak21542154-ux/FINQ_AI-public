import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT } from './conditionScanScopeNoteLineHeight';
import { conditionScanScopeNote } from './conditionScanSource';

/**
 * ★큰글씨 고객의 조건검색 「무엇을 훑었나」 줄이 붙는다★
 *
 * 0건으로 끝난 회에 빈 상태 상자 밑에 서는 줄이다. 바로 위 빈 상태는 「조건을 충족한
 * 종목이 없습니다」라고만 적으므로, **그 0건이 업비트 일봉만 훑은 결과라는 사실**을
 * 말하는 자리는 이 줄 하나다. 그런데 fs 10 / lh 16 이라 145% 에서 줄상자를 잃고,
 * 이 줄은 **서는 회마다 두 줄**이라 붙는 자리가 실제로 생긴다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고(336px · fs 10),
 *      여기서는 글귀를 **함수를 실제로 불러** 받아 길이를 못 박는다(화면 소스에서
 *      베껴 적지 않는다 — 베끼면 함수가 바뀐 회에 조용히 틀린 문장을 잰다).
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `FontSize.xxs` 를 쓴다 — `constants/colors.ts` 에서 10 이다. */
const FS = 10;

const SCREEN = 'app/condition-search.tsx';
const STYLE_NAME = 'scanScopeNote';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다 — 여는 글자를 찾고 거기서부터 **한 줄짜리 선언이면 그 줄 끝까지**,
 * 여러 줄짜리면 닫는 글자까지 자른다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const eol = code.indexOf('\n', head + 1);
  const firstLine = eol >= 0 ? code.slice(head, eol) : code.slice(head);
  // 한 줄짜리 선언(`  name: { … },`)은 그 줄 안에서 닫힌다.
  if (firstLine.includes('}')) return firstLine;
  const multi = code.indexOf('\n  },', head);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('조건검색 「무엇을 훑었나」 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('가운데 정렬·여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain("textAlign: 'center' as const,");
    expect(block).toContain('marginTop: Spacing.sm,');
    expect(block).toContain('color: Colors.warning,');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.15);
  });

  it('124% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT;
    expect(lh / (FS * 1.23)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.24)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 줄은 실제로 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(336px · fs 10) :: 49자 · 글자폭 357.0px — 100% 부터 2줄이고 145% 도 2줄.
    여기서는 그 글귀를 **함수를 실제로 불러** 받아 길이를 못 박는다 — 문장이
    짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  /** 서버가 `coin_exchange` 를 에코한 회 — 조건검색 코인 일봉은 업비트 고정이다. */
  const 훑은회 = conditionScanScopeNote('upbit') as string;

  it('그 자리에서 실제로 나는 글귀다 — 딴 문장을 재지 않았다', () => {
    expect(훑은회).toBe(
      '코인은 업비트 일봉으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.',
    );
  });

  it('잰 그 길이 그대로다 — 문장이 짧아지면 줄 수를 다시 재야 한다', () => {
    // 336px · fs 10 실측 :: 49자 → 글자폭 357.0px(100% 부터 2줄)
    expect(훑은회.length).toBe(49);
  });

  it('서버가 그 칸을 안 준 회는 줄이 아예 안 선다 — 없는 회를 고친 척하지 않는다', () => {
    expect(conditionScanScopeNote(undefined)).toBeNull();
    expect(conditionScanScopeNote('')).toBeNull();
  });

  it('안쪽 폭 336px 의 근거가 소스에 있다 — `ScrollView` padding 은 `Spacing.lg` 하나뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
  });

  it('이 줄은 0건으로 끝난 회에만 선다', () => {
    expect(src(SCREEN)).toContain('{result.items.length === 0 ? (');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `scanScopeNoteLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.scanScopeNote}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.scanScopeNote}');
    const wired = code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1;
    expect(wired).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const scanScopeNoteLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight');
  });

  it('앞 조각들의 배선을 안 건드렸다 — `scopeHelp`·`scanPriceNote` 가 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
  });
});
