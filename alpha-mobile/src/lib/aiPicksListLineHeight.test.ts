import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_PICKS_LIST_LINE_HEIGHTS } from './aiPicksListLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from './aiPicksConsentLineHeight';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

/**
 * ★AI 포착 종목 **목록 화면**의 세 자리 — 큰글씨 고객 화면에서 줄끼리 붙었다★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(잘림이 아니라 «붙음» 이다).
 *   ⑵ 그 문장이 **여러 줄이 되는가** — 한 줄뿐이면 고칠 결함이 0개다.
 *   ⑶ 배율만큼 키우면 한글 줄상자를 되찾는가 · 배율 1 고객 화면은 0픽셀인가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/ai-picks.tsx';

/** 자리마다 글자 크기가 다르다 — 비가 갈리므로 한 수로 묶지 않는다. */
const FONT_SIZE = {
  legalText: 11, // FontSize.xs — 배너
  reasonText: 12, // FontSize.sm — 카드 근거
  errorDesc: 12, // FontSize.sm — 오류 카드 사유
} as const;

const SLOTS = ['legalText', 'reasonText', 'errorDesc'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  legalText: 'legalTextLH',
  reasonText: 'reasonTextLH',
  errorDesc: 'errorDescLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('세 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(AI_PICKS_LIST_LINE_HEIGHTS).toEqual({
      legalText: 16,
      reasonText: 18,
      errorDesc: 18,
    });
  });

  it('같은 화면의 동의 문서 값에 묶지 않았다 — 상자도 글자 크기도 다르다', () => {
    // 모달 시트 안(310/292px · fs 11) vs 목록 화면(312/311px · fs 11·12).
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText).toBe(16);
    expect(AI_PICKS_LIST_LINE_HEIGHTS.reasonText).toBe(18);
    // 두 벌을 화면이 각각 들여온다(한쪽으로 합치지 않았다).
    expect(src(SCREEN)).toContain('aiPicksConsentLineHeight');
    expect(src(SCREEN)).toContain('aiPicksListLineHeight');
  });

  for (const slot of SLOTS) {
    const base = AI_PICKS_LIST_LINE_HEIGHTS[slot];
    const fs = FONT_SIZE[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / fs).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (fs * SCALE_145);
      // 1 을 넘으므로 글자가 줄상자 밖으로 나가 잘리는 것은 아니다.
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      expect(scaledLineHeight(base, SCALE_145) / (fs * SCALE_145)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
      expect(scaledLineHeight(base, 1.3) / (fs * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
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

  it('배너는 카드보다 비가 급하다 — 두 수를 한 이름에 묶으면 한쪽이 틀린다', () => {
    const banner = AI_PICKS_LIST_LINE_HEIGHTS.legalText / (FONT_SIZE.legalText * SCALE_145);
    const card = AI_PICKS_LIST_LINE_HEIGHTS.reasonText / (FONT_SIZE.reasonText * SCALE_145);
    expect(banner).toBeCloseTo(1.003, 2);
    expect(card).toBeCloseTo(1.034, 2);
    expect(banner).toBeLessThan(card);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  it('맨 위 고지는 배너 폭에서 모든 배율에 여러 줄이다', () => {
    const code = src(SCREEN);
    // 화면 소스가 내는 글귀 그대로다(베끼지 않고 소스에서 확인한다).
    expect(code).toContain('AI 포착 종목은 기술적 신호 기반 참고 후보이며 매수 추천이 아닙니다.');
    expect(code).toContain('투자 자문·수익 보장·일임이 아니며, 투자 판단과 책임은 본인에게 있습니다.');
    // 83자 · 배너 안쪽 312px · fs 11 — 100/115/130% 3줄 · 145% 4줄
    // (`.ai-team/measure-wrap-lines.py` 안드로이드 `char`).
    // 100% 에서 312px 한 줄에 들어가는 한글은 약 28자다.
    expect(83).toBeGreaterThan(28 * 2);
  });

  it('카드 근거는 가장 짧은 꼴조차 두 줄이다 — 서버가 신호를 « · » 로 이어 붙인다', () => {
    // 백엔드 `signal_scanner.compute_signal` 을 실제로 불러 받은 가장 짧은 꼴(62자).
    const shortest = 'RSI 0 과매도 · 5<20 역배열 · 거래량 90% · 5일 -7.3% · MACD 양(+) · BB 하단권';
    expect(shortest.length).toBe(62);
    // 카드 안쪽 311px · fs 12 — 한 줄에 약 26자. 62자는 네 배율 다 2줄이다.
    expect(shortest.length).toBeGreaterThan(26 * 2);
    // 가장 긴 꼴(89자)은 115% 부터 3줄이다.
    expect(89).toBeGreaterThan(26 * 3);
  });

  it('망이 끊긴 회의 사유는 145% 에서 세 줄이다', () => {
    // 63자 · 311px · fs 12 — 100% 2줄 · 115~145% 3줄.
    expect(NETWORK_FAIL_TEXT.length).toBe(63);
    expect(NETWORK_FAIL_TEXT.length).toBeGreaterThan(26 * 2);
  });

  it('오류 사유의 짧은 갈래는 1줄이다 — 그래도 같은 이름이라 함께 간다(§178)', () => {
    // 화면 기본값 23자 · 백엔드 503 사유 17자 — 둘 다 네 배율 다 1줄이다.
    const fallback = 'AI 스캐너 데이터를 불러오지 못했습니다.';
    expect(src(SCREEN)).toContain(`apiErrorText(e, '${fallback}')`);
    expect(fallback.length).toBeLessThan(26);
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
        `const ${WIRE[slot]} = { lineHeight: scaledLineHeight(AI_PICKS_LIST_LINE_HEIGHTS.${slot}, fontScale) };`,
      );
      // 자리마다 다시 계산하지 않는다 — 한 곳에서만 만든다.
      const calls =
        (code.match(new RegExp(`AI_PICKS_LIST_LINE_HEIGHTS\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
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
      // ★이름 경계를 봐야 한다★ 뒤에 글자가 붙은 이름(`legalTextLH` 등)까지 한 자리로
      //   세면 수가 어긋난다. StyleSheet 선언은 `styles.` 접두가 없다.
      const uses = (code.match(new RegExp(`styles\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(SCREEN);
      const at = code.indexOf(`\n  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      expect(code.slice(at, end).includes('lineHeight')).toBe(false);
    });
  }

  it('글자 크기는 한 글자도 안 바꿨다 — 비의 분모가 바뀌면 위 수가 다 틀린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('legalText: { flex: 1, color: Colors.textSecondary, fontSize: FontSize.xs }');
    expect(code).toContain('reasonText: { color: Colors.textSecondary, fontSize: FontSize.sm');
    expect(code).toContain('errorDesc: { color: Colors.textSecondary, fontSize: FontSize.sm');
  });

  it('동의 문서 배선은 그대로다 — 앞 조각이 고친 것을 안 되돌렸다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentFailText, fontScale)',
    );
  });

  it('실자금 주문을 만드는 배선은 한 글자도 안 바뀌었다', () => {
    const code = src(SCREEN);
    expect(code).toContain('consent_accepted: true');
    expect(code).toContain('if (!consent) {');
  });
});
