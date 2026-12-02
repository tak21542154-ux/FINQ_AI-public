import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { COMMUNITY_DETAIL_LINE_HEIGHTS } from './communityDetailLineHeights';

/**
 * ★큰글씨 고객이 커뮤니티 상세에서 «글과 댓글 그 자체» 를 붙은 덩어리로 읽는다★
 *
 * `app/community-detail.tsx` 는 목록과 달리 `numberOfLines` 를 안 건다 — 고객이 쓴
 * 글도, 댓글도 **전부 펼쳐진다**. 그래서 줄이 붙으면 붙은 줄이 그만큼 길게 이어진다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 자리가 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/community-detail.tsx';

/**
 * 자리 넷 · 그 줄의 `fontSize` · StyleSheet 이름 · 적어 둔 줄 높이 ·
 * 그리는 자리의 수 · **어느 배율부터 1.3 아래로 떨어지는가**.
 * ★`body` 만 한 칸 늦다 — 「넷 다 130%」로 뭉개면 거짓이다(§178).★
 */
const SITES = [
  { key: 'body', fontSize: 14, style: 'body', sites: 1, base: 24, breaksAt: 1.45 },
  { key: 'commentText', fontSize: 14, style: 'commentText', sites: 1, base: 21, breaksAt: 1.3 },
  { key: 'noComment', fontSize: 12, style: 'noComment', sites: 1, base: 20, breaksAt: 1.3 },
  { key: 'errDesc', fontSize: 11, style: 'errDesc', sites: 8, base: 18, breaksAt: 1.3 },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('커뮤니티 상세의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(COMMUNITY_DETAIL_LINE_HEIGHTS).toEqual({
      body: 24, commentText: 21, noComment: 20, errDesc: 18,
    });
  });

  it.each(SITES)('$key — 기준값이 이 벌에 그대로 있다', (site) => {
    expect(COMMUNITY_DETAIL_LINE_HEIGHTS[site.key]).toBe(site.base);
  });

  it.each(SITES)('$key — 배율 1 에서는 넉넉했다(기본 고객은 결함이 0개였다)', (site) => {
    expect(site.base / site.fontSize).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it.each(SITES)('$key — 제 배율에서 두 셈법 **둘 다** 1.3 아래로 떨어졌다', (site) => {
    // ★어느 셈이 기기 실측인지는 아직 모른다(§178) — 그래서 둘 다 못 박는다.★
    // ⓐ 반올림하는 셈(`measure-wrap-lines.py`) ⓑ 안 하는 셈(`measure-lineheight-ratio.py`)
    const s = site.breaksAt;
    expect(site.base / Math.round(site.fontSize * s), 'round').toBeLessThan(KO_MIN_RATIO);
    expect(site.base / (site.fontSize * s), 'raw').toBeLessThan(KO_MIN_RATIO);
  });

  it.each(SITES)('$key — 그 한 칸 아래 배율은 두 셈 다 아직 1.3 위다(없는 문제를 만들지 않았다)', (site) => {
    const below = site.breaksAt === 1.45 ? 1.3 : 1.15;
    expect(site.base / Math.round(site.fontSize * below), 'round').toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(site.base / (site.fontSize * below), 'raw').toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('`body` 는 130% 에 아직 안 붙는다 — 넷을 한 배율로 뭉개지 않았다', () => {
    expect(24 / Math.round(14 * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);   // 1.333
    expect(24 / (14 * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);             // 1.319
    expect(24 / Math.round(14 * 1.45)).toBeLessThan(KO_MIN_RATIO);            // 1.200
  });

  it.each(SITES)('$key — 배율만큼 키우면 115/130/145% 셋 다 줄상자를 되찾는다', (site) => {
    for (const scale of [1.15, 1.3, SCALE_145]) {
      const fixed = scaledLineHeight(site.base, scale);
      expect(fixed / Math.round(site.fontSize * scale), `round ${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(fixed / (site.fontSize * scale), `raw ${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it.each(SITES)('$key — 배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', (site) => {
    expect(scaledLineHeight(site.base, 1)).toBe(site.base);
  });
});

/**
 * ★145% 반올림 편차 — 앞 회차들이 쓰던 «2% 안» 이 여기서는 둘이 넘는다★
 * 뭉개지 않고, 넘는 쪽이 **줄이 더 벌어지는 방향**이라는 것까지 못 박는다.
 * 좁아지는 쪽으로 넘는 자리가 생기면 이 시험이 빨개진다.
 */
describe('145% 반올림 편차 — 좁아지는 쪽으로 넘는 자리가 0개다', () => {
  it.each(SITES)('$key — 좁아지는 쪽 편차는 1% 안이고, 넉넉해지는 쪽은 3% 안이다', (site) => {
    const fixed = scaledLineHeight(site.base, SCALE_145);
    const drawn = fixed / Math.round(site.fontSize * SCALE_145);
    const baseRatio = site.base / site.fontSize;
    const dev = (drawn - baseRatio) / baseRatio;
    expect(dev, '좁아지는 쪽').toBeGreaterThan(-0.01);
    expect(dev, '넉넉해지는 쪽').toBeLessThan(0.03);
    expect(drawn, '어느 쪽이든 줄상자 위다').toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('실제로 잰 네 수가 그대로다 — 값을 바꾸면 여기가 먼저 빨개진다', () => {
    expect(scaledLineHeight(21, SCALE_145) / Math.round(14 * SCALE_145)).toBeCloseTo(1.5, 5);     // ±0%
    expect(scaledLineHeight(18, SCALE_145) / Math.round(11 * SCALE_145)).toBeCloseTo(1.625, 5);   // −0.70%
    expect(scaledLineHeight(24, SCALE_145) / Math.round(14 * SCALE_145)).toBeCloseTo(1.75, 5);    // +2.08%
    expect(scaledLineHeight(20, SCALE_145) / Math.round(12 * SCALE_145)).toBeCloseTo(29 / 17, 5); // +2.35%
  });
});

describe('넷 다 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  it('이 화면은 글도 댓글도 잘라 두지 않는다 — `numberOfLines` 가 0건이다', () => {
    // 목록(`community.tsx`)은 `numberOfLines={2}` 로 맛보기만 냈다. 상세는 전부 펼친다 —
    // 그래서 붙은 줄이 그만큼 길게 이어진다.
    expect(src(SCREEN)).not.toContain('numberOfLines');
  });

  it('`body` — 제품이 올리는 seed 글 본문이 344px 에서 여러 줄이 되는 길이다', () => {
    // 폭 344px = 360dp − ScrollView `padding: Spacing.md` 8×2.
    // 줄 수는 `.ai-team/measure-wrap-lines.py`(Noto Sans KR)로 글꼴 실측했다 ::
    //   앞 문단 52자 100% 2줄 · 145% 3줄 / 뒤 문단 87자 100% 3줄 · 145% 4줄.
    // 여기서는 그 글이 **여전히 그만큼 길다**는 것만 못 박는다 — 문구를 짧게 고친 날
    // 줄 수를 다시 재게 하려는 잣대다.
    const ai = src('../alpha-backend/app/services/community_ai.py');
    expect(ai).toContain('보유선을 진입가 대비 몇 %로 두는지');
    expect(ai).toContain('정답은 없지만 자신만의 규칙을 정해두면 흔들림이 줄어든다고 해요.');
  });

  it('`commentText` — 제품이 쓰는 AI 댓글이 320px 에서 여러 줄이 되는 길이다', () => {
    // AI 댓글은 `aiComment` 의 `paddingHorizontal: 12` 로 344 − 24 = 320px 다.
    // 실측 :: 64자 네 배율 다 3줄 · 50자 100% 2줄 → 130% 3줄.
    const ai = src('../alpha-backend/app/services/community_ai.py');
    for (const t of [
      '쉽지 않은 구간이네요.',
      '의견 감사합니다! 다른 분들 생각도 궁금하네요.',
    ]) expect(ai, t).toContain(t);
    const code = src(SCREEN);
    expect(code).toContain('aiComment: { backgroundColor: Colors.info');
    expect(code).toContain('paddingHorizontal: 12');
  });

  it('`noComment` — 박힌 정본이 344px 에서 115% 부터 2줄이다', () => {
    // 실측 :: 44자 100% 1줄(336px) → 115% 2줄. 즉 «어느 배율에서도 한 줄» 이 아니다.
    expect(src(SCREEN)).toContain('첫 댓글을 남겨보세요. 질문엔 🤖 AI가 답해요 (문장 끝에 ? 또는 @AI).');
  });

  it('`errDesc` — 사유의 정본이 326px 에서 여러 줄이 된다', () => {
    // 폭 326px = 360 − 8×2 − 상자 패딩 `Spacing.md` 8×2 − 테두리 1×2.
    // 실측 :: 연결 실패 사유+권유 63자 100% 2줄 → 130% 3줄 ·
    //        「갱신 중」 띠 정본 34자 100% 1줄 → 115% 2줄.
    expect(src('src/lib/apiErrorText.ts'))
      .toContain('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다.');
    expect(src('src/lib/communityDetailLoadState.ts'))
      .toContain('다시 불러오는 중입니다 — 아래는 마지막으로 받은 내용입니다.');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('communityDetailLineHeights');
  });

  it.each(SITES)('$key — 그리는 자리 $sites 곳이 전부 배선되어 있다', (site) => {
    const code = src(SCREEN);
    const needle = `lineHeight: scaledLineHeight(COMMUNITY_DETAIL_LINE_HEIGHTS.${site.key}, fontScale)`;
    expect(code.split(needle).length - 1).toBe(site.sites);
  });

  it('사유를 그리는 자리를 한 곳도 안 빠뜨렸다 — `styles.errDesc` 를 맨몸으로 쓰는 곳이 0건이다', () => {
    // ★여덟 자리다★ 못 불러온 글 · 갱신 중 띠 · 갱신 실패 · 좋아요 · 신고 · 차단 ·
    // 차단 해제 · 삭제. 하나만 빠져도 그 사유만 붙어 보인다.
    const code = src(SCREEN);
    expect(code.split('style={styles.errDesc}').length - 1).toBe(0);
  });

  it.each(SITES)('$key — StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', (site) => {
    const code = src(SCREEN);
    const at = code.indexOf(`  ${site.style}: {`);
    if (at < 0) throw new Error(`${SCREEN} 의 ${site.style} 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 ${site.style} 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });

  it('그 줄들의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('body: { fontSize: FontSize.md,');
    expect(code).toContain('commentText: { fontSize: FontSize.md,');
    expect(code).toContain('noComment: { fontSize: FontSize.sm,');
    expect(code).toContain('errDesc: { color: Colors.textSecondary, fontSize: FontSize.xs,');
    const consts = src('constants/colors.ts');
    expect(consts).toMatch(/\bmd:\s+14,/);   // body · commentText
    expect(consts).toMatch(/\bsm:\s+12,/);   // noComment
    expect(consts).toMatch(/\bxs:\s+11,/);   // errDesc
  });

  it('이 화면에 literal 줄 높이가 0건이다 — 값이 두 곳으로 갈릴 자리가 없다', () => {
    // ★내 주석까지 세어 거짓말하지 않는다(§178)★ 주석 줄을 먼저 걷어내고 센다.
    const body = src(SCREEN)
      .split('\n')
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join('\n');
    expect(body.match(/lineHeight:\s*\d/g) ?? []).toEqual([]);
  });
});
