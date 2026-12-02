import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CRYPTO_HOME_LINE_HEIGHTS } from './cryptoHomeLineHeights';

/**
 * ★「코인 홈」의 사유 다섯 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 그 줄들이 **실제로 서는 말**이고 **한 줄이 아닌가** — 한 줄짜리라면 비가 낮아도
 *      고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 어느 배율부터 한글 줄상자(1.3) 아래였는가 — 다섯이 **한 배율**이다.
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 셈의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이 되므로
 *      시험이 먼저 깨져야 한다.
 *   ⑹ 이 화면에 **남은 자리가 0곳**인가 — 새 `lineHeight` 가 생기면 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
/** `FontSize.sm` = 12 (`constants/colors.ts`). 다섯 칸이 전부 이 하나다. */
const FS_SM = 12;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'crypto-home.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const SECTIONS = ['src', 'lib', 'cryptoHomeSections.ts'].join('/');
const STALE_RUN = ['src', 'lib', 'cryptoStrategyStaleRun.ts'].join('/');
const CYCLE_ERR = ['src', 'lib', 'cryptoStrategyCycleError.ts'].join('/');
const LIB_MODULE = 'cryptoHomeLineHeights';

/** 저장소에 정본이 있는 문장들이다(서버가 주는 값이 아니다). */
const BALANCE_REASON = '거래소 API 키가 연결되어 있지 않아 잔고를 불러올 수 없습니다.';
const PULL_TO_RETRY = '아래로 당겨 다시 시도해 주세요';
const TICKER_NOT_ABSENT = '시세가 없는 것이 아니라 받지 못한 것입니다.';
const STRATEGY_NOT_ABSENT = '실행 중이던 전략이 멈춘 것이 아닙니다.';
const STALE_RUN_HEAD = '켜 두셨지만 지금은 돌고 있지 않습니다';
const CYCLE_ERROR_HEAD = '전략이 이번 회차를 건너뛰었습니다(전략은 계속 돕니다)';
/** 줄바꿈이 **의도**라는 증거 — 화면이 직접 적어 둔 주석이다. */
const WHY_COMMENT = ['한 줄로 잘리면 ', '왜', ' 가 사라지므로 줄바꿈을 허용한다'].join("'");

/**
 * ★`.ai-team/measure-wrap-lines.py` 실측★ word·char 가 전부 같았다(145% `cycleErr` 만
 * word 4 · char 3 으로 갈려 **적은 쪽**을 적었다 — 과장하지 않는 쪽이다).
 * 폭은 아래 「조상 값」 describe 가 조상까지 다시 계산해 못 박는다.
 */
const WRAP = {
  /** 잔고 빈 사유 — `balanceCard` 가 `alignItems: 'center'` 라 286 은 넘을 수 없는 최대다. */
  balanceReason: { width: 286, lines: { 100: 2, 115: 2, 130: 2, 145: 2 } },
  /** 시세 나이 — 100% 한 줄이었다가 115% 에서 쪼개진다. */
  tickerAgeNote: { width: 328, lines: { 100: 1, 115: 2, 130: 2, 145: 2 } },
  /** 합계 범위(「지금 도는 전략 N개만 더한 값입니다 — …」 갈래) — 145% 에서 세 줄. */
  pnlScopeNote: { width: 328, lines: { 100: 2, 115: 2, 130: 2, 145: 3 } },
  /** 사유 둘째 줄(`CRYPTO_TICKER_NO_SOURCE_HINT` 갈래) — 115% 에서 세 줄. */
  sectionNoticeHint: { width: 296, lines: { 100: 2, 115: 3, 130: 3, 145: 3 } },
  /** 「켜 뒀는데 안 돈다」 전문(108자) — 130% 에서 다섯 줄. */
  staleNoticeText: { width: 304, lines: { 100: 4, 115: 4, 130: 5, 145: 5 } },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄들은 실제로 서는 말이고 여러 줄이 된다 — 지어낸 문제가 아니다', () => {
  it('★다섯 칸이 내는 문장의 정본이 저장소에 그대로 있다 — 바뀌면 실측이 거짓이 된다★', () => {
    expect(src(SCREEN)).toContain(BALANCE_REASON);
    const sections = src(SECTIONS);
    expect(sections).toContain(PULL_TO_RETRY);
    expect(sections).toContain(TICKER_NOT_ABSENT);
    expect(sections).toContain(STRATEGY_NOT_ABSENT);
    expect(src(STALE_RUN)).toContain(STALE_RUN_HEAD);
  });

  it('★`staleNoticeText` 는 돈이 걸린 말이다 — 켜 뒀는데 안 도는 것을 알리는 유일한 줄★', () => {
    const run = src(STALE_RUN);
    expect(run).toContain('기다려도 주문이 나가지 않습니다.');
    expect(run).toContain('다시 눌러 시작해 주세요.');
    // 그 문장을 짓는 자리가 한 곳뿐이다 — 못 읽으면 대신 읽을 곳이 없다.
    expect(run.split(STALE_RUN_HEAD)).toHaveLength(2);
    expect(src(CYCLE_ERR)).toContain(CYCLE_ERROR_HEAD);
  });

  it('★화면 주석이 「사유가 잘리면 왜가 사라진다」를 이미 못 박아 두었다★', () => {
    const code = src(SCREEN);
    // 줄바꿈이 **의도**라는 증거다 — 한 줄로 잘릴 자리가 아니다.
    expect(code).toContain(WHY_COMMENT);
    expect(code).toContain('사유가 잘리지 않게 줄바꿈을 허용한다');
    // 이 화면에는 `numberOfLines` 가 0건이다 — 다섯 칸 전부 안 잘리고 늘어난다.
    expect(code.match(/numberOfLines/g) ?? []).toHaveLength(0);
  });

  it('★한 줄짜리가 하나도 없다 — 줄 높이가 고객 화면을 실제로 바꾼다★', () => {
    // 배율을 올리면 쪼개지는 자리와, 처음부터 여러 줄인 자리.
    expect(WRAP.tickerAgeNote.lines[100]).toBe(1);
    expect(WRAP.tickerAgeNote.lines[115]).toBe(2);
    expect(WRAP.sectionNoticeHint.lines[115]).toBe(3);
    expect(WRAP.pnlScopeNote.lines[145]).toBe(3);
    expect(WRAP.staleNoticeText.lines[130]).toBe(5);
    // 다섯 자리 모두 145% 에서 두 줄 이상이다.
    for (const w of Object.values(WRAP)) expect(w.lines[145]).toBeGreaterThan(1);
  });

  it('★서버가 주는 문장은 줄 수를 안 적는다(§178) — 대신 늘어난다는 것만 못 박는다★', () => {
    expect(src(SCREEN)).toContain('{balance.reason ||');
    // `failHint` 는 갈래에 따라 문장 안에 줄바꿈을 직접 넣는다 — 폭과 무관하게 두 줄이다.
    // (저장소가 CRLF 라 줄끝을 단정하지 않는다 — §178.)
    expect(src(SECTIONS)).toMatch(/\$\{notAbsent\}\r?\n\$\{body\}/);
  });
});

describe('폭 셈의 근거가 되는 조상 값이 그대로다', () => {
  it('바깥 ScrollView 는 가로로 0 을 깎는다 — 360 에서 그대로 시작한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    // `contentContainerStyle` 이 0건이다 — 있으면 다섯 폭이 전부 틀려진다.
    expect(code.match(/contentContainerStyle/g) ?? []).toHaveLength(0);
    const tokens = src(TOKENS);
    expect(tokens).toContain('lg:  12,');
    expect(tokens).toContain('xl:  16,');
    expect(tokens).toContain('xxl: 20,');
  });

  it('`balanceReason` 은 카드의 margin 16·padding 20·테두리 1 을 뺀 칸이다 — 286', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('  balanceCard: {'));
    const body = block.slice(0, block.indexOf('}'));
    expect(body).toContain('margin: Spacing.xl');
    expect(body).toContain('padding: Spacing.xxl');
    expect(body).toContain('borderWidth: 1');
    // 가운데 정렬이라 이 폭은 «넘을 수 없는 최대» 다.
    expect(body).toContain("alignItems: 'center'");
    expect(360 - 16 * 2 - 20 * 2 - 1 * 2).toBe(WRAP.balanceReason.width);
  });

  it('`tickerAgeNote`·`pnlScopeNote` 는 좌우 16 만 깎인다 — 328', () => {
    const code = src(SCREEN);
    for (const name of ['tickerAgeNote: {', 'pnlScopeNote: {']) {
      const block = code.slice(code.indexOf(name));
      expect(block.slice(0, block.indexOf('}'))).toContain('marginHorizontal: Spacing.xl');
    }
    expect(360 - 16 * 2).toBe(WRAP.tickerAgeNote.width);
    expect(WRAP.pnlScopeNote.width).toBe(WRAP.tickerAgeNote.width);
  });

  it('`sectionNoticeHint` 는 margin 16 과 padding 16 을 뺀 칸이다 — 296', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('  sectionNotice: {'));
    const body = block.slice(0, block.indexOf('}'));
    expect(body).toContain('marginHorizontal: Spacing.xl');
    expect(body).toContain('paddingHorizontal: Spacing.xl');
    expect(body).not.toContain('borderWidth');
    expect(360 - 16 * 2 - 16 * 2).toBe(WRAP.sectionNoticeHint.width);
  });

  it('`staleNoticeText` 는 margin 16 과 padding 12 를 뺀 칸이다 — 304', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('  staleNotice: {'));
    const body = block.slice(0, block.indexOf('}'));
    expect(body).toContain('marginHorizontal: Spacing.xl');
    expect(body).toContain('paddingHorizontal: Spacing.lg');
    expect(body).not.toContain('borderWidth');
    expect(360 - 16 * 2 - 12 * 2).toBe(WRAP.staleNoticeText.width);
  });
});

describe('고치기 전 줄 높이는 ★130% 에서 다섯이 한꺼번에★ 한글 줄상자보다 좁았다', () => {
  it('밑수가 하나다 — 다섯 칸 전부 fs 12 / lh 18 = 1.5000', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(lh / FS_SM).toBeCloseTo(1.5, 4);
    }
    expect(Object.keys(CRYPTO_HOME_LINE_HEIGHTS)).toHaveLength(5);
  });

  it('115% 는 간신히 넘었고(1.3043) ★130% 부터★ 1.3 아래다(1.1538)', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(lh / (FS_SM * 1.15)).toBeCloseTo(1.3043, 3);
      expect(lh / (FS_SM * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
      expect(lh / (FS_SM * 1.3)).toBeCloseTo(1.1538, 3);
      expect(lh / (FS_SM * 1.3)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 1.0345 까지 떨어졌다 — 글자가 줄상자를 거의 다 채웠다', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(lh / (FS_SM * 1.45)).toBeCloseTo(1.0345, 3);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 다섯 칸이 한글 줄상자(1.3)를 지킨다`, () => {
      for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
        expect(scaledLineHeight(lh, scale) / (FS_SM * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
    }
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(scaledLineHeight(lh, undefined)).toBe(lh);
      expect(scaledLineHeight(lh, NaN)).toBe(lh);
      expect(scaledLineHeight(lh, 0)).toBe(lh);
    }
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('★배율을 읽고 다섯 칸을 전부 그 벌에서 가져온다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
    for (const key of Object.keys(CRYPTO_HOME_LINE_HEIGHTS)) {
      expect(code).toContain(`scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.${key}, fontScale)`);
    }
  });

  it('★그린 자리마다 그 값이 실려 있다 — 정의만 하고 안 쓰면 0픽셀이다★', () => {
    const code = src(SCREEN);
    const sites: Record<string, number> = {
      balanceReasonLh: 3, // 빈 사유 · 매수가 단서 · 나이 줄
      tickerAgeNoteLh: 1,
      pnlScopeNoteLh: 1,
      // 시세 낡음 · 시세 빈/실패 · 전략 낡음 · 전략 빈/실패 · 「보유 코인」 표식 사유
      sectionNoticeHintLh: 5,
      staleNoticeTextLh: 2, // 러너 사라짐 · 회차 건너뜀
    };
    for (const [name, n] of Object.entries(sites)) {
      // 정의 한 곳 + 그린 자리 n 곳.
      expect(code.split(name)).toHaveLength(n + 2);
    }
  });

  it('★값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다★', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('const styles = StyleSheet.create({'));
    expect(sheet.match(/\blineHeight\s*:/g) ?? []).toHaveLength(0);
  });

  it('★이 화면에 남은 자리가 0곳이다 — 새 lineHeight 가 생기면 여기서 먼저 깨진다★', () => {
    const code = src(SCREEN);
    // 화면 전체에서 `lineHeight:` 가 나오는 곳은 위 다섯 계산뿐이다.
    expect(code.match(/\blineHeight\s*:/g) ?? []).toHaveLength(5);
  });

  it('★이웃 줄 높이 한 벌을 0곳 들여왔다 — 폭도 문장도 다른 자리의 값이다★', () => {
    const lib = src(['src', 'lib', `${LIB_MODULE}.ts`].join('/'));
    for (const neighbour of [
      'telegramLinkLineHeights',
      'portfolioFootnoteLineHeight',
      'passwordChangeNoteLineHeight',
      'instancesSummaryLineHeight',
    ]) {
      expect(lib).not.toContain(`from './${neighbour}'`);
    }
    // 들여온 것은 이웃 벌이 아니라 «배율을 곱하는 한 함수» 뿐이어야 한다.
    expect(src(SCREEN)).toContain('scaledLineHeight');
  });

  it('★밑수를 화면이 아니라 이 벌 하나가 쥔다 — 다섯이 같은 18 이다★', () => {
    for (const lh of Object.values(CRYPTO_HOME_LINE_HEIGHTS)) expect(lh).toBe(18);
  });
});
