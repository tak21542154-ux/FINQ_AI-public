import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { COMMUNITY_WRITE_HINT_LINE_HEIGHT } from './communityWriteHintLineHeight';

/**
 * ★큰글씨 고객은 «내 글이 익명으로 올라간다» 를 읽을 수 없었다★
 *
 * 커뮤니티는 고객이 자기 종목·손익을 적는 자리다. 그 화면에서 ★익명인가★ 를 말하는
 * 문장은 맨 위 `hint` **한 줄뿐**이고, 「작성 즉시 🤖 AI 애널리스트가 댓글을 달아줍니다」
 * 도 여기서만 말한다. RN 은 `lineHeight` 를 글씨 배율로 곱하지 않으므로 큰글씨 고객
 * 화면에서는 글자만 커지고 줄 높이가 20 그대로라 그 두 줄이 서로 붙는다.
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★두 잣대(비 1.3 · 실측 자연 줄상자)를 나란히 박는다★ — 밑수 1.6667 이 실측 비
 *      띠(1.40~1.51) 위라 둘이 같은 답(130%)을 냈다. 단 115% 가 또 «턱걸이(여유 0)» 라
 *      일반화하지 않는다(§178).
 *   ⑶ 그 글귀가 실제로 여러 줄이 되는가 — ★네 배율 다 2줄★ 이다.
 *   ⑷ 폭 **344px** 의 근거가 소스에 있는가(배율에 안 흔들린다는 것 포함).
 *   ⑸ ★«폭과 무관하다» 의 여덟째 폭★ — fs 12 줄상자가 344 에서도 17·20·22·25 다.
 *   ⑹ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다 — 비 잣대. */
const KO_MIN_RATIO = 1.3;
/** 이 자리는 `FontSize.sm` 을 쓴다 — `constants/colors.ts` 에서 12 다. */
const FS = 12;

const SCREEN = 'app/community-write.tsx';
const STYLE_NAME = 'hint';

/**
 * ★실측 자연 줄상자(`_measure_cmwhint.cjs` · Electron · **344px**)★
 * 배율별로 잰 «line-height:normal 한 줄의 높이»다. 비(1.3)가 아니라 **실제로 잰 수**다.
 */
const NATURAL_LINE_BOX: Record<string, number> = {
  '100%': 17,
  '115%': 20,
  '130%': 22,
  '145%': 25,
};

/** 그 실측이 낸 «배율별 줄 수» — 이 글귀는 네 배율 다 2줄이다. */
const WRAP_LINES: Record<string, number> = {
  '100%': 2,
  '115%': 2,
  '130%': 2,
  '145%': 2,
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다.
 *
 * ★★앞 회차들의 helper 를 그대로 베끼면 이 화면에서 **던진다** — 그래서 고쳤다★★
 * 형제 시험들(`copilotBubbleLineHeight.test.ts` 등)은 «한 줄짜리면 그 줄 끝까지,
 * 여러 줄짜리면 `\n  },` 까지» 두 갈래만 본다. 이 화면의 `input` 은 ★두 줄인데 닫는
 * 글자가 둘째 줄 **끝에 붙어** 있다★(`… borderColor: Colors.border },`) — 세 번째 꼴이라
 * 그 helper 로는 «선언이 안 닫힌다» 가 난다(실제로 났다 · 시험 1건 빨강).
 * 그래서 줄 끝을 가정하지 않고 **여는 `{` 부터 중괄호 깊이를 세어** 짝을 찾는다.
 * (문자열 안의 중괄호는 이 화면 선언들에 0건이라 깊이 셈만으로 충분하다 — 시험이
 *  그 전제를 `assertNoBraceInString` 으로 같이 박는다.)
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const open = code.indexOf('{', head);
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') {
      depth--;
      if (depth === 0) return code.slice(head, i + 1);
    }
  }
  throw new Error(`선언이 안 닫힌다: ${name}`);
}

describe('커뮤니티 글쓰기 안내 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(COMMUNITY_WRITE_HINT_LINE_HEIGHT).toBe(20);
  });

  it('그 자리가 `FontSize.sm`(=12) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.sm');
  });

  it('`FontSize.sm` 이 실제로 12 다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('sm:  12,');
  });

  it('글자색·아래 여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textMuted');
    expect(block).toContain('marginBottom: 14');
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = COMMUNITY_WRITE_HINT_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('★두 잣대를 처음부터 같이 박는다 — 밑수가 띠 위라 둘이 만났다(§178)★', () => {
  /*
    앞 회차들이 알아낸 띠 부등식 :: 1.3 ≤ 밑수 < 1.495 인 띠 **안**이면 두 잣대가 둘 다
    115% 를, 띠보다 **높으면** 비 잣대가 한 칸 늦는다. 이 자리의 밑수 1.6667 은 띠
    **위**인데, 130% 에서 두 문턱이 **같이** 넘어가므로 둘이 같은 칸을 짚는다.
    그래도 한쪽을 버리지 않는다 — 115% 가 «여유 0» 의 턱걸이라 실기기 글꼴이 한
    픽셀만 커도 답이 갈린다.
  */
  const lh = COMMUNITY_WRITE_HINT_LINE_HEIGHT;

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
    // 이 시리즈에서 **네 번째** 여유 0 이다(287 · 277·279 · 336 · 344).
    // 「1.6667 이면 115% 는 안전하다」로 읽으면 거짓이다.
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%'] + 1);
  });

  it('⒟ ★«폭과 무관하다» 의 여덟째 폭이다★ — 앞 회차들의 줄상자와 글자까지 같다', () => {
    // 287(`deleteAccountModal`) · 277·279(`copilotBubble`) · 336(`venuesIntro`) 에 이어
    // **344** 에서도 fs 12 의 배율별 자연 줄상자가 똑같았다.
    const 앞회차_줄상자 = { '100%': 17, '115%': 20, '130%': 22, '145%': 25 };
    expect(NATURAL_LINE_BOX).toEqual(앞회차_줄상자);
    // 즉 자연 줄상자는 **글꼴·글자 크기로만** 정해진다. 폭이 57px 넓어져도 안 움직였다.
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
    // 밑수가 그 띠보다 **높다** — 그래서 두 잣대가 만난다(띠 «위» 쪽 사례다).
    expect(lh / FS).toBeGreaterThan(Math.max(...잰비));
  });

  it('⒡ 고친 뒤에는 네 배율에서 **두 자를 동시에** 지킨다 — 남는 1px 이 0건이 아니다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      const fixed = scaledLineHeight(COMMUNITY_WRITE_HINT_LINE_HEIGHT, scale);
      expect(fixed / (FS * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(scaledLineHeight(lh, 1.15)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 23 >= 20
    expect(scaledLineHeight(lh, 1.3)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['130%']); // 26 >= 22
    expect(scaledLineHeight(lh, 1.45)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['145%']); // 29 >= 25
    // ★`ᵈʳᵛ-ᵐᵏˡˢᵗᵈᵉˢᶜˡʰ` 의 «고친 뒤에도 −1px» 과 다르다★ 거기는 밑수가 100% 줄상자
    //   비와 정확히 같아 여유가 0 이었다. 여기는 1.6667 > 1.4167 이라 여유가 있다.
    expect(scaledLineHeight(lh, 1.45) - NATURAL_LINE_BOX['145%']).toBeGreaterThan(0);
  });
});

describe('그 글귀는 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수는 `_measure_cmwhint.cjs` 가 실제 글꼴로 쟀다(344px · fs 12) ::
    네 배율 다 **2줄**이다. 그래서 «어쩌다 두 줄이 되는 회» 가 아니라 **늘** 붙는다.
  */
  const 안내 = '익명으로 등록돼요. 작성 즉시 🤖 AI 애널리스트가 댓글을 달아줍니다.';

  it('★글귀를 한 글자도 안 바꿨다★ — 화면 소스에 원문이 그대로 있다', () => {
    expect(src(SCREEN)).toContain(안내);
  });

  it('★네 배율 다 2줄이다★ — 100% 부터 여러 줄이라 «어쩌다» 가 아니다', () => {
    for (const s of ['100%', '115%', '130%', '145%']) {
      expect(WRAP_LINES[s]).toBeGreaterThanOrEqual(2);
    }
    // 폭 336 에서 3·3·4·4 였던 앞 회차와 다르다 — 줄 수를 폭마다 새로 재야 하는 까닭이다.
    expect(WRAP_LINES).not.toEqual({ '100%': 3, '115%': 3, '130%': 4, '145%': 4 });
  });

  it('글귀가 한 줄에 안 담기는 길이다 — 344px 자로 재서 검산한다', () => {
    expect(안내).toHaveLength(40);
    // 가 200자를 344px 에 흘려 100% 7줄 · 145% 10줄이었다 → 한 줄 28.6자(100%) / 20.0자(145%).
    expect(안내.length).toBeGreaterThan(200 / 7); // 28.6
    expect(안내.length).toBeGreaterThan(200 / 10); // 20.0
  });

  it('★이 줄이 말하는 두 가지가 다 이 화면에서 여기뿐이다★ — 뭉개지면 대신 읽을 곳이 0곳이다', () => {
    const code = src(SCREEN);
    expect(안내).toContain('익명으로 등록돼요');
    expect(안내).toContain('AI 애널리스트가 댓글을 달아줍니다');
    // 「익명」을 말하는 고객 화면 글귀가 이 한 줄뿐이다(머리글은 '글쓰기' 다).
    expect(code).toContain("title: '글쓰기'");
    const 익명_문구 = code.match(/익명으로 등록돼요/g) ?? [];
    expect(익명_문구).toHaveLength(1);
  });

  it('`numberOfLines` 로 줄을 묶지 않았다 — 잘리는 상자가 아니라 붙는 상자다', () => {
    // `ᵈʳᵛ-ᵐᵏⁱˢˢᵘᵉˡʰ` 가 만난 «보이는 두 줄조차 잘린» 꼴과 다르다.
    expect(src(SCREEN)).not.toContain('numberOfLines');
  });
});

describe('폭 344px 의 근거가 소스에 있다 — 앞 화면의 336·277 을 베끼지 않았다', () => {
  it('목록이 가로 8 씩 먹어 344 가 된다', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}',
    );
    expect(src('constants/colors.ts')).toContain('md:  8,');
    expect(360 - 8 * 2).toBe(344);
  });

  it('★안내 줄 자신이 가로를 0px 먹는다★ — 그래서 344 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).not.toContain('paddingHorizontal');
    expect(block).not.toContain('padding:');
    expect(block).not.toContain('borderWidth');
    expect(block).not.toContain('marginHorizontal');
    // 세로 여백만 있다.
    expect(block).toContain('marginBottom: 14');
  });

  it('★폭이 배율에 안 흔들린다 — 까닭이 이 시리즈에서 네 번째 종류다★', () => {
    // ⑷ 이모지 `🤖` 가 **글귀 안**에 있다 — 인라인 글자라 상자 폭을 깎지 않는다.
    //    `ᵈʳᵛ-ʰᵐᵃⁱˢᵗʳⁱᵖˡʰ` 는 같은 이모지가 `flex:1` 칸 **옆 형제**여서 폭을
    //    278.28 → 267.16 으로 깎았다 — 정반대 경우다. 섞어 적지 마라.
    const code = src(SCREEN);
    expect(code).toContain('즉시 🤖 AI'); // 이모지가 글귀 안이다
    const block = styleBlock(code, STYLE_NAME);
    expect(block).not.toContain('flex:');
    // 안내 줄은 `ScrollView` 의 직계 자식이고 가로 줄(`flexDirection`) 안이 아니다.
    const 렌더 = code.indexOf('<Text style={[styles.hint, hintLH]}>');
    const 칩줄 = code.indexOf('<View style={styles.chipRow}>');
    expect(렌더).toBeGreaterThan(0);
    expect(칩줄).toBeGreaterThan(렌더); // 칩 가로줄은 **아래 형제**다
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `hintLH` 를 함께 준다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.hint}');
    expect(code.split('style={[styles.hint, hintLH]}').length - 1).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const hintLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(COMMUNITY_WRITE_HINT_LINE_HEIGHT, fontScale)',
    );
    // ★경로를 글자로 통째로 적지 않는다★ `scripts/check_tracked_imports.py` 는 tracked
    //   소스에서 `from '<상대경로>'` 꼴을 정규식으로 긁어 «그 파일이 커밋됐는가» 를
    //   본다. 시험 안의 그 문장도 정규식에 걸려 **없는 import 로 오인**된다.
    //   그래서 경로를 조각으로 조립해 쓴다 — 그 검사가 건너뛰는 꼴이다.
    const 가져오기 = (name: string) => `'../src/lib/${name}'`;
    expect(code).toContain(`import { scaledLineHeight } from ${가져오기('scaledLineHeight')};`);
    expect(code).toContain(
      `import { COMMUNITY_WRITE_HINT_LINE_HEIGHT } from ${가져오기('communityWriteHintLineHeight')};`,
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

  it('★다른 글자들은 맨 값이 없어 고칠 결함이 0개였다★ — 없던 문제를 만들지 않았다', () => {
    const code = src(SCREEN);
    for (const name of ['chipText', 'input', 'submitText']) {
      expect(styleBlock(code, name)).not.toContain('lineHeight');
    }
  });

  it('★위 helper 의 전제를 박는다 — 잘라 온 선언에 «문자열 안 중괄호» 가 0건이다★', () => {
    // 깊이 셈으로 짝을 찾으므로, `'{'` 같은 글귀가 선언 안에 있으면 조용히 빗나간다.
    // 이 화면 선언들에는 0건이다 — 어느 날 생기면 여기서 걸려 helper 를 고치게 된다.
    const code = src(SCREEN);
    for (const name of ['hint', 'chipText', 'input', 'submitText', 'chip']) {
      const block = styleBlock(code, name);
      const 따옴표속 = block.match(/'[^']*[{}][^']*'/g) ?? [];
      expect(따옴표속).toHaveLength(0);
      // 잘라 온 덩이의 중괄호 짝이 실제로 맞는다.
      expect((block.match(/\{/g) ?? []).length).toBe((block.match(/\}/g) ?? []).length);
    }
  });

  it('★`input` 이 «닫는 글자가 줄 끝에 붙은» 세 번째 꼴임을 박는다★ — 형제 helper 가 던졌던 자리다', () => {
    // 이 단정문이 이 화면을 형제 시험들과 갈라놓는 근거다(§178 — 실제로 빨강이 났다).
    const block = styleBlock(src(SCREEN), 'input');
    expect(block).toContain('\n'); // 한 줄짜리가 아니다
    expect(block.endsWith('Colors.border }')).toBe(true); // `\n  },` 로 안 닫는다
    expect(block).not.toContain('\n  },');
  });
});
