import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  PASSWORD_CHANGE_NOTE_LINE_HEIGHTS,
  PASSWORD_CHANGE_NOTE_FONT_SIZES,
} from './passwordChangeNoteLineHeight';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  CHANGE_CURRENT_FAULT,
  PASSWORD_UNCONFIRMED_NOTE,
  PASSWORD_REJECTED_NOTE,
  PASSWORD_CHANGED_TEXT,
  passwordChangeNote,
} from './passwordChangeForm';
import { RESET_PASSWORD_SHORT, RESET_PASSWORD_MISMATCH } from './passwordResetForm';

/**
 * ★「비밀번호 변경」 화면의 말하는 줄 둘이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4615).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 336·310px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이
 *      되므로 시험이 먼저 깨져야 한다.
 *   ⑹ ★«한 줄뿐이면 0픽셀» 이 **틀렸다**★ — `hintText`·`doneText` 는 네 배율 다 한
 *      줄인데 맨 값이 자연 줄상자보다 좁아 **보이는 그 한 줄이 잘려** 있었다
 *      (조각 `ᵈʳᵛ-ˢᶜᵉˣᵗⁿᵃᵐᵉˡʰ` · `88f884980`). 이 파일은 이제 그 잘림 깊이를 못 박는다.
 *   ⑺ ★이 화면 StyleSheet 의 맨 `lineHeight` 가 **0건**인가★ — 하나라도 남으면 그
 *      줄만 배율을 안 따라가 혼자 잘린다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** `unknownText`·`errorText` 는 fs 13 이다(토큰이 아니라 숫자로 적혀 있었다). */
const FONT_SIZE = 13;
/** ★밑수가 네 칸 다 같지 않다★ `hintText` 만 fs 12 다 — 한 수를 들이대면 틀린다. */
const FS = PASSWORD_CHANGE_NOTE_FONT_SIZES;
/** 밑수 1.3 아래로 떨어지는 두 칸(fs 13 · lh 19). 나머지 둘은 따로 잰다. */
const RATIO_13_KEYS = ['unknownText', 'errorText'] as const;

/**
 * ★자연 줄상자 실측(`_measure_pwchgdone.cjs` · Chromium · 폭 336·200·440 에서 같았다)★
 * 「한 줄뿐이면 0픽셀」이 참인지를 가르는 수다 — lh 가 이보다 좁으면 그 한 줄이 잘린다.
 */
const NATURAL_BOX = {
  12: { 100: 17, 115: 20, 130: 22, 145: 25 },
  13: { 100: 19, 115: 21, 130: 25, 145: 27 },
} as const;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'password-change.tsx'].join('/');
const ACCESS_LOGS = ['app', 'access-logs.tsx'].join('/');
const LIB_MODULE = 'passwordChangeNoteLineHeight';

/**
 * ★폭 336·310px · fs 13 실측★ `.ai-team/measure-wrap-lines.py <폭> 13 …`
 * (`unknown` 만 word 와 char 가 갈렸다 — 실제 화면은 그 사이다. 나머지는 같았다.)
 */
const WRAP_LINES = {
  /** 92자 `PASSWORD_UNCONFIRMED_NOTE` 폭 310 ★100% 에 이미 석~넉 줄★ */
  unknown: { 100: 3, 115: 4, 130: 5, 145: 5 },
  /** 63자 `NETWORK_FAIL_TEXT` 폭 336 — 115% 에서 세 줄이 된다. */
  networkFail: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 32자 `apiErrorText` 기본 문장 폭 336 — 115% 부터 두 줄. */
  apiFallback: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 29자 `PASSWORD_REJECTED_NOTE` 폭 336 — 130% 부터 두 줄. */
  rejected: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 막은 사유 셋(16·21·21자) 폭 336 — 네 배율 다 한 줄이다. */
  faults: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 13자 `PASSWORD_CHANGED_TEXT` 폭 336 — ★네 배율 다 한 줄인데 그 한 줄이 잘렸다★ */
  done: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 19자 머리 안내 폭 336 — ★네 배율 다 한 줄인데 그 한 줄이 잘렸다★ */
  hint: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;
const SCALE_PCTS = [100, 115, 130, 145] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 자리는 실제로 서는 말이다 — 지어낸 문제가 아니다', () => {
  it('★「바뀌었는지 모른다」 줄이 가장 길다 — 100% 에 이미 석~넉 줄, 130% 에 다섯 줄★', () => {
    expect(PASSWORD_UNCONFIRMED_NOTE.length).toBe(92);
    // ★이 줄이 「기존 비밀번호가 그대로일 수 있다」를 적는 유일한 자리다★
    expect(PASSWORD_UNCONFIRMED_NOTE).toContain('기존 비밀번호가 그대로입니다');
    expect(WRAP_LINES.unknown[100]).toBeGreaterThanOrEqual(3);
    expect(WRAP_LINES.unknown[130]).toBe(5);
    // 성공도 실패도 아닌 갈래가 이 줄로만 설명된다 — 화면이 그 갈래를 실제로 가른다.
    const code = src(SCREEN);
    expect(code).toContain("outcome === 'unconfirmed'");
    expect(code).toContain('setUnknownNote(passwordChangeNote(res))');
    expect(passwordChangeNote({ ok: true, unconfirmed: true })).toBe(PASSWORD_UNCONFIRMED_NOTE);
  });

  it('실패 줄은 100% 에 한 줄이어도 배율을 올리면 두세 줄이 된다', () => {
    expect(NETWORK_FAIL_TEXT.length).toBe(63);
    expect(PASSWORD_REJECTED_NOTE.length).toBe(29);
    expect(WRAP_LINES.networkFail[115]).toBe(3);
    expect(WRAP_LINES.apiFallback[115]).toBe(2);
    // ★130% 에서만 두 줄이 되는 갈래도 있다 — 100% 만 보고 「한 줄」이라 적지 않는다★
    expect(WRAP_LINES.rejected[100]).toBe(1);
    expect(WRAP_LINES.rejected[130]).toBe(2);
  });

  it('막은 사유 셋은 네 배율 다 한 줄이다 — 그래도 같은 스타일이라 값을 안 가른다', () => {
    expect(CHANGE_CURRENT_FAULT.length).toBe(16);
    expect(RESET_PASSWORD_SHORT.length).toBe(21);
    expect(RESET_PASSWORD_MISMATCH.length).toBe(21);
    expect(WRAP_LINES.faults[145]).toBe(1);
  });

  it('★서버 문장이 실릴 수 있다(§178)★ 위 줄 수는 저장소 정본의 수다', () => {
    // 서버가 거절 사유를 주면 그 말을 그대로 쓴다 — 길이가 저장소 값이 아니다.
    expect(passwordChangeNote({ ok: false, message: '서버가 준 사유' })).toBe('서버가 준 사유');
    // 안 주면 정본이다.
    expect(passwordChangeNote({ ok: false })).toBe(PASSWORD_REJECTED_NOTE);
  });

  it('폰에서 비밀번호를 바꿀 자리는 이 화면 하나다 — 접속 기록이 여기로 보낸다', () => {
    expect(src(ACCESS_LOGS)).toContain('비밀번호를 바꾸세요');
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  for (const name of RATIO_13_KEYS) {
    it(`${name} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2709)`, () => {
      const raw = PASSWORD_CHANGE_NOTE_LINE_HEIGHTS[name] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2709, 3);
    });
  }

  it('★`hintText` 는 밑수가 1.5000 이라 115% 에 1.3043 — 아슬하게 위다★', () => {
    // ★이 칸이 「비 1.3」 잣대에 안 걸렸던 까닭이다 — 그래서 여태 빠져 있었다.
    expect(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.hintText / FS.hintText).toBeCloseTo(1.5, 4);
    const raw = PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.hintText / (FS.hintText * SCALE_115);
    expect(raw).toBeCloseTo(1.3043, 3);
    expect(raw).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0080)', () => {
    const raw = PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.unknownText / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.008, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });

  it('fs 13 인 세 자리의 밑수가 1.4615 로 같다 — 같은 글자 크기끼리는 안 섞는다', () => {
    for (const name of ['unknownText', 'errorText', 'doneText'] as const) {
      expect(FS[name]).toBe(13);
      expect(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS[name] / FONT_SIZE).toBeCloseTo(1.4615, 4);
    }
  });
});

describe('★«한 줄뿐이면 0픽셀» 이 틀렸다 — 보이는 그 한 줄이 잘려 있었다★', () => {
  /**
   * 조각 `ᵈʳᵛ-ˢᶜᵉˣᵗⁿᵃᵐᵉˡʰ`(`88f884980`)가 수로 보인 꼴이다. `hintText`·`doneText` 는
   * 네 배율 다 **한 줄**인데(`WRAP_LINES`) 맨 값이 자연 줄상자보다 좁았다.
   */
  const ONE_LINE_KEYS = ['hintText', 'doneText'] as const;

  it('두 자리 다 네 배율에서 한 줄이다 — 「붙는다」가 아니라 「잘린다」를 재는 회다', () => {
    for (const pct of SCALE_PCTS) {
      expect(WRAP_LINES.hint[pct]).toBe(1);
      expect(WRAP_LINES.done[pct]).toBe(1);
    }
  });

  for (const name of ONE_LINE_KEYS) {
    it(`${name} — 맨 값은 100% 에만 성하고 115%%부터 잘렸다`, () => {
      const base = PASSWORD_CHANGE_NOTE_LINE_HEIGHTS[name];
      const box = NATURAL_BOX[FS[name]];
      // 100% 에서는 자연 줄상자 이상이라 성했다 — 그래서 여태 안 보였다.
      expect(base).toBeGreaterThanOrEqual(box[100]);
      // ★115%·130%·145% 에서는 **맨 값 그대로라** 줄상자를 밑돈다★
      for (const pct of [115, 130, 145] as const) expect(base).toBeLessThan(box[pct]);
    });

    it(`${name} — ★고친 뒤에는 네 배율 다 잘림이 0px 이다★`, () => {
      const base = PASSWORD_CHANGE_NOTE_LINE_HEIGHTS[name];
      const box = NATURAL_BOX[FS[name]];
      for (const pct of SCALE_PCTS) {
        expect(scaledLineHeight(base, pct / 100)).toBeGreaterThanOrEqual(box[pct]);
      }
    });
  }

  it('★잘려 있던 깊이를 수로 못 박는다 — 자연 줄상자가 바뀌면 먼저 깨진다★', () => {
    const depth = (name: (typeof ONE_LINE_KEYS)[number], pct: 115 | 130 | 145) =>
      NATURAL_BOX[FS[name]][pct] - PASSWORD_CHANGE_NOTE_LINE_HEIGHTS[name];
    // hintText fs 12 / lh 18 :: 자연 20·22·25
    expect([depth('hintText', 115), depth('hintText', 130), depth('hintText', 145)]).toEqual([
      2, 4, 7,
    ]);
    // doneText fs 13 / lh 19 :: 자연 21·25·27
    expect([depth('doneText', 115), depth('doneText', 130), depth('doneText', 145)]).toEqual([
      2, 6, 8,
    ]);
  });

  it('★★이 시리즈에서 처음 0px 이 된 까닭 — 밑수가 1.4545 보다 **조금 위**다★★', () => {
    // `ᵈʳᵛ-ˢᶜᵉˣᵗⁿᵃᵐᵉˡʰ`·`ᵈʳᵛ-ᵐᵏˡˢᵗᵈᵉˢᶜˡʰ` 는 밑수 1.4545 라 고친 뒤에도 −1px 이 남았다.
    // 그 결론을 여기로 베끼면 틀린다 — 밑수를 칸마다 다시 세라.
    expect(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.doneText / FS.doneText).toBeGreaterThan(1.4545);
    expect(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.hintText / FS.hintText).toBeGreaterThan(1.4545);
    // 1.4545 짜리(fs 11 / lh 16)는 145% 에서 여전히 모자란다 — 반례를 같이 못 박는다.
    expect(scaledLineHeight(16, 1.45)).toBe(23);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const [name, base] of Object.entries(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS)) {
    for (const scale of SCALES) {
      it(`${name} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        const fs = FS[name as keyof typeof FS];
        expect(scaledLineHeight(base, scale) / (fs * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      });
    }
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    for (const base of Object.values(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS)) {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    }
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    for (const base of Object.values(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS)) {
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

  it('네 자리의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const name of ['unknownText', 'errorText', 'hintText', 'doneText'] as const) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.${name}, fontScale)`,
      );
    }
  });

  it('네 스타일이 쓰이는 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    const wires = {
      unknownText: 'unknownLH',
      errorText: 'errorLH',
      hintText: 'hintLH',
      doneText: 'doneLH',
    } as const;
    for (const style of ['unknownText', 'errorText', 'hintText', 'doneText'] as const) {
      // ★`style={styles.X}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만 배율을
      //   안 따라가 혼자 잘린다.
      expect(
        code.match(new RegExp(String.raw`style=\{styles\.${style}(?![A-Za-z0-9_])\}`, 'g')) ?? [],
      ).toHaveLength(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${style}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(1);
      for (const a of arrays) expect(a).toContain(wires[style]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of ['unknownText', 'errorText', 'hintText', 'doneText'] as const) {
      const decl = code.match(new RegExp(String.raw`\n {2}${name}: \{[^}]*\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
      // ★글자 크기는 칸마다 다르다 — `hintText` 만 12 다★
      expect(decl![0]).toContain(`fontSize: ${FS[name]}`);
    }
  });

  it('★`doneText` 에는 서버 문장이 안 실린다 — 글귀가 `PASSWORD_CHANGED_TEXT` 하나다★', () => {
    expect(PASSWORD_CHANGED_TEXT.length).toBe(13);
    expect(WRAP_LINES.done[145]).toBe(1);
    const code = src(SCREEN);
    // 그 자리에 실리는 값은 이 상수 하나다 — 서버 문장이 들어올 길이 없다.
    expect(code).toContain('setDoneNote(PASSWORD_CHANGED_TEXT)');
    // 나머지 호출은 빈 문자열로 지우는 초기화뿐이다.
    const emptied = code.match(/setDoneNote\(''\)/g) ?? [];
    expect(emptied).toHaveLength(1);
    expect(code.match(/setDoneNote\(/g) ?? []).toHaveLength(2);
  });

  it('★`hintText` 글귀도 저장소 정본 한 벌이다 — 화면에 붙박이로 적혀 있다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('현재 비밀번호 확인 후 변경합니다.');
    expect('현재 비밀번호 확인 후 변경합니다.'.length).toBe(19);
    expect(WRAP_LINES.hint[145]).toBe(1);
  });

  it('★★이 화면 StyleSheet 의 맨 `lineHeight` 가 이제 **0건** 이다★★', () => {
    // 하나라도 남으면 그 줄만 배율을 안 따라가 혼자 잘린다.
    expect(src(SCREEN).match(/lineHeight: \d+/g) ?? []).toHaveLength(0);
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭 셈의 조상이 다르다', () => {
    const code = src(SCREEN);
    for (const w of [
      'PASSWORD_RESET_NOTE_LINE_HEIGHTS',
      'ALERT_CHANNEL_HINT_LINE_HEIGHTS',
      'NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS',
      'ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS',
    ]) {
      expect(code).not.toContain(w);
    }
  });
});

describe('★폭 336·310px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('두 스타일에는 제 몸의 `paddingHorizontal` 이 없다 — 폭이 더 깎이지 않는다', () => {
    const code = src(SCREEN);
    for (const name of ['unknownText', 'errorText'] as const) {
      const decl = code.match(new RegExp(`\\n {2}${name}: \\{[^}]*\\}`));
      expect(decl).not.toBeNull();
      expect(decl![0]).not.toContain('paddingHorizontal');
    }
  });

  it('ScrollView `container` 의 좌우 여백은 `Spacing.lg`(12) 다 — 360 − 24 = 336', () => {
    const container = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(container).not.toBeNull();
    expect(container![0]).toContain('paddingHorizontal: Spacing.lg');
    // 세로 여백만 더 있어도 폭은 안 깎이지만, `padding:` 통짜가 생기면 셈이 달라진다.
    expect(container![0]).not.toMatch(/[^a-zA-Z]padding:/);
  });

  it('`unknownBox` 는 테두리 1 · 안쪽 통짜 12 다 — 336 − 2 − 24 = 310', () => {
    const box = src(SCREEN).match(/\n {2}unknownBox: \{[^}]*\}/);
    expect(box).not.toBeNull();
    expect(box![0]).toContain('borderWidth: 1');
    // ★이웃 화면은 `paddingHorizontal: 12` 였다 — 이쪽은 통짜 `padding` 이다★
    expect(box![0]).toMatch(/\n\s+padding: 12,/);
  });

  it('`errorText` 는 상자 밖 직계다 — 336 에서 더 깎이지 않는다', () => {
    const code = src(SCREEN);
    // 실패 줄은 `unknownBox` 안이 아니다 — 상자 블록은 `unknownText` 하나만 감싼다.
    const box = code.match(/<View style=\{styles\.unknownBox\}>[\s\S]*?<\/View>/);
    expect(box).not.toBeNull();
    expect(box![0]).not.toContain('errorText');
    expect(box![0]).toContain('unknownText');
  });
});
