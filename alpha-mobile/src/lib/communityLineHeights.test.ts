import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { COMMUNITY_LINE_HEIGHTS } from './communityLineHeights';

/**
 * ★큰글씨 고객이 커뮤니티 목록에서 «무슨 글인지»를 잘린 줄로 읽는다★
 *
 * `app/community.tsx` 의 `postTitle` 은 카드에서 **글을 고르는 유일한 줄**이다.
 * 아래 `postBody` 는 본문 맛보기, 위 `postTop` 은 닉네임·종목·시각이다. 제목이
 * 잘리면 고객은 어느 글을 열지 못 고르고 카드를 하나씩 열어 보게 된다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 제목이 **실제로 두 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      화면이 `numberOfLines={2}` 로 두 줄을 스스로 말하고, 제품이 올리는 seed
 *      제목 다섯 중 넷이 145% 에서 두 줄이다(글꼴 실측).
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 한 화면 한 자리다 — 키 · 그 줄의 `fontSize`(`FontSize.lg`) · StyleSheet 이름. */
const SCREEN = 'app/community.tsx';
const SITE = { key: 'postTitle', fontSize: 16, style: 'postTitle' } as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('커뮤니티 제목 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(COMMUNITY_LINE_HEIGHTS).toEqual({
      postTitle: 22, aiText: 22, postBody: 21, emptyText: 22, errDesc: 18, moreNote: 18,
    });
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(COMMUNITY_LINE_HEIGHTS.postTitle / SITE.fontSize).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    expect(COMMUNITY_LINE_HEIGHTS.postTitle / (SITE.fontSize * SCALE_145)).toBeLessThan(1);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(COMMUNITY_LINE_HEIGHTS.postTitle, SCALE_145);
    expect(fixed / (SITE.fontSize * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('115%·130% 에서도 줄상자를 되찾는다 — 145% 만 고친 것이 아니다', () => {
    for (const scale of [1.15, 1.3]) {
      const fixed = scaledLineHeight(COMMUNITY_LINE_HEIGHTS.postTitle, scale);
      expect(fixed / (SITE.fontSize * scale), String(scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = COMMUNITY_LINE_HEIGHTS.postTitle;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });
});

describe('그 제목이 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  it('화면이 스스로 두 줄이라고 말한다 — 제목 줄에 `numberOfLines={2}` 가 있다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('styles.postTitle');
    if (at < 0) throw new Error(`${SCREEN} 에서 제목 줄을 못 찾았다`);
    const close = code.indexOf('{item.title}', at);
    if (close < 0) throw new Error(`${SCREEN} 의 제목 줄이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).toContain('numberOfLines={2}');
  });

  it('제품이 올리는 seed 제목이 312px 에서 두 줄이 되는 길이다', () => {
    // 폭 312px = 360dp 화면 − 목록 패딩 `Spacing.md` 8×2 − 카드 패딩 16×2.
    // 줄 수는 `.ai-team/measure-wrap-lines.py` 로 글꼴 실측해 셌다(아래 수는 그 결과다).
    // 여기서는 그 제목들이 **여전히 그만큼 길다**는 것만 못 박는다 — 문구를 짧게 고친
    // 날 줄 수를 다시 재게 하려는 잣대다.
    const seeds = src('../alpha-backend/app/services/community_ai.py');
    for (const t of [
      '코인/주식/미국주식, 어떤 자산을 주로 다루세요?', // 네 배율 다 2줄
      '분할매수(물타기), 몇 차수까지 나눠 사세요?', // 115%부터 2줄
      '절반매도 vs 트레일링, 이익 지키는 법?', // 130%부터 2줄
    ]) {
      expect(seeds, t).toContain(t);
      expect(t.length, t).toBeGreaterThanOrEqual(20);
    }
  });

  it('고객이 쓰는 제목은 더 길 수 있다 — 쓰기 화면이 200자까지 받는다', () => {
    expect(src('app/community-write.tsx')).toContain('maxLength={200}');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('communityLineHeights');
  });

  it('제목 줄이 배선되어 있다', () => {
    const code = src(SCREEN);
    const needle = `lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.${SITE.key}, fontScale)`;
    expect(code.split(needle).length - 1).toBe(1);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    const at = code.indexOf(`${SITE.style}: { fontSize:`);
    if (at < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });

  it('그 줄의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    // `FontSize.lg` 가 16 이라는 것까지 못 박는다 — 상수가 바뀌면 비가 달라진다.
    expect(src(SCREEN)).toContain(`${SITE.style}: { fontSize: FontSize.lg,`);
    expect(src('constants/colors.ts')).toMatch(/\blg:\s+16,/);
  });

  it('본문 줄(`postBody`)도 이제 이 벌에 들어왔다 — 「안 건드렸다」가 아니다', () => {
    // 이 시험은 앞 조각이 **일부러 깨지게** 적어 둔 자리다: 그때는 `postTitle` 만
    // 고쳤고 `postBody` 는 145% 환산비 1.03 이라 «잘리는 쪽» 이 아니었다. 이번 조각이
    // 잣대를 «잘리는가» 에서 «한글 줄상자(1.3) 아래로 붙는가» 로 넓혀 다섯을 더 넣었다.
    expect(src(SCREEN)).toContain('postBody: { fontSize: FontSize.md, color: Colors.textSecondary }');
    expect(21 / (14 * SCALE_145)).toBeGreaterThan(1);           // 잘리지는 않았다
    expect(21 / (14 * 1.3)).toBeLessThan(KO_MIN_RATIO);         // 그래도 130% 에 붙었다
  });
});

/**
 * ★같은 화면의 다섯을 더 닫는다 — 잣대를 «잘리는가» 에서 «붙는가» 로 넓혔다★
 *
 * `postTitle` 은 145% 에서 줄 높이가 글자보다 **작아지는**(잘리는) 자리였다.
 * 아래 다섯은 잘리지는 않지만 130% 부터 한글 줄상자 1.3 아래로 **붙는다** —
 * 붙은 줄은 고객이 «한 덩어리» 로 읽는다. 이 화면에서 그 다섯은 ::
 *   · `aiText`    AI 시황 본문        · `postBody`  고객이 쓴 글의 두 줄 맛보기
 *   · `emptyText` 글이 0건일 때의 안내 · `errDesc`   조회 실패 사유(§178)
 *   · `moreNote`  [더 보기] 실패 사유
 */
const MORE_SITES = [
  { key: 'aiText', fontSize: 14, style: 'aiText', base: 22 },
  { key: 'postBody', fontSize: 14, style: 'postBody', base: 21 },
  { key: 'emptyText', fontSize: 14, style: 'emptyText', base: 22 },
  { key: 'errDesc', fontSize: 11, style: 'errDesc', base: 18 },
  { key: 'moreNote', fontSize: 11, style: 'moreNote', base: 18 },
] as const;

describe('같은 화면의 다섯 — 130% 부터 줄상자 아래로 붙었다', () => {
  it.each(MORE_SITES)('$key — 기준값이 이 벌에 한 번만 적혀 있다', (site) => {
    expect(COMMUNITY_LINE_HEIGHTS[site.key]).toBe(site.base);
  });

  it.each(MORE_SITES)('$key — 배율 1 에서는 넉넉했다(기본 고객은 결함이 0개였다)', (site) => {
    expect(site.base / site.fontSize).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it.each(MORE_SITES)('$key — 130% 에서 두 셈법 **둘 다** 1.3 아래로 떨어졌다', (site) => {
    // ★어느 셈이 기기 실측인지는 아직 모른다(§178) — 그래서 둘 다 못 박는다.★
    // ⓐ 반올림하는 셈(`measure-wrap-lines.py`) ⓑ 안 하는 셈(`measure-lineheight-ratio.py`)
    expect(site.base / Math.round(site.fontSize * 1.3), 'round').toBeLessThan(KO_MIN_RATIO);
    expect(site.base / (site.fontSize * 1.3), 'raw').toBeLessThan(KO_MIN_RATIO);
  });

  it.each(MORE_SITES)('$key — 115% 는 두 셈 다 아직 1.3 위다(없는 문제를 만들지 않았다)', (site) => {
    expect(site.base / Math.round(site.fontSize * 1.15), 'round').toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(site.base / (site.fontSize * 1.15), 'raw').toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it.each(MORE_SITES)('$key — 배율만큼 키우면 115/130/145% 셋 다 줄상자를 되찾는다', (site) => {
    for (const scale of [1.15, 1.3, SCALE_145]) {
      const fixed = scaledLineHeight(site.base, scale);
      expect(fixed / Math.round(site.fontSize * scale), `round ${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(fixed / (site.fontSize * scale), `raw ${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it.each(MORE_SITES)('$key — 145% 반올림 편차가 2% 안이다(밑수를 못 지키면 적어야 한다)', (site) => {
    const fixed = scaledLineHeight(site.base, SCALE_145);
    const got = fixed / Math.round(site.fontSize * SCALE_145);
    expect(Math.abs(got - site.base / site.fontSize) / (site.base / site.fontSize)).toBeLessThan(0.02);
  });

  it.each(MORE_SITES)('$key — 배율 1 고객 화면은 0픽셀 변경이다', (site) => {
    expect(scaledLineHeight(site.base, 1)).toBe(site.base);
  });

  it.each(MORE_SITES)('$key — 그리는 자리가 배선되어 있다(배선이 빠지면 0픽셀도 안 바뀐다)', (site) => {
    const code = src(SCREEN);
    const needle = `lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.${site.key}, fontScale)`;
    expect(code.split(needle).length - 1).toBe(1);
  });

  it.each(MORE_SITES)('$key — StyleSheet 에 줄 높이를 숫자로 다시 적어 두지 않았다', (site) => {
    const code = src(SCREEN);
    const at = code.indexOf(`  ${site.style}: {`);
    if (at < 0) throw new Error(`${SCREEN} 의 ${site.style} 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 ${site.style} 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });

  it('그 줄들의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    const consts = src('constants/colors.ts');
    expect(consts).toMatch(/\bmd:\s+14,/);   // aiText · postBody · emptyText
    expect(consts).toMatch(/\bxs:\s+11,/);   // errDesc · moreNote
  });

  it('이 화면에 literal 줄 높이가 0건이다 — 값이 두 곳으로 갈릴 자리가 없다', () => {
    // ★내 주석까지 세어 거짓말하지 않는다(§178)★ 주석 줄을 먼저 걷어내고 센다.
    const body = src(SCREEN)
      .split('\n')
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join('\n');
    expect(body.match(/lineHeight:\s*\d/g) ?? []).toEqual([]);
  });

  it('다섯 다 «한 줄로 끝나는 배율» 이 0개다 — 화면이 스스로 그렇게 말한다', () => {
    const code = src(SCREEN);
    // `postBody` — 두 줄까지 펼친다고 화면이 못 박았다.
    expect(code).toContain('numberOfLines={2}');
    // `emptyText` — 글귀에 줄바꿈이 박혀 있어 어느 배율에서도 2줄이다.
    expect(code).toContain("첫 글을 남겨보세요.{'\\n'}AI 애널리스트가 댓글로 함께해요.");
    // `moreNote` — `quoteFailNote` 가 「사유 + 줄바꿈 + 요청: …」로 짓는다.
    expect(src('src/lib/quoteFailNote.ts')).toContain('`${head}\\n${tail}`');
  });
});
