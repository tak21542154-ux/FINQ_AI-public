/**
 * 폰 호가창 ★가격 글자★ 가 ⟪실재하는 호가를 0 이라고 적지 않는지⟫ 를 고정한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 · 추측 0건)★
 *  ⑴ 형제 조각(`ᵈʳᵛ-ᵒᵇᵏqᵗˣ`)이 ⟪잔량⟫ 을 고치면서 ⟪가격⟫ 은 ★일부러 남겼고★
 *     그 사실을 `orderbookQtyCell.test.ts` 가 잠가 두었다 — 이 회차가 그 자리다.
 *     남은 자리는 `src/ui/OrderBookView.tsx` 의 ★여덟 칸★ 이었다 ::
 *     호가 가격 둘(매도·매수) · 현재가 강조 줄 둘 · 우측 정보 패널의
 *     시가·고가·저가·기준가·상한가·하한가 여섯.
 *  ⑵ ★돌려서 봤다★(`node -e`) 맨몸 `toLocaleString()`(옵션 0개)은 `Intl` 기본
 *     `maximumFractionDigits` 가 ★3★ 이라 ::
 *       `0.000401`(BTT) → ★`"0"`★ · `0.00000393`(PEPE) → ★`"0"`★ ·
 *       `0.0000075`(SHIB) → ★`"0"`★.
 *     이 화면은 ⟪그 줄을 보고 지정가를 고르는 화면⟫ 이다 — 글자가 거짓이면
 *     판단의 근거가 거짓이다.
 *  ⑶ ★같은 화면 안에서 갈렸다★ 종목 헤더 현재가는 이미 `formatCoinPriceIn` 을
 *     타는데(`market.tsx` 의 `priceCurrency` 한 벌) 바로 아래 호가창은 맨몸이라,
 *     ⟪같은 값⟫ 이 위에서는 `0.00000393` · 아래에서는 `0` 으로 적혔다.
 *  ⑷ ★한 줄로 못 고치는 이유 — 자산군을 알아야 한다★ KRW 호가단위 표
 *     (`coinPriceFractionDigits`)를 미국주식에 걸면 ★받은 값을 지운다★ ::
 *     `182.43` → `182.4` · `71500.5` → `71,501`(`node` 로 셌다).
 *     그래서 컴포넌트가 ⟪통화⟫ 를 받고, 주식(`null`)은 ★옛 식 그대로★ 다.
 *
 * ★새 한 벌·새 글자 0개★ 판정은 `coinPriceCurrency(assetClass)` 한 벌이고
 *   표기는 `formatCoinPriceIn`(PC 와 `check_qty_text_parity.py` parity) 그대로다.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  coinPriceCurrency,
  coinPriceFractionDigits,
  formatCoinPriceIn,
} from './coinPriceText';

describe('소수 코인 가격을 0 이라고 적지 않는다 (옛 식이 "0" 이라고 적던 칸)', () => {
  for (const [v, text] of [
    [0.000401, '0.000401'],      // BTT
    [0.00000393, '0.00000393'],  // PEPE
    [0.0000075, '0.0000075'],    // SHIB
  ] as const) {
    it(`${v} — KRW 마켓(업비트)`, () => {
      expect(v.toLocaleString()).toBe('0');                  // 옛 식(병의 모습)
      expect(formatCoinPriceIn(v, 'KRW')).toBe(text);
    });
    it(`${v} — USDT 마켓(글로벌 현물·선물)`, () => {
      expect(formatCoinPriceIn(v, 'USDT')).toBe(text);
    });
  }
});

describe('★코인에서도 큰 가격은 종전과 같은 글자다★', () => {
  // 업비트 KRW-BTC 110,997,000 · KRW-ETH 4,120,000 은 tick 이 1,000 원이라 소수부가 없다.
  for (const v of [110997000, 4120000, 3050, 300.5]) {
    it(`KRW ${v} — 옛 식과 같다`, () => {
      expect(formatCoinPriceIn(v, 'KRW')).toBe(v.toLocaleString());
    });
  }
  // USDT 는 tick 이 0.01 이라 유효숫자 6자리 표를 쓴다 — 받은 소수를 버리지 않는다.
  for (const v of [82150.5, 109.18, 80250]) {
    it(`USDT ${v} — 옛 식과 같다`, () => {
      expect(formatCoinPriceIn(v, 'USDT')).toBe(v.toLocaleString());
    });
  }
});

describe('★주식 글자는 한 자도 바뀌지 않는다★ 통화를 모르면 옛 식 그대로다', () => {
  it('국내주식·미국주식은 `coinPriceCurrency` 가 `null` 을 낸다', () => {
    expect(coinPriceCurrency('stock')).toBeNull();
    expect(coinPriceCurrency('us_stock')).toBeNull();
    expect(coinPriceCurrency('crypto')).toBe('KRW');
    expect(coinPriceCurrency('spot')).toBe('USDT');
    expect(coinPriceCurrency('futures')).toBe('USDT');
  });

  it('★KRW 표를 주식에 걸면 받은 값을 지운다 — 그래서 걸지 않는다★', () => {
    // 이 두 수가 이 조각의 ⟪배선을 통화로 가른 이유⟫ 다. 근거를 시험에 박아 둔다.
    const krwTable = (v: number) =>
      v.toLocaleString(undefined, { maximumFractionDigits: coinPriceFractionDigits(v) });
    expect(krwTable(182.43)).toBe('182.4');     // 미국주식 가격이 뭉개진다
    expect(krwTable(71500.5)).toBe('71,501');
    expect((182.43).toLocaleString()).toBe('182.43');   // 종전 글자(= 지금 글자)
  });
});

/**
 * ★화면이 이 한 벌을 실제로 쓰는지 잠근다★ 함수만 멀쩡해도 호가창이 맨몸
 *   `toLocaleString()` 을 그대로 쓰면 ⟪고객 화면은 한 글자도 안 바뀐다⟫.
 *   순수함수 시험만으로는 자리가 다시 빠져도 초록이다.
 */
describe('폰 호가창이 가격 글자를 이 한 벌에서 가져온다', () => {
  const view = 'src/ui/OrderBookView.tsx';
  const screen = 'app/(tabs)/market.tsx';
  // 폰 tsconfig 는 `import.meta` 를 막아(TS1343) `__dirname` 을 쓴다 —
  //   `orderbookQtyCell.test.ts` 와 같은 방식이다.
  const read = (file: string) => {
    const p = resolve(__dirname, '../..', file);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  };

  it(`${view} 이 \`formatCoinPriceIn\` 을 가져온다`, () => {
    const src = read(view);
    expect(src).toContain("from '../lib/coinPriceText'");
    expect(src).toContain('formatCoinPriceIn');
  });

  it(`${view} 의 가격 칸 넷이 ⟪한 벌⟫ 을 지난다`, () => {
    const src = read(view);
    expect(src).toContain('{fmtPrice(row.price)}');          // 매도·매수 두 줄
    expect((src.match(/\{fmtPrice\(row\.price\)\}/g) ?? []).length).toBe(2);
    expect((src.match(/\{fmtPrice\(currentPrice\)\}/g) ?? []).length).toBe(2);
  });

  it(`${view} 에 맨몸 \`price.toLocaleString()\` 이 0건이다`, () => {
    // 주석에 옛 꼴을 글자 그대로 적으면 이 시험이 오탐한다 — 식 모양으로 센다.
    const src = read(view);
    expect(src).not.toMatch(/row\.price\.toLocaleString\(\s*\)/);
    expect(src).not.toMatch(/currentPrice\.toLocaleString\(\s*\)/);
  });

  it(`${view} 의 우측 ⟪가격⟫ 여섯 칸도 같은 한 벌을 받는다`, () => {
    const src = read(view);
    for (const label of ['시가', '고가', '저가', '기준가', '상한가', '하한가']) {
      const row = src.split('\n').find((l) => l.includes(`label="${label}"`));
      expect(row, `${label} 줄을 못 찾았다`).toBeTruthy();
      expect(row).toContain('fmt={fmtPrice}');
    }
  });

  it(`${view} 의 PER·PBR 은 ⟪배수⟫ 라 종전 글자 그대로다`, () => {
    const src = read(view);
    for (const label of ['PER', 'PBR']) {
      const row = src.split('\n').find((l) => l.includes(`label="${label}"`));
      expect(row, `${label} 줄을 못 찾았다`).toBeTruthy();
      expect(row).not.toContain('fmt=');
    }
  });

  it(`${screen} 이 ⟪이미 센 통화⟫ 를 넘긴다 — 사본을 만들지 않는다`, () => {
    const src = read(screen);
    expect(src).toContain('coinPriceCurrency(assetClass)');
    expect(src).toContain('priceCurrency={priceCurrency}');
  });
});
