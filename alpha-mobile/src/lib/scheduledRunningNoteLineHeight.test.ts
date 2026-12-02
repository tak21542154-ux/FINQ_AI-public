import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS } from './scheduledRunningNoteLineHeight';
import { SCHEDULED_ROW_NOTICE_LINE_HEIGHTS } from './scheduledRowNoticeLineHeight';
import { nxtVenueNote } from './nxtVenueNote';

/**
 * ★큰글씨 고객의 예약매매 「진행중」 탭에서 「지금 무엇이 되고 있나」 세 줄이 붙는다★
 *
 * 앞 조각(`scheduledRowNoticeLineHeight`)이 고친 셋은 **못 하고 있는 일**이고,
 * 이 셋은 그 반대편이다 — 경고 상자도 안 씌운 흐린 줄이라 붙으면 그냥 안 읽힌다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 세 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀를
 *      **실제 판정 함수·화면 소스**에서 받아 길이로 못 박는다.
 *   ⑶ **그 세 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/(tabs)/scheduled.tsx';
/** 세 자리 — 키 · 그 문장의 `fontSize` · StyleSheet 이름 · JSX 배선 이름. */
const SITES = [
  { key: 'waitBanner', fontSize: 11, style: 'waitText', wire: 'waitTextLH' },
  { key: 'sumNote', fontSize: 11, style: 'sumNote', wire: 'sumNoteLH' },
  { key: 'nxtOk', fontSize: 11, style: 'nxtOkText', wire: 'nxtOkLH' },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('「되고 있는 일」 세 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 셋이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS).toEqual({
      waitBanner: 16,
      sumNote: 16,
      nxtOk: 16,
    });
  });

  it('배율 1(기본)에서는 셋 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 셋 다 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    for (const s of SITES) {
      const ratio = SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
      expect(ratio, s.key).toBeGreaterThanOrEqual(1);
      expect(ratio, s.key).toBeLessThan(1.01);
    }
  });

  it('112% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.waitBanner;
    expect(lh / (11 * 1.1)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (11 * 1.15)).toBeLessThan(KO_MIN_RATIO);
  });

  it('`nxtOk` 는 같은 삼항의 경고 갈래와 같은 수다 — 한 줄 건너 줄 높이가 갈리지 않는다', () => {
    expect(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.nxtOk).toBe(
      SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.noLiveOrder,
    );
  });

  it('배율만큼 키우면 셋 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
      expect(scaledLineHeight(lh, 0.85), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 안쪽 폭이 **셋 다 다르다**(섞지 않는다) ::
   *   ⓐ `waitBanner` **286px**(360 − margin 12×2 − 테두리 1×2 − padding 12×2
   *      − 아이콘 16 − gap 8) · ⓑ `sumNote` **295px**(360 − Card margin 16×2
   *      − hairline − Card padding 16×2) · ⓒ `nxtOk` **312px**(`itemCard` 직속).
   * 145%(fs 15.95)에서 한 줄에 들어가는 한글은 286px ≈ 17자 · 295px ≈ 18자 ·
   * 312px ≈ 19자다 — 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_286_145 = 17;
  const KO_PER_LINE_295_145 = 18;
  const KO_PER_LINE_312_145 = 19;

  it('감시중 대기 배너는 100% 에서도 두 줄이다 — 「왜 아무 일도 안 일어나나」 를 말하는 자리다', () => {
    const code = src(SCREEN);
    const tail = '다음 장 시작 후 진입 조건이 충족되면 자동으로 매수됩니다.';
    expect(code).toContain(tail);
    // 「감시중 3건 · 」(8자) + 위 꼬리 = 42자 · 286px 에서 100%~145% 내내 2줄.
    expect(`감시중 3건 · ${tail}`.length).toBeGreaterThan(KO_PER_LINE_286_145);
  });

  it('합계 단서는 115% 부터 두 줄이다 — [총 투입] 이 왜 작은지 답하는 한 줄이다', () => {
    const code = src('src/lib/scheduledRunSummary.ts');
    const tail = '계약 수·잔고 비율로 등록해 금액 합계에 넣지 않았습니다';
    expect(code).toContain(tail);
    // 「외 3건 — 」(7자) + 위 꼬리 = 38자 · 295px 에서 100% 1줄 · 115%부터 2줄.
    expect(`외 3건 — ${tail}`.length).toBeGreaterThan(KO_PER_LINE_295_145);
  });

  it('✓ NXT 회원 확인 줄도 두 줄이다 — 15:30 이후에도 주문이 나간다는 말이다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'nxt',
      brokerType: 'kis',
      members: ['kis'],
      label: (id) => (id === 'kis' ? '한국투자증권' : id),
    });
    expect(note?.tone).toBe('ok');
    expect(note?.text ?? '').toContain('08:00~20:00');
    // 45자 · 312px 에서 100% 부터 2줄.
    expect((note?.text ?? '').length).toBeGreaterThan(KO_PER_LINE_312_145);
  });

  it('가장 짧은 이름표 회도 145% 에서는 두 줄이다 — 한 줄뿐인 회가 없다', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'nxt',
      brokerType: 'kiwoom',
      members: ['kiwoom'],
      label: (id) => (id === 'kiwoom' ? '키움증권' : id),
    });
    expect(note?.tone).toBe('ok');
    // 43자 — 312px 에서 100% 1줄이지만 115% 부터 2줄이다.
    expect((note?.text ?? '').length).toBeGreaterThan(KO_PER_LINE_312_145);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledRunningNoteLineHeight');
  });

  it('세 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      // ★선언이 한 줄짜리다★ 들여쓰기 두 칸으로 시작해 그 줄 끝까지만 본다.
      const decl = new RegExp(`^ {2}${s.style}: \{[^\n]*$`, 'm');
      const hit = code.match(decl);
      expect(hit, s.style).not.toBeNull();
      expect(hit![0], s.style).not.toContain('lineHeight');
    }
  });

  it('배선을 안 탄 단독 사용이 한 곳도 없다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.style).not.toContain(`style={styles.${s.style}}`);
    }
  });

  it('앞 조각이 고친 세 줄 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(SCREEN);
    for (const k of ['buyHalted', 'noLiveOrder', 'deadRow']) {
      expect(code, k).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.${k}, fontScale)`,
      );
    }
    expect((code.match(/styles\.noLiveOrderText, noLiveOrderLH/g) ?? []).length).toBe(3);
  });
});
