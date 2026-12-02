import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_SCOPE_HELP_LINE_HEIGHT } from './conditionScopeHelpLineHeight';

/**
 * ★큰글씨 고객의 조건검색 「어디서 찾을까요」 안내 줄이 붙는다★
 *
 * 조건검색 화면을 연 고객이 **조건 없이 언제나** 보는 줄이다 — 지금 고른 칩이
 * 무엇을 훑는지 말하는 자리라, 이 줄을 못 읽으면 「거래대금 상위 200 안에서만
 * 찾는다」는 사실 자체가 안 보인다(그래서 0건을 「그런 종목이 없다」로 읽는다).
 * 그런데 이 줄은 fs 10 / lh 15 라 145% 에서 줄상자를 잃고, 같은 배율에서
 * **두 줄 이상**이 된다 — 붙는 자리가 실제로 생긴다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고(336px · fs 10),
 *      여기서는 화면이 내는 글귀를 글자 수로 못 박는다.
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
const STYLE_NAME = 'scopeHelp';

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
 * ★이름이 겹치는 이웃이 있다★ 같은 파일에 `scopeHelpX` 꼴이 생길 수 있어 여는 글자에
 * `: {` 까지 붙여 가른다. 바로 아래 줄의 `scopeWarn` 도 끌고 오지 않는다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const multi = code.indexOf('\n  },', head);
  // 한 줄짜리 선언(`  name: { … },`)이면 닫는 `\n  },` 보다 줄 끝이 먼저 온다.
  const eol = code.indexOf('\n', head + 1);
  if (eol >= 0 && (multi < 0 || eol < multi)) return code.slice(head, eol);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('조건검색 대상 안내 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_SCOPE_HELP_LINE_HEIGHT).toBe(15);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    const theme = src('constants/colors.ts');
    expect(theme).toContain('xxs: 10,');
  });

  it('한 줄짜리 선언을 그 줄만 잘라 온다 — 바로 아래 `scopeWarn` 을 끌고 오지 않는다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('marginTop: 2');
    expect(block).not.toContain('scopeWarn');
    expect(block).not.toContain('Colors.warning');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_SCOPE_HELP_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_SCOPE_HELP_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.05);
  });

  it('116% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_SCOPE_HELP_LINE_HEIGHT;
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_SCOPE_HELP_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_SCOPE_HELP_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 줄은 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(336px · fs 10) — 여기서는 그 글귀가 **화면 소스에 그대로 있는지**와
    글자 수를 못 박는다. 문장이 짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  const 유니버스기본 =
    '국내주식·코인 거래대금 상위 200종목 안에서만 찾습니다. 관심종목·보유종목으로 대상을 좁힐 수도 있습니다.';
  const 유니버스빈회 =
    '국내주식·코인 거래대금 상위 200종목 안에서만 찾습니다. 시세 화면에서 별표를 담거나 모의투자·실계좌에서 매수하면 그 종목만 훑을 수 있습니다.';
  const 관심종목 = '별표로 담아 둔 종목만 훑습니다. 거래대금 상위 200 밖의 종목도 여기서는 걸립니다.';
  const 보유0 = "모의투자·실계좌 어느 쪽에도 보유종목이 없어 '내 보유종목'은 아직 쓸 수 없습니다.";

  it('화면이 내는 네 글귀가 소스에 그대로 있다 — 딴 문장을 재지 않았다', () => {
    const code = src(SCREEN);
    for (const s of [유니버스기본, 유니버스빈회, 관심종목, 보유0]) {
      expect(code).toContain(s);
    }
  });

  it('잰 그 길이 그대로다 — 문장이 짧아지면 줄 수를 다시 재야 한다', () => {
    // 336px · fs 10 실측 :: 60자 100% 2줄 · 81자 145% 3줄 · 48자 115% 2줄 · 47자 115% 2줄
    expect(유니버스기본.length).toBe(60);
    expect(유니버스빈회.length).toBe(81);
    expect(관심종목.length).toBe(48);
    expect(보유0.length).toBe(47);
  });

  it('안쪽 폭 336px 의 근거가 소스에 있다 — `ScrollView` padding 은 `Spacing.lg` 하나뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('두 자리 모두 `scopeHelpLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.scopeHelp}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.scopeHelp}');
    const wired = code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1;
    expect(wired).toBe(2);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    expect(src(SCREEN)).toContain(
      'const scopeHelpLH = { lineHeight: scaledLineHeight(CONDITION_SCOPE_HELP_LINE_HEIGHT, fontScale) };',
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
});
