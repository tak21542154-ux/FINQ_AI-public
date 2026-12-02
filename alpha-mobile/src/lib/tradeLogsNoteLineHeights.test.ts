import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { TRADE_LOGS_NOTE_LINE_HEIGHTS } from './tradeLogsNoteLineHeights';
import { SUPPORT_LIST_NOTE_LINE_HEIGHTS } from './supportListNoteLineHeights';

/**
 * ★고객이 «내 주문이 왜 안 됐지»를 읽는 네 줄★
 *
 * `app/trade-logs.tsx` 의 `intro`(맨 위 문단) · `staleNote`(두 자리) ·
 * `rowReason`(카드마다 서는 「사유:」 줄) · `moreNote`([더 보기] 실패 사유)다.
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ 고치기 전 비가 **실제로** 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★붙기 시작하는 배율이 갈린다★ — `intro` 만 **115%** 에서 1.3 아래이고 나머지 셋은
 *      **130%** 부터다. 같은 화면이라고 한 수로 합치지 않았다(§178)
 *   ⑶ 100% 는 안 좁았다 — 없던 문제를 만들지 않는다
 *   ⑷ 「잘린다」가 아니라 「붙는다」인가(§178 — 145% 비가 넷 다 1.00 위)
 *   ⑸ 고친 뒤 네 배율이 100% 와 같은 비를 지키는가
 *   ⑹ 배율 1 이하에서 **한 픽셀도 안 바뀐다**
 *   ⑺ **화면이 그 값을 실제로 `<Text>` 에 먹이는가** — 셈만 하고 안 먹이면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 *   ⑻ 같은 화면에서 **안 고친** 자리가 왜 0건인가 — 이웃 스타일들에는 맨 `lineHeight` 가
 *      애초에 없다(RN 기본값이라 배율과 같이 큰다). 닫은 범위를 부풀리지 않는다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = 'app/trade-logs.tsx';

/** RN 은 `fontSize` 를 배율로 곱해 그린다(정수로 반올림된다). */
const drawn = (fs: number, scale: number): number => Math.round(fs * scale);

/** 네 칸의 `fontSize` — `intro` 만 `FontSize.sm`(12)이고 셋은 `FontSize.xs`(11)다. */
const FS = {
  intro: 12,
  staleNote: 11,
  rowReason: 11,
  moreNote: 11,
} as const;

type Key = keyof typeof FS;
const KEYS: Key[] = ['intro', 'staleNote', 'rowReason', 'moreNote'];

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('매매일지 안내 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS.intro).toBe(18);
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS.staleNote).toBe(17);
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS.rowReason).toBe(17);
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS.moreNote).toBe(18);
  });

  it('★고치기 전★ 넷 다 130%·145% 에서 줄상자보다 좁았다', () => {
    for (const k of KEYS) {
      const lh = TRADE_LOGS_NOTE_LINE_HEIGHTS[k];
      expect(lh / drawn(FS[k], 1.3), `130% ${k}`).toBeLessThan(KO_MIN_RATIO);
      expect(lh / drawn(FS[k], 1.45), `145% ${k}`).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★100% 는 안 좁았다★ 없던 문제를 만들지 않는다(§178)', () => {
    for (const k of KEYS) {
      expect(TRADE_LOGS_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.0), `100% ${k}`)
        .toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('★붙기 시작하는 배율이 갈린다★ `intro` 만 115% 에서 이미 1.3 아래다', () => {
    const at115 = (k: Key) => TRADE_LOGS_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.15);
    // `intro` 는 fs 12 라 115% 에 14 로 반올림된다 — 18/14 = 1.286.
    expect(at115('intro')).toBeLessThan(KO_MIN_RATIO);
    // 나머지 셋은 아직 1.3 위다. 115% 고객 화면에서 `intro` 만 붙는 것이 검산이다.
    for (const k of ['staleNote', 'rowReason', 'moreNote'] as Key[]) {
      expect(at115(k), `115% ${k}`).toBeGreaterThan(KO_MIN_RATIO);
    }
    // ★`staleNote`·`rowReason` 은 1.3 «바로 위» 다★ 기기 글꼴이 1~2% 두꺼우면 115% 에서도
    //   닿을 수 있는 쪽이라, `moreNote` 와 한 수로 뭉개지 않는다.
    expect(at115('staleNote') - KO_MIN_RATIO).toBeLessThan(0.01);
    expect(at115('moreNote')).toBeGreaterThan(at115('staleNote'));
  });

  it('★«잘린다» 가 아니라 «붙는다» 다(§178)★ 145% 비가 넷 다 1.00 위다', () => {
    for (const k of KEYS) {
      expect(TRADE_LOGS_NOTE_LINE_HEIGHTS[k] / drawn(FS[k], 1.45), `145% ${k}`)
        .toBeGreaterThan(1.0);
    }
  });

  it('★고친 뒤★ 네 배율 다 100% 와 같은 비를 지킨다', () => {
    for (const k of KEYS) {
      const lh = TRADE_LOGS_NOTE_LINE_HEIGHTS[k];
      const base = lh / FS[k];
      for (const scale of [1.0, 1.15, 1.3, 1.45]) {
        const ratio = scaledLineHeight(lh, scale) / drawn(FS[k], scale);
        expect(ratio, `${scale} ${k}`).toBeGreaterThan(KO_MIN_RATIO);
        // 반올림 두 번(글자·줄) 때문에 정확히 같지는 않다 — 5% 안이면 비가 지켜진 것이다.
        expect(Math.abs(ratio - base) / base, `${scale} ${k}`).toBeLessThan(0.05);
      }
    }
  });

  it('★배율을 안 쓰는 고객 화면은 한 픽셀도 안 바뀐다★', () => {
    for (const k of KEYS) {
      const lh = TRADE_LOGS_NOTE_LINE_HEIGHTS[k];
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
      // 배율을 못 읽은 회도 적어 둔 값 그대로다 — 모르는 채 키우지 않는다.
      expect(scaledLineHeight(lh, undefined as unknown as number)).toBe(lh);
    }
  });

  it('★이웃 화면의 수를 베끼지 않았다★ 폭도 글귀도 다른 자리다', () => {
    // 값이 겹치는 것(17·18)은 우연이다 — 한 상수를 같이 쓰지 않는다는 것이 요점이다.
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS).not.toBe(SUPPORT_LIST_NOTE_LINE_HEIGHTS);
    // `intro` 는 이 벌에서 홀로 fs 12 라, fs 11 짜리 이웃 벌과 같은 비가 아니다.
    expect(TRADE_LOGS_NOTE_LINE_HEIGHTS.intro / FS.intro)
      .not.toBe(SUPPORT_LIST_NOTE_LINE_HEIGHTS.stale / 11);
  });
});

describe('화면이 그 값을 실제로 먹인다 — 셈만 하면 고객 화면은 안 바뀐다', () => {
  const code = src(SCREEN);

  it('한 벌을 읽어 배율을 먹인 값을 만든다', () => {
    // ★경로 문자열을 통짜로 적지 않는다★ `check_all.py` 의 「import 누락」 갈래가 시험 안의
    // 경로 낱말을 **이 파일 기준으로** 풀어 보고 깨진 import 로 센다(이웃 시험도 같다).
    expect(code).toContain('TRADE_LOGS_NOTE_LINE_HEIGHTS');
    expect(code).toContain('tradeLogsNoteLineHeights');
    expect(code).toContain('useWindowDimensions');
    for (const k of KEYS) {
      expect(code, k).toContain(`scaledLineHeight(TRADE_LOGS_NOTE_LINE_HEIGHTS.${k}, fontScale)`);
    }
  });

  it('네 자리가 «머리 문단»·«낡음 사유 둘»·«사유 줄»·«더 보기 실패 사유» 다', () => {
    expect(code).toContain('<Text style={[styles.intro, { lineHeight: introLh }]}>');
    // `staleNote` 는 두 자리가 같은 한 벌을 쓴다 — 하나만 고치면 다른 하나가 갈린다.
    expect(code.split('<Text style={[styles.staleNote, { lineHeight: staleLh }]}>').length - 1).toBe(2);
    expect(code).toContain('<Text style={[styles.rowReason, { lineHeight: reasonLh }, ');
    expect(code).toContain('<Text style={[styles.moreNote, { lineHeight: moreLh }]}>{more.note}</Text>');
  });

  it('★거절·실패 줄의 색 갈림이 줄 높이를 덮어쓰지 않는다★ 순서가 곧 우선순위다', () => {
    // RN 은 배열 뒤쪽이 이긴다. 색만 바꾸는 갈림이 `lineHeight` 뒤에 와야
    // 두 갈래(보통 줄·거절 줄)가 **같은** 줄 높이로 선다.
    const i = code.indexOf('{ lineHeight: reasonLh }');
    const j = code.indexOf("tone === 'bad' && { color: Colors.warning }");
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
  });

  it('배율을 안 먹인 맨 스타일로 그리는 자리가 0곳이다', () => {
    for (const style of ['intro', 'staleNote', 'rowReason', 'moreNote']) {
      expect(code.includes(`style={styles.${style}}`), style).toBe(false);
    }
  });

  /** StyleSheet 의 한 줄짜리 스타일 선언을 이름으로 집어 온다. 못 찾으면 빈 줄이다. */
  const styleLine = (name: string): string => {
    const at = code.indexOf(`\n  ${name}: {`);
    if (at < 0) throw new Error(`스타일을 못 찾았다: ${name}`);
    return code.slice(at, code.indexOf('},', at));
  };

  it('★StyleSheet 에 그 줄 높이를 다시 적지 않았다★ 두 곳에 적으면 갈린다', () => {
    for (const style of ['intro', 'rowReason']) {
      expect(styleLine(style), style).toContain('fontSize');
      expect(styleLine(style), style).not.toContain('lineHeight');
    }
    // `staleNote`·`moreNote` 는 여러 줄 선언이라 블록째로 본다.
    for (const style of ['staleNote', 'moreNote']) {
      const at = code.indexOf(`  ${style}: {`);
      expect(at, style).toBeGreaterThan(0);
      const block = code.slice(at, code.indexOf('\n  },', at));
      expect(block, style).toContain('fontSize');
      expect(block.includes('lineHeight: 1'), style).toBe(false);
    }
  });

  /**
   * ★고칠 결함이 0개인 자리를 «고쳤다» 고 적지 않는다(§178)★
   * 같은 카드의 이웃 줄들에는 맨 `lineHeight` 가 **애초에 0건**이다 — RN 기본값으로
   * 그려지고, 기본값은 배율과 같이 커지므로 이 병이 없다.
   */
  it('이웃 줄들에는 맨 `lineHeight` 가 애초에 0건이다 — 안 고친 것이 아니라 고칠 것이 없었다', () => {
    for (const style of ['rowDetail', 'rowOrderNo', 'rowAccount', 'countNote', 'moreEnd']) {
      expect(styleLine(style), style).toContain('fontSize');
      expect(styleLine(style), style).not.toContain('lineHeight');
    }
  });

  it('★이 화면의 StyleSheet 에 남은 맨 줄높이가 0건이다★ 새 자리가 생기면 먼저 깨진다', () => {
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight: *\d/g) ?? []).toHaveLength(0);
  });
});
