import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_REG_UNKNOWN_LINE_HEIGHT } from './conditionRegUnknownLineHeight';
import { REG_LOADING_NOTE, REG_UNKNOWN_DEFAULT_NOTE, regStateNote } from './scheduledRegNote';

/**
 * ★큰글씨 고객의 조건검색 「예약 등록 여부를 모른다」 줄이 붙는다★
 *
 * 조건식은 같은 종목을 계속 잡는다. 「예약 매매에 등록됨」 배지가 안 보이는 것을
 * 고객이 「등록 안 됨」으로 읽으면 이미 건 예약을 한 번 더 건다 — 배지가 없는 것이
 * 「등록 안 됨」을 뜻하지 않는다고 말하는 자리가 이 줄 하나다(§178). 그런데
 * fs 10 / lh 16 이라 145% 에서 줄상자를 잃고, 이 줄은 **서는 회마다 여러 줄**이라
 * 붙는 자리가 실제로 생긴다.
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
const STYLE_NAME = 'regUnknown';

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
  if (firstLine.includes('}')) return firstLine;
  const multi = code.indexOf('\n  },', head);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('조건검색 「예약 등록 여부를 모른다」 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_REG_UNKNOWN_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('색·여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('marginTop: Spacing.md,');
    expect(block).toContain('color: Colors.textMuted,');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_REG_UNKNOWN_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_REG_UNKNOWN_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.15);
  });

  it('124% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_REG_UNKNOWN_LINE_HEIGHT;
    expect(lh / (FS * 1.23)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.24)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_REG_UNKNOWN_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_REG_UNKNOWN_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 줄은 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(336px · fs 10) ::
      · 못 읽은 회 115자 · 글자폭 783.0px — 100% 3줄 · 115% 3줄 · 130%/145% 4줄
      · 읽는 중  40자 · 글자폭 276.0px — 100% 1줄이지만 115%·130%·145% 는 2줄
    여기서는 그 글귀를 **함수를 실제로 불러** 받아 길이를 못 박는다 — 문장이
    짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  const 못읽은회 = regStateNote('failed', '') as string;
  const 읽는중 = regStateNote('loading', '') as string;

  it('그 자리에서 실제로 나는 글귀다 — 딴 문장을 재지 않았다', () => {
    expect(못읽은회).toBe(REG_UNKNOWN_DEFAULT_NOTE);
    expect(읽는중).toBe(REG_LOADING_NOTE);
  });

  it('잰 그 길이 그대로다 — 문장이 짧아지면 줄 수를 다시 재야 한다', () => {
    // 336px · fs 10 실측 :: 115자 → 글자폭 783.0px(100% 부터 3줄)
    expect(못읽은회.length).toBe(115);
    // 336px · fs 10 실측 :: 40자 → 글자폭 276.0px(115% 부터 2줄)
    expect(읽는중.length).toBe(40);
  });

  it('사유를 얻은 회는 줄바꿈으로 더 길어진다 — 줄이 줄어드는 갈래가 없다', () => {
    const 사유붙은회 = regStateNote('failed', `${REG_UNKNOWN_DEFAULT_NOTE}\n요청: 예약 매매 목록`) as string;
    expect(사유붙은회.split('\n').length).toBeGreaterThan(1);
    expect(사유붙은회.length).toBeGreaterThan(못읽은회.length);
  });

  it('다 읽은 회는 줄이 아예 안 선다 — 없는 회를 고친 척하지 않는다', () => {
    expect(regStateNote('known', '')).toBeNull();
    expect(regStateNote('known', REG_UNKNOWN_DEFAULT_NOTE)).toBeNull();
  });

  it('안쪽 폭 336px 의 근거가 소스에 있다 — `ScrollView` padding 은 `Spacing.lg` 하나뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
  });

  it('이 줄은 결과가 한 건이라도 있는 회에만 선다', () => {
    expect(src(SCREEN)).toContain('{regNote && result.items.length > 0 && (');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `regUnknownLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.regUnknown}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.regUnknown}');
    const wired = code.split('style={[styles.regUnknown, regUnknownLH]}').length - 1;
    expect(wired).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const regUnknownLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_REG_UNKNOWN_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight:');
  });

  it('앞 조각들의 배선을 안 건드렸다 — `scopeHelp`·`scanPriceNote`·`scanScopeNote` 가 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1).toBe(1);
  });
});
