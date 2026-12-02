import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { HOME_ASSET_NOTE_LINE_HEIGHTS } from './homeAssetNoteLineHeights';
import { SYNC_NEVER_NOTE, syncStaleNote, aggregateSyncNote } from './syncFreshness';
import { homeAssetFailNote } from './homeAssetFailNote';

/**
 * ★홈 자산카드의 «사유·낡음» 두 자리가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리가 **실제로 여러 줄이 되는가** — 한 줄짜리라면 비가 낮아도 고칠 결함이
 *      0개다(`measure-lineheight-ratio.py` 머리주석 「한계」). 글귀는 **모듈을 실제로
 *      불러** 확인한다 — 지어내지 않는다(§178).
 *   ⑵ 고치기 전 줄 높이 비가 한글 줄상자(1.3) 아래로 떨어지는가 —
 *      ★두 셈법(반올림 함/안 함)을 갈라 못 박는다★.
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 0픽셀이다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 못 찾으면 던진다(§178).
 *   ⑸ 폭 304px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이
 *      되므로 시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 두 자리 다 `FontSize.sm` = 12 다. */
const FONT_SIZE = 12;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 조각으로 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'index.tsx'].join('/');
const LIB_MODULE = 'homeAssetNoteLineHeights';
const WIRE_FAIL = 'assetFailNoteLH';
const WIRE_STALE = 'assetStaleNoteLH';

/**
 * ★폭 304px★ = 360dp − `contentContainerStyle` `padding`(`Spacing.md` 8)×2
 * − `assetCard` `padding` 20×2. 테두리는 0건이다.
 * 아래 줄 수는 `.ai-team/measure-wrap-lines.py 304 12 …` 실측이고 `word`·`char` 가
 * 여섯 문장 다 같았다.
 */
const WRAP_LINES = {
  /** 63자 — 서버에 닿지 못한 갈래(`NETWORK_FAIL_TEXT`). */
  networkFail: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 26자 — `요청: 인스턴스 목록 /api/instances`. 혼자면 네 배율 다 한 줄이다. */
  routeLine: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 68자 — `SYNC_NEVER_NOTE`. */
  syncNever: { 100: 3, 115: 3, 130: 3, 145: 3 },
  /** 50자 — `syncStaleNote(12분)`. */
  syncStale: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 88자 — `aggregateSyncNote` 두 갈래가 다 선 회. */
  aggregateBoth: { 100: 3, 115: 3, 130: 4, 145: 4 },
  /** 64자 — `aggregateSyncNote` 갈래가 하나뿐인 회. */
  aggregateOne: { 100: 2, 115: 3, 130: 3, 145: 3 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 자리는 실제로 여러 줄이 된다 — 지어낸 문제가 아니다', () => {
  it('★사유 줄은 라우트가 줄바꿈으로 붙어 100% 에 이미 세 줄이다★', () => {
    const note = homeAssetFailNote(new Error('Network request failed'));
    // 글귀를 베끼지 않는다 — 실제로 불러 확인한다.
    expect(note.split('\n')).toHaveLength(2);
    expect(WRAP_LINES.networkFail[100] + WRAP_LINES.routeLine[100]).toBe(3);
    expect(WRAP_LINES.networkFail[115] + WRAP_LINES.routeLine[115]).toBe(4);
  });

  it('「한 번도 못 받았다」 안내는 네 배율 다 세 줄이다', () => {
    expect(SYNC_NEVER_NOTE.length).toBe(68);
    for (const n of Object.values(WRAP_LINES.syncNever)) expect(n).toBe(3);
  });

  it('「N분 전에 받은 값」 안내는 100% 에 이미 두 줄이고 145% 에 세 줄이 된다', () => {
    expect(syncStaleNote(12 * 60).length).toBe(50);
    expect(WRAP_LINES.syncStale[100]).toBe(2);
    expect(WRAP_LINES.syncStale[145]).toBe(3);
  });

  it('★합계에 섞였다는 안내는 홈 전용 글귀다 — 「자산군 배분」을 안 가리킨다★', () => {
    const nowSec = 10_000;
    const both = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [
        { status: 'running', lastSyncAt: 0 },
        { status: 'running', lastSyncAt: nowSec - 600 },
      ],
      nowSec,
      scope: 'home',
    });
    expect(both).not.toBeNull();
    expect(both).toContain('이 카드의 숫자');
    expect(both).not.toContain('자산군 배분');
    expect(both!.length).toBe(88);
    expect(WRAP_LINES.aggregateBoth[130]).toBe(4);
  });

  it('갈래가 하나뿐인 회도 100% 에 두 줄이다 — 한 줄인 회가 0건이다', () => {
    const nowSec = 10_000;
    const one = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [{ status: 'running', lastSyncAt: nowSec - 600 }],
      nowSec,
      scope: 'home',
    });
    expect(one!.length).toBe(64);
    expect(WRAP_LINES.aggregateOne[100]).toBe(2);
  });
});

describe('고치기 전 줄 높이는 한글 줄상자보다 좁았다 — ★두 셈법을 갈라 적는다★', () => {
  const base = HOME_ASSET_NOTE_LINE_HEIGHTS.assetFailNote;

  it('밑수는 1.5833 다 — 이웃 화면의 1.50 을 베끼지 않았다', () => {
    expect(base / FONT_SIZE).toBeCloseTo(1.5833, 4);
    expect(HOME_ASSET_NOTE_LINE_HEIGHTS.assetStaleNote / FONT_SIZE).toBeCloseTo(1.5833, 4);
  });

  it('★115% 는 두 셈 다 아직 1.3 위다★ — 이 자리는 115% 로 갈리지 않는다', () => {
    expect(base / (FONT_SIZE * SCALE_115)).toBeCloseTo(1.3768, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_115)).toBeCloseTo(1.3571, 3);
    expect(base / (FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(base / Math.round(FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('★130% 부터 두 셈이 같이 1.3 아래로 떨어진다 — 결함은 여기서 시작한다★', () => {
    expect(base / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.2179, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeCloseTo(1.1875, 3);
    expect(base / (FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
  });

  it('145% 도 1.00 「위」다 — 「잘린다」고 적지 않았다(§178)', () => {
    expect(base / (FONT_SIZE * SCALE_145)).toBeCloseTo(1.092, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_145)).toBeCloseTo(1.1176, 3);
    expect(base / (FONT_SIZE * SCALE_145)).toBeGreaterThan(1);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다 — 두 셈법 다', () => {
  for (const key of ['assetFailNote', 'assetStaleNote'] as const) {
    const base = HOME_ASSET_NOTE_LINE_HEIGHTS[key];
    for (const scale of SCALES) {
      it(`${key} 가 ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        const lh = scaledLineHeight(base, scale);
        expect(lh / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
        expect(lh / Math.round(FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      });
    }
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    for (const base of Object.values(HOME_ASSET_NOTE_LINE_HEIGHTS)) {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    }
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    for (const base of Object.values(HOME_ASSET_NOTE_LINE_HEIGHTS)) {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  it('두 이름이 각각 제 계산을 한 곳씩 갖는다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(HOME_ASSET_NOTE_LINE_HEIGHTS.assetFailNote, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(HOME_ASSET_NOTE_LINE_HEIGHTS.assetStaleNote, fontScale)',
    );
  });

  it('★두 스타일을 홀로 쓰는 자리가 0곳이다 — 남으면 그 줄만 붙는다★', () => {
    const code = src(SCREEN);
    expect(code.match(/style=\{styles\.assetFailNote\}/g) ?? []).toHaveLength(0);
    expect(code.match(/style=\{styles\.assetStaleNote\}/g) ?? []).toHaveLength(0);
  });

  it('★그리는 자리의 개수를 센다★ — 사유 1곳 · 낡음 2곳(셈만 하고 안 먹이면 깨진다)', () => {
    const code = src(SCREEN);
    const fail = code.match(/\[styles\.assetFailNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(fail).toHaveLength(1);
    for (const a of fail) expect(a).toContain(WIRE_FAIL);
    const stale = code.match(/\[styles\.assetStaleNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(stale).toHaveLength(2);
    for (const a of stale) expect(a).toContain(WIRE_STALE);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of ['assetFailNote', 'assetStaleNote']) {
      const decl = code.match(new RegExp(`\\n {2}${name}: \\{[^}]*\\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
      expect(decl![0]).toContain('fontSize: FontSize.sm');
    }
  });
});

describe('★폭 304px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('스크롤 안쪽 여백이 `Spacing.md`(8) 다 — 360 − 16 = 344', () => {
    expect(src(SCREEN)).toContain('contentContainerStyle={{ padding: Spacing.md');
  });

  it('자산카드 안쪽 여백이 20 이고 테두리가 0건이다 — 344 − 40 = 304', () => {
    const decl = src(SCREEN).match(/\n {2}assetCard: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: 20');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('★이웃 자리를 안 끌어다 붙였다★ — 같은 화면의 `licSub` 는 다른 상자·다른 한 벌이다', () => {
    const code = src(SCREEN);
    const lic = code.match(/\n {2}licSub: \{[^}]*\}/);
    expect(lic).not.toBeNull();
    // 뒤 조각이 `lib/homeAlertSubLineHeight`(밑수 1.5455 · 폭 258) 로 따로 고쳤다 —
    // 폭도 밑수도 이 파일(1.5833 · 304)과 달라 **여기로 끌어오지 않았다**(§178).
    expect(lic![0]).not.toContain('lineHeight');
    expect(Object.keys(HOME_ASSET_NOTE_LINE_HEIGHTS)).not.toContain('licSub');
    expect(code).toContain('HOME_ALERT_SUB_LINE_HEIGHT');
  });
});
