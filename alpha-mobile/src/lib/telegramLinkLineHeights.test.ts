import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { TELEGRAM_LINK_LINE_HEIGHTS } from './telegramLinkLineHeights';

/**
 * ★「텔레그램 연동」의 여섯 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 그 줄들이 **실제로 서는 말**이고 **한 줄이 아닌가** — 한 줄짜리라면 비가 낮아도
 *      고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 비가 **어느 배율부터** 한글 줄상자(1.3) 아래였는가 — 셋으로 갈린다.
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
/** `FontSize.xs` = 11 · `FontSize.sm` = 12 (`constants/colors.ts`). */
const FS_XS = 11;
const FS_SM = 12;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'telegram-link.tsx'].join('/');
const TOKENS = ['constants', 'colors.ts'].join('/');
const LIB_MODULE = 'telegramLinkLineHeights';

/** 화면에 통째로 적혀 있는 정본 문장들이다(서버가 주는 값이 아니다). */
const HEADER_SUB = '체결·목표도달·손절 알림을 텔레그램으로 받습니다.';
const PENDING_HINT = '아래 버튼으로 6자리 코드를 발급받아 텔레그램 봇에게 보내면 연동됩니다.';
const STEPS = [
  '① 위 버튼으로 6자리 코드를 발급받습니다.',
  '② 텔레그램에서 핀큐AI 봇을 엽니다.',
  "③ 봇에게 코드를 그대로 보내거나 '/link 코드' 를 입력합니다.",
  '④ 잠시 후 이 화면이 자동으로 "연동 완료"로 바뀝니다.',
];

/**
 * ★`.ai-team/measure-wrap-lines.py` 실측★ word·char 가 전부 같았다.
 * 폭은 hairlineWidth 를 **1**(가장 좁은 쪽)로 잡았다 — 좁을수록 줄이 더 많이 나오므로
 * «여러 줄이다» 를 과장하지 않는 쪽이다.
 */
const WRAP = {
  headerSub: { width: 272, fs: FS_XS, lines: { 100: 1, 115: 2, 130: 2, 145: 2 } },
  pendingHint: { width: 310, fs: FS_SM, lines: { 100: 2, 115: 2, 130: 2, 145: 2 } },
  /** 「연동 방법」 ③ — 100% 한 줄이었다가 115% 에서 쪼개진다. */
  step3: { width: 310, fs: FS_SM, lines: { 100: 1, 115: 2, 130: 2, 145: 2 } },
  /** 「연동 방법」 ④ — 130% 에서 쪼개진다. */
  step4: { width: 310, fs: FS_SM, lines: { 100: 1, 115: 1, 130: 2, 145: 2 } },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 줄들은 실제로 서는 말이고 여러 줄이 된다 — 지어낸 문제가 아니다', () => {
  it('★화면이 그 문장들을 통째로 적어 두고 있다 — 바뀌면 실측이 거짓이 된다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(HEADER_SUB);
    expect(code).toContain(PENDING_HINT);
    for (const s of STEPS) expect(code).toContain(s);
  });

  it('★연동 절차를 적은 자리가 이 넷뿐이다★ 못 읽으면 대신 읽을 곳이 없다', () => {
    const code = src(SCREEN);
    for (const s of STEPS) expect(code.split(s)).toHaveLength(2);
    // 그 절차가 필요한 이유 — chat_id 직접 설정 경로가 막혀 있다(파일 머리주석).
    expect(code).toContain('코드 직접 chat_id 설정 불가');
    expect(code).toContain('연동 방법');
  });

  it('★한 줄짜리가 아니다 — 줄 높이가 고객 화면을 실제로 바꾼다★', () => {
    // 배율을 올리면 쪼개지는 자리(headerSub·③·④)와 언제나 두 줄인 자리(pendingHint).
    expect(WRAP.headerSub.lines[100]).toBe(1);
    expect(WRAP.headerSub.lines[115]).toBe(2);
    expect(WRAP.pendingHint.lines[100]).toBe(2);
    expect(WRAP.step3.lines[115]).toBe(2);
    expect(WRAP.step4.lines[130]).toBe(2);
    // 네 자리 모두 145% 에서 두 줄 이상이다.
    for (const w of Object.values(WRAP)) expect(w.lines[145]).toBeGreaterThan(1);
  });

  it('★서버가 주는 두 칸은 줄 수를 안 적는다(§178) — 대신 안 잘린다는 것만 못 박는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('{statusError}');
    expect(code).toContain('{codeInfo.instructions}');
    // 이 화면에는 `numberOfLines` 가 0건이다 — 여러 줄이 실제로 설 수 있다.
    expect(code.match(/numberOfLines/g) ?? []).toHaveLength(0);
  });
});

describe('폭 셈의 근거가 되는 조상 값이 그대로다', () => {
  it('ScrollView 가 가로로 12 씩만 깎는다 — 336 이 나온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}');
    expect(src(TOKENS)).toContain('lg:  12,');
    expect(360 - 12 * 2).toBe(336);
  });

  it('`headerSub` 는 아이콘 26 과 gap 12 를 더 뺀 flex 칸이다 — 272 가 나온다', () => {
    const code = src(SCREEN);
    const block = code.slice(code.indexOf('headerCard: {'));
    const body = block.slice(0, block.indexOf('}'));
    expect(body).toContain("flexDirection: 'row'");
    expect(body).toContain('gap: Spacing.lg');
    expect(body).toContain('padding: Spacing.lg');
    expect(body).toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(code).toContain('<Ionicons name="paper-plane" size={26}');
    expect(336 - 12 * 2 - 1 * 2 - 26 - 12).toBe(WRAP.headerSub.width);
  });

  it('`pendingHint`·`stepText` 는 padding 12×2 와 테두리만 깎인다 — 310 이 나온다', () => {
    const code = src(SCREEN);
    const card = code.slice(code.indexOf('  card: {'));
    const cardBody = card.slice(0, card.indexOf('}'));
    expect(cardBody).toContain('padding: Spacing.lg');
    expect(cardBody).toContain('borderWidth: 1');
    const steps = code.slice(code.indexOf('stepsCard: {'));
    const stepsBody = steps.slice(0, steps.indexOf('}'));
    expect(stepsBody).toContain('padding: Spacing.lg');
    expect(stepsBody).toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(336 - 12 * 2 - 1 * 2).toBe(WRAP.pendingHint.width);
    expect(WRAP.step3.width).toBe(WRAP.pendingHint.width);
  });
});

describe('고치기 전 줄 높이는 ★칸마다 다른 배율에서★ 한글 줄상자보다 좁았다', () => {
  it('밑수가 넷으로 갈린다(1.4545 · 1.5 · 1.5833 · 1.8333)', () => {
    expect(TELEGRAM_LINK_LINE_HEIGHTS.headerSub / FS_XS).toBeCloseTo(1.4545, 4);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.linkedHint / FS_SM).toBeCloseTo(1.5, 4);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.pendingHint / FS_SM).toBeCloseTo(1.5, 4);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.errorText / FS_SM).toBeCloseTo(1.5, 4);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.instrText / FS_SM).toBeCloseTo(1.5833, 4);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.stepText / FS_SM).toBeCloseTo(1.8333, 4);
  });

  it('`headerSub` 는 ★115% 부터★ 1.3 아래다(1.2648)', () => {
    const raw = TELEGRAM_LINK_LINE_HEIGHTS.headerSub / (FS_XS * 1.15);
    expect(raw).toBeCloseTo(1.2648, 3);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
  });

  it('18·19 칸은 115% 를 간신히 넘고 ★130% 부터★ 1.3 아래다', () => {
    expect(TELEGRAM_LINK_LINE_HEIGHTS.pendingHint / (FS_SM * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.pendingHint / (FS_SM * 1.3)).toBeCloseTo(1.1538, 3);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.pendingHint / (FS_SM * 1.3)).toBeLessThan(KO_MIN_RATIO);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.instrText / (FS_SM * 1.3)).toBeCloseTo(1.2179, 3);
    expect(TELEGRAM_LINK_LINE_HEIGHTS.instrText / (FS_SM * 1.3)).toBeLessThan(KO_MIN_RATIO);
  });

  it('`stepText` 만 ★145% 에서★ 처음 1.3 아래다(1.2644) — 130% 까지는 멀쩡했다', () => {
    expect(TELEGRAM_LINK_LINE_HEIGHTS.stepText / (FS_SM * 1.3)).toBeGreaterThan(KO_MIN_RATIO);
    const raw = TELEGRAM_LINK_LINE_HEIGHTS.stepText / (FS_SM * 1.45);
    expect(raw).toBeCloseTo(1.2644, 3);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
  });

  it('145% 에서는 여섯 칸이 **전부** 1.3 아래였다', () => {
    const fs: Record<string, number> = { headerSub: FS_XS };
    for (const [k, lh] of Object.entries(TELEGRAM_LINK_LINE_HEIGHTS)) {
      expect(lh / ((fs[k] ?? FS_SM) * 1.45)).toBeLessThan(KO_MIN_RATIO);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 여섯 칸이 한글 줄상자(1.3)를 지킨다`, () => {
      const fs: Record<string, number> = { headerSub: FS_XS };
      for (const [k, lh] of Object.entries(TELEGRAM_LINK_LINE_HEIGHTS)) {
        expect(scaledLineHeight(lh, scale) / ((fs[k] ?? FS_SM) * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      }
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    for (const lh of Object.values(TELEGRAM_LINK_LINE_HEIGHTS)) {
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
    }
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    for (const lh of Object.values(TELEGRAM_LINK_LINE_HEIGHTS)) {
      expect(scaledLineHeight(lh, undefined)).toBe(lh);
      expect(scaledLineHeight(lh, NaN)).toBe(lh);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
    for (const key of Object.keys(TELEGRAM_LINK_LINE_HEIGHTS)) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.${key}, fontScale)`,
      );
    }
  });

  it('★`style={styles.X}` 꼴이 한 곳도 안 남았다★ 남으면 그 줄만 안 따라간다', () => {
    const code = src(SCREEN);
    const suffix: Record<string, string> = {
      headerSub: 'headerSubLH',
      linkedHint: 'linkedHintLH',
      pendingHint: 'pendingHintLH',
      errorText: 'errorTextLH',
      instrText: 'instrTextLH',
      stepText: 'stepTextLH',
    };
    for (const [key, lh] of Object.entries(suffix)) {
      expect(
        code.match(new RegExp(`style=\\{styles\\.${key}(?![A-Za-z0-9_])\\}`, 'g')) ?? [],
      ).toHaveLength(0);
      const arrays =
        code.match(new RegExp(`\\[styles\\.${key}(?![A-Za-z0-9_])[^\\]]*\\]`, 'g')) ?? [];
      expect(arrays).toHaveLength(1);
      expect(arrays[0]).toContain(lh);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight\s*:/g) ?? []).toHaveLength(0);
  });
});

describe('이 화면에 남은 자리가 0곳이다', () => {
  it('★`lineHeight` 선언이 StyleSheet 에 0건이다★ 새로 생기면 먼저 깨진다', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight\s*:\s*\d/g) ?? []).toHaveLength(0);
  });

  it('나머지 글자 줄들은 `lineHeight` 를 안 적어 RN 기본값이다 — 0줄 건드렸다', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    for (const untouched of ['headerTitle: {', 'codeValue: {', 'stepsTitle: {', 'ttlText: {']) {
      expect(sheet).toContain(untouched);
    }
  });

  it('이웃 한 벌을 0곳 들여왔다 — 밑수도 폭도 다른 값을 끌어다 붙이지 않았다', () => {
    const lib = src(['src', 'lib', `${LIB_MODULE}.ts`].join('/'));
    for (const neighbour of [
      'PORTFOLIO_FOOTNOTE_LINE_HEIGHT',
      'PASSWORD_CHANGE_NOTE_LINE_HEIGHTS',
      'BRIEFING_LINE_HEIGHTS',
      'ALERT_CHANNEL_HINT_LINE_HEIGHT',
    ]) {
      expect(lib).not.toContain(`import { ${neighbour}`);
    }
  });
});
