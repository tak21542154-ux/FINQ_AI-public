import { describe, it, expect } from 'vitest';
import { ASSET_CLASS_NAMES, assetClassLabel, assetClassLabelOrNull } from './assetClassLabel';
import { orderTarget } from './phoneOrderTarget';

describe('assetClassLabel — 자산군 이름 한 벌', () => {
  it('폰이 고르게 하는 다섯 자산군을 전부 정식 명칭으로 적는다', () => {
    expect(assetClassLabel('stock')).toBe('국내주식');
    expect(assetClassLabel('us_stock')).toBe('해외주식');
    expect(assetClassLabel('crypto')).toBe('코인 KR');
    expect(assetClassLabel('spot')).toBe('코인 현물');
    expect(assetClassLabel('futures')).toBe('코인 선물');
  });

  it('PC 에서 만든 국내 선물·옵션 계좌도 이름이 있다(PC 와 같은 말)', () => {
    expect(assetClassLabel('kr_futures')).toBe('국내 선물');
    expect(assetClassLabel('kr_options')).toBe('국내 옵션');
  });

  it('★고친 것★ 내부 코드가 화면에 그대로 나가지 않는다', () => {
    // `app/scheduled-new.tsx` 는 `us_stock · 한국투자 해외주식` 이라 적고 있었다.
    for (const id of Object.keys(ASSET_CLASS_NAMES)) {
      expect(assetClassLabel(id)).not.toBe(id);
    }
  });

  it('표에 없으면 이름을 지어내지 않고 내부 코드를 그대로 적는다(§178)', () => {
    expect(assetClassLabel('kr_bond')).toBe('kr_bond');
    expect(assetClassLabelOrNull('kr_bond')).toBeNull();
  });

  it('값이 없으면 빈 칸이다 — 없는 자산군을 지어내지 않는다', () => {
    expect(assetClassLabel(null)).toBe('');
    expect(assetClassLabel(undefined)).toBe('');
    expect(assetClassLabel('   ')).toBe('');
    expect(assetClassLabelOrNull('')).toBeNull();
  });

  it('대소문자가 달라도 같은 이름이다', () => {
    expect(assetClassLabel('US_STOCK')).toBe('해외주식');
  });
});

describe('표를 한 벌로 모은 뒤에도 옛 동작이 그대로다', () => {
  it('주문 화면의 차단 사유는 아직 자산군 이름을 쓴다', () => {
    const t = orderTarget({ code: 'KRW-BTC', name: '비트코인', assetClass: 'crypto', price: 1 });
    expect(t.canOrder).toBe(false);
    expect(t.note).toContain('코인 KR');
  });

  it('모르는 자산군이면 코드를 노출하지 않고 「이 자산군」 이라 적는다', () => {
    const t = orderTarget({ code: 'X', name: 'X', assetClass: 'kr_bond' as never, price: 1 });
    expect(t.canOrder).toBe(false);
    expect(t.note).toContain('이 자산군');
    expect(t.note).not.toContain('kr_bond');
  });
});
