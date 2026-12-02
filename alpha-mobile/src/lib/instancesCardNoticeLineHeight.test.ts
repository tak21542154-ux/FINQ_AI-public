import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCES_CARD_NOTICE_LINE_HEIGHTS } from './instancesCardNoticeLineHeight';
import { deadInstanceNotice } from './deadInstanceNotice';
import { liveOrderBlockedNotice } from './liveOrderBlockedNotice';
import { instanceBotRowNote } from './instanceBotRowNote';

/**
 * ★계좌 카드 «안»의 고지 띠 셋이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 세 띠가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면
 *      비가 낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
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
/** 세 자리의 글자 크기 — 셋 다 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/instances.tsx';

const SLOTS = ['deadText', 'noOrderText', 'botText'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  deadText: 'deadTextLH',
  noOrderText: 'noOrderTextLH',
  botText: 'botTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('세 띠는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('연동 안 된 증권사 계좌면 ⛔ 띠가 서고, 그 문장은 한 줄이 아니다', () => {
    // ★가장 긴 갈래와 가장 짧은 갈래를 둘 다 못 박는다★ 폭 294px·fs 11 실측으로
    //   `nxt`(353자) 100% 10줄 → 145% 15줄 · `kb`(279자) 8줄 → 12줄이었다.
    const longest = deadInstanceNotice({ broker_type: 'nxt' });
    expect(longest).not.toBeNull();
    expect(longest!.text.length).toBeGreaterThan(340);
    const shortest = deadInstanceNotice({ broker_type: 'kb' });
    expect(shortest).not.toBeNull();
    expect(shortest!.text.length).toBeGreaterThan(250);
  });

  it('국내 선물·옵션 계좌면 ⚠ 띠가 서고, 그 문장은 한 줄이 아니다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const n = liveOrderBlockedNotice({ asset_class: ac });
      expect(n, ac).not.toBeNull();
      // 실측 140자 — 294px·fs 11 에서 100% 4줄 · 145% 6줄이다.
      expect(n!.text.length).toBeGreaterThan(120);
    }
  });

  it('계좌를 멈췄는데 봇이 도는 계좌면 ⛔ 띠가 서고, 그 문장은 한 줄이 아니다', () => {
    for (const st of ['stopped', 'paused']) {
      const b = instanceBotRowNote({ running: true } as never, st);
      expect(b?.text, st).toBeTruthy();
      // 실측 146~148자 — 294px·fs 11 에서 100% 4줄 · 145% 6줄이다.
      expect(b!.text!.length).toBeGreaterThan(130);
    }
  });

  it('봇이 계좌와 어긋나지 않은 회에는 띠를 아예 안 세운다 — 없는 말을 하지 않는다', () => {
    expect(instanceBotRowNote({ running: true } as never, 'running')?.text).toBeNull();
    expect(instanceBotRowNote(null, 'stopped')).toBeNull();
  });
});

describe('고치기 전 줄 높이는 145% 에서 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 145% 환산비가 1.01 아래로 떨어진다`, () => {
      const raw = INSTANCES_CARD_NOTICE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeLessThan(1.01);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    });
  }
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = INSTANCES_CARD_NOTICE_LINE_HEIGHTS[slot];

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
    expect(code).toContain('instancesCardNoticeLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(INSTANCES_CARD_NOTICE_LINE_HEIGHTS.${slot}, fontScale)`,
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
      // ★이름 경계를 봐야 한다★ `styles.botText`·`styles.botTextAlert` 처럼 뒤에
      //   글자가 붙은 이름까지 한 자리로 세면 수가 어긋난다.
      //   StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      // ★`botText` 는 배열에 색 갈래(`botTextAlert`)가 하나 더 끼어 있다★ 그래서
      //   「[styles.X, wire]」 가 아니라 **같은 배열 안에 배선이 있는가**를 본다.
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('요약 상자 둘은 이 파일이 안 건드렸다 — 그쪽 배선이 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.deadSummaryText');
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.noOrderSummaryText');
  });
});
