import { describe, it, expect } from 'vitest';
import {
  PHONE_ASSET_CLASSES,
  accumulateAssetClasses,
  presentAssetClasses,
  assetClassFilterChips,
} from './assetClassBuckets';

describe('PHONE_ASSET_CLASSES — 폰이 만들게 해 주는 자산군', () => {
  it('다섯이다(BROKERS 의 assetClass 를 그대로 센 값)', () => {
    expect([...PHONE_ASSET_CLASSES]).toEqual(['stock', 'us_stock', 'crypto', 'spot', 'futures']);
  });

  it('해외주식·코인 현물이 빠져 있지 않다 — 이 조각이 닫은 자리다', () => {
    expect(PHONE_ASSET_CLASSES).toContain('us_stock');
    expect(PHONE_ASSET_CLASSES).toContain('spot');
  });
});

describe('accumulateAssetClasses', () => {
  it('폰이 만들게 해 주는 다섯 칸은 계좌가 없어도 0 으로 있다', () => {
    const by = accumulateAssetClasses([]);
    for (const ac of PHONE_ASSET_CLASSES) {
      expect(by[ac]).toEqual({ count: 0, asset: 0, running: 0 });
    }
  });

  it('계좌 수·자산·실행중을 자산군별로 센다', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'stock', asset: 1000, running: true },
      { assetClass: 'stock', asset: 500, running: false },
      { assetClass: 'spot', asset: 300, running: true },
    ]);
    expect(by.stock).toEqual({ count: 2, asset: 1500, running: 1 });
    expect(by.spot).toEqual({ count: 1, asset: 300, running: 1 });
    expect(by.futures).toEqual({ count: 0, asset: 0, running: 0 });
  });

  it('★백엔드가 주는 국내 선물·옵션에 죽지 않는다★ 없는 칸은 만들어 센다', () => {
    // app/api/routes/instances.py:216 — kr_futures·kr_options 를 실제로 돌려준다.
    expect(() =>
      accumulateAssetClasses([{ assetClass: 'kr_futures', asset: 7, running: false }]),
    ).not.toThrow();
    const by = accumulateAssetClasses([
      { assetClass: 'kr_futures', asset: 7, running: true },
      { assetClass: 'kr_options', asset: 3, running: false },
    ]);
    expect(by.kr_futures).toEqual({ count: 1, asset: 7, running: 1 });
    expect(by.kr_options).toEqual({ count: 1, asset: 3, running: 0 });
  });

  it('처음 보는 자산군도 버리지 않고 그대로 센다', () => {
    const by = accumulateAssetClasses([{ assetClass: 'brand_new_thing', asset: 1 }]);
    expect(by.brand_new_thing.count).toBe(1);
  });

  it('자산군을 못 읽은 계좌는 아무 칸에도 안 들어간다 (§178)', () => {
    const by = accumulateAssetClasses([
      { assetClass: null, asset: 100 },
      { assetClass: '   ', asset: 200 },
      { assetClass: undefined, asset: 300 },
    ]);
    for (const ac of PHONE_ASSET_CLASSES) expect(by[ac].count).toBe(0);
    expect(Object.keys(by).sort()).toEqual([...PHONE_ASSET_CLASSES].sort());
    // 'stock' 으로 밀어 넣지 않는다 — 없는 국내주식 계좌를 만들어 보이면 안 된다.
    expect(by.stock.asset).toBe(0);
  });

  it('대소문자·공백이 섞여 와도 같은 칸이다', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'US_STOCK', asset: 1 },
      { assetClass: ' us_stock ', asset: 2 },
    ]);
    expect(by.us_stock).toEqual({ count: 2, asset: 3, running: 0 });
  });

  it('자산이 없거나 null 이면 0 으로 센다(계좌 수는 센다)', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'crypto' },
      { assetClass: 'crypto', asset: null },
    ]);
    expect(by.crypto).toEqual({ count: 2, asset: 0, running: 0 });
  });
});

describe('presentAssetClasses', () => {
  it('계좌가 있는 자산군만, 화면 순서대로', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'futures', asset: 1 },
      { assetClass: 'stock', asset: 1 },
      { assetClass: 'spot', asset: 1 },
    ]);
    expect(presentAssetClasses(by)).toEqual(['stock', 'spot', 'futures']);
  });

  it('★해외주식·코인 현물만 가진 고객도 「자산군」이 0종이 아니다★', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'us_stock', asset: 1 },
      { assetClass: 'spot', asset: 1 },
    ]);
    expect(presentAssetClasses(by)).toEqual(['us_stock', 'spot']);
  });

  it('표에 없는 자산군은 다섯 뒤에 붙는다', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'kr_futures', asset: 1 },
      { assetClass: 'stock', asset: 1 },
    ]);
    expect(presentAssetClasses(by)).toEqual(['stock', 'kr_futures']);
  });

  it('계좌가 하나도 없으면 빈 배열이다', () => {
    expect(presentAssetClasses(accumulateAssetClasses([]))).toEqual([]);
  });

  it('값이 아직 없어도 죽지 않는다', () => {
    expect(presentAssetClasses(null)).toEqual([]);
    expect(presentAssetClasses(undefined)).toEqual([]);
  });
});

describe('assetClassFilterChips', () => {
  it('맨 앞은 언제나 전체다', () => {
    expect(assetClassFilterChips(accumulateAssetClasses([]), 'all')).toEqual(['all']);
  });

  it('계좌가 있는 자산군만 칩이 된다 — 눌러도 빈 목록인 칩을 늘어놓지 않는다', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'stock', asset: 1 },
      { assetClass: 'us_stock', asset: 1 },
    ]);
    expect(assetClassFilterChips(by, 'all')).toEqual(['all', 'stock', 'us_stock']);
  });

  it('지금 고른 칩은 계좌가 0개가 돼도 남는다(목록이 저 혼자 바뀌지 않게)', () => {
    const by = accumulateAssetClasses([{ assetClass: 'stock', asset: 1 }]);
    expect(assetClassFilterChips(by, 'futures')).toEqual(['all', 'stock', 'futures']);
  });

  it('고른 칩이 이미 있으면 두 번 넣지 않는다', () => {
    const by = accumulateAssetClasses([{ assetClass: 'stock', asset: 1 }]);
    expect(assetClassFilterChips(by, 'stock')).toEqual(['all', 'stock']);
  });

  it('PC 에서 만든 국내 선물 계좌도 골라 볼 수 있다', () => {
    const by = accumulateAssetClasses([
      { assetClass: 'stock', asset: 1 },
      { assetClass: 'kr_options', asset: 1 },
    ]);
    expect(assetClassFilterChips(by, 'all')).toEqual(['all', 'stock', 'kr_options']);
  });
});
