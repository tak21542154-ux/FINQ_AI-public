import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS } from './notificationCountsNoteLineHeight';
import {
  notificationCountsState,
  notificationPartialNote,
  notificationTruncatedNote,
  NOTIFICATION_LIMIT_STEPS,
} from './notificationCounts';
import { READ_STATE_LOAD_FAIL_NOTE, READ_STATE_SAVE_FAIL_NOTE } from './notificationsRead';

/**
 * ★알림함의 «건수 고지» 다섯 자리가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 336px·324px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이
 *      거짓이 되므로 시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 다섯 자리 전부 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'notifications.tsx'].join('/');
const LIB_MODULE = 'notificationCountsNoteLineHeight';
/** JSX 배선 이름 — 줄 높이가 한 값이라 자리도 하나다. */
const WIRE = 'countsNoteLH';

/**
 * ★실측 폭이 두 가지다★ 세로 자리 **336px**(`container` 여백 0 · 제 몸 12+12) ·
 * 가로 행 **324px**(행 `paddingRight` 12 · 제 몸 24). [더 보기] 가 같이 선 회는
 * 그 글줄이 **배율을 따라 넓어져** 남는 폭이 배율마다 다르다 ::
 * 100% 224 · 115% 207 · 130% 201 · 145% 184.
 * `.ai-team/measure-wrap-lines.py <폭> 11 …` — 글귀는 짐작하지 않고 **모듈을 실제로
 * 불러** 받은 것이다(아래 `it` 들이 그 글귀를 다시 불러 길이·낱말까지 못 박는다).
 */
const WRAP_LINES = {
  /** 63자 · 336px — 읽음 표시를 «불러오지» 못한 회. */
  readLoadFail: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 63자 · 336px — 읽음 표시를 «저장하지» 못한 회. */
  readSaveFail: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 38자 · 336px — 조회가 터져 건수를 못 센 회. */
  countsUnknown: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 30자 · 336px — 「⚠ 일부 알림을 불러오지 못해 …」 폴백 글귀. */
  partial: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /**
   * 46자 — 상한 고지의 «[더 보기] 가 같이 선» 회. ★이 화면에서 가장 많이 쪼개진다★
   * 145% 는 word 4 / char 3 으로 갈렸다 — 실제 화면은 그 사이다(스크립트 「한계」).
   */
  truncatedWithMore: { 100: 2, 115: 3, 130: 3, 145: 4 },
  /** 45자 · 324px — 더 받을 길이 없는 회(링크가 안 선다). */
  truncatedFinal: { 100: 2, 115: 2, 130: 2, 145: 2 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('다섯 자리는 실제로 서는 고지다 — 지어낸 문제가 아니다', () => {
  it('조회가 터진 회의 사유 줄은 115% 부터 두 줄이 된다 — 칩은 그 회에 «—» 다', () => {
    const state = notificationCountsState({
      loadError: true,
      items: [],
      readIds: new Set(),
      limit: NOTIFICATION_LIMIT_STEPS[0],
    });
    expect(state.kind).toBe('unknown');
    const reason = state.kind === 'unknown' ? state.reason : '';
    expect(reason).toBe('조회에 실패해 건수를 셀 수 없습니다 — 0 건이라는 뜻이 아닙니다.');
    expect(reason.length).toBe(38);
    // ★이 줄이 없으면 `—` 가 «0건» 으로 읽힌다★ 칩도 같은 회에 `—` 다.
    expect(state.totalText).toBe('—');
    expect(state.unreadText).toBe('—');
    expect(WRAP_LINES.countsUnknown[100]).toBe(1);
    expect(WRAP_LINES.countsUnknown[115]).toBe(2);
  });

  it('상한 고지의 «[더 보기] 가 같이 선» 회는 115% 에서 세 줄이 된다 — 폭이 배율마다 좁아진다', () => {
    const first = NOTIFICATION_LIMIT_STEPS[0];
    const state = notificationCountsState({
      loadError: false,
      items: Array.from({ length: first }, (_, i) => ({ id: `n${i}` })),
      readIds: new Set(),
      limit: first,
    });
    expect(state.kind).toBe('counts');
    const note = state.kind === 'counts' ? state.note : null;
    expect(note).toBe(
      '최근 100건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.',
    );
    expect(note!.length).toBe(46);
    // ★링크가 같이 선다 — 그래서 이 줄의 폭이 다른 넷보다 좁다★
    expect(state.kind === 'counts' && state.nextLimit).toBe(NOTIFICATION_LIMIT_STEPS[1]);
    // ★고지가 없으면 칩의 «N+» 를 «N» 으로 읽는다★
    expect(state.totalText.endsWith('+')).toBe(true);
    expect(WRAP_LINES.truncatedWithMore[100]).toBe(2);
    expect(WRAP_LINES.truncatedWithMore[115]).toBe(3);
    expect(WRAP_LINES.truncatedWithMore[145]).toBe(4);
  });

  it('더 받을 길이 없는 회는 링크가 안 서서 네 배율 다 두 줄이다 — 글귀가 다르다', () => {
    const last = NOTIFICATION_LIMIT_STEPS[NOTIFICATION_LIMIT_STEPS.length - 1];
    const note = notificationTruncatedNote(last, null);
    expect(note).toBe('상한인 500건까지 받았습니다 — 그보다 더 있을 수 있으니 기간을 좁혀 보세요.');
    expect(note.length).toBe(45);
    for (const n of Object.values(WRAP_LINES.truncatedFinal)) expect(n).toBe(2);
  });

  it('상한에 안 걸린 회에는 이 줄이 0픽셀이다 — 없는 줄을 잰 것이 아니다', () => {
    const state = notificationCountsState({
      loadError: false,
      items: [{ id: 'a' }, { id: 'b' }],
      readIds: new Set(),
      limit: NOTIFICATION_LIMIT_STEPS[0],
    });
    expect(state.kind === 'counts' && state.note).toBeNull();
    expect(state.totalText).toBe('2');
  });

  it('빠짐 고지는 145% 에서 두 줄이 된다 — ★서버 원문 갈래는 못 쟀다(§178)★', () => {
    const fallback = notificationPartialNote({ partial: true });
    expect(fallback).toBe('일부 알림을 불러오지 못해 목록에서 빠져 있습니다.');
    // 화면은 앞에 「⚠ 」를 붙여 그린다 — 그 두 글자까지 넣어 쟀다.
    expect(`⚠ ${fallback}`.length).toBe(30);
    // ★서버가 사유를 주면 그 문장을 그대로 싣는다★ — 그 회의 길이는 재지 못했다.
    expect(notificationPartialNote({ partial: true, missing: '저장된 알림 조회 실패' })).toBe(
      '저장된 알림 조회 실패',
    );
    // 빠진 것이 없다고 한 회에는 아무 말도 안 한다 — 0픽셀이다.
    expect(notificationPartialNote({ partial: false })).toBeNull();
    expect(notificationPartialNote(null)).toBeNull();
    expect(WRAP_LINES.partial[130]).toBe(1);
    expect(WRAP_LINES.partial[145]).toBe(2);
  });

  it('읽음 표시 실패 두 줄은 이 화면에서 가장 긴 고정 문장이다 — 145% 에서 세 줄', () => {
    expect(READ_STATE_LOAD_FAIL_NOTE.length).toBe(63);
    expect(READ_STATE_LOAD_FAIL_NOTE).toContain('이미 읽은 알림이 다시');
    expect(READ_STATE_SAVE_FAIL_NOTE.length).toBe(63);
    expect(READ_STATE_SAVE_FAIL_NOTE).toContain('알림함을 다시 열면');
    expect(WRAP_LINES.readLoadFail[130]).toBe(2);
    expect(WRAP_LINES.readLoadFail[145]).toBe(3);
    expect(WRAP_LINES.readSaveFail[145]).toBe(3);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  const base = NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS.countsNote;

  it('적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)', () => {
    const raw = base / (FONT_SIZE * SCALE_115);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
    expect(raw).toBeCloseTo(1.2648, 3);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0031)', () => {
    const raw = base / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.0031, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });

  it('밑수는 1.4545 다', () => {
    expect(base / FONT_SIZE).toBeCloseTo(1.4545, 4);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  const base = NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS.countsNote;

  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  it('줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    expect(src(SCREEN)).toContain(
      `lineHeight: scaledLineHeight(NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS.countsNote, fontScale)`,
    );
  });

  it('`styles.countsNote` 가 쓰이는 다섯 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    // ★`style={styles.countsNote}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만
    //   배율을 안 따라가 혼자 붙는다.
    expect(code.match(/style=\{styles\.countsNote\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.countsNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(5);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('★세로 자리 넷은 `countsNoteSolo` 를 그대로 유지한다★ — 빼면 한 줄이 화면 절반을 먹는다', () => {
    const arrays = src(SCREEN).match(/\[styles\.countsNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.filter((a) => a.includes('countsNoteSolo'))).toHaveLength(4);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}countsNote: \{[^}]*\}/);
    expect(decl, 'countsNote 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭이 달라 줄 수가 다르다', () => {
    const code = src(SCREEN);
    for (const w of [
      'DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS',
      'ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS',
    ]) {
      expect(code).not.toContain(w);
    }
  });
});

describe('★폭 336px·324px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('화면 바깥 상자에는 좌우 여백이 없다 — 360 이 그대로 내려온다', () => {
    const decl = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
  });

  it('줄 제 몸의 좌우 여백이 `Spacing.lg`(12) 다 — 360 − 24 = 336', () => {
    const decl = src(SCREEN).match(/\n {2}countsNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });

  it('가로 행은 오른쪽만 `Spacing.lg`(12) 를 더 먹는다 — 348 − 24 = 324', () => {
    const decl = src(SCREEN).match(/\n {2}countsNoteRow: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('paddingRight: Spacing.lg');
    expect(decl![0]).toContain('gap: 10');
  });

  it('[더 보기] 글줄도 `fontSize` 라 배율을 따라 넓어진다 — 남는 폭이 배율마다 다르다', () => {
    const decl = src(SCREEN).match(/\n {2}actionLink: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('fontSize: FontSize.xs');
    // ★그래서 145% 가 가장 좁다★ — 위 실측(224 → 184)의 근거다.
    expect(WRAP_LINES.truncatedWithMore[145]).toBeGreaterThan(WRAP_LINES.truncatedWithMore[100]);
  });
});
