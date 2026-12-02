import { describe, it, expect } from 'vitest';
import { strategyRows } from './marketplace';
import { marketplaceFormPrefill } from './marketplacePrefill';

/*
  분할매수·분할매도·종가매도 — 2026-09-26 에 백엔드가 게시본에 담기 시작한 일곱 칸이
  폰 상세에서 **보이고**, 복제 프리필로 **옮겨지는지**를 못박는다.

  PC(`TemplateDetailModal.tsx:116~123` · `StrategyForm.tsx:412~418`)는 이 칸들을
  이미 읽고 있었다 — 폰만 행·프리필이 0건이라, 같은 템플릿을 폰에서 본 고객은
  3회 분할로 사고 장 마감에 청산하는 전략을 «단발·밤샘 보유» 로 읽고 복제했다.
*/
describe('strategyRows 분할·종가 행 (폰 전략마켓 상세)', () => {
  const rowsOf = (extra: Record<string, unknown>) => strategyRows({ ...extra } as never);
  const val = (extra: Record<string, unknown>, label: string) =>
    rowsOf(extra).find((r) => r.label === label)?.value;

  it('분할매수·분할매도·종가매도를 PC 상세와 같은 문구로 찍는다', () => {
    const rows = rowsOf({
      split_buy_count: 3, split_buy_interval_sec: 20,
      split_sell_count: 2, split_sell_interval_sec: 45,
      sell_at_close: true, close_time_kst: '20:00',
    });
    expect(rows.find((r) => r.label === '분할매수')?.value).toBe('3회 · 20초 간격');
    expect(rows.find((r) => r.label === '분할매도')?.value).toBe('2회 · 45초 간격');
    // ★2026-09-26 부터 종가매도 행은 시각을 말한다★ 옛 고정 문구 `'사용 (장 마감 시
    // 청산)'` 로는 NXT 20:00 과 KRX 15:20 이 구별되지 않았다(4시간 40분 차이).
    // 이 픽스처에는 `asset_class` 가 없어 `unknown` 갈래다 — 시각은 적되 도는지는
    // 단정하지 않는다. 판정은 `marketplaceSellAtCloseRow.ts`(PC 와 짝) 한 곳에 있다.
    expect(rows.find((r) => r.label === '종가매도')?.value).toBe('사용 (20:00 이후 시장가 청산)');
  });

  it('1회는 «분할하지 않음» 이라 행을 세우지 않는다 — PC 와 같은 게이트다', () => {
    const rows = rowsOf({ split_buy_count: 1, split_sell_count: 1, sell_at_close: false });
    expect(rows.find((r) => r.label === '분할매수')).toBeUndefined();
    expect(rows.find((r) => r.label === '분할매도')).toBeUndefined();
    expect(rows.find((r) => r.label === '종가매도')).toBeUndefined();
  });

  it('칸이 아예 없는 옛 템플릿에는 아무 말도 하지 않는다(§178)', () => {
    const rows = rowsOf({ take_profit_pct: 3 });
    expect(rows.find((r) => r.label === '분할매수')).toBeUndefined();
    expect(rows.find((r) => r.label === '종가매도')).toBeUndefined();
  });

  it('간격이 없는 행은 PC 와 같이 0초로 적는다', () => {
    expect(val({ split_buy_count: 4 }, '분할매수')).toBe('4회 · 0초 간격');
  });
});

describe('marketplaceFormPrefill 분할·종가 (폰 복제 프리필)', () => {
  it('분할 묶음 토글까지 켠다 — 횟수만 넣으면 폼이 1회로 덮어 보낸다', () => {
    const { fields, skipped } = marketplaceFormPrefill({
      asset_class: 'stock',
      split_buy_count: 3, split_buy_interval_sec: 20,
      split_sell_count: 2, split_sell_interval_sec: 45,
    });
    expect(fields.splitEnabled).toBe(true);
    expect(fields.splitBuyCount).toBe('3');
    expect(fields.splitBuyInterval).toBe('20');
    expect(fields.splitSellCount).toBe('2');
    expect(fields.splitSellInterval).toBe('45');
    expect(skipped).toEqual([]);
  });

  it('1회/1회 전략은 토글을 켜지 않는다 — 없는 규칙을 켜지 않는다', () => {
    const { fields } = marketplaceFormPrefill({ split_buy_count: 1, split_sell_count: 1 });
    expect(fields.splitEnabled).toBeUndefined();
    expect(fields.splitBuyCount).toBe('1');
  });

  it('종가매도 전략은 마감 시각까지 옮긴다 — 기본값 15:20 으로 등록되면 네 시간 이르게 청산한다', () => {
    const { fields, skipped } = marketplaceFormPrefill({
      asset_class: 'stock', sell_at_close: true, close_time_kst: '20:00',
    });
    expect(fields.sellAtClose).toBe(true);
    expect(fields.closeTime).toBe('20:00');
    expect(skipped).toEqual([]);
  });

  it('종가 청산이 꺼진 전략의 마감 시각은 건드리지 않는다', () => {
    const { fields } = marketplaceFormPrefill({
      asset_class: 'stock', sell_at_close: false, buy_at_close: false, close_time_kst: '20:00',
    });
    expect(fields.sellAtClose).toBe(false);
    expect(fields.closeTime).toBeUndefined();
  });

  it('서버 패턴을 벗어난 마감 시각은 넣지 않고 그 사실을 말한다 — 넣으면 등록 전체가 422 다', () => {
    const { fields, skipped } = marketplaceFormPrefill({
      asset_class: 'stock', sell_at_close: true, close_time_kst: '1520',
    });
    expect(fields.closeTime).toBeUndefined();
    expect(skipped.join(' ')).toContain('마감 시각');
  });

  it('마감 시각 칸이 없는 공유본도 «옮겼다» 고 뭉뚱그리지 않는다(§178)', () => {
    const { fields, skipped } = marketplaceFormPrefill({ asset_class: 'stock', sell_at_close: true });
    expect(fields.sellAtClose).toBe(true);
    expect(fields.closeTime).toBeUndefined();
    expect(skipped.join(' ')).toContain('15:20');
  });

  it('국내주식이 아닌 전략의 종가 청산은 폼이 버리므로 넣지 않고 사유를 남긴다', () => {
    const { fields, skipped } = marketplaceFormPrefill({
      asset_class: 'crypto', sell_at_close: true, close_time_kst: '15:20',
    });
    expect(fields.sellAtClose).toBeUndefined();
    expect(fields.closeTime).toBeUndefined();
    expect(skipped.join(' ')).toContain('국내주식');
  });

  it('종가매수(#42)도 같은 규칙으로 옮긴다', () => {
    const { fields } = marketplaceFormPrefill({
      asset_class: 'stock', buy_at_close: true, close_time_kst: '9:05',
    });
    expect(fields.buyAtClose).toBe(true);
    expect(fields.closeTime).toBe('9:05');
  });
});
