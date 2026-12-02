import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { MARKET_ISSUE_LINE_HEIGHTS } from './marketIssueLineHeights';

/**
 * ★큰글씨 고객이 시세 탭에서 «오늘 이 종목에 무슨 일이 있었는가» 를 못 읽는다★
 *
 * `app/(tabs)/market.tsx` 의 `issueTitle`(뉴스·공시 제목 · 두 자리)과
 * `memoPlaceholder`(메모 안내 여섯 줄)다. 앞 조각(`lib/marketFailNoteLineHeights`)이
 * 「사유가 아니다」·「`numberOfLines={2}` 로 묶였다」며 빼 둔 자리인데, 그 근거를
 * 재 보니 **둘 다 이 자리를 뺄 까닭이 못 됐다**.
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 고치기 전이 실제로 좁았는가 — **실측 자연 줄상자**와 비(1.3) 두 잣대로 잰다.
 *   ⑵ 두 잣대가 어디서 갈리는가 — 밑수가 띠(1.3 ≤ x < 1.495) 안팎인 두 자리를
 *      한 파일에 담아 **같은 회차에서** 견준다.
 *   ⑶ `numberOfLines={2}` 상자가 글자를 담는가 — 「보인다」와 「읽힌다」는 다르다.
 *   ⑷ 그 글이 실제로 여러 줄이 되는가 — 한 줄뿐이면 고칠 결함이 0개다.
 *   ⑸ 화면이 그 값을 **실제로 그리는가** · StyleSheet 에 다시 안 적혔는가.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 못 찾으면 던진다(§178).
 */

/** 비(ratio) 잣대 — 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

/**
 * ★실측 잣대★ `_measure_mkissue.cjs` 가 Noto Sans KR 로 잰 **자연 줄상자**(px).
 * 두 자리(폭 304 · 294)가 값이 같았다 — 자연 줄상자는 폭과 무관하다.
 * (앞 회차들이 fs 12 에서 본 17·20·22·25 와 다른 것은 **글자 크기**가 13 이라서다.)
 */
const NATURAL_LINE_BOX: Record<string, number> = { '1': 19, '1.15': 21, '1.3': 25, '1.45': 27 };
const SCALES = [1.15, 1.3, 1.45] as const;

const FS = 13; // FontSize.base — 두 자리 다 같다
const SCREEN = 'app/(tabs)/market.tsx';
const SITES = [
  { key: 'issueTitle', style: 'issueTitle', drawn: 2 },
  { key: 'memoPlaceholder', style: 'memoPlaceholder', drawn: 1 },
] as const;

/** 메모 안내 — 저장소에 정본이 있는 문장이다(제목은 서버가 준다 · §178). */
const MEMO_NOTE_LINES = 6;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('기준값 — 한 곳에만 적혀 있다', () => {
  it('두 자리의 밑수가 그대로다', () => {
    expect(MARKET_ISSUE_LINE_HEIGHTS).toEqual({ issueTitle: 19, memoPlaceholder: 20 });
  });

  it('두 자리가 서로 다른 밑수를 쓴다 — 이웃이라고 한 값을 베끼지 않았다', () => {
    expect(MARKET_ISSUE_LINE_HEIGHTS.issueTitle).not.toBe(MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder);
  });
});

describe('실측 잣대 — 고치기 전에 자연 줄상자보다 좁았다(두 자리 다 115% 부터)', () => {
  it('배율 1 에서는 두 자리 다 자연 줄상자를 담았다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(MARKET_ISSUE_LINE_HEIGHTS[s.key], s.key).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['1']);
    }
  });

  it('115%·130%·145% 는 고치기 전 값이 자연 줄상자보다 좁다', () => {
    for (const s of SITES) {
      for (const scale of SCALES) {
        expect(MARKET_ISSUE_LINE_HEIGHTS[s.key], `${s.key}@${scale}`)
          .toBeLessThan(NATURAL_LINE_BOX[String(scale)]);
      }
    }
  });

  it('배율만큼 키우면 네 배율 다 자연 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of SCALES) {
        expect(scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS[s.key], scale), `${s.key}@${scale}`)
          .toBeGreaterThanOrEqual(NATURAL_LINE_BOX[String(scale)]);
      }
    }
  });

  it('130% 의 `issueTitle` 은 여유가 정확히 0 이다 — 「넉넉하다」로 적지 않는다(§178)', () => {
    expect(scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.issueTitle, 1.3)).toBe(NATURAL_LINE_BOX['1.3']);
  });

  it('배율 1 이하에서는 한 픽셀도 안 바뀐다 — 기본 고객 화면은 0픽셀이다', () => {
    for (const s of SITES) {
      for (const scale of [1, 0.85, undefined, null, NaN] as const) {
        expect(scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS[s.key], scale as number), `${s.key}@${String(scale)}`)
          .toBe(MARKET_ISSUE_LINE_HEIGHTS[s.key]);
      }
    }
  });
});

describe('두 잣대가 어디서 갈리는가 — 밑수가 띠(1.3 ≤ x < 1.495) 안팎이라 갈린다', () => {
  it('`issueTitle` 의 밑수는 띠 **안**이라 두 잣대가 둘 다 115% 를 짚는다', () => {
    const base = MARKET_ISSUE_LINE_HEIGHTS.issueTitle / FS;
    expect(base).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(base).toBeLessThan(1.495);
    expect(base / 1.15).toBeLessThan(KO_MIN_RATIO); // 비 잣대도 115%
  });

  it('`memoPlaceholder` 의 밑수는 띠 **위**라 비 잣대가 한 칸 늦는다(130%)', () => {
    const base = MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder / FS;
    expect(base).toBeGreaterThanOrEqual(1.495);
    expect(base / 1.15).toBeGreaterThanOrEqual(KO_MIN_RATIO); // 비 잣대는 115% 를 못 짚는다
    expect(base / 1.3).toBeLessThan(KO_MIN_RATIO);
    // ★그런데 실측 잣대는 115% 를 짚는다 — 적을 때는 이른 쪽을 적는다★
    expect(MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder).toBeLessThan(NATURAL_LINE_BOX['1.15']);
  });

  it('고친 뒤에는 두 자리 다 비 잣대도 네 배율 전부 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of SCALES) {
        const fixed = scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS[s.key], scale);
        expect(fixed / (FS * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });
});

describe('`numberOfLines={2}` 상자가 글자를 담는가 — 「보인다」와 「읽힌다」는 다르다', () => {
  it('고치기 전 두 줄 상자는 115%·130%·145% 에서 글자보다 작았다 — 위아래가 잘렸다', () => {
    for (const scale of SCALES) {
      const box = MARKET_ISSUE_LINE_HEIGHTS.issueTitle * 2;
      expect(box, `@${scale}`).toBeLessThan(NATURAL_LINE_BOX[String(scale)] * 2);
    }
  });

  it('고친 뒤 두 줄 상자가 네 배율 다 글자를 담는다', () => {
    for (const scale of SCALES) {
      const box = scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.issueTitle, scale) * 2;
      expect(box, `@${scale}`).toBeGreaterThanOrEqual(NATURAL_LINE_BOX[String(scale)] * 2);
    }
  });
});

describe('그 글이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 결함이 0개다', () => {
  it('메모 안내는 저장소 정본이 여섯 줄이라 어느 배율에서든 여러 줄이다', () => {
    const text = src(SCREEN);
    const i = text.indexOf('MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder, fontScale');
    expect(i).toBeGreaterThan(-1);
    const block = text.slice(i, text.indexOf('</Text>', i));
    // `{'\n\n'}` 과 `{'\n'}` 으로 줄을 나눈 안내다 — 줄바꿈이 다섯이면 여섯 줄이다.
    const doubles = block.match(/\{'\\n\\n'\}/g)?.length ?? 0;
    const singles = block.match(/\{'\\n'\}/g)?.length ?? 0;
    expect(doubles * 2 + singles + 1).toBeGreaterThanOrEqual(MEMO_NOTE_LINES);
  });

  it('제목의 줄 수는 못 박지 않는다 — 서버가 준 글이라 저장소에 정본이 0건이다(§178)', () => {
    // 대신 실측한 «한 줄에 담기는 글자 수»(304px)를 적어 둔다 ::
    //   100% 25자 · 115% 20자 · 130% 18.18자 · 145% 16.67자.
    // 제목이 그보다 짧은 회는 한 줄이라 이 고침으로 바뀌는 것이 0픽셀이다.
    const text = src(SCREEN);
    expect(text).toContain('{n.title}');
    expect(text).toContain('{d.title}');
  });
});

describe('화면이 그 값을 실제로 그린다 — 배선이 빠지면 고객 화면은 0픽셀이다', () => {
  const text = src(SCREEN);

  it('그리는 자리의 **개수**가 맞다 — 셈만 하고 안 먹인 회를 잡는다', () => {
    // ★주석은 안 센다★ StyleSheet 에 「줄 높이는 여기 안 적는다」고 적은 머리주석이
    //   같은 글귀를 담고 있다. 주석만 보고 「배선이 있다」고 세면 되돌림을 못 잡는다.
    const code = text.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    for (const s of SITES) {
      const re = new RegExp(`scaledLineHeight\\(MARKET_ISSUE_LINE_HEIGHTS\\.${s.key}, fontScale\\)`, 'g');
      expect(code.match(re)?.length ?? 0, s.key).toBe(s.drawn);
    }
  });

  it('뉴스 제목과 공시 제목이 **둘 다** 받는다 — 한쪽만 고치면 같은 표가 두 말을 한다', () => {
    for (const marker of ['{n.title}', '{d.title}']) {
      const i = text.indexOf(marker);
      expect(i, marker).toBeGreaterThan(-1);
      const line = text.slice(text.lastIndexOf('\n', i) + 1, i);
      expect(line, marker).toContain('MARKET_ISSUE_LINE_HEIGHTS.issueTitle');
    }
  });

  it('배율을 `useWindowDimensions` 에서 읽는다 — `IssueSubtab` 도 제 몫을 읽는다', () => {
    const subtab = text.slice(
      text.indexOf('function IssueSubtab'),
      text.indexOf('export default function MarketScreen'),
    );
    expect(subtab).toContain('const { fontScale } = useWindowDimensions();');
    expect(subtab).toContain('MARKET_ISSUE_LINE_HEIGHTS.issueTitle');
  });

  it('StyleSheet 에 그 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    for (const s of SITES) {
      const i = text.indexOf(`  ${s.style}: {`);
      expect(i, s.style).toBeGreaterThan(-1);
      const block = text.slice(i, text.indexOf('},', i));
      expect(block, s.style).not.toContain('lineHeight');
    }
  });

  it('이 화면에 맨 `lineHeight` 가 0건 남았다', () => {
    const literals = text.match(/lineHeight: *[0-9]/g) ?? [];
    expect(literals).toEqual([]);
  });

  it('글자 크기·색·자리는 안 바꿨다 — 고친 것은 줄 높이뿐이다', () => {
    for (const s of SITES) {
      const i = text.indexOf(`  ${s.style}: {`);
      const block = text.slice(i, text.indexOf('},', i));
      expect(block, s.style).toContain('fontSize: FontSize.base');
    }
  });
});
