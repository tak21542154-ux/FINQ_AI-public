import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  REALIZED_SCOPE_NOTE,
  REALIZED_SCOPE_NOTE_TODAY,
  REALIZED_TODAY_MISSING_NOTE,
  REALIZED_TODAY_MISSING_NOTE_CARD,
  shouldShowRealizedScopeNote,
  shouldShowTodayMissingNote,
  todayRealizedProfit,
  realizedCoverageEndDate,
  todayMissingNoteCardText,
  lifetimeNoteCardText,
  realizedCoverageRange,
  coverageRangeText,
  kstTodayIso,
  monthStartKey,
  daysToCoverMonth,
  monthToDateRealized,
  todayPaperNote,
  TODAY_PAPER_NOTE_HEAD,
  windowPaperNote,
  monthPaperNote,
  MONTH_PAPER_NOTE_HEAD,
  WINDOW_PAPER_NOTE_HEAD,
  todayUnconfirmedNote,
  windowUnconfirmedNote,
  monthUnconfirmedNote,
} from './realizedScope';

describe('REALIZED_SCOPE_NOTE', () => {
  it('데스크톱 수익현황 탭과 한 글자도 다르지 않다', () => {
    // alpha-desktop/src/lib/realizedProfitSummary.ts 의 REALIZED_SCOPE_NOTE 사본.
    // 두 화면이 같은 엔드포인트의 같은 숫자를 보여주므로 문구가 갈리면 안 된다.
    expect(REALIZED_SCOPE_NOTE).toBe(
      '예약매매 청산분만 집계한 값입니다 — 직접 넣은 주문의 손익은 들어 있지 않습니다.',
    );
  });

  it('무엇이 빠졌는지를 말한다 — 범위만 말하고 끝내지 않는다', () => {
    expect(REALIZED_SCOPE_NOTE).toContain('예약매매 청산분만');
    expect(REALIZED_SCOPE_NOTE).toContain('직접 넣은 주문의 손익은 들어 있지 않습니다');
  });

  it('컴플라이언스 금칙어를 쓰지 않는다', () => {
    for (const banned of ['자동매매', '수익보장', '보장', '투자자문', '일임']) {
      expect(REALIZED_SCOPE_NOTE).not.toContain(banned);
      expect(REALIZED_SCOPE_NOTE_TODAY).not.toContain(banned);
    }
  });
});

describe('REALIZED_SCOPE_NOTE_TODAY', () => {
  it('타일이 여럿인 자리에서는 어느 숫자를 두고 하는 말인지 밝힌다', () => {
    expect(REALIZED_SCOPE_NOTE_TODAY.startsWith('오늘 실현손익은 ')).toBe(true);
  });

  it('본문은 데스크톱 문구를 그대로 담는다', () => {
    expect(REALIZED_SCOPE_NOTE_TODAY).toContain(REALIZED_SCOPE_NOTE);
  });
});

describe('shouldShowRealizedScopeNote', () => {
  it('불러오는 중에는 붙이지 않는다 — 아직 화면에 숫자가 없다', () => {
    expect(shouldShowRealizedScopeNote('loading', true)).toBe(false);
    expect(shouldShowRealizedScopeNote('loading', false)).toBe(false);
  });

  it('못 받았으면 붙이지 않는다 — 없는 집계를 있는 것처럼 말하지 않는다', () => {
    expect(shouldShowRealizedScopeNote('error', true)).toBe(false);
    expect(shouldShowRealizedScopeNote('error', false)).toBe(false);
  });

  it('받았어도 그릴 숫자가 없으면 붙이지 않는다', () => {
    expect(shouldShowRealizedScopeNote('ready', false)).toBe(false);
  });

  it('숫자를 그리고 있으면 붙인다', () => {
    expect(shouldShowRealizedScopeNote('ready', true)).toBe(true);
  });

  it('0 원도 집계 결과다 — 고지가 붙는다', () => {
    const todayProfit = 0;
    expect(shouldShowRealizedScopeNote('ready', todayProfit !== null)).toBe(true);
  });
});

describe('REALIZED_TODAY_MISSING_NOTE — 오늘 레코드를 못 찾았을 때', () => {
  it('데스크톱과 한 글자도 다르지 않다', () => {
    // alpha-desktop/src/lib/realizedProfitSummary.ts 의 REALIZED_TODAY_MISSING_NOTE 사본.
    expect(REALIZED_TODAY_MISSING_NOTE).toBe('오늘 날짜가 집계에 없습니다');
  });

  it("'오늘 거래가 없었다' 고 단정하지 않는다 — 우리가 아는 것은 못 찾았다는 것뿐이다", () => {
    expect(REALIZED_TODAY_MISSING_NOTE).not.toContain('없었습니다');
    expect(REALIZED_TODAY_MISSING_NOTE).not.toContain('0');
  });

  it('타일 넷이 붙은 카드에서는 어느 칸 이야기인지 밝힌다', () => {
    expect(REALIZED_TODAY_MISSING_NOTE_CARD).toContain('오늘 실현손익');
    expect(REALIZED_TODAY_MISSING_NOTE_CARD).toContain(REALIZED_TODAY_MISSING_NOTE);
  });
});

describe('todayRealizedProfit — 못 찾은 것을 0 으로 채우지 않는다', () => {
  const rows = [
    { date: '2026-08-27', profit: 12000, profit_rate: 1.2 },
    { date: '2026-08-28', profit: -3000, profit_rate: -0.3 },
  ];

  it('오늘 레코드가 있으면 그 값을 그대로 낸다', () => {
    expect(todayRealizedProfit(rows, '2026-08-28')).toEqual({ profit: -3000, rate: -0.3 });
  });

  it('★핵심 회귀★ 오늘 날짜가 창에 없으면 0 이 아니라 null 이다', () => {
    // 예전 코드는 여기서 { profit: 0, rate: 0 } 을 냈고 화면에 '+0원' 이 찍혔다.
    expect(todayRealizedProfit(rows, '2026-08-29')).toBeNull();
  });

  it('응답이 비었으면 null 이다 — 빈 배열은 0 원이라는 뜻이 아니다', () => {
    expect(todayRealizedProfit([], '2026-08-28')).toBeNull();
  });

  it('못 받았으면(null·undefined) null 이다', () => {
    expect(todayRealizedProfit(null, '2026-08-28')).toBeNull();
    expect(todayRealizedProfit(undefined, '2026-08-28')).toBeNull();
  });

  it('오늘 레코드가 실제로 0 원이면 0 을 낸다 — 그건 집계 결과다', () => {
    expect(todayRealizedProfit([{ date: '2026-08-28', profit: 0, profit_rate: 0 }], '2026-08-28'))
      .toEqual({ profit: 0, rate: 0 });
  });

  it('레코드에 값이 빠져 있어도 숫자를 지어내지 않고 0 으로 읽는다', () => {
    expect(todayRealizedProfit([{ date: '2026-08-28' }], '2026-08-28'))
      .toEqual({ profit: 0, rate: 0 });
  });
});

describe('shouldShowTodayMissingNote — 사유를 언제 붙이는가', () => {
  it('다 불러왔는데 그릴 숫자가 없으면 붙인다', () => {
    expect(shouldShowTodayMissingNote('ready', false)).toBe(true);
  });

  it('숫자가 있으면 안 붙인다 — 대신 집계 범위 고지가 붙는다', () => {
    expect(shouldShowTodayMissingNote('ready', true)).toBe(false);
    expect(shouldShowRealizedScopeNote('ready', true)).toBe(true);
  });

  it('로딩·에러에는 안 붙인다 — 원인을 잘못 짚게 한다', () => {
    expect(shouldShowTodayMissingNote('loading', false)).toBe(false);
    expect(shouldShowTodayMissingNote('error', false)).toBe(false);
  });

  it('두 고지가 동시에 붙는 상태는 없다', () => {
    for (const state of ['loading', 'error', 'ready'] as const) {
      for (const hasNumber of [true, false]) {
        const both =
          shouldShowTodayMissingNote(state, hasNumber) &&
          shouldShowRealizedScopeNote(state, hasNumber);
        expect(both).toBe(false);
      }
    }
  });
});

describe('realizedCoverageEndDate — 창이 어디까지 왔는지', () => {
  const TODAY = '2026-08-28';

  it('받은 창의 마지막 날짜를 낸다', () => {
    const rows = [
      { date: '2026-08-25', profit: 0 },
      { date: '2026-08-26', profit: 1200 },
      { date: '2026-08-27', profit: -300 },
    ];
    expect(realizedCoverageEndDate(rows, TODAY)).toBe('2026-08-27');
  });

  it('★순서를 믿지 않는다★ 정렬이 뒤집혀 와도 실제 마지막 날을 낸다', () => {
    // 마지막 원소를 집었다면 2026-08-25 라고 잘못 말했을 자리다.
    const rows = [
      { date: '2026-08-27', profit: 0 },
      { date: '2026-08-26', profit: 0 },
      { date: '2026-08-25', profit: 0 },
    ];
    expect(realizedCoverageEndDate(rows, TODAY)).toBe('2026-08-27');
  });

  it('덧붙일 사실이 없으면 null — 지어내지 않는다', () => {
    expect(realizedCoverageEndDate([], TODAY)).toBeNull();
    expect(realizedCoverageEndDate(null, TODAY)).toBeNull();
    expect(realizedCoverageEndDate(undefined, TODAY)).toBeNull();
  });

  it('날짜 꼴이 아닌 값을 날짜라고 내지 않는다', () => {
    expect(realizedCoverageEndDate([{ date: '' }, { date: 'N/A' }], TODAY)).toBeNull();
    // 섞여 오면 날짜 꼴인 것만 센다.
    expect(realizedCoverageEndDate([{ date: 'N/A' }, { date: '2026-08-27' }], TODAY))
      .toBe('2026-08-27');
  });

  it('★스스로 모순되는 말을 하지 않는다★ 창의 끝이 오늘이면 아무 말도 안 한다', () => {
    // '오늘이 집계에 없다' 와 '집계는 오늘까지다' 를 나란히 내면 화면이 고장으로 읽힌다.
    expect(realizedCoverageEndDate([{ date: TODAY, profit: 0 }], TODAY)).toBeNull();
  });

  it('기기 날짜가 뒤처져 창이 오늘보다 앞서가도 받은 것을 그대로 낸다', () => {
    // 원인을 판정하지 않는다 — 받은 날짜만 전한다.
    expect(realizedCoverageEndDate([{ date: '2026-08-29', profit: 0 }], TODAY))
      .toBe('2026-08-29');
  });
});

describe('todayMissingNoteCardText — ★핵심 회귀★', () => {
  it('창의 끝을 알면 그것까지 밝힌다 — 고객이 기기 날짜를 의심할 근거가 생긴다', () => {
    const text = todayMissingNoteCardText('2026-08-27');
    expect(text).toContain(REALIZED_TODAY_MISSING_NOTE_CARD);
    expect(text).toContain('2026-08-27');
    expect(text).toContain('집계는');
  });

  it('모르면 예전과 한 글자도 같다', () => {
    expect(todayMissingNoteCardText(null)).toBe(REALIZED_TODAY_MISSING_NOTE_CARD);
  });

  it('★원인을 단정하지 않는다★ 우리는 무엇이 어긋났는지 모른다', () => {
    const text = todayMissingNoteCardText('2026-08-27');
    expect(text).not.toContain('기기');
    expect(text).not.toContain('시계');
    expect(text).not.toContain('오류');
    expect(text).not.toContain('설정');
  });

  it("'오늘 거래가 없었다' 로도 읽히지 않는다", () => {
    const text = todayMissingNoteCardText('2026-08-27');
    expect(text).not.toContain('없었습니다');
    expect(text).not.toContain('0원');
  });
});

describe('realizedCoverageRange', () => {
  it('첫·마지막 원소가 아니라 최솟값·최댓값을 고른다', () => {
    // 백엔드는 오래된 날부터 채워 보내지만 순서를 보장받은 적이 없다.
    const rows = [
      { date: '2026-08-20' },
      { date: '2026-08-28' },
      { date: '2026-08-14' },
    ];
    expect(realizedCoverageRange(rows)).toEqual({
      start: '2026-08-14',
      end: '2026-08-28',
      count: 3,
    });
  });

  it('날짜 꼴이 아닌 줄은 세지 않는다', () => {
    const rows = [{ date: '2026-08-01' }, { date: 'yesterday' }, { date: 2 }, {}];
    expect(realizedCoverageRange(rows)).toEqual({
      start: '2026-08-01',
      end: '2026-08-01',
      count: 1,
    });
  });

  it('받은 게 없거나 날짜가 하나도 없으면 null 이다 — 화면은 아무 말도 안 한다', () => {
    expect(realizedCoverageRange([])).toBeNull();
    expect(realizedCoverageRange(null)).toBeNull();
    expect(realizedCoverageRange(undefined)).toBeNull();
    expect(realizedCoverageRange([{ date: '' }])).toBeNull();
  });
});

describe('coverageRangeText', () => {
  it('구간을 모르면 빈 문자열 — 그 자리는 예전과 한 글자도 같다', () => {
    expect(coverageRangeText(null)).toBe('');
  });

  it('연속된 창은 양 끝만 적는다', () => {
    // 2026-07-30 ~ 2026-08-28 은 30일이고 받은 날도 30일이라 '중 N일치' 가 안 붙는다.
    expect(coverageRangeText({ start: '2026-07-30', end: '2026-08-28', count: 30 })).toBe(
      '집계 구간 2026-07-30 ~ 2026-08-28',
    );
  });

  it('빠진 날이 있으면 연속이라고 말하지 않는다', () => {
    expect(coverageRangeText({ start: '2026-08-01', end: '2026-08-10', count: 4 })).toBe(
      '집계 구간 2026-08-01 ~ 2026-08-10 중 4일치',
    );
  });

  it('하루짜리 창은 날짜를 두 번 적지 않는다', () => {
    expect(coverageRangeText({ start: '2026-08-28', end: '2026-08-28', count: 1 })).toBe(
      '집계 구간 2026-08-28 (1일)',
    );
  });

  it('데스크톱 수익현황 탭과 한 글자도 다르지 않다', () => {
    // alpha-desktop/src/lib/realizedProfitSummary.ts 의 coverageRangeText 사본.
    // scripts/check_qty_text_parity.py 가 소스 갈라짐을, 이 테스트가 결과 문구를 막는다.
    expect(coverageRangeText({ start: '2026-08-27', end: '2026-08-28', count: 2 })).toBe(
      '집계 구간 2026-08-27 ~ 2026-08-28',
    );
  });
});

// ── 이번달 실현손익 ──────────────────────────────────────────────────────────
//
// ★회귀를 '숫자'가 아니라 '고객이 이번달이라고 믿어도 되는가'로 고정한다★
// 이 값이 틀리는 방식은 하나뿐이다 — 창이 그 달 1일을 못 덮었는데 합계를 내는 것.
// 그러면 하루(또는 여러 날)가 빠진 값을 고객이 '이번달 성적' 으로 읽는다(§178).

describe('monthStartKey', () => {
  it('그 달 1일을 낸다', () => {
    expect(monthStartKey('2026-08-28')).toBe('2026-08-01');
    expect(monthStartKey('2026-01-01')).toBe('2026-01-01');
    expect(monthStartKey('2026-12-31')).toBe('2026-12-01');
  });

  it('날짜 꼴이 아니면 null — 지어내지 않는다', () => {
    expect(monthStartKey('')).toBeNull();
    expect(monthStartKey('2026-8-28')).toBeNull();
    expect(monthStartKey('오늘')).toBeNull();
  });
});

describe('daysToCoverMonth', () => {
  it('그 달 1일까지 닿는 길이를 낸다', () => {
    // 창은 '오늘 ~ (days-1)일 전' 이라 오늘이 N일이면 N일이면 1일에 닿는다.
    expect(daysToCoverMonth('2026-08-31')).toBe(31);
    expect(daysToCoverMonth('2026-07-31')).toBe(31);
  });

  it('종전 창(30일)보다 좁아지지 않는다 — 위 칸이 줄면 안 된다', () => {
    expect(daysToCoverMonth('2026-08-01')).toBe(30);
    expect(daysToCoverMonth('2026-08-15')).toBe(30);
    expect(daysToCoverMonth('2026-02-28')).toBe(30);
  });

  it('날짜 꼴이 아니면 종전과 같은 길이를 요청한다', () => {
    expect(daysToCoverMonth('')).toBe(30);
    expect(daysToCoverMonth('2026-08')).toBe(30);
  });

  it('백엔드 상한(366)을 넘지 않는다', () => {
    expect(daysToCoverMonth('2026-08-31')).toBeLessThanOrEqual(366);
  });
});

describe('monthToDateRealized', () => {
  const rows = [
    { date: '2026-07-30', profit: 1000 },
    { date: '2026-07-31', profit: 2000 },
    { date: '2026-08-01', profit: 300 },
    { date: '2026-08-02', profit: -100 },
    { date: '2026-08-03', profit: 50 },
  ];

  it('그 달 1일부터만 더한다 — 지난달이 섞이지 않는다', () => {
    const r = monthToDateRealized(rows, '2026-08-03');
    expect(r.amount).toBe(250);
    expect(r.note).toBe('');
  });

  it('손실도 그대로 낸다', () => {
    const r = monthToDateRealized(
      [{ date: '2026-08-01', profit: -500 }, { date: '2026-08-02', profit: -200 }],
      '2026-08-02',
    );
    expect(r.amount).toBe(-700);
  });

  it('★1일을 못 덮으면 숫자를 내지 않는다★ 구버전 백엔드가 30일만 줄 때', () => {
    // 8월 31일에 30일 창을 받으면 8-02 부터다 — 8-01 이 빠졌다.
    const short = [{ date: '2026-08-02', profit: 100 }, { date: '2026-08-31', profit: 100 }];
    const r = monthToDateRealized(short, '2026-08-31');
    expect(r.amount).toBeNull();
    expect(r.note).toBe('이번달 1일까지 덮지 못했습니다 — 집계는 2026-08-02 부터입니다');
    expect(r.rangeText).toBe('');
  });

  it('★서버 집계가 지난달에서 끝났으면 0 이라고 하지 않는다★', () => {
    const stale = [{ date: '2026-07-20', profit: 100 }, { date: '2026-07-25', profit: 100 }];
    const r = monthToDateRealized(stale, '2026-08-05');
    expect(r.amount).toBeNull();
    expect(r.note).toBe('이번달 집계가 아직 없습니다 — 집계는 2026-07-25 까지입니다');
  });

  it('오늘이 1일이면 하루짜리 구간을 날짜 하나로 적는다', () => {
    const r = monthToDateRealized([{ date: '2026-08-01', profit: 700 }], '2026-08-01');
    expect(r.amount).toBe(700);
    expect(r.rangeText).toBe('집계 구간 2026-08-01 (1일)');
  });

  it('집계 구간은 1일부터 창의 끝까지를 적는다', () => {
    expect(monthToDateRealized(rows, '2026-08-03').rangeText).toBe('집계 구간 2026-08-01 ~ 2026-08-03');
  });

  it('못 받았으면 아무 말도 하지 않는다 — 없는 사실을 덧붙이지 않는다', () => {
    for (const empty of [null, undefined, [], [{ date: '엉망', profit: 1 }]]) {
      const r = monthToDateRealized(empty as never, '2026-08-28');
      expect(r.amount).toBeNull();
      expect(r.note).toBe('');
      expect(r.rangeText).toBe('');
    }
  });

  it('청산이 없어 0 원인 것은 결과다 — null 이 아니다', () => {
    const r = monthToDateRealized(
      [{ date: '2026-08-01', profit: 0 }, { date: '2026-08-02', profit: 0 }],
      '2026-08-02',
    );
    expect(r.amount).toBe(0);
    expect(r.note).toBe('');
  });

  it('profit 이 숫자가 아닌 줄은 0 으로 세고 합계를 망가뜨리지 않는다', () => {
    const r = monthToDateRealized(
      [{ date: '2026-08-01', profit: 100 }, { date: '2026-08-02', profit: null },
       { date: '2026-08-03' }, { date: '2026-08-04', profit: NaN }],
      '2026-08-04',
    );
    expect(r.amount).toBe(100);
  });

  it('오늘 날짜가 엉망이면 판정하지 않는다', () => {
    expect(monthToDateRealized(rows, '오늘').amount).toBeNull();
    expect(monthToDateRealized(rows, '오늘').note).toBe('');
  });

  it('데스크톱과 한 글자도 다르지 않은 사유 문구를 쓴다', () => {
    // alpha-desktop/src/lib/realizedProfitSummary.ts 의 monthToDateRealized 사본.
    // scripts/check_qty_text_parity.py 가 소스 갈라짐을, 이 테스트가 결과 문구를 막는다.
    expect(monthToDateRealized([{ date: '2026-08-02', profit: 1 }], '2026-08-31').note)
      .toContain('이번달 1일까지 덮지 못했습니다');
    expect(monthToDateRealized([{ date: '2026-07-25', profit: 1 }], '2026-08-05').note)
      .toContain('이번달 집계가 아직 없습니다');
  });
});

describe('kstTodayIso', () => {
  it('ISO 일자 꼴을 낸다 — 백엔드가 자른 날짜와 대조할 수 있어야 한다', () => {
    expect(kstTodayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('UTC 가 아니라 KST 로 자른다 — 한국시간 새벽에 어제로 밀리면 안 된다', () => {
    // 2026-08-28 03:00 KST = 2026-08-27 18:00 UTC. UTC 로 자르면 27일이 된다.
    const realNow = Date.now;
    try {
      Date.now = () => Date.parse('2026-08-27T18:00:00Z');
      expect(kstTodayIso()).toBe('2026-08-28');
    } finally {
      Date.now = realNow;
    }
  });
});

// ── 홈 카드의 누적 실현손익 한 줄 ────────────────────────────────────────────
describe('lifetimeNoteCardText', () => {
  it('값이 있으면 어느 숫자를 두고 하는 말인지 밝힌다', () => {
    const note = `2025-01-02 ~ 2026-08-01 청산분 · ${REALIZED_SCOPE_NOTE}`;
    expect(lifetimeNoteCardText('ready', note)).toBe(`누적 실현손익은 ${note}`);
  });

  it('빈 상태 문장에는 조사를 붙이지 않는다 — 그 자체로 완결된 문장이다', () => {
    const note = '아직 청산된 예약매매가 없습니다.';
    expect(lifetimeNoteCardText('empty', note)).toBe(`누적 실현손익 — ${note}`);
  });

  it('못 받았으면 아무 말도 하지 않는다 — 없는 값에 범위를 말하면 값이 있는 것처럼 읽힌다', () => {
    expect(lifetimeNoteCardText('absent', '')).toBe('');
    expect(lifetimeNoteCardText('absent', `2025-01-02 청산분 · ${REALIZED_SCOPE_NOTE}`)).toBe('');
  });

  it('붙일 문장이 없으면 줄을 만들지 않는다', () => {
    expect(lifetimeNoteCardText('ready', '')).toBe('');
    expect(lifetimeNoteCardText('ready', '   ')).toBe('');
    expect(lifetimeNoteCardText('empty', null)).toBe('');
    expect(lifetimeNoteCardText('ready', undefined)).toBe('');
  });

  it('집계 범위 고지가 문장 안에 그대로 남는다 — 폰만 범위를 안 밝히면 그쪽이 거짓이 된다', () => {
    const note = `2025-01-02 ~ 2026-08-01 청산분 · ${REALIZED_SCOPE_NOTE}`;
    expect(lifetimeNoteCardText('ready', note)).toContain(REALIZED_SCOPE_NOTE);
  });
});

// ── 오늘 실현손익에 섞인 연습분 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹) ─────────────
describe('todayPaperNote — 연습으로 낸 돈을 빼지 않고 갈라 적는다', () => {
  const T = '2026-09-17';

  it('연습분이 있으면 건수와 금액을 밝힌다', () => {
    const rows = [{ date: T, paper_profit: 500_000, paper_exit_count: 2 }];
    expect(todayPaperNote(rows, T)).toBe(`${TODAY_PAPER_NOTE_HEAD} 2건 · +500,000원 포함`);
  });

  it('연습으로 잃은 돈도 그대로 적는다 — 부호를 감추면 검산이 안 된다', () => {
    const rows = [{ date: T, paper_profit: -12_000, paper_exit_count: 1 }];
    expect(todayPaperNote(rows, T)).toBe(`${TODAY_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`);
  });

  it('연습분이 0건이면 한 글자도 안 낸다 — 실계좌만 굴린 고객의 카드는 종전 그대로', () => {
    expect(todayPaperNote([{ date: T, paper_profit: 0, paper_exit_count: 0 }], T)).toBe('');
  });

  it('★못 갈랐으면(null) 「0건」 이라 하지 않는다 — 침묵한다(§178)★', () => {
    expect(todayPaperNote([{ date: T, paper_profit: null, paper_exit_count: null }], T)).toBe('');
  });

  it('필드를 모르는 구버전 백엔드에서도 아무 말도 하지 않는다', () => {
    expect(todayPaperNote([{ date: T }], T)).toBe('');
  });

  it('오늘 레코드를 못 찾으면 다른 날 연습분을 오늘 것으로 말하지 않는다', () => {
    const rows = [{ date: '2026-09-16', paper_profit: 700_000, paper_exit_count: 3 }];
    expect(todayPaperNote(rows, T)).toBe('');
  });

  it('못 받았으면(null/undefined) 빈 문자열', () => {
    expect(todayPaperNote(null, T)).toBe('');
    expect(todayPaperNote(undefined, T)).toBe('');
  });

  it('건수는 있는데 금액을 못 받았으면 건수만 말한다 — 없는 금액을 0 으로 적지 않는다', () => {
    expect(todayPaperNote([{ date: T, paper_exit_count: 1 }], T)).toBe(
      `${TODAY_PAPER_NOTE_HEAD} 1건 포함`,
    );
  });

  it('연습분이 오늘 실현손익 전부일 수도 있다 — 그래도 타일의 수는 바뀌지 않는다', () => {
    const rows = [{ date: T, profit: 500_000, paper_profit: 500_000, paper_exit_count: 1 }];
    expect(todayPaperNote(rows, T)).toContain('+500,000원');
    expect(rows[0].profit).toBe(500_000);
  });
});

// ── 「최근 N일 실현손익」 에 섞인 연습분 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ) ────
describe('windowPaperNote — 창 합계에 섞인 «연습으로 낸 돈»', () => {
  const day = (
    date: string,
    profit: number,
    paper: number | null = 0,
    n: number | null = 0,
  ) => ({ date, profit, paper_profit: paper, paper_exit_count: n });

  it('★날짜별 값을 더해 창 전체의 연습분을 말한다★ — 창 합계용 필드는 백엔드에 없다', () => {
    const rows = [
      day('2026-09-16', 300_000, 200_000, 2),
      day('2026-09-17', 500_000, 300_000, 1),
      day('2026-09-18', 0, 0, 0),
    ];
    expect(windowPaperNote(rows)).toBe(
      `최근 3일 ${WINDOW_PAPER_NOTE_HEAD} 3건 · +500,000원 포함`,
    );
  });

  it('★N 은 타일과 같은 수(rows.length)다★ 한 칸과 그 아래 줄이 다른 창을 말하면 안 된다', () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      day(`2026-09-${String(i + 1).padStart(2, '0')}`, 0, i === 0 ? 1_000 : 0, i === 0 ? 1 : 0),
    );
    expect(windowPaperNote(rows)).toBe(`최근 30일 ${WINDOW_PAPER_NOTE_HEAD} 1건 · +1,000원 포함`);
  });

  it('★한 날이라도 못 갈랐으면(null) 한 글자도 안 낸다★ — 아는 날만 더해 «창 전체» 라 부르지 않는다(§178)', () => {
    const rows = [
      day('2026-09-16', 300_000, 200_000, 2),
      day('2026-09-17', 500_000, null, null),
    ];
    expect(windowPaperNote(rows)).toBe('');
  });

  it('필드를 모르는 구버전 백엔드에서도 아무 말도 하지 않는다', () => {
    expect(windowPaperNote([{ date: '2026-09-17' }])).toBe('');
  });

  it('연습분이 창 전체에서 0건이면 침묵한다 — 실계좌만 굴린 고객의 화면은 종전 그대로', () => {
    expect(windowPaperNote([day('2026-09-17', 400_000), day('2026-09-18', 0)])).toBe('');
  });

  it('연습으로 잃은 돈도 그대로 적는다 — 부호를 감추면 검산이 안 된다', () => {
    expect(windowPaperNote([day('2026-09-17', -12_000, -12_000, 1)])).toBe(
      `최근 1일 ${WINDOW_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`,
    );
  });

  it('연습분이 서로 상쇄돼 0 원이면 금액은 「0원」 이다 — 잰 값이라 숨기지 않는다', () => {
    const rows = [day('2026-09-16', 0, 5_000, 1), day('2026-09-17', 0, -5_000, 1)];
    expect(windowPaperNote(rows)).toBe(`최근 2일 ${WINDOW_PAPER_NOTE_HEAD} 2건 · 0원 포함`);
  });

  it('건수는 있는데 금액을 못 받았으면 건수만 말한다 — 없는 금액을 0 으로 적지 않는다', () => {
    const rows = [{ date: '2026-09-17', paper_exit_count: 2 }];
    expect(windowPaperNote(rows)).toBe(`최근 1일 ${WINDOW_PAPER_NOTE_HEAD} 2건 포함`);
  });

  it('못 받았거나 창이 비었으면 빈 문자열', () => {
    expect(windowPaperNote(null)).toBe('');
    expect(windowPaperNote(undefined)).toBe('');
    expect(windowPaperNote([])).toBe('');
  });

  it('오늘 칸과 같은 어휘를 쓴다 — 두 줄이 한 화면에 나란히 선다', () => {
    expect(TODAY_PAPER_NOTE_HEAD).toContain(WINDOW_PAPER_NOTE_HEAD);
  });
});

// ── 「이번달 실현손익」 에 섞인 연습분 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ²) ────
describe('monthPaperNote — 이번달 합계에 섞인 «연습으로 낸 돈»', () => {
  const day = (
    date: string,
    profit: number,
    paper: number | null = 0,
    n: number | null = 0,
  ) => ({ date, profit, paper_profit: paper, paper_exit_count: n });

  it('★그 달 1일부터의 연습분만 더해 말한다★ — 창이 지난달까지 걸쳐 있어도', () => {
    const rows = [
      day('2026-08-31', 900_000, 900_000, 9),
      day('2026-09-01', 300_000, 200_000, 2),
      day('2026-09-02', 500_000, 300_000, 1),
    ];
    expect(monthPaperNote(rows, '2026-09-02')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 3건 · +500,000원 포함`,
    );
  });

  it('★타일이 사유를 내는 갈래엔 한 글자도 안 붙인다★ — 없는 수를 두고 «그중 얼마» 를 말하지 않는다(§178)', () => {
    // 창이 그 달 1일을 못 덮었다 → `monthToDateRealized.amount` 가 `null` 이다.
    const rows = [day('2026-09-05', 300_000, 200_000, 2), day('2026-09-06', 0, 0, 0)];
    expect(monthToDateRealized(rows, '2026-09-06').amount).toBeNull();
    expect(monthPaperNote(rows, '2026-09-06')).toBe('');
  });

  it('창이 통째로 지난달에서 끝난 갈래도 침묵한다', () => {
    const rows = [day('2026-08-30', 10_000, 10_000, 1), day('2026-08-31', 0, 0, 0)];
    expect(monthPaperNote(rows, '2026-09-02')).toBe('');
  });

  it('날짜를 못 읽는 갈래도 침묵한다', () => {
    expect(monthPaperNote([day('2026-09-01', 0, 1_000, 1)], '오늘')).toBe('');
  });

  it('★그 달의 한 날이라도 못 갈랐으면(null) 한 글자도 안 낸다★ — 아는 날만 더해 «이번달 전부» 라 부르지 않는다', () => {
    const rows = [day('2026-09-01', 300_000, 200_000, 2), day('2026-09-02', 500_000, null, null)];
    expect(monthPaperNote(rows, '2026-09-02')).toBe('');
  });

  it('★못 가른 날이 지난달이면 이번달 말에는 영향이 없다★ — 그 날은 타일도 안 더한다', () => {
    const rows = [day('2026-08-31', 900_000, null, null), day('2026-09-01', 300_000, 200_000, 2)];
    expect(monthPaperNote(rows, '2026-09-01')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 2건 · +200,000원 포함`,
    );
  });

  it('필드를 모르는 구버전 백엔드에서도 아무 말도 하지 않는다', () => {
    expect(monthPaperNote([{ date: '2026-09-01' }], '2026-09-01')).toBe('');
  });

  it('이번달 연습분이 0건이면 침묵한다 — 실계좌만 굴린 고객의 화면은 종전 그대로', () => {
    const rows = [day('2026-09-01', 400_000), day('2026-09-02', 0)];
    expect(monthPaperNote(rows, '2026-09-02')).toBe('');
  });

  it('연습으로 잃은 돈도 그대로 적는다 — 부호를 감추면 검산이 안 된다', () => {
    expect(monthPaperNote([day('2026-09-01', -12_000, -12_000, 1)], '2026-09-01')).toBe(
      `${MONTH_PAPER_NOTE_HEAD} 1건 · -12,000원 포함`,
    );
  });

  it('연습분이 서로 상쇄돼 0 원이면 금액은 「0원」 이다 — 잰 값이라 숨기지 않는다', () => {
    const rows = [day('2026-09-01', 0, 5_000, 1), day('2026-09-02', 0, -5_000, 1)];
    expect(monthPaperNote(rows, '2026-09-02')).toBe(`${MONTH_PAPER_NOTE_HEAD} 2건 · 0원 포함`);
  });

  it('건수는 있는데 금액을 못 받았으면 건수만 말한다 — 없는 금액을 0 으로 적지 않는다', () => {
    const rows = [{ date: '2026-09-01', paper_exit_count: 2 }];
    expect(monthPaperNote(rows, '2026-09-01')).toBe(`${MONTH_PAPER_NOTE_HEAD} 2건 포함`);
  });

  it('★빼지 않는다★ 타일의 이번달 합계는 연습분을 포함한 그대로다', () => {
    const rows = [day('2026-09-01', 300_000, 200_000, 2), day('2026-09-02', 500_000, 300_000, 1)];
    expect(monthToDateRealized(rows, '2026-09-02').amount).toBe(800_000);
  });

  it('못 받았거나 창이 비었으면 빈 문자열', () => {
    expect(monthPaperNote(null, '2026-09-02')).toBe('');
    expect(monthPaperNote(undefined, '2026-09-02')).toBe('');
    expect(monthPaperNote([], '2026-09-02')).toBe('');
  });

  it('오늘·창 칸과 같은 어휘를 쓴다 — 세 줄이 한 화면에 나란히 선다', () => {
    expect(MONTH_PAPER_NOTE_HEAD).toContain(WINDOW_PAPER_NOTE_HEAD);
  });
});

// ── 「오늘 실현손익」 이 ⟪확정된 수인가⟫ (2026-10-08 · 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ) ────
// ★문장은 서버가 짓는다★ 이 시험은 화면이 **건수를 보고 글자를 짓지 않는다**는 것을
// 못질한다 — 지으면 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿·PC 와
// 갈려 한 고객이 봇과 앱에서 다른 말을 읽는다.
describe('todayUnconfirmedNote — 확정 전 청산을 빼지 않고 갈라 적는다', () => {
  const T = '2026-10-08';
  const SERVER =
    '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.';

  it('서버가 지은 문장을 글머리 ⚠ 와 함께 그대로 그린다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: SERVER }], T)).toBe(
      `⚠ ${SERVER}`,
    );
  });

  it('확정뿐인 날은 한 글자도 내지 않는다 — 대다수 고객의 카드가 안 바뀐다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: '' }], T)).toBe('');
  });

  it('구버전 백엔드(칸 없음)는 0픽셀이다 — 「확정됐습니다」 로 바꿔 적지 않는다', () => {
    expect(todayUnconfirmedNote([{ date: T }], T)).toBe('');
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: null }], T)).toBe('');
  });

  it('꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다', () => {
    const rows = [{ date: T, unconfirmed_notice: 3 as unknown as string }];
    expect(todayUnconfirmedNote(rows, T)).toBe('');
  });

  it('공백뿐인 문장도 말할 것이 없다', () => {
    expect(todayUnconfirmedNote([{ date: T, unconfirmed_notice: '   ' }], T)).toBe('');
  });

  it('오늘 레코드가 창에 없으면 어제 것을 오늘로 적지 않는다', () => {
    expect(
      todayUnconfirmedNote([{ date: '2026-10-07', unconfirmed_notice: SERVER }], T),
    ).toBe('');
  });

  it('배열을 못 받았으면 빈 문자열이다', () => {
    expect(todayUnconfirmedNote(null, T)).toBe('');
    expect(todayUnconfirmedNote(undefined, T)).toBe('');
  });

  it('★PC 사본과 한 글자도 같다★ — 소스를 읽어 맞댄다', () => {
    const mine = readFileSync(resolve(__dirname, 'realizedScope.ts'), 'utf-8');
    const pc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/realizedProfitSummary.ts'),
      'utf-8',
    );
    // 두 쪽 다 `unconfirmed_notice` **한 칸만** 보고 `⚠ ` 를 붙인다.
    for (const src of [mine, pc]) {
      expect(src).toContain('export function todayUnconfirmedNote');
      expect(src).toContain('rec.unconfirmed_notice');
      expect(src).toContain('`⚠ ${note}`');
    }
  });

  it('★화면이 문장을 짓지 않는다★ — ⟪주석을 걷어낸⟫ 코드에 그 문구가 0건이다', () => {
    const code = readFileSync(resolve(__dirname, 'realizedScope.ts'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toContain('청산 체결 확인 중');
    expect(code).not.toContain('바뀔 수 있습니다');
    expect(code).toContain('export function todayUnconfirmedNote');
  });

  it('홈 카드가 그 줄을 실제로 그린다 — 한 벌만 만들고 끝내지 않았다', () => {
    const card = readFileSync(
      resolve(__dirname, '../../components/DailySummaryCard.tsx'),
      'utf-8',
    );
    expect(card).toContain('todayUnconfirmedNote(rows, todayKst)');
    expect(card).toContain('{todayUnconfirmed}');
  });
});

// ── 창 합계·이번달이 ⟪확정된 수인가⟫ (조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ · 2026-10-08) ──────────
// ★문장은 서버가 짓는다★ 아래 시험들이 넘기는 문장은 백엔드
// (`profit_aggregator` → `portfolio_pnl_text.today_pnl_unconfirmed_note`)가 지은
// 그 글자다 — 화면은 글머리 `⚠ ` 만 붙인다. PC 사본과 한 벌이다.
describe('windowUnconfirmedNote — 창 합계에 섞인 확정 전 청산', () => {
  const W = '청산 체결 확인 중인 3건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.';

  it('서버가 지은 문장을 글머리만 붙여 그대로 적는다', () => {
    const rows = [
      { date: '2026-10-07', window_unconfirmed_notice: W },
      { date: '2026-10-08', window_unconfirmed_notice: W },
    ];
    expect(windowUnconfirmedNote(rows)).toBe(`⚠ ${W}`);
  });

  it('★창의 어느 레코드에서 읽어도 같다★ 서버가 모든 줄에 같은 값을 싣는다', () => {
    const rows = [
      { date: '2026-10-07' },
      { date: '2026-10-08', window_unconfirmed_notice: W },
    ];
    expect(windowUnconfirmedNote(rows)).toBe(`⚠ ${W}`);
  });

  it('0건이면 아무 말도 하지 않는다 — 확정뿐인 고객의 화면은 종전과 같다', () => {
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: '' }])).toBe('');
  });

  it('구버전 백엔드(칸 없음)는 0픽셀이다 — 「확정됐습니다」 로 바꿔 적지 않는다', () => {
    expect(windowUnconfirmedNote([{ date: '2026-10-08' }])).toBe('');
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: null }])).toBe('');
  });

  it('꼴을 모르는 값·공백뿐인 문장으로 「확인 중이다」 를 단정하지 않는다', () => {
    const odd = [{ date: '2026-10-08', window_unconfirmed_notice: 3 as unknown as string }];
    expect(windowUnconfirmedNote(odd)).toBe('');
    expect(windowUnconfirmedNote([{ date: '2026-10-08', window_unconfirmed_notice: '   ' }])).toBe('');
  });

  it('배열을 못 받았거나 창이 비면 빈 문자열이다', () => {
    expect(windowUnconfirmedNote(null)).toBe('');
    expect(windowUnconfirmedNote(undefined)).toBe('');
    expect(windowUnconfirmedNote([])).toBe('');
  });
});

describe('monthUnconfirmedNote — 이번달 합계에 섞인 확정 전 청산', () => {
  const T = '2026-10-08';
  const M = '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.';

  it('서버가 지은 이번달 문장을 그대로 적는다', () => {
    const rows = [
      { date: '2026-10-01', profit: 0, month_unconfirmed_notice: M },
      { date: T, profit: 0, month_unconfirmed_notice: M },
    ];
    expect(monthUnconfirmedNote(rows, T)).toBe(`⚠ ${M}`);
  });

  it('★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙는다★ (1일을 못 덮은 창)', () => {
    const rows = [
      { date: '2026-10-05', profit: 0, month_unconfirmed_notice: M },
      { date: T, profit: 0, month_unconfirmed_notice: M },
    ];
    expect(monthToDateRealized(rows, T).amount).toBeNull();
    expect(monthUnconfirmedNote(rows, T)).toBe('');
  });

  it('0건·구버전 백엔드는 0픽셀이다', () => {
    const rows = [
      { date: '2026-10-01', profit: 0, month_unconfirmed_notice: '' },
      { date: T, profit: 0 },
    ];
    expect(monthUnconfirmedNote(rows, T)).toBe('');
  });
});

describe('★화면이 창 합계 문장도 짓지 않는다★', () => {
  it('⟪주석을 걷어낸⟫ 코드에 창·이번달 문구가 0건이다', () => {
    const code = readFileSync(resolve(__dirname, 'realizedScope.ts'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toContain('포함된 수');
    expect(code).toContain('export function windowUnconfirmedNote');
    expect(code).toContain('export function monthUnconfirmedNote');
  });
});
