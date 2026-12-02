import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NO_TRADE_STAT_NOTE,
  UNMEASURABLE,
  avgReturnText,
  backtestPriceText,
  backtestPriceUnit,
  backtestTradesTitle,
  hasNoCountedTrades,
  nearMissText,
  noTradeStatNote,
  winRateText,
} from './backtestPreviewStats';

// 폰이 그리던 종전 표기 — 회귀를 재려면 옛 식이 필요하다.
// 원본: `app/marketplace-detail.tsx` 의 `fmtPct`.
const fmtPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

describe('hasNoCountedTrades — 0 이라고 말한 응답에만 참', () => {
  it('trade_count 가 0 이면 참', () => {
    expect(hasNoCountedTrades({ trade_count: 0 })).toBe(true);
  });

  it('거래가 있으면 거짓', () => {
    expect(hasNoCountedTrades({ trade_count: 1 })).toBe(false);
    expect(hasNoCountedTrades({ trade_count: 42 })).toBe(false);
  });

  // ★없는 근거로 고객의 결과를 뺏지 않는다★ 구버전 백엔드는 `trade_count` 를 안 준다.
  it('구버전 백엔드(필드 없음)·null·undefined 는 거짓 — 승률을 지우지 않는다', () => {
    expect(hasNoCountedTrades({})).toBe(false);
    expect(hasNoCountedTrades({ trade_count: null })).toBe(false);
    expect(hasNoCountedTrades(null)).toBe(false);
    expect(hasNoCountedTrades(undefined)).toBe(false);
  });
});

describe('winRateText — 거래 0건 승률은 0% 가 아니다', () => {
  // ★이것이 이 회차가 없애는 거짓말이다★ 엔진이 자리표로 넣은 0.0 을
  // 화면이 '한 번도 못 이긴 전략' 으로 그렸다(§178).
  it('엔진의 0건 응답을 0.0% 가 아니라 「-」 로 그린다', () => {
    const zeroTrade = { status: 'ok', trade_count: 0, win_rate: 0.0, avg_return_pct: 0.0 };
    expect(winRateText(zeroTrade)).toBe(UNMEASURABLE);
    expect(winRateText(zeroTrade)).not.toBe('0.0%');
  });

  it('거래가 있으면 종전과 한 글자도 같다', () => {
    expect(winRateText({ trade_count: 10, win_rate: 62.5 })).toBe('62.5%');
    expect(winRateText({ trade_count: 3, win_rate: 0 })).toBe('0.0%'); // 진짜 0승 3패
    expect(winRateText({ trade_count: 4, win_rate: 100 })).toBe('100.0%');
  });

  it('구버전 백엔드는 종전 그대로', () => {
    expect(winRateText({ win_rate: 55.5 })).toBe('55.5%');
    expect(winRateText(null)).toBe('0.0%');
  });
});

describe('avgReturnText — 나눌 거래가 없으면 평균도 없다', () => {
  it('0건이면 「-」 — +0.00% 가 아니다', () => {
    expect(avgReturnText({ trade_count: 0, avg_return_pct: 0.0 })).toBe(UNMEASURABLE);
    expect(avgReturnText({ trade_count: 0, avg_return_pct: 0.0 })).not.toBe('+0.00%');
  });

  it('거래가 있으면 폰의 종전 fmtPct 와 완전히 같다', () => {
    for (const n of [1.234, -2.5, 0, 12, -0.004]) {
      expect(avgReturnText({ trade_count: 5, avg_return_pct: n })).toBe(fmtPct(n));
    }
  });

  it('구버전 백엔드는 종전 그대로', () => {
    expect(avgReturnText({ avg_return_pct: -1.5 })).toBe('-1.50%');
    expect(avgReturnText(undefined)).toBe('+0.00%');
  });
});

describe('noTradeStatNote — 설명 없는 「-」 를 남기지 않는다', () => {
  it('0건일 때만 사유가 나온다', () => {
    expect(noTradeStatNote({ trade_count: 0 })).toBe(NO_TRADE_STAT_NOTE);
    expect(noTradeStatNote({ trade_count: 1 })).toBeNull();
    expect(noTradeStatNote({})).toBeNull();
    expect(noTradeStatNote(null)).toBeNull();
  });

  it('사유가 「-」 의 뜻과 나머지 칸이 참이라는 것을 둘 다 말한다', () => {
    expect(NO_TRADE_STAT_NOTE).toContain('0% 가 아니라');
    expect(NO_TRADE_STAT_NOTE).toContain('나머지 칸은 산 적이 없어 실제로 0 입니다');
  });
});

describe('nearMissText — 기준까지 얼마나 모자랐는가', () => {
  const zero = { status: 'ok', trade_count: 0, win_rate: 0.0, avg_return_pct: 0.0 };

  it('국내 주가는 천단위로, 날짜와 함께 한 줄을 낸다', () => {
    expect(nearMissText({
      ...zero,
      near_miss: {
        metric: 'close', op: 'below', threshold: 68000, value: 71500, gap: 3500,
        date: '2026-08-14T00:00:00',
      },
    })).toBe(
      '기간 중 진입 기준에 가장 가까웠던 때는 2026-08-14 종가 71,500 입니다 — ' +
      '기준(68,000 이하)까지 3,500 모자랐습니다.',
    );
  });

  it('RSI 는 소수 한 자리 · 이상 조건은 「이상」', () => {
    expect(nearMissText({
      ...zero,
      near_miss: { metric: 'rsi', op: 'above', threshold: 70, value: 64.25, gap: 5.75, date: '2026-08-01' },
    })).toBe(
      '기간 중 진입 기준에 가장 가까웠던 때는 2026-08-01 RSI 64.3 입니다 — ' +
      '기준(70.0 이상)까지 5.8 모자랐습니다.',
    );
  });

  it('코인처럼 1 미만이면 소수 8자리까지 살린다', () => {
    const t = nearMissText({
      ...zero,
      near_miss: { metric: 'close', op: 'below', threshold: 0.00012, value: 0.00012345, gap: 0.00000345 },
    });
    expect(t).toContain('0.00012345');
    expect(t).toContain('0.00000345');
  });

  it('날짜가 없으면 날짜 없이 나머지만 말한다', () => {
    expect(nearMissText({
      ...zero,
      near_miss: { metric: 'close', op: 'below', threshold: 68000, value: 71500, gap: 3500 },
    })).toBe(
      '기간 중 진입 기준에 가장 가까웠던 때는 종가 71,500 입니다 — ' +
      '기준(68,000 이하)까지 3,500 모자랐습니다.',
    );
  });

  it('gap 이 없으면 두 값의 차로 센다 — 두 곳에서 다르게 세지 않는다', () => {
    expect(nearMissText({
      ...zero,
      near_miss: { metric: 'close', op: 'below', threshold: 68000, value: 71500 },
    })).toContain('까지 3,500 모자랐습니다.');
  });

  // ★없는 근거를 만들지 않는다★ 아래 넷은 백엔드가 필드를 안 싣는 경우다.
  it('구버전 백엔드(필드 없음)·null 이면 아무 말도 안 한다', () => {
    expect(nearMissText(zero)).toBeNull();
    expect(nearMissText({ ...zero, near_miss: null })).toBeNull();
    expect(nearMissText(null)).toBeNull();
    expect(nearMissText(undefined)).toBeNull();
  });

  it('값이나 기준이 숫자가 아니면 아무 말도 안 한다', () => {
    expect(nearMissText({ ...zero, near_miss: { value: 71500 } })).toBeNull();
    expect(nearMissText({ ...zero, near_miss: { threshold: 68000 } })).toBeNull();
    expect(nearMissText({ ...zero, near_miss: { value: NaN, threshold: 68000 } })).toBeNull();
    expect(nearMissText({ ...zero, near_miss: { value: Infinity, threshold: 68000 } })).toBeNull();
  });

  it('거래가 있으면 붙지 않는다 — 산 전략에 「안 샀다」 설명을 달지 않는다', () => {
    expect(nearMissText({
      trade_count: 7,
      near_miss: { metric: 'close', op: 'below', threshold: 68000, value: 71500, gap: 3500 },
    })).toBeNull();
  });
});

// ★같은 고객이 폰과 PC 에서 다른 말을 들으면 안 된다★
// 사본이 갈라지는 것을 사람 눈이 아니라 검사가 잡게 한다.
describe('PC 원본과 문구·판정이 갈리지 않는다', () => {
  const desktopSrc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/backtestPreviewStats.ts'),
    'utf-8',
  );

  it('PC 파일을 실제로 읽었다 (경로가 틀리면 사본 검사가 무의미하다)', () => {
    expect(desktopSrc).toContain('export function winRateText');
  });

  it('사유 문구가 PC 소스 안에 한 글자도 같게 들어 있다', () => {
    // PC 는 `'a' + 'b' + 'c'` 로 이어 붙였으므로 조각으로 대조한다.
    for (const part of [
      '기간 내 체결된 거래가 없어 승률과 거래당 평균수익은 계산할 수 없습니다 — ',
      '위 두 칸의 「-」 는 0% 가 아니라 「나눌 거래가 없음」 입니다. ',
      '나머지 칸은 산 적이 없어 실제로 0 입니다.',
    ]) {
      expect(desktopSrc).toContain(part);
    }
  });

  it('「잴 수 없음」 표기가 PC 와 같다', () => {
    expect(desktopSrc).toContain(`export const UNMEASURABLE = '${UNMEASURABLE}'`);
  });

  it('0건 판정 기준이 PC 와 같다 (=== 0 · 없으면 있는 쪽)', () => {
    expect(desktopSrc).toContain('r?.trade_count === 0');
  });

  it('「가장 가까웠던 때」 문구가 PC 소스 안에 한 글자도 같게 들어 있다', () => {
    for (const part of [
      '기간 중 진입 기준에 가장 가까웠던 때는 ${day}${label} ${n(value)} 입니다 — ',
      '기준(${n(threshold)} ${dir})까지 ${n(short)} 모자랐습니다.',
    ]) {
      expect(desktopSrc).toContain(part);
    }
  });

  it('자릿수 규칙이 PC 와 같다 — 같은 값이 두 화면에서 다르게 찍히지 않는다', () => {
    expect(desktopSrc).toContain("const digits = abs >= 100 ? 0 : abs >= 1 ? 2 : 8");
    expect(desktopSrc).toContain("v.toLocaleString('ko-KR', { maximumFractionDigits: digits })");
  });

  it('안 실렸을 때 입을 다무는 조건이 PC 와 같다', () => {
    expect(desktopSrc).toContain('if (!hasNoCountedTrades(r)) return null');
    expect(desktopSrc).toContain('if (!nm) return null');
  });
});

// ★폰이 고치기 전에 실제로 찍던 식★ 자산군을 한 번도 보지 않았다.
// 원본: `app/marketplace-detail.tsx` 의 `fmtPrice`(이 회차에서 지웠다).
const oldFmtPrice = (n: number) =>
  n >= 1000 ? Math.round(n).toLocaleString('ko-KR') : n.toLocaleString('ko-KR', { maximumFractionDigits: 4 });

describe('backtestPriceText — 자산군마다 통화가 다르다', () => {
  it('코인 선물(USDT)의 소수점을 지우지 않는다 — 옛 식은 지웠다', () => {
    expect(oldFmtPrice(82150.5)).toBe('82,151');          // 회귀(받은 값을 우리가 지웠다)
    expect(backtestPriceText(82150.5, 'futures')).toBe('82,150.5');
  });

  it('저가 코인 선물을 0 이라 하지 않는다 — 옛 식은 0 이었다', () => {
    expect(oldFmtPrice(0.00004509)).toBe('0');            // 회귀(값이 있는데 없다고 했다)
    expect(backtestPriceText(0.00004509, 'futures')).toBe('0.00004509');
  });

  it('코인 국내는 업비트 원화 마켓이라 원화 표를 쓴다', () => {
    expect(backtestPriceText(110997000, 'crypto')).toBe('110,997,000');
    expect(backtestPriceText(0.000401, 'crypto')).toBe('0.000401');
  });

  it('주식 표기는 한 글자도 바뀌지 않았다 — 옛 식과 같다', () => {
    for (const v of [71500, 999.5, 82150.5, 0.1234]) {
      expect(backtestPriceText(v, 'stock')).toBe(oldFmtPrice(v));
      expect(backtestPriceText(v, 'us_stock')).toBe(oldFmtPrice(v));
    }
  });

  it('모르는 자산군이면 코인 표를 걸지 않는다(종전 식 그대로)', () => {
    expect(backtestPriceText(82150.5, 'spot')).toBe(oldFmtPrice(82150.5));
    expect(backtestPriceText(82150.5, null)).toBe(oldFmtPrice(82150.5));
    expect(backtestPriceText(82150.5)).toBe(oldFmtPrice(82150.5));
  });
});

describe('backtestPriceUnit — 모르면 통화를 지어내지 않는다', () => {
  it('백엔드가 낼 수 있는 네 값만 통화를 안다', () => {
    expect(backtestPriceUnit('stock')).toBe('원');
    expect(backtestPriceUnit('crypto')).toBe('원');
    expect(backtestPriceUnit('us_stock')).toBe('달러');
    expect(backtestPriceUnit('futures')).toBe('USDT');
  });

  it('대소문자·공백은 같은 값으로 읽는다', () => {
    expect(backtestPriceUnit(' US_STOCK ')).toBe('달러');
  });

  it('그 밖의 값·없음은 null — 틀린 통화보다 안 적는 것이 낫다', () => {
    expect(backtestPriceUnit('spot')).toBeNull();
    expect(backtestPriceUnit('kr_futures')).toBeNull();
    expect(backtestPriceUnit('')).toBeNull();
    expect(backtestPriceUnit(null)).toBeNull();
    expect(backtestPriceUnit(undefined)).toBeNull();
  });
});

describe('backtestTradesTitle — 통화를 제목에 한 번만 적는다', () => {
  it('건수와 통화를 같이 적는다', () => {
    expect(backtestTradesTitle(10, 'futures')).toBe('최근 체결 (최신 10건) · 가격 단위 USDT');
    expect(backtestTradesTitle(3, 'stock')).toBe('최근 체결 (최신 3건) · 가격 단위 원');
    expect(backtestTradesTitle(1, 'us_stock')).toBe('최근 체결 (최신 1건) · 가격 단위 달러');
  });

  it('체결이 없으면 건수를 적지 않는다(종전 그대로)', () => {
    expect(backtestTradesTitle(0, 'futures')).toBe('최근 체결 · 가격 단위 USDT');
  });

  it('통화를 모르면 제목이 종전과 한 글자도 같다', () => {
    expect(backtestTradesTitle(5, 'spot')).toBe('최근 체결 (최신 5건)');
    expect(backtestTradesTitle(0, null)).toBe('최근 체결');
  });
});

// ★같은 고객이 폰과 PC 에서 다른 값을 읽으면 안 된다★
describe('가격 표기가 PC 원본과 갈리지 않는다', () => {
  const desktopSrc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/backtestPreviewStats.ts'),
    'utf-8',
  );

  it('PC 도 crypto=KRW · futures=USDT 로 가른다', () => {
    expect(desktopSrc).toContain("if (ac === 'crypto') return formatCoinPriceIn(value, 'KRW')");
    expect(desktopSrc).toContain("if (ac === 'futures') return formatCoinPriceIn(value, 'USDT')");
  });

  it('주식 갈래 식이 PC 와 같다', () => {
    expect(desktopSrc).toContain("Math.round(value).toLocaleString('ko-KR')");
    expect(desktopSrc).toContain("value.toLocaleString('ko-KR', { maximumFractionDigits: 4 })");
  });

  it('통화 이름이 PC 와 같다 — 한쪽만 「달러」라 하지 않는다', () => {
    expect(desktopSrc).toContain("if (ac === 'stock' || ac === 'crypto') return '원'");
    expect(desktopSrc).toContain("if (ac === 'us_stock') return '달러'");
    expect(desktopSrc).toContain("if (ac === 'futures') return 'USDT'");
  });
});
