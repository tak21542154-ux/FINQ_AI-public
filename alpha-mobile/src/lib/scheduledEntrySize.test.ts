import { describe, expect, it } from 'vitest';
import { scheduledEntrySizeError, scheduledEntryAmountZeroQtyError } from './scheduledEntrySize';

//: 폰 「예약 매매 등록」 ‹진입 사이즈› 앞문. PC 짝(`alpha-desktop/.../scheduledEntry.test.ts`)
//: 과 ★같은 잣대★ 를 본다 — 막는 두 경우는 엔진이 수량 0 을 돌려주는 것이 소스로
//: 증명되는 것만이다(`_calc_qty` 의 `if qty > 0` · `_STOCK_LIKE` 의 `int(qty)`).
describe('scheduledEntrySizeError — 수량이 0 이 될 값은 등록 전에 막는다', () => {
  const SIZE_TYPES = ['usdt', 'krw', 'shares'];

  it('빈칸·공백·0 은 종전 그 한 마디 그대로다', () => {
    for (const t of SIZE_TYPES) {
      for (const raw of ['', '   ', '0', '0.0', '-0']) {
        expect(scheduledEntrySizeError(t, raw, 'stock')).toBe('사이즈 입력');
      }
    }
  });

  //: ★종전 폰이 그냥 통과시켰던 글자들★ `Number('.')` 은 NaN 이고 `NaN <= 0` 은
  //: false 라 문을 지나갔다 → JSON `null` → 서버 422(파이단틱 영문).
  it('숫자로 안 읽히는 글자는 서버 422 로 보내지 않고 여기서 막는다', () => {
    for (const t of SIZE_TYPES) {
      for (const raw of ['.', '-', 'abc', '1,000', '+']) {
        expect(scheduledEntrySizeError(t, raw, 'stock')).toBe('사이즈 입력');
      }
    }
  });

  it('음수는 전 자산군·전 단위에서 막고 ★왜★ 를 말한다', () => {
    for (const t of SIZE_TYPES) {
      for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
        const err = scheduledEntrySizeError(t, '-100000', ac);
        expect(err).toContain('0보다 커야 합니다');
        expect(err).toContain('진입하지 않습니다');
      }
    }
  });

  it('‹수량› 1 미만은 주식류·국내 파생에서 막고 ★그 계좌의 단위 글자★ 로 말한다', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).toContain('1주 이상');
    expect(scheduledEntrySizeError('shares', '0.5', 'us_stock')).toContain('1주 이상');
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_futures')).toContain('1계약 이상');
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_options')).toContain('1계약 이상');
  });

  //: 「0주 으로」 는 틀린 말이다 — 받침 없는 「주」·「개」 에는 「로」 가 붙는다.
  //: 서버 짝(`scheduled_strategy._shares_floor_note`)도 같은 셈으로 고른다.
  it('조사를 받침으로 고른다 — 「0주로」·「0계약으로」', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).toContain('0주로 내려가');
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_futures')).toContain('0계약으로 내려가');
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).not.toContain('0주 으로');
  });

  it('소수 수량이 그대로 나가는 코인·글로벌은 ‹수량› 1 미만을 막지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      expect(scheduledEntrySizeError('shares', '0.01', ac)).toBeNull();
    }
  });

  //: ★이 시험이 보는 것은 ⟪정수 내림⟫ 하나다★ (2026-10-15 · 조각 `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ`)
  //: 금액 단위는 엔진이 `int()` 로 내리지 않으므로 ⟪1 미만⟫ 이라는 사유로는 막히지
  //: 않는다 — 그 사실은 그대로다. 다만 ⟪코인 0.5원⟫ 은 그 뒤에 선 ★거래소 최소
  //: 주문금액★ 문이 잡는다. 두 사유를 뭉쳐 세면 한쪽이 사라져도 초록이라 가려 센다.
  it('금액 단위는 ⟪1 미만⟫ 이라는 사유로는 막지 않는다 — 엔진이 내리지 않는다', () => {
    for (const t of ['usdt', 'krw']) {
      for (const ac of ['stock', 'kr_futures', 'crypto']) {
        expect(String(scheduledEntrySizeError(t, '0.5', ac) ?? '')).not.toContain('미만은 0');
      }
    }
    // 정수 내림이 없는 자산군·단위는 종전처럼 ★통째로 침묵★ 한다.
    expect(scheduledEntrySizeError('usdt', '0.5', 'crypto')).toBeNull();
    expect(scheduledEntrySizeError('krw', '0.5', 'stock')).toBeNull();
    expect(scheduledEntrySizeError('krw', '0.5', 'kr_futures')).toBeNull();
    // ★코인 0.5원은 ⟪다른 사유⟫ 로 막힌다★ 거래소가 5,000원 미만을 거절한다.
    expect(scheduledEntrySizeError('krw', '0.5', 'crypto')).toContain('거래소 최소 주문금액');
  });

  it('★상한은 세지 않는다★ 증거금 계좌는 큰 수량이 실제로 체결된다(§178)', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(scheduledEntrySizeError('krw', '999999999', ac)).toBeNull();
      expect(scheduledEntrySizeError('shares', '100000', ac)).toBeNull();
    }
  });

  it('종전에 통과하던 폰 기본값들은 한 건도 막지 않는다', () => {
    // 폼 기본값은 `sizeTypeForAsset` 가 고르고 `DEFAULT_ENTRY_SIZE` 가 채운다.
    expect(scheduledEntrySizeError('krw', '100000', 'stock')).toBeNull();
    expect(scheduledEntrySizeError('shares', '1', 'kr_futures')).toBeNull();
    expect(scheduledEntrySizeError('shares', '1', 'stock')).toBeNull();
    expect(scheduledEntrySizeError('usdt', '50', 'spot')).toBeNull();
  });

  it('자산군을 못 읽은 회에는 ‹수량› 을 막지 않는다 — 지어내지 않는다(§178)', () => {
    expect(scheduledEntrySizeError('shares', '0.5', '')).toBeNull();
    expect(scheduledEntrySizeError('shares', '0.5', null)).toBeNull();
    expect(scheduledEntrySizeError('shares', '0.5', undefined)).toBeNull();
    // 음수·글자는 자산군을 몰라도 막는다 — 단위 글자가 필요 없다.
    expect(scheduledEntrySizeError('shares', '-1', null)).toContain('0보다 커야 합니다');
    expect(scheduledEntrySizeError('shares', '.', null)).toBe('사이즈 입력');
  });

  //: ── 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᑫᵗʸᶠˡʳ`(2026-10-09) — 분할매수가 그 1 미만을 «만든다» ──
  //:    PC 짝(`alpha-desktop/.../scheduledEntry.test.ts` 의 같은 describe)과 ★같은 잣대★ 다.
  //:    근거: `tranche_size = entry_size_value / count`(`engine:3625` · 나머지를 마지막
  //:    조각에 몰아주는 줄은 0줄) → `shares` 는 `qty = size_value` 그대로(`:1805`) →
  //:    주식류·국내 파생은 `int(qty)`(`:1829`) ⇒ `수량 ÷ 횟수 < 1` 이면 모든 조각이 0.
  //:    문장은 서버 짝(`scheduled_shares_below_one_reason`)의 실측 출력 그대로다.
  it('★수량 ÷ 분할매수 횟수 < 1 이면 막는다 — 서버가 400 으로 거절하는 그 값★', () => {
    // 국내 선물 계좌의 기본 상태 그대로다 — 수량 1계약(미리 채워진 값) × 분할 3회(기본값).
    expect(scheduledEntrySizeError('shares', '1', 'kr_futures', 3)).toBe(
      '수량은 분할매수 횟수 이상이어야 합니다(최소 3계약) — 1계약 ÷ 3회 = 한 조각 0.3333계약이고, ' +
        '1계약 미만인 조각은 0계약으로 내려가 조건에 닿아도 한 조각도 진입하지 않습니다',
    );
    expect(scheduledEntrySizeError('shares', '3', 'stock', 5)).toBe(
      '수량은 분할매수 횟수 이상이어야 합니다(최소 5주) — 3주 ÷ 5회 = 한 조각 0.6주이고, ' +
        '1주 미만인 조각은 0주로 내려가 조건에 닿아도 한 조각도 진입하지 않습니다',
    );
  });

  it('★「횟수 이상」 이 아니라 `v / count < 1` 로 센다 — 엔진이 그 순서로 센다★', () => {
    // `2.5주 ÷ 2회 = 1.25` → `int` → 1 ⇒ 실제로 주문이 나간다. 막으면 되는 등록을 막는다.
    expect(scheduledEntrySizeError('shares', '2.5', 'stock', 2)).toBeNull();
    expect(scheduledEntrySizeError('shares', '3', 'stock', 3)).toBeNull();
    expect(scheduledEntrySizeError('shares', '20', 'kr_futures', 20)).toBeNull();
  });

  it('★분할매수를 켜지 않은 고객은 한 글자도 안 바뀐다★', () => {
    for (const count of [undefined, null, 1, '1', 0, -3, 'abc', NaN]) {
      expect(scheduledEntrySizeError('shares', '1', 'kr_futures', count as never)).toBeNull();
    }
  });

  it('금액 단위·코인·자산군 모르는 회는 분할 횟수를 봐도 침묵한다(§178)', () => {
    // 금액(`krw`·`usdt`)은 ÷현재가 라서 0 이 될지 등록 시점에 모른다 — 형제 문의 몫이다.
    expect(scheduledEntrySizeError('krw', '100000', 'stock', 5)).toBeNull();
    expect(scheduledEntrySizeError('percent_balance', '20', 'stock', 5)).toBeNull();
    // 코인·현물은 엔진에 `int()` 가 없다 — 0.2개도 그대로 나간다.
    expect(scheduledEntrySizeError('shares', '1', 'coin', 5)).toBeNull();
    expect(scheduledEntrySizeError('shares', '1', 'spot', 5)).toBeNull();
    expect(scheduledEntrySizeError('shares', '1', null, 5)).toBeNull();
  });

  it('1 미만은 ★분할 횟수를 보기 전에★ 제 문장으로 막는다 — 두 말을 겹치지 않는다', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'kr_futures', 3)).toContain('1계약 이상');
    expect(scheduledEntrySizeError('shares', '0.5', 'kr_futures', 3)).not.toContain('분할매수 횟수');
  });
});

//: ── 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊅ — ‹가격이상› × 금액 × 주식류 는 등록 순간 0주가 증명된다 ──
//:    PC 짝(`alpha-desktop/.../scheduledEntry.test.ts` 의 같은 describe)과 ★같은 잣대★ 다.
//:    근거: 발화 `current_price >= entry_value`(engine:401) · `qty = size/current_price`
//:    (:1787) · 주식류 `int(qty)`(:1812) ⇒ 사이즈 < 진입가 이면 qty < 1 이고 0 이다.
//:    금액 단위 글자는 폰 화면이 칸 옆에 찍는 `sizeUnitText` 의 답이다(「원」·「USDT」·「USD($)」).
describe('scheduledEntryAmountZeroQtyError — 폰도 같은 0주 전략을 등록 전에 막는다', () => {
  const STOCK_LIKE = ['stock', 'us_stock', 'kr_futures', 'kr_options'];

  it('주식류·국내 파생에서 ‹가격이상› 사이즈가 진입 가격보다 작으면 막는다', () => {
    for (const ac of STOCK_LIKE) {
      const msg = scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', ac, '원');
      expect(msg).toContain('사이즈는 진입 가격보다 커야 합니다');
      expect(msg).toContain('진입하지 않습니다');
    }
  });

  it('수량 단위와 조사를 그 계좌의 말로 적는다 — 「0주로」·「0계약으로」·새 낱말 0개', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', 'stock', '원'))
      .toContain('1주 미만이 되어 0주로 내려가');
    expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', 'kr_futures', '원'))
      .toContain('1계약 미만이 되어 0계약으로 내려가');
    // 금액 단위 글자는 폰 화면이 칸 옆에 찍고 있는 그 글자를 그대로 쓴다(`sizeUnitText`).
    expect(scheduledEntryAmountZeroQtyError('usdt', '10', 'price_above', '250', 'us_stock', 'USD($)'))
      .toContain('250USD($) 이상에서 체결되므로');
    // 숫자는 읽을 수 있게 끊는다(체결·보유 줄과 같은 규약).
    expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '1234567', 'stock', '원'))
      .toContain('1,234,567원');
  });

  it('사이즈가 진입 가격 이상이면 막지 않는다 — 0 이 증명되지 않는다', () => {
    for (const ac of STOCK_LIKE) {
      expect(scheduledEntryAmountZeroQtyError('krw', '70000', 'price_above', '70000', ac, '원')).toBeNull();
      expect(scheduledEntryAmountZeroQtyError('krw', '100000', 'price_above', '70000', ac, '원')).toBeNull();
    }
  });

  it('‹가격이하› 는 막지 않는다 — 체결가가 진입 가격 이하라 수량이 1 이상이 될 수 있다', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_below', '70000', 'stock', '원')).toBeNull();
  });

  it('발화 가격을 등록 시점에 알 수 없는 조건은 막지 않는다(§178)', () => {
    // 폰 `ENTRY_TYPES` 의 나머지 전부 — 조건검색식도 포함한다.
    for (const t of ['market', 'rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower', 'finq_condition']) {
      expect(scheduledEntryAmountZeroQtyError('krw', '1', t, '70000', 'stock', '원')).toBeNull();
    }
  });

  it('소수 수량이 나가는 계좌는 막지 않는다 — `int()` 가 돌지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', '', null, undefined]) {
      expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', ac, '원')).toBeNull();
    }
  });

  it('금액 단위가 아닌 사이즈 기준은 막지 않는다 — 수량이 금액/가격이 아니다', () => {
    expect(scheduledEntryAmountZeroQtyError('shares', '1', 'price_above', '70000', 'stock', '계약')).toBeNull();
    expect(scheduledEntryAmountZeroQtyError('percent_balance', '20', 'price_above', '70000', 'stock', '% (잔고 비율)')).toBeNull();
  });

  it('빈칸·0·음수·글자는 ★형제 두 문이 말한다★ — 같은 회에 두 마디를 하지 않는다', () => {
    for (const raw of ['', ' ', '0', '-1', 'abc', '.', '-']) {
      expect(scheduledEntryAmountZeroQtyError('krw', raw, 'price_above', '70000', 'stock', '원')).toBeNull();
    }
    for (const price of ['', ' ', '0', '-1', 'abc', '.', '-']) {
      expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', price, 'stock', '원')).toBeNull();
    }
  });

  it('종전에 통과하던 폰 기본값은 한 건도 막지 않는다 — 「원 100000」·「USDT 50」', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '100000', 'price_above', '70000', 'stock', '원')).toBeNull();
    expect(scheduledEntryAmountZeroQtyError('usdt', '50', 'price_above', '30', 'us_stock', 'USD($)')).toBeNull();
  });

  //: ── 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊉ — 분할 매수를 켜면 엔진이 사이즈를 횟수로 나눈다 ──
  //:    PC 짝(`alpha-desktop/.../scheduledEntry.test.ts` 의 같은 describe)과 같은 잣대다.
  //:    폰 「예약 매매 등록」 의 분할 매수 기본값은 「3」 이라 토글만 켜도 나눠진다.
  describe('분할매수 횟수를 받으면 그 ★조각★ 으로 센다', () => {
    it('⟨원 200,000 × 가격이상 70,000 × 5회⟩ — 조각마다 0주라 막는다', () => {
      const msg = scheduledEntryAmountZeroQtyError('krw', '200000', 'price_above', '70000', 'stock', '원', 5);
      expect(msg).toContain('분할매수 횟수 × 진입 가격보다 커야 합니다');
      expect(msg).toContain('200,000원 ÷ 5회 = 한 조각 40,000원');
      expect(msg).toContain('1주 미만이 되어 0주로 내려가');
      expect(msg).toContain('한 조각도 진입하지 않습니다');
    });

    it('몫이 진입 가격 이상이면 막지 않는다 — 0 이 증명되지 않는다', () => {
      expect(scheduledEntryAmountZeroQtyError('krw', '350000', 'price_above', '70000', 'stock', '원', 5)).toBeNull();
      expect(scheduledEntryAmountZeroQtyError('krw', '400000', 'price_above', '70000', 'stock', '원', 5)).toBeNull();
    });

    it('국내 파생은 그 계좌의 단위로 되묻는다 — 「0계약으로」', () => {
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'price_above', '70000', 'kr_futures', '원', 5))
        .toContain('1계약 미만이 되어 0계약으로 내려가');
    });

    it('★횟수를 안 주거나 1 이하면 종전 문장 그대로다 — 0글자 바뀜★', () => {
      const before = scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', 'stock', '원');
      for (const count of [undefined, null, 1, '1', 0, -3, 'abc']) {
        expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', 'stock', '원', count as never))
          .toBe(before);
      }
      expect(before).toContain('사이즈는 진입 가격보다 커야 합니다');
      expect(before).not.toContain('분할매수');
    });

    it('분할매수 회에도 막지 않는 쪽은 그대로 막지 않는다(§178)', () => {
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'price_below', '70000', 'stock', '원', 5)).toBeNull();
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'rsi_below', '70000', 'stock', '원', 5)).toBeNull();
      for (const ac of ['crypto', 'spot', 'futures']) {
        expect(scheduledEntryAmountZeroQtyError('usdt', '100', 'price_above', '70000', ac, 'USDT', 5)).toBeNull();
      }
      expect(scheduledEntryAmountZeroQtyError('shares', '3', 'price_above', '70000', 'stock', '계약', 5)).toBeNull();
    });

    it('소수 몫도 엔진과 같은 경계로 센다 — `int()` 가 1 을 남기면 통과', () => {
      expect(scheduledEntryAmountZeroQtyError('krw', '140001', 'price_above', '70000', 'stock', '원', 2)).toBeNull();
      expect(scheduledEntryAmountZeroQtyError('krw', '139999', 'price_above', '70000', 'stock', '원', 2))
        .toContain('한 조각도 진입하지 않습니다');
    });
  });
});
