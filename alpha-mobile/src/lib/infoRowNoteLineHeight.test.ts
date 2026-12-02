import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INFO_ROW_NOTE_LINE_HEIGHTS } from './infoRowNoteLineHeight';

/**
 * ★큰글씨 고객의 「정보」 탭 종목 줄에서 사유·단위 문장이 잘린다★
 *
 * 이 줄(`rowNote`)은 관심종목·등락상위 목록에서 **숫자가 왜 없는지**(`note`)와
 * **그 숫자가 무엇인지**(`sourceNote`)를 적는 유일한 자리다. 잘리면 이렇게 된다 ::
 *   · `note` — 「시세를 불러오지 못했습니다」가 안 보이고 현재가 칸의 「-」만 남아,
 *     고객이 그것을 **값이 0 이거나 종목이 죽은 것**으로 읽는다. 빈칸만 두지 않는
 *     §178 이 이 줄에 걸려 있다.
 *   · `sourceNote` — 「USD · 장마감 최근가」·「USDT · … 거래대금 24h USDT」가 안 보인다.
 *     이 목록은 자산군이 **섞여** 원화 줄 사이에 달러·USDT 줄이 서므로, 단위가 사라지면
 *     고객이 달러 값을 원으로 읽는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      여기는 소스가 `numberOfLines={2}` 로 두 줄임을 스스로 말하고 있다.
 *   ⑶ **두 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 한 화면 한 자리다 — 키 · 그 문장의 `fontSize`(`FontSize.xs`) · StyleSheet 이름. */
const SCREEN = 'app/(tabs)/info.tsx';
const SITE = { key: 'rowNote', fontSize: 11, style: 'rowNote' } as const;

/** `note` / `sourceNote` 둘이 같은 스타일을 쓴다 — 배선도 두 벌이어야 한다. */
const WIRED_SITES = 2;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('종목 줄 사유 문장의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(INFO_ROW_NOTE_LINE_HEIGHTS).toEqual({ rowNote: 15 });
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote / SITE.fontSize).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    expect(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote / (SITE.fontSize * SCALE_145)).toBeLessThan(1);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote, SCALE_145);
    expect(fixed / (SITE.fontSize * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('115%·130% 에서도 줄상자를 되찾는다 — 145% 만 고친 것이 아니다', () => {
    for (const scale of [1.15, 1.3]) {
      const fixed = scaledLineHeight(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote, scale);
      expect(fixed / (SITE.fontSize * scale), String(scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = INFO_ROW_NOTE_LINE_HEIGHTS.rowNote;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  it('소스가 스스로 두 줄이라고 말한다 — 그 칸은 `numberOfLines={2}` 다', () => {
    const code = src(SCREEN);
    // 배선한 두 자리가 둘 다 두 줄 칸이다.
    expect(code.split('numberOfLines={2}').length - 1).toBeGreaterThanOrEqual(WIRED_SITES);
  });

  it('숫자 없는 줄의 사유 문장이 남아 있다 — 빈칸만 두지 않는 §178 줄이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('이 자산군은 시세 갱신을 지원하지 않습니다');
    expect(code).toContain('{r.note}');
  });

  it('숫자 있는 줄의 단위 문장이 남아 있다 — 원화 줄 사이의 달러·USDT 를 가르는 말이다', () => {
    expect(src(SCREEN)).toContain('{r.sourceNote}');
    // 문장은 다른 파일이 짓는다 — 단위를 밝히는 그 말이 살아 있는지 같이 본다.
    expect(src('src/lib/usStockQuote.ts')).toContain('USD · 장마감 최근가');
    expect(src('src/lib/globalWatchQuote.ts')).toContain('거래대금 24h USDT');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('infoRowNoteLineHeight');
  });

  it('사유 줄과 단위 줄이 둘 다 배선되어 있다 — 한 쪽만 고치면 다른 줄이 잘린다', () => {
    const code = src(SCREEN);
    const needle = `lineHeight: scaledLineHeight(INFO_ROW_NOTE_LINE_HEIGHTS.${SITE.key}, fontScale)`;
    expect(code.split(needle).length - 1).toBe(WIRED_SITES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    // 정규식을 쓰지 않는다 — 그 이름의 StyleSheet 선언부터 블록이 닫히는 곳까지
    // 글자로 잘라 본다(JSX 의 `styles.<이름>` 쪽은 콜론이 없어 안 걸린다).
    const at = code.indexOf(`${SITE.style}: {`);
    if (at < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });

  it('그 칸의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain(`${SITE.style}: { fontSize: FontSize.xs`);
  });
});
