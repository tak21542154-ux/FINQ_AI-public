import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_CHECK_NOTE_LINE_HEIGHTS } from './scheduledCheckNoteLineHeight';
import { SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS } from './scheduledRunningNoteLineHeight';
import { EXIT_PNL_UNCONFIRMED_NOTE, exitPnlUnconfirmedNote } from './scheduledExitPending';
import { enginePulseText } from './enginePulse';

/**
 * ★큰글씨 고객의 예약매매 카드에서 「점검 진단」 두 줄이 붙는다★
 *
 * 이 두 줄은 **서버가 문장을 만들어 보내고 화면이 그대로 찍는** 자리다 — 엔진이
 * 30초마다 평가하고 아무 일도 안 하고 끝날 때 «왜 아직 안 샀나» 에 답하는 유일한
 * 자리이고(`_record_check`), 그래서 이 화면에서 **가장 긴 문장**이 선다(200자까지).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 두 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀를
 *      **실제 판정 함수·화면 소스**에서 받아 길이로 못 박는다.
 *   ⑶ **그 두 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 두 자리 다 `FontSize.xxs`(= 10) 다 — `constants/colors.ts`. */
const FS_XXS = 10;

const SCREEN = 'app/(tabs)/scheduled.tsx';
/** 두 자리 — 키 · JSX 배선 이름. StyleSheet 이름은 둘이 `checkNoteText` 하나다. */
const SITES = [
  { key: 'checkNote', wire: 'checkNoteLH' },
  { key: 'exitUnconfirmed', wire: 'exitUnconfirmedLH' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('점검 진단 두 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 둘이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS).toEqual({
      checkNote: 15,
      exitUnconfirmed: 15,
    });
  });

  it('`FontSize.xxs` 가 10 이라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    const theme = src('constants/colors.ts');
    expect(theme).toContain('xxs: 10');
    const code = src(SCREEN);
    expect(code).toContain('checkNoteText: { color: Colors.textMuted, fontSize: FontSize.xxs }');
  });

  it('배율 1(기본)에서는 둘 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        SCHEDULED_CHECK_NOTE_LINE_HEIGHTS[s.key] / FS_XXS,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    for (const s of SITES) {
      const ratio = SCHEDULED_CHECK_NOTE_LINE_HEIGHTS[s.key] / (FS_XXS * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
      expect(ratio, s.key).toBeLessThan(1.04);
    }
  });

  it('116% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote;
    expect(lh / (FS_XXS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS_XXS * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('이 둘은 이웃한 fs 11 자리보다 글자가 작다 — 값을 그쪽에 묶지 않았다', () => {
    expect(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote).not.toBe(
      SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.nxtOk,
    );
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (FS_XXS * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = SCHEDULED_CHECK_NOTE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
      expect(scaledLineHeight(lh, 0.85), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭이 **둘이 다르다**(섞지 않는다) ::
   *   ⓐ `checkNote` **296px**(360 − `itemCard` margin 12×2 − `itemCard` padding 12×2
   *      − `checkNoteBox` padding 8×2) · ⓑ `exitUnconfirmed` **312px**(`itemCard` 직속).
   * 145%(fs 14.5)에서 한 줄에 들어가는 한글은 296px ≈ 19자 · 312px ≈ 20자다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_296_145 = 19;
  const KO_PER_LINE_312_145 = 20;

  it('🔍 줄에 붙는 꼬리 둘이 그대로 있다 — 서버 문장 뒤에 이어 붙어 줄을 늘린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('부터 같은 상태)');
    const pulse = enginePulseText(12);
    expect(pulse?.stale).toBe(false);
    expect(pulse?.text).toBe('엔진 정상 12초 전 확인');
  });

  it('가장 흔한 🔍 문장은 100% 에서도 두 줄, 130% 부터 세 줄이다 — 「왜 아직 안 샀나」 를 말하는 자리다', () => {
    // 서버가 만드는 문장이다(`scheduled_strategy_engine._record_check` 호출부).
    const server = '진입 조건 대기 중 — 현재가 70,000.00 / 조건 진입 ≤ 50,000';
    const whole = `🔍 ${server}  (13:41부터 같은 상태)  · ${enginePulseText(12)!.text}`;
    // 80자 · 296px 에서 100% 2줄 · 130%부터 3줄.
    expect(whole.length).toBeGreaterThan(KO_PER_LINE_296_145 * 2);
  });

  it('가장 짧은 축의 🔍 문장도 145% 에서는 두 줄이다 — 한 줄뿐인 회가 없다', () => {
    // `_record_check(strategy.id, "시세를 가져오지 못해 이번 점검을 건너뛰었습니다.", …)`
    const whole = '🔍 시세를 가져오지 못해 이번 점검을 건너뛰었습니다.';
    expect(whole.length).toBeGreaterThan(KO_PER_LINE_296_145);
  });

  it('⚠ 청산 미확정 줄은 115% 부터 두 줄이다 — [실현손익] 이 아직 확정이 아니라는 단서다', () => {
    const note = exitPnlUnconfirmedNote(false);
    expect(note).toBe(EXIT_PNL_UNCONFIRMED_NOTE);
    // 38자 · 312px 에서 100% 1줄이지만 115% 부터 2줄이다.
    expect(`⚠ ${note}`.length).toBeGreaterThan(KO_PER_LINE_312_145);
  });

  it('확정된 회에는 그 줄이 아예 안 선다 — 없던 줄을 만들지 않았다', () => {
    expect(exitPnlUnconfirmedNote(true)).toBeNull();
    expect(exitPnlUnconfirmedNote(undefined)).toBeNull();
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledCheckNoteLineHeight');
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    // ★선언이 한 줄짜리다★ 들여쓰기 두 칸으로 시작해 그 줄 끝까지만 본다(폰 소스는 CRLF 가 섞여 있다).
    const hit = code.match(/^ {2}checkNoteText: \{[^\r\n]*$/m);
    expect(hit).not.toBeNull();
    expect(hit![0]).not.toContain('lineHeight');
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다 — `checkNoteText` 쓰는 자리가 전부 배선을 탄다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.checkNoteText}');
    // ★개수를 못 박지 않는다★ 이 시험이 재는 것은 ⟪배선 안 탄 단독 사용이 0곳⟫ 이라는
    //   사실이다. 줄이 하나 늘 때마다 수를 고치게 하면, 잣대가 ⟪배선⟫ 대신 ⟪개수⟫ 를
    //   지키게 되고 늘린 회차가 수만 고치고 지나간다. 그래서 ★쓰는 자리마다★ 바로
    //   뒤에 줄높이 배선이 붙어 있는지 센다(지금은 「확인 중」·미확정 청산·절반매도(✂)·
    //   절반익절 예고(✂) 네 자리 — 뒤 셋이 같은 `exitUnconfirmedLH` 를 탄다).
    const uses = (code.match(/styles\.checkNoteText/g) ?? []).length;
    expect(uses).toBeGreaterThanOrEqual(3);
    const wired = (code.match(/styles\.checkNoteText,\s*(?:checkNoteLH|exitUnconfirmedLH)\b/g) ?? []).length;
    expect(wired).toBe(uses);
    expect(code).toContain('style={[styles.checkNoteText, checkNoteLH]}');
    expect(code).toContain('style={[styles.checkNoteText, exitUnconfirmedLH, { color: Colors.warning }]}');
  });

  it('앞 조각이 고친 세 줄 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    for (const k of ['waitBanner', 'sumNote', 'nxtOk']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });
});
