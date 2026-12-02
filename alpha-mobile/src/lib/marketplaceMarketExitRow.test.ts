/**
 * 전략마켓 상세 «청산 주문(`use_market_exit`)» 행 — 폰 (2026-10-14)
 *
 * 이 행이 없어서 ⟪익절·손절을 시장가로 던지는 전략⟫ 과 ⟪그 시점 조회가에 지정가로
 * 걸어 두어 **안 채워질 수 있는** 전략⟫ 이 설정 표에서 한 글자도 다르지 않았다.
 * 값은 게시본에 실려 온다(`marketplace.py` `STRATEGY_SETTING_FIELDS:73`).
 */
import { describe, it, expect } from 'vitest';
import { marketExitRowVerdict, marketExitRowApplies } from './marketplaceMarketExitRow';
import { sellAtCloseRowVerdict } from './marketplaceSellAtCloseRow';

describe('marketplaceMarketExitRow', () => {
  it('칸이 없는 옛 게시본에는 한 글자도 적지 않는다(§178 — 서버 기본값으로 단정하지 않는다)', () => {
    for (const v of [undefined, null]) {
      const r = marketExitRowVerdict({ useMarketExit: v as never });
      expect(r.kind).toBe('absent');
      expect(r.value).toBeNull();
      expect(r.note).toBeNull();
      expect(marketExitRowApplies({ useMarketExit: v as never })).toBe(false);
    }
  });

  it('시장가 청산은 체결 우선이라고만 적고 고지를 붙이지 않는다', () => {
    const r = marketExitRowVerdict({ useMarketExit: true });
    expect(r.kind).toBe('market');
    expect(r.value).toBe('시장가 (체결 우선)');
    expect(r.note).toBeNull();
    expect(marketExitRowApplies({ useMarketExit: true })).toBe(true);
  });

  it('지정가 청산은 ★체결되지 않을 수 있다★ 를 값 칸에 적는다', () => {
    const r = marketExitRowVerdict({ useMarketExit: false });
    expect(r.kind).toBe('limit');
    expect(r.value).toBe('지정가 (체결되지 않을 수 있음)');
    expect(r.note).toContain('체결되지 않고');
    expect(marketExitRowApplies({ useMarketExit: false })).toBe(true);
  });

  it('지정가 고지는 ★청산 전부★ 가 그 방식으로 나간다고 적는다(엔진이 읽는 네 자리)', () => {
    const note = marketExitRowVerdict({ useMarketExit: false }).note!;
    for (const word of ['익절', '손절', '트레일링', '보유선', '절반매도', '자동보유선', '분할매도', '종가매도']) {
      expect(note).toContain(word);
    }
    // 매수(진입)는 이 값을 보지 않는다 — 없는 말을 적지 않는다(§178).
    expect(note).not.toContain('진입');
  });

  it('두 값이 ★다른 글자★ 다 — 같으면 이 행을 세우는 뜻이 없다', () => {
    const a = marketExitRowVerdict({ useMarketExit: true }).value;
    const b = marketExitRowVerdict({ useMarketExit: false }).value;
    expect(a).not.toBe(b);
  });

  // ★같은 표가 두 말을 하면 안 된다★ 종가매도 행은 여태 「시장가 청산」 을 못박았는데
  // 엔진의 종가청산도 `use_market_exit` 를 탄다(`_execute_exit` → `:2582`).
  it('종가매도 행이 ★이 행과 어긋나지 않는다★ — 끈 전략에는 지정가라고 적는다', () => {
    const base = { sellAtClose: true, assetClass: 'stock', closeTimeKst: '15:20' } as const;
    const mkt = sellAtCloseRowVerdict({ ...base, useMarketExit: true });
    expect(mkt.value).toContain('시장가 청산');
    const lim = sellAtCloseRowVerdict({ ...base, useMarketExit: false });
    expect(lim.value).toContain('지정가 청산');
    expect(lim.value).not.toContain('시장가');
    expect(lim.note!).toContain('전량 지정가로 팝니다');
    // 모르는 회(옛 게시본)는 종전 글자 그대로다 — 글자가 조용히 바뀌지 않는다.
    expect(sellAtCloseRowVerdict(base).value).toBe(mkt.value);
  });
});
