import { describe, it, expect } from 'vitest';
import { scaledLineHeight } from './scaledLineHeight';
import { readSourceForWiring } from './readSourceForWiring';
import {
  MARKETPLACE_DETAIL_LINE_HEIGHTS,
  MARKETPLACE_LIST_LINE_HEIGHTS,
  MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX,
} from './marketplaceDetailLineHeight';
import { MARKETPLACE_STRATEGY_CLONE_SUB } from './marketplacePrefill';
import { DEFAULT_MARKET_NOTICE, splitBoldParts, strategyRows, templateSimApproxNotes } from './marketplace';
import { backtestHoldout } from './backtestHoldout';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { backtestShortfallSourceNote } from './backtestExchange';
import { marketplaceLiveOrderBlockedNotice } from './liveOrderBlockedNotice';
import { backtestPreviewBlockNote } from './backtestPreviewScope';
import {
  MARKETPLACE_ROUTE,
  marketplaceFailNote,
  marketplaceListView,
} from './marketplaceListState';

/**
 * ★큰글씨 고객의 마켓플레이스 상세 안내 줄 셋이 잘린다★
 *
 * 이 셋은 고객이 전략을 **돈 내고 복제하기 직전**에 읽는 문장이다 — 별점 안내 ·
 * 「미래 수익을 보장하지 않습니다」 · 「자동 등록 없음」. 뒤의 둘이 잘리면 고객은
 * **복제가 곧 등록·주문인 줄** 안다. 잘린 고지는 없는 고지보다 나쁘다(§178).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 세 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는 회가 있는가** — 한 줄뿐이면 고칠 것이 0개다
 *      (글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가
 *      한 줄에 안 들어갈 길이임을 글자수로 못 박는다)
 *   ⑶ **그 세 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 세 자리는 한 화면 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/marketplace-detail.tsx';
const LIST_SCREEN = 'app/marketplace.tsx';
const SITES = [
  { key: 'ratingHint', fontSize: 10, style: 'ratingHint' },
  { key: 'btHint', fontSize: 10, style: 'btHint' },
  { key: 'cloneSub', fontSize: 10, style: 'cloneSub' },
] as const;

/**
 * 2026-09-28 에 같이 담은 다섯 — 이쪽은 lh 15(비 1.50)라 **잘리지는 않지만** 145% 에서
 * 환산비가 1.034 로 떨어져 한글 줄상자(1.3)에 못 미친다. 즉 «잘림»이 아니라 «붙음»이고,
 * 고치기 전/후 판정이 위 셋과 다르므로 목록을 따로 들고 간다.
 */
const SNUG_SITES = [
  { key: 'clonedHint', fontSize: 10, style: 'clonedHint' },
  { key: 'noticeText', fontSize: 10, style: 'noticeText' },
  { key: 'noTradeNote', fontSize: 10, style: 'noTradeNote' },
  { key: 'holdoutScope', fontSize: 10, style: 'holdoutScope' },
  { key: 'previewNotice', fontSize: 10, style: 'notice' },
] as const;

describe('마켓 상세 안내 줄 셋의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 셋이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS).toEqual({
      ratingHint: 14,
      btHint: 14,
      cloneSub: 14,
      clonedHint: 15,
      noticeText: 15,
      noTradeNote: 15,
      holdoutScope: 15,
      previewNotice: 15,
      approxTitle: 16,
      approxText: 16,
      holdoutNote: 16,
      centerSourceNote: 16,
      centerText: 17,
      btBlockText: 16,
      noOrderText: 17,
      kvNote: 16,
      desc: 19,
    });
  });

  it('배율 1(기본)에서는 셋 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 셋 다 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    for (const s of SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145),
        s.key,
      ).toBeLessThan(1);
    }
  });

  it('배율만큼 키우면 셋 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 되는 회가 있다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기의 안쪽 폭은 카드 안이 312px, 카드 밖이 336px 이다(스크롤 패딩 12 ·
   * 카드 패딩 12). 한글은 fs 만큼 폭을 먹으므로 145%(fs 14.5)에서 한 줄에 들어가는
   * 한글은 각각 21자 · 23자다 — 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_IN_CARD_145 = 21;

  it('복제 안내는 145% 한 줄에 절대 못 들어간다 — 이 글귀가 짧아지면 이 시험이 알려준다', () => {
    expect(MARKETPLACE_STRATEGY_CLONE_SUB.length).toBeGreaterThan(KO_PER_LINE_IN_CARD_145);
    expect(MARKETPLACE_STRATEGY_CLONE_SUB).toContain('자동 등록 없음');
  });

  it('성과 미리보기 고지도 한 줄에 못 들어간다 — 화면이 그 글귀를 그대로 그린다', () => {
    const code = readSourceForWiring(SCREEN);
    const hint = '과거 실데이터 캔들로만 계산한 참고 통계이며 미래 수익을 보장하지 않습니다.';
    expect(code).toContain(hint);
    expect(hint.length).toBeGreaterThan(KO_PER_LINE_IN_CARD_145);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = readSourceForWiring(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('marketplaceDetailLineHeight');
  });

  it('세 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 잘린다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of SITES) {
      // 정규식을 쓰지 않는다 — 그 이름의 StyleSheet 선언부터 블록이 닫히는 곳까지
      // 글자로 잘라 본다(JSX 의 `styles.<이름>` 쪽은 콜론이 없어 안 걸린다).
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });
});


/**
 * ★같은 화면의 「왜 이 값이 이런가」 다섯 — 잘리지는 않지만 줄끼리 붙는다★
 *
 * 다섯 다 고객이 **돈을 내기 전에** 읽는 문장이다 :: ⚠️ 자동 등록 없음 ·
 * 투자자문·수익보장이 아니라는 상시 고지 · 「한 번도 안 샀다」의 사유와 「기준까지 얼마
 * 모자랐나」 · 앞/뒤 구간 비교가 무엇을 잰 값인가 · 미리보기 시트의 고지.
 * 비가 1.50 이라 145% 에서도 글자가 상자를 넘지는 **않지만**(환산비 1.034) 한글 줄상자
 * 1.3 배에 0.27 밖에 안 남아 줄과 줄이 붙는다 — 다섯 다 **모든 배율에서 여러 줄**이라
 * 붙는 회가 실제로 온다(폭·줄수 실측은 `marketplaceDetailLineHeight.ts` 머리주석).
 */
describe('마켓 상세 다섯 자리 — 145% 에서 한글 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 다섯 다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SNUG_SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 다섯 다 줄상자 1.3 에 못 미쳤다 — 줄끼리 붙는 쪽이다', () => {
    for (const s of SNUG_SITES) {
      const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      // 잘리지는 않는다(1 위)지만 줄상자에는 못 미친다 — 그 사이임을 못 박는다.
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 다섯 다 줄상자를 되찾는다', () => {
    for (const s of SNUG_SITES) {
      const fixed = scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다', () => {
    for (const s of SNUG_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('다섯 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄만 그대로 붙는다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of SNUG_SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of SNUG_SITES) {
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });

  it('`noTradeNote` 는 세 자리가 같은 값을 쓴다 — 한 자리만 고치면 같은 상자가 갈린다', () => {
    const code = readSourceForWiring(SCREEN);
    const wired = code.split(
      'lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noTradeNote, fontScale)',
    ).length - 1;
    expect(wired).toBe(3);
    // 배선을 안 한 `mStyles.noTradeNote` 가 남아 있으면 그 줄만 그대로 붙는다.
    expect(code).not.toContain('style={mStyles.noTradeNote}');
  });
});

/**
 * ★같은 고지가 목록 화면에도 한 벌 있다 — 한쪽만 고치면 갈린다★
 *
 * `app/marketplace.tsx` 상단 배너는 상세와 **같은 `DEFAULT_MARKET_NOTICE`** 를 같은
 * fs 10 / lh 15 로 그린다. 값·배선이 두 화면에서 어긋나면 같은 문장이 한쪽에서만 붙는다.
 */
describe('전략마켓 목록의 상시 고지 배너도 같이 고쳤다', () => {
  it('목록 값이 상세의 같은 이름과 어긋나지 않는다', () => {
    expect(MARKETPLACE_LIST_LINE_HEIGHTS).toEqual({
      noticeText: 15,
      errorDesc: 18,
      staleNote: 15,
      // 2026-09-30 — 앞 회차들이 빼 두었던 카드 설명을 재서 닫으며 늘었다.
      cardDesc: 16,
    });
    expect(MARKETPLACE_LIST_LINE_HEIGHTS.noticeText).toBe(
      MARKETPLACE_DETAIL_LINE_HEIGHTS.noticeText,
    );
  });

  it('두 화면이 같은 문장을 그린다 — 그래서 한 벌로 고쳐야 한다', () => {
    expect(DEFAULT_MARKET_NOTICE).toContain('투자자문·매수추천·수익보장이 아니며');
    expect(readSourceForWiring(SCREEN)).toContain('DEFAULT_MARKET_NOTICE');
    expect(readSourceForWiring(LIST_SCREEN)).toContain('DEFAULT_MARKET_NOTICE');
  });

  it('목록 화면이 배율을 읽고 배너에 배선했다', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.noticeText, fontScale)',
    );
  });

  it('목록 StyleSheet 에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    const at = code.indexOf('noticeText: {');
    if (at < 0) throw new Error(`${LIST_SCREEN} 의 noticeText 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });
});


/**
 * ★성과 미리보기 맨 위 ⚠️ 상자 — 「이 수치는 이 템플릿의 성과가 아니다」★
 *
 * 고객은 이 상자 **바로 아래**에서 승률·수익률을 읽는다. 상자에 적히는 `•` 목록은
 * «진입 조건을 시장가로 바꿔 돌렸다» · «음수 목표선의 부호를 떼고 돌렸다» ·
 * «자동보유선을 목표선 전량청산으로 돌렸다» 처럼 **그 숫자를 믿으면 안 되는 까닭**이다.
 * 붙어서 한 덩어리로 보이면 고객은 그 수치를 이 템플릿의 성과로 읽는다 — 이 화면은
 * 고객이 전략을 **돈 내고 복제하기 직전**에 보는 곳이다(§178).
 *
 * 비는 1.60 이라 145% 에서도 글자가 줄상자를 넘지는 **않지만**(환산비 1.103) 한글
 * 줄상자 1.3 배에 못 미쳐 줄과 줄이 붙는다. 줄 수 실측은
 * `marketplaceDetailLineHeight.ts` 머리주석에 적었다.
 */
const APPROX_SITES = [
  { key: 'approxTitle', fontSize: 10, style: 'approxTitle' },
  { key: 'approxText', fontSize: 10, style: 'approxText' },
] as const;

describe('미리보기 ⚠️ 상자 두 자리 — 145% 에서 한글 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 둘 다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of APPROX_SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 줄상자 1.3 에 못 미쳤다 — 잘리지는 않고 붙는 쪽이다', () => {
    for (const s of APPROX_SITES) {
      const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾는다', () => {
    for (const s of APPROX_SITES) {
      const fixed = scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다', () => {
    for (const s of APPROX_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄만 그대로 붙는다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of APPROX_SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
    // 배선을 안 한 자리가 남아 있으면 그 줄만 그대로 붙는다.
    expect(code).not.toContain('style={mStyles.approxTitle}');
    expect(code).not.toContain('style={mStyles.approxText}');
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of APPROX_SITES) {
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });
});

describe('그 `•` 목록이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 상자 안쪽은 360dp 에서 319px 이고, 145%(fs 14.5)에서 한 줄에 드는 한글은 21자다
   * (글꼴 실측은 `.ai-team/measure-wrap-lines.py`). 글귀를 베끼지 않고 **함수를 실제로
   * 불러** 받는다 — 글귀가 짧아지면 이 시험이 알려준다(§178).
   */
  const KO_PER_LINE_145 = 21;

  /** 화면이 그리는 그대로 — `**` 를 떼고 앞에 `• ` 를 붙인 한 줄. */
  function rendered(note: string): string {
    return '• ' + splitBoldParts(note).map((part) => part.text).join('');
  }

  it('조건식 템플릿의 고지는 145% 한 줄에 절대 못 들어간다', () => {
    const notes = templateSimApproxNotes(null, 'condition');
    expect(notes).toHaveLength(1);
    const line = rendered(notes[0]);
    expect(line).toContain('조건식 자체의 성과가 아닙니다');
    expect(line.length).toBeGreaterThan(KO_PER_LINE_145 * 3);
  });

  it('전략 템플릿은 그 까닭이 여러 줄로 쌓인다 — 줄끼리 붙으면 한 덩어리가 된다', () => {
    const notes = templateSimApproxNotes({
      entry_condition_type: 'golden_cross',
      take_profit_pct: -3,
      auto_hold_enabled: true,
      trailing_arm_pct: 2,
      trailing_distance_pct: 1,
      half_sell_pct: 3,
      recursive: false,
    } as never);
    expect(notes.length).toBeGreaterThanOrEqual(4);
    for (const n of notes) {
      expect(rendered(n).length, n).toBeGreaterThan(KO_PER_LINE_145);
    }
  });

  it('가장 짧은 글귀조차 145% 에서는 한 줄을 넘는다', () => {
    const notes = templateSimApproxNotes({} as never);
    expect(notes).toEqual([
      '목표선(익절)이 템플릿에 없어 기본값 +2% 로 채워 돌렸습니다.',
      '손절선이 템플릿에 없어 기본값 -1.5% 로 채워 돌렸습니다.',
    ]);
    for (const n of notes) {
      expect(rendered(n).length, n).toBeGreaterThan(KO_PER_LINE_145 + 10);
    }
  });

  it('상자 제목은 좁은 기기(320dp)에서 두 줄이 된다 — 글자수로 못 박는다', () => {
    const title = '⚠️ 아래 수치는 이 템플릿 그대로의 성과가 아닙니다';
    expect(readSourceForWiring(SCREEN)).toContain(title);
    // 320dp 상자 안쪽은 279px — 145%(fs 14.5)에서 한 줄에 드는 한글은 18자다.
    expect(title.length).toBeGreaterThan(18);
  });
});


/**
 * ★앞/뒤 구간 상자 «안»의 판정 두 줄 — 잘 나온 승률을 의심할 유일한 근거다★
 *
 * 같은 상자의 `holdoutScope`(무엇을 잰 값인가)는 이미 위 목록에 있는데, 정작 **판정을
 * 말하는 문장**(`holdout.note`·`holdout.returnNote`)이 빠져 있었다. 이 둘이 붙어서 한
 * 덩어리로 보이면 고객은 「표본이 작다」·「뒤 구간에서는 손실이었다」를 못 읽은 채
 * 과거에만 맞는 규칙을 그대로 복제한다(§178).
 *
 * 비는 1.60 이라 145% 에서도 글자가 줄상자를 넘지는 **않지만**(환산비 1.103) 한글 줄상자
 * 1.3 배에 못 미쳐 줄과 줄이 붙는다. 폭·줄 수 실측은 `marketplaceDetailLineHeight.ts`
 * 머리주석에 적었다(상자 안쪽 315px).
 */
describe('앞/뒤 구간 판정 두 줄 — 145% 에서 한글 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote / 10).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자 1.3 에 못 미쳤다 — 잘리지는 않고 붙는 쪽이다', () => {
    const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote / (10 * SCALE_145);
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾고, 배율 1 화면은 0픽셀 변경이다', () => {
    const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote;
    expect(scaledLineHeight(lh, SCALE_145) / (10 * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });

  it('세 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄만 그대로 붙는다', () => {
    const code = readSourceForWiring(SCREEN);
    const wired = code.split(
      'lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale)',
    ).length - 1;
    // ★`e0392f910` 이 낙폭 한 문장(`holdout.mddNote`)을 더해 2 → 3 이 됐다★ ·
    //   그 자리도 `mStyles.holdoutNote`(`FontSize.xxs`) 그대로라 잰 줄 높이가 맞다.
    // ★샤프 문장(`holdout.sharpeNote`, `backtestHoldoutSharpeNote.test.ts` ⑺)이
    //   같은 자리에 더해져 3 → 4 가 됐다★ — 실측(`app/marketplace-detail.tsx`):
    //   note·returnNote·mddNote·sharpeNote 네 칸 전부 이 style 그대로다.
    expect(wired).toBe(4);
    expect(code).not.toContain('style={mStyles.holdoutNote}');
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    const at = code.indexOf('holdoutNote: {');
    if (at < 0) throw new Error(`${SCREEN} 의 holdoutNote 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 holdoutNote 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });
});

describe('그 두 문장이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 상자 안쪽 315px · 145%(fs 14.5)에서 한 줄에 드는 한글은 21자다(글꼴 실측은
   * `.ai-team/measure-wrap-lines.py`). 글귀를 **베끼지 않고** `backtestHoldout` 을
   * 실제로 불러 받는다 — 문구가 짧아지면 이 시험이 알려준다(§178).
   */
  const KO_PER_LINE_145 = 21;
  const DAY = 86_400_000;
  const START = '2026-01-01T00:00:00Z';

  /** 앞 구간(진입 1~n일)·뒤 구간(진입 75일~)에 손익률을 그대로 심는다. */
  function simResult(front: number[], back: number[]) {
    const t0 = Date.parse(START);
    return {
      status: 'ok',
      period: { start: START, end: '2026-04-11T00:00:00Z' },
      trades: [
        ...front.map((p, i) => ({ entry_date: new Date(t0 + (i + 1) * DAY).toISOString(), pnl_pct: p })),
        ...back.map((p, i) => ({ entry_date: new Date(t0 + (75 + i) * DAY).toISOString(), pnl_pct: p })),
      ],
    };
  }

  it('표본이 작은 회의 사유는 145% 한 줄에 절대 못 들어간다', () => {
    const h = backtestHoldout(simResult([1, -1, 2, -2, 1, 3], [1, -1]));
    expect(h.kind).toBe('ok');
    expect(h.note).toContain('표본이 작습니다');
    expect(h.note!.length).toBeGreaterThan(KO_PER_LINE_145 * 2);
  });

  it('뒤 구간에 거래가 없는 회의 사유도 한 줄을 넘는다', () => {
    const h = backtestHoldout(simResult([1, -1, 2, -2, 1, 3], []));
    expect(h.note).toContain('견줄 수 없습니다');
    expect(h.note!.length).toBeGreaterThan(KO_PER_LINE_145);
  });

  it('누적 부호가 갈릴 때의 둘째 줄은 두 줄짜리다 — 첫 줄과 붙으면 한 덩어리가 된다', () => {
    const h = backtestHoldout(simResult([5, 5, 5, 5, 5, -1], [-9, -9, -9, 1, 1, 1]));
    expect(h.returnNote).toContain('뒤 구간에서는 손실이었습니다');
    expect(h.returnNote!.length).toBeGreaterThan(KO_PER_LINE_145 * 2);
    // 같은 상자에 두 줄이 함께 선다 — 그래서 한 이름을 두 자리가 쓴다.
    expect(h.note).toBeTruthy();
  });
});


/**
 * ★수치가 아예 없는 회에 고객이 읽는 유일한 글 — 사유 한 문장과 «어느 거래소에 물었나»★
 *
 * 위 목록은 다 «수치가 나온 회»의 고지인데, 이 둘은 미리보기가 **숫자를 못 낸 회**의
 * 자리다 :: 시뮬레이션이 실패했거나(`error`) 캔들이 모자랐을 때(`result.reason`) 화면
 * 한가운데 서는 사유와, 0봉일 때만 그 아래 서는 거래소 한 줄. 붙어서 한 덩어리로 보이면
 * 고객은 사유를 못 읽고 **멀쩡한 종목코드를 계속 고쳐 넣는다**(§178).
 *
 * 폭·줄 수 실측은 `marketplaceDetailLineHeight.ts` 머리주석에 적었다 — `centerBox` 안쪽
 * 304px, `tradesEmpty` 안쪽 336px 로 **한 이름인데 폭이 갈린다**.
 */
const CENTER_SITES = [
  { key: 'centerText', fontSize: 11, style: 'centerText', wired: 4 },
  { key: 'centerSourceNote', fontSize: 10, style: 'centerSourceNote', wired: 1 },
] as const;

describe('미리보기가 숫자를 못 낸 회의 두 자리 — 145% 에서 한글 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 둘 다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of CENTER_SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 줄상자 1.3 에 못 미쳤다 — 잘리지는 않고 붙는 쪽이다', () => {
    for (const s of CENTER_SITES) {
      const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾고, 배율 1 화면은 0픽셀 변경이다', () => {
    for (const s of CENTER_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(
        scaledLineHeight(lh, SCALE_145) / (s.fontSize * SCALE_145),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('다섯 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄만 그대로 붙는다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of CENTER_SITES) {
      const wired = code.split(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      ).length - 1;
      expect(wired, s.key).toBe(s.wired);
      expect(code, s.key).not.toContain(`style={mStyles.${s.style}}`);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of CENTER_SITES) {
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.key).not.toContain('lineHeight');
    }
  });
});

describe('그 사유가 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * `centerBox` 안쪽 304px · 145%(fs 15.95)에서 한 줄에 드는 한글은 19자다
   * (글꼴 실측은 `.ai-team/measure-wrap-lines.py`).
   */
  const KO_PER_LINE_IN_CENTER_145 = 19;

  it('서버에 닿지 못한 회의 오류 문장은 145% 한 줄에 절대 못 들어간다', () => {
    // 글귀를 베끼지 않고 실제로 화면이 쓰는 값을 받는다 — 문구가 짧아지면 알려준다.
    expect(NETWORK_FAIL_TEXT.length).toBeGreaterThan(KO_PER_LINE_IN_CENTER_145);
  });

  it('0봉 거래소 한 줄도 145% 한 줄에 못 들어간다 — `backtestShortfallSourceNote` 를 실제로 부른다', () => {
    const note = backtestShortfallSourceNote('upbit', 0);
    expect(note).toBeTruthy();
    expect(note!.length).toBeGreaterThan(KO_PER_LINE_IN_CENTER_145);
  });

  it('★모르면 안 그린다★ 봉이 왔거나 거래소를 모르면 그 줄이 아예 없다(§178)', () => {
    expect(backtestShortfallSourceNote('upbit', 1)).toBeNull();
    expect(backtestShortfallSourceNote(undefined, 0)).toBeNull();
  });
});

/**
 * ★목록이 «왜 전략이 한 개도 안 보이나»를 적는 두 자리 (2026-09-29)★
 *
 * 전략마켓은 고객이 돈을 내고 **전략을 고르는** 자리다. 목록이 안 나온 회에 고객이
 * 할 수 있는 일은 이 사유 한 덩어리를 읽는 것밖에 없다 ::
 *   · `errorDesc` — 카드가 하나도 없이 실패한 회의 본문(`marketplaceFailNote`)
 *   · `staleNote` — 카드는 남기고 «마지막 조회만 막혔다»를 알리는 띠(`view.stale.note`)
 *
 * 이 블록이 재는 것은 다섯이다 ::
 *   ⑴ 그 두 자리가 **실제로 여러 줄이 되는가** — 한 줄짜리면 고칠 결함이 0개다.
 *      여기서는 짐작 대신 «문장을 짓는 함수가 `
` 을 넣는다»를 **실제로 불러** 센다.
 *   ⑵ 고치기 전 비가 정확히 1.50 이고 **130% 부터** 한글 줄상자(1.3) 아래였는가.
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 0픽셀이다.
 *   ⑸ 폭 셈의 근거가 되는 조상 값이 그대로인가 · 이 화면에 남은 자리가 그 하나뿐인가.
 */
describe('전략마켓 목록이 «전략이 왜 안 보이나»를 적는 두 자리', () => {
  /** `FontSize.sm` = 12 · `FontSize.xxs` = 10 (`constants/colors.ts`). */
  const FS = { errorDesc: 12, staleNote: 10 } as const;

  it('★사유가 한 줄로 끝나지 않는다 — 문장을 짓는 함수가 `\n` 을 넣는다★', () => {
    // 실제로 불러 센다(짐작 0건). 라우트 줄이 붙는 갈래는 폭과 무관하게 최소 2줄이다.
    const netNote = marketplaceFailNote(new Error(NETWORK_FAIL_TEXT));
    expect(netNote.split('\n')).toHaveLength(2);
    expect(netNote).toContain(MARKETPLACE_ROUTE.path);
    const apiNote = marketplaceFailNote(new Error('API Error: 500'));
    expect(apiNote.split('\n')).toHaveLength(2);
    // 띠의 사유도 같은 한 벌에서 나온다 — 두 자리가 같은 글자를 낸다.
    const view = marketplaceListView({ itemCount: 3, loading: false, error: new Error(NETWORK_FAIL_TEXT) });
    expect(view.stage).toBe('list');
    expect(view.stale?.note).toBe(netNote);
  });

  it('★한 줄뿐인 갈래가 하나 있다 — 그 회에는 0픽셀이다(§178)★', () => {
    // 로그인 전에는 라우트 줄을 안 붙인다. 없는 문제를 만들지 않는다.
    const note = marketplaceFailNote(new Error('Not authenticated'));
    expect(note).not.toContain('\n');
    expect(note).not.toContain(MARKETPLACE_ROUTE.path);
  });

  it('★고치기 전 비가 둘 다 정확히 1.50 이고 130% 부터 줄상자 아래였다★', () => {
    for (const k of ['errorDesc', 'staleNote'] as const) {
      expect(MARKETPLACE_LIST_LINE_HEIGHTS[k] / FS[k]).toBeCloseTo(1.5, 4);
      // 115% 는 간신히 넘는다(1.3043) — 깨지기 시작하는 곳은 130% 다.
      expect(MARKETPLACE_LIST_LINE_HEIGHTS[k] / (FS[k] * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
      expect(MARKETPLACE_LIST_LINE_HEIGHTS[k] / (FS[k] * 1.3)).toBeCloseTo(1.1538, 3);
      expect(MARKETPLACE_LIST_LINE_HEIGHTS[k] / (FS[k] * 1.45)).toBeCloseTo(1.0345, 3);
      expect(MARKETPLACE_LIST_LINE_HEIGHTS[k] / (FS[k] * SCALE_145)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('고친 뒤에는 네 배율에서 줄상자를 지킨다 · 배율 1 이하는 0픽셀이다', () => {
    for (const k of ['errorDesc', 'staleNote'] as const) {
      for (const scale of [1.15, 1.3, 1.45]) {
        expect(
          scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS[k], scale) / (FS[k] * scale),
        ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
      expect(scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS[k], 1)).toBe(
        MARKETPLACE_LIST_LINE_HEIGHTS[k],
      );
      expect(scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS[k], 0.85)).toBe(
        MARKETPLACE_LIST_LINE_HEIGHTS[k],
      );
      // 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178).
      expect(scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS[k], undefined)).toBe(
        MARKETPLACE_LIST_LINE_HEIGHTS[k],
      );
      expect(scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS[k], NaN)).toBe(
        MARKETPLACE_LIST_LINE_HEIGHTS[k],
      );
    }
  });

  it('★화면이 두 자리에 실제로 배선했다 — `style={styles.X}` 꼴이 0곳 남았다★', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    const wired: Record<string, string> = { errorDesc: 'errorDescLH', staleNote: 'staleNoteLH' };
    for (const [key, lh] of Object.entries(wired)) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.${key}, fontScale)`,
      );
      expect(
        code.match(new RegExp(`style=\\{styles\\.${key}(?![A-Za-z0-9_])\\}`, 'g')) ?? [],
      ).toHaveLength(0);
      const arrays =
        code.match(new RegExp(`\\[styles\\.${key}(?![A-Za-z0-9_])[^\\]]*\\]`, 'g')) ?? [];
      expect(arrays).toHaveLength(1);
      expect(arrays[0]).toContain(lh);
    }
  });

  it('★그 두 자리가 그리는 것이 사유 그 자체다 — 딴 값을 그리게 바뀌면 깨진다★', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    expect(code).toContain('{marketplaceFailNote(error)}');
    expect(code).toContain('{view.stale.note}');
  });

  it('폭 셈의 근거가 되는 조상 값이 그대로다 — 310 과 318 이 나온다', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 60 }}');
    const card = code.slice(code.indexOf('  card: {'));
    const cardBody = card.slice(0, card.indexOf('},'));
    expect(cardBody).toContain('padding: Spacing.lg');
    expect(cardBody).toContain('borderWidth: StyleSheet.hairlineWidth');
    // hairlineWidth 는 밀도에 따라 0.33~1 이다 — 가장 좁은 쪽(1)으로 잡았다.
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2).toBe(310);

    const strip = code.slice(code.indexOf('  staleStrip: {'));
    const stripBody = strip.slice(0, strip.indexOf('},'));
    expect(stripBody).toContain("flexDirection: 'row'");
    expect(stripBody).toContain('gap: 8');
    expect(stripBody).toContain('padding: Spacing.md');
    expect(stripBody).toContain('borderWidth: 1');
    expect(360 - 12 * 2 - 8 * 2 - 1 * 2).toBe(318);
    // 띠 안에서 다시 아이콘 15 · gap 8 두 번 · [다시 시도] 버튼을 뺀 flex 칸이다.
    expect(code).toContain('<Ionicons name="cloud-offline-outline" size={15}');
    expect(code).toContain('>다시 시도</Text>');
  });

  it('★이 화면 StyleSheet 에 남은 맨 `lineHeight` 가 0건이 됐다★', () => {
    // 앞 회차들은 `cardDesc` 하나를 «numberOfLines={2} 로 잘리는 칸이라» 며 남겼다.
    // 2026-09-30 이 회차가 그 사유가 틀렸음을 재서 보이고 닫았다(아래 갈래를 보라).
    const code = readSourceForWiring(LIST_SCREEN);
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet.match(/lineHeight\s*:\s*\d+/g) ?? []).toHaveLength(0);
  });
});

/* ────────────────────────────────────────────────────────────────────────────
 * 2026-09-30 — 목록 카드의 전략 설명(`cardDesc`) · 폭 310px · fs 11 / lh 16
 *   ★앞 회차들이 근거를 적어 빼 두었던 자리를 재서 «그 근거가 틀렸다» 로 닫았다★
 * ──────────────────────────────────────────────────────────────────────────── */

/** `cardDesc` 의 글자 크기 — `FontSize.xs` = 11. */
const CARD_DESC_FONT_SIZE = 11;
/** `numberOfLines={2}` — 상자가 두 줄로 고정된다. */
const CARD_DESC_MAX_LINES = 2;

describe('cardDesc — 제외 사유가 틀렸다는 것을 수로 보인다', () => {
  it('★`numberOfLines={2}` 는 «몇 줄이 보이는가» 지 «보이는 줄이 읽히는가» 가 아니다★', () => {
    // 두 줄 상자의 높이는 2 × lh 로 **고정**인데, 글자가 필요로 하는 높이는 배율과
    // 같이 커진다. 145% 에 32px 상자 안에 48px 이 들어가야 한다 — 위아래가 잘린다.
    const lh = MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc;
    const boxAsIs = lh * CARD_DESC_MAX_LINES;
    expect(boxAsIs).toBe(32);
    const need145 = MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[145] * CARD_DESC_MAX_LINES;
    expect(need145).toBe(48);
    expect(boxAsIs).toBeLessThan(need145);
  });

  it('★목록에서 «이 전략이 무엇을 하는가» 를 말하는 유일한 줄이다★', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    // 카드 안의 다른 글자는 제목·배지·별점·복제수·글쓴이뿐이다 — 설명이 없으면
    // 고객은 전략을 하나씩 열어 봐야만 고를 수 있다.
    expect(code).toContain('{t.description}');
    expect((code.match(/\{t\.description\}/g) ?? []).length).toBe(1);
    expect(code).toContain('numberOfLines={2}');
  });

  it('밑수는 1.4545 다 — `errorDesc`(1.5)·`staleNote` 와 다른 띠다', () => {
    expect(MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc / CARD_DESC_FONT_SIZE).toBeCloseTo(1.4545, 4);
    expect(MARKETPLACE_LIST_LINE_HEIGHTS.errorDesc / 12).toBeCloseTo(1.5, 4);
  });
});

describe('cardDesc — 두 잣대를 처음부터 같이 적었고 둘이 «115%» 로 만났다', () => {
  const lh = MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc;

  it('ⓐ 비(1.3) 잣대 — 115% 에 1.2648 로 이미 밑돈다', () => {
    const r = (s: number) => lh / (CARD_DESC_FONT_SIZE * s);
    expect(r(1)).toBeCloseTo(1.4545, 3);
    expect(r(1)).toBeGreaterThan(1.3);
    expect(r(1.15)).toBeCloseTo(1.2648, 3);
    expect(r(1.15)).toBeLessThan(1.3);
    expect(r(1.45)).toBeCloseTo(1.0031, 3);
  });

  it('ⓑ 실측 줄상자 잣대 — 100% 는 «정확히» 같고 115% 부터 좁다', () => {
    // ★여유가 0 이다★ 밑수 1.4545 가 100% 자연 줄상자 비와 같은 수다.
    expect(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[100]).toBe(lh);
    expect(lh).toBeLessThan(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[115]);
    expect(lh).toBeLessThan(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[145]);
  });

  it('★★두 잣대는 «1.3 ≤ 밑수 < 1.495» 인 띠에서 만난다 — 우연이 아니다★★', () => {
    // 앞 회차들은 «비 잣대가 늘 한 칸 늦는다» 를 밑수 1.6 위에서만 봤다. 까닭은
    // 이것이다 :: 밑수/1.15 < 1.3 ≤ 밑수 이면 두 잣대가 **둘 다 115%** 를 짚는다.
    const base = lh / CARD_DESC_FONT_SIZE;
    expect(base).toBeGreaterThanOrEqual(1.3);
    expect(base).toBeLessThan(1.3 * 1.15);
    expect(base / 1.15).toBeLessThan(1.3);
  });
});

describe('cardDesc — 고친 뒤 · ★그래도 완전히는 안 맞는다(§178)★', () => {
  const lh = MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc;

  for (const scale of [1.15, 1.3, 1.45] as const) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3) 비를 지킨다`, () => {
      expect(scaledLineHeight(lh, scale) / (CARD_DESC_FONT_SIZE * scale)).toBeGreaterThanOrEqual(1.3);
    });
  }

  it('★실측 줄상자는 115%·145% 에서 **1px 이 남는다** — «해결됐다» 고 적지 않는다★', () => {
    // 밑수의 여유가 0 이라 `Math.round` 가 내림으로 떨어지는 두 배율에서 못 채운다.
    // 이 시리즈에서 보낸 값이 줄상자를 못 넘은 것은 **이번이 처음**이다.
    expect(scaledLineHeight(lh, 1.15)).toBe(18);
    expect(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[115] - scaledLineHeight(lh, 1.15)).toBe(1);
    expect(scaledLineHeight(lh, 1.45)).toBe(23);
    expect(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[145] - scaledLineHeight(lh, 1.45)).toBe(1);
    // 130% 은 맞는다.
    expect(scaledLineHeight(lh, 1.3)).toBe(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[130]);
  });

  it('그래도 고치기 전보다 −3·−8 이 −1·−1 로 줄었다 — 고칠 값어치가 있다', () => {
    expect(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[115] - lh).toBe(3);
    expect(MARKETPLACE_CARD_DESC_NATURAL_LINE_BOX[145] - lh).toBe(8);
  });

  it('배율 1·작은 글씨·못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
    expect(scaledLineHeight(lh, undefined)).toBe(lh);
    expect(scaledLineHeight(lh, NaN)).toBe(lh);
  });
});

describe('cardDesc — 화면이 그 계산을 실제로 부른다 · 폭 310 의 근거', () => {
  it('줄 높이를 배율만큼 키우는 계산이 있다', () => {
    expect(readSourceForWiring(LIST_SCREEN)).toContain(
      'lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc, fontScale)',
    );
  });

  it('쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    // ★이름 경계를 봐야 한다★ `card`·`cardHead`·`cardTitle`·`cardFoot` 이 같이 있다.
    const uses = (code.match(/styles\.cardDesc(?![A-Za-z0-9_])/g) ?? []).length;
    expect(uses).toBe(1);
    const arrays = code.match(/\[styles\.cardDesc(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(uses);
    for (const a of arrays) expect(a).toContain('cardDescLH');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = readSourceForWiring(LIST_SCREEN).match(/\n {2}cardDesc: \{[^}]*\}/);
    expect(decl, 'cardDesc 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });

  it('★폭 310 은 `errorDesc` 와 «같은 셈» 이다 — 둘 다 `styles.card` 안이다★', () => {
    const code = readSourceForWiring(LIST_SCREEN);
    // 360 − ScrollView padding 12×2 − card padding 12×2 − hairline×2(가장 좁은 1).
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    const card = code.match(/\n {2}card: \{[^}]*\}/);
    expect(card).not.toBeNull();
    expect(card![0]).toContain('padding: Spacing.lg');
    expect(card![0]).toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2).toBe(310);
  });

  it('`FontSize.xs` 가 11 이다 — 바뀌면 밑수 1.4545 가 거짓이 된다', () => {
    expect(readSourceForWiring(['constants', 'colors.ts'].join('/'))).toMatch(/xs:\s+11,/);
  });
});

/**
 * ★«이 템플릿으로는 그 일이 안 된다» 를 적는 두 상자★
 *
 * 둘 다 국내 선물·옵션 템플릿에서만 서고, 그 자산군은 지금 주문이 증권사로 나가지 않는다 ::
 *   · `noOrderText` — 담기·등록 버튼보다 **먼저** 읽히는 전문(조건이 맞아도 주문은 안 나간다)
 *   · `btBlockText` — [과거 성과 미리보기] 가 눌리지 않는 까닭(종목코드를 고쳐도 안 나온다)
 * 붙어서 한 덩어리로 보이면 고객은 ⓐ 주문이 나가는 줄 알고 실전으로 켜 두고 기다리거나
 * ⓑ 종목코드를 계속 고쳐 넣으며 버튼을 두드린다(§178).
 *
 * ★비가 갈려서 «언제부터 붙는가» 도 갈린다★ 아래 `startsCrowdingAt` 이 그 수다 —
 * `noOrderText`(1.70)는 145% 한 배율에서만, `btBlockText`(1.60)는 130% 부터 붙는다.
 * 폭·줄 수 실측은 `marketplaceDetailLineHeight.ts` 머리주석에 적었다(318px · 292px).
 */
const BLOCK_SITES = [
  { key: 'noOrderText', fontSize: 10, style: 'noOrderText', startsCrowdingAt: 1.45 },
  { key: 'btBlockText', fontSize: 10, style: 'btBlockText', startsCrowdingAt: 1.30 },
] as const;

describe('«그 일이 안 되는 까닭» 두 상자 — 145% 에서 한글 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 둘 다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of BLOCK_SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 줄상자 1.3 에 못 미쳤다 — 잘리지는 않고 붙는 쪽이다', () => {
    for (const s of BLOCK_SITES) {
      const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('★두 자리가 같은 배율에서 깨지지 않는다 — 130% 화면에서는 미리보기 상자 하나만 붙는다★', () => {
    for (const s of BLOCK_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      // 붙기 시작하는 배율에서는 줄상자 아래다.
      expect(lh / (s.fontSize * s.startsCrowdingAt), s.key).toBeLessThan(KO_MIN_RATIO);
      // 그 한 칸 아래 배율(0.15 차)에서는 아직 지킨다 — 경계가 실제로 거기다.
      expect(
        lh / (s.fontSize * (s.startsCrowdingAt - 0.15)),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    // 두 경계가 실제로 갈렸다는 것을 못 박는다 — 한 수로 뭉개면 깨진다.
    expect(BLOCK_SITES[0].startsCrowdingAt).not.toBe(BLOCK_SITES[1].startsCrowdingAt);
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾고, 배율 1 화면은 0픽셀 변경이다', () => {
    for (const s of BLOCK_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(
        scaledLineHeight(lh, SCALE_145) / (s.fontSize * SCALE_145),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('두 자리가 전부 배선되어 있다 — 하나만 빠져도 그 상자만 그대로 붙는다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of BLOCK_SITES) {
      const wired = code.split(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      ).length - 1;
      expect(wired, s.key).toBe(1);
      expect(code, s.key).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of BLOCK_SITES) {
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.key).not.toContain('lineHeight');
    }
  });

  it('폭 셈의 근거가 되는 조상 값이 그대로다 — 318 과 292 가 나온다', () => {
    const code = readSourceForWiring(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}');

    const box = code.slice(code.indexOf('  noOrderBox: {'));
    const boxBody = box.slice(0, box.indexOf('},'));
    expect(boxBody).toContain('padding: Spacing.md');
    expect(boxBody).toContain('borderWidth: StyleSheet.hairlineWidth');
    // hairlineWidth 는 밀도에 따라 0.33~1 이다 — 가장 좁은 쪽(1)으로 잡았다.
    expect(360 - 12 * 2 - 8 * 2 - 1 * 2).toBe(318);

    // 미리보기 사유는 `card` 안에서 한 번 더 좁아진다 — 위 폭을 베끼면 거짓이 된다.
    const bt = code.slice(code.indexOf('  btBlockBox: {'));
    const btBody = bt.slice(0, bt.indexOf('},'));
    expect(btBody).toContain('padding: Spacing.md');
    expect(btBody).toContain('borderWidth: 1');
    expect(360 - 12 * 2 - 12 * 2 - 1 * 2 - 8 * 2 - 1 * 2).toBe(292);
  });
});

describe('그 두 까닭이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /** 318px · 145%(fs 14.5)에서 한 줄에 드는 한글은 21자다(`.ai-team/measure-wrap-lines.py`). */
  const KO_PER_LINE_318_145 = 21;
  /** 292px · 145% 에서는 20자다 — 상자가 좁아 한 줄에 더 적게 든다. */
  const KO_PER_LINE_292_145 = 20;

  it('★담기 전 전문을 실제로 불러 왔다 — 문구가 짧아지면 알려준다★', () => {
    const notice = marketplaceLiveOrderBlockedNotice('kr_futures');
    expect(notice).toBeTruthy();
    const drawn = `${notice!.mark} ${notice!.text}`;
    // 100% 폭 기준 한 줄(약 40자)로도 안 끝난다 — 145% 한 줄은 더더욱 아니다.
    expect(drawn.length).toBeGreaterThan(KO_PER_LINE_318_145 * 4);
  });

  it('★미리보기 차단 사유도 네 배율 다 여러 줄이다★', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const note = backtestPreviewBlockNote(ac);
      expect(note, ac).toBeTruthy();
      expect(note!.length, ac).toBeGreaterThan(KO_PER_LINE_292_145 * 5);
    }
  });

  it('★모르면 안 그린다★ 주문이 나가는 자산군에는 두 상자가 아예 없다(§178)', () => {
    expect(marketplaceLiveOrderBlockedNotice('us_stock')).toBeNull();
    expect(marketplaceLiveOrderBlockedNotice(undefined)).toBeNull();
    expect(backtestPreviewBlockNote('us_stock')).toBeNull();
    expect(backtestPreviewBlockNote(undefined)).toBeNull();
  });
});

/**
 * ★고객이 이 템플릿을 «고르는 근거» 두 자리 — 2026-09-30★
 *
 * 위 블록들은 다 «고지»거나 «실패 사유»인데, 이 둘은 고객이 남의 전략 수십 개 중
 * 이것을 복제할지 정하는 **근거 그 자체**다 ::
 *   · `desc`   — 만든 사람이 적은 전략 설명 원문(제목 바로 아래)
 *   · `kvNote` — 「전략 설정 요약」 표의 한 행 밑에 붙는 §178 사유 —
 *                그 행에 적힌 값이 실제로는 다르게 돈다는 말. **두 자리**가 쓴다.
 *
 * ★이 블록이 앞 블록들과 다르게 재는 것★
 * ⑴ 두 자리의 «붙기 시작하는 배율»이 **한 배율 차로 갈린다**(1.5833 vs 1.6000) —
 *    이 시리즈가 경계를 1.6 **아래/위**로 좁힌 첫 자리다. 한 수로 뭉개면 깨진다.
 * ⑵ `kvNote` 는 렌더가 **두 곳**이다 — 하나만 배선하면 한쪽 표만 그대로 붙는다.
 * ⑶ `desc` 글귀는 **서버 자유 문장이라 저장소에 0건**이다(§178) — 길이를 못 박는
 *    대신 「한 줄에 담기는 글자 수(145% 20자)」를 넘는 회가 있다는 것만 박는다.
 */
const CHOOSE_SITES = [
  // `ratioCrowdingAt` = 비(1.3) 잣대가 말하는 경계 · `boxCrowdingAt` = 실측 줄상자가 말하는 경계.
  { key: 'desc', fontSize: 12, style: 'desc', ratioCrowdingAt: 1.30, boxCrowdingAt: 1.15, renders: 1 },
  { key: 'kvNote', fontSize: 10, style: 'kvNote', ratioCrowdingAt: 1.30, boxCrowdingAt: 1.30, renders: 2 },
] as const;

/**
 * `_measure_mkdetdesc.cjs` 가 Noto Sans KR·360dp 로 잰 **자연 줄상자**(px).
 * 비(1.3)로 센 경계와 이 수로 센 경계가 같은 배율을 가리키는지 견주는 검산이다.
 */
const NATURAL_LINE_BOX = {
  desc: { 1: 17, 1.15: 20, 1.3: 22, 1.45: 25 },
  kvNote: { 1: 15, 1.15: 16, 1.3: 19, 1.45: 21 },
} as const;

describe('전략을 «고르는 근거» 두 자리 — 큰글씨에서 줄상자에 못 미쳤다', () => {
  it('배율 1 에서는 둘 다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of CHOOSE_SITES) {
      expect(
        MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 둘 다 줄상자 1.3 에 못 미쳤다 — 잘리지는 않고 붙는 쪽이다', () => {
    for (const s of CHOOSE_SITES) {
      const ratio = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('비(1.3) 잣대로는 둘 다 130% 부터다 — 이 잣대만 보면 두 자리가 안 갈린다', () => {
    for (const s of CHOOSE_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(lh / (s.fontSize * s.ratioCrowdingAt), s.key).toBeLessThan(KO_MIN_RATIO);
      expect(
        lh / (s.fontSize * (s.ratioCrowdingAt - 0.15)),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
    expect(CHOOSE_SITES[0].ratioCrowdingAt).toBe(CHOOSE_SITES[1].ratioCrowdingAt);
  });

  it('★그런데 실측 줄상자로는 갈린다 — 두 잣대가 서로 다른 답을 낸다(§178)★', () => {
    // 실측 줄상자(`_measure_mkdetdesc.cjs`)는 desc 가 **한 배율 먼저** 깨진다고 한다.
    for (const s of CHOOSE_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      const box = NATURAL_LINE_BOX[s.key];
      expect(lh, s.key).toBeLessThan(box[s.boxCrowdingAt]);
      // 그 한 칸 아래 배율에서는 아직 줄상자를 지킨다 — 경계가 실제로 거기다.
      const below = s.boxCrowdingAt === 1.15 ? 1 : 1.15;
      expect(lh, s.key).toBeGreaterThanOrEqual(box[below]);
    }
    expect(CHOOSE_SITES[0].boxCrowdingAt).not.toBe(CHOOSE_SITES[1].boxCrowdingAt);
    // ★두 잣대가 desc 에서 갈린다 — 비는 「아직 괜찮다」, 실측은 「이미 좁다」★
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS.desc / (12 * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS.desc).toBeLessThan(NATURAL_LINE_BOX.desc[1.15]);
  });

  it('★밑수가 1.6 을 사이에 두고 갈렸다 — 이 시리즈가 경계를 좁힌 자리다★', () => {
    const descBase = MARKETPLACE_DETAIL_LINE_HEIGHTS.desc / 12;
    const kvBase = MARKETPLACE_DETAIL_LINE_HEIGHTS.kvNote / 10;
    expect(descBase).toBeLessThan(1.6);
    expect(kvBase).toBeGreaterThanOrEqual(1.6);
  });

  it('두 잣대가 «붙는다/안 붙는다» 자체는 같게 본다 — 갈리는 것은 시작 배율뿐이다', () => {
    for (const s of CHOOSE_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      const box = NATURAL_LINE_BOX[s.key];
      // 배율 1 에서는 적어 둔 값이 자연 줄상자보다 넓다(= 지금 안 붙는다).
      expect(lh, s.key).toBeGreaterThan(box[1]);
      // 145% 에서는 자연 줄상자보다 좁다(= 붙는다).
      expect(lh, s.key).toBeLessThan(box[1.45]);
    }
    // 115% 에서 desc 만 줄상자 아래다 — kvNote 는 같거나 위다.
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS.desc).toBeLessThan(NATURAL_LINE_BOX.desc[1.15]);
    expect(MARKETPLACE_DETAIL_LINE_HEIGHTS.kvNote).toBeGreaterThanOrEqual(NATURAL_LINE_BOX.kvNote[1.15]);
  });

  it('배율만큼 키우면 둘 다 줄상자를 되찾고, 배율 1 화면은 0픽셀 변경이다', () => {
    for (const s of CHOOSE_SITES) {
      const lh = MARKETPLACE_DETAIL_LINE_HEIGHTS[s.key];
      expect(
        scaledLineHeight(lh, SCALE_145) / (s.fontSize * SCALE_145),
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
      expect(scaledLineHeight(lh, 0.85), s.key).toBe(lh);
    }
  });

  it('★렌더 자리를 개수까지 센다 — `kvNote` 는 두 곳이고 하나만 배선하면 한쪽 표만 붙는다★', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of CHOOSE_SITES) {
      const wired = code.split(
        `lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.${s.key}, fontScale)`,
      ).length - 1;
      expect(wired, s.key).toBe(s.renders);
      expect(code, s.key).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다', () => {
    const code = readSourceForWiring(SCREEN);
    for (const s of CHOOSE_SITES) {
      const at = code.indexOf(`  ${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.key).not.toContain('lineHeight');
    }
  });

  it('폭 셈의 근거가 되는 조상 값이 그대로다 — 336 과 ≈219 가 나온다', () => {
    const code = readSourceForWiring(SCREEN);
    // desc 는 스크롤 패딩만 뺀 폭 그대로다 — 자신에 테두리·가로패딩이 0건이어야 한다.
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}');
    const descAt = code.indexOf('  desc: {');
    const descBlock = code.slice(descAt, code.indexOf('},', descAt));
    expect(descBlock).not.toContain('padding');
    expect(descBlock).not.toContain('borderWidth');
    // kvNote 는 card 안쪽에서 라벨 폭(92)만큼 더 들여쓴다 — 그 92 가 kvLabel 폭과 같다.
    const card = code.slice(code.indexOf('  card: {'));
    expect(card.slice(0, card.indexOf('},'))).toContain('padding: Spacing.lg');
    expect(card.slice(0, card.indexOf('},'))).toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(code).toContain('kvLabel: { width: 92,');
    expect(code).toContain('kvNote: { marginLeft: 92,');
  });

  it('★`star` 도 닫혔다 — 이 화면의 StyleSheet 줄 높이가 0곳이 됐다★', () => {
    // ★종전 이 시험은 「`star` 는 일부러 안 고쳤다 · 남은 것은 정확히 그 하나」 를
    //   못박고 있었다★ 그 사유는 「한 글자라 자연 줄상자로는 못 가른다」 였는데,
    //   ⟪글리프 잉크⟫ 로 다시 재니 ★130% 에서 3px 잘려 있었다★ —
    //   `src/lib/glyphInkLineHeights` 가 그 측정과 새 한 벌을 들고 있다.
    const code = readSourceForWiring(SCREEN);
    const sheet = code.slice(code.indexOf('const styles = StyleSheet.create('));
    expect(sheet.match(/lineHeight: *[0-9]/g) ?? []).toHaveLength(0);
    expect(code).toContain('star: { fontSize: 26 }');
    expect(code).toContain('GLYPH_INK_LINE_HEIGHTS.marketplaceStar');
  });
});

describe('그 사유가 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  it('`kvNote` 의 자동보유선 사유는 한 `Text` 안에서 두 문단이다 — 폭과 무관하게 여러 줄', () => {
    const rows = strategyRows({
      auto_hold_enabled: true,
      auto_hold_first_target_pct: 3,
      auto_hold_step_pct: 3,
      auto_hold_scale_pct: 30,
    } as never);
    const row = rows.find((r) => r.label === '자동보유선');
    expect(row, '자동보유선 행이 서야 이 사유가 있다').toBeTruthy();
    expect(row!.note, 'note 가 있어야 kvNote 가 그려진다').toBeTruthy();
    // 두 문단이 `\n` 으로 이어져 한 Text 에 들어간다 → 최소 2줄이다.
    expect(row!.note!.split('\n')).toHaveLength(2);
    // 219px·fs 10 에서 한 줄은 145% 에 15.4자다(실측) — 두 문단 다 그보다 훨씬 길다.
    for (const para of row!.note!.split('\n')) {
      expect(para.length).toBeGreaterThan(60);
    }
  });

  it('★`desc` 글귀는 저장소에 0건이다 — 못 잰 것을 잰 것처럼 적지 않는다(§178)★', () => {
    const code = readSourceForWiring(SCREEN);
    // 화면은 서버가 준 원문을 그대로 그린다 — 붙박이 문장이 0건이어야 한다.
    expect(code).toContain('{detail.description}');
    // 값이 빈 회에는 줄을 아예 안 세운다(종전과 같다).
    expect(code).toContain('{detail.description ? (');
  });
});
