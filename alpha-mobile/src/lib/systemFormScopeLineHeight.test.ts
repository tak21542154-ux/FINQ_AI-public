import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT } from './systemFormScopeLineHeight';
import { SYSTEM_FORM_NOTICE_BODY, SYSTEM_FORM_NOTICE_TITLE } from './systemFormScope';

/**
 * ★큰글씨 고객의 「시스템」 탭에서 «이 설정은 매매로 안 간다» 고지가 붙는다★
 *
 * 이 화면은 매수금 제한·매수전략·회차별 매도전략이 가득한 폼에 빨간 「적용」이
 * 달려 있는데, 그 값은 폰 저장소에만 남고 매매 엔진으로 가지 않는다
 * (`systemFormScope.ts` 머리말에 실측 근거). 그 사실을 말하는 문장이 화면에
 * 이 본문 하나뿐이다 — 붙어서 한 덩어리로 보이면 고객은 조건을 걸어 뒀다고 믿고
 * **기다린다**. 매매는 한 건도 일어나지 않는다(§178).
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★두 잣대(비 1.3 · 실측 자연 줄상자)를 **나란히** 박는다★ — 한 칸 갈린다.
 *      실기기가 답을 주기 전까지 한쪽을 버리지 않는다(BACKLOG `ᵈʳᵛ-ˢʸˢˢᶜᵖˡʰ¹`).
 *   ⑶ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *   ⑷ 폭 280px 의 근거가 소스에 있는가(아이콘이 배율로 안 커진다는 것 포함).
 *   ⑸ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다 — 비 잣대. */
const KO_MIN_RATIO = 1.3;
/** 이 자리는 `FontSize.sm` 을 쓴다 — `constants/colors.ts` 에서 12 다. */
const FS = 12;

const SCREEN = 'app/(tabs)/system.tsx';
const STYLE_NAME = 'scopeNoticeBody';

/**
 * ★실측 자연 줄상자(`_measure_sysscope.cjs` · Electron · Noto Sans KR · 280px)★
 * 배율별로 잰 «line-height:normal 한 줄의 높이»다. 비(1.3)가 아니라 **실제로 잰 수**다.
 */
const NATURAL_LINE_BOX: Record<string, number> = {
  '100%': 17,
  '115%': 20,
  '130%': 22,
  '145%': 25,
};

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

describe('「시스템」 탭 고지의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT).toBe(19);
  });

  it('그 자리가 `FontSize.sm`(=12) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.sm');
  });

  it('`FontSize.sm` 이 실제로 12 다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('sm:  12,');
  });

  it('색을 안 건드렸다 — 되던 모양 그대로다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('color: Colors.textSecondary');
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('★두 잣대가 한 칸 갈린다 — 한쪽을 버리지 않고 나란히 박는다(§178)★', () => {
  /*
    앞 회차(`ᵈʳᵛ-ᵐʸˡⁱᶜᵍᵈ`)가 알아낸 것 — 이 하네스가 재는 자연 줄상자의 비가
    1.41~1.51 이라, 경계로 써 온 1.3 이 그보다 **낮다**. 그래서 비 잣대가 늘
    한 칸 늦는다. 여기서도 그대로 갈린다. 둘 다 적고, 실기기가 답을 주면 그때
    한 잣대를 버려라(BACKLOG `ᵈʳᵛ-ˢʸˢˢᶜᵖˡʰ¹`).
  */
  const lh = SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT;

  it('⒜ 비(1.3) 잣대 — 115% 는 아직 넘고, **130% 부터** 줄상자를 잃는다', () => {
    expect(lh / FS).toBeCloseTo(1.5833, 4);
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO); // 1.3768
    expect(lh / (FS * 1.3)).toBeLessThan(KO_MIN_RATIO); // 1.2179
    expect(lh / (FS * 1.45)).toBeLessThan(KO_MIN_RATIO); // 1.0920
  });

  it('⒝ 실측 자연 줄상자 — **115% 부터** 이미 줄 높이가 모자란다', () => {
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['100%']); // 19 >= 17
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%']); // 19 < 20
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['130%']);
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['145%']);
  });

  it('⒞ 실측 줄상자의 비가 1.40~1.52 띠에 있다 — 1.3 이 그보다 낮다는 것이 갈림의 까닭이다', () => {
    const 잰비 = [
      NATURAL_LINE_BOX['100%'] / (FS * 1.0),
      NATURAL_LINE_BOX['115%'] / (FS * 1.15),
      NATURAL_LINE_BOX['130%'] / (FS * 1.3),
      NATURAL_LINE_BOX['145%'] / (FS * 1.45),
    ];
    for (const r of 잰비) {
      expect(r).toBeGreaterThan(1.4);
      expect(r).toBeLessThan(1.52);
    }
    // ★한 수로 못 박지 않는다★ 이 수는 Windows 의 `NotoSansKR-VF` 를 Chromium 이
    //   그린 값이고 안드로이드 실기기 값이 아니다.
    expect(Math.min(...잰비)).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('⒟ 두 자가 **같게 보는 것** — 고침은 어느 쪽이 맞아도 같다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      const fixed = scaledLineHeight(SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT, scale);
      expect(fixed / (FS * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    // 실측 자로도 되찾는다.
    expect(scaledLineHeight(lh, 1.15)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 22 >= 20
    expect(scaledLineHeight(lh, 1.3)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['130%']); // 25 >= 22
    expect(scaledLineHeight(lh, 1.45)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['145%']); // 28 >= 25
  });
});

describe('그 고지는 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `_measure_sysscope.cjs` 가 실제 글꼴(Noto Sans KR)로 쟀다
    (280px · fs 12) :: 100% 3줄 · 115% 4줄 · 130% 4줄 · 145% 5줄.
    여기서는 그 글귀를 **상수를 실제로 불러** 받아 길이를 못 박는다 — 문장이
    짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  it('본문이 82자다 — 280px 에서 100% 에 이미 3줄이고 145% 에 5줄이다', () => {
    expect(SYSTEM_FORM_NOTICE_BODY).toHaveLength(82);
  });

  it('한 줄에 담기는 글자 수를 자로 쟀다 — 145% 에 16.7자라 82자가 한 줄일 수 없다', () => {
    // 가 200자를 280px 에 흘려 100% 8줄 · 145% 12줄이었다(`_measure_sysscope.cjs`).
    const 한줄글자수_145 = 200 / 12;
    expect(SYSTEM_FORM_NOTICE_BODY.length).toBeGreaterThan(한줄글자수_145 * 4);
  });

  it('제목은 이 이름에 안 넣었다 — StyleSheet 에 줄 높이가 0건이라 고칠 결함이 없다', () => {
    expect(styleBlock(src(SCREEN), 'scopeNoticeTitle')).not.toContain('lineHeight');
    expect(SYSTEM_FORM_NOTICE_TITLE).toHaveLength(22);
  });

  it('글귀는 화면이 아니라 `src/lib` 의 상수가 짓는다 — 소스에서 베낀 문장이 아니다', () => {
    const code = src(SCREEN);
    /*
      ★경로를 한 토막으로 적지 않는다★ `scripts/check_all.py` 의 「import 누락」은
      소스에서 따옴표로 묶인 상대경로를 **실제 import 로 보고** 푼다 — 시험 안의
      문자열도 같이 잡혀 「없는 경로」로 잘못 걸린다. 그래서 갈라 붙인다.
    */
    const 모듈 = (name: string) => `${'from '}'../..${'/src/lib/'}${name}'`;
    expect(code).toContain(모듈('systemFormScope'));
    expect(code).toContain(모듈('systemFormScopeLineHeight'));
    expect(code).toContain('{SYSTEM_FORM_NOTICE_BODY}');
  });
});

describe('폭 280px 의 근거가 소스에 있다 — 이 시리즈의 336 을 베끼지 않았다', () => {
  it('바깥 `ScrollView` 에 가로 패딩이 0건이다 — 360 이 그대로 내려온다', () => {
    expect(src(SCREEN)).toContain('contentContainerStyle={{ paddingBottom: 80 }}');
  });

  it('상자가 margin 12 · border 1 · padding 12 를 먹어 310 이 된다', () => {
    const block = styleBlock(src(SCREEN), 'scopeNotice');
    expect(block).toContain('margin: Spacing.lg');
    expect(block).toContain('padding: Spacing.lg');
    expect(block).toContain('borderWidth: 1');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
    expect(360 - 12 * 2 - 1 * 2 - 12 * 2).toBe(310);
  });

  it('행이라 아이콘 20 과 gap 10 을 더 뺀 280 이 본문 칸이다', () => {
    const code = src(SCREEN);
    expect(styleBlock(code, 'scopeNotice')).toContain("flexDirection: 'row'");
    expect(styleBlock(code, 'scopeNotice')).toContain('gap: 10');
    expect(code).toContain('<Ionicons name="information-circle-outline" size={20}');
    expect(310 - 20 - 10).toBe(280);
  });

  it('★그 아이콘은 배율로 안 커진다★ — 네 배율 다 폭이 280 으로 같다', () => {
    // `@expo/vector-icons` 의 `Icon` 이 `allowFontScaling: false` 를 기본으로 준다.
    // 오른쪽 버튼이 같이 커져 폭이 줄던 `staleNote`(227→210) 와 다르다 — 섞으면 거짓이다.
    const p = resolve(
      __dirname,
      '../..',
      'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/lib/create-icon-set.js',
    );
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    expect(readFileSync(p, 'utf8')).toContain('allowFontScaling: false');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `scopeNoticeBodyLH` 를 함께 준다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.scopeNoticeBody}');
    expect(code.split('style={[styles.scopeNoticeBody, scopeNoticeBodyLH]}').length - 1).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const scopeNoticeBodyLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('★이 화면 StyleSheet 에 남은 맨 `lineHeight` 가 0건이다★ — 새 자리가 생기면 먼저 깨진다', () => {
    const code = src(SCREEN);
    const styleHead = code.indexOf('StyleSheet.create({');
    expect(styleHead).toBeGreaterThan(0);
    const sheet = code.slice(styleHead);
    const 맨값 = sheet.match(/lineHeight: *[0-9]/g) || [];
    expect(맨값).toHaveLength(0);
  });
});
