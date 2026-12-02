import { describe, it, expect } from 'vitest';
import {
  marketplaceFormPrefill,
  marketplacePrefillAppliedText,
  marketplacePrefillSkippedText,
  parseMarketplacePrefill,
  TRAILING_SIGN_SKIPPED,
} from './marketplacePrefill';

describe('marketplaceFormPrefill', () => {
  it('종목·목표·손절을 폼 값으로 옮긴다', () => {
    const { fields, skipped } = marketplaceFormPrefill({
      symbol: '005930', symbol_name: '삼성전자',
      entry_condition_type: 'price_below', entry_value: 70000,
      take_profit_pct: 3, stop_loss_pct: 1.5,
    });
    expect(fields.symbol).toBe('005930');
    expect(fields.symbolName).toBe('삼성전자');
    expect(fields.entryType).toBe('price_below');
    expect(fields.entryValue).toBe('70000');
    expect(fields.tpPct).toBe('3');
    expect(fields.slPct).toBe('1.5');
    expect(skipped).toEqual([]);
  });

  it('값 칸을 안 쓰는 진입은 값을 비운다 — 남은 숫자를 들고 가지 않는다', () => {
    const { fields } = marketplaceFormPrefill({ entry_condition_type: 'market', entry_value: 91000000 });
    expect(fields.entryType).toBe('market');
    expect(fields.entryValue).toBe('');
  });

  it('★조건검색식 진입은 옮기지 않는다 — 공유자의 조건식 번호다★', () => {
    const { fields, skipped } = marketplaceFormPrefill({ entry_condition_type: 'finq_condition', entry_value: 12 });
    expect(fields.entryType).toBeUndefined();
    expect(fields.entryValue).toBeUndefined();
    expect(skipped.join()).toContain('조건검색식');
  });

  it('★1회 투입액은 이 함수가 판정하지 않는다★ 값도 안 넣고 «못 옮겼다» 고도 안 한다 — 단위는 나중에 정해진다', () => {
    const { fields, skipped } = marketplaceFormPrefill({ entry_size_type: 'usdt', entry_size_value: 100 });
    expect(Object.values(fields)).not.toContain('100');
    // 판정은 `marketplaceSizePrefill` 이 단위가 정해진 뒤에 한다. 그 전에 «못 옮겼다» 고
    // 알리면, 실제로는 넣게 되는 경우(단위가 같을 때)에 거짓말이 된다.
    expect(skipped.join()).not.toContain('1회 투입');
  });

  it('트레일링은 두 값이 다 있을 때만 켠다', () => {
    expect(marketplaceFormPrefill({ trailing_arm_pct: 0.5, trailing_distance_pct: 0.3 }).fields)
      .toMatchObject({ useTrailing: true, trailArm: '0.5', trailDist: '0.3' });
    expect(marketplaceFormPrefill({ trailing_arm_pct: 0.5, trailing_distance_pct: null }).fields.useTrailing)
      .toBeUndefined();
  });

  /* ★상세가 «돈다» 고 말한 트레일링을 말없이 버리지 않는다★
     부호가 뒤집힌 설정은 엔진에서 **실제로 돌고**(거꾸로 돈다) 템플릿 상세도 그렇게
     적는다. 프리필은 그것을 옮기지 않는 것이 맞지만, 안 옮겼다는 말이 없으면 고객은
     상세에서 읽은 트레일링이 함께 들어간 줄 알고 등록한다(§178). */
  it('발동이 음수인 트레일링은 안 옮기고 **그 사실을 말한다**', () => {
    const r = marketplaceFormPrefill({ trailing_arm_pct: -5, trailing_distance_pct: 3 });
    expect(r.fields.useTrailing).toBeUndefined();
    expect(r.skipped).toContain(TRAILING_SIGN_SKIPPED);
    expect(marketplacePrefillAppliedText(r.skipped)).toContain('트레일링');
  });

  it('거리가 음수인 트레일링도 같다', () => {
    const r = marketplaceFormPrefill({ trailing_arm_pct: 3, trailing_distance_pct: -2 });
    expect(r.fields.useTrailing).toBeUndefined();
    expect(r.skipped).toContain(TRAILING_SIGN_SKIPPED);
  });

  /* 한쪽이 0·빈칸인 템플릿의 상세는 이미 「그대로 등록해도 익절·손절만 적용됩니다」를
     적었으므로, 안 옮긴 것이 고객이 읽은 것과 어긋나지 않는다 — 여기서 또 말하면
     같은 사실을 두 번 겁주는 것이다. 트레일링을 아예 안 쓰는 템플릿도 침묵이다. */
  it('한쪽이 0 이거나 트레일링을 안 쓰는 템플릿에는 한 글자도 안 붙인다', () => {
    for (const p of [
      { trailing_arm_pct: 0.5, trailing_distance_pct: 0 },
      { trailing_arm_pct: 0, trailing_distance_pct: 0.3 },
      { trailing_arm_pct: 0.5, trailing_distance_pct: null },
      {},
    ]) {
      const r = marketplaceFormPrefill(p);
      expect(r.skipped.join()).not.toContain('트레일링');
    }
    // 제대로 넣은 템플릿도 종전과 한 글자도 같다.
    expect(marketplaceFormPrefill({ trailing_arm_pct: 0.5, trailing_distance_pct: 0.3 }).skipped)
      .toHaveLength(0);
  });

  it('물타기는 차수>1 · 하락폭>0 일 때만 켠다 (하락 0 이면 2차를 안 산다)', () => {
    expect(marketplaceFormPrefill({ dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 2 }).fields)
      .toMatchObject({ dcaEnabled: true, dcaMaxTiers: '3', dcaDropPct: '5', dcaMultiplier: '2' });
    expect(marketplaceFormPrefill({ dca_max_tiers: 3, dca_drop_pct: 0 }).fields.dcaEnabled).toBeUndefined();
  });

  it('절반매도 — 값이 있으면 켜고 명시적 null 이면 끈다(전량)', () => {
    expect(marketplaceFormPrefill({ half_sell_pct: 1 }).fields)
      .toMatchObject({ halfSellEnabled: true, halfSellPct: '1' });
    expect(marketplaceFormPrefill({ half_sell_pct: null }).fields.halfSellEnabled).toBe(false);
    expect(marketplaceFormPrefill({}).fields.halfSellEnabled).toBeUndefined();
  });

  it('보유선을 옮긴다', () => {
    expect(marketplaceFormPrefill({ hold_line_pct: 10 }).fields)
      .toMatchObject({ holdLineEnabled: true, holdLinePct: '10' });
  });

  it('★자동보유선이 켜져 있으면 보유선을 끈다 — 엔진이 보유선을 평가조차 않는다★', () => {
    const { fields } = marketplaceFormPrefill({
      hold_line_pct: 10,
      auto_hold_enabled: true, auto_hold_first_pct: 3, auto_hold_step_pct: 3, auto_hold_scale_pct: 30,
    });
    expect(fields.autoHoldEnabled).toBe(true);
    expect(fields.holdLineEnabled).toBe(false);
    expect(fields).toMatchObject({ autoHoldFirst: '3', autoHoldStep: '3', autoHoldScale: '30' });
  });

  it('2026-09-03 이전 템플릿(자동보유선 칸 없음)은 아무것도 켜지 않는다', () => {
    const { fields } = marketplaceFormPrefill({ take_profit_pct: 2 });
    expect(fields.autoHoldEnabled).toBeUndefined();
    expect(fields.holdLineEnabled).toBeUndefined();
  });

  it('반복매매 — 켜져 있을 때만 최대 회차를 옮긴다', () => {
    expect(marketplaceFormPrefill({ recursive: true, recursive_max_cycles: 5 }).fields)
      .toMatchObject({ recursive: true, recursiveMax: '5' });
    expect(marketplaceFormPrefill({ recursive: false, recursive_max_cycles: 5 }).fields.recursiveMax)
      .toBeUndefined();
  });

  it('payload 가 없으면 아무 값도 만들지 않는다', () => {
    expect(marketplaceFormPrefill(null)).toEqual({ fields: {}, skipped: [] });
  });
});

describe('안내 문구', () => {
  it('못 옮긴 것이 없으면 아무 말도 하지 않는다', () => {
    expect(marketplacePrefillSkippedText([])).toBe('');
    expect(marketplacePrefillAppliedText([])).not.toContain('옮기지 못한');
  });
  it('못 옮긴 것이 있으면 «적용했다» 로 뭉뚱그리지 않는다', () => {
    const t = marketplacePrefillAppliedText(['1회 투입액 — 이유']);
    expect(t).toContain('1회 투입액');
    expect(t).toContain('옮기지 못한 설정');
  });
});

describe('parseMarketplacePrefill', () => {
  it('JSON 을 되읽는다', () => {
    expect(parseMarketplacePrefill(JSON.stringify({ symbol: '005930' }))).toEqual({ symbol: '005930' });
  });
  it('못 읽으면 null 이다 — 지어내지 않는다', () => {
    expect(parseMarketplacePrefill('{깨진')).toBeNull();
    expect(parseMarketplacePrefill('[1,2]')).toBeNull();
    expect(parseMarketplacePrefill(undefined)).toBeNull();
    expect(parseMarketplacePrefill('')).toBeNull();
  });
});
