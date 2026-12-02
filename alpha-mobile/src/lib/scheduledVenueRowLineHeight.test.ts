import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_VENUE_ROW_LINE_HEIGHT } from './scheduledVenueRowLineHeight';
import { SCHEDULED_RETARGET_HINT_LINE_HEIGHT } from './scheduledRetargetHintLineHeight';
import { SCHEDULED_CHECK_NOTE_LINE_HEIGHTS } from './scheduledCheckNoteLineHeight';
import { scheduledVenueText, scheduledVenueLine } from './scheduledVenue';

/**
 * ★큰글씨 고객의 예약매매 카드에서 「거래소 · 평일 몇 시까지 접수」 줄이 붙는다★
 *
 * 폰에는 전략 상세 화면이 없다 — 상태바가 15:30 부터 「장 마감」이라 적는 동안
 * `nxt`·`auto` 전략은 20:00 까지 주문을 낸다. 그 사실을 폰에서 읽을 자리는 이
 * 한 줄뿐이다. 그런데 이 줄은 fs 11 / lh 16 이라 145% 에서 줄상자를 잃고,
 * 같은 배율에서 **두 줄**이 된다 — 붙는 자리가 실제로 생긴다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 두 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀를
 *      **표기 함수를 실제로 불러** 받아 길이로 못 박는다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `fontSize: 11` 을 숫자로 적는다 — `FontSize.xs` 와 같은 수다. */
const FS = 11;

const SCREEN = 'app/(tabs)/scheduled.tsx';
const STYLE_NAME = 'venueRowText';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다 — 여는 글자를 찾고 거기서부터 **한 줄짜리 선언이면 그 줄 끝까지**,
 * 여러 줄짜리면 닫는 글자까지 자른다.
 * ★이름이 겹치는 이웃이 있다★ 같은 파일에 `venueRowEdit`·`venueChipText` 가 있어
 * 앞토막만 잡으면 딴 덩이를 잘라 온다 — 여는 글자에 `: {` 까지 붙여 가른다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const multi = code.indexOf('\n  },', head);
  // 한 줄짜리 선언(`  name: { … },`)이면 닫는 `\n  },` 보다 줄 끝이 먼저 온다.
  const eol = code.indexOf('\n', head + 1);
  if (eol >= 0 && (multi < 0 || eol < multi)) return code.slice(head, eol);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('거래소 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_VENUE_ROW_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `fontSize: 11` 이라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: 11,');
  });

  it('한 줄짜리 선언을 그 줄만 잘라 온다 — 이웃 `venuePickRow` 를 끌고 오지 않는다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('marginBottom: 2');
    expect(block).not.toContain('venuePickRow');
    expect(block).not.toContain('flexDirection');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_VENUE_ROW_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_VENUE_ROW_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.01);
  });

  it('112% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = SCHEDULED_VENUE_ROW_LINE_HEIGHT;
    expect(lh / (FS * 1.11)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.12)).toBeLessThan(KO_MIN_RATIO);
  });

  it('이웃한 fs 10 자리와 값을 섞지 않았다 — 글자 크기가 다르면 따로 간다', () => {
    expect(SCHEDULED_VENUE_ROW_LINE_HEIGHT).not.toBe(
      SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote,
    );
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_VENUE_ROW_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = SCHEDULED_VENUE_ROW_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 문장이 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭은 **312px** 다 — 360 − `itemCard` marginHorizontal
   * (`Spacing.lg` = 12)×2 − `itemCard` paddingHorizontal 12×2. 이 `<Text>` 를 감싼
   * `<View>` 에는 스타일이 없고 그 위는 `itemCard` 하나뿐이다(그 사이의 상자들은
   * 전부 이 줄보다 앞에서 닫힌다 — JSX 조상을 훑어 확인했다).
   * 145%(fs 15.95)에서 312px 한 줄에 들어가는 이 글귀는 **약 23자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다(세 값 다 130% 1줄 → 145% 2줄).
   */
  const PER_LINE_312_145 = 23;

  /** 화면이 짓는 것과 **같은 꼴**로 짓는다(`scheduled.tsx` :: `거래소 {scheduledVenueLine(v)}`). */
  function rowText(venue: string | null): string | null {
    const v = scheduledVenueText('stock', venue);
    return v ? `거래소 ${scheduledVenueLine(v)}` : null;
  }

  it('실제로 서는 세 값이 전부 한 줄을 넘는다 — 145% 에서 2줄이다', () => {
    expect(rowText('krx'))
      .toBe('거래소 한국거래소(KRX) · 평일 09:00~15:30 접수 · 증시 휴장일 제외');
    expect(rowText('nxt'))
      .toBe('거래소 넥스트레이드(NXT) · 평일 08:00~20:00 접수 · 증시 휴장일 제외');
    expect(rowText('auto'))
      .toBe('거래소 자동 라우팅(SOR) · 평일 08:00~20:00 접수 · 증시 휴장일 제외');
    for (const k of ['krx', 'nxt', 'auto']) {
      expect(rowText(k)!.length, k).toBeGreaterThan(PER_LINE_312_145);
    }
  });

  it('`venue` 가 빈 값·`null` 인 회도 같은 긴 줄이 선다 — 엔진과 같은 규칙으로 SOR 이다', () => {
    expect(rowText('')).toBe(rowText('auto'));
    expect(rowText(null)).toBe(rowText('auto'));
  });

  it('표에 없는 값은 짧아 145% 에서도 1줄이다 — 이 회만 고칠 것이 0개다', () => {
    expect(rowText('bogus')).toBe('거래소 bogus');
    expect(rowText('bogus')!.length).toBeLessThan(PER_LINE_312_145);
  });

  it('그 줄이 아예 안 서는 회가 있다 — 없던 줄을 만들지 않았다(§178)', () => {
    // 국내주식이 아니면 이 시간표는 없는 장을 열어 주는 셈이 된다.
    expect(scheduledVenueText('us_stock', 'krx')).toBeNull();
    expect(scheduledVenueText('spot', 'krx')).toBeNull();
    // 구버전 서버(필드 자체가 없음) — 모르면 안 적는다.
    expect(scheduledVenueText('stock', undefined)).toBeNull();
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledVenueRowLineHeight');
  });

  it('배선이 한 벌 있다', () => {
    expect(src(SCREEN)).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_VENUE_ROW_LINE_HEIGHT, fontScale)',
    );
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight');
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      '<Text style={[styles.venueRowText, venueRowLH]}>거래소 {scheduledVenueLine(v)}</Text>',
    );
    // ★2026-10-09 에 ⟪그 날만 다른 시간표⟫ 한 줄이 아래 붙어 둘이 됐다★
    // (`lib/scheduledVenue.scheduledVenueTodayNote` · 수능일 KRX 10:00~16:30) —
    // 그 줄도 **같은 `venueRowLH` 를 탄다**(같은 카드·같은 fs 11). 수를 1 로 두면
    // 배선된 줄이 늘어날 때마다 이 잣대가 ⟪배선 빠짐⟫ 과 구별 없이 빨개진다.
    expect(code).not.toContain('style={styles.venueRowText}');
    expect(code).toContain('<Text style={[styles.venueRowText, venueRowLH, styles.venueTodayNote]}>');
    expect(code.split('styles.venueRowText,').length - 1).toBe(2);
    expect(code.split('styles.venueRowText]').length - 1).toBe(0);
  });

  it('앞 조각이 고친 조건식 안내 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_RETARGET_HINT_LINE_HEIGHT, fontScale)',
    );
    expect(SCHEDULED_RETARGET_HINT_LINE_HEIGHT).toBe(16);
    for (const k of ['checkNote', 'exitUnconfirmed']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
  });
});
