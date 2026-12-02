import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { BRIEFING_LINE_HEIGHTS } from './briefingLineHeights';
import { FontSize, Spacing } from '../../constants/colors';

/**
 * ★「📰 시장 브리핑」의 **두** 문장이 큰글씨에서 붙어 있었다★
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⑴ ★★이 화면은 서버가 면책을 **아예 안 보낸다**★★ — 시리즈의 세 번째 꼴이다
 *      (`ai-research` 같았다 · `live-signals` 갈렸다 · **브리핑 0건**). 서버 0건을
 *      못 박아 둔다 — 어느 날 보내기 시작하면 이 시험이 깨져 갈림이 드러난다.
 *   ⑵ 두 자리가 **실제로 서는가** · 그 문장이 **몇 줄인가**(한 줄뿐인 회에는 고침이
 *      고객 화면을 한 픽셀도 안 바꾼다 — 그 사실도 적는다 §178).
 *   ⑶ 밑수는 **두 칸이 같다**(1.4545 · 115% 부터) — 앞 화면처럼 갈리지 **않는다**.
 *   ⑷ ★폭이 **칸마다 다르다**★ `deepComment` 317(왼쪽 테두리 **한쪽만** 3px) ·
 *      `disclaimerText` 312. 토큰에서 다시 세어 못 박는다.
 *   ⑸ 고친 뒤 세 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑹ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑺ ★컴플라이언스 정본이다★ 글귀를 한 글자도 안 바꿨음을 박는다(CLAUDE.md 절대 원칙).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'briefing.tsx'].join('/');
const LIB_MODULE = 'briefingLineHeights';
/** 브리핑을 만드는 서버 — 면책을 보내는지, 심층 카드 글귀가 어디서 오는지 본다. */
const SERVER_SERVICE = ['..', 'alpha-backend', 'app', 'services', 'market_briefing.py'].join('/');
const SERVER_ROUTE = ['..', 'alpha-backend', 'app', 'api', 'routes', 'briefing.py'].join('/');
/** 폰이 그 응답을 받아 적는 타입 — `disclaimer` 칸이 있는지 본다. */
const CLIENT = ['src', 'api', 'client.ts'].join('/');

const WIRE: Record<string, string> = {
  deepComment: 'deepCommentLH',
  disclaimerText: 'disclaimerLH',
};
/** 그 칸이 쓰는 글자 크기 토큰 — 값을 베끼지 않고 토큰에서 읽는다. */
const FONT: Record<string, number> = {
  deepComment: FontSize.xs,
  disclaimerText: FontSize.xs,
};
const SLOTS = ['deepComment', 'disclaimerText'] as const;
const BASE = BRIEFING_LINE_HEIGHTS as Record<string, number>;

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

describe('⑴ ★이 화면은 서버가 면책을 아예 안 보낸다 — 줄높이보다 먼저 본 것★', () => {
  it('이 화면은 `/api/briefing/today` 를 부른다', () => {
    const code = src(SCREEN);
    expect(code).toContain('api.getTodayBriefings()');
    const client = src(CLIENT);
    expect(client).toContain('/api/briefing/today');
  });

  it('★서버 브리핑에 `disclaimer` 가 **0건**이다★ (보내기 시작하면 이 시험이 깨진다)', () => {
    expect(src(SERVER_SERVICE)).not.toContain('disclaimer');
    expect(src(SERVER_ROUTE)).not.toContain('disclaimer');
  });

  it('폰 응답 타입 `BriefingResp` 에도 `disclaimer` 칸이 0건이다', () => {
    const client = src(CLIENT);
    const decl = client.match(/export interface BriefingResp \{[\s\S]*?\n\}/);
    expect(decl, 'BriefingResp 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('disclaimer');
  });

  it('★그래서 이 면책은 폰이 적은 이 한 줄이 **유일한 정본**이다★ — 갈라진 정본이 0건', () => {
    // `live-signals` 는 서버 69자 / 화면 89자로 갈려 「사람 판단 대기」가 남았다.
    // 여기는 견줄 서버 글귀가 없으므로 이 화면은 줄 높이만 고치면 닫힌다.
    const screen = screenDisclaimer();
    expect(screen.startsWith('⚠️ ')).toBe(true);
    expect(screen).toContain('투자 자문이 아닙니다');
  });
});

describe('⑷ 폭은 토큰에서 다시 센다 — 이 화면은 **왼쪽 테두리만** 있다', () => {
  /** 폰 기준 폭. 루트 `ScrollView` 는 padding 0건이다. */
  const SCREEN_W = 360;
  const DEEP_W = SCREEN_W - Spacing.lg * 2 - 3 - Spacing.md * 2;
  const DISC_W = SCREEN_W - Spacing.lg * 2 - 12 * 2;

  it('루트가 가로를 안 가져간다 — `contentContainerStyle` 이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background },');
    expect(code).not.toContain('contentContainerStyle');
  });

  it('★`deepComment` 상자는 테두리가 **한쪽만** 3px 다★ → 317', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}deepCard: \{[^{}]*\}/);
    expect(decl, 'deepCard 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('marginHorizontal: Spacing.lg,');
    expect(decl![0]).toContain('padding: Spacing.md,');
    expect(decl![0]).toContain('borderLeftWidth: 3,');
    // ★네 변 테두리가 아니다★ — ×2 로 빼면 314 가 나와 틀린다.
    expect(decl![0]).not.toContain('borderWidth:');
    expect(DEEP_W).toBe(317);
    expect(SCREEN_W - Spacing.lg * 2 - 3 * 2 - Spacing.md * 2).toBe(314);
  });

  it('`disclaimerText` 는 margin + padding 이라 312 이고 **테두리가 0건**이다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}disclaimer: \{[^{}]*\}/);
    expect(decl, 'disclaimer 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).toContain('marginHorizontal: Spacing.lg,');
    expect(decl![0]).toContain('padding: 12,');
    expect(decl![0]).not.toContain('borderWidth');
    expect(DISC_W).toBe(312);
  });

  it('두 폭이 실제로 다르다 — 한 수를 두 칸에 베끼지 않은 근거다', () => {
    expect(DEEP_W).not.toBe(DISC_W);
    // 앞 화면들에서 나온 336(`live-signals` intro)·318(`ai-research` noticeDesc)도
    // 여기 0건이다 — 어느 수도 베끼면 틀린다.
    expect(DEEP_W).not.toBe(336);
    expect(DEEP_W).not.toBe(318);
  });
});

describe('⑵ 두 자리는 실제로 서는 자리다 — 줄 수가 서로 다르다', () => {
  // 줄 수는 `.ai-team/measure-wrap-lines.py <폭> <fs> "<문장>"` 실측이다(추측 0건).

  it('`deepComment` 글귀는 **서버 f-string** 이다 — 자릿수로 길이가 변한다', () => {
    const py = src(SERVER_SERVICE);
    expect(py).toContain('"comment": f"최근 주문 {c[');
    expect(py).toContain('회원 관심도 상위 (점수 {c[');
    // 317 / fs 11 :: 39자(3건·1건·72점) 100% 262.0px **1줄** · 115% 318.0 **2** ·
    //   130% 338.0 **2** · 145% 396.0 **2**
    //   46자(1,234건·987건·100점) 100% 300.0 **1** · 115% 363.0 **2** · 145% 448.0 **2**
    // ★줄이 느는 배율과 밑수가 깨지는 배율이 **둘 다 115%** 다★ — 100% 에 한 줄이라
    //   고침이 닿는 자리가 115% 에서 처음 생긴다(한 줄인 회엔 0픽셀 변화 · §178).
    expect(FONT.deepComment).toBe(11);
  });

  it('`disclaimerText` 는 82자 — **100% 에 이미 세 줄**, 145% 에 네 줄이다(312 / 11)', () => {
    const screen = screenDisclaimer();
    expect(screen.length).toBe(82);
    // 312 / fs 11 :: 100% 632.0px word **3** / char **3** · 115% 770.0 **3** ·
    //   130% 829.0 **3** · 145% 966.0 **4**
    // ★줄이 느는 배율(145%)과 밑수가 깨지는 배율(115%)이 **다르다**★ — 100% 에
    //   이미 세 줄이라 115% 에서 그 세 줄이 서로 붙는다.
    expect(FONT.disclaimerText).toBe(11);
  });
});

describe('⑶ 밑수는 두 칸이 같다 — 앞 화면의 「두 띠」를 여기 베끼면 틀린다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 1.4545 라 **115% 에서 이미** 줄상자를 밑돈다`, () => {
      expect(BASE[slot] / FONT[slot]).toBeCloseTo(1.4545, 4);
      expect(BASE[slot] / (FONT[slot] * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
      expect(BASE[slot] / (FONT[slot] * SCALE_145)).toBeGreaterThan(1); // 잘리지는 않는다
    });
  }

  it('★두 칸의 글자 크기·줄 높이가 **같다**★ — 갈리는 것은 폭과 줄 수다', () => {
    expect(BASE.deepComment).toBe(16);
    expect(BASE.disclaimerText).toBe(16);
    expect(FONT.deepComment).toBe(FONT.disclaimerText);
    // 앞 화면(`live-signals`)은 fs 12/11 · lh 18/16 으로 밑수가 1.5 / 1.4545 로
    // 갈렸다. 그 결론은 이 화면의 것이 아니다.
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

  it('두 칸의 계산이 각각 한 곳에 있다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      expect(code).toContain(
        `lineHeight: scaledLineHeight(BRIEFING_LINE_HEIGHTS.${slot}, fontScale)`,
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

  it('값을 StyleSheet 에 다시 적지 않았다 — 이 화면의 literal 줄 높이가 **0곳**이다', () => {
    const code = src(SCREEN);
    expect((code.match(/lineHeight: \d/g) ?? []).length).toBe(0);
  });

  it('★게이트가 두 칸 다 있다★ — 브리핑이 한 건 생성돼 있어야 뜬다', () => {
    const code = src(SCREEN);
    // 둘 다 `{!current ? <EmptyState …> : (<> … </>)}` 의 else 쪽이다.
    expect(code).toContain('{!current ? (');
    // 심층 카드 줄은 조건이 하나 더 있다 — 0건인 회엔 한 자리도 안 선다.
    expect(code).toContain('{current.deep.map((d) => (');
  });

  it('★§178 사유 줄은 이 파일 바깥이다★ — 공용 `EmptyState` 가 그린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('briefingFailNote(failErr)');
    expect(code).toContain('<EmptyState');
    // 이 회차는 `EmptyState` 를 한 줄도 안 건드렸다 — 건드리면 화면 열넷이 같이 바뀐다.
  });

  it('★`deepAction` 은 손대지 않았다★ — literal 줄 높이가 원래 0건이라 고칠 것이 없다', () => {
    const code = src(SCREEN);
    const decl = code.match(/\n {2}deepAction: \{[^{}]*\}/);
    expect(decl, 'deepAction 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(code).toContain('<Text style={styles.deepAction}>{d.action}</Text>');
  });
});

describe('⑺ 컴플라이언스 정본이 그대로다', () => {
  it('화면 면책 글귀가 한 글자도 안 바뀌었다', () => {
    const screen = screenDisclaimer();
    expect(screen).toContain(
      '본 브리핑은 회원 거래 데이터 기반 통계 정보로, 투자 자문이 아닙니다',
    );
    expect(screen).toContain('사용자 본인의 판단과 책임 하에 이루어져야 합니다');
  });

  it('화면에 「자동매매」·「수익보장」이 0건이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('자동매매');
    expect(code).not.toContain('수익을 보장');
    expect(code).not.toContain('수익보장');
  });
});
