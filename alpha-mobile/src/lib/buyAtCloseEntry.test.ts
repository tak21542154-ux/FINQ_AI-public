import { describe, it, expect } from 'vitest';
import {
  buyAtCloseEntryVerdict,
  buyAtCloseEntryNote,
  scheduledBuyAtClose,
  BUY_AT_CLOSE_WINDOW_MIN,
} from './buyAtCloseEntry';

const stockOn = (closeTime = '15:20', entryConditionLabel = 'RSI≤') => ({
  assetClass: 'stock',
  buyAtClose: true,
  entryConditionLabel,
  closeTime,
});

describe('종가매수를 끄면 아무 말도 안 한다 — 지금까지의 폰 동작 그대로', () => {
  it('꺼져 있으면 note 가 없고 등록에도 안 실린다', () => {
    for (const assetClass of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      const v = buyAtCloseEntryVerdict({ assetClass, buyAtClose: false, closeTime: '15:20' });
      expect(v.kind).toBe('off');
      expect(v.sent).toBe(false);
      expect(v.note).toBeNull();
    }
  });
});

describe('★고객이 고른 진입 조건이 조용히 무시되는 것을 말한다(§178)★', () => {
  it('켜면 진입 조건·진입 가격을 보지 않는다고 적고, 조건 이름을 그대로 적는다', () => {
    const v = buyAtCloseEntryVerdict(stockOn('15:20', 'RSI≤'));
    expect(v.kind).toBe('runs');
    expect(v.sent).toBe(true);
    expect(v.note).toContain('RSI≤');
    expect(v.note).toContain('진입 조건');
    expect(v.note).toContain('진입 가격');
  });

  it('실행 시각은 화면의 마감 시각을 그대로 적는다 — 15:20 으로 바꿔 적지 않는다', () => {
    expect(buyAtCloseEntryNote(stockOn('14:00'))).toContain('14:00');
    expect(buyAtCloseEntryNote(stockOn('14:00'))).not.toContain('15:20');
  });

  it('창 길이는 엔진 기본값(15분)과 같은 수를 적는다', () => {
    expect(BUY_AT_CLOSE_WINDOW_MIN).toBe(15);
    expect(buyAtCloseEntryNote(stockOn())).toContain('15분');
  });

  it('휴장일에는 사지 않는다는 것도 적는다 — 엔진이 그렇게 돈다', () => {
    expect(buyAtCloseEntryNote(stockOn())).toContain('휴장일');
  });

  it('마감 시각 칸이 비어 있으면 서버 기본값 15:20 으로 적는다', () => {
    expect(buyAtCloseEntryNote({ assetClass: 'stock', buyAtClose: true, closeTime: '' })).toContain('15:20');
    expect(buyAtCloseEntryNote({ assetClass: 'stock', buyAtClose: true })).toContain('15:20');
  });

  it('진입 조건 라벨이 없어도 무엇이 무시되는지는 말한다', () => {
    const note = buyAtCloseEntryNote({ assetClass: 'stock', buyAtClose: true, closeTime: '15:20' });
    expect(note).toContain('진입 조건');
    expect(note).not.toContain("''");
  });
});

describe('★국내주식이 아니면 켜도 등록에 안 실린다 — 그 사실을 말한다★', () => {
  it('코인 인스턴스에서 켜 두면 안 실린다고 알린다', () => {
    for (const assetClass of ['us_stock', 'crypto', 'spot', 'futures']) {
      const v = buyAtCloseEntryVerdict({ assetClass, buyAtClose: true, closeTime: '15:20' });
      expect(v.kind).toBe('dropped');
      expect(v.sent).toBe(false);
      expect(v.note).toContain('국내주식');
    }
  });
});

describe('등록 몸통에 실리는 값 — PC(`isStock && buyAtClose`) 와 같은 조건', () => {
  it('국내주식 + 켜짐 일 때만 true', () => {
    expect(scheduledBuyAtClose({ assetClass: 'stock', buyAtClose: true })).toBe(true);
    expect(scheduledBuyAtClose({ assetClass: 'stock', buyAtClose: false })).toBe(false);
    for (const assetClass of ['us_stock', 'crypto', 'spot', 'futures']) {
      expect(scheduledBuyAtClose({ assetClass, buyAtClose: true })).toBe(false);
    }
  });

  it('판정의 sent 와 실제로 싣는 값이 어긋나지 않는다', () => {
    for (const assetClass of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      for (const buyAtClose of [true, false]) {
        expect(buyAtCloseEntryVerdict({ assetClass, buyAtClose }).sent).toBe(
          scheduledBuyAtClose({ assetClass, buyAtClose }),
        );
      }
    }
  });
});

describe('§178 — 고지는 금액·수익을 말하지 않는다', () => {
  it('원·달러·수익·손실 같은 말이 없다', () => {
    const notes = [
      buyAtCloseEntryNote(stockOn()),
      buyAtCloseEntryNote({ assetClass: 'crypto', buyAtClose: true }),
    ];
    for (const n of notes) {
      expect(n).not.toBeNull();
      for (const banned of ['원', '$', '수익', '손실', '%']) {
        expect(n!).not.toContain(banned);
      }
    }
  });
});
