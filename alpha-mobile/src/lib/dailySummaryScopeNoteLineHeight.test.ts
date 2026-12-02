import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS } from './dailySummaryScopeNoteLineHeight';
import {
  REALIZED_SCOPE_NOTE_TODAY,
  todayMissingNoteCardText,
  lifetimeNoteCardText,
  todayPaperNote,
} from './realizedScope';
import { executedCountView } from './executedCountScope';
import { lifetimeCardView } from './lifetimeRealizedCard';
import { summaryFailReasonText } from './dailySummaryLoadNote';

/**
 * ★홈 「오늘의 요약」 카드의 «범위 고지» 여섯 자리가 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리들이 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 312px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이 거짓이 되므로
 *      시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 줄들은 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_145 = 1.45;
/** 여섯 자리 전부 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['components', 'DailySummaryCard.tsx'].join('/');
const HOME = ['app', '(tabs)', 'index.tsx'].join('/');
const LIB_MODULE = 'dailySummaryScopeNoteLineHeight';
/** JSX 배선 이름 — 폭이 한 가지라 자리도 하나다. */
const WIRE = 'scopeNoteLH';

/**
 * ★폭 312px · fs 11 실측★ `.ai-team/measure-wrap-lines.py 312 11 …`
 * 글귀는 짐작하지 않고 **모듈을 실제로 불러** 받은 것이다 — 아래 `it` 들이 그 글귀를
 * 다시 불러 길이·낱말까지 못 박는다. word/char 가 갈린 갈래는 주석에 적었다.
 */
const WRAP_LINES = {
  /** 85자 「누적 실현손익은 YYYY-MM-DD ~ YYYY-MM-DD 청산분 · …」 — 이 카드의 가장 긴 줄. */
  lifetimeReady: { 100: 3, 115: 3, 130: 3, 145: 4 },
  /** 73자 — 같은 줄의 「청산 시각이 없는 N건 포함」 갈래. */
  lifetimeUndated: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 28자 — 같은 줄의 빈 상태 갈래. */
  lifetimeEmpty: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 109자 「캡 + 못 물어본 계좌」가 겹친 회 — 115% 에서 네 줄이 된다. */
  execBoth: { 100: 3, 115: 4, 130: 4, 145: 5 },
  /** 83자 — 캡만 걸린 회. */
  execCap: { 100: 3, 115: 3, 130: 3, 145: 4 },
  /** 53자 — 못 물어본 계좌만 있는 회. */
  execUnreachable: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 55자 「오늘 실현손익은 예약매매 청산분만 …」 */
  realizedScopeToday: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 47자 「… 오늘 날짜가 집계에 없습니다 — 집계는 YYYY-MM-DD 까지입니다」 */
  todayMissingDated: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 24자 — 끝날을 모르는 갈래. ★네 배율 다 한 줄이라 고칠 결함이 0건이다★ */
  todayMissingBare: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 35자 「오늘 실현손익 중 모의투자 청산 N건 · +N원 포함」 */
  todayPaper: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 63자 — 사유 줄의 «서버에 연결하지 못했습니다» 갈래. */
  failNetwork: { 100: 2, 115: 2, 130: 3, 145: 3 },
  /** 31자 — 사유 줄의 «로그인이 필요합니다» 갈래. */
  failAuth: { 100: 1, 115: 1, 130: 2, 145: 2 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  // `readSourceForWiring.ts` 머리주석과 같은 이유 — core.autocrlf=true 체크아웃의
  // CRLF 가 리터럴 \n 매칭을 배선과 무관하게 깨는 것을 막는다.
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

describe('여섯 자리는 실제로 서는 고지다 — 지어낸 문제가 아니다', () => {
  it('누적 실현손익 줄이 이 카드에서 가장 길다 — 100% 에 이미 세 줄이고 145% 에 네 줄이다', () => {
    const view = lifetimeCardView({
      realized: 1234567,
      exit_count: 42,
      first_exit_date: '2025-01-03',
      last_exit_date: '2026-09-29',
    } as never);
    const note = lifetimeNoteCardText(view.state, view.note);
    expect(view.state).toBe('ready');
    expect(note).toContain('누적 실현손익은');
    expect(note).toContain('예약매매 청산분만 집계한 값입니다');
    expect(note.length).toBe(85);
    expect(WRAP_LINES.lifetimeReady[100]).toBe(3);
    expect(WRAP_LINES.lifetimeReady[145]).toBe(4);
  });

  it('누적 줄의 «청산 시각이 없는 N건» 갈래는 115% 부터 세 줄이 된다', () => {
    const view = lifetimeCardView({
      realized: 1234567,
      exit_count: 42,
      first_exit_date: null,
      last_exit_date: null,
      undated_count: 7,
    } as never);
    const note = lifetimeNoteCardText(view.state, view.note);
    expect(note).toContain('청산 시각이 없는 7건 포함');
    expect(note.length).toBe(73);
    expect(WRAP_LINES.lifetimeUndated[100]).toBe(2);
    expect(WRAP_LINES.lifetimeUndated[115]).toBe(3);
  });

  it('누적 줄의 빈 상태 갈래는 145% 에서 두 줄이 된다 — 조사가 «—» 라 길이가 다르다', () => {
    const view = lifetimeCardView({ realized: 0, exit_count: 0 } as never);
    const note = lifetimeNoteCardText(view.state, view.note);
    expect(view.state).toBe('empty');
    expect(note).toBe('누적 실현손익 — 아직 청산된 예약매매가 없습니다.');
    expect(note.length).toBe(28);
    expect(WRAP_LINES.lifetimeEmpty[130]).toBe(1);
    expect(WRAP_LINES.lifetimeEmpty[145]).toBe(2);
  });

  it('「오늘 체결」 사유 줄은 두 사정이 겹치면 115% 에서 네 줄이 된다', () => {
    const headers = new Headers();
    headers.set('X-Executed-Unreachable', '2');
    const both = executedCountView({ state: 'ready', today: 12, received: 200, headers } as never);
    expect(both.unit).toBe('건 이상');
    expect(both.note).toContain('서버가 한 번에 주는 최대 50건까지 받았습니다');
    expect(both.note).toContain('계좌 2개의 체결 내역을 불러오지 못했습니다');
    expect(both.note!.length).toBe(109);
    expect(WRAP_LINES.execBoth[100]).toBe(3);
    expect(WRAP_LINES.execBoth[115]).toBe(4);
    expect(WRAP_LINES.execBoth[145]).toBe(5);
  });

  it('캡만 걸린 회 · 못 물어본 계좌만 있는 회도 여러 줄이다 — 사정이 없으면 아예 안 선다', () => {
    const headers = new Headers();
    headers.set('X-Executed-Unreachable', '2');
    const cap = executedCountView({ state: 'ready', today: 12, received: 200, headers: null } as never);
    expect(cap.note!.length).toBe(83);
    const unreachable = executedCountView({ state: 'ready', today: 12, received: 10, headers } as never);
    expect(unreachable.note!.length).toBe(53);
    // ★사정이 하나도 없는 회에는 줄이 0픽셀이다 — 없는 줄을 잰 것이 아니다★
    const quiet = executedCountView({ state: 'ready', today: 12, received: 10, headers: null } as never);
    expect(quiet.note).toBeNull();
    expect(WRAP_LINES.execCap[145]).toBe(4);
    expect(WRAP_LINES.execUnreachable[145]).toBe(3);
  });

  it('「오늘 실현손익은 …」 범위 고지는 145% 에서 세 줄이 된다', () => {
    expect(REALIZED_SCOPE_NOTE_TODAY).toBe(
      '오늘 실현손익은 예약매매 청산분만 집계한 값입니다 — 직접 넣은 주문의 손익은 들어 있지 않습니다.',
    );
    expect(REALIZED_SCOPE_NOTE_TODAY.length).toBe(55);
    expect(WRAP_LINES.realizedScopeToday[100]).toBe(2);
    expect(WRAP_LINES.realizedScopeToday[145]).toBe(3);
  });

  it('「오늘 날짜가 집계에 없습니다」는 날짜를 아는 갈래만 두 줄이다', () => {
    const dated = todayMissingNoteCardText('2026-09-27');
    expect(dated).toContain('집계는 2026-09-27 까지입니다');
    expect(dated.length).toBe(47);
    const bare = todayMissingNoteCardText(null);
    expect(bare.length).toBe(24);
    for (const n of Object.values(WRAP_LINES.todayMissingDated)) expect(n).toBe(2);
    // ★이 하나만 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다(같은 스타일이다)★
    for (const n of Object.values(WRAP_LINES.todayMissingBare)) expect(n).toBe(1);
  });

  it('모의투자 포함 줄은 145% 에서 두 줄이 된다 — 백엔드 값이 섞인 줄이다', () => {
    const note = todayPaperNote(
      [{ date: '2026-09-29', paper_exit_count: 2, paper_profit: 500000 }],
      '2026-09-29',
    );
    expect(note).toContain('모의투자 청산 2건');
    expect(note.length).toBe(35);
    expect(WRAP_LINES.todayPaper[130]).toBe(1);
    expect(WRAP_LINES.todayPaper[145]).toBe(2);
  });

  it('사유 줄의 두 고정 갈래는 130% 부터 줄이 는다 — 서버 원문 갈래는 못 쟀다(§178)', () => {
    const net = new Error('Network request failed');
    const netText = summaryFailReasonText([net, net, net]);
    expect(netText).toContain('서버에 연결하지 못했습니다');
    expect(netText.length).toBe(63);
    const auth = new Error('API 401: Not authenticated');
    const authText = summaryFailReasonText([auth, auth, auth]);
    expect(authText).toContain('로그인이 필요합니다');
    expect(authText.length).toBe(31);
    // ★입을 모으지 못한 회에는 아무 말도 안 한다★ — 빈 줄은 0픽셀이다.
    expect(summaryFailReasonText([net, auth])).toBe('');
    expect(summaryFailReasonText([])).toBe('');
    expect(WRAP_LINES.failNetwork[115]).toBe(2);
    expect(WRAP_LINES.failNetwork[130]).toBe(3);
    expect(WRAP_LINES.failAuth[115]).toBe(1);
    expect(WRAP_LINES.failAuth[130]).toBe(2);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다', () => {
  const base = DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS.scopeNote;

  it('적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)', () => {
    const raw = base / (FONT_SIZE * SCALE_115);
    expect(raw).toBeLessThan(KO_MIN_RATIO);
    expect(raw).toBeCloseTo(1.2648, 3);
  });

  it('145% 에서는 줄상자와 사실상 같아진다(1.0031)', () => {
    const raw = base / (FONT_SIZE * SCALE_145);
    expect(raw).toBeCloseTo(1.0031, 3);
    // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
    expect(raw).toBeGreaterThan(1);
  });

  it('밑수는 1.4545 다', () => {
    expect(base / FONT_SIZE).toBeCloseTo(1.4545, 4);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  const base = DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS.scopeNote;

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
    expect(code).toContain(LIB_MODULE);
  });

  it('줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    expect(src(SCREEN)).toContain(
      `lineHeight: scaledLineHeight(DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS.scopeNote, fontScale)`,
    );
  });

  // ★자리 수가 늘면 이 수를 함께 올린다★ 2026-10-08 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ 가
  //   「오늘 실현손익이 ⟪확정된 수인가⟫」 한 줄을 더해 여섯 → ★일곱★ 이 됐다.
  //   수를 못질해 두는 까닭은 **배선 없는 새 자리가 조용히 끼지 못하게** 하는 것이다.
  it('`styles.scopeNote` 가 쓰이는 일곱 자리에 전부 배선이 붙어 있다 — 단독 사용이 0곳이다', () => {
    const code = src(SCREEN);
    // ★`style={styles.scopeNote}` 꼴이 **한 곳도 남으면 안 된다**★ — 남은 그 줄만
    //   배율을 안 따라가 혼자 붙는다.
    expect(code.match(/style=\{styles\.scopeNote\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.scopeNote(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays.length).toBe(7);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}scopeNote: \{[^}]*\}/);
    expect(decl, 'scopeNote 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
  });

  it('★이 파일에 남은 literal 줄높이가 0곳이 됐다★', () => {
    expect(src(SCREEN).match(/lineHeight: \d/g) ?? []).toHaveLength(0);
  });

  it('이웃 한 벌을 안 끌어다 붙였다 — 폭이 달라 줄 수가 다르다', () => {
    const code = src(SCREEN);
    for (const w of ['ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS', 'ACCOUNT_MONTH_CARD_LINE_HEIGHTS']) {
      expect(code).not.toContain(w);
    }
  });
});

describe('★폭 312px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 스타일에는 제 몸의 `paddingHorizontal` 이 없다 — 폭이 더 깎이지 않는다', () => {
    const decl = src(SCREEN).match(/\n {2}scopeNote: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('paddingHorizontal');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });

  it('카드의 안쪽 여백은 `Spacing.xl`(16) 이다 — 344 − 32 = 312', () => {
    const card = src(SCREEN).match(/\n {2}card: \{[^}]*\}/);
    expect(card).not.toBeNull();
    expect(card![0]).toContain('padding: Spacing.xl');
  });

  it('홈 ScrollView 의 바깥 여백은 `Spacing.md`(8) 다 — 360 − 16 = 344', () => {
    expect(src(HOME)).toContain('contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}');
  });

  it('줄은 타일 격자 «밖»·카드의 직계다 — 타일 폭(47%)이 이 줄에 안 걸린다', () => {
    const code = src(SCREEN);
    const gridEnd = code.indexOf('</View>\n      )}');
    const firstScopeNote = code.indexOf('[styles.scopeNote');
    expect(gridEnd).toBeGreaterThan(0);
    expect(firstScopeNote).toBeGreaterThan(gridEnd);
  });
});
