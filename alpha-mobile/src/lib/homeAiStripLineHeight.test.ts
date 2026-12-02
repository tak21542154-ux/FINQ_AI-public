import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  HOME_AI_STRIP_LINE_HEIGHT,
  HOME_AI_STRIP_FONT_SIZE,
  HOME_AI_STRIP_BADGE_WIDTH,
  HOME_AI_STRIP_TEXT_WIDTH,
  HOME_AI_STRIP_NATURAL_LINE_BOX,
  HOME_AI_STRIP_CHARS_PER_LINE,
} from './homeAiStripLineHeight';
import { HOME_ALERT_SUB_LINE_HEIGHT } from './homeAlertSubLineHeight';
import { HOME_ASSET_NOTE_LINE_HEIGHTS } from './homeAssetNoteLineHeights';
import { MARKETPLACE_LIST_LINE_HEIGHTS } from './marketplaceDetailLineHeight';

/**
 * ★홈 탭 「AI 시황 한 줄」이 큰글씨에서 줄끼리 붙고 두 줄 상자에서 잘렸다★
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 그 줄이 **이 화면에서 오늘 시장을 말하는 유일한 자리**인가 — 아니면 안 읽혀도
 *      고객이 잃는 것이 없다.
 *   ⑵ 고치기 전 비가 한글 줄상자 아래로 떨어지는가 — ★두 잣대를 갈라 못 박는다★.
 *      그리고 ★둘이 갈린 까닭★ 을 앞 조각이 세운 부등식으로 다시 확인한다.
 *   ⑶ `numberOfLines={2}` 상자가 **글자가 필요로 하는 높이보다 모자랐는가**.
 *   ⑷ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑸ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 0픽셀이다.
 *   ⑹ 폭 셈의 **근거가 되는 조상 값**이 그대로인가.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** `numberOfLines={2}` — 상자가 두 줄로 고정된다. */
const MAX_LINES = 2;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 조각으로 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'index.tsx'].join('/');
const LIB_MODULE = 'homeAiStripLineHeight';
const WIRE = 'aiStripTextLH';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error('소스를 못 찾았다: ' + p);
  return readFileSync(p, 'utf8');
}

describe('그 줄은 이 화면이 오늘 시장을 말하는 유일한 자리다 — 지어낸 문제가 아니다', () => {
  it('★`{ai.text}` 는 이 화면에 한 곳뿐이고 `numberOfLines={2}` 로 실린다★', () => {
    const code = src(SCREEN);
    expect((code.match(/\{ai\.text\}/g) ?? []).length).toBe(1);
    expect(code).toContain('numberOfLines={2}>{ai.text}</Text>');
    // 서버가 짓는 글이다 — 저장소에 정본이 0건인 까닭이다(§178).
    expect(code).toContain('getAiCommentary()');
  });

  it('위쪽 액션 카드는 «갈 곳의 이름»만 적는다 — 시장 내용이 0건이다', () => {
    const code = src(SCREEN);
    // 2×2 카드의 `sub` 는 전부 화면 이름 설명이다. 이 줄이 뭉개지면 홈은 오늘 시장에
    // 대해 한 글자도 말하지 않는다.
    for (const sub of ['전략 등록·관리', '익명 + AI 댓글', '매일 자동 브리핑', '잔고·체결 내역']) {
      expect(code).toContain(sub);
    }
  });
});

describe('고치기 전 — 두 잣대가 한 칸 갈렸고, 밑수가 띠보다 «높아서»다', () => {
  const lh = HOME_AI_STRIP_LINE_HEIGHT;
  const fs = HOME_AI_STRIP_FONT_SIZE;
  /** 배율을 먹은 글자 크기에 대한 줄 높이 비 — `lineHeight` 는 안 곱해지므로 lh 는 그대로다. */
  const ratio = (scale: number) => lh / (fs * scale);

  it('밑수는 1.5833 이다 — 이웃 둘을 베끼지 않고 따로 셌다', () => {
    expect(lh).toBe(19);
    expect(fs).toBe(12);
    expect(ratio(1)).toBeCloseTo(1.5833, 4);
    // 같은 화면의 배너 까닭 줄은 fs 11 / lh 17 → 1.5455 로 **다른 수**다.
    expect(HOME_ALERT_SUB_LINE_HEIGHT / 11).toBeCloseTo(1.5455, 4);
    expect(Math.abs(ratio(1) - HOME_ALERT_SUB_LINE_HEIGHT / 11)).toBeGreaterThan(0.03);
    // 같은 화면 자산카드 두 줄은 fs 12 / lh 19 로 **밑수가 같다** — 상자만 다르다.
    expect(HOME_ASSET_NOTE_LINE_HEIGHTS.assetFailNote / 12).toBeCloseTo(ratio(1), 4);
  });

  it('ⓐ 비(1.3) 잣대 — 115% 는 아직 1.3 위고 130% 부터 밑돈다', () => {
    expect(ratio(SCALE_115)).toBeCloseTo(1.3768, 4);
    expect(ratio(SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(ratio(SCALE_130)).toBeCloseTo(1.2179, 4);
    expect(ratio(SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(ratio(SCALE_145)).toBeCloseTo(1.092, 4);
    // ★145% 도 1.00 위다 — 「글자가 줄상자를 넘는다」를 비 잣대로는 못 적는다(§178).
    expect(ratio(SCALE_145)).toBeGreaterThan(1);
  });

  it('ⓑ 실측 줄상자 잣대 — 100% 는 넉넉하지만 115% 부터 좁다', () => {
    expect(HOME_AI_STRIP_NATURAL_LINE_BOX[100]).toBe(17);
    expect(lh).toBeGreaterThan(HOME_AI_STRIP_NATURAL_LINE_BOX[100]);
    expect(lh).toBeLessThan(HOME_AI_STRIP_NATURAL_LINE_BOX[115]); // 19 < 20
    expect(lh).toBeLessThan(HOME_AI_STRIP_NATURAL_LINE_BOX[130]); // 19 < 22
    expect(lh).toBeLessThan(HOME_AI_STRIP_NATURAL_LINE_BOX[145]); // 19 < 25
  });

  it('★★두 잣대가 갈린 까닭 — 밑수 1.5833 이 «1.3 ≤ 밑수 < 1.495» 띠보다 높다★★', () => {
    // 앞 조각(`marketplaceDetailLineHeight` · 밑수 1.4545)이 세운 부등식이다 ::
    //   둘이 «115%» 로 만나는 조건은 밑수/1.15 < 1.3 ≤ 밑수 → 1.3 ≤ 밑수 < 1.495.
    const BAND_LO = KO_MIN_RATIO;
    const BAND_HI = KO_MIN_RATIO * SCALE_115; // 1.495
    expect(BAND_HI).toBeCloseTo(1.495, 3);
    const mkBase = MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc / 11;
    expect(mkBase).toBeGreaterThanOrEqual(BAND_LO);
    expect(mkBase).toBeLessThan(BAND_HI); // 1.4545 — 띠 안이라 둘이 만났다
    // ★이 자리는 띠 «위» 다 → 비 잣대가 한 칸 늦는 쪽이다★ 예측한 대로 나왔다.
    expect(ratio(1)).toBeGreaterThanOrEqual(BAND_HI); // 1.5833 ≥ 1.495
    expect(ratio(SCALE_115)).toBeGreaterThan(BAND_LO); // 그래서 115% 를 못 짚는다
    expect(lh).toBeLessThan(HOME_AI_STRIP_NATURAL_LINE_BOX[115]); // 실측은 짚는다
  });

  it('★갈린 두 답 중 이른 쪽을 적고 늦은 쪽도 안 지운다(§178)★', () => {
    const byRatio = [SCALE_115, SCALE_130, SCALE_145].find((s) => ratio(s) < KO_MIN_RATIO);
    const byBox = ([115, 130, 145] as const).find(
      (s) => lh < HOME_AI_STRIP_NATURAL_LINE_BOX[s],
    );
    expect(byRatio).toBe(SCALE_130);
    expect(byBox).toBe(115);
    expect((byBox as number) / 100).toBeLessThan(byRatio as number); // 실측이 이르다
  });
});

describe('★`numberOfLines={2}` 라 «붙는» 데서 끝나지 않고 «잘렸다»★', () => {
  const lh = HOME_AI_STRIP_LINE_HEIGHT;

  it('두 줄 상자는 38px 로 고정인데 글자가 필요로 하는 높이는 배율과 같이 커진다', () => {
    expect(lh * MAX_LINES).toBe(38);
    const need = (s: 100 | 115 | 130 | 145) => HOME_AI_STRIP_NATURAL_LINE_BOX[s] * MAX_LINES;
    expect(need(100)).toBe(34);
    expect(need(115)).toBe(40);
    expect(need(130)).toBe(44);
    expect(need(145)).toBe(50);
    // 100% 는 상자가 넉넉하다 — 배율 1 고객에게는 고칠 결함이 0개다(숨기지 않는다).
    expect(lh * MAX_LINES).toBeGreaterThan(need(100));
    // 115% 부터 모자라고 145% 에 12px 이 잘린다.
    expect(need(115) - lh * MAX_LINES).toBe(2);
    expect(need(145) - lh * MAX_LINES).toBe(12);
  });

  it('고친 뒤 두 줄 상자가 네 배율 다 넉넉하다 — 남는 1px 이 0건이다', () => {
    const box = (s: number) => scaledLineHeight(lh, s) * MAX_LINES;
    expect(box(1)).toBe(38);
    expect(box(SCALE_115)).toBe(44);
    expect(box(SCALE_130)).toBe(50);
    expect(box(SCALE_145)).toBe(56);
    expect(box(SCALE_115)).toBeGreaterThan(HOME_AI_STRIP_NATURAL_LINE_BOX[115] * MAX_LINES);
    expect(box(SCALE_130)).toBeGreaterThan(HOME_AI_STRIP_NATURAL_LINE_BOX[130] * MAX_LINES);
    expect(box(SCALE_145)).toBeGreaterThan(HOME_AI_STRIP_NATURAL_LINE_BOX[145] * MAX_LINES);
  });

  it('★`numberOfLines={2}` 의 잘림 자체는 이 벌의 결함이 아니다 — 그대로 둔다★', () => {
    // 세 줄째가 안 보이는 것은 화면이 고른 설계다. 이 벌이 고치는 것은 «보이는 두 줄이
    // 읽히는가» 뿐이라 `numberOfLines` 를 한 글자도 안 바꿨다.
    expect(src(SCREEN)).toContain('numberOfLines={2}>{ai.text}</Text>');
  });
});

describe('고친 뒤 — 네 배율에서 줄상자를 지키고 배율 1 이하는 0픽셀이다', () => {
  const lh = HOME_AI_STRIP_LINE_HEIGHT;

  it('네 배율 다 자연 줄상자 이상이다', () => {
    expect(scaledLineHeight(lh, SCALE_115)).toBe(22);
    expect(scaledLineHeight(lh, SCALE_130)).toBe(25);
    expect(scaledLineHeight(lh, SCALE_145)).toBe(28);
    for (const [s, key] of [[SCALE_115, 115], [SCALE_130, 130], [SCALE_145, 145]] as const) {
      expect(scaledLineHeight(lh, s)).toBeGreaterThanOrEqual(HOME_AI_STRIP_NATURAL_LINE_BOX[key]);
    }
  });

  it('고친 뒤 비가 밑수(1.5833)를 배율과 무관하게 지킨다', () => {
    for (const s of [SCALE_115, SCALE_130, SCALE_145]) {
      expect(scaledLineHeight(lh, s) / (HOME_AI_STRIP_FONT_SIZE * s)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('★배율 1 이하 · 못 읽은 회는 한 픽셀도 안 바뀐다★', () => {
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
    expect(scaledLineHeight(lh, undefined)).toBe(lh);
    expect(scaledLineHeight(lh, NaN)).toBe(lh);
  });
});

describe('★화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다★', () => {
  it('lib 을 들여와 `scaledLineHeight` 로 얹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('HOME_AI_STRIP_LINE_HEIGHT');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain(
      `const ${WIRE} = { lineHeight: scaledLineHeight(HOME_AI_STRIP_LINE_HEIGHT, fontScale) };`,
    );
  });

  it('★셈만 하고 안 먹인 회를 잡는다 — 그리는 자리의 개수를 센다★', () => {
    // 지난 조각의 교훈이다 :: 배선 문자열만 보면 «계산해 두고 안 얹은» 되돌림을 놓친다.
    const code = src(SCREEN);
    expect(code).toContain(
      `<Text style={[styles.aiStripText, ${WIRE}]} numberOfLines={2}>{ai.text}</Text>`,
    );
    expect((code.match(new RegExp(`styles\\.aiStripText, ${WIRE}`, 'g')) ?? []).length).toBe(1);
    // 얹지 않은 `styles.aiStripText` 가 한 곳도 남지 않았다.
    expect(code).not.toContain('style={styles.aiStripText}');
  });

  it('★StyleSheet 에 맨 `lineHeight` 를 다시 적지 않았다★', () => {
    const code = src(SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet).toContain(
      'aiStripText: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary }',
    );
    expect(sheet).not.toMatch(/aiStripText:[^}]*lineHeight/);
    // ★이 화면 StyleSheet 에 남은 맨 `lineHeight` 가 0건이 됐다★
    expect(sheet.match(/lineHeight\s*:\s*\d+/g) ?? []).toHaveLength(0);
  });
});

describe('폭 셈의 조상 값이 그대로인가 — ★이 상자는 배율이 오르면 좁아진다★', () => {
  it('고정 크롬은 57px 이다 — padding 8×2 + 14×2 + borderLeft 3 + gap 10', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}');
    expect(code).toContain('borderLeftWidth: 3');
    expect(code).toContain('gap: 10');
    // `aiStrip` 은 padding 14 · borderLeft 3 만 있고 `borderRight` 는 0건이다.
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    const aiStrip = sheet.slice(sheet.indexOf('aiStrip: {'), sheet.indexOf('aiStripBadge'));
    expect(aiStrip).toContain('padding: 14');
    expect(aiStrip).not.toContain('borderRightWidth');
    expect(8 * 2 + 14 * 2 + 3 + 10).toBe(57);
    expect(360 - 57).toBe(303);
  });

  it('★배지가 `allowFontScaling` 을 안 꺼서 배율로 같이 커진다 — 글자 칸이 좁아진다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('aiStripBadge: { fontSize: 18 }');
    // 이 화면에 `allowFontScaling={false}` 가 0건이다 — 그래서 배지도 커진다.
    expect(code).not.toContain('allowFontScaling');
    let prev = Infinity;
    for (const s of [100, 115, 130, 145] as const) {
      expect(HOME_AI_STRIP_BADGE_WIDTH[s]).toBeGreaterThan(0);
      expect(HOME_AI_STRIP_TEXT_WIDTH[s]).toBeLessThan(prev); // ★단조 감소★
      prev = HOME_AI_STRIP_TEXT_WIDTH[s];
      // 폭 = 303 − 배지 폭 (실측 소수 둘째 자리까지).
      expect(HOME_AI_STRIP_TEXT_WIDTH[s]).toBeCloseTo(303 - HOME_AI_STRIP_BADGE_WIDTH[s], 2);
    }
    expect(HOME_AI_STRIP_TEXT_WIDTH[100] - HOME_AI_STRIP_TEXT_WIDTH[145]).toBeCloseTo(11.12, 2);
  });

  it('★자연 줄상자는 폭과 무관했다 — 267~278 에서도 17·20·22·25 다★', () => {
    // 앞 조각들이 277·279·287·310·336 에서 재도 같은 넷이었다. 이 벌은 폭이 배율마다
    // 다른 첫 자리인데도(278.28 → 267.16) 줄상자는 그대로다.
    expect(Object.values(HOME_AI_STRIP_NATURAL_LINE_BOX)).toEqual([17, 20, 22, 25]);
  });

  it('★줄 수를 안 적었다 — 글귀를 서버가 짓는다. 자로만 남긴다(§178)★', () => {
    // 폭이 좁아지고 글자가 커져 양쪽에서 줄어든다.
    expect(HOME_AI_STRIP_CHARS_PER_LINE[100]).toBe(25);
    expect(HOME_AI_STRIP_CHARS_PER_LINE[145]).toBeCloseTo(15.38, 2);
    let prev = Infinity;
    for (const s of [100, 115, 130, 145] as const) {
      expect(HOME_AI_STRIP_CHARS_PER_LINE[s]).toBeLessThan(prev);
      prev = HOME_AI_STRIP_CHARS_PER_LINE[s];
    }
  });
});
