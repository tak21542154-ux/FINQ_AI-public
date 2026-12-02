import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_CONSENT_LINE_HEIGHTS } from './scheduledConsentLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from './aiPicksConsentLineHeight';
import {
  scheduledConsentView,
  scheduledConsentFailNote,
  CONSENT_EMPTY_NOTE,
} from './scheduledConsentGate';

/**
 * ★큰글씨 고객이 「법적 사전 동의」 두 자리를 줄끼리 붙어 읽다 만다★
 *
 * 이 둘은 **자기 돈으로 실제 주문이 나가는 것에 동의하기 직전** 읽는 말이다. 체크하면
 * 폰은 `consent_accepted: true` 와 서명을 보내고 백엔드는 그 문구를 감사 추적에 영속한다
 * — 즉 고객이 붙어서 읽다 만 문장이 「이 사람이 읽고 동의했다」는 기록으로 남는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 세 자리의 글자 크기 — 셋 다 12 다(이 화면 ⚠️ 상자들의 11 과 다르다). */
const FONT_SIZE = 12;

/**
 * ★fs 12 의 자연 줄상자 — Chromium 실측(`_measure_cnspend.cjs` · 2026-09-30)★
 * 폭 282·440 두 폭에서 같은 수가 나왔다(폭과 무관하다). 이 표가 있어야
 * «한 줄뿐이면 0픽셀» 이 **왜 틀렸는지**를 수로 말할 수 있다.
 */
const NATURAL_LINE_BOX_12: Record<number, number> = { 1: 17, 1.15: 20, 1.3: 22, 1.45: 25 };

const FORM = 'app/scheduled-new.tsx';

const SLOTS = ['consentText', 'consentFailText', 'consentPending'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  consentText: 'consentTextLH',
  consentFailText: 'consentFailTextLH',
  consentPending: 'consentPendingLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('동의 두 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_CONSENT_LINE_HEIGHTS).toEqual({
      consentText: 18,
      consentFailText: 18,
      consentPending: 18,
    });
  });

  for (const slot of SLOTS) {
    const base = SCHEDULED_CONSENT_LINE_HEIGHTS[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / FONT_SIZE).toBeCloseTo(1.5, 5);
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 115% 까지는 아직 줄상자가 남는다(없던 문제를 만들지 않는다)`, () => {
      // 18 / (12×1.15) = 1.304 — 1.3 을 아슬하게 넘긴다. 붙기 시작하는 곳은 116% 어름이다.
      expect(base / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
      expect(base / (FONT_SIZE * 1.2)).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      // 1 을 넘으므로 글자가 줄상자 밖으로 나가 잘리는 것은 아니다.
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
      // fs 12 / lh 18 의 145% 환산비는 1.034 다.
      expect(ratio).toBeCloseTo(1.034, 2);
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
  /**
   * 360dp 안드로이드에서 문서 칸 안쪽은 **282px**(360 − container paddingHorizontal 14×2 −
   * `consentBox` 테두리 1×2 − `consentBox` padding 14×2 − `consentTextBox` padding 10×2),
   * 실패 상자 안쪽은 **280px**(같은 계산에 테두리 1×2 더 뺀 것).
   * 100%(fs 12)에서 282px 한 줄에 들어가는 한글은 **약 31자**다 — 글꼴 실측은
   * `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_100 = 31;

  /** 화면이 실제로 받는 꼴 그대로 만든다 — 서버 문서를 받은 회. */
  const DOC =
    '본인은 본 매매가 본인이 사전에 명시적으로 설정한 조건에 따라 자동 실행됨을 인지하며, '
    + '이에 동의합니다. 시스템트레이딩의 특성상 슬리피지/지연체결/만료/시세 변동에 따른 모든 '
    + '손익은 본인이 책임집니다. 본 서비스는 투자 자문이 아니며, 투자 판단은 본인이 합니다. '
    + '(한국 자본시장법 시스템트레이딩 도구 — 무인가 일임매매 ✗)';

  it('동의 문서 본문은 배율 1 에서 이미 여섯 줄이다 — 145% 아홉 줄', () => {
    const v = scheduledConsentView({ text: DOC });
    expect(v.body).toBe(DOC);
    expect(v.canAccept).toBe(true);
    // 182자 — 100% 6줄 · 115% 7줄 · 130% 8줄 · 145% 9줄(char 기준).
    expect(v.body.length).toBeGreaterThan(KO_PER_LINE_100 * 5);
    // 책임이 누구에게 있는지를 말하는 대목이 그 안에 있다.
    expect(v.body).toContain('모든 손익은 본인이 책임집니다');
    expect(v.body).toContain('투자 자문이 아니며');
  });

  it('서버가 문구를 비워서 준 회의 사유는 130% 부터 세 줄이다', () => {
    const v = scheduledConsentView({ text: '   ' });
    expect(v.failNote).toBe(CONSENT_EMPTY_NOTE);
    // 47자 — 100·115% 2줄 · 130~145% 3줄. 「읽으실 문서가 없어 동의를 받을 수 없다」가
    // 안 읽히면 고객은 동의가 왜 안 걸리는지 모른다.
    expect((v.failNote ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(v.failNote).toContain('동의를 받을 수 없습니다');
    expect(v.canAccept).toBe(false);
  });

  it('망이 끊긴 회의 사유도 네 배율 다 두 줄이다', () => {
    const note = scheduledConsentFailNote(
      new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'),
    );
    const v = scheduledConsentView({ text: null, loadError: note });
    // 32자 — 네 배율 다 2줄.
    expect((v.failNote ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(v.canRetry).toBe(true);
  });

  it('로딩 중 자리대체는 길어질 수 없다 — 그래도 깎였다(줄 수와 잘림은 다른 것이다)', () => {
    const v = scheduledConsentView({ text: null });
    // 문서 칸에는 문서만 선다 — 사유를 문서 칸에 넣지 않는다.
    expect(v.body).toBe('');
    expect(v.failNote).toBe(null);
    // ★그 회에는 예약매매가 아예 안 걸린다★ 그래서 이 한 줄이 문서 칸의 유일한 글이다.
    expect(v.canAccept).toBe(false);
    // 화면이 그 회에 그리는 글은 한 벌뿐이고 13자다(145% 133px < 282px → 1줄).
    // ★한 줄뿐인 것은 맞았고 «그래서 안 건드린다» 가 틀렸다★ 이제 배선을 탄다.
    const code = src(FORM);
    expect(code).toContain(
      '<Text style={[styles.consentPending, consentPendingLH]}>동의 문구 로딩 중...</Text>',
    );
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('등록 폼이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(FORM);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledConsentLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      const code = src(FORM);
      expect(code).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_CONSENT_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(FORM);
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(FORM);
      // StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      // ★이름 경계를 봐야 한다★ `styles.consentTextBox` 는 `styles.consentText` 를
      //   글자로 품는다 — 그냥 세면 상자(줄 높이가 없는 `View`)까지 한 자리로 센다.
      const uses = (code.match(new RegExp(`styles\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(FORM);
      const at = code.indexOf(`\n  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      const block = code.slice(at, end);
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 둘이 같다 — 비가 갈리면 한 줄만 붙는다.
      expect(block).toContain('fontSize: 12');
    });
  }

  it('`consentPending` 의 맨 값을 StyleSheet 에서 걷었다 — 두 곳에 적으면 갈린다', () => {
    const code = src(FORM);
    const at = code.indexOf('\n  consentPending: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    // ★여기 있던 `lineHeight: 18` 이 한 벌로 옮겨졌다★
    expect(block.includes('lineHeight')).toBe(false);
    expect(block).toContain('fontSize: 12');
  });

  it('`app/ai-picks.tsx` 의 같은 이름을 이 값에 묶지 않았다 — 근거가 다르다', () => {
    const code = src('app/ai-picks.tsx');
    // ★그 화면도 이제 고쳐졌다 — 다만 제 몫의 값으로다★ fs 11 / lh 16(비 1.4545)이고
    //   상자 폭도 다르다(310/292 vs 여기 282/280). 여기서 못 박는 것은 «두 화면이 서로
    //   안 끌려간다» 는 것뿐이다 — 값은 `aiPicksConsentLineHeight.test.ts` 가 본다.
    expect(code).toContain('AI_PICKS_CONSENT_LINE_HEIGHTS');
    expect(code).not.toContain('SCHEDULED_CONSENT_LINE_HEIGHTS');
    // 이 파일의 18 이 저쪽 **동의 두 자리로** 새지 않았다(다른 자리의 18 은 이 조각과
    // 무관하므로 세지 않는다 — 없던 문제를 만들지 않는다).
    // 저쪽 `consentPending` 은 제 몫의 16 이다 — 이 파일의 18 이 새지 않았다.
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentPending).toBe(16);
    expect(SCHEDULED_CONSENT_LINE_HEIGHTS.consentPending).toBe(18);
  });

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(FORM);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, fontScale)',
    );
  });
});


/**
 * ★★«한 줄뿐이면 0픽셀» 이 왜 틀렸는가 — 수로 적어 둔다★★
 *
 * `app/scheduled-new.tsx` 는 여태 「`consentPending` 은 한 벌뿐이라 네 배율 다 1줄 —
 * 안 건드렸다」고 **소스에 글자로 적어 두었다.** 줄 수는 맞았다. 결론이 틀렸다 —
 * 조각 `ᵈʳᵛ-ᵖʷᶜʰᵈᵒⁿᵉˡʰ`(`f0fc316e6`)가 보인 그대로, lh 가 자연 줄상자보다 좁으면
 * **보이는 그 한 줄이 위아래로 깎인다.**
 *
 * 아래 수는 Chromium 실측(`_measure_cnspend.cjs`)이다 — 지어낸 수가 아니다.
 */
describe('깎여 있던 깊이 — 자연 줄상자와 견줘야 걸린다(세 번째 잣대)', () => {
  const base = SCHEDULED_CONSENT_LINE_HEIGHTS.consentPending;

  it('고치기 전 맨 값 18 은 115% 부터 자연 줄상자보다 좁았다(−2 · −4 · −7px)', () => {
    // 100% 는 오히려 1px 넉넉했다 — 그래서 배율 1 고객은 결함이 0개였다.
    expect(NATURAL_LINE_BOX_12[1] - base).toBe(-1);
    expect(NATURAL_LINE_BOX_12[1.15] - base).toBe(2);
    expect(NATURAL_LINE_BOX_12[1.3] - base).toBe(4);
    expect(NATURAL_LINE_BOX_12[1.45] - base).toBe(7);
  });

  it('★고친 뒤 네 배율 다 깎임 0px 이다★ — 밑수 1.5000 이 내림을 채운다', () => {
    const short = (sc: number) => NATURAL_LINE_BOX_12[sc] - scaledLineHeight(base, sc);
    expect(short(1)).toBeLessThanOrEqual(0);
    expect(short(1.15)).toBeLessThanOrEqual(0);
    expect(short(1.3)).toBeLessThanOrEqual(0);
    expect(short(1.45)).toBeLessThanOrEqual(0);
    expect(base / FONT_SIZE).toBeCloseTo(1.5, 5);
  });

  it('★이 결론을 밑수 1.4545 자리에 베끼면 틀린다★ — 반례를 같이 못 박는다', () => {
    // 이웃 화면(`app/ai-picks.tsx`)은 fs 11 / lh 16(밑수 1.4545)이라 −1px 이 남는다.
    expect(AI_PICKS_CONSENT_LINE_HEIGHTS.consentPending / 11).toBeCloseTo(1.4545, 3);
    expect(scaledLineHeight(16, 1.45)).toBe(23); // 자연 24 → 1px 남는다
    expect(scaledLineHeight(18, 1.45)).toBe(26); // 자연 25 → 0px
  });

  it('자연 줄상자는 상자 폭에 안 흔들린다 — 그래서 이 표를 폭마다 안 들고 간다', () => {
    // 실측 :: 폭 282 와 440 에서 17·20·22·25 가 같았다(`_measure_cnspend.cjs`).
    expect(Object.values(NATURAL_LINE_BOX_12)).toEqual([17, 20, 22, 25]);
  });
});
