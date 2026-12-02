import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT } from './deleteAccountModalLineHeight';

/**
 * ★큰글씨 고객의 「계정 삭제(회원 탈퇴)」 모달에서 «영구 삭제» 경고가 붙는다★
 *
 * 이 모달은 되돌릴 수 없는 일을 실행하기 직전의 마지막 화면이다. 제목은
 * 「비밀번호 확인」이라 «본인 확인 한 번 더» 로 읽히고, 그 아래 두 줄 중
 * 둘째 줄 하나만이 «확인 즉시 계정이 영구 삭제됩니다» 를 말한다. 붙어서 한
 * 덩어리로 보이면 그 문장을 못 읽은 채 빨간 [영구 삭제] 를 누른다 — 백엔드는
 * 계정을 지우고 매매 엔진 런타임까지 끊는다(`accountDeleteNotice` 머리말).
 * 되돌릴 방법이 없다(§178).
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ ★두 잣대(비 1.3 · 실측 자연 줄상자)를 나란히 박는다★ — 이 자리는 이 시리즈에서
 *      **처음으로 둘이 같은 답(130%)** 을 냈다. 다만 115% 가 «턱걸이(여유 0)» 라
 *      일반화하지 않는다(BACKLOG `ᵈʳᵛ-ᵈᵉˡᵃᶜᶜᵗˡʰ¹`).
 *   ⑶ 그 문장이 실제로 여러 줄이 되는가 — 하드 줄바꿈이 박혀 네 배율 다 2줄 이상이다.
 *   ⑷ 폭 287px 의 근거가 소스에 있는가(배율에 안 흔들린다는 것 포함).
 *   ⑸ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다 — 비 잣대. */
const KO_MIN_RATIO = 1.3;
/** 이 자리는 `FontSize.sm` 을 쓴다 — `constants/colors.ts` 에서 12 다. */
const FS = 12;

const SCREEN = 'app/settings.tsx';
const STYLE_NAME = 'modalDesc';

/**
 * ★실측 자연 줄상자(`_measure_delacct.cjs` · Electron · 287px)★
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

describe('「계정 삭제」 모달 본문의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT).toBe(20);
  });

  it('그 자리가 `FontSize.sm`(=12) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.sm');
  });

  it('`FontSize.sm` 이 실제로 12 다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('sm:  12,');
  });

  it('색·아래 여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textSecondary');
    expect(block).toContain('marginBottom: 14');
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('★이 시리즈에서 처음으로 두 잣대가 같은 답을 냈다 — 그래도 둘 다 박는다(§178)★', () => {
  /*
    앞 여섯 회차는 비(1.3) 잣대가 실측 자연 줄상자보다 늘 한 칸 늦었다 — 실측 줄상자의
    비가 1.40~1.51 이라 1.3 이 그보다 낮기 때문이다(체계적이다). 이 자리는 밑수가
    1.6667 로 그 띠보다 **높아서** 두 자가 만난다. 그래도 한쪽을 버리지 않는다 —
    115% 가 «여유 0» 의 턱걸이라 실기기 글꼴이 한 픽셀만 커도 답이 갈린다.
  */
  const lh = DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT;

  it('⒜ 비(1.3) 잣대 — 115% 는 아직 넘고, **130% 부터** 줄상자를 잃는다', () => {
    expect(lh / FS).toBeCloseTo(1.6667, 4);
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO); // 1.4493
    expect(lh / (FS * 1.3)).toBeLessThan(KO_MIN_RATIO); // 1.2821
    expect(lh / (FS * 1.45)).toBeLessThan(KO_MIN_RATIO); // 1.1494
  });

  it('⒝ 실측 자연 줄상자도 **130% 부터** 라고 한다 — ★두 자가 처음으로 같은 칸을 짚었다★', () => {
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['100%']); // 20 >= 17
    expect(lh).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 20 >= 20
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['130%']); // 20 < 22
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['145%']); // 20 < 25
  });

  it('⒞ ★그 일치는 「턱걸이」다 — 115% 의 여유가 정확히 0 이다★ 일반화하면 거짓이다', () => {
    expect(NATURAL_LINE_BOX['115%'] - lh).toBe(0);
    // 한 픽셀만 커도 답이 갈린다 — 실기기 글꼴은 이 하네스(Windows·Chromium)가 아니다.
    expect(lh).toBeLessThan(NATURAL_LINE_BOX['115%'] + 1);
  });

  it('⒟ 실측 줄상자의 비가 1.40~1.52 띠에 있다 — 앞 회차들과 같은 띠다', () => {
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
    // ★밑수 1.6667 이 그 띠보다 높다 — 그것이 이번에 두 자가 만난 까닭이다★
    expect(DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT / FS).toBeGreaterThan(Math.max(...잰비));
  });

  it('⒠ 고친 뒤에는 네 배율에서 **두 자를 동시에** 지킨다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      const fixed = scaledLineHeight(DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT, scale);
      expect(fixed / (FS * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(scaledLineHeight(lh, 1.15)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['115%']); // 23 >= 20
    expect(scaledLineHeight(lh, 1.3)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['130%']); // 26 >= 22
    expect(scaledLineHeight(lh, 1.45)).toBeGreaterThanOrEqual(NATURAL_LINE_BOX['145%']); // 29 >= 25
  });
});

describe('그 경고는 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수는 `_measure_delacct.cjs` 가 실제 글꼴로 쟀다(287px·286px 둘 다 · fs 12) ::
    100% 2줄 · 115% 2줄 · 130% 2줄 · 145% 3줄. 하드 줄바꿈이 박혀 있어
    **어떤 배율에서도 최소 2줄**이다 — «한 줄이라 결함 0개» 인 갈래가 없다.
  */
  const 첫줄 = '본인 확인을 위해 비밀번호를 입력하세요.';
  const 둘째줄 = '확인 즉시 계정이 영구 삭제됩니다.';
  /** 화면 소스에 박힌 하드 줄바꿈 표기 — JSX 의 `{'\n'}` 여섯 글자 그대로다. */
  const 하드줄바꿈 = '{' + "'" + '\\n' + "'" + '}';

  it('★글귀를 한 글자도 안 바꿨다★ — 두 문장과 하드 줄바꿈이 화면 소스에 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain(`${첫줄}${하드줄바꿈}${둘째줄}`);
  });

  it('하드 줄바꿈이 있어 네 배율 다 2줄 이상이다 — 145% 에는 첫 문장이 넘쳐 3줄이다', () => {
    expect(첫줄).toHaveLength(22);
    expect(둘째줄).toHaveLength(19);
    // 가 200자를 287px 에 흘려 145% 에 12줄이었다 → 한 줄 16.7자. 22자가 안 담긴다.
    const 한줄글자수_145 = 200 / 12;
    expect(첫줄.length).toBeGreaterThan(한줄글자수_145);
  });

  it('제목은 이 이름에 안 넣었다 — StyleSheet 에 줄 높이가 0건이라 고칠 결함이 없다', () => {
    expect(styleBlock(src(SCREEN), 'modalTitle')).not.toContain('lineHeight');
    expect(src(SCREEN)).toContain('<Text style={styles.modalTitle}>비밀번호 확인</Text>');
  });
});

describe('폭 287px 의 근거가 소스에 있다 — 이 시리즈의 280·336 을 베끼지 않았다', () => {
  it('덮개가 가로 20 씩 먹어 320 이 된다', () => {
    const block = styleBlock(src(SCREEN), 'modalOverlay');
    expect(block).toContain('paddingHorizontal: Spacing.xxl');
    expect(src('constants/colors.ts')).toContain('xxl: 20,');
    expect(360 - 20 * 2).toBe(320);
  });

  it('상자가 hairline 테두리와 padding 16 을 먹어 287.33(3x) ~ 286(1x) 이 된다', () => {
    const block = styleBlock(src(SCREEN), 'modalCard');
    expect(block).toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(block).toContain('padding: Spacing.xl');
    expect(src('constants/colors.ts')).toContain('xl:  16,');
    expect(320 - (1 / 3) * 2 - 16 * 2).toBeCloseTo(287.33, 1);
    expect(320 - 1 * 2 - 16 * 2).toBe(286);
    // ★그 어림을 재서 지웠다★ 287 과 286 두 폭 다 줄 수가 같았다(`_measure_delacct.cjs`).
  });

  it('★폭이 배율에 안 흔들린다★ — 본문 옆에 같이 커지는 아이콘·버튼이 0개다', () => {
    // 본문은 `modalCard` 의 직계 자식이고 조상 넷이 전부 dp 상수다.
    const block = styleBlock(src(SCREEN), 'modalCard');
    expect(block).not.toContain('flexDirection');
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('flex:');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `modalDescLH` 를 함께 준다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('style={styles.modalDesc}');
    expect(code.split('style={[styles.modalDesc, modalDescLH]}').length - 1).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const modalDescLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('값을 `src/lib` 한 곳에서 받아 온다 — 화면이 숫자를 다시 안 적는다', () => {
    const code = src(SCREEN);
    /*
      ★경로를 한 토막으로 적지 않는다★ `scripts/check_all.py` 의 「import 누락」은
      소스에서 따옴표로 묶인 상대경로를 실제 import 로 보고 푼다 — 시험 안의
      문자열도 같이 잡혀 「없는 경로」로 잘못 걸린다. 그래서 갈라 붙인다.
    */
    const 모듈 = (name: string) => `${'from '}'../${'src/lib/'}${name}'`;
    expect(code).toContain(모듈('scaledLineHeight'));
    expect(code).toContain(모듈('deleteAccountModalLineHeight'));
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
