import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_RULES_LINE_HEIGHT } from './conditionRulesLineHeight';

/**
 * ★큰글씨 고객의 조건검색 「무슨 조건인가」 줄이 붙는다★
 *
 * 조건식 카드의 이 한 줄이 **누르기 전에** 그 조건식이 무엇을 훑는지 말하는 유일한
 * 자리다(`ruleText` 머리주석 — 「조건을 모른 채 결과만 보면 추천으로 읽힌다」).
 * fs 10 / lh 16 이라 124% 어름부터 줄상자를 잃는데, 「내 조건식」은 규칙을 열 개까지
 * 담을 수 있어 여러 줄이 되는 회가 실제로 있다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 줄이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고(318px · fs 10),
 *      여기서는 ⓐ 그 글귀가 나는 재료(백엔드 프리셋 규칙 · 화면의 이름표)를
 *      소스에 못 박고 ⓑ **규칙 상한이 10 이라는 것**을 백엔드에 못 박는다.
 *      ★프리셋만 보면 145% 에서도 한 줄이다★ — 그 사실을 숨기지 않고 함께 적는다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `FontSize.xxs` 를 쓴다 — `constants/colors.ts` 에서 10 이다. */
const FS = 10;

const SCREEN = 'app/condition-search.tsx';
const STYLE_NAME = 'condRules';
/** 프리셋 규칙과 규칙 개수 상한이 나는 한 곳. */
const BACKEND_ENGINE_SRC = 'alpha-backend/app/ai/condition_engine.py';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 단일 저장소의 형제 폴더(백엔드) 소스. 못 찾으면 «통과» 로 넘기지 않고 던진다. */
function repoSrc(rel: string): string {
  const p = resolve(__dirname, '../../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다 — 여는 글자를 찾고 거기서부터 **한 줄짜리 선언이면 그 줄 끝까지**,
 * 여러 줄짜리면 닫는 글자까지 자른다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const eol = code.indexOf('\n', head + 1);
  const firstLine = eol >= 0 ? code.slice(head, eol) : code.slice(head);
  if (firstLine.includes('}')) return firstLine;
  const multi = code.indexOf('\n  },', head);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('조건검색 조건식 카드 「무슨 조건인가」 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_RULES_LINE_HEIGHT).toBe(16);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('색·위 여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textMuted');
    expect(block).toContain('marginTop: Spacing.sm');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_RULES_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_RULES_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.15);
  });

  it('124% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_RULES_LINE_HEIGHT;
    expect(lh / (FS * 1.23)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.24)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_RULES_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_RULES_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 줄은 실제로 여러 줄이 된다 — 다만 프리셋만 보면 한 줄이다(§178)', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(318px · fs 10) ::
      · 프리셋 다섯 — 100%~145% 전부 **1줄**(가장 긴 것이 145% 에서 312.0px / 318px)
      · 규칙 4개인 내 조건식(56자) — 100% 1줄 · **115%/130%/145% 2줄**(145% 409.0px)
      · 규칙 2개인데 이름이 긴 것(36자) — **145% 2줄**(334.0px)
    여기서는 그 글귀가 나는 **재료**를 소스에 못 박는다 — 프리셋 규칙이 바뀌거나
    규칙 상한이 바뀌면 이 시험이 먼저 깨져 다시 재게 된다.
  */

  it('규칙을 이어 붙이는 방식이 그대로다 — 구분자가 바뀌면 글자폭이 달라진다', () => {
    const code = src(SCREEN);
    expect(code).toContain("{t.rules.map(ruleText).join('  ·  ')}");
  });

  it('이름표가 그대로다 — 「MACD 히스토그램」·「이동평균 이격」이 이 줄을 길게 만든다', () => {
    const code = src(SCREEN);
    expect(code).toContain("macd_hist: 'MACD 히스토그램',");
    expect(code).toContain("ma_cross: '이동평균 이격',");
    expect(code).toContain("volume_surge: '거래량 배수',");
    expect(code).toContain("change_rate: '등락률(%)',");
    expect(code).toContain("cross_up: '상향돌파',");
  });

  it('★프리셋만 보는 고객에게는 오늘 한 줄이다 — 그 사실을 숨기지 않는다★', () => {
    // 가장 긴 프리셋(`volume_surge_momentum` · 규칙 3개)이 145% 에서 312.0px 로
    // 폭 318px 의 98% 다. 글꼴 실측이 기기와 1~2% 다르면 두 줄로 넘어간다.
    const MEASURED_145_PX = 312.0;
    const AVAIL_PX = 318;
    expect(MEASURED_145_PX).toBeLessThan(AVAIL_PX);
    expect(MEASURED_145_PX / AVAIL_PX).toBeGreaterThan(0.97);
    // 그 프리셋이 실제로 규칙 셋이라는 것을 백엔드에 못 박는다.
    const py = repoSrc(BACKEND_ENGINE_SRC);
    expect(py).toContain('"key": "volume_surge_momentum"');
    expect(py).toContain('{"indicator": "volume_surge", "op": ">=", "value": 3, "params": {"base": 20}}');
    expect(py).toContain('{"indicator": "change_rate", "op": ">=", "value": 0, "params": {}}');
    expect(py).toContain('{"indicator": "change_rate", "op": "<=", "value": 15, "params": {}}');
  });

  it('★「내 조건식」은 규칙을 열 개까지 담는다 — 그래서 여러 줄이 되는 회가 있다★', () => {
    expect(repoSrc(BACKEND_ENGINE_SRC)).toContain('if len(rules) > 10:');
  });

  it('프리셋은 수정 불가라 고객이 **복제해서 규칙을 보탠다** — 긴 줄이 나는 길이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('(내 조건식)');
    expect(code).toContain("t.kind === 'mine'");
  });

  it('안쪽 폭 318px 의 근거가 소스에 있다 — 336 이 아니다', () => {
    const code = src(SCREEN);
    // 360 − ScrollView padding 12×2 = 336
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    // − condCard padding 8×2 = 320 − borderWidth 1×2 = 318
    const card = styleBlock(code, 'condCard');
    expect(card).toContain('padding: Spacing.md,');
    expect(card).toContain('borderWidth: 1,');
    const px = src('constants/colors.ts');
    expect(px).toContain('lg:  12,');
    expect(px).toContain('md:  8,');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `condRulesLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.condRules}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.condRules}');
    const wired = code.split('style={[styles.condRules, condRulesLH]}').length - 1;
    expect(wired).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const condRulesLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_RULES_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight:');
  });

  it('앞 조각들의 배선을 안 건드렸다 — 닫아 둔 다섯이 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.regUnknown, regUnknownLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.noticeText, noticeLH]}').length - 1).toBe(1);
  });
});
