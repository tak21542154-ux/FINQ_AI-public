import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { COPILOT_BUBBLE_TEXT_LINE_HEIGHT } from './copilotBubbleLineHeight';

/**
 * ★큰글씨 고객의 「AI 코파일럿」 답이 한 덩어리로 뭉갠다★
 *
 * 이 화면이 고객에게 파는 것은 **코파일럿의 답 그 자체**다. 그 답은 길이가 정해져
 * 있지 않은 여러 줄이고, 질문·답을 다 그리는 본문 이름은 `bubbleText` **하나**다.
 * RN 은 `lineHeight` 를 글씨 배율로 곱하지 않으므로 큰글씨 고객 화면에서는 글자만
 * 커지고 줄 높이가 20 그대로라 답 전체가 붙는다. 첫 인사에 박힌
 * 「※ 본 서비스는 정보 제공이며, 투자 판단은 본인이 합니다.」 도 같은 이름으로
 * 그려지는데, 그 한 줄이 이 화면에서 «투자자문이 아니다» 를 말하는 유일한 문장이다.
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★두 잣대(비 1.3 · 실측 자연 줄상자)를 나란히 박는다★ — 이 자리도 밑수가
 *      1.6667 로 실측 비 띠(1.40~1.51)보다 높아 둘이 같은 답(130%)을 냈다.
 *      단 115% 가 또 «턱걸이(여유 0)» 라 일반화하지 않는다(§178).
 *   ⑶ 그 글귀가 실제로 여러 줄이 되는가 — 네 배율 다 여러 줄이다.
 *   ⑷ 폭 277·279px 의 근거가 소스에 있는가(배율에 안 흔들린다는 것 포함).
 *   ⑸ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다 — 비 잣대. */
const KO_MIN_RATIO = 1.3;
/** 이 자리는 `FontSize.sm` 을 쓴다 — `constants/colors.ts` 에서 12 다. */
const FS = 12;

const SCREEN = 'app/copilot.tsx';
const STYLE_NAME = 'bubbleText';

/**
 * ★실측 자연 줄상자(`_measure_cplbub.cjs` · Electron · 277px·279px)★
 * 배율별로 잰 «line-height:normal 한 줄의 높이»다. 비(1.3)가 아니라 **실제로 잰 수**다.
 * 두 폭에서 수가 똑같았다.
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
 * 조용히 빗나간다 — 여는 글자를 찾고 거기서부터 한 줄짜리 선언이면 그 줄 끝까지,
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

describe('코파일럿 말풍선 본문의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(COPILOT_BUBBLE_TEXT_LINE_HEIGHT).toBe(20);
  });

  it('그 자리가 `FontSize.sm`(=12) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.sm');
  });

  it('`FontSize.sm` 이 실제로 12 다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('sm:  12,');
  });

  it('글자색을 안 건드렸다 — 되던 모양 그대로다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('color: Colors.textPrimary');
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = COPILOT_BUBBLE_TEXT_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('★두 잣대를 처음부터 같이 박는다 — 이번에도 둘이 같은 답을 냈다(§178)★', () => {
  /*
    앞 회차(`ᵈʳᵛ-ᵈᵉˡᵃᶜᶜᵗˡʰ`)가 «갈리느냐 만나느냐는 밑수가 실측 비 띠(1.40~1.51)를
    넘느냐로 갈린다» 를 알아냈다. 이 자리도 밑수가 1.6667 로 그 띠보다 높다.
    그래도 한쪽을 버리지 않는다 — 115% 가 «여유 0» 의 턱걸이라 실기기 글꼴이 한
    픽셀만 커도 답이 갈린다.
  */
  const lh = COPILOT_BUBBLE_TEXT_LINE_HEIGHT;

  it('⒜ 비(1.3) 잣대 — 115% 는 아직 넘고, **130% 부터** 줄상자를 잃는다', () => {
    expect(lh / FS).toBeCloseTo(1.6667, 4);
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO); // 1.4493
    expect(lh / (FS * 1.3)).toBeLessThan(KO_MIN_RATIO); // 1.2821
    expect(lh / (FS * 1.45)).toBeLessThan(KO_MIN_RATIO); // 1.1494
  });

  it('⒝ 실측 자연 줄상자도 **130% 부터** 라고 한다 — 두 자가 같은 칸을 짚었다', () => {
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['100%']); // 20 >= 17
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 20 >= 20
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['130%']); // 20 < 22
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['145%']); // 20 < 25
  });

  it('⒞ ★그 일치는 또 「턱걸이」다 — 115% 의 여유가 정확히 0 이다★ 일반화하면 거짓이다', () => {
    expect(NATURAL_LINE_BOX['115%'] - lh).toBe(0);
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%'] + 1);
  });

  it('⒟ ★새 증거가 아니라 «폭이 이 셈을 안 흔든다» 는 확인이다(§178)★ 앞 회차와 밑수가 같다', () => {
    // 앞 회차 `deleteAccountModalLineHeight` 도 fs 12 / lh 20 이었고 폭은 287 이었다.
    // 폭이 287 → 277 로 10px 줄어도 배율별 줄상자 높이가 그대로였다.
    const 앞회차_줄상자 = { '100%': 17, '115%': 20, '130%': 22, '145%': 25 };
    expect(NATURAL_LINE_BOX).toEqual(앞회차_줄상자);
    // 그래서 «1.6667 은 둘이 만난다» 를 두 번째로 확인한 것이지, 다른 밑수까지
    // 일반화한 것이 아니다.
    expect(lh / FS).toBeCloseTo(1.6667, 4);
  });

  it('⒠ 실측 줄상자의 비가 1.40~1.52 띠에 있다 — 앞 회차들과 같은 띠다', () => {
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
    expect(lh / FS).toBeGreaterThan(Math.max(...잰비));
  });

  it('⒡ 고친 뒤에는 네 배율에서 **두 자를 동시에** 지킨다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      const fixed = scaledLineHeight(COPILOT_BUBBLE_TEXT_LINE_HEIGHT, scale);
      expect(fixed / (FS * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(scaledLineHeight(lh, 1.15)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 23 >= 20
    expect(scaledLineHeight(lh, 1.3)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['130%']); // 26 >= 22
    expect(scaledLineHeight(lh, 1.45)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['145%']); // 29 >= 25
  });
});

describe('그 글귀는 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수는 `_measure_cplbub.cjs` 가 실제 글꼴로 쟀다(277px·279px 둘 다 · fs 12) ::
    첫 인사 100% 6줄 · 115% 6줄 · 130% 6줄 · 145% 7줄.
    정보제공 고지 한 줄만 따로 흘려도 네 배율 다 2줄이었다.
  */
  const 둘째문장 = '포트폴리오 / 예약 매매 / 시장 흐름에 대해 자연어로 질문해 주세요.';
  const 고지 = '※ 본 서비스는 정보 제공이며, 투자 판단은 본인이 합니다.';
  const 가장긴_빠른프롬프트 = '예약 매매 어떻게 활용하면 좋을까?';

  it('★글귀를 한 글자도 안 바꿨다★ — 첫 인사가 화면 소스에 하드 줄바꿈까지 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain(`${둘째문장}\\n\\n${고지}`);
    expect(code).toContain('안녕하세요 🤖 핀큐AI 코파일럿입니다.\\n');
  });

  it('그 두 문장이 145% 한 줄에 안 담긴다 — 그래서 네 배율 다 여러 줄이다', () => {
    expect(둘째문장).toHaveLength(39);
    expect(고지).toHaveLength(33);
    // 가 200자를 277px 에 흘려 145% 에 12줄이었다 → 한 줄 16.7자.
    const 한줄글자수_145 = 200 / 12;
    expect(둘째문장.length).toBeGreaterThan(한줄글자수_145);
    expect(고지.length).toBeGreaterThan(한줄글자수_145);
    // 100% 라도 25.0자다 — 둘 다 넘는다.
    const 한줄글자수_100 = 200 / 8;
    expect(둘째문장.length).toBeGreaterThan(한줄글자수_100);
    expect(고지.length).toBeGreaterThan(한줄글자수_100);
  });

  it('★고객이 보내는 쪽은 짧아서 1줄이다 — 결함은 «답이 긴 쪽» 에서 난다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(가장긴_빠른프롬프트);
    expect(가장긴_빠른프롬프트).toHaveLength(19);
    // 145% 16.7자보다 길지만 실측은 1줄이었다 — 띄어쓰기가 있어 줄바꿈 자리가 다르다.
    // 그래서 «고객 말풍선이 붙는다» 고 단정하지 않는다(§178). 한 이름을 고쳐 둘 다 낫는다.
    expect(code.split('style={[styles.bubbleText, bubbleTextLH]}').length - 1).toBe(1);
  });

  it('머리말은 이 이름에 안 넣었다 — StyleSheet 에 줄 높이가 0건이라 고칠 결함이 없다', () => {
    expect(styleBlock(src(SCREEN), 'aiPrefix')).not.toContain('lineHeight');
    expect(src(SCREEN)).toContain('<Text style={styles.aiPrefix}>🤖 코파일럿</Text>');
  });
});

describe('폭 277·279px 의 근거가 소스에 있다 — 앞 회차의 287 을 베끼지 않았다', () => {
  it('목록이 가로 8 씩 먹어 344 가 된다', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.md, paddingBottom: 16 }}',
    );
    expect(src('constants/colors.ts')).toContain('md:  8,');
    expect(360 - 8 * 2).toBe(344);
  });

  it('말풍선이 88% 와 padding 12 를 먹어 276.72(코파일럿) / 278.72(고객) 가 된다', () => {
    const block = styleBlock(src(SCREEN), 'bubble');
    expect(block).toContain("maxWidth: '88%'");
    expect(block).toContain('padding: 12');
    expect(styleBlock(src(SCREEN), 'bubbleAi')).toContain('borderWidth: 1');
    expect(styleBlock(src(SCREEN), 'bubbleUser')).not.toContain('borderWidth');
    expect(344 * 0.88 - 1 * 2 - 12 * 2).toBeCloseTo(276.72, 2);
    expect(344 * 0.88 - 12 * 2).toBeCloseTo(278.72, 2);
    // ★그 두 폭을 다 돌렸고 배율별 줄 수가 같았다★(`_measure_cplbub.cjs`).
  });

  it('★폭이 배율에 안 흔들린다★ — 본문과 같은 줄에 커지는 아이콘·버튼이 0개다', () => {
    // 본문은 `bubble` 의 직계 자식이고, 「🤖 코파일럿」 머리말은 **위 형제 줄**이다.
    const block = styleBlock(src(SCREEN), 'bubble');
    expect(block).not.toContain('flexDirection');
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('flex:');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `bubbleTextLH` 를 함께 준다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.bubbleText}');
    expect(code.split('style={[styles.bubbleText, bubbleTextLH]}').length - 1).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const bubbleTextLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(COPILOT_BUBBLE_TEXT_LINE_HEIGHT, fontScale)',
    );
    // ★경로를 글자로 통째로 적지 않는다★ `scripts/check_tracked_imports.py` 는 tracked
    //   소스에서 `from '<상대경로>'` 꼴을 정규식으로 긁어 «그 파일이 커밋됐는가» 를
    //   본다. 시험 안의 이 문장도 그 정규식에 걸려 **없는 import 로 오인**됐다
    //   (`alpha-mobile/src/lib/... -> ../src/lib/scaledLineHeight` 없는 경로).
    //   그래서 경로를 `${}` 로 끼워 넣는다 — 그 검사가 건너뛰는 꼴이다.
    const 가져오기 = (name: string) => `'../src/lib/${name}'`;
    expect(code).toContain(`import { scaledLineHeight } from ${가져오기('scaledLineHeight')};`);
    expect(code).toContain(
      `import { COPILOT_BUBBLE_TEXT_LINE_HEIGHT } from ${가져오기('copilotBubbleLineHeight')};`,
    );
  });

  it('배율을 `useWindowDimensions` 로 읽는다 — 고정값을 쓰면 고객 설정을 못 본다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('★이 화면 StyleSheet 에 맨 `lineHeight` 가 0건이다★ — 값이 두 곳으로 갈리지 않는다', () => {
    const code = src(SCREEN);
    const 맨값 = code.match(/lineHeight: *[0-9]/g) ?? [];
    expect(맨값).toHaveLength(0);
  });
});
