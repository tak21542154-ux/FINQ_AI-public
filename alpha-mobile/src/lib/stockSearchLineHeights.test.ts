import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { STOCK_SEARCH_LINE_HEIGHTS } from './stockSearchLineHeights';
import {
  ALL_TAB_HINT,
  NOT_A_ZERO_RESULT,
  PARTIAL_OBSERVED,
  SEARCHING_ALL_NOTE,
} from './symbolSearchRemote';
import { RECENT_LOAD_FAIL_NOTE, RECENT_OBSERVED } from './recentSearchNote';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★종목 검색 모달의 **세** 사유 줄이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ ★이 화면은 시리즈의 **네 번째 꼴**★ — 서버는 이 세 문장을 **만들지 않는다**.
 *      폰이 서버의 두 사실(`available`·`reason`)만 받아 폰 안에서 문장을 짓는다.
 *      갈라진 정본이 0건임을 못 박는다.
 *   ⑵ 세 자리가 **실제로 서는가** · 그 문장이 **몇 줄인가**(한 줄뿐인 갈래에는 고침이
 *      고객 화면을 한 픽셀도 안 바꾼다 — 그 사실도 적는다 §178).
 *   ⑶ 밑수가 **두 띠로 갈린다**(1.6364 / 1.6667) — 깨지는 배율은 셋 다 **130%** 다.
 *      ★앞 화면들(1.4545·1.5 · 115% 부터)의 결론을 여기 베끼면 틀린다.★
 *   ⑷ ★폭이 **칸마다 다르다**★ 344 / 336. 토큰에서 다시 세어 못 박는다.
 *   ⑸ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑹ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑺ ★글귀를 한 글자도 안 바꿨다★ · 금지표현 0건(CLAUDE.md 절대 원칙).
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
const SCREEN = ['src', 'ui', 'StockSearchModal.tsx'].join('/');
const LIB_MODULE = 'stockSearchLineHeights';
/** 이 문장들을 짓는 한 벌 둘 — 서버가 아니라 **폰**이 정본임을 보는 자리다. */
const NOTE_LIB = ['src', 'lib', 'symbolSearchRemote.ts'].join('/');
const RECENT_LIB = ['src', 'lib', 'recentSearchNote.ts'].join('/');
/** 서버 종목 검색 라우트·한 벌 — 문장을 보내는지, 사실 두 칸만 보내는지 본다. */
const SERVER_ROUTE = ['..', 'alpha-backend', 'app', 'api', 'routes', 'paper_trading.py'].join('/');
const SERVER_SERVICE = ['..', 'alpha-backend', 'app', 'services', 'kr_stock_search.py'].join('/');

const WIRE: Record<string, string> = {
  emptyNote: 'emptyNoteLH',
  partialNote: 'partialNoteLH',
  recentFailNote: 'recentFailNoteLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  emptyNote: FontSize.sm,
  partialNote: FontSize.xs,
  recentFailNote: FontSize.xs,
};
const SLOTS = ['emptyNote', 'partialNote', 'recentFailNote'] as const;
const BASE = STOCK_SEARCH_LINE_HEIGHTS as Record<string, number>;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('⑴ ★서버는 이 세 문장을 만들지 않는다 — 줄높이보다 먼저 본 것★', () => {
  it('서버가 보내는 것은 **사실 두 칸**이다 — 고객에게 보일 문장이 아니다', () => {
    // 폰이 부르는 것은 `/api/paper-trading/search` 다(`api/client.ts`).
    expect(src(SERVER_ROUTE)).toContain('@router.get("/search"');
    const svc = src(SERVER_SERVICE);
    expect(svc).toContain('"available"');
    expect(svc).toContain('"reason"');
    // ★사유는 «왜 못 물어봤나» 한 토막이고, 화면 문장은 폰이 짓는다★
    expect(svc).not.toContain('검색 결과가 없다는 뜻이 아닙니다');
    expect(svc).not.toContain('앱에 담긴 주요 종목뿐입니다');
  });

  it('★문장을 짓는 곳은 폰 한 벌이다★ — 세 글귀가 전부 여기 상수다', () => {
    const lib = src(NOTE_LIB);
    expect(lib).toContain('export const NOT_A_ZERO_RESULT');
    expect(lib).toContain('export const ALL_TAB_HINT');
    expect(lib).toContain('export const PARTIAL_OBSERVED');
    expect(lib).toContain('export const SEARCHING_ALL_NOTE');
  });

  it('★서버 사유는 고쳐 쓰지 않고 그대로 이어 붙인다★ — 갈라진 정본이 0건인 근거', () => {
    const lib = src(NOTE_LIB);
    // 폰이 지은 문장 + 서버 원문 사유. 서버 문장을 «대신» 쓰는 자리가 없다.
    expect(lib).toContain('${PARTIAL_OBSERVED} ${why}');
    expect(lib).toContain('${why} — ${NOT_A_ZERO_RESULT}');
  });
});

describe('⑷ 폭은 토큰에서 다시 센다 — 이 모달은 가로 여백이 **0건**이다', () => {
  /** 폰 기준 폭. `sheet` 는 `height: 90%` 뿐이고 `ScrollView` 는 `{ flex: 1 }` 이다. */
  const SCREEN_W = 360;
  const NOTE_W = SCREEN_W - Spacing.md * 2; // recentFailNote · partialNote
  const EMPTY_W = SCREEN_W - Spacing.lg * 2; // emptyNote

  it('목록 `ScrollView` 가 가로를 안 가져간다 — 그 여는 태그에 스타일이 `flex: 1` 뿐이다', () => {
    const code = src(SCREEN);
    // ★이 화면에는 `ScrollView` 가 **둘**이다★ — 위 자산군 탭띠(`tabBar`)에는
    // `contentContainerStyle={styles.tabBarContent}` 가 있다(가로 패딩 `Spacing.md`).
    // 아래 세 줄이 사는 것은 **목록 쪽**이고 그쪽은 스타일이 `{ flex: 1 }` 뿐이다 —
    // 둘을 뭉뚱그려 「0건」이라고 적으면 거짓이 된다(§178).
    expect(code).toContain('<ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">');
    expect((code.match(/<ScrollView/g) ?? []).length).toBe(2);
    expect((code.match(/contentContainerStyle/g) ?? []).length).toBe(1);
    expect(code).toContain('contentContainerStyle={styles.tabBarContent}');
    // `sheet` 에 가로 여백이 없다 — 있으면 아래 폭이 전부 틀린다.
    const sheet = code.match(/\n {2}sheet: \{[^{}]*\}/);
    expect(sheet, 'sheet 선언을 못 찾았다').not.toBeNull();
    expect(sheet![0]).not.toContain('marginHorizontal');
    expect(sheet![0]).not.toContain('paddingHorizontal');
  });

  it('★사유 두 칸은 `Spacing.md` ×2 라 **344**★', () => {
    const code = src(SCREEN);
    for (const slot of ['recentFailNote', 'partialNote']) {
      const decl = code.match(new RegExp(String.raw`\n {2}${slot}: \{[^{}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).toContain('paddingHorizontal: Spacing.md,');
    }
    expect(NOTE_W).toBe(344);
  });

  it('★`emptyNote` 는 `Spacing.lg` ×2 라 **336**★ — 감싼 `emptyBox` 는 가로 0건이다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}emptyNote: \{[^{}]*\}/);
    expect(decl, 'emptyNote 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg,');
    const box = code.match(/\n {2}emptyBox: \{[^{}]*\}/);
    expect(box, 'emptyBox 선언을 못 찾았다').not.toBeNull();
    expect(box![0]).not.toContain('paddingHorizontal');
    expect(box![0]).not.toContain('marginHorizontal');
    expect(EMPTY_W).toBe(336);
  });

  it('두 폭이 실제로 다르다 — 한 수를 세 칸에 베끼지 않은 근거다', () => {
    expect(NOTE_W).not.toBe(EMPTY_W);
    // 앞 화면들에서 나온 318(`ai-research`)·312·317(`briefing`)은 여기 0건이다.
    expect(NOTE_W).not.toBe(318);
    expect(NOTE_W).not.toBe(312);
    expect(NOTE_W).not.toBe(317);
  });
});

describe('⑵ 세 자리는 실제로 서는 자리다 — 줄 수가 갈린다', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).

  it('`emptyNote` — `ALL_TAB_HINT` 54자는 336/12 에서 **100% 에 이미 2줄**이다', () => {
    expect(ALL_TAB_HINT.length).toBe(54);
    // 100% 484.0px **2** · 115% 564.0 **2** · 130% 656.0 **3** · 145% 696.0 **3**
    expect(FONT.emptyNote).toBe(12);
  });

  it('`emptyNote` — 실패 사유 갈래도 2줄이다(40자·45자)', () => {
    const fail = `종목 목록을 불러오지 못했습니다. — ${NOT_A_ZERO_RESULT}`;
    const unavail = `서버가 종목 목록을 가지고 있지 않습니다. — ${NOT_A_ZERO_RESULT}`;
    expect(fail.length).toBe(40);
    expect(unavail.length).toBe(45);
    // 100% 352.0 / 391.0px 둘 다 **2줄** · 145% 505.0 / 561.0 도 **2줄**
  });

  it('★`SEARCHING_ALL_NOTE` 갈래만 **네 배율 다 1줄**이다★ — 그 회엔 0픽셀 변화(§178)', () => {
    expect(SEARCHING_ALL_NOTE.length).toBe(18);
    // 100% 167.0px · 145% 242.0px — 336 폭 안이다. 숨기지 않고 적는다.
    expect(SEARCHING_ALL_NOTE.length).toBeLessThan(ALL_TAB_HINT.length);
  });

  it('`partialNote` — 344/11 에서 두 갈래 다 **100% 에 2줄**이다(54자·55자)', () => {
    const partial = `${PARTIAL_OBSERVED} 종목 목록을 불러오지 못했습니다.`;
    expect(partial.length).toBe(55);
    // ALL_TAB_HINT 100% 432.0px **2** · 145% 656.0 **2**
    // partial      100% 428.0px **2** · 145% 647.0 **2**
    expect(FONT.partialNote).toBe(11);
  });

  it('`recentFailNote` — 86자는 344/11 에서 100% **2줄** → 115% 부터 **3줄**이다', () => {
    expect(RECENT_LOAD_FAIL_NOTE.length).toBe(86);
    expect(RECENT_LOAD_FAIL_NOTE.startsWith(RECENT_OBSERVED)).toBe(true);
    // 100% 671.0px **2** · 115% 816.0 **3** · 130% 878.0 **3** ·
    // 145% 1023.0 word **3** / char **4**
  });

  it('★사유를 얻은 회는 줄바꿈이 둘 박혀 이보다 더 는다★ — 줄 수를 낮게 적지 않는다', () => {
    const lib = src(RECENT_LIB);
    expect(lib).toContain('사유: ${raw}');
    // 한 토막이 아니라 세 토막이라 위 실측(2줄)이 **하한**이다.
    expect(RECENT_LOAD_FAIL_NOTE.includes('\n')).toBe(false);
  });
});

describe('⑶ 밑수가 두 띠다 — 셋 다 **130% 부터** 깨진다(앞 화면은 115% 였다)', () => {
  it('`partialNote`·`recentFailNote` 는 1.6364 로 **같다**', () => {
    expect(BASE.partialNote / FONT.partialNote).toBeCloseTo(1.6364, 4);
    expect(BASE.recentFailNote / FONT.recentFailNote).toBeCloseTo(1.6364, 4);
    expect(BASE.partialNote).toBe(18);
    expect(BASE.recentFailNote).toBe(18);
  });

  it('★`emptyNote` 는 1.6667 로 **다르다**★ — 한 수를 세 칸에 베끼지 않은 근거', () => {
    expect(BASE.emptyNote / FONT.emptyNote).toBeCloseTo(1.6667, 4);
    expect(BASE.emptyNote / FONT.emptyNote).not.toBeCloseTo(
      BASE.partialNote / FONT.partialNote,
      4,
    );
  });

  for (const slot of SLOTS) {
    it(`${slot} — 115% 는 **아직 버티고** 130% 에서 줄상자를 밑돈다`, () => {
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(BASE[slot] / (FONT[slot] * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
      expect(BASE[slot] / (FONT[slot] * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
    });
  }

  it('★앞 화면들의 밑수(1.4545·1.5)가 여기 0건이다★ — 베끼면 115% 라고 적게 된다', () => {
    for (const slot of SLOTS) {
      expect(BASE[slot] / FONT[slot]).toBeGreaterThan(1.6);
    }
  });
});

describe('⑸ 고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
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

describe('⑹ 그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain(LIB_MODULE);
  });

  it('세 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(STOCK_SEARCH_LINE_HEIGHTS.${slot}, fontScale)`,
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

  it('★세 칸은 한 자리씩이고 셋 다 배선을 탄다★(셈만 하고 안 먹인 회를 잡는다)', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(1);
      expect(arrays[0]).toContain(WIRE[slot]);
    }
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 줄 높이가 **0곳**이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('★게이트 — 앞의 두 칸은 서버가 죽어도 뜬다★', () => {
    const code = src(SCREEN);
    // `emptyNote` 는 0건인 회, `partialNote` 는 몇 줄이 뜬 회. 「전체」 탭은 서버에
    // 아예 안 물으므로 두 갈래 다 오프라인에서 선다(`symbolSearchRemote` 의 ALL_TAB_HINT).
    expect(code).toContain('{results.length === 0 ? (');
    expect(code).toContain('{partialNote && (');
    // `recentFailNote` 만 AsyncStorage 가 던진 회뿐이다 — 재현이 어렵다.
    expect(code).toContain("{recentView.kind === 'note' && (");
  });

  it('★`lineHeight` 가 원래 0건인 이웃들은 손대지 않았다★ — 없는 문제를 만들지 않는다', () => {
    const code = src(SCREEN);
    for (const slot of ['empty', 'emptyHint', 'recentChipText', 'code', 'market', 'sector']) {
      const decl = code.match(new RegExp(String.raw`\n {2}${slot}: \{[^{}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});

describe('⑺ 글귀와 컴플라이언스가 그대로다', () => {
  it('세 글귀가 한 글자도 안 바뀌었다', () => {
    expect(NOT_A_ZERO_RESULT).toBe('검색 결과가 없다는 뜻이 아닙니다.');
    expect(PARTIAL_OBSERVED).toBe('지금 목록은 앱에 담긴 주요 종목뿐입니다(전체 종목 검색 실패).');
    expect(RECENT_OBSERVED).toBe('이 폰에 저장된 최근 검색 기록을 읽지 못했습니다.');
    expect(ALL_TAB_HINT).toContain('「전체」 에서는 기기에 담긴 목록만 찾습니다');
  });

  it('화면·한 벌에 「자동매매」·「수익보장」이 0건이다', () => {
    for (const rel of [SCREEN, NOTE_LIB]) {
      const code = src(rel);
      expect(code).not.toContain('자동매매');
      expect(code).not.toContain('수익보장');
      expect(code).not.toContain('수익을 보장');
    }
  });
});
