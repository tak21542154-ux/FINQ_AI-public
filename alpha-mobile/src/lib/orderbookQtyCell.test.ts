/**
 * 폰 호가창 ★잔량 글자★ 가 ⟪실재하는 호가를 0 이라고 적지 않는지⟫ 를 고정한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 · 추측 0건)★
 *  ⑴ `src/ui/OrderBookView.tsx` 가 잔량을 ★`row.qty.toLocaleString()`★(옵션 0개)로
 *     적었다. `Intl` 기본 `maximumFractionDigits` 는 ★3★ 이라 소수 잔량이 끊긴다.
 *  ⑵ ★돌려서 봤다★(`node -e`) 업비트 KRW-BTC 2026-08-28 실측 잔량으로 ::
 *     `0.00004509` → ★`"0"`★ · `0.0012` → `"0.001"` · `0.05672272` → `"0.057"`.
 *     직전 회차(`fbd011da7`)가 막대를 고친 뒤로는 ⟪글자는 0 인데 막대는 2% 로 있는⟫
 *     눈에 보이는 어긋남이었다 — 그 줄을 보고 지정가를 고르는 화면이다.
 *  ⑶ ★PC 는 이 병에 걸려 있지 않다(고치기 전에 셌다)★
 *     `alpha-desktop/src/components/trading/OrderBook.tsx:438` ·
 *     `MultiOrderbook.tsx:492`·`:585` 는 이미 `formatCoinQty`(코인) /
 *     `stockQtyShort`(주식)로 갈라 적는다. 그래서 ★새 한 벌을 세우지 않고★
 *     폰에 이미 있는 그 함수(`coinPriceText.formatCoinQty` — `check_qty_text_parity.py`
 *     「코인 잔량 표기」 쌍이 PC 와 글자로 잠근다)를 꽂았다.
 *
 * ★주식 글자는 한 자도 바뀌면 안 된다★ 아래 「정수 잔량」 갈래가 그것을 잠근다 —
 *   잔량이 정수면 옛 식(`toLocaleString()`)과 새 식의 결과가 ⟪같은 글자⟫ 다.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatCoinQty } from './coinPriceText';

describe('소수 잔량을 0 이라고 적지 않는다 (업비트 KRW-BTC 2026-08-28 실측)', () => {
  it('0.00004509 — 옛 식이 "0" 이라고 적던 칸', () => {
    expect((0.00004509).toLocaleString()).toBe('0');   // 옛 식(병의 모습)
    expect(formatCoinQty(0.00004509)).toBe('0.00004509');
  });

  it('0.0012 · 0.05672272 — 옛 식이 자릿수를 버리던 칸', () => {
    expect(formatCoinQty(0.0012)).toBe('0.0012');
    expect(formatCoinQty(0.05672272)).toBe('0.05672');
  });

  it('1.50406974 — 1 이상은 종전과 같은 소수 3자리다', () => {
    expect(formatCoinQty(1.50406974)).toBe('1.504');
  });

  it('8자리로도 0 이 되는 칸은 ⟪0⟫ 이 아니라 ⟪있긴 하다⟫ 를 적는다', () => {
    expect(formatCoinQty(0.000000001)).toBe('<0.00000001');
  });

  it('진짜 0 과 ⟪읽을 수 없는 값⟫ 은 서로 다른 글자다', () => {
    expect(formatCoinQty(0)).toBe('0');
    expect(formatCoinQty(Number.NaN)).toBe('-');
    expect(formatCoinQty(null)).toBe('-');
  });
});

describe('★주식 글자는 한 자도 바뀌지 않는다★ 정수 잔량은 옛 식과 같은 글자다', () => {
  // 주식 호가 잔량은 주식수(정수)다. 두 식이 같은 글자를 내는지 ⟪맞대어⟫ 센다.
  for (const qty of [1, 5, 10, 123, 1200, 54_321, 1_234_567]) {
    it(`${qty} — 옛 식과 같다`, () => {
      expect(formatCoinQty(qty)).toBe(qty.toLocaleString());
    });
  }
});

/**
 * ★화면이 이 한 벌을 실제로 쓰는지 잠근다★ 함수만 멀쩡해도 호가창이 맨몸
 *   `toLocaleString()` 을 그대로 쓰면 ⟪고객 화면은 한 글자도 안 바뀐다⟫.
 */
describe('폰 호가창이 잔량 글자를 이 한 벌에서 가져온다', () => {
  const file = 'src/ui/OrderBookView.tsx';
  // 폰 tsconfig 는 `import.meta` 를 막아(TS1343) `__dirname` 을 쓴다 —
  //   `orderbookDepthScale.test.ts` 와 같은 방식이다.
  const read = () => {
    const p = resolve(__dirname, '../..', file);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  };

  it(`${file} 이 \`formatCoinQty\` 를 가져와 잔량 칸에 쓴다`, () => {
    const src = read();
    expect(src).toContain("from '../lib/coinPriceText'");
    expect(src).toContain('formatCoinQty(row.qty)');
  });

  it(`${file} 의 잔량 칸에 맨몸 \`qty.toLocaleString()\` 이 0건이다`, () => {
    // 주석에 옛 꼴을 글자 그대로 적으면 이 시험이 오탐한다 — 식 모양으로 센다.
    expect(read()).not.toMatch(/qty\.toLocaleString\(\s*\)/);
  });

  it(`${file} 의 ⟪가격⟫ 글자도 뒤이어 닫혔다 — 그 잠금을 여기로 옮긴다`, () => {
    // ★이 줄은 종전에 ⟪가격은 아직 맨몸이다⟫ 를 잠그고 있었다★ 다음 회차가 잊지
    //   않게 한 잠금이고, 그 회차가 왔다 — 호가 가격·현재가 강조 줄·우측 가격
    //   여섯 칸이 `fmtPrice`(= `formatCoinPriceIn`) 를 지난다. 글자·자산군 판정은
    //   형제 시험 `orderbookPriceCell.test.ts` 가 센다. 여기서는 ⟪잔량 쪽 잠금이
    //   가격 쪽 변경에 휩쓸리지 않았는가⟫ 만 본다.
    const src = read();
    expect(src).not.toMatch(/row\.price\.toLocaleString\(\s*\)/);
    expect(src).toContain('formatCoinQty(row.qty)');
  });
});
