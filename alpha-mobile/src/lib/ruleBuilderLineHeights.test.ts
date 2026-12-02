import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { RULE_BUILDER_LINE_HEIGHTS } from './ruleBuilderLineHeights';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「내 규칙 만들기」의 **세** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 여덟이다 ::
 *   ⑴ ★★이 화면은 **서버를 한 번도 안 부른다**★★ — 시리즈의 네 번째 꼴이다
 *      (`ai-research` 같았다 · `live-signals` 폰이 버렸다 · `briefing` 서버가 안 보낸다 ·
 *      **규칙 만들기 서버가 0건**). 그 사실을 못 박아 둔다.
 *   ⑵ ★그런데 면책에는 «다른 채널의 정본»이 있다★ — 카페24 랜딩 #builder 와 폰 글귀가
 *      **뜻은 같고 글자는 다르다**. 양쪽을 **둘 다** 박아 어느 한쪽이 바뀌면 깨지게 한다.
 *      ★이 회차는 글귀를 한 글자도 안 고쳤다 — 사람이 정할 몫이다(CLAUDE.md).★
 *   ⑶ 두 자리가 **실제로 서는가** · 그 문장이 **몇 줄인가**. `sentence` 는 고객이 고른
 *      넷의 조합이라 **144 갈래**다 — 최단·기본·최장 셋을 다 쟀다.
 *   ⑷ ★밑수가 **칸마다 다른데** 깨지는 배율은 둘 다 **130%** 다★ — 앞 화면들의
 *      「115% 부터」를 여기 쓰면 **거짓**이다(그 수는 1.4545 짜리 칸의 것이다).
 *   ⑸ ★폭이 칸마다 다르고 둘 다 **새 수**다★ `sentence` 303(`hairlineWidth` 테두리) ·
 *      `disclaimerText` 288(**네 변 테두리 + 나란히 선 아이콘 + gap**). 토큰에서 다시 센다.
 *   ⑹ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑺ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑻ ★게이트가 두 칸 다 0건이다★ — 운영 DB 가 죽어 있어도 잴 수 있다는 근거다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'rule-builder.tsx'].join('/');
const LIB_MODULE = 'ruleBuilderLineHeights';
/** 같은 빌더의 «다른 채널 정본» — 카페24 랜딩 #builder. */
const LANDING = ['..', '_homepage_cafe24', 'finqai.php'].join('/');

const WIRE: Record<string, string> = {
  sentence: 'sentenceLH',
  disclaimerText: 'disclaimerLH',
  introSub: 'introSubLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  sentence: FontSize.lg,
  disclaimerText: FontSize.xs,
  introSub: FontSize.sm,
};
const SLOTS = ['sentence', 'disclaimerText', 'introSub'] as const;
const BASE = RULE_BUILDER_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  // `readSourceForWiring.ts` 머리주석과 같은 이유 — core.autocrlf=true 체크아웃의
  // CRLF 가 리터럴 \n 매칭을 배선과 무관하게 깨는 것을 막는다.
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

/** 화면이 손수 적은 면책을 JSX 에서 꺼낸다 — 줄바꿈은 빈칸 하나로 접힌다. */
function screenDisclaimer(): string {
  const code = src(SCREEN);
  const m = code.match(
    /<Text style=\{\[styles\.disclaimerText[^\]]*\]\}>\n([\s\S]*?)\n\s*<\/Text>/,
  );
  if (!m) throw new Error('화면 면책을 못 찾았다');
  return m[1].trim().replace(/\s*\n\s*/g, ' ');
}

describe('⑴ ★이 화면은 서버를 한 번도 안 부른다 — 줄높이보다 먼저 본 것★', () => {
  it('`fetch(`·`api.` 호출이 **0건**이다 — 문장을 화면이 그 자리에서 조립한다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('fetch(');
    expect(code).not.toMatch(/\bapi\.[a-zA-Z]/);
    // 고른 값 넷으로 화면이 조립한다.
    expect(code).toContain('const sentenceParts = useMemo(');
  });

  it('서버 클라이언트를 들여오지 않는다', () => {
    const code = src(SCREEN);
    // ★통짜 경로를 적지 않는다★ `check_tracked_imports.py` 가 이 문자열을 **이 시험
    //   파일의 import** 로 읽어 「없는 경로」라고 잡는다(머리주석 참고). 조각으로 짓는다.
    const CLIENT_MODULE = ['api', 'client'].join('/');
    for (const prefix of ['../src/', '@/']) {
      expect(code).not.toContain(`from '${prefix}${CLIENT_MODULE}'`);
    }
  });
});

describe('⑵ ★면책에는 «다른 채널의 정본»이 있다 — 뜻은 같고 글자는 다르다★', () => {
  it('카페24 랜딩 #builder 가 같은 자리에 **다른 글자**로 적는다', () => {
    const landing = src(LANDING);
    expect(landing).toContain(
      '실제 주문이 아닌 <b>구성 예시</b>입니다. 종목·수치는 회원이 직접 설정하며, 수익을 보장하지 않고 원금 손실이 발생할 수 있습니다.',
    );
    // 폰은 어순이 다르고 「회원이」가 없다 — 같은 문자열이 아니다.
    expect(screenDisclaimer()).not.toBe(
      '※ 실제 주문이 아닌 구성 예시입니다. 종목·수치는 회원이 직접 설정하며, 수익을 보장하지 않고 원금 손실이 발생할 수 있습니다.',
    );
  });

  it('★세 의무는 **양쪽 다** 갖고 있다★ — 빠진 의무가 0건이라 급히 고칠 결함이 아니다', () => {
    const landing = src(LANDING);
    const screen = screenDisclaimer();
    for (const duty of ['구성 예시', '수익을 보장하지 않', '원금 손실이 발생할 수 있습니다']) {
      expect(screen, `폰에 「${duty}」 가 없다`).toContain(duty);
      expect(landing, `랜딩에 「${duty}」 가 없다`).toContain(duty);
    }
  });

  it('★이 회차는 폰 면책 글귀를 한 글자도 안 고쳤다★(컴플라이언스 판단은 사람 몫)', () => {
    expect(screenDisclaimer()).toBe(
      '구성 예시이며 실제 주문이 아닙니다. 종목·수치는 직접 설정하며 수익을 보장하지 않고 원금 손실이 발생할 수 있습니다.',
    );
  });

  it('★화면 머리주석이 그 갈림을 숨기지 않는다(§178)★', () => {
    const code = src(SCREEN);
    expect(code).toContain('하단 면책 한 문장은 글자가 갈려 있다');
    // 「문구는 … 동일하게 맞췄다」라는 통짜 단정이 남아 있으면 거짓이다.
    expect(code).not.toContain('실시간으로 조립된다. 문구는 홈페이지 랜딩');
  });

  it('금지 표현이 0건이다 — 「수익을 보장하지 않고」는 **부정문**이라 정본이다', () => {
    const code = src(SCREEN);
    // ★「자동매매」가 소스에 **한 번** 있다 — 화면 머리주석의 컴플라이언스 규칙 줄
    //   (「'자동매매'가 아닌 '시스템 트레이딩' 표현만 쓴다」)이다. 0건이라 적으면
    //   거짓이므로 **그 한 줄만 있음**을 박는다(§178).
    expect((code.match(/자동매매/g) ?? []).length).toBe(1);
    expect(code).toContain("· '자동매매'가 아닌 '시스템 트레이딩' 표현만 쓴다.");
    expect(code).not.toContain('수익보장');
    expect(code).not.toContain('수익을 보장합니다');
    // 면책 문장 자신은 「보장하지 않고」다 — 이 어미까지 같이 박는다.
    expect(screenDisclaimer()).toContain('수익을 보장하지 않고');
  });
});

describe('⑸ 폭은 토큰에서 다시 센다 — 둘 다 이 시리즈의 **새 수**다', () => {
  /** 폰 기준 폭. 루트 `ScrollView` 의 `contentContainerStyle` 은 `paddingBottom` 만이다. */
  const SCREEN_W = 360;
  /** `hairlineWidth` 는 1/픽셀비 — 2배 기기 0.5 ×2 = 1. 3배 기기여도 303 이다. */
  const SENT_W = SCREEN_W - Spacing.lg * 2 - Spacing.xl * 2 - 1;
  const DISC_W = SCREEN_W - Spacing.lg * 2 - 1 * 2 - Spacing.lg * 2 - 16 - Spacing.sm;
  /** `introSub` — 감싼 `intro` 의 `paddingHorizontal` 하나뿐이다(테두리·아이콘 0건). */
  const SUB_W = SCREEN_W - Spacing.lg * 2;

  it('루트가 가로를 안 가져간다 — `contentContainerStyle` 이 `paddingBottom` 뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    expect(code).toContain('contentContainerStyle={{ paddingBottom: Spacing.huge }}');
    expect(code).not.toContain('contentContainerStyle={{ padding:');
  });

  it('★`sentence` 는 감싼 `View` + `Card` 기본 패딩 + hairline 테두리라 303★', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      '<View style={{ paddingHorizontal: Spacing.lg, marginTop: Spacing.lg }}>',
    );
    expect(code).toContain('<Card variant="elevated"');
    // `Card` 는 `padding` 을 안 넘기면 기본이 `Spacing.xl`(16)이고 테두리가 hairline 이다.
    expect(code).not.toContain('<Card variant="elevated" padding=');
    const card = src(['src', 'ui', 'Card.tsx'].join('/'));
    expect(card).toContain("padding = 'xl',");
    expect(card).toContain('borderWidth: StyleSheet.hairlineWidth,');
    expect(SENT_W).toBe(303);
  });

  it('★`disclaimerText` 는 **네 변 테두리 + 나란히 선 아이콘 + gap** 까지 빠져 288★', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}disclaimerBox: \{[^{}]*\}/);
    expect(decl, 'disclaimerBox 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain("flexDirection: 'row',");
    expect(decl![0]).toContain('gap: Spacing.sm,');
    expect(decl![0]).toContain('marginHorizontal: Spacing.lg,');
    expect(decl![0]).toContain('padding: Spacing.lg,');
    // ★한쪽 테두리가 아니다★ — `briefing` 의 `borderLeftWidth: 3` 과 다르다.
    expect(decl![0]).toContain('borderWidth: 1,');
    expect(decl![0]).not.toContain('borderLeftWidth');
    // 통이 row 라 아이콘이 **나란히** 선다 → 그 폭까지 빠진다.
    expect(code).toContain('<Ionicons name="information-circle-outline" size={16}');
    const text = code.match(/\n {2}disclaimerText: \{[^{}]*\}/);
    expect(text, 'disclaimerText 선언을 못 찾았다').not.toBeNull();
    expect(text![0]).toContain('flex: 1,');
    expect(DISC_W).toBe(288);
  });

  it('★`introSub` 은 감싼 `intro` 의 `paddingHorizontal` 하나뿐이라 336★', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}intro: \{[^{}]*\}/);
    expect(decl, 'intro 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg,');
    // ★가로를 가져가는 것이 그것뿐임을 박는다★ — 형제 `sentence` 는 `Card` 안이고
    //   `disclaimerText` 는 테두리·아이콘·gap 까지 뺐다. 이 자리는 셋 다 0건이다.
    expect(decl![0]).not.toContain('marginHorizontal');
    expect(decl![0]).not.toContain('borderWidth');
    const sub = code.match(/\n {2}introSub: \{[^{}]*\}/);
    expect(sub, 'introSub 선언을 못 찾았다').not.toBeNull();
    expect(sub![0]).not.toContain('paddingHorizontal');
    expect(sub![0]).not.toContain('flex: 1,');
    // 이 줄은 `intro` 의 **직계 자식 Text** 다 — row 통도, 나란히 선 아이콘도 없다.
    expect(code).toContain('<Text style={[styles.introSub, introSubLH]}>');
    expect(SUB_W).toBe(336);
  });

  it('★`introSub` 의 336 은 **새 수가 아니다** — 이미 나온 336 과 겹쳤다(§178)★', () => {
    // 「또 새 수다」라고 적으면 거짓이다. 감싼 통이 `paddingHorizontal: Spacing.lg`
    //   하나뿐인 자리라 같은 이유로 같아졌다 — 그래도 선언을 열어 셌다.
    expect(SUB_W).toBe(SCREEN_W - Spacing.lg * 2);
    expect([336, 318, 317, 312]).toContain(SUB_W);
    // 같은 화면의 형제 둘과는 셋 다 서로 다르다 — 셈이 자리마다 다르다는 증거다.
    expect(SUB_W).not.toBe(SENT_W);
    expect(SUB_W).not.toBe(DISC_W);
  });

  it('두 폭이 다르고, 이 시리즈에서 나온 넷 중 어느 수와도 같지 않다', () => {
    expect(SENT_W).not.toBe(DISC_W);
    for (const old of [336, 318, 317, 312]) {
      expect(SENT_W).not.toBe(old);
      expect(DISC_W).not.toBe(old);
    }
  });
});

describe('⑶ 세 자리는 실제로 서는 자리다 — 한 줄인 회가 **아예 없다**', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).

  it('`sentence` 글귀는 **고객이 고른 넷의 조합** — 144 갈래다', () => {
    const code = src(SCREEN);
    // 2 × 6 × 3 × 4 = 144. 표 넷의 칸 수를 소스에서 센다(수를 베끼지 않는다).
    const keys = (name: string) => {
      const m = code.match(
        new RegExp(String.raw`const ${name}: Record<\w+, string> = \{([^}]*)\}`),
      );
      if (!m) throw new Error(`${name} 을 못 찾았다`);
      return (m[1].match(/^\s{2}\w+:/gm) ?? []).length;
    };
    expect(keys('ASSET_TEXT') * keys('ENTRY_TEXT') * keys('EXEC_TEXT') * keys('RISK_TEXT')).toBe(
      144,
    );
    // 303 / fs 16 실측 ::
    //   최단 61자 100% 743.0px **3줄** · 115% 834.0 **3** · 130% 942.0 **4** · 145% **4**
    //   기본 76자 100% 877.0px **3줄** · 115% 984.0 **4** · 130% 1112.0 **5** · 145% **5**
    //   최장 85자 100% 1014.0 **4줄** · 115% 1138.0 **4** · 130% 1285.0 **5** · 145% **5**
    // ★가장 짧은 조합도 100% 에 세 줄이다★ — 이 고침이 어떤 조합에서도 닿는다.
    // ★굵은 글씨(`sentenceStrong` 두 토막)를 뺀 수라 위 줄 수는 **하한**이다(§178).
    expect(code).toContain('sentenceStrong');
    expect(FONT.sentence).toBe(16);
  });

  it('`sentence` 는 화면을 열면 **바로** 선다 — 기본 조합이 소스에 박혀 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain("useState<AssetKey>('stock')");
    expect(code).toContain("useState<EntryKey>('rsi')");
    expect(code).toContain("useState<ExecKey>('split')");
    expect(code).toContain("useState<RiskKey>('both')");
  });

  it('`disclaimerText` 는 66자 — **100% 에 이미 두 줄**, 115% 에 세 줄이다(288 / 11)', () => {
    expect(screenDisclaimer().length).toBe(66);
    // 288 / fs 11 :: 100% 522.0px word **2** / char **2** · 115% 634.0 **3** ·
    //   130% 682.0 **3** · 145% 795.0 word **4** / char **3**
    // ★줄이 느는 배율(115%)과 밑수가 깨지는 배율(130%)이 **다르다**★ — 100% 에 이미
    //   두 줄이라 130% 에서 그 줄들이 서로 붙는다.
    expect(FONT.disclaimerText).toBe(11);
  });

  it('★`introSub` 은 50자 — **네 배율 다 두 줄**이라 줄 수로는 검산이 안 된다★(336 / 12)', () => {
    const code = src(SCREEN);
    const m = code.match(
      /<Text style=\{\[styles\.introSub[^\]]*\]\}>\n([\s\S]*?)\n\s*<\/Text>/,
    );
    expect(m, '화면 안내 줄을 못 찾았다').not.toBeNull();
    const line = m![1].trim().replace(/\s*\n\s*/g, ' ');
    expect(line).toBe(
      '자산 · 진입조건 · 실행 · 청산을 골라보세요. 고를 때마다 규칙 문장이 바로 바뀝니다.',
    );
    expect(line.length).toBe(50);
    // 336 / fs 12 실측(`.ai-team/measure-wrap-lines.py`) :: 100% 415.0px word **2** /
    //   char **2** · 115% 482.0 **2** · 130% 565.0 **2** · 145% 597.0 **2**
    // ★100% 에 이미 두 줄이고 145% 까지 두 줄이다★ — 변하는 것은 줄 **사이**뿐이라
    //   「줄이 늘었다」로 이 고침을 검산하면 틀린다(형제 `sentence` 는 115% 에 늘었다).
    expect(FONT.introSub).toBe(12);
  });

  it('★`introSub` 은 이 화면을 **어떻게 쓰는지** 말하는 유일한 줄이다★', () => {
    const code = src(SCREEN);
    // 위는 제목 한 줄, 아래는 바로 섹션 머리다 — 사용법을 적는 자리가 여기 하나다.
    expect(code).toContain('<Text style={styles.introTitle}>내 규칙 만들기</Text>');
    expect(code).toContain('<SectionHeader title="① 자산" />');
    // 「골라보세요」·「바로 바뀝니다」 둘 다 **같은 한 줄** 안에 있다.
    const guides = code.match(/골라보세요|바로 바뀝니다/g) ?? [];
    expect(guides.length).toBe(2);
  });
});

describe('⑷ ★밑수가 칸마다 다른데 깨지는 배율은 세 칸 다 130% 다★', () => {
  it('`sentence` — 1.625 · 115% 는 **아직 지킨다** · 130% 부터 밑돈다', () => {
    expect(BASE.sentence / FONT.sentence).toBeCloseTo(1.625, 4);
    expect(BASE.sentence / (FONT.sentence * SCALE_115)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(BASE.sentence / (FONT.sentence * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.sentence / (FONT.sentence * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
  });

  it('`disclaimerText` — 1.5454 · 115% 는 **아직 지킨다** · 130% 부터 밑돈다', () => {
    expect(BASE.disclaimerText / FONT.disclaimerText).toBeCloseTo(1.5454, 3);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_115)).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.disclaimerText / (FONT.disclaimerText * SCALE_145)).toBeGreaterThan(1);
  });

  it('`introSub` — 1.5 · 115% 를 **0.0043 차이로** 지킨다 · 130% 부터 밑돈다', () => {
    expect(BASE.introSub / FONT.introSub).toBeCloseTo(1.5, 4);
    const at115 = BASE.introSub / (FONT.introSub * SCALE_115);
    expect(at115).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    // ★셋 중 가장 아슬아슬하다★ 1.3043 — 형제 둘(1.4130 · 1.3439)보다 1.3 에 가깝다.
    expect(at115 - KO_MIN_RATIO).toBeLessThan(0.01);
    expect(BASE.introSub / (FONT.introSub * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(BASE.introSub / (FONT.introSub * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
  });

  it('★세 칸의 밑수가 서로 다른데 깨지는 배율은 셋 다 130% 다★', () => {
    const ratios = SLOTS.map((slot) => BASE[slot] / FONT[slot]);
    expect(new Set(ratios).size).toBe(SLOTS.length); // 한 수를 베낀 칸이 0건이다
    for (const slot of SLOTS) {
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(BASE[slot] / (FONT[slot] * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★앞 화면들의 「115% 부터」를 여기 쓰면 거짓이다★ — 밑수가 1.4545 가 아니다', () => {
    for (const slot of SLOTS) {
      expect(Math.abs(BASE[slot] / FONT[slot] - 1.4545)).toBeGreaterThan(0.01);
    }
    // 두 칸의 글자 크기·줄 높이가 서로 다르다 — 한 수를 두 칸에 베끼지 않았다.
    expect(FONT.sentence).not.toBe(FONT.disclaimerText);
    expect(BASE.sentence).not.toBe(BASE.disclaimerText);
  });
});

describe('⑹ 고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(BASE[slot], scale) / (FONT[slot] * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(BASE[slot], 1)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], 0.85)).toBe(BASE[slot]);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(BASE[slot], undefined)).toBe(BASE[slot]);
      expect(scaledLineHeight(BASE[slot], NaN)).toBe(BASE[slot]);
    });
  }
});

describe('⑺ 그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain(LIB_MODULE);
  });

  it('두 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(RULE_BUILDER_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    }
  });

  it('두 칸은 한 자리씩이고 둘 다 배선을 탄다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(1);
      expect(arrays[0]).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 칸 선언에 `lineHeight` 가 0건이다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n {2}${slot}: \{[^{}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 화면에 남은 literal 이 **0건**이다 — `introSub` 까지 닫았다★', () => {
    const code = src(SCREEN);
    // 지난 회차는 1건이었다(`introSub`). 이 회차가 그 마지막 칸을 배선으로 옮겼다.
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
    // ★이웃 화면(`ai-workflows`)의 넷도 닫혔다★ — 이 시리즈의 폰 화면 literal 이
    // 여기까지 0건이 됐다(그 화면의 한 벌은 `aiWorkflowsLineHeights` 다).
    const other = src(['app', 'ai-workflows.tsx'].join('/'));
    expect((other.match(/lineHeight: \d/g) ?? []).length).toBe(0);
    // fs `FontSize.sm`(12) / lh 18 = 1.5 — 값은 한 벌에서만 온다.
    expect(BASE.introSub / FontSize.sm).toBeCloseTo(1.5, 4);
  });

  it('★`lineHeight` 를 아예 안 적은 이웃은 손대지 않았다★ — 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    for (const sibling of ['sentenceLabel', 'chipText', 'summaryValue']) {
      const decl = code.match(new RegExp(String.raw`\n {2}${sibling}: \{[^{}]*\}`));
      expect(decl, `${sibling} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});

describe('⑻ ★게이트가 세 칸 다 0건이다 — 운영 DB 가 죽어 있어도 잴 수 있다★', () => {
  it('면책 상자는 **항상 노출**이다 — 조건 안이 아니다', () => {
    const code = src(SCREEN);
    // `introSub` 도 같다 — 감싼 `intro` 가 제목 바로 아래 **무조건** 선다.
    expect(code).toContain('<View style={styles.intro}>');
    expect(code).not.toContain('{styles.intro}}');
    expect(code).toContain('{/* 면책 문구 — 항상 노출 */}');
    expect(code).toContain('<View style={styles.disclaimerBox}>');
    // 앞 화면(`briefing`)의 `{!current ? … : …}` 같은 게이트가 0건이다.
    expect(code).not.toContain('<EmptyState');
    expect(code).not.toContain('loading');
  });

  it('★한 벌은 화면마다 따로다★ — 앞 화면들의 한 벌에 칸을 늘리지 않았다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('BRIEFING_LINE_HEIGHTS');
    expect(code).not.toContain('LIVE_SIGNALS_LINE_HEIGHTS');
    expect(Object.keys(RULE_BUILDER_LINE_HEIGHTS).length).toBe(3);
  });
});
