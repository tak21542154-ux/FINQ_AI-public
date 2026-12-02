import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCES_CARD_STATE_LINE_HEIGHTS } from './instancesCardStateLineHeight';
import { SYNC_NEVER_NOTE, syncStaleNote } from './syncFreshness';
import { mockPersistedAssetNote } from './mockPersistedAsset';

/**
 * ★계좌 카드 안에 남아 있던 마지막 두 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 두 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면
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
/** 두 자리의 글자 크기 — 둘 다 11 이다(`FontSize.xs` 도 11). */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/instances.tsx';

const SLOTS = ['sysStopText', 'instSyncNoteText'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  sysStopText: 'sysStopTextLH',
  instSyncNoteText: 'instSyncNoteTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('두 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('「지금 값이 아니다」 세 갈래는 한 줄이 아니다 — 273px 에서 배율 1 에 이미 2~3줄이다', () => {
    // 폭 273px·fs 11 실측(`measure-wrap-lines.py` · 안드로이드 `char`) ::
    //   SYNC_NEVER_NOTE 68자 — 100% 3줄 → 145% 4줄
    //   syncStaleNote  50자 — 100% 2줄 → 145% 3줄
    //   mockPersistedAssetNote 78자 — 100% 3줄 → 145% 4줄
    expect(SYNC_NEVER_NOTE.length).toBeGreaterThan(60);
    expect(SYNC_NEVER_NOTE).toContain('받은 값이 아닙니다');

    const stale = syncStaleNote(12 * 60);
    expect(stale.length).toBeGreaterThan(40);
    expect(stale).toContain('그 뒤로 갱신이 오지 않았습니다');

    const mock = mockPersistedAssetNote('2026-09-28T14:03:00+09:00');
    expect(mock.length).toBeGreaterThan(60);
    expect(mock).toContain('지금 값이 아닙니다');
  });

  it('「⚠ 고객님이 멈춘 것이 아닙니다」는 배율 1 에 이미 여섯 줄을 넘는다', () => {
    // ★문장을 폰이 짓지 않는다★ 서버가 준 `inst.stop_notice` 를 그대로 띄운다
    //   (`instance_manager.instance_stop_notice`). 그래서 여기서는 글자 수를 못 박지
    //   않고, 화면이 **그 값을 그대로 그리는가**만 본다 — 문장을 폰에 베껴 두면
    //   백엔드가 고칠 때 이 시험이 거짓말을 하게 된다(§178).
    // 폭 294px·fs 11 실측(`⚠ ` 포함 · 안드로이드 `char`) ::
    //   market_closed·전략 2건 300자 — 100% 8줄 · 115% 10 · 130% 10 → 145% 12줄
    //   runtime_lost ·전략 2건 234자 — 100% 6줄 · 115%  8 · 130%  8 → 145% 10줄
    //   모르는 사유           96자 — 100% 3줄 ·            130%  3 → 145%  4줄
    const code = src(SCREEN);
    expect(code).toContain('⚠ {inst.stop_notice}');
  });
});

describe('고치기 전 줄 높이는 145% 에서 한글 줄상자보다 좁았다', () => {
  for (const slot of SLOTS) {
    it(`${slot} — 적어 둔 값 그대로면 145% 환산비가 1.01 아래로 떨어진다`, () => {
      const raw = INSTANCES_CARD_STATE_LINE_HEIGHTS[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeLessThan(1.01);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    });
  }
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of SLOTS) {
    const base = INSTANCES_CARD_STATE_LINE_HEIGHTS[slot];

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
    expect(code).toContain('instancesCardStateLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(SCREEN)).toContain(
        `lineHeight: scaledLineHeight(INSTANCES_CARD_STATE_LINE_HEIGHTS.${slot}, fontScale)`,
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
      // ★이름 경계를 봐야 한다★ `styles.sysStopText` 옆에 `sysStop` 이,
      //   `styles.instSyncNoteText` 옆에 `instSyncNote` 가 있다. StyleSheet 선언에는
      //   `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBeGreaterThan(0);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('두 자리가 서로 다른 배선을 탄다 — 폭이 21px 갈려 합치지 않았다', () => {
    const code = src(SCREEN);
    const stopUses = (code.match(/styles\.sysStopText(?![A-Za-z0-9_])/g) ?? []).length;
    const syncUses = (code.match(/styles\.instSyncNoteText(?![A-Za-z0-9_])/g) ?? []).length;
    // 정지 사유는 한 자리 · 「지금 값이 아니다」는 두 자리(`cardSyncNote`·`mockAssetNote`).
    expect(stopUses).toBe(1);
    expect(syncUses).toBe(2);
    expect(code).toContain('{cardSyncNote}');
    expect(code).toContain('{mockAssetNote}');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const slot of SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('이웃 일곱 배선은 이 조각이 안 건드렸다 — 그쪽이 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.deadSummaryText');
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.noOrderSummaryText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.deadText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.noOrderText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.botText');
    expect(code).toContain('INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersMuted');
    expect(code).toContain('INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersWarn');
  });

  it('카드 이름·메타 줄에는 손대지 않았다 — 거기는 `lineHeight` 가 없어 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    for (const name of ['instName', 'instMeta']) {
      const decl = code.match(new RegExp(String.raw`\n  ${name}: \{[^}]*\}`));
      expect(decl, `${name} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('카드 «밖» 다음 조각이 이쪽 두 배선을 안 끌고 갔다', () => {
    const code = src(SCREEN);
    // `syncNoteText`(lh 17 · 비 1.5455)는 뒤 조각이 `lib/instancesSyncNoteLineHeight` 로 내보냈다 —
    //   그쪽은 **다른 이름**을 타므로, 두 이름이 나란히 서 있는 것이 이 조각의 배선이
    //   딸려 가지 않았다는 증거다.
    expect(code).toContain('INSTANCES_SYNC_NOTE_LINE_HEIGHTS.syncNoteText');
    expect(code).toContain('INSTANCES_CARD_STATE_LINE_HEIGHTS.sysStopText');
    expect(code).toContain('INSTANCES_CARD_STATE_LINE_HEIGHTS.instSyncNoteText');
    // ★`linkNoteText` 도 닫혔다★ 앞 회차에는 「아직 literal 이다」를 못 박고 있었다 —
    //   두 사용 자리의 폭이 300px·320px 로 갈려 미뤄 둔 자리였고
    //   `lib/instancesLinkNoteLineHeight` 가 닫았다. 그쪽도 **다른 이름**을 탄다.
    expect(code).toContain('INSTANCES_LINK_NOTE_LINE_HEIGHTS.linkNoteText');
    expect((code.match(/^\s*lineHeight: \d/gm) ?? []).length).toBe(0);
  });
});
