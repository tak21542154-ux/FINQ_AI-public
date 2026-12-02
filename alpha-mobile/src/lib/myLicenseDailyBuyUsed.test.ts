/**
 * ★폰 「설정 → 내 라이선스」가 ⟪오늘 얼마 썼고 얼마 남았는가⟫ 를 말하는지 잰다 (2026-10-09)★
 *
 * ★고객이 겪던 일★ 폰의 등록 전 경고(`lib/strategyOrderLimitNote`)는 「오늘 이미
 * 매수에 N원을 썼으므로 …」 까지 말한 뒤 마지막 문장으로 ★「한도는 「설정 → 내
 * 라이선스」에서 볼 수 있습니다.」★ 라고 이 화면을 가리킨다. 그런데 이 화면은 한도
 * 네 줄만 그렸고 `used_today` 는 ★grep 0건★ 이었다 — 「일일 매수 한도 초과」로 막힌
 * 고객이 그 문장이 가리킨 자리로 와도 ⟪남은 금액⟫ 이 0글자라, 금액을 줄여 다시
 * 걸지 내일로 미룰지를 정할 근거가 없었다. PC 는 `47bc8a1b8` 에서 고쳤고 폰만
 * 남아 있었다.
 *
 * ★§178★ 서버가 안 준 칸은 줄을 만들지 않는다. `null` 은 «못 쟀다» 이고
 * `0` 은 «오늘 0원 썼다» 는 사실이다 — 둘을 섞지 않는다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  licenseDailyBuyUsedNote,
  LICENSE_DAILY_BUY_SCOPE_NOTE,
  type LicenseOrderLimitsHolder,
} from './myLicenseOrderLimits';
import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote';

/** 서버(`account.py` 의 `limits.order_limits`)가 실제로 보내는 꼴. */
const holder = (
  orderLimits: Record<string, unknown> | null | undefined,
): LicenseOrderLimitsHolder => ({ order_limits: orderLimits as never });

/** 체험판 한도(`middleware/order_validator.DEFAULT_LIMITS['trial']`) 그대로. */
const trial = (extra: Record<string, unknown> = {}) =>
  holder({ per_stock: 500_000, daily: 1_000_000, max_stocks: 3, daily_loss: 100_000, ...extra });

describe('licenseDailyBuyUsedNote — 오늘 쓴 금액과 남은 금액', () => {
  it('오늘 80만원을 썼으면 남은 20만원을 적는다', () => {
    expect(licenseDailyBuyUsedNote(trial({ used_today: 800_000 }))).toBe(
      '오늘 이미 매수에 800,000원을 썼습니다 — 남은 일일 매수 한도는 200,000원입니다. '
      + `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`,
    );
  });

  it('오늘 0원이면 ⟪못 쟀다⟫ 가 아니라 ⟪0원 썼다⟫ 로 말하고 한도를 그대로 남긴다', () => {
    expect(licenseDailyBuyUsedNote(trial({ used_today: 0 }))).toBe(
      '오늘 아직 매수에 쓴 금액이 없습니다 — 남은 일일 매수 한도는 1,000,000원입니다. '
      + `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`,
    );
  });

  it('한도를 다 썼으면 남은 금액을 0원으로 적고 ★엔진이 막는 그 낱말★ 을 쓴다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_000_000 }));
    expect(note).toContain('남은 일일 매수 한도는 0원이라');
    expect(note).toContain(`「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다`);
  });

  it('★이미 넘긴 회를 음수로 적지 않는다★', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_500_000 })) ?? '';
    expect(note).toContain('오늘 이미 매수에 1,500,000원을 썼습니다');
    expect(note).toContain('남은 일일 매수 한도는 0원이라');
    expect(note).not.toContain('-');
  });

  it('남은 금액은 ★서버가 준 두 수로만★ 뺀다 — 등급이 바뀌면 그대로 따라간다', () => {
    const note = licenseDailyBuyUsedNote(
      holder({ per_stock: 5_000_000, daily: 10_000_000, used_today: 2_500_000 }),
    );
    expect(note).toContain('남은 일일 매수 한도는 7,500,000원입니다');
  });
});

describe('licenseDailyBuyUsedNote — 모르면 아무 말도 하지 않는다(§178)', () => {
  it('`used_today` 칸이 없는 낡은 백엔드는 0픽셀', () => {
    expect(licenseDailyBuyUsedNote(trial())).toBeNull();
  });

  it('`used_today: null`(못 쟀다)은 0픽셀 — 0 으로 채우지 않는다', () => {
    expect(licenseDailyBuyUsedNote(trial({ used_today: null }))).toBeNull();
  });

  it('수가 아닌 값·음수·NaN·Infinity 는 0픽셀', () => {
    for (const bad of ['800000', -1, Number.NaN, Number.POSITIVE_INFINITY, {}, []]) {
      expect(licenseDailyBuyUsedNote(trial({ used_today: bad }))).toBeNull();
    }
  });

  it('`daily` 를 모르거나 0 이하면 0픽셀 — 분모 없이 ⟪남은 금액⟫ 을 말할 수 없다', () => {
    expect(licenseDailyBuyUsedNote(holder({ used_today: 800_000 }))).toBeNull();
    expect(licenseDailyBuyUsedNote(holder({ daily: 0, used_today: 0 }))).toBeNull();
    expect(licenseDailyBuyUsedNote(holder({ daily: null, used_today: 0 }))).toBeNull();
    expect(licenseDailyBuyUsedNote(holder({ daily: -1, used_today: 0 }))).toBeNull();
  });

  it('`order_limits` 자체가 없거나 응답이 없으면 0픽셀', () => {
    expect(licenseDailyBuyUsedNote(holder(null))).toBeNull();
    expect(licenseDailyBuyUsedNote(holder(undefined))).toBeNull();
    expect(licenseDailyBuyUsedNote(null)).toBeNull();
    expect(licenseDailyBuyUsedNote(undefined)).toBeNull();
  });
});

/**
 * ★그 판정을 화면이 실제로 부르는가 — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다★
 * 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로 넘기지
 * 않고 던진다(§178 — 이 화면 `myLicenseOrderLimits.test.ts` 가 쓰는 같은 규율).
 */
const SCREEN = ['app', 'my-license.tsx'].join('/');
const LIB = ['src', 'lib', 'myLicenseOrderLimits.ts'].join('/');

function src(rel: string): string {
  const path = resolve(__dirname, '..', '..', rel);
  if (!existsSync(path)) throw new Error(`소스를 못 찾았다: ${rel}`);
  return readFileSync(path, 'utf8');
}

describe('화면 배선 — 그 줄이 ⟪주문 한도⟫ 상자 안에 실제로 선다', () => {
  it('이 판정을 부르고 그 결과만 그린다(화면이 제 나름대로 셈하지 않는다)', () => {
    const code = src(SCREEN);
    expect(code).toContain('const dailyBuyUsedNote = licenseDailyBuyUsedNote(lic.limits)');
    expect(code).toContain('{dailyBuyUsedNote}');
    // ★화면이 그 칸을 직접 읽지 않는다★ 제 나름대로 빼면 엔진·경고와 수가
    //   갈라진다 — 글자가 아니라 ⟪코드 꼴⟫ 로 센다(머리주석은 그 이름을 적는다).
    expect(code).not.toContain('.used_today');
    expect(code).not.toContain("['used_today']");
    expect(code).not.toContain('used_today:');
  });

  it('자리는 ⟪한도 네 줄 뒤 · 등급 미확인 줄 앞⟫ 이다', () => {
    const code = src(SCREEN);
    const rows = code.indexOf('{orderLimitRows.map(');
    const used = code.indexOf('{!!dailyBuyUsedNote && (');
    const unknown = code.indexOf('{!!unknownGradeNote && (');
    expect(rows).toBeGreaterThan(-1);
    expect(used).toBeGreaterThan(rows);
    expect(unknown).toBeGreaterThan(used);
  });

  it('★줄 높이가 글씨 배율을 따라간다 — 네 배율 모두 2~4줄인 자리다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'MY_LICENSE_ORDER_LIMIT_NOTE_LINE_HEIGHTS.dailyBuyUsedNote, fontScale,',
    );
    expect(code).toContain('[styles.dailyBuyUsedNote, dailyBuyUsedNoteLH]');
    // 맨 값으로 적으면 배율을 못 따라간다 — 줄 높이는 화면에서 얹는다.
    const decl = code.match(/\n {2}dailyBuyUsedNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });
});

describe('새 어휘를 짓지 않는다 — 그리고 PC 와 갈리지 않는다', () => {
  it('차단 사유 낱말은 엔진이 쓰는 그 한 벌을 읽는다(글자를 다시 적지 않는다)', () => {
    const lib = src(LIB);
    expect(lib).toContain("import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote'");
    expect(lib).not.toContain("'일일 매수 한도 초과'");
  });

  it('한도 숫자를 앱이 들고 있지 않다 — 체험판 수가 소스에 0곳', () => {
    for (const rel of [SCREEN, LIB]) {
      expect(src(rel)).not.toContain('500_000');
      expect(src(rel)).not.toContain('500000');
    }
  });

  it('「상향·업그레이드」는 0글자다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_000_000 })) ?? '';
    expect(note).not.toContain('상향');
    expect(note).not.toContain('업그레이드');
  });

  it('★문장이 PC 와 한 글자도 다르지 않다★ — 기기마다 다른 말을 들으면 상담이 갈라진다', () => {
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/myLicenseView.ts'), 'utf8');
    for (const frag of [
      "'오늘 아직 매수에 쓴 금액이 없습니다'",
      '원을 썼습니다`',
      '남은 일일 매수 한도는 0원이라, 오늘 나가는 매수는 ',
      '」로 전송되지 않습니다. ',
      '한도는 날마다 다시 셉니다.',
      // ★꼬리말도 한 글자까지 맞댄다(조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ` ⑹)★ 상수를 읽지 않고
      //   ⟪글자로⟫ 적어 둔다 — 상수가 비는 날 이 짝이 ⟪0건⟫ 으로 조용히
      //   사라지는 자리를 만들지 않는다.
      '이 수는 예약매매(전략)가 낸 매수만 셉니다 — 손으로 낸 주문은 이 셈에 없습니다.',
    ]) {
      expect(pc).toContain(frag);
      expect(src(LIB)).toContain(frag);
    }
  });
});

describe('licenseDailyBuyUsedNote — ★이 수가 센 범위★ (조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ` ⑹ · §178)', () => {
  // `daily_buy_used_krw` 가 합산하는 원장 둘 중 ② `orders` 는 ⟪부르는 클라이언트
  // 0곳⟫ 이라 영영 비어 있다 — 폰도 `client.ts` 의 `buyOrder`·`sellOrder` 를 한 번도
  // 부르지 않는다. 그래서 이 수는 예약매매(전략)가 낸 매수만 센다.

  it('★「오늘 0원」 이라 말하는 회에도 범위를 함께 적는다★', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 0 })) ?? '';
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없습니다');
    expect(note).toContain('예약매매(전략)가 낸 매수만 셉니다');
    expect(note).toContain('손으로 낸 주문은 이 셈에 없습니다');
  });

  it('★상수가 비면 위 짝이 ⟪늘 참⟫ 이 된다 — 글자를 못박아 그 자리를 막는다★', () => {
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toBe(
      '이 수는 예약매매(전략)가 낸 매수만 셉니다 — 손으로 낸 주문은 이 셈에 없습니다.');
  });

  it('네 갈래 모두 꼬리말이 ★맨 끝에★ 선다', () => {
    for (const used of [0, 800_000, 1_000_000, 1_500_000]) {
      const note = licenseDailyBuyUsedNote(trial({ used_today: used })) ?? '';
      expect(note).toContain(LICENSE_DAILY_BUY_SCOPE_NOTE);
      expect(note.endsWith(LICENSE_DAILY_BUY_SCOPE_NOTE)).toBe(true);
    }
  });

  it('★「한도가 없습니다」는 0글자다★ — 사람이 정할 몫을 코드가 짓지 않는다', () => {
    for (const frag of ['한도가 없', '제한이 없', '무제한']) {
      expect(LICENSE_DAILY_BUY_SCOPE_NOTE).not.toContain(frag);
    }
  });

  it('★새 낱말 0단어★ — `instanceFills` 꼬리말이 쓰는 글자 그대로다', () => {
    const fills = readFileSync(resolve(__dirname, 'instanceFills.ts'), 'utf8');
    expect(fills).toContain('예약매매(전략)');
    expect(fills).toContain('손으로 낸 주문');
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toContain('예약매매(전략)');
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toContain('손으로 낸 주문');
  });

  it('★못 쟀으면 꼬리말도 0글자다★', () => {
    expect(licenseDailyBuyUsedNote(trial({}))).toBeNull();
    expect(licenseDailyBuyUsedNote(trial({ used_today: -1 }))).toBeNull();
  });
});
