import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_ORDER_WARN_LINE_HEIGHTS } from './paperOrderWarnLineHeight';
import { paperOffTickWarning } from './paperLimitTick';

/**
 * ★큰글씨 고객이 «누르기 전에» 읽어야 하는 경고 두 갈래가 붙는다★
 *
 * 둘 다 고객이 [매수]/[매도] 를 **아직 누르지 않은** 순간에만 서는 노란 상자다 ::
 * 지정가가 호가 단위에 안 맞는다는 경고와, 보유 0 인데 매도를 눌러 **새 숏 포지션이
 * 열린다**는 경고다. 붙은 줄은 없는 줄보다 나쁘다 : 못 읽은 고객은 그 주문을 그대로
 * 눌러 버리고, 되돌리려면 반대 매매를 해야 한다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 두 갈래가 **실제로 여러 줄이 되는가** — 안 그러면 고칠 결함이 0개다
 *      (`.ai-team/measure-wrap-lines.py` 실측을 수로 못 박는다). 둘 다 «한 문장이
 *      감겨서» 붙는 쪽이다(이웃 여백 문제가 아니다 — 그 갈림은 `paperSettled` 쪽).
 *   ⑵ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⑶ **그 두 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

/**
 * 두 자리 — 키 · 그 문장의 `fontSize`.
 * ★`shortWarnText` 한 이름을 **둘**이 쓴다★ 하나만 배선하면 나머지가 그대로 붙는다.
 */
const SCREEN = 'app/paper-account.tsx';
const STYLE = 'shortWarnText';
const STYLE_USES = 2;
const SITES = [
  { key: 'offTick', fontSize: 11 },
  { key: 'shortEntry', fontSize: 11 },
] as const;

/**
 * ★실측으로 못 박는다(추측 0건)★ `.ai-team/measure-wrap-lines.py 314 11 "<문장>"`
 * 로 실제 글꼴(Noto Sans KR)에서 잰 글자폭이다. 폭 314px 은 360 화면에서
 * ScrollView `Spacing.md`(8)×2 · 카드 `padding`(8)×2 · 상자 `padding: Spacing.sm`(6)×2 ·
 * `borderWidth`(1)×2 을 깎은 수다.
 */
const AVAIL_PX = 314;

/**
 * 숏 진입 경고 — 화면 소스에서 잘라 온 글귀다.
 * ★JSX 의 줄바꿈·들여쓰기는 화면에서 빈칸 하나로 접힌다★ 그래서 접은 모양으로 쟀다.
 */
const SHORT_ENTRY_SENTENCE =
  '보유 수량이 없어 새 숏(하락 베팅) 포지션이 열립니다. ' +
  '가격이 오르면 손실이며, 청산가는 진입가 위에 생깁니다.';
const SHORT_ENTRY_MEASURED = { at100: 484.0, at115: 587.0, at130: 632.0, at145: 734.0 } as const;
/**
 * 그 스크립트가 같이 찍는 **줄 수**다. 안드로이드 기본 줄바꿈은 한글을 글자 단위로도
 * 끊으므로 두 수가 나온다(`word` = 빈칸에서만 · `char` = 글자마다) — 실제 화면은 둘
 * 사이다. 이 문장은 두 수가 같았다.
 */
const SHORT_ENTRY_LINES = {
  at100: { word: 2, char: 2 },
  at115: { word: 2, char: 2 },
  at130: { word: 3, char: 3 },
  at145: { word: 3, char: 3 },
} as const;

/**
 * 호가 경고 — 글귀를 베끼지 않고 **함수를 실제로 불러** 받은 세 갈래다(§178).
 * 국내주식 최단(거절 회) · 국내주식 흔한 회 · 코인(원화) 최장이다.
 */
const OFF_TICK_CASES = [
  {
    market: 'kr_stock',
    price: '0.5',
    side: 'buy',
    chars: 62,
    at100: 467.0,
    at145: 701.0,
    lines100: 2,
    lines145: 3,
  },
  {
    market: 'kr_stock',
    price: '5001',
    side: 'buy',
    chars: 84,
    at100: 630.0,
    at145: 945.0,
    lines100: 3,
    lines145: 4,
  },
  {
    market: 'crypto',
    price: '98765432',
    side: 'sell',
    chars: 165,
    at100: 1181.0,
    at145: 1769.0,
    lines100: 5,
    lines145: 6,
  },
] as const;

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

describe('숏 진입 경고 — 한 문장이 감긴다', () => {
  it('100% 에서도 이미 두 줄이다 — 기본 배율 고객도 붙는 줄을 본다', () => {
    expect(SHORT_ENTRY_MEASURED.at100).toBeGreaterThan(AVAIL_PX);
  });

  it('어느 줄바꿈으로 세도 네 배율 다 여러 줄이다 — 한 줄뿐인 자리가 아니다', () => {
    for (const [at, n] of Object.entries(SHORT_ENTRY_LINES)) {
      expect(n.word, at).toBeGreaterThan(1);
      expect(n.char, at).toBeGreaterThan(1);
    }
  });

  it('배율을 올리면 130% 부터 세 줄이 된다 — 줄 사이가 늘어날 자리가 더 생긴다', () => {
    expect(SHORT_ENTRY_MEASURED.at145).toBeGreaterThan(SHORT_ENTRY_MEASURED.at100);
    expect(SHORT_ENTRY_LINES.at115.word).toBe(2);
    expect(SHORT_ENTRY_LINES.at130.word).toBe(3);
  });

  it('쟨 글귀가 화면 소스의 그 문장이다 — 시험만 따로 놀지 않는다', () => {
    const code = src(SCREEN);
    // JSX 는 줄바꿈·들여쓰기를 빈칸 하나로 접는다. 접어서 견준다.
    const flat = code.replace(/\s+/g, ' ');
    expect(flat).toContain(SHORT_ENTRY_SENTENCE);
  });
});

describe('호가 경고 — 글귀를 함수에서 받아 재고, 갈래마다 감긴다', () => {
  it('세 갈래가 실제로 그 글귀를 돌려준다 — 베껴 적은 수가 아니다', () => {
    for (const c of OFF_TICK_CASES) {
      const out = paperOffTickWarning(c.market, c.price, c.side);
      expect(out, `${c.market}/${c.price}`).not.toBeNull();
      expect(out!.length, `${c.market}/${c.price}`).toBe(c.chars);
    }
  });

  it('세 갈래 다 100% 에서 이미 여러 줄이다', () => {
    for (const c of OFF_TICK_CASES) {
      expect(c.at100, `${c.market}/${c.price}`).toBeGreaterThan(AVAIL_PX);
      expect(c.lines100, `${c.market}/${c.price}`).toBeGreaterThan(1);
    }
  });

  it('145% 에서는 갈래마다 한 줄씩 더 늘어난다', () => {
    for (const c of OFF_TICK_CASES) {
      expect(c.at145, `${c.market}/${c.price}`).toBeGreaterThan(c.at100);
      expect(c.lines145, `${c.market}/${c.price}`).toBe(c.lines100 + 1);
    }
  });

  it('말이 마켓마다 갈린다 — 한 갈래만 재고 끝내지 않았다(§178)', () => {
    const kr = paperOffTickWarning('kr_stock', '5001', 'buy')!;
    const crypto = paperOffTickWarning('crypto', '98765432', 'sell')!;
    expect(kr).toContain('모의체결은 매수라 내림해');
    expect(crypto).toContain('실계좌에서는 거래소가 반려할 수 있습니다');
  });
});

describe('두 자리 다 — 고치기 전 비가 실제로 좁았다', () => {
  it('기준값 둘이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_ORDER_WARN_LINE_HEIGHTS).toEqual({ offTick: 18, shortEntry: 18 });
  });

  it('배율 1(기본)에서는 둘 다 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(PAPER_ORDER_WARN_LINE_HEIGHTS[s.key] / s.fontSize, s.key).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    }
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const s of SITES) {
      const ratio = PAPER_ORDER_WARN_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_130);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 더 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 닿는 쪽이다', () => {
    for (const s of SITES) {
      const ratio = PAPER_ORDER_WARN_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 이 둘은 거기까지는 아니다(§178 · 본 대로만 적는다).
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
    }
  });

  it('115% 는 아직 넉넉했다 — 없던 배율까지 결함이라 적지 않는다(§178)', () => {
    for (const s of SITES) {
      expect(
        PAPER_ORDER_WARN_LINE_HEIGHTS[s.key] / (s.fontSize * 1.15),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of [SCALE_130, SCALE_145]) {
        const fixed = scaledLineHeight(PAPER_ORDER_WARN_LINE_HEIGHTS[s.key], scale);
        expect(fixed / (s.fontSize * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      }
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = PAPER_ORDER_WARN_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperOrderWarnLineHeight');
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(`PAPER_ORDER_WARN_LINE_HEIGHTS.${s.key},`);
    }
  });

  it('한 이름을 쓰는 자리가 둘이다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    const used = code.split(`styles.${STYLE}`).length - 1;
    expect(used, STYLE).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    const at = code.indexOf(`  ${STYLE}: {`);
    expect(at, STYLE).toBeGreaterThan(-1);
    const decl = code.slice(at, code.indexOf('\n', at));
    expect(decl, STYLE).not.toContain('lineHeight');
  });

  it('같은 화면의 다른 세 벌을 건드리지 않았다 — 미체결 셋·청산 둘·끝난 예약 둘은 그대로다', () => {
    const code = src(SCREEN);
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.tick,');
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.hold,');
    expect(code).toContain('PAPER_PENDING_LINE_HEIGHTS.note, fontScale)');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liq,');
    expect(code).toContain('PAPER_LIQUIDATION_LINE_HEIGHTS.liqSub,');
    expect(code).toContain('PAPER_SETTLED_LINE_HEIGHTS.expired, fontScale)');
    expect(code).toContain('PAPER_SETTLED_LINE_HEIGHTS.filled, fontScale)');
  });

  it('바로 위 이웃 `tickHint` 는 이 한 벌에 안 들어왔다 — 경고와 안내를 섞지 않는다', () => {
    // `tickHint` 는 **뒤 조각**이 키웠다. 다만 이 한 벌(누르기 전 **경고**)이 아니라
    // 여섯 번째 한 벌 `paperTickHintLineHeight`(**안내**)로 갔다 — 여기 머리주석이
    // 거짓이 되지 않게 그 경계를 시험이 지킨다.
    const code = src(SCREEN);
    expect(styleBlock(code, 'tickHint')).not.toContain('lineHeight');
    expect(code).not.toContain('PAPER_ORDER_WARN_LINE_HEIGHTS.tickHint');
    expect(code).toContain('PAPER_TICK_HINT_LINE_HEIGHTS.tickHint,');
  });
});
