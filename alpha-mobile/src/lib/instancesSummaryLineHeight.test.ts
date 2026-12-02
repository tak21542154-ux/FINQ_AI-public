import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCES_SUMMARY_LINE_HEIGHTS } from './instancesSummaryLineHeight';
import { deadInstanceLines } from './deadInstanceNotice';
import { liveOrderBlockedNames } from './liveOrderBlockedNotice';

/**
 * ★인스턴스 목록 맨 아래 요약 상자 둘이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 두 상자가 **실제로 서는가** — 문장을 짓는 함수가 빈 배열이 아닌 것을 돌려주는가.
 *      (안 서는 자리라면 고칠 결함이 0개다)
 *   ⑵ 고치기 전 줄 높이 비가 145% 에서 실제로 좁았는가(환산비 1.003).
 *   ⑶ 고친 뒤 네 배율에서 한글 줄상자(1.3)를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_145 = 1.45;
/** 두 자리의 글자 크기 — 둘 다 11 이다(`FontSize.xs`). */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/instances.tsx';

const SLOTS = ['deadSummaryText', 'noOrderSummaryText'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  deadSummaryText: 'deadSummaryTextLH',
  noOrderSummaryText: 'noOrderSummaryTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 요약 상자는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('연동 안 된 증권사 계좌가 있으면 「시작할 수 없는 계좌」 줄이 선다', () => {
    const lines = deadInstanceLines([{ name: 'IBKR 해외주식', broker_type: 'ibkr' }]);
    expect(lines.length).toBeGreaterThan(0);
    // ★이 문장이 짧지 않다는 것이 이 항목의 근거다★ 한 줄이면 고칠 결함이 0개다.
    //   실측 343자 — 320px·fs 11 에서 100% 9줄 · 145% 13줄이다.
    expect(lines[0].text.length).toBeGreaterThan(300);
  });

  it('국내 선물·옵션 계좌가 있으면 「주문이 전송되지 않는 계좌」 줄이 선다', () => {
    const names = liveOrderBlockedNames([
      { name: '국내선물 실전', broker_type: 'kis', asset_class: 'kr_futures' },
    ] as never);
    expect(names.length).toBeGreaterThan(0);
  });

  it('두 문장은 계좌 이름을 묶어 넣는다 — 계좌가 늘면 줄도 는다', () => {
    const lines = deadInstanceLines([
      { name: 'IBKR 해외주식', broker_type: 'ibkr' },
      { name: '둘째 계좌', broker_type: 'ibkr' },
    ]);
    expect(lines.length).toBe(1);
    expect(lines[0].names).toEqual(['IBKR 해외주식', '둘째 계좌']);
  });
});

describe('고치기 전 줄 높이는 145% 에서 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 145% 환산비가 1.01 아래로 떨어진다`, () => {
      const base = INSTANCES_SUMMARY_LINE_HEIGHTS[slot];
      const raw = base / (FONT_SIZE * SCALE_145);
      expect(raw).toBeLessThan(1.01);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    });
  }
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = INSTANCES_SUMMARY_LINE_HEIGHTS[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('instancesSummaryLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(INSTANCES_SUMMARY_LINE_HEIGHTS.${slot}, fontScale)`,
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
      // ★이름 경계를 봐야 한다★ `styles.deadSummary`·`styles.deadSummaryText` 처럼
      //   뒤에 글자가 붙은 이름까지 한 자리로 세면 수가 어긋난다.
      //   StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });
  }

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });
});
