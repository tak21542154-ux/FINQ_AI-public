import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { MARKET_FAIL_NOTE_LINE_HEIGHTS } from './marketFailNoteLineHeights';
import { issueSectionNote, NEWS_ROUTE, DISCLOSURE_ROUTE } from './issueFailNote';
import { starFailNote, STAR_READ_FAIL_NOTE, STAR_SAVE_FAIL_NOTE } from './watchlistStarNote';

/**
 * ★큰글씨 고객이 시세 화면에서 «왜 막혔는지» 를 붙은 덩어리로 읽는다★
 *
 * `app/(tabs)/market.tsx` 의 `issueFailNote`·`starFailNote` 는 사유를 적는 **유일한
 * 자리**다. 둘 다 fs 12 / lh 18 (비 1.5000) 하나에 걸려 130% 에서 한꺼번에 한글
 * 줄상자(1.3) 아래로 떨어진다.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 *   ⑷ 값이 StyleSheet 에 **다시 적혀 있지 않은가** — 두 곳에 적으면 갈린다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;

/** 두 자리 — 키 · 그 줄의 `fontSize`(`FontSize.sm`) · StyleSheet 이름. */
const SCREEN = 'app/(tabs)/market.tsx';
const SITES = [
  { key: 'issueFailNote', fontSize: 12, style: 'issueFailNote' },
  { key: 'starFailNote', fontSize: 12, style: 'starFailNote' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('시세 화면 사유 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(MARKET_FAIL_NOTE_LINE_HEIGHTS).toEqual({ issueFailNote: 18, starFailNote: 18 });
  });

  it('배율 1(기본)에서는 두 자리 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key] / s.fontSize, s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('130% 에서 두 자리가 한꺼번에 줄상자 아래로 떨어졌다 — 밑수가 하나다', () => {
    for (const s of SITES) {
      expect(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key] / (s.fontSize * 1.3), s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('115% 는 간신히 넘었다 — 130% 가 갈림길이라는 사실을 못 박는다', () => {
    for (const s of SITES) {
      expect(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key] / (s.fontSize * 1.15), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 115%·130%·145% 전부 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of SCALES) {
        const fixed = scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key], scale);
        expect(fixed / (s.fontSize * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });

  it('배율 1 이하에서는 한 픽셀도 안 바뀐다 — 기본 고객 화면은 0픽셀이다', () => {
    for (const s of SITES) {
      for (const scale of [1, 0.85, undefined, null, NaN] as const) {
        expect(scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key], scale as number), `${s.key}@${String(scale)}`)
          .toBe(MARKET_FAIL_NOTE_LINE_HEIGHTS[s.key]);
      }
    }
  });
});

describe('그 사유가 실제로 여러 줄이다 — 한 줄뿐이면 고칠 결함이 0개다', () => {
  it('`issueFailNote` 는 어느 회든 `요청:` 줄이 붙어 최소 두 줄이다', () => {
    for (const route of [NEWS_ROUTE, DISCLOSURE_ROUTE]) {
      const note = issueSectionNote(route, new Error('서버가 응답하지 않습니다.'));
      expect(note.split('\n').length, route.label).toBeGreaterThanOrEqual(2);
      expect(note).toContain(route.path);
    }
  });

  it('`starFailNote` 의 두 전문은 한 줄에 담기지 않는 길이다(336px · fs 12)', () => {
    // 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다(읽기 105자 → 100% 3줄 ·
    // 130% 4줄 / 저장 63자 → 100% 2줄 · 130% 3줄). 여기서는 그 전제인 «길이» 를 센다.
    expect(STAR_READ_FAIL_NOTE.length).toBeGreaterThan(80);
    expect(STAR_SAVE_FAIL_NOTE.length).toBeGreaterThan(40);
  });

  it('사유 원문이 붙는 회는 줄이 세 줄로 늘어난다 — 고침이 더 필요해지는 쪽이다', () => {
    const note = starFailNote('load', new Error('QuotaExceededError'));
    expect(note).not.toBeNull();
    expect(note!.split('\n').length).toBe(3);
  });

  it('성공한 회에는 이 줄 자체를 그리지 않는다 — 없던 문제를 만들지 않는다', () => {
    expect(starFailNote(null, null)).toBeNull();
  });
});

describe('화면이 그 값을 실제로 쓴다 — 배선이 빠지면 고객 화면은 0픽셀이다', () => {
  const text = src(SCREEN);

  it('두 자리 다 `scaledLineHeight(...)` 로 줄 높이를 받는다', () => {
    for (const s of SITES) {
      expect(text, s.key).toContain(
        `scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('배율을 `useWindowDimensions` 에서 읽는다 — `IssueSubtab` 도 제 몫을 읽는다', () => {
    expect(text).toContain('useWindowDimensions');
    // `IssueSubtab` 은 `MarketScreen` 과 다른 컴포넌트라 배율을 따로 읽어야 한다.
    const subtab = text.slice(text.indexOf('function IssueSubtab'), text.indexOf('export default function MarketScreen'));
    expect(subtab).toContain('const { fontScale } = useWindowDimensions();');
    expect(subtab).toContain('MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote');
  });

  it('StyleSheet 에 그 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    for (const s of SITES) {
      const i = text.indexOf(`  ${s.style}: {`);
      expect(i, s.style).toBeGreaterThan(-1);
      const block = text.slice(i, text.indexOf('},', i));
      expect(block, s.style).not.toContain('lineHeight');
    }
  });

  it('두 자리 다 `numberOfLines` 로 묶이지 않았다 — 사유는 잘리면 「왜」 가 사라진다', () => {
    for (const s of SITES) {
      const re = new RegExp(`styles\.${s.style}[^>]*numberOfLines`);
      expect(re.test(text), s.style).toBe(false);
    }
  });
});
