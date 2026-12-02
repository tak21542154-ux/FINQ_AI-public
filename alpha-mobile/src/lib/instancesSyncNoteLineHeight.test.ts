import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCES_SYNC_NOTE_LINE_HEIGHTS } from './instancesSyncNoteLineHeight';
import { SYNC_NEVER_NOTE, syncStaleNote, aggregateSyncNote } from './syncFreshness';
import { sharedPaperAccountTotalNote } from './sharedPaperAccount';

/**
 * ★인스턴스 탭 카드 «밖» 안내 띠가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 세 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면
 *      비가 낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 145% 에서 실제로 좁았는가(환산비 1.066).
 *   ⑶ 고친 뒤 네 배율에서 한글 줄상자(1.3)를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — `FontSize.xs` 는 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/instances.tsx';
const SLOT = 'syncNoteText';
/** JSX 배선 이름. */
const WIRE = 'syncNoteTextLH';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('세 자리는 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  // 폭 295px·fs 11 실측(`.ai-team/measure-wrap-lines.py` · 안드로이드 `char`).
  // 문장은 **함수를 실제로 불러** 나온 것 그대로다 — 베껴 두면 함수가 바뀔 때
  // 이 시험이 거짓말을 하게 된다(§178).

  it('합계에서 뺀 계좌 줄은 배율 1 에 이미 2줄 · 145% 에 3줄이다', () => {
    //   64자 — 100% 2줄 · 115% 3 · 130% 3 → 145% 3줄
    const note = sharedPaperAccountTotalNote(2);
    expect(note).not.toBeNull();
    expect(note!.length).toBeGreaterThan(60);
    expect(note!).toContain('합계에서 뺐습니다');
  });

  it('탭 전체의 낡음 두 갈래는 배율 1 에 이미 2줄이다', () => {
    //   SYNC_NEVER_NOTE 68자 — 100% 2줄 · 115% 3 · 130% 3 → 145% 3줄
    //   syncStaleNote   50자 — 100% 2줄 ·           130% 2 → 145% 2줄(word 3)
    expect(SYNC_NEVER_NOTE.length).toBeGreaterThan(60);
    expect(SYNC_NEVER_NOTE).toContain('위 숫자는 받은 값이 아닙니다');

    const stale = syncStaleNote(12 * 60);
    expect(stale.length).toBeGreaterThan(40);
    expect(stale).toContain('그 뒤로 갱신이 오지 않았습니다');
  });

  it('「합계에 무엇이 섞였나」 줄은 배율 1 에 이미 3줄 · 145% 에 4줄이다', () => {
    //   97자 — 100% 3줄 · 115% 4 · 130% 4 → 145% 4줄
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [
        { status: 'running', lastSyncAt: 0 },
        { status: 'running', lastSyncAt: 1000 },
      ],
      nowSec: 100000,
    });
    expect(note).not.toBeNull();
    expect(note!.length).toBeGreaterThan(80);
    expect(note!).toContain('아래 자산군 배분에는');
  });
});

describe('고치기 전 줄 높이는 145% 에서 한글 줄상자보다 좁았다', () => {
  it('적어 둔 값 그대로면 145% 환산비가 1.07 아래로 떨어진다', () => {
    const raw = INSTANCES_SYNC_NOTE_LINE_HEIGHTS[SLOT] / (FONT_SIZE * SCALE_145);
    expect(raw).toBeLessThan(1.07);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
  });

  it('이웃 넷(lh 16)과 값이 다르다 — 한 이름으로 묶지 않은 근거다', () => {
    expect(INSTANCES_SYNC_NOTE_LINE_HEIGHTS[SLOT]).toBe(17);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  const base = INSTANCES_SYNC_NOTE_LINE_HEIGHTS[SLOT];

  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
      expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('useWindowDimensions,');
    expect(code).toContain('instancesSyncNoteLineHeight');
  });

  it('줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    expect(src(SCREEN)).toContain(
      `lineHeight: scaledLineHeight(INSTANCES_SYNC_NOTE_LINE_HEIGHTS.${SLOT}, fontScale)`,
    );
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain(`style={styles.${SLOT}}`);
    expect(code).not.toContain(`? styles.${SLOT} :`);
    expect(code).not.toContain(`: styles.${SLOT}}`);
  });

  it('세 자리 전부에 배선 이름이 붙어 있다', () => {
    const code = src(SCREEN);
    // ★이름 경계를 봐야 한다★ `styles.syncNoteText` 옆에 상자 `styles.syncNoteBox` 가
    //   있다. StyleSheet 선언에는 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
    const uses = (code.match(new RegExp(String.raw`styles\.${SLOT}(?![A-Za-z0-9_])`, 'g')) ?? [])
      .length;
    expect(uses).toBe(3);
    const arrays =
      code.match(new RegExp(String.raw`\[styles\.${SLOT}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
    expect(arrays.length).toBe(uses);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('세 자리가 그리는 값은 종전 그대로다 — 문구를 한 글자도 안 바꿨다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{sharedPaperNote}');
    expect(code).toContain('{freshness.note}');
    expect(code).toContain('{aggregateNote}');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const decl = code.match(new RegExp(String.raw`\n  ${SLOT}: \{[^}]*\}`));
    expect(decl, `${SLOT} 선언을 못 찾았다`).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    // 상자는 손대지 않았다 — 폭·테두리가 바뀌면 위 줄 수 실측이 거짓이 된다.
    expect(code).toMatch(/\n {2}syncNoteBox: \{[\s\S]*?borderLeftWidth: 3,/);
  });

  it('이웃 아홉 배선은 이 조각이 안 건드렸다 — 그쪽이 그대로 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.deadSummaryText');
    expect(code).toContain('INSTANCES_SUMMARY_LINE_HEIGHTS.noOrderSummaryText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.deadText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.noOrderText');
    expect(code).toContain('INSTANCES_CARD_NOTICE_LINE_HEIGHTS.botText');
    expect(code).toContain('INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersMuted');
    expect(code).toContain('INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersWarn');
    expect(code).toContain('INSTANCES_CARD_STATE_LINE_HEIGHTS.sysStopText');
    expect(code).toContain('INSTANCES_CARD_STATE_LINE_HEIGHTS.instSyncNoteText');
  });

  it('`linkNoteText` 도 닫혔다 — 이 화면의 StyleSheet 에 literal 줄 높이가 0곳이다', () => {
    // ★앞 회차에는 이 시험이 「아직 literal 이다」를 못 박고 있었다★ 두 사용 자리의
    //   폭이 300px·320px 로 갈려 다음 조각으로 미뤄 둔 자리였고,
    //   `instancesLinkNoteLineHeight` 가 그것을 닫았다 — 뒤집어 못 박는다.
    const code = src(SCREEN);
    expect(code).toContain('INSTANCES_LINK_NOTE_LINE_HEIGHTS.linkNoteText');
    expect((code.match(/^\s*lineHeight: \d/gm) ?? []).length).toBe(0);
  });
});
