/**
 * marketAssetLabel — 전략마켓 배지의 자산군 이름 (BACKLOG ⓐ-2‴ᵖᶜ⁵)
 *
 * 못박는 것: 전략마켓이 폰의 다른 화면과 **같은 이름**을 쓴다는 것,
 * 그리고 `futures`(= CCXT 코인 선물)를 다시 「해외선물」이라 부르지 않는다는 것.
 */
import { describe, expect, it } from 'vitest';
import { marketAssetLabel } from './marketplace';
import { ASSET_CLASS_NAMES } from './assetClassLabel';

describe('marketAssetLabel — 자산군 이름은 폰 전체와 한 벌이다', () => {
  it.each(Object.entries(ASSET_CLASS_NAMES))('%s → 공용 표와 같은 이름 (%s)', (key, name) => {
    expect(marketAssetLabel(key)).toBe(name);
  });

  it('futures 는 코인 선물이다 — 「해외선물」이라 부르지 않는다', () => {
    // 백엔드 unified_registry: futures → CCXT(탭비트·바이비트·OKX·바이낸스).
    expect(marketAssetLabel('futures')).toBe('코인 선물');
    expect(marketAssetLabel('futures')).not.toContain('해외');
  });

  it('국내 거래소 코인(crypto)과 해외 현물(spot)을 같은 글자로 뭉치지 않는다', () => {
    expect(marketAssetLabel('crypto')).not.toBe(marketAssetLabel('spot'));
  });

  it('us_stock 은 다른 화면과 같이 해외주식이다', () => {
    expect(marketAssetLabel('us_stock')).toBe('해외주식');
  });
});

describe('marketAssetLabel — 조건식 universe 값도 받는다', () => {
  it('coin·all 은 자산군 표에 없는 조건식 대상이라 여기서 이어 적는다', () => {
    expect(marketAssetLabel('coin')).toBe('코인');
    expect(marketAssetLabel('all')).toBe('주식+코인');
  });

  it('universe 의 stock 은 자산군 표의 이름을 그대로 쓴다', () => {
    expect(marketAssetLabel('stock')).toBe('국내주식');
  });
});

describe('marketAssetLabel — 모르는 값은 지어내지 않는다 (§178)', () => {
  it('표에 없으면 서버가 준 값을 그대로 적는다', () => {
    expect(marketAssetLabel('bond_kr')).toBe('bond_kr');
  });

  it('값이 없으면 종전대로 - 이다', () => {
    expect(marketAssetLabel(undefined)).toBe('-');
    expect(marketAssetLabel(null)).toBe('-');
    expect(marketAssetLabel('   ')).toBe('-');
  });

  it('대소문자가 섞여 와도 같은 이름이다', () => {
    expect(marketAssetLabel('US_STOCK')).toBe('해외주식');
  });
});
