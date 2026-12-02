import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { ALERT_CHANNEL_HINT_LINE_HEIGHTS } from './alertChannelHintLineHeight';
import { telegramChannelHint } from './telegramLinkGuide';

/**
 * ★알림 채널 화면의 «안내 줄» 이 큰글씨에서 줄끼리 붙어 있었다 — 자리가 둘이다★
 *   ⓐ 카드 안내 `cardHint` 네 자리(폭 310 · fs 11 · 밑수 1.4545)
 *   ⓑ 화면 맨 위 머리 안내 `intro` 한 자리(폭 **336** · fs **12** · 밑수 **1.5000**)
 * ★두 칸을 한 수로 뭉개지 않았다★ — 아래 시험이 값·폭·글자 크기가 다름을 못 박는다.
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 310px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이 되므로
 *      시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 카드 안내 네 자리 전부 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;
/** 머리 안내 `intro` 는 `FontSize.sm` = 12 다 — 카드 안내와 **다르다**. */
const INTRO_FONT_SIZE = 12;
/** 머리 안내가 서는 폭 — ScrollView 안쪽 직계라 카드의 310 이 아니다. */
const INTRO_WIDTH = 336;
/**
 * ★배율을 곱한 글자 크기를 정수로 반올림하는 셈★ `measure-wrap-lines.py` 와 앞 회차
 * `ᵈʳᵛ-ᶜᵈᵉᵈⁿᵗˡʰ` 가 쓴 셈법이다. 안 하는 셈은 `measure-lineheight-ratio.py` 쪽이고,
 * 둘은 115% 에서 답이 갈린다 — ★어느 쪽이 기기 실측인지는 모른다(§178)★.
 */
function drawnFontSize(fs: number, scale: number): number {
  return Math.round(fs * scale);
}

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'alert-channels.tsx'].join('/');
const LIB_MODULE = 'alertChannelHintLineHeight';
/** JSX 배선 이름 — 카드 안내는 폭이 한 가지라 자리도 하나다. */
const WIRE = 'cardHintLH';
/** 머리 안내 배선 이름 — 폭이 달라 따로 얹는다. */
const INTRO_WIRE = 'introLH';

/**
 * ★폭 310px · fs 11 실측★ `.ai-team/measure-wrap-lines.py 310 11 …`
 * 텔레그램 두 갈래의 글귀는 짐작하지 않고 **모듈을 실제로 불러** 받은 것이다 —
 * 아래 `it` 들이 그 글귀를 다시 불러 길이·낱말까지 못 박는다.
 */
const WRAP_LINES = {
  /** 94자 「⚠ 미연동 — 아래 […] 를 누르면 …」 — 115% word 4 / char 3(종전 102자와 같은 줄 수). */
  telegramUnset: { 100: 3, 115: 4, 130: 4, 145: 4 },
  /** 61자 「연동 상태를 아직 읽지 못했습니다. …」 — 130% word 3 / char 2. */
  telegramUnknown: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 15자 「연동됨 — 토글로 켜기/끄기」 ★네 배율 다 한 줄 — 결함 0건★ */
  telegramSet: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 53자 「디스코드 채널 → ⚙ 채널 편집 → …」 */
  discord: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 55자 「슬랙 워크스페이스 → 앱 → …」 */
  slack: { 100: 2, 115: 2, 130: 2, 145: 2 },
} as const;

/**
 * ★폭 336px · fs 12 실측★ `.ai-team/measure-wrap-lines.py 336 12 …`(68자)
 * word/char 가 **네 배율 다 같은 수**였다. 100% 592.0px · 115% 696.0 · 130% 805.0 ·
 * 145% 860.0.
 * ★한 줄뿐인 회가 0번이다★ — `cardHint` 의 «등록됨» 갈래(네 배율 다 1줄)와 다른 점이고,
 * 그래서 이 고침은 **어느 배율에서도** 고객 화면에 닿는다.
 */
// ★2026-10-02 에 다시 쟀다★ 글귀가 68자 → 88자로 길어졌다(거짓 둘을 떼고 체결이
//   실제로 오는 곳을 적었다). `measure-wrap-lines.py 336 12` ::
//     종전 68자 592.0/696.0/805.0/860.0px 줄 2/3/3/3
//     지금 88자 757.0/886.0/1030.0/1096.0px 줄 3/3/4/4
//   ★100%·130%·145% 에서 한 줄 늘었다★ 이 줄은 ScrollView(`paddingBottom: 80`) 맨
//   위라 아래 카드가 밀리기만 하고 **잘리는 글자가 0개**다(스크롤로 전부 닿는다 —
//   PC 조건 빌더에서 [저장]·[▶ 실행] 이 화면 밖으로 밀렸던 `262c150dc` 와 다르다).
//   한 줄 내주고 «체결이 여기로 안 온다» 는 사실을 얻는 쪽이 고객에게 이롭다.
const INTRO_WRAP_LINES = { 100: 3, 115: 3, 130: 4, 145: 4 } as const;

/** 화면에 박힌 머리 안내 정본 — 서버 문자열이 실리는 자리가 0곳이라 길이가 안 변한다. */
const INTRO_TEXT =
  '라이선스 만료 안내를 받을 채널을 선택하세요. 체결 알림은 앱 「알림」·푸시로 옵니다. 디스코드/슬랙은 webhook URL만 등록하면 즉시 사용 가능합니다.';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('네 자리는 실제로 서는 안내다 — 지어낸 문제가 아니다', () => {
  it('텔레그램 «미등록» 줄이 이 화면에서 가장 길다 — 100% 에 이미 세 줄이고 115% 에 네 줄이다', () => {
    const h = telegramChannelHint(false);
    expect(h.text).toContain('⚠ 미연동');
    expect(h.text).toContain('6자리 코드로 연동합니다');
    // ★서버 칸 이름(`chat_id`)이 고객 화면에서 사라졌다 — 줄 수는 그대로다★
    expect(h.text).not.toContain('chat_id');
    expect(h.text.length).toBe(94);
    // ★이 줄을 못 읽으면 «왜 토글이 잠겼는가» 를 모른다★ — 누를 자리가 같이 선다.
    expect(h.action).not.toBeNull();
    expect(WRAP_LINES.telegramUnset[100]).toBe(3);
    expect(WRAP_LINES.telegramUnset[115]).toBe(4);
  });

  it('텔레그램 «아직 못 읽음» 갈래는 145% 에서 세 줄이 된다 — §178 로 세운 고백이다', () => {
    const h = telegramChannelHint(undefined);
    expect(h.text).toContain('연동 상태를 아직 읽지 못했습니다');
    // ★모르는 것을 «미등록» 이라 단정하지 않는다★
    expect(h.text).not.toContain('미등록');
    expect(h.text.length).toBe(61);
    expect(WRAP_LINES.telegramUnknown[115]).toBe(2);
    expect(WRAP_LINES.telegramUnknown[145]).toBe(3);
  });

  it('텔레그램 «등록됨» 갈래만 네 배율 다 한 줄이다 — 그래도 같은 줄 높이를 쓴다', () => {
    const h = telegramChannelHint(true);
    expect(h.text).toBe('연동됨 — 토글로 켜기/끄기');
    expect(h.text.length).toBe(15);
    expect(h.action).toBeNull();
    // ★한 줄뿐이라 고칠 결함이 0건인 갈래다 — 같은 스타일이라 갈라 놓지 않는다★
    for (const n of Object.values(WRAP_LINES.telegramSet)) expect(n).toBe(1);
  });

  it('디스코드·슬랙 안내는 webhook URL 을 «어디서 얻는지» 적는 유일한 줄이고 네 배율 다 두 줄이다', () => {
    const code = src(SCREEN);
    const discord = '디스코드 채널 → ⚙ 채널 편집 → 연동 → Webhook → 새 Webhook → URL 복사';
    const slack = '슬랙 워크스페이스 → 앱 → "Incoming Webhooks" 추가 → 채널 선택 → URL 복사';
    expect(code).toContain(discord);
    expect(code).toContain(slack);
    expect(discord.length).toBe(53);
    expect(slack.length).toBe(55);
    // ★화면에 있는 것은 빈 입력칸 하나뿐이다 — 이 줄이 안 읽히면 붙여 넣을 것을 못 구한다★
    expect(code).toContain('https://discord.com/api/webhooks/...');
    expect(code).toContain('https://hooks.slack.com/services/...');
    for (const n of Object.values(WRAP_LINES.discord)) expect(n).toBe(2);
    for (const n of Object.values(WRAP_LINES.slack)) expect(n).toBe(2);
  });

  it('텔레그램 스위치는 chat_id 가 없는 동안 잠겨 있다 — 안내가 그 «사정» 을 적는 유일한 자리다', () => {
    // ★글자 그대로가 아니라 «그 조건이 남아 있는가» 를 잰다★ 2026-09-30 에 같은
    //   스위치에 조건이 하나 더 붙었다(`!canEdit` — 못 읽은 회의 쓰기를 막는다 ·
    //   `src/lib/alertChannelsState.ts`). 이 시험이 재려던 것은 그 잠금이 아니라
    //   «chat_id 가 없으면 잠긴다» 이므로, 뒤에 조건이 더 붙어도 남아야 한다.
    expect(src(SCREEN)).toMatch(/disabled=\{saving \|\|[^}]*!channels\?\.telegram\.chat_id_set\}/);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  const base = ALERT_CHANNEL_HINT_LINE_HEIGHTS.cardHint;

  it('적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)', () => {
    const raw = base / (FONT_SIZE * SCALE_115);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
    expect(raw).toBeCloseTo(1.2648, 3);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0031)', () => {
    const raw = base / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.0031, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });

  it('밑수는 1.4545 다', () => {
    expect(base / FONT_SIZE).toBeCloseTo(1.4545, 4);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  const base = ALERT_CHANNEL_HINT_LINE_HEIGHTS.cardHint;

  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  it('줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    expect(src(SCREEN)).toContain(
      `lineHeight: scaledLineHeight(ALERT_CHANNEL_HINT_LINE_HEIGHTS.cardHint, fontScale)`,
    );
  });

  it('`styles.cardHint` 가 쓰이는 세 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    // ★`style={styles.cardHint}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만
    //   배율을 안 따라가 혼자 붙는다.
    expect(code.match(/style=\{styles\.cardHint\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.cardHint(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(3);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}cardHint: \{[^}]*\}/);
    expect(decl, 'cardHint 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('★이 화면의 literal 줄높이가 이제 0건이다★ 앞 회차가 남겨 둔 `intro` 하나까지 닫았다', () => {
    // ★이 시험은 앞 회차에 «하나 남아 있다» 를 박고 있었다★ — 그 줄을 닫는 것이 고침이라
    //   같아지는 쪽으로 뒤집었다(BACKLOG `ᵈʳᵛ-ˡʰ¹·⁵⁰⁻ⁿᵉˣᵗ` ⑷ 와 같은 꼴이다).
    const rest = src(SCREEN).match(/lineHeight: \d+/g) ?? [];
    expect(rest).toHaveLength(0);
  });

  it('머리 안내에도 배선이 붙었다 — 단독 `style={styles.intro}` 가 0곳이다', () => {
    const code = src(SCREEN);
    expect(code.match(/style=\{styles\.intro\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.intro(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays).toHaveLength(1);
    expect(arrays[0]).toContain(INTRO_WIRE);
    expect(code).toContain(
      `lineHeight: scaledLineHeight(ALERT_CHANNEL_HINT_LINE_HEIGHTS.intro, fontScale)`,
    );
  });

  it('머리 안내 값도 StyleSheet 에 다시 적지 않았다', () => {
    const decl = src(SCREEN).match(/^ {2}intro: \{[^}]*\}/m);
    expect(decl, 'intro 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(decl![0]).toContain('fontSize: FontSize.sm');
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭이 달라 줄 수가 다르다', () => {
    const code = src(SCREEN);
    for (const w of [
      'NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS',
      'DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS',
      'ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS',
    ]) {
      expect(code).not.toContain(w);
    }
  });
});

describe('★머리 안내 `intro` — 이 화면이 «무슨 알림» 설정인지 말하는 유일한 줄★', () => {
  const base = ALERT_CHANNEL_HINT_LINE_HEIGHTS.intro;

  it('그 문장이 실제로 이 화면에 서 있다 — 두 조각으로 견준다(JSX 가 줄바꿈을 공백으로 접는다)', () => {
    const code = src(SCREEN);
    // ★통짜로 견줄 수 없다★ 소스는 이 문장을 두 줄로 나눠 적어 두었고 RN 이 붙여 그린다.
    expect(code).toContain('라이선스 만료 안내를 받을 채널을 선택하세요.');
    expect(code).toContain('등록하면 즉시 사용 가능합니다.');
    expect(INTRO_TEXT).toContain('디스코드/슬랙은 webhook URL만');
    expect(INTRO_TEXT.length).toBe(88);
    // ★거짓이던 두 낱말이 돌아오지 않는다★ 체결·일일리포트는 이 채널로 0건이다.
    expect(INTRO_TEXT).not.toContain('체결/일일리포트/만료알림');
    expect(INTRO_TEXT).not.toContain('일일리포트');
  });

  // ★이 시험의 뜻이 2026-10-02 에 뒤집혔다★ 종전에는 「체결이 **여기로** 간다고 적는
  //   자리가 이 줄뿐이다」 를 못 박았는데, 그 말 자체가 거짓이었다(디스코드·슬랙에 체결
  //   0건). 지금 못 박는 것은 「체결이 **어디로 오는지** 적는 자리가 이 줄뿐이다」 다.
  it('★체결 알림이 어디로 오는지 적는 자리가 이 줄 말고 0곳이다★', () => {
    // ★주석을 세면 거짓이 된다(§178)★ 고객이 읽는 것은 JSX 글귀뿐이라 `//` 줄을 먼저
    //   걷어낸다 — 안 걷으면 이 파일의 설명 주석까지 「그 말이 있는 자리」로 셈해진다.
    // ★2026-10-02 — `{/* … */}` 블록도 걷어낸다★ 이 고침이 왜 필요한지를 그 꼴의 주석
    //   으로 화면에 적었더니 「체결」 이 여섯 번 걸렸다. JSX 주석은 고객 화면에 한 글자도
    //   안 서므로 세면 거짓이다(`//` 를 걷는 것과 같은 이유다).
    const visible = src(SCREEN)
      .replace(/\{\/\*[\s\S]*?\*\//g, ' ')
      .split(/\r?\n/)
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join(' ');
    // 화면의 나머지는 채널 이름 셋과 스위치·입력칸뿐이다 — 「체결」이 이 한 줄에만 있다.
    expect(visible.match(/체결/g) ?? []).toHaveLength(1);
    // ★그 한 번이 «어디로 오는가» 와 붙어 있다★ 떼어 적으면 종전의 거짓으로 돌아간다.
    expect(visible).toContain('체결 알림은 앱 「알림」·푸시로');
    // ★이 채널로 실제로 오는 것★ 만료 안내 하나다 — 그 말도 이 줄에만 있다.
    expect(visible.match(/라이선스 만료 안내/g) ?? []).toHaveLength(1);
    // ★0건인 두 이름은 화면에서 사라졌다★
    expect(visible).not.toContain('일일리포트');
    expect(visible).not.toContain('만료알림을 받을');
  });

  it('★텔레그램만 코드 연동이라는 갈림도 이 줄이 적는다★ 그 연동 화면이 실제로 있다', () => {
    expect(INTRO_TEXT).toContain('디스코드/슬랙은 webhook URL만');
    expect(src(SCREEN)).toContain('/telegram-link');
  });

  it('폭은 336px 이다 — 카드 안내의 310 을 베끼면 틀린다(카드 밖이라 테두리·패딩을 안 뺀다)', () => {
    const decl = src(SCREEN).match(/^ {2}intro: \{[^}]*\}/m);
    expect(decl).not.toBeNull();
    // 제 몸에 가로 패딩이 0 이라 ScrollView 안쪽 폭에서 더 깎이지 않는다.
    expect(decl![0]).not.toContain('paddingHorizontal');
    expect(decl![0]).not.toContain('padding:');
    expect(decl![0]).toContain('marginBottom');
    expect(INTRO_WIDTH).toBe(360 - 12 * 2);
    // ★카드 안내와 폭이 다르다 — 같아지면 이 시험이 깨져야 한다★
    expect(INTRO_WIDTH).not.toBe(310);
  });

  it('★한 줄로 끝나는 회가 0번이다★ 100% 에 이미 세 줄이고 130% 부터 네 줄이다', () => {
    expect(INTRO_WRAP_LINES[100]).toBe(3);
    expect(INTRO_WRAP_LINES[130]).toBe(4);
    for (const n of Object.values(INTRO_WRAP_LINES)) expect(n).toBeGreaterThan(1);
    // ★`cardHint` 에는 네 배율 다 한 줄인 갈래가 있었다 — 두 자리가 다른 점이다★
    expect(Math.min(...Object.values(WRAP_LINES.telegramSet))).toBe(1);
  });

  it('밑수는 1.5000 이고 `cardHint`(1.4545) 와 다르다 — 한 수로 뭉개지 않았다', () => {
    expect(base / INTRO_FONT_SIZE).toBeCloseTo(1.5, 4);
    expect(base).not.toBe(ALERT_CHANNEL_HINT_LINE_HEIGHTS.cardHint);
    expect(INTRO_FONT_SIZE).not.toBe(FONT_SIZE);
  });

  it('★고치기 전 — «반올림하는 셈»은 115% 부터 1.3 아래다(1.2857)★', () => {
    expect(base / drawnFontSize(INTRO_FONT_SIZE, SCALE_115)).toBeCloseTo(1.2857, 4);
    expect(base / drawnFontSize(INTRO_FONT_SIZE, SCALE_115)).toBeLessThan(KO_MIN_RATIO);
  });

  it('★고치기 전 — «반올림 안 하는 셈»은 115% 에 아직 1.3 위다(1.3043) · 두 셈이 갈린다(§178)★', () => {
    const raw115 = base / (INTRO_FONT_SIZE * SCALE_115);
    expect(raw115).toBeCloseTo(1.3043, 4);
    expect(raw115).toBeGreaterThan(KO_MIN_RATIO);
    // ★BACKLOG 가 「130% 부터」라 적은 것은 이 셈이다 — 틀린 것이 아니라 셈법이 다르다★
    //   두 셈은 130% 에서 같은 답을 준다. 결함이 있다는 결론은 어느 쪽으로도 같다.
    expect(base / (INTRO_FONT_SIZE * 1.3)).toBeLessThan(KO_MIN_RATIO);
    expect(base / drawnFontSize(INTRO_FONT_SIZE, 1.3)).toBeLessThan(KO_MIN_RATIO);
  });

  it('145% 환산비는 두 셈 다 1.00 위다 — 「잘린다」고 적지 않았다(§178)', () => {
    expect(base / (INTRO_FONT_SIZE * SCALE_145)).toBeCloseTo(1.0345, 4);
    expect(base / drawnFontSize(INTRO_FONT_SIZE, SCALE_145)).toBeCloseTo(1.0588, 4);
    expect(base / drawnFontSize(INTRO_FONT_SIZE, SCALE_145)).toBeGreaterThan(1);
  });

  it('★고친 뒤에는 어느 셈으로도 네 배율 다 1.3 위다★', () => {
    for (const scale of SCALES) {
      const lh = scaledLineHeight(base, scale);
      expect(lh / (INTRO_FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(lh / drawnFontSize(INTRO_FONT_SIZE, scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 이하·못 읽은 회에는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });

  it('★145% 반올림 편차는 1.96% 다 — fs 10 자리의 5.56% 를 베끼면 안 된다★', () => {
    const lh145 = scaledLineHeight(base, SCALE_145);
    expect(lh145).toBe(26);
    const drift = Math.abs(lh145 / drawnFontSize(INTRO_FONT_SIZE, SCALE_145) / 1.5 - 1);
    expect(drift).toBeLessThan(0.02);
    expect(drift).toBeCloseTo(0.0196, 4);
  });
});

describe('★폭 310px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 스타일에는 제 몸의 `paddingHorizontal` 이 없다 — 폭이 더 깎이지 않는다', () => {
    const decl = src(SCREEN).match(/\n {2}cardHint: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('paddingHorizontal');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });

  it('카드의 안쪽 여백은 `Spacing.lg`(12) · 테두리는 1 이다 — 336 − 2 − 24 = 310', () => {
    const card = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(card).not.toBeNull();
    expect(card![0]).toContain('padding: Spacing.lg');
    expect(card![0]).toContain('borderWidth: 1');
  });

  it('ScrollView 의 바깥 여백은 `Spacing.lg`(12) 다 — 360 − 24 = 336', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}',
    );
  });

  it('바깥 `container` 에는 여백이 0 이다 — 360 에서 더 깎이지 않는다', () => {
    const container = src(SCREEN).match(/\n {2}container: \{[^}]*\}/);
    expect(container).not.toBeNull();
    expect(container![0]).not.toContain('padding');
  });
});
