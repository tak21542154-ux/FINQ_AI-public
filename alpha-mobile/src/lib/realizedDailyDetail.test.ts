/**
 * 「수익현황 › 일별 상세」가 **잰 것처럼 보이는 아무것도 아님**을 그리지 않는지,
 * 그리고 **잰 값을 가리지도 않는지** — 양쪽을 못질한다.
 *
 * 2026-09-16 실측. 갓 가입한 계정으로 열었더니 한 화면이 이렇게 말했다:
 *   「아직 청산된 예약매매가 없습니다」   ← 앱이 없다는 걸 안다
 *   「일별 상세」 +0원 × 30줄              ← 그런데 표를 깐다
 * 운영 API 실측: `/profit?days=30` 은 30행 전부 0을 주고,
 * `/profit/lifetime` 은 `exit_count: 0` 을 명시한다.
 */
import { describe, it, expect } from 'vitest';
import {
  shouldShowDailyDetail,
  dailyDetailEmptyText,
  DAILY_DETAIL_EMPTY_TEXT,
} from './realizedDailyDetail';

/** 운영에서 실제로 받은 모양 — 30행 전부 0. */
const ZERO_30 = Array.from({ length: 30 }, (_, i) => ({
  date: `2026-08-${String(18 + i).padStart(2, '0')}`,
  profit: 0,
  profit_rate: 0,
}));

const REAL_ROWS = [
  { date: '2026-09-01', profit: 120000, profit_rate: 1.2 },
  { date: '2026-09-02', profit: -30000, profit_rate: -0.3 },
];

describe('★매매를 한 번도 안 한 고객★ — 0 30줄을 깔지 않는다', () => {
  it('서버가 청산 0건이라고 말하면 표를 안 그린다', () => {
    expect(shouldShowDailyDetail({ exit_count: 0 }, ZERO_30)).toBe(false);
  });

  it('대신 왜 비었는지와 언제 채워지는지 적는다', () => {
    const t = dailyDetailEmptyText({ exit_count: 0 }, ZERO_30);
    expect(t).toBe(DAILY_DETAIL_EMPTY_TEXT);
    expect(t).toContain('청산');
    expect(t).toContain('예약 매매');
  });

  it('★「데이터가 없습니다」라고 하지 않는다★ 조회가 실패한 게 아니다', () => {
    expect(DAILY_DETAIL_EMPTY_TEXT).not.toMatch(/데이터가 없|불러오지 못|오류|실패/);
  });
});

describe('★잰 값은 가리지 않는다★ — 여기가 더 중요하다', () => {
  it('청산이 있었으면 «전부 0인 창» 이라도 그린다', () => {
    // 실제로 매매한 고객이 최근 30일엔 청산이 없어 0만 나올 수 있다.
    expect(shouldShowDailyDetail({ exit_count: 7 }, ZERO_30)).toBe(true);
    expect(dailyDetailEmptyText({ exit_count: 7 }, ZERO_30)).toBe('');
  });

  it('청산이 1건만 있어도 그린다', () => {
    expect(shouldShowDailyDetail({ exit_count: 1 }, ZERO_30)).toBe(true);
  });

  it('값이 있는 행은 당연히 그린다', () => {
    expect(shouldShowDailyDetail({ exit_count: 2 }, REAL_ROWS)).toBe(true);
  });
});

describe('§178 — ★모르면 가리지 않는다★', () => {
  it('lifetime 을 못 읽었으면(null) 종전 그대로 그린다', () => {
    expect(shouldShowDailyDetail(null, ZERO_30)).toBe(true);
    expect(dailyDetailEmptyText(null, ZERO_30)).toBe('');
  });

  it('undefined 여도 그린다', () => {
    expect(shouldShowDailyDetail(undefined, ZERO_30)).toBe(true);
  });

  it('exit_count 칸 자체가 없으면(낡은 백엔드) 그린다', () => {
    expect(shouldShowDailyDetail({}, ZERO_30)).toBe(true);
  });

  it('exit_count 가 null 이면 모름 — 그린다', () => {
    expect(shouldShowDailyDetail({ exit_count: null }, ZERO_30)).toBe(true);
  });

  it('숫자가 아닌 값이 와도 모름으로 보고 그린다', () => {
    expect(shouldShowDailyDetail({ exit_count: '0' as any }, ZERO_30)).toBe(true);
    expect(shouldShowDailyDetail({ exit_count: NaN }, ZERO_30)).toBe(true);
  });
});

describe('행이 아예 없을 때', () => {
  it('빈 배열이면 그릴 것이 없다', () => {
    expect(shouldShowDailyDetail({ exit_count: 0 }, [])).toBe(false);
    expect(shouldShowDailyDetail({ exit_count: 5 }, [])).toBe(false);
  });

  it('★그때는 «아무 말도» 안 한다★ 윗 카드가 이미 말한다 — 두 번 말하지 않는다', () => {
    expect(dailyDetailEmptyText({ exit_count: 0 }, [])).toBe('');
    expect(dailyDetailEmptyText(null, null)).toBe('');
    expect(dailyDetailEmptyText(null, undefined)).toBe('');
  });

  it('배열이 아닌 것이 와도 터지지 않는다', () => {
    expect(shouldShowDailyDetail({ exit_count: 0 }, 'nope' as any)).toBe(false);
    expect(dailyDetailEmptyText({ exit_count: 0 }, 42 as any)).toBe('');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('«행이 전부 0이면 숨긴다» 로 잘못 만들면 잰 값이 사라진다', () => {
    const wrong = (rows: typeof ZERO_30) => rows.some((r) => r.profit !== 0);
    // 실제로 7건 청산한 고객의 «0만 있는 창» — 잘못된 규칙은 숨겨 버린다.
    expect(wrong(ZERO_30)).toBe(false);
    // 지금 규칙은 그 고객의 표를 지킨다.
    expect(shouldShowDailyDetail({ exit_count: 7 }, ZERO_30)).toBe(true);
  });
});
