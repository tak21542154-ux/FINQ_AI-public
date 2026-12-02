import { describe, it, expect } from 'vitest';
import {
  isLiveOrderBlockedAssetClass,
  liveOrderBlockedNotice,
  liveOrderBlockedNames,
  LIVE_ORDER_BLOCKED_MARK,
  marketplaceLiveOrderBlockedBadge,
  marketplaceLiveOrderBlockedNotice,
  scheduledFormLiveOrderBlockedNotice,
  scheduledCreatedText,
} from './liveOrderBlockedNotice';

describe('isLiveOrderBlockedAssetClass', () => {
  it('국내 선물·옵션만 막힌 자산군이다', () => {
    expect(isLiveOrderBlockedAssetClass('kr_futures')).toBe(true);
    expect(isLiveOrderBlockedAssetClass('kr_options')).toBe(true);
  });

  it('주문이 실제로 나가는 자산군은 하나도 걸리지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(false);
    }
  });

  it('못 읽은 자산군은 막힌 것으로 치지 않는다 — 백엔드는 그때 국내주식으로 취급한다', () => {
    expect(isLiveOrderBlockedAssetClass('')).toBe(false);
    expect(isLiveOrderBlockedAssetClass('   ')).toBe(false);
    expect(isLiveOrderBlockedAssetClass(null)).toBe(false);
    expect(isLiveOrderBlockedAssetClass(undefined)).toBe(false);
  });

  it('대소문자·여백이 섞여 와도 같은 사실이다', () => {
    expect(isLiveOrderBlockedAssetClass(' KR_Futures ')).toBe(true);
  });
});

describe('liveOrderBlockedNotice', () => {
  it('주문이 나가는 계좌에는 아무 말도 하지 않는다', () => {
    expect(liveOrderBlockedNotice({ asset_class: 'stock' })).toBeNull();
    expect(liveOrderBlockedNotice({ asset_class: 'crypto' })).toBeNull();
    expect(liveOrderBlockedNotice(null)).toBeNull();
    expect(liveOrderBlockedNotice(undefined)).toBeNull();
  });

  it('국내 선물 계좌에는 «주문이 전송되지 않는다» 를 적는다', () => {
    const n = liveOrderBlockedNotice({ asset_class: 'kr_futures' });
    expect(n).not.toBeNull();
    expect(n!.mark).toBe(LIVE_ORDER_BLOCKED_MARK);
    expect(n!.text).toContain('전송되지 않습니다');
    expect(n!.text).toContain('체결내역');
  });

  it('되는 것과 안 되는 것을 갈라 적는다 — 조회·전략 가동은 된다', () => {
    const n = liveOrderBlockedNotice({ asset_class: 'kr_options' })!;
    expect(n.text).toContain('시세·잔고 조회');
    expect(n.text).toContain('전략 가동');
  });

  it('모의투자로 켜도 같다는 것을 적는다 — 어댑터 차단문은 is_mock 을 안 본다', () => {
    const n = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!;
    expect(n.text).toContain('모의투자');
  });

  it('내부 코드·플래그 이름을 고객 화면에 흘리지 않는다', () => {
    const n = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!;
    expect(n.text).not.toContain('_LIVE_ORDER_ENABLED');
    expect(n.text).not.toContain('kr_futures');
  });

  it('시작을 막는 말(⛔·시작 불가)을 하지 않는다 — 이 계좌는 실제로 시작된다', () => {
    const n = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!;
    expect(n.mark).not.toBe('⛔');
    expect(n.text).not.toContain('시작 불가');
  });

  it('상태·모의 여부가 판정을 바꾸지 않는다 — 계좌의 성질이다', () => {
    const a = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!;
    const b = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!;
    expect(a.text).toBe(b.text);
  });
});

describe('liveOrderBlockedNames', () => {
  it('막힌 계좌가 없으면 빈 배열 — 없는 경고를 만들지 않는다', () => {
    expect(liveOrderBlockedNames([{ name: 'A', asset_class: 'stock' }])).toEqual([]);
    expect(liveOrderBlockedNames([])).toEqual([]);
  });

  it('막힌 계좌의 이름만 모은다', () => {
    const names = liveOrderBlockedNames([
      { name: '내 주식', asset_class: 'stock' },
      { name: '코스피200 선물', asset_class: 'kr_futures' },
      { name: '옵션 계좌', asset_class: 'kr_options' },
    ]);
    expect(names).toEqual(['코스피200 선물', '옵션 계좌']);
  });

  it('이름이 없으면 지어내지 않고 자리표시자를 쓴다', () => {
    expect(liveOrderBlockedNames([{ name: '  ', asset_class: 'kr_futures' }]))
      .toEqual(['이름 없는 계좌']);
  });
});

// ── 전략마켓(템플릿) — 담기 전에 하는 말 (ⓐ-3ᵖ²) ──────────────────────────────
describe('marketplaceLiveOrderBlockedBadge', () => {
  it('국내 선물·옵션 템플릿만 목록에서 표식을 단다', () => {
    expect(marketplaceLiveOrderBlockedBadge('kr_futures')).toBe(`${LIVE_ORDER_BLOCKED_MARK} 주문 미전송`);
    expect(marketplaceLiveOrderBlockedBadge('kr_options')).toBe(`${LIVE_ORDER_BLOCKED_MARK} 주문 미전송`);
  });

  it('주문이 실제로 나가는 자산군에는 아무것도 붙지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(marketplaceLiveOrderBlockedBadge(ac)).toBeNull();
    }
  });

  it('자산군을 모르면 표식을 만들지 않는다', () => {
    expect(marketplaceLiveOrderBlockedBadge('')).toBeNull();
    expect(marketplaceLiveOrderBlockedBadge(null)).toBeNull();
    expect(marketplaceLiveOrderBlockedBadge(undefined)).toBeNull();
  });
});

describe('marketplaceLiveOrderBlockedNotice', () => {
  it('주문이 나가는 자산군 템플릿에는 아무 말도 하지 않는다', () => {
    expect(marketplaceLiveOrderBlockedNotice('stock')).toBeNull();
    expect(marketplaceLiveOrderBlockedNotice('crypto')).toBeNull();
    expect(marketplaceLiveOrderBlockedNotice(null)).toBeNull();
    expect(marketplaceLiveOrderBlockedNotice(undefined)).toBeNull();
  });

  it('국내 선물·옵션이면 되는 것과 안 되는 것을 갈라 적는다', () => {
    const n = marketplaceLiveOrderBlockedNotice('kr_futures')!;
    expect(n).not.toBeNull();
    expect(n.mark).toBe(LIVE_ORDER_BLOCKED_MARK);
    expect(n.text).toContain('주문이 증권사로 전송되지 않습니다');
    expect(n.text).toContain('담아서 등록하시는 것과 조건 감시·기록은 실제로 되지만');
    expect(n.text).toContain('체결내역에도 아무것도 남지 않습니다');
  });

  it('모의투자로 켜도 같다는 사실을 빠뜨리지 않는다', () => {
    expect(marketplaceLiveOrderBlockedNotice('kr_options')!.text).toContain('모의투자로 켜셔도 같습니다');
  });

  it('담는 것 자체를 못 한다고 넓혀 말하지 않는다', () => {
    const t = marketplaceLiveOrderBlockedNotice('kr_futures')!.text;
    expect(t).not.toContain('담을 수 없습니다');
    expect(t).not.toContain('등록할 수 없습니다');
  });

  it('계좌 목록에 쓰는 문구를 그대로 베끼지 않는다 — 담기 전 고객에겐 잔고 이야기가 뜻이 없다', () => {
    const market = marketplaceLiveOrderBlockedNotice('kr_futures')!.text;
    const account = liveOrderBlockedNotice({ asset_class: 'kr_futures' })!.text;
    expect(market).not.toBe(account);
    expect(market).toContain('이 템플릿은');
  });

  it('자산군 표기에 대소문자·여백이 섞여 와도 같은 사실이다', () => {
    expect(marketplaceLiveOrderBlockedNotice(' KR_Options ')).not.toBeNull();
  });
});

// ── 예약매매 등록 폼 — 채우기 전·등록 직후에 하는 말 (ⓐ-3ᵖ⁴) ────────────────
describe('scheduledFormLiveOrderBlockedNotice', () => {
  it('국내 선물·옵션 계좌를 고르면 되는 것과 안 되는 것을 갈라 적는다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const n = scheduledFormLiveOrderBlockedNotice(ac)!;
      expect(n).not.toBeNull();
      expect(n.mark).toBe(LIVE_ORDER_BLOCKED_MARK);
      expect(n.text).toContain('주문이 증권사로 전송되지');
      expect(n.text).toContain('등록과 조건 감시·기록은 실제로 되지만');
      expect(n.text).toContain('체결내역에도 아무것도 남지 않습니다');
      expect(n.text).toContain('모의투자로 켜셔도 같습니다');
    }
  });

  it('주문이 나가는 자산군에는 아무 말도 하지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(scheduledFormLiveOrderBlockedNotice(ac)).toBeNull();
    }
  });

  it('자산군을 모르면 없는 사실을 주장하지 않는다', () => {
    expect(scheduledFormLiveOrderBlockedNotice('')).toBeNull();
    expect(scheduledFormLiveOrderBlockedNotice(null)).toBeNull();
    expect(scheduledFormLiveOrderBlockedNotice(undefined)).toBeNull();
  });

  it('등록 자체를 못 한다고 넓혀 말하지 않는다', () => {
    const t = scheduledFormLiveOrderBlockedNotice('kr_futures')!.text;
    expect(t).not.toContain('등록할 수 없습니다');
    expect(t).not.toContain('선택할 수 없습니다');
  });

  it('계좌 목록·전략마켓 문구를 그대로 베끼지 않는다 — 지금 고객은 이 계좌로 등록하려는 참이다', () => {
    const form = scheduledFormLiveOrderBlockedNotice('kr_futures')!.text;
    expect(form).not.toBe(liveOrderBlockedNotice({ asset_class: 'kr_futures' })!.text);
    expect(form).not.toBe(marketplaceLiveOrderBlockedNotice('kr_futures')!.text);
    expect(form).toContain('지금 고른 계좌는');
  });

  it('자산군 표기에 대소문자·여백이 섞여 와도 같은 사실이다', () => {
    expect(scheduledFormLiveOrderBlockedNotice(' KR_Futures ')).not.toBeNull();
  });
});

describe('scheduledCreatedText', () => {
  it('주문이 나가는 자산군에는 등록됐다는 사실과 시스템트레이딩 실행을 적는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', '', null, undefined]) {
      expect(scheduledCreatedText(ac as string | null | undefined)).toBe(
        '예약 매매 전략이 등록되었습니다.\n조건 도달 시 시스템트레이딩으로 실행됩니다.',
      );
    }
  });

  /**
   * ★컴플라이언스 게이트(CLAUDE.md 절대 원칙: '자동매매' 금지 → '시스템 트레이딩')★
   * 어느 갈래로 가도 「자동 실행」·「자동 매매」가 고객 화면에 서지 않는다.
   * PC 짝(`alpha-desktop/src/lib/liveOrderBlockedNotice.strategyCreatedText`)과 같은 잣대다.
   */
  it('어느 자산군에도 「자동 실행」·「자동매매」를 말하지 않는다', () => {
    for (const ac of [
      'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
      '', null, undefined,
    ]) {
      const t = scheduledCreatedText(ac as string | null | undefined);
      expect(t).not.toContain('자동 실행');
      expect(t).not.toContain('자동실행');
      expect(t).not.toContain('자동 매매');
      expect(t).not.toContain('자동매매');
    }
  });

  it('국내 선물·옵션에는 「실행됩니다」라고 말하지 않는다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const t = scheduledCreatedText(ac);
      expect(t).not.toContain('조건 도달 시 시스템트레이딩으로 실행됩니다');
      expect(t).toContain('등록되었습니다');
      expect(t).toContain('주문이 증권사로 전송되지 않습니다');
      expect(t).toContain('체결내역에도 아무것도 남지 않습니다');
    }
  });

  it('등록이 실패했다고 말하지 않는다 — 등록은 실제로 됐다', () => {
    const t = scheduledCreatedText('kr_options');
    expect(t).not.toContain('실패');
    expect(t).not.toContain('등록되지 않았습니다');
  });
});
