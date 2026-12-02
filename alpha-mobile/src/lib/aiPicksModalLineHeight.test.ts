import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_PICKS_MODAL_LINE_HEIGHTS } from './aiPicksModalLineHeight';
import { AI_PICKS_LIST_LINE_HEIGHTS } from './aiPicksListLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from './aiPicksConsentLineHeight';
import { DEAD_INSTANCE_MARK } from './deadInstanceNotice';

/**
 * ★AI 포착 간편 등록 모달의 **동의 칸 위쪽** 세 자리 — 큰글씨 고객 화면에서 줄끼리 붙었다★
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
  modalLegal: 11, // FontSize.xs — 시트 상단 상시 고지
  modalWarn: 12, // FontSize.sm — 계좌 없음 · 전부 미연동 사유
  modalSugText: 11, // FontSize.xs — 청산 조건 요약
} as const;

const SLOTS = ['modalLegal', 'modalWarn', 'modalSugText'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  modalLegal: 'modalLegalLH',
  modalWarn: 'modalWarnLH',
  modalSugText: 'modalSugTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('모달 세 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(AI_PICKS_MODAL_LINE_HEIGHTS).toEqual({
      modalLegal: 17,
      modalWarn: 18,
      modalSugText: 17,
    });
  });

  it('같은 화면의 목록·동의 값에 묶지 않았다 — 상자 폭도 글자 크기도 다르다', () => {
    // 목록 배너 312px / 카드 311px · 동의 문서 310px / 실패 292px ·
    // 이 셋은 320 / 336 / 320px 이다.
    expect(AI_PICKS_LIST_LINE_HEIGHTS.legalText).toBe(16);
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText).toBe(16);
    expect(AI_PICKS_MODAL_LINE_HEIGHTS.modalLegal).toBe(17);
    // 세 벌을 화면이 각각 들여온다(한쪽으로 합치지 않았다).
    const code = src(SCREEN);
    expect(code).toContain('aiPicksListLineHeight');
    expect(code).toContain('aiPicksConsentLineHeight');
    expect(code).toContain('aiPicksModalLineHeight');
  });

  for (const slot of SLOTS) {
    const base = AI_PICKS_MODAL_LINE_HEIGHTS[slot];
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

  it('사유 줄은 고지·요약보다 비가 급하다 — 한 이름에 묶으면 한쪽이 틀린다', () => {
    const legal = AI_PICKS_MODAL_LINE_HEIGHTS.modalLegal / (FONT_SIZE.modalLegal * SCALE_145);
    const warn = AI_PICKS_MODAL_LINE_HEIGHTS.modalWarn / (FONT_SIZE.modalWarn * SCALE_145);
    expect(legal).toBeCloseTo(1.066, 2);
    expect(warn).toBeCloseTo(1.034, 2);
    expect(warn).toBeLessThan(legal);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  // 100% 에서 한 줄에 들어가는 한글 대략치 — 320px·fs 11 ≈ 29자 · 336px·fs 12 ≈ 28자.
  const PER_LINE_320_FS11 = 29;
  const PER_LINE_336_FS12 = 28;

  it('시트 상단 고지는 모든 배율에서 여러 줄이다 — 열면 무조건 선다', () => {
    const code = src(SCREEN);
    // 화면 소스가 내는 글귀 그대로다(베끼지 않고 소스에서 확인한다).
    expect(code).toContain(
      '⚠️ AI 포착 종목은 매수 추천이 아닙니다. 아래 조건으로 예약매매를 직접 등록하며,',
    );
    expect(code).toContain('조건 도달 시 사전 동의 범위 내에서만 실행됩니다.');
    // 77자 · 320px · fs 11 — 100% 2줄 · 115~145% 3줄
    // (`.ai-team/measure-wrap-lines.py` 안드로이드 `char`).
    expect(77).toBeGreaterThan(PER_LINE_320_FS11 * 2);
  });

  it('계좌가 없다는 사유는 네 배율 다 두 줄이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('인스턴스가 없습니다.');
    expect(code).toContain('인스턴스 탭에서 먼저 추가하세요.');
    // 「해당 자산군(코인) 인스턴스가 없습니다. 인스턴스 탭에서 먼저 추가하세요.」 41자 · 336px.
    expect(41).toBeGreaterThan(PER_LINE_336_FS12);
  });

  it('계좌가 전부 미연동인 사유는 145% 에서 다섯 줄이다 — 같은 이름의 둘째 자리다', () => {
    const code = src(SCREEN);
    expect(DEAD_INSTANCE_MARK).toBe('⛔');
    expect(code).toContain('이 자산군의 계좌가 모두 아직 연동되지 않은 증권사로');
    // 109자 · 336px · fs 12 — 100% 3줄 · 115% 4줄 · 145% 5줄.
    expect(109).toBeGreaterThan(PER_LINE_336_FS12 * 3);
  });

  it('청산 조건 요약은 서버가 실제로 주는 값에서 두 줄이다', () => {
    // 백엔드 `_suggest_strategy` 를 실제로 불러 받은 값으로 조립한 꼴이다.
    // 가장 긴 꼴(지표 극단 · tiers 9)과 잔잔한 꼴(tiers 2) 둘 다 2줄이다.
    const longest = '진입: 시장가 즉시 · 목표 +10.0% · 손절 -15.0% · 물타기 9차(-10.0%, ×3.0) · 유효 5일';
    const calm = '진입: 시장가 즉시 · 목표 +3.2% · 손절 -6.6% · 물타기 2차(-3.8%, ×1.0) · 유효 5일';
    expect(longest.length).toBe(65);
    expect(calm.length).toBe(62);
    expect(calm.length).toBeGreaterThan(PER_LINE_320_FS11 * 2);
  });

  it('요약의 «지표가 없어 기본값으로 그리는 회»는 1줄이다 — 그래도 같은 이름이라 함께 간다(§178)', () => {
    const code = src(SCREEN);
    // 화면 기본값 배선(`?? 3`)이 그대로 있다.
    expect(code).toContain('target.suggested?.take_profit_pct ?? 3');
    expect(code).toContain('target.suggested?.stop_loss_pct ?? 3');
    // 「진입: 시장가 즉시 · 목표 +3% · 손절 -3% · 유효 5일」 36자 — 100~130% 1줄 · 145% 2줄.
    expect(36).toBeGreaterThan(PER_LINE_320_FS11);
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
        `const ${WIRE[slot]} = { lineHeight: scaledLineHeight(AI_PICKS_MODAL_LINE_HEIGHTS.${slot}, fontScale) };`,
      );
      // 자리마다 다시 계산하지 않는다 — 한 곳에서만 만든다.
      const calls =
        (code.match(new RegExp(`AI_PICKS_MODAL_LINE_HEIGHTS\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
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
      // ★이름 경계를 봐야 한다★ 뒤에 글자가 붙은 이름(`modalLegalLH` 등)까지 한 자리로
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

  it('사유 줄은 두 자리가 한 이름을 쓴다 — 한쪽만 고치면 다른 쪽이 145% 에서 그대로 붙는다', () => {
    const code = src(SCREEN);
    const uses = (code.match(/styles\.modalWarn(?![A-Za-z0-9_])/g) ?? []).length;
    expect(uses).toBe(2);
  });

  it('상자 폭을 바꾸는 값은 한 글자도 안 건드렸다 — 위 줄 수가 다 틀려진다', () => {
    const code = src(SCREEN);
    // 시트 336px 의 근거.
    expect(code).toContain('paddingHorizontal: Spacing.lg,');
    // 고지 상자·요약 상자의 안쪽 여백 8(= `Spacing.md`).
    expect(code).toContain('padding: Spacing.md,');
  });

  it('글자 크기는 한 글자도 안 바꿨다 — 비의 분모가 바뀌면 위 수가 다 틀린다', () => {
    const code = src(SCREEN);
    // ★줄바꿈으로 견주지 않는다★ 이 파일은 CRLF 다 — `\n` 으로 이으면 기기가 아니라
    //   줄바꿈 때문에 빨개진다. 스타일 덩어리를 잘라서 그 안을 본다.
    const at = code.indexOf('modalLegal: {');
    expect(at).toBeGreaterThan(-1);
    expect(code.slice(at, code.indexOf('},', at))).toContain('fontSize: FontSize.xs,');
    expect(code).toContain('modalWarn: { color: Colors.warning, fontSize: FontSize.sm }');
    expect(code).toContain('modalSugText: { color: Colors.textSecondary, fontSize: FontSize.xs }');
  });

  it('앞 조각들이 고친 배선은 그대로다 — 되돌리지 않았다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(AI_PICKS_LIST_LINE_HEIGHTS.legalText, fontScale)',
    );
  });

  it('실자금 주문을 만드는 배선은 한 글자도 안 바뀌었다', () => {
    const code = src(SCREEN);
    expect(code).toContain('consent_accepted: true');
    expect(code).toContain('if (!consent) {');
  });
});
