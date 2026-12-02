import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SNIPER_LINK_NOTE_LINE_HEIGHT } from './sniperLinkNoteLineHeight';
import { SNIPER_LEGAL_LINE_HEIGHT } from './sniperLegalLineHeight';
import { SNIPER_STALE_LINE_HEIGHT } from './sniperStaleLineHeight';
import { SNIPER_HALT_LINE_HEIGHT } from './sniperHaltLineHeight';
import {
  SNIPER_CFG_CARD_LINE_HEIGHT,
  SNIPER_VENUE_BOX_LINE_HEIGHT,
} from './sniperConfigCardLineHeight';
import { sniperDeepLinkNote } from './sniperDeepLink';

/**
 * ★큰글씨 고객이 「지금 보고 있는 이 봇은 알림이 말한 그 봇이 아니다」를 붙어 읽다 만다★
 *
 * 이 띠가 서는 회에는 화면이 **다른 계좌의 봇**을 그리고 있다. 그 사실을 말하는 자리가
 * 화면에 여기 하나뿐이고, 아래로는 누적 손익·승률·체결 목록이 여느 때와 똑같이 선다.
 * 읽다 만 고객은 그 수를 알림이 말한 그 봇의 성적으로 믿고, 「어디로 가야 그 봇을 보나」
 * (「시스템」 탭 › 「인스턴스」)도 못 찾는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 그 문장**을 `sniperDeepLinkNote` 로 받아 길이를 못 박는다(글귀를 지어내지
 *      않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — `FontSize.sm` 12 다. */
const FONT_SIZE = 12;
/**
 * 띠 안쪽 폭 — 360dp − Spacing.lg 12×2 − paddingHorizontal Spacing.md 8×2 −
 * borderLeftWidth 3(**왼쪽 한 곳뿐**이라 한 번만 뺀다).
 */
const INNER_PX = 317;

const SCREEN = 'app/(tabs)/sniper.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('딥링크 안내 띠의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT).toBe(18);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5, 3);
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 환산비가 1.034 다 — 줄상자 1.3 보다 한참 아래다', () => {
    const ratio = SNIPER_LINK_NOTE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeCloseTo(1.034, 3);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
    expect(ratio).toBeGreaterThan(1.0);
  });

  it('150% 부터는 글자가 줄상자 밖으로 나간다 — 잘리는 구간이 바로 옆이다', () => {
    // 비 1.50 이 곧 「1.00 이 되는 배율」이다.
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / (FONT_SIZE * 1.5)).toBe(1);
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / (FONT_SIZE * 1.51)).toBeLessThan(1.0);
  });

  it('115% 는 아직 턱걸이고 116% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SNIPER_LINK_NOTE_LINE_HEIGHT / (FONT_SIZE * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45, 1.6]) {
      const lh = scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, 1)).toBe(SNIPER_LINK_NOTE_LINE_HEIGHT);
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, 0.85)).toBe(SNIPER_LINK_NOTE_LINE_HEIGHT);
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, undefined)).toBe(SNIPER_LINK_NOTE_LINE_HEIGHT);
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR · 폭 317px · fs 12) ::
   *   · 95자(#7)    — 100% 817px 3줄 · 115% 949px 4줄 · 130% 1104px 4줄 · 145% 1176px 5줄
   *   · 98자(#1234) — 100% 835px 3줄 · 115% 970px 4줄 · 130% 1128px 4줄 · 145% 1203px 5줄
   * (빈칸 단위. 안드로이드는 한글을 글자 단위로도 끊어 145% 는 4줄이 될 수 있다 —
   *  어느 쪽이든 **배율 1 의 3줄보다 늘어난다**.)
   */
  const MEASURED = { px100: 817, px115: 949, px130: 1104, px145: 1176 };

  it('배율 1 에서 이미 세 줄이다 — 붙는 자리가 처음부터 둘이다', () => {
    expect(MEASURED.px100).toBeGreaterThan(INNER_PX * 2);
    expect(MEASURED.px100).toBeLessThanOrEqual(INNER_PX * 3);
  });

  it('145% 에서 최소 네 줄로 늘어난다 — 붙는 자리가 셋 이상이 된다', () => {
    expect(MEASURED.px145).toBeGreaterThan(INNER_PX * 3);
    // 배율이 오를수록 글자폭이 단조 증가한다 — 재다 만 수가 섞이지 않았다.
    expect(MEASURED.px115).toBeGreaterThan(MEASURED.px100);
    expect(MEASURED.px130).toBeGreaterThan(MEASURED.px115);
    expect(MEASURED.px145).toBeGreaterThan(MEASURED.px130);
  });

  it('그 문장이 여전히 그 문장이다 — 짧아지면 위 줄 수를 다시 세어야 한다', () => {
    const s = sniperDeepLinkNote(7, false, true) ?? '';
    expect(s.length).toBeGreaterThanOrEqual(90);
    // 고객이 잘못 읽으면 남의 봇 성적을 제 것으로 믿는 두 마디 — 이 자리의 값이다.
    expect(s).toContain('찾지 못했습니다');
    expect(s).toContain('지금 선택된 계좌의 봇입니다');
    // 갈 곳을 짚는 마디가 살아 있다.
    expect(s).toContain('인스턴스');
  });

  it('번호가 네 자리로 길어져도 줄 수의 근거가 안 무너진다', () => {
    const short = sniperDeepLinkNote(7, false, true) ?? '';
    const long = sniperDeepLinkNote(1234, false, true) ?? '';
    expect(long.length).toBeGreaterThan(short.length);
    expect(long).toContain('#1234');
  });

  it('컴플라이언스 문구를 한 글자도 안 건드렸다 — 「자동매매」가 아니다', () => {
    const s = sniperDeepLinkNote(7, false, true) ?? '';
    expect(s).not.toContain('자동매매');
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('스나이퍼 화면이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(SCREEN);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SNIPER_LINK_NOTE_LINE_HEIGHT }');
    expect(code).toContain('sniperLinkNoteLineHeight');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, fontScale)');
  });

  it('그 한 자리에 붙었고 안 붙은 자리가 안 남았다', () => {
    const code = src(SCREEN);
    expect(code.split('<Text style={[styles.linkNoteText, linkNoteLH]}>').length - 1).toBe(1);
    expect(code).not.toContain('<Text style={styles.linkNoteText}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('\n  linkNoteText: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    // 글자 크기는 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
    expect(block).toContain('fontSize: FontSize.sm');
    // 색도 그대로다 — 안내 띠임을 알아보는 단서를 안 건드렸다.
    expect(block).toContain('color: Colors.textSecondary');
  });

  it('띠 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background }');
    const at = code.indexOf('\n  linkNote: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block).toContain('marginHorizontal: Spacing.lg');
    expect(block).toContain('paddingHorizontal: Spacing.md');
    expect(block).toContain('borderLeftWidth: 3');
    // 사방 테두리가 아니다 — 그래서 폭이 317px 로 이웃 띠들과 다르다.
    expect(block).not.toContain('borderWidth');
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('같은 화면의 다섯과 글자 크기가 아예 다르다 — 끌어올 수 없다', () => {
    // 저쪽 다섯은 전부 fs 11 이고 이 자리만 fs 12 다.
    for (const other of [
      SNIPER_STALE_LINE_HEIGHT,
      SNIPER_HALT_LINE_HEIGHT,
      SNIPER_CFG_CARD_LINE_HEIGHT,
      SNIPER_VENUE_BOX_LINE_HEIGHT,
      SNIPER_LEGAL_LINE_HEIGHT,
    ]) {
      expect(SNIPER_LINK_NOTE_LINE_HEIGHT).not.toBe(other);
    }
    const code = src(SCREEN);
    for (const lh of ['staleLH', 'haltLH', 'cfgLH', 'venueLH', 'legalLH']) {
      expect(code).not.toContain(`styles.linkNoteText, ${lh}`);
    }
  });

  it('lib 가 다른 값에 기대지 않는다 — 혼자 선다', () => {
    const lib = src('src/lib/sniperLinkNoteLineHeight.ts');
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SNIPER_LINK_NOTE_LINE_HEIGHT = 18;');
  });
});
