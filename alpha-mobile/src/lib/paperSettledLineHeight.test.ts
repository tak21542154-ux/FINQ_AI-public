import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_SETTLED_LINE_HEIGHTS } from './paperSettledLineHeight';

/**
 * ★큰글씨 고객의 「예약주문이 어떻게 끝났나」 두 상자가 붙는다★
 *
 * 둘 다 고객이 손을 대지 않았는데 **예수금·잔고가 바뀐 회**에만 서는
 * `accessibilityRole="alert"` 상자다 — 유효기간이 지나 자동취소된 예약주문 안내와,
 * 방금 체결된 예약주문 줄이다. 붙은 줄은 없는 줄보다 나쁘다 : 고객은 숫자가 달라진
 * 것을 보고도 「무엇이 취소돼 돈이 돌아왔는지 · 무엇이 얼마에 체결됐는지」를 못 읽는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 두 자리가 **실제로 여러 줄이 되는가** — 안 그러면 고칠 결함이 0개다
 *      (`.ai-team/measure-wrap-lines.py` 실측을 수로 못 박는다).
 *      ★두 자리의 까닭이 서로 다르다★ `expired` 는 한 문장이 감겨서, `filled` 는
 *      체결 건마다 줄이 하나씩 서서 **이웃끼리** 붙는다 — 아래에서 따로 못 박는다.
 *   ⑵ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⑶ **그 두 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 두 자리 — 키 · 그 문장의 `fontSize` · StyleSheet 이름 · 부르는 자리 수. */
const SCREEN = 'app/paper-account.tsx';
const SITES = [
  { key: 'expired', fontSize: 11, style: 'expiredText', uses: 1 },
  { key: 'filled', fontSize: 11, style: 'filledRow', uses: 1 },
] as const;

/**
 * ★실측으로 못 박는다(추측 0건)★ `.ai-team/measure-wrap-lines.py 326 11 "<문장>"`
 * 로 실제 글꼴(Noto Sans KR)에서 잰 글자폭이다. 폭 326px 은 360 화면에서
 * ScrollView `Spacing.md`(8)×2 · 카드 `padding`(8)×2 · `borderWidth`(1)×2 을
 * 깎은 수다(`expiredCard`·`filledCard` 가 같은 값이다).
 */
const AVAIL_PX = 326;

/** 자동취소 안내 한 문장 — 화면 소스에서 잘라 온 글귀다(JSX 줄바꿈은 빈칸 하나가 된다). */
const EXPIRED_SENTENCE =
  '예약주문 1건이 유효기간이 지나 자동 취소되었습니다 — 잡아둔 예수금은 돌려드렸습니다.';
const EXPIRED_MEASURED = { at100: 397.0, at115: 480.0, at130: 517.0, at145: 601.0 } as const;
/**
 * 그 스크립트가 같이 찍는 **줄 수**다. 안드로이드 기본 줄바꿈은 한글을 글자 단위로도
 * 끊으므로 두 수가 나온다(`word` = 빈칸에서만 · `char` = 글자마다) — 실제 화면은 둘
 * 사이다. 어느 쪽으로 세도 **100% 부터 이미 두 줄**이다(§178 · 경계에 걸린 수는
 * 그대로 적는다).
 */
const EXPIRED_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 2, char: 2 },
  at145: { word: 3, char: 2 },
} as const;

/**
 * 체결 한 줄 — 다섯 자산군의 가장 긴 모양까지 쟀다(`fillQtyText`·`paperMoney` 규칙).
 * ★네 배율 다 한 줄이다★ 그래서 이 줄이 붙는 까닭은 «감김» 이 아니라 «이웃» 이다.
 */
const FILLED_WIDEST_AT_145_PX = 305.0;

/** `filledCard` 가 체결 줄 사이에 두는 유일한 여백. 소스에서 잘라 온 수다. */
const FILLED_GAP_PX = 3;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** `name: { … }` 블록을 중괄호를 세어 잘라 온다 — 한 줄 선언도 여러 줄 선언도 같이 된다. */
function styleBlock(code: string, name: string): string {
  const at = code.indexOf(`${name}: {`);
  if (at < 0) throw new Error(`${SCREEN} 의 ${name} 스타일 블록을 못 찾았다`);
  let i = code.indexOf('{', at);
  let depth = 0;
  for (; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(at, i + 1);
    }
  }
  throw new Error(`${SCREEN} 의 ${name} 블록이 닫히는 곳을 못 찾았다`);
}

describe('자동취소 안내 — 한 문장이 감긴다', () => {
  it('100% 에서도 이미 두 줄이다 — 기본 배율 고객도 붙는 줄을 본다', () => {
    expect(EXPIRED_MEASURED.at100).toBeGreaterThan(AVAIL_PX);
  });

  it('어느 줄바꿈으로 세도 네 배율 다 여러 줄이다 — 한 줄뿐인 자리가 아니다', () => {
    for (const [at, n] of Object.entries(EXPIRED_LINES)) {
      expect(n.word, at).toBeGreaterThan(1);
      expect(n.char, at).toBeGreaterThan(1);
    }
  });

  it('배율을 올리면 글자폭이 늘고 빈칸 줄바꿈은 145% 에 세 줄이 된다', () => {
    expect(EXPIRED_MEASURED.at145).toBeGreaterThan(EXPIRED_MEASURED.at100);
    expect(EXPIRED_LINES.at145.word).toBe(3);
    expect(EXPIRED_LINES.at130.word).toBe(2);
  });

  it('쟨 글귀가 화면 소스의 그 문장이다 — 시험만 따로 놀지 않는다', () => {
    const code = src(SCREEN);
    // JSX 는 줄바꿈·들여쓰기를 빈칸 하나로 접는다. 접어서 견준다.
    const flat = code.replace(/\s+/g, ' ');
    expect(flat).toContain('유효기간이 지나 자동 취소되었습니다 — 잡아둔 예수금은 돌려드렸습니다.');
    expect(EXPIRED_SENTENCE).toContain('잡아둔 예수금은 돌려드렸습니다.');
  });
});

describe('체결 줄 — 감기지는 않지만 이웃끼리 붙는다', () => {
  it('네 배율 다 한 줄이다 — «감겨서» 라고 적지 않는다(§178)', () => {
    expect(FILLED_WIDEST_AT_145_PX).toBeLessThan(AVAIL_PX);
  });

  it('체결 건마다 줄이 하나씩 선다 — 혼자 서는 줄이 아니다', () => {
    const code = src(SCREEN);
    expect(code).toContain('portfolio.newly_filled.map(');
  });

  it('그 사이 여백은 gap 3 뿐인데 145% 가 요구하는 여유보다 좁다', () => {
    const code = src(SCREEN);
    expect(styleBlock(code, 'filledCard')).toContain(`gap: ${FILLED_GAP_PX}`);
    const need = 11 * SCALE_145 * KO_MIN_RATIO - PAPER_SETTLED_LINE_HEIGHTS.filled;
    expect(need).toBeGreaterThan(FILLED_GAP_PX);
  });
});

describe('두 자리 다 — 고치기 전 비가 실제로 좁았다', () => {
  it('기준값 둘이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_SETTLED_LINE_HEIGHTS).toEqual({ expired: 16, filled: 16 });
  });

  it('배율 1(기본)에서는 둘 다 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(PAPER_SETTLED_LINE_HEIGHTS[s.key] / s.fontSize, s.key).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    }
  });

  it('145% 에서는 둘 다 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 닿는 쪽이다', () => {
    for (const s of SITES) {
      const ratio = PAPER_SETTLED_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 이 둘은 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
    }
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(PAPER_SETTLED_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = PAPER_SETTLED_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperSettledLineHeight');
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(`PAPER_SETTLED_LINE_HEIGHTS.${s.key}, fontScale)`);
    }
  });

  it('한 이름에 배선이 여럿이면 다 이어야 한다 — 부르는 자리 수를 못 박는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const used = code.split(`styles.${s.style}`).length - 1;
      expect(used, s.style).toBe(s.uses);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(styleBlock(code, s.style), s.style).not.toContain('lineHeight');
    }
  });

  it('같은 화면의 다른 두 벌을 건드리지 않았다 — 미체결 셋·청산 둘은 그대로다', () => {
    const code = src(SCREEN);
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.tick,');
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.hold,');
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.note, fontScale)');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liq,');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liqSub,');
  });
});
