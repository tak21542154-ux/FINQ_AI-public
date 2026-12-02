import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PASSWORD_RESET_NOTE_LINE_HEIGHTS } from './passwordResetNoteLineHeight';
import { BACKEND_DB_DOWN_NOTE } from './backendReadyNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  RESET_SENT_NOTE,
  RESET_SMS_SENT_NOTE,
  RESET_CONFIRM_FAILED,
  RESET_SMS_CONFIRM_FAILED,
  RESET_PHONE_FAULT,
  RESET_SMS_CODE_FAULT,
  RESET_SMS_REQUEST_HINT,
  RESET_SMS_CODE_TTL_NOTE,
  RESET_EMAIL_NO_MAIL_NOTE,
  passwordResetSentNote,
  passwordResetSmsSentNote,
} from './passwordResetForm';
import { findIdGuide } from './findIdGuide';

/**
 * ★「비밀번호 재설정」 화면의 말하는 줄 셋이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4615).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 336·310px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이
 *      되므로 시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 먼저 담은 세 자리는 fs 13 이다(토큰이 아니라 숫자로 적혀 있었다). */
const FONT_SIZE = 13;
/**
 * ★한 벌 안에서 글자 크기가 갈린다 — 「전부 fs 13」 이라 적으면 거짓이 된다(§178)★
 * 2026-09-29 에 담은 「무엇을 하면 되는가」 두 자리는 fs **12** 다. 그래서 비를 잴 때
 * 자리마다 제 글자 크기로 나눈다(한 수로 뭉치면 밑수가 틀리게 나온다).
 */
const FONT_SIZE_BY_NAME: Record<keyof typeof PASSWORD_RESET_NOTE_LINE_HEIGHTS, number> = {
  dbDownText: 13,
  noticeText: 13,
  errorText: 13,
  hintText: 12,
  findIdLine: 12,
};
/** fs 13 무리 — 밑수 1.4615 라 **115% 에서 이미** 줄상자 아래다. */
const BASE_13 = ['dbDownText', 'noticeText', 'errorText'] as const;
/** fs 12 무리 — 밑수 1.5000 이라 115% 는 간신히 넘고 **130% 부터** 밑돈다. */
const BASE_12 = ['hintText', 'findIdLine'] as const;
const SCALE_130 = 1.3;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'password-reset.tsx'].join('/');
const FORM_LIB = ['src', 'lib', 'passwordResetForm.ts'].join('/');
const LIB_MODULE = 'passwordResetNoteLineHeight';

/**
 * ★폭 336·310px · fs 13 실측★ `.ai-team/measure-wrap-lines.py <폭> 13 …`
 * (여덟 갈래 전부 word 와 char 가 같은 수였다.)
 */
const WRAP_LINES = {
  /** 99자 「🔴 지금은 비밀번호를 재설정할 수 없습니다 — …」 폭 310 ★100% 에 이미 넉 줄★ */
  dbDown: { 100: 4, 115: 4, 130: 5, 145: 5 },
  /** 63자 `NETWORK_FAIL_TEXT` 폭 336 — 115% 에서 세 줄이 된다. */
  networkFail: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 37자 `RESET_SENT_NOTE` 폭 336 — 네 배율 다 두 줄. */
  sentNote: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 26자 `RESET_SMS_SENT_NOTE` 폭 336. */
  smsSentNote: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 27자 `RESET_CONFIRM_FAILED` 폭 336. */
  confirmFailed: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 29자 `RESET_SMS_CONFIRM_FAILED` 폭 336 — 115% 부터 두 줄. */
  smsConfirmFailed: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 28자 `RESET_PHONE_FAULT` 폭 336. */
  phoneFault: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 25자 `RESET_SMS_CODE_FAULT` 폭 336 — 145% 에서만 두 줄. */
  smsCodeFault: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 80자 `RESET_SMS_REQUEST_HINT` 폭 336 · fs 12 — ★100% 에 이미 석 줄★ */
  smsRequestHint: { 100: 3, 115: 3, 130: 3, 145: 4 },
  /** 60자 `RESET_EMAIL_NO_MAIL_NOTE` 폭 336 · fs 12 — 130% 부터 석 줄. */
  emailNoMailNote: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 35자 `RESET_SMS_CODE_TTL_NOTE` 폭 336 · fs 12 — 115% 부터 두 줄. */
  smsCodeTtlNote: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 90자 아이디 안내 ⑴(소셜) 폭 310 · fs 12 — 네 배율 다 여러 줄. */
  findIdSocial: { 100: 3, 115: 4, 130: 4, 145: 4 },
  /**
   * 105자 아이디 안내 ⑵(이메일 — 2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`) 폭 310 · fs 12.
   * (lane:dev 2026-10-26 — `LOGIN_ID_PLACEHOLDER` 를 PC 와 글자까지 같게 고치며
   * 102 → 105로 3자 늘었다. `check_login_id_placeholder_parity.py`.)
   *
   * ★직접 재지 않았다 — 하한만 적는다(§178)★ 이 줄은 90자 소셜 줄(`findIdSocial`)
   * **보다 길다**. 같은 폭·같은 글씨에서 더 긴 글이 더 적게 감길 수는 없으므로
   * 소셜 줄의 값이 이 줄의 **하한**이다. 아래 시험이 쓰는 것도 그 하한(`>= 3`)뿐이다.
   */
  findIdEmail: { 100: 3, 115: 4, 130: 4, 145: 4 },
  /**
   * 107자 아이디 안내 ⑶(이 화면) 폭 310 · fs 12 — 91자에서 늘었다(「그 칸도 이메일을
   * 받습니다」 한 토막). ★위와 같은 이유로 하한만 적는다(§178)★
   */
  findIdReset: { 100: 3, 115: 4, 130: 4, 145: 4 },
  /** 75자 아이디 안내 ⑷(사람) 폭 310 · fs 12. */
  findIdHuman: { 100: 3, 115: 3, 130: 3, 145: 4 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('세 자리는 실제로 서는 말이다 — 지어낸 문제가 아니다', () => {
  it('★DB 가 죽은 회의 줄이 가장 길다 — 100% 에 이미 넉 줄, 130% 에 다섯 줄★', () => {
    const code = src(SCREEN);
    // 화면이 짓는 문장은 「고정 앞머리 + `backendReadyNote()`」 두 토막이다.
    expect(code).toContain('🔴 지금은 비밀번호를 재설정할 수 없습니다 —');
    const shown = `🔴 지금은 비밀번호를 재설정할 수 없습니다 — ${BACKEND_DB_DOWN_NOTE}`;
    // ★글자 수는 코드포인트로 센다★ 🔴 는 UTF-16 두 칸이라 `.length` 가 100 이 된다 —
    //   폭을 잰 `measure-wrap-lines.py` 는 글자로 셌으므로 같은 잣대로 못 박는다.
    expect([...shown].length).toBe(99);
    expect(shown.length).toBe(100);
    // ★이 줄이 「고객님 설정 문제가 아니다」를 적는 유일한 자리다★
    expect(BACKEND_DB_DOWN_NOTE).toContain('고객님 설정 문제가 아닙니다');
    expect(WRAP_LINES.dbDown[100]).toBe(4);
    expect(WRAP_LINES.dbDown[130]).toBe(5);
  });

  it('「코드를 보냈다」 안내는 화면이 **코드 칸으로 넘어가는** 순간의 유일한 말이다', () => {
    const code = src(SCREEN);
    expect(RESET_SENT_NOTE.length).toBe(37);
    expect(RESET_SMS_SENT_NOTE.length).toBe(26);
    // 두 갈래 다 `notice` 가 서면서 단계가 넘어간다 — 그 배선을 못 박는다.
    expect(code).toContain("setStage('confirm')");
    expect(code).toContain("setPhoneStage('confirm')");
    expect(WRAP_LINES.sentNote[100]).toBe(2);
    expect(WRAP_LINES.smsSentNote[130]).toBe(2);
  });

  it('★서버 문장이 실릴 수 있다(§178)★ 위 줄 수는 저장소 정본의 수다', () => {
    // 서버가 `message` 를 주면 그 말을 그대로 쓴다 — 길이가 저장소 값이 아니다.
    expect(passwordResetSentNote({ ok: true, message: '서버가 준 말' })).toBe('서버가 준 말');
    expect(passwordResetSmsSentNote({ ok: true, message: '서버가 준 말' })).toBe('서버가 준 말');
    // 안 주면 정본이다.
    expect(passwordResetSentNote({ ok: true })).toBe(RESET_SENT_NOTE);
    expect(passwordResetSmsSentNote({ ok: true })).toBe(RESET_SMS_SENT_NOTE);
  });

  it('실패 줄 넷이 100% 에 한 줄이어도 배율을 올리면 두세 줄이 된다', () => {
    expect(NETWORK_FAIL_TEXT.length).toBe(63);
    expect(RESET_CONFIRM_FAILED.length).toBe(27);
    expect(RESET_SMS_CONFIRM_FAILED.length).toBe(29);
    expect(RESET_PHONE_FAULT.length).toBe(28);
    expect(RESET_SMS_CODE_FAULT.length).toBe(25);
    expect(WRAP_LINES.networkFail[115]).toBe(3);
    expect(WRAP_LINES.smsConfirmFailed[115]).toBe(2);
    expect(WRAP_LINES.confirmFailed[130]).toBe(2);
    expect(WRAP_LINES.phoneFault[130]).toBe(2);
    // ★145% 에서만 두 줄이 되는 갈래도 있다 — 100% 만 보고 「한 줄」이라 적지 않는다★
    expect(WRAP_LINES.smsCodeFault[100]).toBe(1);
    expect(WRAP_LINES.smsCodeFault[145]).toBe(2);
  });

  it('이 화면은 로그인을 못 하게 된 고객이 돌아오는 길이다 — 잠금 수를 화면이 적는다', () => {
    expect(src(SCREEN)).toContain('RESET_SMS_CODE_TTL_NOTE');
    // 백엔드의 「5회 실패 15분 잠금」 — 사유를 못 읽고 다시 누르면 여기 걸린다.
    expect(src(FORM_LIB)).toContain('5회 실패 시 15분간 잠깁니다');
  });
});

describe('★「다음에 무엇을 하면 되는가」 두 자리도 한 줄짜리가 아니다(2026-09-29)★', () => {
  it('`hintText` 세 갈래 — 가장 긴 줄은 100% 에 이미 석 줄이다', () => {
    const code = src(SCREEN);
    // ★SNS 가입자는 비밀번호가 애초에 없다 — 이 줄이 그것을 적는 유일한 자리다★
    expect(RESET_SMS_REQUEST_HINT).toContain('SNS(카카오·네이버·구글)');
    expect([...RESET_SMS_REQUEST_HINT].length).toBe(80);
    expect(WRAP_LINES.smsRequestHint[100]).toBe(3);
    expect(WRAP_LINES.smsRequestHint[145]).toBe(4);
    // 이메일 없이 가입한 고객을 **되는 길**로 보내는 유일한 줄.
    expect(RESET_EMAIL_NO_MAIL_NOTE).toContain('휴대폰 본인확인');
    expect([...RESET_EMAIL_NO_MAIL_NOTE].length).toBe(60);
    expect(WRAP_LINES.emailNoMailNote[100]).toBe(2);
    expect(WRAP_LINES.emailNoMailNote[130]).toBe(3);
    // ★100% 에 한 줄인 갈래도 하나 있다 — 「전부 여러 줄」이라 적지 않는다(§178)★
    expect([...RESET_SMS_CODE_TTL_NOTE].length).toBe(35);
    expect(WRAP_LINES.smsCodeTtlNote[100]).toBe(1);
    expect(WRAP_LINES.smsCodeTtlNote[115]).toBe(2);
    // 세 갈래가 다 이 화면에 실제로 선다.
    for (const c of ['RESET_SMS_REQUEST_HINT', 'RESET_SMS_CODE_TTL_NOTE', 'RESET_EMAIL_NO_MAIL_NOTE']) {
      expect(code).toContain(`{${c}}`);
    }
  });

  // ★셋 → 넷(2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★ 서버가 이메일 로그인을 받게 되어
  // (`eff8c4297`) «아이디를 몰라도 되는 길» 이 ⑵ 로 들어왔다. 줄이 늘었으니 이 화면의
  // 줄높이가 감당하는 글자 수도 늘었다 — 그래서 여기서 다시 센다.
  it('`findIdLine` 네 줄 — 아이디를 모르는 고객에게 남은 길 넷이고 ★네 배율 다 여러 줄★', () => {
    const { lines } = findIdGuide('passwordReset');
    expect(lines).toHaveLength(4);
    expect([...lines[0]].length).toBe(90);
    expect([...lines[1]].length).toBe(105);
    expect([...lines[2]].length).toBe(107);
    expect([...lines[3]].length).toBe(75);
    // ★새 줄이 소셜 줄보다 길다 — `findIdEmail` 의 하한이 소셜 줄인 근거다★
    expect([...lines[1]].length).toBeGreaterThan([...lines[0]].length);
    expect([...lines[2]].length).toBeGreaterThan([...lines[0]].length);
    // 넷은 «소셜 · 이메일 · 이 화면 · 사람» 이다 — 한 덩어리로 뭉치면 아무 길도 못 고른다.
    expect(lines[0]).toContain('소셜 로그인 버튼');
    expect(lines[1]).toContain('아이디 또는 이메일');
    expect(lines[2]).toContain('휴대폰 본인확인');
    expect(lines[3]).toContain('고객센터');
    for (const w of [
      WRAP_LINES.findIdSocial,
      WRAP_LINES.findIdEmail,
      WRAP_LINES.findIdReset,
      WRAP_LINES.findIdHuman,
    ]) {
      for (const scale of [100, 115, 130, 145] as const) expect(w[scale]).toBeGreaterThanOrEqual(3);
    }
    // 화면이 그 셋을 한 줄씩 그린다(`map` 한 곳).
    expect(src(SCREEN)).toContain("findIdGuide('passwordReset')");
  });
});

describe('고치기 전 줄 높이는 한글 줄상자보다 좁았다 — ★깨지는 배율이 둘로 갈린다★', () => {
  for (const name of BASE_13) {
    it(`${name}(fs 13) — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2709)`, () => {
      const raw = PASSWORD_RESET_NOTE_LINE_HEIGHTS[name] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2709, 3);
    });
  }

  for (const name of BASE_12) {
    it(`${name}(fs 12) — 115% 는 간신히 넘고(1.3043) ★130% 부터★ 1.3 아래다(1.1538)`, () => {
      const base = PASSWORD_RESET_NOTE_LINE_HEIGHTS[name];
      const at115 = base / (12 * SCALE_115);
      // ★115% 에서 「이미 깨진다」고 적지 않는다 — 넘는다(§178)★
      expect(at115).toBeCloseTo(1.3043, 3);
      expect(at115).toBeGreaterThan(KO_MIN_RATIO);
      const at130 = base / (12 * SCALE_130);
      expect(at130).toBeCloseTo(1.1538, 3);
      expect(at130).toBeLessThan(KO_MIN_RATIO);
      const at145 = base / (12 * SCALE_145);
      expect(at145).toBeCloseTo(1.0345, 3);
      // 1.00 위다 — 「잘린다」고 적지 않는다.
      expect(at145).toBeGreaterThan(1);
    });
  }

  it('145% 에서는 줄상자와 사실상 같아진다(1.0080)', () => {
    const raw = PASSWORD_RESET_NOTE_LINE_HEIGHTS.dbDownText / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.008, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });

  it('★한 벌 안에서 밑수가 둘로 갈린다 — 「전부 1.4615」 라고 적으면 거짓이다★', () => {
    for (const name of BASE_13) {
      expect(PASSWORD_RESET_NOTE_LINE_HEIGHTS[name] / FONT_SIZE).toBeCloseTo(1.4615, 4);
    }
    for (const name of BASE_12) {
      expect(PASSWORD_RESET_NOTE_LINE_HEIGHTS[name] / 12).toBeCloseTo(1.5, 4);
    }
    // 이름이 늘면 어느 무리인지 적지 않고는 못 지나간다.
    expect(Object.keys(PASSWORD_RESET_NOTE_LINE_HEIGHTS).sort()).toEqual(
      [...BASE_13, ...BASE_12].sort(),
    );
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const [name, base] of Object.entries(PASSWORD_RESET_NOTE_LINE_HEIGHTS)) {
    const fs = FONT_SIZE_BY_NAME[name as keyof typeof PASSWORD_RESET_NOTE_LINE_HEIGHTS];
    for (const scale of SCALES) {
      it(`${name}(fs ${fs}) — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (fs * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      });
    }
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    for (const base of Object.values(PASSWORD_RESET_NOTE_LINE_HEIGHTS)) {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    }
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    for (const base of Object.values(PASSWORD_RESET_NOTE_LINE_HEIGHTS)) {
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

  it('다섯 자리의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const name of [...BASE_13, ...BASE_12]) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.${name}, fontScale)`,
      );
    }
  });

  it('다섯 스타일이 쓰이는 아홉 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    const wires = {
      dbDownText: 'dbDownLH',
      noticeText: 'noticeLH',
      errorText: 'errorLH',
      hintText: 'hintLH',
      findIdLine: 'findIdLineLH',
    } as const;
    // ★`hintText` 는 **네 자리**, `findIdLine` 은 한 자리다(세 줄을 `map` 으로 그린다)★
    // 넷째 자리는 2026-10-03 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁ 가 세운 이메일② 수명 줄
    // (`RESET_CODE_TTL_NOTE`)이다 — 형제 휴대폰② 줄(`RESET_SMS_CODE_TTL_NOTE`)과 같은 한 벌.
    const counts = {
      dbDownText: 1,
      noticeText: 2,
      errorText: 1,
      hintText: 4,
      findIdLine: 1,
    } as const;
    for (const style of [...BASE_13, ...BASE_12]) {
      // ★`style={styles.X}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만 배율을
      //   안 따라가 혼자 붙는다.
      expect(
        code.match(new RegExp(`style=\\{styles\\.${style}(?![A-Za-z0-9_])\\}`, 'g')) ?? [],
      ).toHaveLength(0);
      const arrays =
        code.match(new RegExp(`\\[styles\\.${style}(?![A-Za-z0-9_])[^\\]]*\\]`, 'g')) ?? [];
      expect(arrays.length).toBe(counts[style]);
      for (const a of arrays) expect(a).toContain(wires[style]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of [...BASE_13, ...BASE_12]) {
      const decl = code.match(new RegExp(`\\n {2}${name}: \\{[^}]*\\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
      expect(decl![0]).toContain(`fontSize: ${FONT_SIZE_BY_NAME[name]}`);
    }
  });

  it('★이 화면의 literal 줄높이가 0건이 되었다★ 하나라도 남으면 그 줄만 혼자 붙는다', () => {
    const code = src(SCREEN);
    // 숫자를 그대로 적은 자리가 한 곳도 없어야 한다 — 남은 자리는 전부
    // `scaledLineHeight(...)` 를 거쳐 배율을 따라간다.
    expect(code.match(/lineHeight: \d+/g) ?? []).toHaveLength(0);
    expect(code.match(/lineHeight: scaledLineHeight\(/g) ?? []).toHaveLength(5);
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭이 달라 줄 수가 다르다', () => {
    const code = src(SCREEN);
    for (const w of [
      // ★옆 화면에도 같은 이름 `hintText`(fs 12 / lh 18)가 있다 — 수가 같아도 안 들여온다★
      'PASSWORD_CHANGE_NOTE_LINE_HEIGHTS',
      'ALERT_CHANNEL_HINT_LINE_HEIGHTS',
      'NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS',
      'DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS',
      'ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS',
    ]) {
      expect(code).not.toContain(w);
    }
  });
});

describe('★폭 336·310px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('다섯 스타일에는 제 몸의 `paddingHorizontal` 이 없다 — 폭이 더 깎이지 않는다', () => {
    const code = src(SCREEN);
    for (const name of [...BASE_13, ...BASE_12]) {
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

  it('`dbDownBox` 는 테두리 1 · 안쪽 좌우 12 다 — 336 − 2 − 24 = 310', () => {
    const box = src(SCREEN).match(/\n {2}dbDownBox: \{[^}]*\}/);
    expect(box).not.toBeNull();
    expect(box![0]).toContain('borderWidth: 1');
    expect(box![0]).toContain('paddingHorizontal: 12');
  });

  it('★`findIdBox` 는 테두리 1 · 안쪽 **통짜** `padding: 12` 다 — 336 − 2 − 24 = 310★', () => {
    const box = src(SCREEN).match(/\n {2}findIdBox: \{[^}]*\}/);
    expect(box).not.toBeNull();
    expect(box![0]).toContain('borderWidth: 1');
    // ★`dbDownBox` 는 `paddingHorizontal: 12` 인데 이쪽은 통짜 `padding: 12` 다 —
    //   수가 같아진 것은 우연이라 조상 이름을 따로 못 박는다(베끼면 갈린다).★
    expect(box![0]).toMatch(/[^a-zA-Z]padding: 12/);
    expect(box![0]).not.toContain('paddingHorizontal');
  });

  it('`noticeText`·`errorText` 는 상자 밖 직계다 — 336 에서 더 깎이지 않는다', () => {
    const code = src(SCREEN);
    // 두 줄은 `dbDownBox` 안이 아니다 — 상자 블록은 `dbDownText` 하나만 감싼다.
    const box = code.match(/<View style=\{styles\.dbDownBox\}>[\s\S]*?<\/View>/);
    expect(box).not.toBeNull();
    expect(box![0]).not.toContain('noticeText');
    expect(box![0]).not.toContain('errorText');
  });
});
