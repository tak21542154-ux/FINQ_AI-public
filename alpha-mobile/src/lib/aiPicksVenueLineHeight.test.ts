import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_PICKS_VENUE_LINE_HEIGHTS } from './aiPicksVenueLineHeight';
import { AI_PICKS_MODAL_LINE_HEIGHTS } from './aiPicksModalLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from './aiPicksConsentLineHeight';
import { nxtVenueNote } from './nxtVenueNote';
import { brokerLabel } from './brokerLabel';

/**
 * ★AI 포착 간편 등록 모달의 **거래소 판정 줄** 두 자리 — 큰글씨 고객 화면에서 줄끼리 붙었다★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(잘림이 아니라 «붙음» 이다).
 *   ⑵ 그 문장이 **여러 줄이 되는가** — 글귀는 `nxtVenueNote` 를 **실제로 불러** 받는다
 *      (베끼면 §178 이 깨진다).
 *   ⑶ 배율만큼 키우면 한글 줄상자를 되찾는가 · 배율 1 고객 화면은 0픽셀인가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *
 * ★소스를 문자열로 견줄 때 줄바꿈으로 잇지 않는다★ 폰 소스는 CRLF 라 `\n` 으로 이으면
 * 기기가 아니라 줄바꿈 때문에 빨개진다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/ai-picks.tsx';

/** 두 자리 다 `FontSize.xs` 11 이다 — 갈리는 것은 **폭**이다(336 / 318px). */
const FONT_SIZE = 11;

const SLOTS = ['venueOk', 'venueBadText'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  venueOk: 'venueOkLH',
  venueBadText: 'venueBadTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 서버가 준 회원 목록의 꼴 그대로(`GET /api/venues` 의 `nxt_member_brokers`). */
const MEMBERS = ['kiwoom', 'korea_investment', 'mirae', 'nh', 'samsung'];

describe('거래소 판정 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(AI_PICKS_VENUE_LINE_HEIGHTS).toEqual({
      venueOk: 16,
      venueBadText: 16,
    });
  });

  it('같은 화면의 모달·동의 값에 묶지 않았다 — 상자 폭도 글자 크기도 다르다', () => {
    // 모달 고지 320px·fs 11 / 사유 336px·fs 12 · 동의 문서 310px · 이 둘은 336 / 318px.
    expect(AI_PICKS_MODAL_LINE_HEIGHTS.modalLegal).toBe(17);
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText).toBe(16);
    expect(AI_PICKS_VENUE_LINE_HEIGHTS.venueOk).toBe(16);
    // 네 벌을 화면이 각각 들여온다(한쪽으로 합치지 않았다).
    const code = src(SCREEN);
    expect(code).toContain('aiPicksListLineHeight');
    expect(code).toContain('aiPicksConsentLineHeight');
    expect(code).toContain('aiPicksModalLineHeight');
    expect(code).toContain('aiPicksVenueLineHeight');
  });

  for (const slot of SLOTS) {
    const base = AI_PICKS_VENUE_LINE_HEIGHTS[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      // 1 을 넘으므로 글자가 줄상자 밖으로 나가 잘리는 것은 아니다.
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      expect(scaledLineHeight(base, SCALE_145) / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
      expect(scaledLineHeight(base, 1.3) / (FONT_SIZE * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 배율 1 고객 화면은 0픽셀 변경이다(되던 것을 바꾸지 않았다)`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      // 작은 글씨(배율 1 아래)에서도 한 픽셀 안 줄인다.
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }

  it('이 둘이 이 파일에서 환산비가 가장 낮다 — 모달 고지·사유보다도 급하다', () => {
    const venue = AI_PICKS_VENUE_LINE_HEIGHTS.venueOk / (FONT_SIZE * SCALE_145);
    const legal = AI_PICKS_MODAL_LINE_HEIGHTS.modalLegal / (11 * SCALE_145);
    const warn = AI_PICKS_MODAL_LINE_HEIGHTS.modalWarn / (12 * SCALE_145);
    expect(venue).toBeCloseTo(1.003, 3);
    expect(venue).toBeLessThan(warn);
    expect(venue).toBeLessThan(legal);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  // 100% 에서 한 줄에 들어가는 한글 대략치 — 336px·fs 11 ≈ 30자 · 318px·fs 11 ≈ 29자.
  const PER_LINE_336_FS11 = 30;
  const PER_LINE_318_FS11 = 29;

  it('«회원 목록에 있다» 한 줄은 큰글씨에서 두 줄이 된다 — 글귀는 한 벌을 불러 받는다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'nxt',
      brokerType: 'kiwoom',
      members: MEMBERS,
      label: brokerLabel,
    });
    expect(note?.tone).toBe('ok');
    // 화면이 머리에 `✓ ` 를 붙여 그린다.
    const drawn = `✓ ${note!.text}`;
    expect(drawn.length).toBe(45);
    // 45자 · 336px · fs 11 — 100% 1줄 · 115~145% 2줄
    // (`.ai-team/measure-wrap-lines.py` 안드로이드 `char`).
    expect(drawn.length).toBeGreaterThan(PER_LINE_336_FS11);
  });

  it('«목록에 없다» 경고는 모든 배율에서 예닐곱 줄을 넘는다 — 회원 목록까지 함께 적는 자리다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'auto',
      brokerType: 'ebest',
      members: MEMBERS,
      label: brokerLabel,
    });
    expect(note?.tone).toBe('warn');
    const drawn = `⚠ ${note!.text}`;
    // 274자 + `⚠ ` — 318px · fs 11 — 100% 7줄 · 115% 8줄 · 130% 9줄 · 145% 10줄.
    expect(drawn.length).toBe(276);
    expect(drawn.length).toBeGreaterThan(PER_LINE_318_FS11 * 7);
    // 고객 돈이 걸린 말이 이 상자 안에 있다 — 잘리거나 붙으면 안 읽힌다.
    expect(note!.text).toContain('거절이 3회 연속 쌓이면 전략이 자동 정지되고 다시 켜지지 않습니다.');
  });

  it('«확인하지 못했다» 경고도 모든 배율에서 다섯 줄을 넘는다 — 같은 이름의 둘째 갈래다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'nxt',
      brokerType: 'ebest',
      members: null,
      membersFailed: true,
      label: brokerLabel,
    });
    expect(note?.tone).toBe('warn');
    const drawn = `⚠ ${note!.text}`;
    // 179자 + `⚠ ` — 318px · fs 11 — 100% 5줄 · 115~130% 6줄 · 145% 7줄.
    expect(drawn.length).toBe(181);
    expect(drawn.length).toBeGreaterThan(PER_LINE_318_FS11 * 5);
  });

  it('그릴 말이 없는 회에는 한 글자도 안 그린다 — 없던 줄을 만들지 않았다(§178)', () => {
    // 목록이 «아직 오는 중»(실패가 아니다) · KRX · 모의 · 코인 — 넷 다 `null` 이다.
    const base = { assetClass: 'stock', brokerType: 'ebest', label: brokerLabel } as const;
    expect(nxtVenueNote({ ...base, venue: 'nxt', members: null })).toBeNull();
    expect(nxtVenueNote({ ...base, venue: 'krx', members: MEMBERS })).toBeNull();
    expect(nxtVenueNote({ ...base, brokerType: 'mock', venue: 'nxt', members: MEMBERS })).toBeNull();
    expect(nxtVenueNote({ ...base, assetClass: 'crypto', venue: 'nxt', members: MEMBERS })).toBeNull();
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      const code = src(SCREEN);
      expect(code).toContain(
        `const ${WIRE[slot]} = { lineHeight: scaledLineHeight(AI_PICKS_VENUE_LINE_HEIGHTS.${slot}, fontScale) };`,
      );
      // 자리마다 다시 계산하지 않는다 — 한 곳에서만 만든다.
      const calls =
        (code.match(new RegExp(`AI_PICKS_VENUE_LINE_HEIGHTS\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
          .length;
      expect(calls).toBe(1);
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(SCREEN);
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ 뒤에 글자가 붙은 이름(`venueOkLH` 등)까지 한 자리로
      //   세면 수가 어긋난다. StyleSheet 선언은 `styles.` 접두가 없다.
      const uses = (code.match(new RegExp(`styles\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(SCREEN);
      const at = code.indexOf(`  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      expect(code.slice(at, end).includes('lineHeight')).toBe(false);
    });
  }

  it('상자 폭을 바꾸는 값은 한 글자도 안 건드렸다 — 위 줄 수가 다 틀려진다', () => {
    const code = src(SCREEN);
    // 시트 336px 의 근거.
    expect(code).toContain('paddingHorizontal: Spacing.lg,');
    // 붉은 상자 318px 의 근거(테두리 1×2 · 가로 여백 8×2).
    expect(code).toContain('paddingHorizontal: 8,');
  });

  it('글자 크기는 한 글자도 안 바꿨다 — 비의 분모가 바뀌면 위 수가 다 틀린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('venueOk: { fontSize: 11, color: Colors.success, marginTop: 6 },');
    expect(code).toContain('venueBadText: { fontSize: 11, color: Colors.error },');
  });
});
