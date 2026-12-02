import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from './aiPicksConsentLineHeight';
import { SCHEDULED_CONSENT_LINE_HEIGHTS } from './scheduledConsentLineHeight';
import {
  scheduledConsentView,
  scheduledConsentFailNote,
  CONSENT_EMPTY_NOTE,
} from './scheduledConsentGate';

/**
 * ★AI 포착 종목 간편 등록에서 고객이 「동의」를 누르는 문서가 네 줄에서 잘려 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ `numberOfLines={4}` 가 실제로 문서를 **잘랐다**(= 지어낸 문제가 아니다).
 *      100% 에서도 5줄 중 마지막이, 145% 에서는 8줄 중 넷이 잘렸다.
 *   ⑵ 잘린 대목이 **책임·투자자문·일임 고지**였다 — 컴플라이언스 문장이다.
 *   ⑶ 고치기 전 줄 높이 비가 실제로 좁았는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 세 자리의 글자 크기 — 셋 다 `FontSize.xs`(11)다(이웃 등록 폼의 12 와 다르다). */
const FONT_SIZE = 11;

/**
 * ★fs 11 의 자연 줄상자 — Chromium 실측(`_measure_cnspend.cjs` · 2026-09-30)★
 * 폭 310·200 두 폭에서 같은 수가 나왔다(폭과 무관하다). 이 표가 있어야
 * «한 줄뿐이면 0픽셀» 이 **왜 틀렸는지**를 수로 말할 수 있다.
 */
const NATURAL_LINE_BOX_11: Record<number, number> = { 1: 16, 1.15: 19, 1.3: 21, 1.45: 24 };

const SCREEN = 'app/ai-picks.tsx';

const SLOTS = ['consentText', 'consentFailText', 'consentPending'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  consentText: 'consentTextLH',
  consentFailText: 'consentFailTextLH',
  consentPending: 'consentPendingLH',
};

/** 서버 상수 한 벌(`LEGAL_CONSENT_TEXT`) — 화면이 실제로 받는 꼴 그대로다. */
const DOC =
  '본인은 본 매매가 본인이 사전에 명시적으로 설정한 조건에 따라 자동 실행됨을 인지하며, '
  + '이에 동의합니다. 시스템트레이딩의 특성상 슬리피지/지연체결/만료/시세 변동에 따른 모든 '
  + '손익은 본인이 책임집니다. 본 서비스는 투자 자문이 아니며, 투자 판단은 본인이 합니다. '
  + '(한국 자본시장법 시스템트레이딩 도구 — 무인가 일임매매 ✗)';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('동의 문서를 네 줄에서 자르지 않는다 — 고객이 누르는 것이 그 문서다', () => {
  it('문서는 100% 에서 이미 다섯 줄이다 — 네 줄 제한은 배율 1 고객도 잘랐다', () => {
    const v = scheduledConsentView({ text: DOC });
    expect(v.body).toBe(DOC);
    expect(v.canAccept).toBe(true);
    // 182자 · 문서 칸 안쪽 310px · fs 11 — 100% 5줄 · 115% 6 · 130% 7 · 145% 8줄
    // (`.ai-team/measure-wrap-lines.py` 안드로이드 `char` 기준).
    // 100% 에서 310px 한 줄에 들어가는 한글은 약 40자다.
    expect(v.body.length).toBeGreaterThan(40 * 4);
  });

  it('잘려 나간 대목이 책임·투자자문·일임 고지였다 — 그래서 자르면 안 된다', () => {
    const v = scheduledConsentView({ text: DOC });
    // 145% 에서 5번째 줄부터 잘렸고, 그 뒤에 이 셋이 전부 들어 있다.
    expect(v.body).toContain('모든 손익은 본인이 책임집니다');
    expect(v.body).toContain('투자 자문이 아니며');
    expect(v.body).toContain('무인가 일임매매 ✗');
    // 100% 에서도 마지막 줄이 잘렸다 — 그 줄에 이 대목이 있다.
    expect(v.body.endsWith('무인가 일임매매 ✗)')).toBe(true);
  });

  it('화면이 문서 칸의 줄 수를 더 이상 제한하지 않는다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('styles.consentText} numberOfLines');
    // 모달은 이미 ScrollView 라 자르지 않아도 다 읽힌다.
    expect(code).toContain('<ScrollView contentContainerStyle={{ paddingBottom: Spacing.lg }}>');
  });

  it('같은 문서를 그리는 이웃 화면은 원래도 안 잘랐다 — 두 화면이 이제 같다', () => {
    expect(src('app/scheduled-new.tsx')).not.toContain('styles.consentText} numberOfLines');
  });

  it('제목·미리보기의 한 줄 제한은 그대로다 — 되던 것을 안 건드렸다', () => {
    // 잘라도 되는 자리(카드 제목 등)를 같이 풀지 않았다.
    expect(src('app/scheduled-new.tsx')).toContain('styles.previewTitle} numberOfLines={1}');
  });
});

describe('두 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS).toEqual({
      consentText: 16,
      consentFailText: 16,
      consentPending: 16,
    });
  });

  it('이웃 등록 폼의 값에 묶지 않았다 — 근거가 다른 값이다', () => {
    // 저쪽은 fs 12 / lh 18(비 1.50)이고 상자 폭도 다르다(282/280 vs 310/292).
    expect(SCHEDULED_CONSENT_LINE_HEIGHTS.consentText).toBe(18);
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText).toBe(16);
    expect(src(SCREEN)).not.toContain('SCHEDULED_CONSENT_LINE_HEIGHTS');
  });

  for (const slot of SLOTS) {
    const base = AI_PICKS_CONSENT_LINE_HEIGHTS[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / FONT_SIZE).toBeCloseTo(1.4545, 3);
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 110% 까지는 아직 줄상자가 남는다(없던 문제를 만들지 않는다)`, () => {
      // 16 / (11×1.10) = 1.322 — 아직 1.3 위다. 붙기 시작하는 곳은 112% 어름이다.
      expect(base / (FONT_SIZE * 1.1)).toBeGreaterThan(KO_MIN_RATIO);
      expect(base / (FONT_SIZE * 1.15)).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      // ★비가 1 을 넘는다고 «잘리지 않는다» 고 읽으면 틀린다★ 실측 자연 줄상자는
      // 24px 인데 맨 값은 16px 이다 — 비 1.003 이어도 8px 이 깎인다. 맨 아래
      // describe 가 그 수를 못 박는다(이 줄이 세는 것은 비뿐이다).
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
      // fs 11 / lh 16 의 145% 환산비는 1.003 이다 — 등록 폼(1.034)보다 급하다.
      expect(ratio).toBeCloseTo(1.003, 2);
    });

    it(`${slot} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      expect(scaledLineHeight(base, SCALE_145) / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
      expect(scaledLineHeight(base, 1.3) / (FONT_SIZE * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 배율 1 고객 화면은 0픽셀 변경이다(되던 것을 바꾸지 않았다)`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      // 작은 글씨(배율 1 아래)에서도 한 픽셀 안 줄인다.
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /** 실패 상자 안쪽 292px · fs 11 에서 한 줄에 들어가는 한글은 약 37자다. */
  const KO_PER_LINE_100 = 37;

  it('서버가 문구를 비워서 준 회의 사유는 두 줄이다', () => {
    const v = scheduledConsentView({ text: '   ' });
    expect(v.failNote).toBe(CONSENT_EMPTY_NOTE);
    // 47자 — 100% 2줄 · 145% 2~3줄. 「읽으실 문서가 없어 동의를 받을 수 없다」가
    // 안 읽히면 고객은 동의가 왜 안 걸리는지 모른 채 [다시 읽기] 를 못 찾는다.
    expect((v.failNote ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(v.failNote).toContain('동의를 받을 수 없습니다');
    expect(v.canAccept).toBe(false);
  });

  it('망이 끊긴 회의 사유는 145% 에서 세 줄이다', () => {
    const note = scheduledConsentFailNote(new Error('Network request failed'));
    const v = scheduledConsentView({ text: null, loadError: note });
    // 63자 — 100% 2줄 · 145% 3줄.
    expect((v.failNote ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(v.canRetry).toBe(true);
  });

  it('로딩 중 자리대체는 길어질 수 없다 — 그래도 깎였다(줄 수와 잘림은 다른 것이다)', () => {
    const v = scheduledConsentView({ text: null });
    // 문서 칸에는 문서만 선다 — 사유를 문서 칸에 넣지 않는다.
    expect(v.body).toBe('');
    expect(v.failNote).toBe(null);
    // ★그 회에는 등록이 아예 안 된다★ 그래서 이 한 줄이 문서 칸의 유일한 글이다.
    expect(v.canAccept).toBe(false);
    // 화면이 그 회에 그리는 글은 한 벌뿐이고 13자다(145% 126px < 310px → 1줄).
    // ★한 줄뿐인 것은 맞았고 «그래서 안 건드린다» 가 틀렸다★ 이제 배선을 탄다.
    expect(src(SCREEN)).toContain(
      '<Text style={[styles.consentPending, consentPendingLH]}>동의 문구 로딩 중...</Text>',
    );
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('aiPicksConsentLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(SCREEN);
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(SCREEN);
      // ★이름 경계를 봐야 한다★ `styles.consentFailBox`·`styles.consentFailText` 처럼
      //   뒤에 글자가 붙은 이름까지 한 자리로 세면 수가 어긋난다.
      //   StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(`styles\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(SCREEN);
      const at = code.indexOf(`\n  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      const block = code.slice(at, end);
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 둘이 같다 — 비가 갈리면 한 줄만 붙는다.
      expect(block).toContain('fontSize: FontSize.xs');
    });
  }

  it('`consentPending` 의 맨 값을 StyleSheet 에서 걷었다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('\n  consentPending: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    // ★여기 있던 `lineHeight: 16` 이 한 벌로 옮겨졌다★
    expect(block.includes('lineHeight')).toBe(false);
    expect(block).toContain('fontSize: FontSize.xs');
  });

  it('★이 화면 StyleSheet 에 맨 `lineHeight` 가 0건이다★', () => {
    // 이 수가 1 이 되는 날(누가 값을 다시 적는 날) 이 시험이 먼저 빨강이 된다.
    expect((src(SCREEN).match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('실자금 주문을 만드는 배선은 한 글자도 안 바뀌었다', () => {
    const code = src(SCREEN);
    // 동의 없이 등록이 나가지 않는다 · 서버로 보내는 값도 그대로다.
    expect(code).toContain('consent_accepted: true');
    expect(code).toContain('if (!consent) {');
    expect(code).toContain("Alert.alert('아직 동의하실 수 없습니다'");
  });
});


/**
 * ★★«한 줄뿐이면 0픽셀» 이 왜 틀렸는가 — 수로 적어 둔다★★
 *
 * 이 파일과 `app/ai-picks.tsx` 는 여태 「`consentPending` 은 한 벌뿐인 13자라 네 배율
 * 다 1줄이니 고칠 결함이 0개」라고 **글자로 적어 두었다.** 줄 수는 맞았다. 결론이
 * 틀렸다 — 조각 `ᵈʳᵛ-ᵖʷᶜʰᵈᵒⁿᵉˡʰ`(`f0fc316e6`)가 보인 그대로, lh 가 자연 줄상자보다
 * 좁으면 **보이는 그 한 줄이 위아래로 깎인다.**
 *
 * 아래 수는 Chromium 실측(`_measure_cnspend.cjs`)이다 — 지어낸 수가 아니다.
 */
describe('깎여 있던 깊이 — 자연 줄상자와 견줘야 걸린다(세 번째 잣대)', () => {
  const base = AI_PICKS_CONSENT_LINE_HEIGHTS.consentPending;

  it('고치기 전 맨 값 16 은 115% 부터 자연 줄상자보다 좁았다(−3 · −5 · −8px)', () => {
    expect(NATURAL_LINE_BOX_11[1] - base).toBe(0);
    expect(NATURAL_LINE_BOX_11[1.15] - base).toBe(3);
    expect(NATURAL_LINE_BOX_11[1.3] - base).toBe(5);
    expect(NATURAL_LINE_BOX_11[1.45] - base).toBe(8);
  });

  it('고친 뒤 깎임이 최대 1px 로 내려온다 — ★0 이라고 적지 않는다(§178)★', () => {
    const short = (sc: number) => NATURAL_LINE_BOX_11[sc] - scaledLineHeight(base, sc);
    expect(short(1)).toBe(0);
    expect(short(1.15)).toBe(1); // 16×1.15 = 18.4 → 18. 19 를 1px 못 채운다.
    expect(short(1.3)).toBe(0);
    expect(short(1.45)).toBe(1); // 16×1.45 = 23.2 → 23. 24 를 1px 못 채운다.
  });

  it('★1px 이 남는 까닭은 밑수다 — 1.4545 는 내림을 못 채운다★', () => {
    // 이웃 화면(fs 12 / lh 18 · 밑수 1.5000)은 같은 계산으로 0px 까지 간다.
    expect(base / 11).toBeCloseTo(1.4545, 3);
    expect(SCHEDULED_CONSENT_LINE_HEIGHTS.consentPending / 12).toBeCloseTo(1.5, 5);
    // ★그 반례를 여기 못 박아 둔다★ 이 결론을 1.4545 자리에 베끼면 틀린다.
    expect(scaledLineHeight(18, 1.15)).toBe(21); // 자연 20 이상 → 0px
    expect(scaledLineHeight(16, 1.15)).toBe(18); // 자연 19 → 1px 남는다
  });

  it('자연 줄상자는 상자 폭에 안 흔들린다 — 그래서 이 표를 폭마다 안 들고 간다', () => {
    // 실측 :: 폭 310 과 200 에서 16·19·21·24 가 같았다(`_measure_cnspend.cjs`).
    expect(Object.values(NATURAL_LINE_BOX_11)).toEqual([16, 19, 21, 24]);
  });
});
