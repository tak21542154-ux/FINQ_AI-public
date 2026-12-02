import { describe, it, expect } from 'vitest';
import { pickInstanceForAsset } from './instanceForAsset';

/** `scheduled-new.tsx` 의 `preset_asset_class` 효과에 있던 규칙 그대로다. */
describe('pickInstanceForAsset', () => {
  const list = [
    { id: 1, asset_class: 'stock', status: 'stopped' },
    { id: 2, asset_class: 'spot', status: 'stopped' },
    { id: 3, asset_class: 'stock', status: 'running' },
  ];

  it('자산군이 같은 계좌 중 실행중인 것을 고른다', () => {
    expect(pickInstanceForAsset(list, 'stock')?.id).toBe(3);
  });

  it('실행중이 없으면 첫 번째를 고른다', () => {
    expect(pickInstanceForAsset(list, 'spot')?.id).toBe(2);
  });

  it('맞는 계좌가 없으면 아무것도 고르지 않는다 — 틀린 계좌를 골라 두면 그대로 등록된다', () => {
    expect(pickInstanceForAsset(list, 'futures')).toBeNull();
  });

  it('자산군이 없으면 고르지 않는다', () => {
    expect(pickInstanceForAsset(list, null)).toBeNull();
    expect(pickInstanceForAsset(list, '')).toBeNull();
  });

  it('목록이 비어도 터지지 않는다', () => {
    expect(pickInstanceForAsset([], 'stock')).toBeNull();
  });

  /* ★2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ★ 이 함수가 고른 계좌 위에서 예약 매매가
     등록된다. 붙을 어댑터가 없는 증권사의 계좌를 골라 두면, 고객은 계좌 칸을
     한 번도 안 건드리고 [등록] 을 눌러 영영 안 나가는 예약을 만든다(§178). */
  describe('죽은 계좌는 자동으로 골라 두지 않는다', () => {
    it('«실행중» 이어도 어댑터가 없는 증권사면 건너뛴다 — 백엔드가 그 상태를 그냥 커밋한다', () => {
      const rows = [
        { id: 10, asset_class: 'stock', status: 'running', broker_type: 'yuanta' },
        { id: 11, asset_class: 'stock', status: 'stopped', broker_type: 'kis' },
      ];
      expect(pickInstanceForAsset(rows, 'stock')?.id).toBe(11);
    });

    it('해외주식 IBKR·Schwab·TD 도 같은 판정이다', () => {
      const rows = [
        { id: 20, asset_class: 'us_stock', status: 'running', broker_type: 'ibkr' },
        { id: 21, asset_class: 'us_stock', status: 'running', broker_type: 'schwab' },
        { id: 22, asset_class: 'us_stock', status: 'stopped', broker_type: 'alpaca' },
      ];
      expect(pickInstanceForAsset(rows, 'us_stock')?.id).toBe(22);
    });

    it('자산군 계좌가 «전부» 죽었으면 아무것도 고르지 않는다 — 대신 하나를 세우지 않는다', () => {
      const rows = [
        { id: 30, asset_class: 'us_stock', status: 'running', broker_type: 'ibkr' },
        { id: 31, asset_class: 'us_stock', status: 'stopped', broker_type: 'tdameritrade' },
      ];
      expect(pickInstanceForAsset(rows, 'us_stock')).toBeNull();
    });

    it('broker_type 을 모르면 죽었다고 말하지 않는다 — 근거 없이 막지 않는다(§178)', () => {
      const rows = [
        { id: 40, asset_class: 'stock', status: 'running', broker_type: undefined },
        { id: 41, asset_class: 'stock', status: 'stopped', broker_type: 'kis' },
      ];
      expect(pickInstanceForAsset(rows, 'stock')?.id).toBe(40);
    });
  });
});
